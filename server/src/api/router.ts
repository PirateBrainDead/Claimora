import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import type { ClaimoraDatabase } from '../db/index.js';
import type { SecretVault } from '../crypto.js';
import { logger } from '../logger.js';
import type { SettingsService } from '../services/settingsService.js';
import type { AccountService } from '../services/accountService.js';
import type { LibraryService } from '../services/libraryService.js';
import type { ClaimEngine } from '../services/claimEngine.js';
import { isValidCronExpression, isValidTimezone, type ClaimScheduler } from '../services/scheduler.js';
import type { ImageCacheService } from '../services/imageCache.js';
import type { DiscoveryManager } from '../discovery/manager.js';
import type { EpicProvider } from '../providers/epic.js';
import type { SteamProvider } from '../providers/steam.js';
import type { NoVncManager } from '../providers/novnc.js';
import type { ProviderRegistry } from '../providers/registry.js';
import type { ProviderId } from '../types.js';
import { attachSseStream } from './sse.js';

export interface ApiDependencies {
  cfg: AppConfig;
  db: ClaimoraDatabase;
  vault: SecretVault;
  settings: SettingsService;
  accounts: AccountService;
  library: LibraryService;
  claimEngine: ClaimEngine;
  scheduler: ClaimScheduler;
  imageCache: ImageCacheService;
  discovery: DiscoveryManager;
  epicProvider: EpicProvider;
  steamProvider: SteamProvider;
  novnc: NoVncManager;
  registry: ProviderRegistry;
}

const createAccountSchema = z.object({
  provider: z.enum(['epic', 'steam', 'mock']),
  label: z.string().min(1).max(60),
  identity: z.string().max(120).nullable().optional(),
  displayName: z.string().max(120).nullable().optional(),
  enabled: z.boolean().optional(),
  dryRun: z.boolean().optional(),
  claimSettings: z
    .object({
      includeFullGames: z.boolean().optional(),
      includeDlc: z.boolean().optional(),
      includeBeta: z.boolean().optional(),
      includeLoot: z.boolean().optional(),
    })
    .optional(),
  scheduleOverride: z
    .object({
      enabled: z.boolean(),
      mode: z.enum(['daily', 'cron']),
      dailyTime: z.string(),
      cronExpression: z.string(),
    })
    .nullable()
    .optional(),
});

const updateAccountSchema = createAccountSchema.partial().omit({ provider: true });

const contentFilterSchema = z
  .object({
    includeFullGames: z.boolean().optional(),
    includeDlc: z.boolean().optional(),
    includeBeta: z.boolean().optional(),
    includeLoot: z.boolean().optional(),
  })
  .strict();

const updateSettingsSchema = z
  .object({
    schedule: z
      .object({
        runOnStart: z.boolean().optional(),
        startDelaySeconds: z.number().int().min(0).max(3600).optional(),
        mode: z.enum(['daily', 'cron', 'disabled']).optional(),
        dailyTime: z.string().regex(/^\d{1,2}:\d{2}$/).optional(),
        cronExpression: z.string().max(120).optional(),
        timezone: z.string().min(1).max(80).optional(),
      })
      .strict()
      .optional(),
    claimEngine: z
      .object({
        globalConcurrency: z.number().int().min(1).max(10).optional(),
        perProviderConcurrency: z
          .object({
            epic: z.number().int().min(1).max(5).optional(),
            steam: z.number().int().min(1).max(5).optional(),
            mock: z.number().int().min(1).max(10).optional(),
          })
          .strict()
          .optional(),
        minDelayMs: z.number().int().min(0).max(60000).optional(),
        maxDelayMs: z.number().int().min(0).max(120000).optional(),
        maxRetries: z.number().int().min(0).max(10).optional(),
        retryBaseDelayMs: z.number().int().min(100).max(30000).optional(),
        globalRateLimitPerMinute: z.number().int().min(1).max(240).optional(),
        perAccountRateLimitPerMinute: z.number().int().min(1).max(120).optional(),
        defaultDryRunForNewAccounts: z.boolean().optional(),
      })
      .strict()
      .optional(),
    filters: z
      .object({
        includeFullGames: z.boolean().optional(),
        includeDlc: z.boolean().optional(),
        includeBeta: z.boolean().optional(),
        includeLoot: z.boolean().optional(),
        excludedStores: z.array(z.string().max(60)).optional(),
        excludedSources: z.array(z.string().max(60)).optional(),
        minRemainingMinutes: z.number().int().min(0).max(10080).optional(),
        regionFilter: z.string().max(32).optional(),
        platformFilter: z.array(z.string().max(32)).optional(),
      })
      .strict()
      .optional(),
    providerFilters: z
      .object({
        epic: contentFilterSchema.optional(),
        steam: contentFilterSchema.optional(),
      })
      .strict()
      .optional(),
    discovery: z
      .object({
        refreshIntervalMinutes: z.number().int().min(15).max(1440).optional(),
        enabledSources: z.record(z.string(), z.boolean()).optional(),
        showExpiredOffers: z.boolean().optional(),
      })
      .strict()
      .optional(),
    ui: z
      .object({
        defaultLibraryView: z.enum(['grid', 'list']).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export function createApiRouter(deps: ApiDependencies): express.Router {
  const router = express.Router();

  // ---- Health & Dashboard ----
  router.get('/health', (_req, res) => {
    try {
      deps.db.raw.prepare('SELECT 1').get();
      res.json({
        status: 'ok',
        app: 'Claimora',
        version: deps.cfg.version,
        uptimeSeconds: Math.floor(process.uptime()),
        configDir: deps.cfg.configDir,
        novncEnabled: deps.novnc.isAvailable(),
        runningJobs: deps.claimEngine.getRunningJobCount(),
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      res.status(503).json({ status: 'error', error: err instanceof Error ? err.message : String(err) });
    }
  });

  router.get('/dashboard', (_req, res) => {
    const accounts = deps.accounts.list();
    const jobs = deps.claimEngine.listJobs(8);
    const lastJob = jobs[0] ?? null;
    const offers = deps.discovery.listOffers({ includeExpired: false });
    const endingSoon = offers.filter((o) => o.status === 'ending_soon').slice(0, 6);
    const sourceHealth = deps.discovery.getSourceHealth();
    const pendingReviews = deps.discovery.listPendingReviews().length;
    const needsAttention = accounts.filter((a) => a.authStatus === 'expired' || a.authStatus === 'reauth_required' || a.authStatus === 'error');
    const cfg = deps.settings.get();

    const claimedTodayRow = deps.db.raw
      .prepare(`SELECT COUNT(*) as cnt FROM claim_results WHERE status = 'claimed' AND attempted_at >= ?`)
      .get(new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()) as { cnt: number };

    const totalClaimedRow = deps.db.raw
      .prepare(`SELECT COUNT(*) as cnt FROM claimed_entitlements WHERE status = 'claimed'`)
      .get() as { cnt: number };

    res.json({
      app: 'Claimora',
      version: deps.cfg.version,
      timezone: cfg.schedule.timezone,
      scheduleMode: cfg.schedule.mode,
      nextScheduledRunAt: deps.scheduler.getNextRunAt(),
      lastJob,
      recentJobs: jobs,
      metrics: {
        totalAccounts: accounts.length,
        connectedAccounts: accounts.filter((a) => a.authStatus === 'connected').length,
        needsAttentionCount: needsAttention.length,
        totalOwnedGames: deps.library.getTotalCount(),
        activeFreeOffers: offers.length,
        endingSoonCount: offers.filter((o) => o.status === 'ending_soon').length,
        claimedToday: Number(claimedTodayRow?.cnt ?? 0),
        claimedAllTime: Number(totalClaimedRow?.cnt ?? 0),
        pendingDedupReviews: pendingReviews,
        healthySources: sourceHealth.filter((s) => s.lastStatus === 'ok').length,
        enabledSources: sourceHealth.filter((s) => s.enabled).length,
      },
      needsAttention,
      endingSoon,
      sourceHealth,
      lastDiscoveryRefreshAt: deps.discovery.getLastRefreshAt(),
      discoveryRefreshing: deps.discovery.isRefreshing(),
      runningJobs: deps.claimEngine.getRunningJobCount(),
      novncEnabled: deps.novnc.isAvailable(),
      vault: {
        algorithm: 'AES-256-GCM + HKDF-SHA256',
        keySource: deps.vault.keySource,
        keyFingerprint: deps.vault.getKeyFingerprint(),
      },
      attribution: {
        gamerpower: {
          label: 'Free game discovery includes data from GamerPower.com',
          url: 'https://www.gamerpower.com/',
        },
      },
    });
  });

  // ---- Accounts ----
  router.get('/accounts', (req, res) => {
    const provider = req.query.provider as ProviderId | undefined;
    const list = deps.accounts.list(provider ? { provider } : undefined).map((a) => ({
      ...a,
      ...deps.accounts.getCredentialMeta(a.id),
      locked: deps.claimEngine.isAccountLocked(a.id),
      steamGuardChallenge: a.provider === 'steam' ? deps.steamProvider.getPendingChallenge(a.id) : null,
    }));
    res.json({ accounts: list });
  });

  // Optional encrypted login credentials (stored separately under HKDF creds:<accountId>)
  router.post('/accounts/:id/credentials', (req, res) => {
    const account = deps.accounts.getById(req.params.id);
    if (!account) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }
    const schema = z.object({
      email: z.string().min(1).max(200),
      password: z.string().min(1).max(300),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Email/username and password are required' });
      return;
    }
    deps.accounts.saveLoginCredentials(account.id, parsed.data.email, parsed.data.password);
    logger.info('accounts', `Saved encrypted login credentials for "${account.label}"`, { accountId: account.id });
    res.json({ saved: true, ...deps.accounts.getCredentialMeta(account.id) });
  });

  router.delete('/accounts/:id/credentials', (req, res) => {
    deps.accounts.clearLoginCredentials(req.params.id);
    logger.info('accounts', `Removed saved login credentials for account ${req.params.id}`, { accountId: req.params.id });
    res.json({ deleted: true, hasSavedCredentials: false, savedCredentialEmail: null });
  });

  router.post('/accounts', (req, res) => {
    const parsed = createAccountSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid account payload', details: parsed.error.flatten() });
      return;
    }
    if (parsed.data.provider === 'mock' && !deps.registry.get('mock')) {
      res.status(400).json({ error: 'Mock provider is disabled. Set CLAIMORA_ENABLE_MOCK_PROVIDER=true to enable.' });
      return;
    }
    const created = deps.accounts.create(parsed.data);
    logger.info('accounts', `Created ${created.provider} account "${created.label}" (dryRun=${created.dryRun})`, {
      accountId: created.id,
    });
    deps.scheduler.reload();
    res.status(201).json({ account: created });
  });

  router.patch('/accounts/:id', (req, res) => {
    const parsed = updateAccountSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid update payload', details: parsed.error.flatten() });
      return;
    }
    if (parsed.data.scheduleOverride?.enabled && parsed.data.scheduleOverride.mode === 'cron') {
      const tz = deps.settings.get().schedule.timezone || 'UTC';
      if (!isValidCronExpression(parsed.data.scheduleOverride.cronExpression.trim(), tz)) {
        res.status(400).json({ error: `Invalid cron expression: "${parsed.data.scheduleOverride.cronExpression}"` });
        return;
      }
    }
    const updated = deps.accounts.update(req.params.id, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }
    deps.scheduler.reload();
    res.json({ account: updated });
  });

  router.delete('/accounts/:id', (req, res) => {
    deps.steamProvider.disconnect(req.params.id);
    const ok = deps.accounts.delete(req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }
    deps.scheduler.reload();
    logger.info('accounts', `Deleted account ${req.params.id}`);
    res.json({ deleted: true });
  });

  // Epic OAuth Device Auth & Authorization Code Exchange
  router.post('/accounts/:id/epic/device-auth', async (req, res) => {
    const account = deps.accounts.getById(req.params.id);
    if (!account || account.provider !== 'epic') {
      res.status(404).json({ error: 'Epic account not found' });
      return;
    }
    try {
      const challenge = await deps.epicProvider.startDeviceAuth();
      res.json({ challenge });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  router.post('/accounts/:id/epic/complete', async (req, res) => {
    const account = deps.accounts.getById(req.params.id);
    if (!account || account.provider !== 'epic') {
      res.status(404).json({ error: 'Epic account not found' });
      return;
    }
    const schema = z.object({
      grantType: z.enum(['device_code', 'authorization_code']),
      code: z.string().min(4),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide grantType and code' });
      return;
    }
    try {
      const result = await deps.epicProvider.completeOAuthCode(account.id, parsed.data.grantType, parsed.data.code);
      res.status(result.valid ? 200 : 400).json({ result, account: deps.accounts.getById(account.id) });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Steam Login + Steam Guard + Refresh Token Import
  router.post('/accounts/:id/steam/login', async (req, res) => {
    const account = deps.accounts.getById(req.params.id);
    if (!account || account.provider !== 'steam') {
      res.status(404).json({ error: 'Steam account not found' });
      return;
    }
    const schema = z.object({
      accountName: z.string().min(1),
      password: z.string().min(1),
      authCode: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Steam accountName and password are required (password is never stored)' });
      return;
    }
    try {
      const result = await deps.steamProvider.loginWithCredentials(
        account.id,
        parsed.data.accountName,
        parsed.data.password,
        parsed.data.authCode
      );
      res.json({ result, account: deps.accounts.getById(account.id) });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  router.post('/accounts/:id/steam/guard', (req, res) => {
    const schema = z.object({ code: z.string().min(3).max(16) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid Steam Guard code is required' });
      return;
    }
    const ok = deps.steamProvider.submitSteamGuardCode(req.params.id, parsed.data.code);
    if (!ok) {
      res.status(404).json({ error: 'No active Steam Guard challenge for this account' });
      return;
    }
    res.json({ submitted: true });
  });

  router.post('/accounts/:id/steam/token', (req, res) => {
    const account = deps.accounts.getById(req.params.id);
    if (!account || account.provider !== 'steam') {
      res.status(404).json({ error: 'Steam account not found' });
      return;
    }
    const schema = z.object({
      accountName: z.string().min(1),
      refreshToken: z.string().min(16),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'accountName and refreshToken are required' });
      return;
    }
    deps.steamProvider.importRefreshToken(account.id, parsed.data.accountName, parsed.data.refreshToken);
    res.json({ stored: true, account: deps.accounts.getById(account.id) });
  });

  router.post('/accounts/:id/refresh-library', async (req, res) => {
    const account = deps.accounts.getById(req.params.id);
    if (!account) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }
    const provider = deps.registry.get(account.provider);
    if (!provider) {
      res.status(400).json({ error: `Provider ${account.provider} not available` });
      return;
    }
    try {
      const items = await provider.fetchLibrary(account);
      const count = deps.library.upsertGames(
        account.id,
        items.map((item) => ({ accountId: account.id, provider: account.provider, ...item }))
      );
      deps.accounts.markLibrarySync(account.id);
      logger.info('library', `Synced ${count} owned game(s) for "${account.label}"`, { accountId: account.id });
      res.json({ synced: count, account: deps.accounts.getById(account.id) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error('library', `Library sync failed for "${account.label}": ${msg}`, { accountId: account.id });
      res.status(502).json({ error: msg });
    }
  });

  // ---- noVNC Remote Browser Fallback ----
  router.get('/novnc/status', async (_req, res) => {
    res.json(await deps.novnc.getStatus());
  });

  router.post('/novnc/relaunch', async (req, res) => {
    const schema = z.object({ url: z.string().url().optional(), accountId: z.string().optional() });
    const parsed = schema.safeParse(req.body ?? {});
    try {
      const account = parsed.success && parsed.data.accountId ? deps.accounts.getById(parsed.data.accountId) : null;
      const result = await deps.novnc.relaunchBrowser(parsed.success ? parsed.data.url : undefined, account);
      res.status(result.launched ? 200 : 500).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  router.get('/novnc/sessions', (_req, res) => {
    res.json({ sessions: deps.novnc.listSessions() });
  });

  router.post('/novnc/sessions', async (req, res) => {
    const schema = z.object({ accountId: z.string().min(1) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'accountId is required' });
      return;
    }
    const account = deps.accounts.getById(parsed.data.accountId);
    if (!account) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }
    const session = await deps.novnc.startSession(account, req.headers.host);
    res.json({ session });
  });

  router.delete('/novnc/sessions/:id', (req, res) => {
    const ok = deps.novnc.stopSession(req.params.id);
    res.json({ stopped: ok });
  });

  // Bidirectional clipboard bar & typing helpers for noVNC
  router.get('/novnc/clipboard', async (_req, res) => {
    try {
      const text = await deps.novnc.getClipboard();
      res.json({ text });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  router.post('/novnc/clipboard', async (req, res) => {
    const schema = z.object({ text: z.string() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'text string is required' });
      return;
    }
    try {
      await deps.novnc.setClipboard(parsed.data.text);
      res.json({ copied: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  router.post('/novnc/type', async (req, res) => {
    const schema = z.object({
      text: z.string(),
      mode: z.enum(['paste', 'type']).default('type'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'text is required' });
      return;
    }
    try {
      await deps.novnc.pasteOrType(parsed.data.text, parsed.data.mode);
      res.json({ sent: true, mode: parsed.data.mode });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  router.post('/novnc/navigate', async (req, res) => {
    const schema = z.object({
      url: z
        .string()
        .url()
        .refine((u) => /^https?:\/\//i.test(u), 'Only http:// and https:// URLs are allowed'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid http(s) URL is required' });
      return;
    }
    try {
      const result = await deps.novnc.navigateBrowser(parsed.data.url);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Auto-fill login form inside noVNC using optional saved encrypted credentials
  router.post('/novnc/autofill', async (req, res) => {
    const schema = z.object({ accountId: z.string().min(1) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'accountId is required' });
      return;
    }
    const account = deps.accounts.getById(parsed.data.accountId);
    if (!account) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }
    const creds = deps.accounts.loadLoginCredentials(account.id);
    if (!creds) {
      res.status(400).json({ error: 'No saved login credentials for this account. Open Accounts → Edit to save encrypted email & password.' });
      return;
    }
    try {
      const result = await deps.novnc.autoFillLogin(account.provider, creds.email, creds.password);
      res.status(result.ok ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // One-click "Save Signed-In Session" capture from the noVNC Chromium browser
  router.post('/novnc/capture', async (req, res) => {
    const schema = z.object({ accountId: z.string().min(1) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'accountId is required' });
      return;
    }
    const account = deps.accounts.getById(parsed.data.accountId);
    if (!account) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }
    if (account.provider === 'epic') {
      try {
        const cap = await deps.novnc.captureEpicAuthorizationCode(account);
        if (!cap.ok || !cap.code) {
          res.status(400).json({ error: cap.message });
          return;
        }
        const linked = await deps.epicProvider.completeOAuthCode(account.id, 'authorization_code', cap.code);
        res.status(linked.valid ? 200 : 400).json({
          saved: linked.valid,
          result: linked,
          account: deps.accounts.getById(account.id),
        });
        return;
      } catch (err) {
        res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
        return;
      }
    }
    // Steam: interactive profile persisted at /config/sessions/interactive
    deps.accounts.setAuthState(
      account.id,
      'pending',
      'Interactive Steam browser profile saved. Use Steam Guard login or import a refresh token to enable automated claiming.'
    );
    res.json({
      saved: true,
      result: { valid: true, message: 'Steam browser profile saved. For automated claiming, link your refresh token on the Accounts page.' },
      account: deps.accounts.getById(account.id),
    });
  });

  // ---- Claim Engine Jobs ----
  router.post('/jobs/run', async (req, res) => {
    const schema = z.object({
      scope: z.enum(['all', 'provider', 'account']).default('all'),
      provider: z.enum(['epic', 'steam', 'mock']).optional(),
      accountId: z.string().optional(),
      dryRun: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid job trigger payload' });
      return;
    }
    const { scope, provider, accountId, dryRun } = parsed.data;
    const trigger = scope === 'account' ? 'manual_account' : scope === 'provider' ? 'manual_provider' : 'manual_all';

    // Run asynchronously for snappy UI feedback unless sync=true requested
    if (req.query.sync === 'true') {
      const job = await deps.claimEngine.runJob({
        trigger,
        provider: scope === 'provider' ? provider : undefined,
        accountId: scope === 'account' ? accountId : undefined,
        forceDryRun: dryRun,
      });
      res.json({ job });
      return;
    }

    const promise = deps.claimEngine.runJob({
      trigger,
      provider: scope === 'provider' ? provider : undefined,
      accountId: scope === 'account' ? accountId : undefined,
      forceDryRun: dryRun,
    });
    promise.catch((err) => logger.error('jobs', `Background claim job failed: ${String(err)}`));
    res.status(202).json({ started: true, trigger, scope });
  });

  router.get('/jobs', (req, res) => {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 30)));
    res.json({ jobs: deps.claimEngine.listJobs(limit) });
  });

  router.get('/jobs/:id', (req, res) => {
    const job = deps.claimEngine.getJobById(req.params.id);
    if (!job) {
      res.status(404).json({ error: 'Job not found' });
      return;
    }
    res.json({ job, results: deps.claimEngine.getJobResults(job.id) });
  });

  // ---- Free Game Discovery ----
  router.get('/discovery/offers', (req, res) => {
    const cfg = deps.settings.get();
    const offers = deps.discovery.listOffers({
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      store: typeof req.query.store === 'string' ? req.query.store : undefined,
      sourceId: typeof req.query.source === 'string' ? req.query.source : undefined,
      contentType: typeof req.query.type === 'string' ? req.query.type : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      includeExpired: req.query.includeExpired === 'true' || cfg.discovery.showExpiredOffers,
    });

    const stores = Array.from(new Set(offers.map((o) => o.store))).sort((a, b) => a.localeCompare(b));
    res.json({
      offers,
      stores,
      total: offers.length,
      sources: deps.discovery.getSourceHealth(),
      adapterMeta: deps.discovery.getAdapterMeta(),
      lastRefreshAt: deps.discovery.getLastRefreshAt(),
      refreshing: deps.discovery.isRefreshing(),
      attribution: {
        label: 'Data aggregated with GamerPower.com',
        url: 'https://www.gamerpower.com/',
      },
    });
  });

  router.post('/discovery/refresh', async (_req, res) => {
    const summary = await deps.discovery.refreshAll();
    res.json({ summary });
  });

  router.get('/discovery/reviews', (_req, res) => {
    res.json({ reviews: deps.discovery.listPendingReviews() });
  });

  router.post('/discovery/reviews/:id', (req, res) => {
    const schema = z.object({ action: z.enum(['merge', 'dismiss']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'action must be "merge" or "dismiss"' });
      return;
    }
    const ok = deps.discovery.resolveReview(req.params.id, parsed.data.action);
    if (!ok) {
      res.status(404).json({ error: 'Review item not found' });
      return;
    }
    res.json({ resolved: true, action: parsed.data.action });
  });

  // ---- Owned Games Library ----
  router.get('/library', (req, res) => {
    const accountIdsParam = typeof req.query.accountIds === 'string' ? req.query.accountIds.split(',').filter(Boolean) : undefined;
    const sortRaw = typeof req.query.sort === 'string' ? req.query.sort : 'alpha_asc';
    const sort = sortRaw === 'alpha_desc' || sortRaw === 'recent' ? sortRaw : 'alpha_asc';

    const result = deps.library.query({
      accountId: typeof req.query.accountId === 'string' && req.query.accountId !== 'all' ? req.query.accountId : undefined,
      accountIds: accountIdsParam,
      store: typeof req.query.store === 'string' ? req.query.store : undefined,
      contentType: typeof req.query.type === 'string' ? req.query.type : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      sort,
    });
    res.json(result);
  });

  // ---- Controlled Cover Art Image Cache Proxy ----
  router.get('/images/proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    if (!rawUrl) {
      res.status(400).end();
      return;
    }
    const cached = await deps.imageCache.getOrFetch(rawUrl);
    if (!cached) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', cached.contentType);
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.sendFile(path.resolve(cached.filePath));
  });

  // ---- Structured Logs & SSE ----
  router.get('/logs', (req, res) => {
    const limit = Math.min(500, Math.max(10, Number(req.query.limit || 200)));
    const level = typeof req.query.level === 'string' && req.query.level !== 'all' ? req.query.level : null;
    const component = typeof req.query.component === 'string' && req.query.component !== 'all' ? req.query.component : null;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const clauses: string[] = [];
    const params: any[] = [];
    if (level) {
      clauses.push('level = ?');
      params.push(level);
    }
    if (component) {
      clauses.push('component = ?');
      params.push(component);
    }
    if (search) {
      clauses.push('LOWER(message) LIKE LOWER(?)');
      params.push(`%${search}%`);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = deps.db.raw
      .prepare(`SELECT * FROM logs ${where} ORDER BY id DESC LIMIT ?`)
      .all(...params, limit) as any[];

    res.json({
      logs: rows.map((r) => ({
        id: r.id,
        level: r.level,
        component: r.component,
        accountId: r.account_id ?? null,
        jobId: r.job_id ?? null,
        message: r.message,
        meta: r.meta_json ? JSON.parse(r.meta_json) : null,
        timestamp: r.timestamp,
      })),
    });
  });

  router.get('/events', (req, res) => {
    attachSseStream(req, res);
  });

  // ---- Settings ----
  router.get('/settings', (_req, res) => {
    res.json({
      settings: deps.settings.get(),
      sources: deps.discovery.getAdapterMeta(),
      vault: {
        algorithm: 'AES-256-GCM + HKDF-SHA256',
        keySource: deps.vault.keySource,
        keyFingerprint: deps.vault.getKeyFingerprint(),
      },
      envTimezone: deps.cfg.tz,
      novncEnabled: deps.novnc.isAvailable(),
    });
  });

  router.put('/settings', (req, res) => {
    const parsed = updateSettingsSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid settings payload', details: parsed.error.flatten() });
      return;
    }
    const current = deps.settings.get();
    const nextTz = parsed.data.schedule?.timezone ?? current.schedule.timezone;
    if (nextTz && !isValidTimezone(nextTz)) {
      res.status(400).json({ error: `Invalid IANA timezone: "${nextTz}"` });
      return;
    }
    const nextMode = parsed.data.schedule?.mode ?? current.schedule.mode;
    const nextCron = (parsed.data.schedule?.cronExpression ?? current.schedule.cronExpression).trim();
    if (nextMode === 'cron' && (!nextCron || !isValidCronExpression(nextCron, nextTz || 'UTC'))) {
      res.status(400).json({ error: `Invalid cron expression: "${nextCron}"` });
      return;
    }
    const updated = deps.settings.update(parsed.data as any);
    deps.scheduler.reload();
    logger.info('settings', 'Updated Claimora configuration and reloaded scheduler');
    res.json({ settings: updated, nextScheduledRunAt: deps.scheduler.getNextRunAt() });
  });

  return router;
}

export function attachSpaFallback(app: express.Express, webDistDir: string): void {
  if (!fs.existsSync(path.join(webDistDir, 'index.html'))) {
    app.get('/', (_req, res) => {
      res.status(200).send('<h1>Claimora API Running</h1><p>Build the frontend with <code>npm run build:web</code>.</p>');
    });
    return;
  }
  app.use(express.static(webDistDir, { index: false }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(webDistDir, 'index.html'));
  });
}
