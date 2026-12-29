import crypto from 'node:crypto';
import type { ClaimoraDatabase } from '../db/index.js';
import { logger } from '../logger.js';
import type {
  AccountRecord,
  AppSettings,
  ClaimJobRecord,
  ClaimOutcome,
  ClaimResultRecord,
  JobStatus,
  JobTrigger,
  ProviderId,
} from '../types.js';
import type { AccountService } from './accountService.js';
import type { LibraryService } from './libraryService.js';
import type { SettingsService } from './settingsService.js';
import type { ProviderRegistry } from '../providers/registry.js';
import type { ClaimAttemptResult, ClaimableOffer } from '../providers/types.js';

class Semaphore {
  private active = 0;
  private queue: Array<() => void> = [];

  constructor(private max: number) {}

  setMax(max: number) {
    this.max = Math.max(1, max);
    this.drain();
  }

  async acquire(): Promise<() => void> {
    if (this.active < this.max) {
      this.active++;
      return () => this.release();
    }
    await new Promise<void>((resolve) => this.queue.push(resolve));
    return () => this.release();
  }

  private release() {
    this.active = Math.max(0, this.active - 1);
    this.drain();
  }

  private drain() {
    while (this.active < this.max && this.queue.length > 0) {
      this.active++;
      const next = this.queue.shift();
      next?.();
    }
  }
}

class SlidingRateLimiter {
  private timestamps = new Map<string, number[]>();

  async waitForSlot(bucket: string, maxPerMinute: number): Promise<void> {
    const limit = Math.max(1, maxPerMinute);
    while (true) {
      const now = Date.now();
      const windowStart = now - 60_000;
      const list = (this.timestamps.get(bucket) ?? []).filter((t) => t > windowStart);
      if (list.length < limit) {
        list.push(now);
        this.timestamps.set(bucket, list);
        return;
      }
      const waitMs = Math.max(250, list[0] + 60_000 - now);
      await sleep(Math.min(waitMs, 5000));
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomBetween(min: number, max: number): number {
  if (max <= min) return Math.max(0, min);
  return min + Math.floor(Math.random() * (max - min + 1));
}

export interface RunJobOptions {
  trigger: JobTrigger;
  provider?: ProviderId;
  accountId?: string;
  forceDryRun?: boolean;
  /** Optional override for delay scale in tests */
  delayScale?: number;
}

export class ClaimEngine {
  private readonly accountLocks = new Set<string>();
  private readonly globalSemaphore = new Semaphore(2);
  private readonly providerSemaphores = new Map<ProviderId, Semaphore>();
  private readonly rateLimiter = new SlidingRateLimiter();
  private activeJobIds = new Set<string>();

  constructor(
    private readonly db: ClaimoraDatabase,
    private readonly accounts: AccountService,
    private readonly library: LibraryService,
    private readonly settings: SettingsService,
    private readonly registry: ProviderRegistry
  ) {
    this.recoverOrphanedJobs();
  }

  /**
   * Marks any claim jobs left in 'running' state by a crash/restart as failed cleanly.
   */
  public recoverOrphanedJobs(): number {
    const now = new Date().toISOString();
    const info = this.db.raw
      .prepare(
        `UPDATE claim_jobs SET status = 'failed', finished_at = ?, summary = 'Interrupted by container restart'
         WHERE status = 'running'`
      )
      .run(now);
    const changes = Number(info.changes ?? 0);
    if (changes > 0) {
      logger.warn('claimEngine', `Recovered ${changes} orphaned running job(s) from previous shutdown`);
    }
    return changes;
  }

  isAccountLocked(accountId: string): boolean {
    return this.accountLocks.has(accountId);
  }

  getRunningJobCount(): number {
    return this.activeJobIds.size;
  }

  private getProviderSemaphore(provider: ProviderId, max: number): Semaphore {
    let sem = this.providerSemaphores.get(provider);
    if (!sem) {
      sem = new Semaphore(max);
      this.providerSemaphores.set(provider, sem);
    } else {
      sem.setMax(max);
    }
    return sem;
  }

  private evaluateOfferFilter(
    offer: ClaimableOffer,
    account: AccountRecord,
    cfg: AppSettings
  ): { eligible: boolean; reason?: string } {
    // Store exclusions
    if (cfg.filters.excludedStores.some((s) => s.toLowerCase() === offer.store.toLowerCase())) {
      return { eligible: false, reason: `Store "${offer.store}" excluded by global filter` };
    }

    // Content type: enforce global AND provider AND per-account preferences (most restrictive wins)
    const providerCfg =
      account.provider === 'epic'
        ? cfg.providerFilters.epic
        : account.provider === 'steam'
          ? cfg.providerFilters.steam
          : { includeFullGames: true, includeDlc: true, includeBeta: true, includeLoot: true };

    if (offer.contentType === 'game') {
      if (!cfg.filters.includeFullGames || !providerCfg.includeFullGames || !account.claimSettings.includeFullGames) {
        return { eligible: false, reason: 'Full games disabled by claim preferences' };
      }
    } else if (offer.contentType === 'dlc') {
      if (!cfg.filters.includeDlc || !providerCfg.includeDlc || !account.claimSettings.includeDlc) {
        return { eligible: false, reason: 'DLC claiming disabled by preferences' };
      }
    } else if (offer.contentType === 'beta') {
      if (!cfg.filters.includeBeta || !providerCfg.includeBeta || !account.claimSettings.includeBeta) {
        return { eligible: false, reason: 'Beta/playtest offers disabled by preferences' };
      }
    } else if (offer.contentType === 'loot') {
      if (!cfg.filters.includeLoot || !providerCfg.includeLoot || !account.claimSettings.includeLoot) {
        return { eligible: false, reason: 'In-game loot disabled by preferences' };
      }
    }

    // Minimum remaining time before expiration
    if (offer.endsAt && cfg.filters.minRemainingMinutes > 0) {
      const endMs = Date.parse(offer.endsAt);
      if (!Number.isNaN(endMs)) {
        const remainingMin = (endMs - Date.now()) / 60_000;
        if (remainingMin <= 0) {
          return { eligible: false, reason: 'Offer already expired' };
        }
        if (remainingMin < cfg.filters.minRemainingMinutes) {
          return {
            eligible: false,
            reason: `Remaining time (${Math.floor(remainingMin)}m) below minimum (${cfg.filters.minRemainingMinutes}m)`,
          };
        }
      }
    }

    // Region filter
    if (cfg.filters.regionFilter.trim() && offer.regionRestrictions) {
      const target = cfg.filters.regionFilter.trim().toLowerCase();
      const rest = offer.regionRestrictions.toLowerCase();
      if (rest.includes(`not ${target}`) || rest.includes(`except ${target}`) || rest.includes(`excluded ${target}`)) {
        return { eligible: false, reason: `Restricted in region ${cfg.filters.regionFilter}` };
      }
    }

    return { eligible: true };
  }

  private hasLedgerEntry(accountId: string, provider: ProviderId, offerId: string): boolean {
    const row = this.db.raw
      .prepare('SELECT status FROM claimed_entitlements WHERE account_id = ? AND provider = ? AND offer_id = ?')
      .get(accountId, provider, offerId) as { status: string } | undefined;
    return row !== undefined && (row.status === 'claimed' || row.status === 'already_owned');
  }

  private recordLedgerEntry(accountId: string, provider: ProviderId, offer: ClaimableOffer, status: 'claimed' | 'already_owned'): void {
    this.db.raw
      .prepare(
        `INSERT INTO claimed_entitlements (account_id, provider, offer_id, offer_title, status, claimed_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(account_id, provider, offer_id) DO UPDATE SET status = excluded.status`
      )
      .run(accountId, provider, offer.offerId, offer.title, status, new Date().toISOString());
  }

  private isOwnedInLibrary(accountId: string, offer: ClaimableOffer): boolean {
    const extId = offer.externalIds?.epicOfferId || offer.externalIds?.steamAppId;
    if (extId) {
      const byId = this.db.raw
        .prepare('SELECT 1 FROM owned_games WHERE account_id = ? AND LOWER(store) = LOWER(?) AND external_id = ? LIMIT 1')
        .get(accountId, offer.store, extId);
      if (byId) return true;
    }
    if (!offer.normalizedTitle) return false;
    const row = this.db.raw
      .prepare(
        'SELECT 1 FROM owned_games WHERE account_id = ? AND LOWER(store) = LOWER(?) AND normalized_title = ? AND content_type = ? LIMIT 1'
      )
      .get(accountId, offer.store, offer.normalizedTitle, offer.contentType);
    return row !== undefined;
  }

  private recordResult(
    jobId: string,
    account: AccountRecord,
    offer: ClaimableOffer,
    status: ClaimOutcome,
    reason: string | null,
    errorCode: string | null,
    dryRun: boolean
  ): ClaimResultRecord {
    const id = crypto.randomUUID();
    const attemptedAt = new Date().toISOString();
    this.db.raw
      .prepare(
        `INSERT INTO claim_results (
          id, job_id, account_id, provider, offer_id, offer_title, content_type,
          status, reason, error_code, claim_url, dry_run, attempted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        jobId,
        account.id,
        account.provider,
        offer.offerId,
        offer.title,
        offer.contentType,
        status,
        reason,
        errorCode,
        offer.claimUrl,
        dryRun ? 1 : 0,
        attemptedAt
      );
    return {
      id,
      jobId,
      accountId: account.id,
      accountLabel: account.label,
      provider: account.provider,
      offerId: offer.offerId,
      offerTitle: offer.title,
      contentType: offer.contentType,
      status,
      reason,
      errorCode,
      claimUrl: offer.claimUrl,
      dryRun,
      attemptedAt,
    };
  }

  private async claimWithRetry(
    account: AccountRecord,
    offer: ClaimableOffer,
    cfg: AppSettings,
    delayScale: number
  ): Promise<ClaimAttemptResult> {
    const provider = this.registry.get(account.provider);
    if (!provider) {
      return { outcome: 'failed', reason: `Provider ${account.provider} not registered`, errorCode: 'PROVIDER_CHANGED' };
    }

    const maxAttempts = Math.max(1, cfg.claimEngine.maxRetries + 1);
    let lastResult: ClaimAttemptResult = { outcome: 'failed', reason: 'Unknown error', errorCode: 'TRANSIENT' };

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      await this.rateLimiter.waitForSlot('global', cfg.claimEngine.globalRateLimitPerMinute);
      await this.rateLimiter.waitForSlot(`account:${account.id}`, cfg.claimEngine.perAccountRateLimitPerMinute);

      try {
        const res = await provider.claimOffer(account, offer);
        lastResult = res;
        if (!res.retryable || res.outcome !== 'failed' || attempt === maxAttempts) {
          return res;
        }
        const backoff = Math.round(
          cfg.claimEngine.retryBaseDelayMs * Math.pow(2, attempt - 1) * (0.8 + Math.random() * 0.4) * delayScale
        );
        logger.warn('claimEngine', `Transient failure claiming "${offer.title}", retrying in ${backoff}ms (attempt ${attempt}/${maxAttempts})`, {
          accountId: account.id,
          meta: { reason: res.reason, errorCode: res.errorCode },
        });
        await sleep(backoff);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        lastResult = { outcome: 'failed', reason: message, errorCode: 'TRANSIENT', retryable: true };
        if (attempt < maxAttempts) {
          const backoff = Math.round(cfg.claimEngine.retryBaseDelayMs * Math.pow(2, attempt - 1) * delayScale);
          await sleep(backoff);
        }
      }
    }
    return lastResult;
  }

  async runJob(opts: RunJobOptions): Promise<ClaimJobRecord> {
    const cfg = this.settings.get();
    this.globalSemaphore.setMax(cfg.claimEngine.globalConcurrency);
    const delayScale = opts.delayScale ?? 1;

    let targetAccounts: AccountRecord[] = [];
    if (opts.accountId) {
      const acc = this.accounts.getById(opts.accountId);
      if (acc) targetAccounts = [acc];
    } else if (opts.provider) {
      targetAccounts = this.accounts.list({ provider: opts.provider, enabledOnly: true });
    } else {
      targetAccounts = this.accounts.list({ enabledOnly: true });
    }

    const jobId = `job_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const startedAt = new Date().toISOString();
    const jobDryRun = Boolean(opts.forceDryRun);

    this.db.raw
      .prepare(
        `INSERT INTO claim_jobs (
          id, trigger, scope_provider, scope_account_id, status, dry_run, started_at, total_accounts
        ) VALUES (?, ?, ?, ?, 'running', ?, ?, ?)`
      )
      .run(
        jobId,
        opts.trigger,
        opts.provider ?? null,
        opts.accountId ?? null,
        jobDryRun ? 1 : 0,
        startedAt,
        targetAccounts.length
      );

    this.activeJobIds.add(jobId);
    logger.info('claimEngine', `Started claim job ${jobId} (${opts.trigger}) for ${targetAccounts.length} account(s)`, {
      jobId,
      meta: { trigger: opts.trigger, provider: opts.provider ?? 'all', dryRun: jobDryRun },
    });

    let claimedCount = 0;
    let alreadyOwnedCount = 0;
    let skippedCount = 0;
    let dryRunCount = 0;
    let failedCount = 0;
    const lockedSkipped: string[] = [];

    const tasks = targetAccounts.map(async (account) => {
      if (this.accountLocks.has(account.id)) {
        lockedSkipped.push(account.label);
        logger.warn('claimEngine', `Account "${account.label}" is already running a claim job; skipping duplicate trigger`, {
          accountId: account.id,
          jobId,
        });
        skippedCount++;
        return;
      }

      this.accountLocks.add(account.id);
      const releaseGlobal = await this.globalSemaphore.acquire();
      const providerLimit = cfg.claimEngine.perProviderConcurrency[account.provider] ?? 1;
      const releaseProvider = await this.getProviderSemaphore(account.provider, providerLimit).acquire();

      try {
        const provider = this.registry.get(account.provider);
        if (!provider) {
          failedCount++;
          logger.error('claimEngine', `Provider "${account.provider}" not available`, { accountId: account.id, jobId });
          return;
        }

        const effectiveDryRun = jobDryRun || account.dryRun;

        // 1. Validate session
        const session = await provider.validateSession(account);
        this.accounts.setAuthState(account.id, session.status, session.message, {
          identity: session.identity,
          displayName: session.displayName,
          markLogin: session.valid,
        });

        if (!session.valid) {
          failedCount++;
          logger.warn('claimEngine', `Session check failed for "${account.label}": ${session.message}`, {
            accountId: account.id,
            jobId,
            meta: { status: session.status },
          });
          return;
        }

        // 2. Fetch currently claimable free offers
        const offers = await provider.fetchFreeOffers(account);
        logger.info('claimEngine', `Fetched ${offers.length} free offer(s) for "${account.label}" (dryRun=${effectiveDryRun})`, {
          accountId: account.id,
          jobId,
        });

        // 3. Process offers sequentially with randomized delay
        for (const offer of offers) {
          // Idempotency ledger check
          if (this.hasLedgerEntry(account.id, account.provider, offer.offerId)) {
            this.recordResult(jobId, account, offer, 'already_owned', 'Already recorded in claim ledger', null, effectiveDryRun);
            alreadyOwnedCount++;
            continue;
          }

          // Library ownership check (scoped by store + externalId or store + normalizedTitle + contentType)
          if (this.isOwnedInLibrary(account.id, offer)) {
            this.recordLedgerEntry(account.id, account.provider, offer, 'already_owned');
            this.recordResult(jobId, account, offer, 'already_owned', 'Already owned in account library', null, effectiveDryRun);
            alreadyOwnedCount++;
            continue;
          }

          // Apply DLC, content-type, store, region, min-remaining-time filters
          const check = this.evaluateOfferFilter(offer, account, cfg);
          if (!check.eligible) {
            this.recordResult(jobId, account, offer, 'skipped', check.reason ?? 'Filtered out', null, effectiveDryRun);
            skippedCount++;
            continue;
          }

          if (effectiveDryRun) {
            this.recordResult(jobId, account, offer, 'dry_run', 'Would claim (dry-run mode active)', null, true);
            dryRunCount++;
            logger.info('claimEngine', `[DRY RUN] Would claim "${offer.title}" for "${account.label}"`, {
              accountId: account.id,
              jobId,
            });
            continue;
          }

          // Randomized human-like pacing delay
          const waitMs = Math.round(randomBetween(cfg.claimEngine.minDelayMs, cfg.claimEngine.maxDelayMs) * delayScale);
          if (waitMs > 0) await sleep(waitMs);

          const attempt = await this.claimWithRetry(account, offer, cfg, delayScale);
          if (attempt.outcome === 'claimed') {
            this.recordLedgerEntry(account.id, account.provider, offer, 'claimed');
            this.recordResult(jobId, account, offer, 'claimed', attempt.reason, null, false);
            claimedCount++;
            logger.info('claimEngine', `Claimed "${offer.title}" for "${account.label}"`, { accountId: account.id, jobId });
          } else if (attempt.outcome === 'already_owned') {
            this.recordLedgerEntry(account.id, account.provider, offer, 'already_owned');
            this.recordResult(jobId, account, offer, 'already_owned', attempt.reason, null, false);
            alreadyOwnedCount++;
          } else if (attempt.outcome === 'skipped') {
            this.recordResult(jobId, account, offer, 'skipped', attempt.reason, attempt.errorCode ?? null, false);
            skippedCount++;
          } else {
            this.recordResult(jobId, account, offer, 'failed', attempt.reason, attempt.errorCode ?? 'TRANSIENT', false);
            failedCount++;
            if (attempt.errorCode === 'SESSION_EXPIRED' || attempt.errorCode === 'STEAM_GUARD_REQUIRED') {
              this.accounts.setAuthState(
                account.id,
                attempt.errorCode === 'SESSION_EXPIRED' ? 'expired' : 'reauth_required',
                attempt.reason
              );
              break;
            }
            logger.error('claimEngine', `Failed to claim "${offer.title}" for "${account.label}": ${attempt.reason}`, {
              accountId: account.id,
              jobId,
              meta: { errorCode: attempt.errorCode },
            });
          }
        }

        this.accounts.markClaimRun(account.id);

        // 4. Refresh owned-games library after claiming
        try {
          const libItems = await provider.fetchLibrary(account);
          if (libItems.length > 0) {
            this.library.upsertGames(
              account.id,
              libItems.map((item) => ({
                accountId: account.id,
                provider: account.provider,
                ...item,
              }))
            );
          }
          this.accounts.markLibrarySync(account.id);
        } catch (err) {
          logger.warn('claimEngine', `Library refresh failed for "${account.label}": ${err instanceof Error ? err.message : String(err)}`, {
            accountId: account.id,
            jobId,
          });
        }
      } catch (err) {
        failedCount++;
        const msg = err instanceof Error ? err.message : String(err);
        logger.error('claimEngine', `Unhandled error processing "${account.label}": ${msg}`, { accountId: account.id, jobId });
      } finally {
        releaseProvider();
        releaseGlobal();
        this.accountLocks.delete(account.id);
      }
    });

    await Promise.all(tasks);

    const finishedAt = new Date().toISOString();
    let status: JobStatus = 'completed';
    if (failedCount > 0 && claimedCount + alreadyOwnedCount + dryRunCount > 0) {
      status = 'completed_with_errors';
    } else if (failedCount > 0 && targetAccounts.length > 0) {
      status = 'failed';
    }

    const parts = [
      `${claimedCount} claimed`,
      `${alreadyOwnedCount} owned`,
      dryRunCount > 0 ? `${dryRunCount} dry-run` : null,
      `${skippedCount} skipped`,
      failedCount > 0 ? `${failedCount} failed` : null,
      lockedSkipped.length > 0 ? `${lockedSkipped.length} locked` : null,
    ].filter(Boolean);
    const summary = targetAccounts.length === 0 ? 'No enabled accounts matched scope' : parts.join(' · ');

    this.db.raw
      .prepare(
        `UPDATE claim_jobs SET
          status = ?, finished_at = ?, claimed_count = ?, already_owned_count = ?,
          skipped_count = ?, dry_run_count = ?, failed_count = ?, summary = ?
         WHERE id = ?`
      )
      .run(status, finishedAt, claimedCount, alreadyOwnedCount, skippedCount, dryRunCount, failedCount, summary, jobId);

    this.activeJobIds.delete(jobId);
    logger.info('claimEngine', `Finished job ${jobId}: ${summary}`, { jobId, meta: { status } });

    return this.getJobById(jobId)!;
  }

  getJobById(id: string): ClaimJobRecord | null {
    const r = this.db.raw.prepare('SELECT * FROM claim_jobs WHERE id = ?').get(id) as any;
    return r ? this.mapJob(r) : null;
  }

  listJobs(limit = 30): ClaimJobRecord[] {
    const rows = this.db.raw
      .prepare('SELECT * FROM claim_jobs ORDER BY started_at DESC LIMIT ?')
      .all(limit) as any[];
    return rows.map((r) => this.mapJob(r));
  }

  getJobResults(jobId: string): ClaimResultRecord[] {
    const rows = this.db.raw
      .prepare(
        `SELECT r.*, a.label as account_label
         FROM claim_results r
         LEFT JOIN accounts a ON a.id = r.account_id
         WHERE r.job_id = ?
         ORDER BY r.attempted_at ASC`
      )
      .all(jobId) as any[];
    return rows.map((r) => ({
      id: r.id,
      jobId: r.job_id,
      accountId: r.account_id,
      accountLabel: r.account_label ?? r.account_id,
      provider: r.provider as ProviderId,
      offerId: r.offer_id,
      offerTitle: r.offer_title,
      contentType: r.content_type,
      status: r.status as ClaimOutcome,
      reason: r.reason ?? null,
      errorCode: r.error_code ?? null,
      claimUrl: r.claim_url ?? null,
      dryRun: Boolean(r.dry_run),
      attemptedAt: r.attempted_at,
    }));
  }

  private mapJob(r: any): ClaimJobRecord {
    return {
      id: r.id,
      trigger: r.trigger as JobTrigger,
      scopeProvider: (r.scope_provider as ProviderId) ?? null,
      scopeAccountId: r.scope_account_id ?? null,
      status: r.status as JobStatus,
      dryRun: Boolean(r.dry_run),
      startedAt: r.started_at,
      finishedAt: r.finished_at ?? null,
      totalAccounts: Number(r.total_accounts),
      claimedCount: Number(r.claimed_count),
      alreadyOwnedCount: Number(r.already_owned_count),
      skippedCount: Number(r.skipped_count),
      dryRunCount: Number(r.dry_run_count),
      failedCount: Number(r.failed_count),
      summary: r.summary ?? null,
    };
  }
}
