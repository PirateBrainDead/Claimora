import { Cron } from 'croner';
import { logger } from '../logger.js';
import type { ScheduleSettings } from '../types.js';
import type { AccountService } from './accountService.js';
import type { ClaimEngine } from './claimEngine.js';
import type { SettingsService } from './settingsService.js';

export function buildCronExpression(schedule: { mode: 'daily' | 'cron' | 'disabled'; dailyTime: string; cronExpression: string }): string | null {
  if (schedule.mode === 'disabled') return null;
  if (schedule.mode === 'cron') {
    const trimmed = schedule.cronExpression.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  // daily HH:MM
  const m = /^(\d{1,2}):(\d{2})$/.exec(schedule.dailyTime.trim());
  if (!m) return '0 9 * * *';
  const hour = Math.min(23, Math.max(0, Number(m[1])));
  const minute = Math.min(59, Math.max(0, Number(m[2])));
  return `${minute} ${hour} * * *`;
}

export function isValidTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function isValidCronExpression(expr: string, timezone = 'UTC'): boolean {
  const safeTz = isValidTimezone(timezone) ? timezone : 'UTC';
  try {
    const job = new Cron(expr, { timezone: safeTz, paused: true });
    job.stop();
    return true;
  } catch {
    return false;
  }
}

export function buildDiscoveryCronExpression(intervalMinutes: number): string {
  const interval = Math.max(15, intervalMinutes || 60);
  if (interval < 60) return `*/${interval} * * * *`;
  const hours = Math.floor(interval / 60);
  if (hours >= 24) return '0 0 * * *';
  return `0 */${hours} * * *`;
}

export function computeNextRunIso(schedule: ScheduleSettings): string | null {
  const expr = buildCronExpression(schedule);
  if (!expr) return null;
  const tz = isValidTimezone(schedule.timezone || 'UTC') ? schedule.timezone || 'UTC' : 'UTC';
  try {
    const job = new Cron(expr, { timezone: tz, paused: true });
    const next = job.nextRun();
    job.stop();
    return next ? next.toISOString() : null;
  } catch {
    return null;
  }
}

export class ClaimScheduler {
  private mainCron: Cron | null = null;
  private discoveryCron: Cron | null = null;
  private accountCrons = new Map<string, Cron>();
  private startupTimer: NodeJS.Timeout | null = null;
  private discoveryFn: (() => Promise<unknown>) | null = null;

  constructor(
    private readonly settings: SettingsService,
    private readonly accounts: AccountService,
    private readonly claimEngine: ClaimEngine
  ) {}

  setDiscoveryCallback(fn: () => Promise<unknown>): void {
    this.discoveryFn = fn;
  }

  start(): void {
    this.reload();
    const cfg = this.settings.get();
    if (cfg.schedule.runOnStart) {
      const delayMs = Math.max(0, cfg.schedule.startDelaySeconds) * 1000;
      logger.info('scheduler', `Scheduled container-start claim run in ${cfg.schedule.startDelaySeconds}s`);
      this.startupTimer = setTimeout(() => {
        void this.claimEngine.runJob({ trigger: 'startup' });
      }, delayMs);
    }
  }

  reload(): void {
    this.stopCronsOnly();
    const cfg = this.settings.get();
    const rawTz = cfg.schedule.timezone || 'UTC';
    const tz = isValidTimezone(rawTz) ? rawTz : 'UTC';
    if (tz !== rawTz) {
      logger.warn('scheduler', `Invalid timezone "${rawTz}"; falling back to UTC`);
    }
    const expr = buildCronExpression(cfg.schedule);

    if (expr) {
      try {
        this.mainCron = new Cron(expr, { timezone: tz }, () => {
          logger.info('scheduler', `Executing scheduled claim run (${expr}, TZ=${tz})`);
          void this.claimEngine.runJob({ trigger: 'scheduled' });
        });
        logger.info('scheduler', `Main schedule active: "${expr}" (${tz}), next=${this.getNextRunAt()}`);
      } catch (err) {
        logger.error('scheduler', `Invalid cron expression "${expr}": ${err instanceof Error ? err.message : String(err)}`);
      }
    } else {
      logger.info('scheduler', 'Main schedule disabled');
    }

    // Per-account schedule overrides
    for (const acc of this.accounts.list({ enabledOnly: true })) {
      if (!acc.scheduleOverride?.enabled) continue;
      const accExpr = buildCronExpression({
        mode: acc.scheduleOverride.mode,
        dailyTime: acc.scheduleOverride.dailyTime,
        cronExpression: acc.scheduleOverride.cronExpression,
      });
      if (!accExpr) continue;
      try {
        const job = new Cron(accExpr, { timezone: tz }, () => {
          logger.info('scheduler', `Executing override schedule for "${acc.label}" (${accExpr})`, { accountId: acc.id });
          void this.claimEngine.runJob({ trigger: 'scheduled', accountId: acc.id });
        });
        this.accountCrons.set(acc.id, job);
      } catch (err) {
        logger.error('scheduler', `Invalid override schedule for "${acc.label}": ${err instanceof Error ? err.message : String(err)}`, {
          accountId: acc.id,
        });
      }
    }

    // Discovery refresh cadence
    if (this.discoveryFn) {
      const discoveryExpr = buildDiscoveryCronExpression(cfg.discovery.refreshIntervalMinutes || 60);
      try {
        this.discoveryCron = new Cron(discoveryExpr, { timezone: tz }, () => {
          void this.discoveryFn?.();
        });
      } catch (err) {
        logger.error('scheduler', `Invalid discovery cron expression "${discoveryExpr}": ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  getNextRunAt(): string | null {
    if (this.mainCron) {
      const next = this.mainCron.nextRun();
      if (next) return next.toISOString();
    }
    return computeNextRunIso(this.settings.get().schedule);
  }

  private stopCronsOnly(): void {
    this.mainCron?.stop();
    this.mainCron = null;
    this.discoveryCron?.stop();
    this.discoveryCron = null;
    for (const job of this.accountCrons.values()) {
      job.stop();
    }
    this.accountCrons.clear();
  }

  stop(): void {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    this.stopCronsOnly();
  }
}
