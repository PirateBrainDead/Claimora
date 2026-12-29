import type { ClaimoraDatabase } from '../db/index.js';
import type { AppSettings, DiscoverySourceId } from '../types.js';

export const ALL_DISCOVERY_SOURCES: Array<{ id: DiscoverySourceId; name: string; defaultEnabled: boolean; category: 'direct' | 'community' | 'storefront' }> = [
  { id: 'epic', name: 'Epic Games Store', defaultEnabled: true, category: 'direct' },
  { id: 'steam', name: 'Steam', defaultEnabled: true, category: 'direct' },
  { id: 'gamerpower', name: 'GamerPower', defaultEnabled: true, category: 'community' },
  { id: 'freegamefindings', name: 'r/FreeGameFindings', defaultEnabled: true, category: 'community' },
  { id: 'indiegala', name: 'IndieGala', defaultEnabled: true, category: 'storefront' },
  { id: 'playstation', name: 'PlayStation Store', defaultEnabled: true, category: 'storefront' },
  { id: 'xbox', name: 'Xbox Store', defaultEnabled: true, category: 'storefront' },
  { id: 'fanatical', name: 'Fanatical', defaultEnabled: true, category: 'storefront' },
  { id: 'humble', name: 'Humble Bundle', defaultEnabled: true, category: 'storefront' },
  { id: 'lenovo', name: 'Lenovo Gaming', defaultEnabled: true, category: 'storefront' },
  { id: 'ubisoft', name: 'Ubisoft Store', defaultEnabled: true, category: 'storefront' },
  { id: 'steamdb', name: 'SteamDB', defaultEnabled: false, category: 'storefront' },
];

export function buildDefaultSettings(defaultTz: string): AppSettings {
  const enabledSources = {} as Record<DiscoverySourceId, boolean>;
  for (const s of ALL_DISCOVERY_SOURCES) {
    enabledSources[s.id] = s.defaultEnabled;
  }
  return {
    schedule: {
      runOnStart: true,
      startDelaySeconds: 20,
      mode: 'daily',
      dailyTime: '09:00',
      cronExpression: '0 9 * * *',
      timezone: defaultTz || 'UTC',
    },
    claimEngine: {
      globalConcurrency: 2,
      perProviderConcurrency: {
        epic: 1,
        steam: 1,
        mock: 2,
      },
      minDelayMs: 1200,
      maxDelayMs: 3200,
      maxRetries: 3,
      retryBaseDelayMs: 1000,
      globalRateLimitPerMinute: 30,
      perAccountRateLimitPerMinute: 12,
      defaultDryRunForNewAccounts: true,
    },
    filters: {
      includeFullGames: true,
      includeDlc: true,
      includeBeta: false,
      includeLoot: false,
      excludedStores: [],
      excludedSources: [],
      minRemainingMinutes: 15,
      regionFilter: '',
      platformFilter: [],
    },
    providerFilters: {
      epic: {
        includeFullGames: true,
        includeDlc: true,
        includeBeta: false,
        includeLoot: false,
      },
      steam: {
        includeFullGames: true,
        includeDlc: true,
        includeBeta: false,
        includeLoot: false,
      },
    },
    discovery: {
      refreshIntervalMinutes: 60,
      enabledSources,
      showExpiredOffers: false,
    },
    ui: {
      defaultLibraryView: 'grid',
    },
  };
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function deepMerge<T extends Record<string, any>>(base: T, patch: Partial<T>): T {
  const out: any = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (FORBIDDEN_KEYS.has(k) || v === undefined) continue;
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) {
      out[k] = deepMerge(base[k], v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export class SettingsService {
  private readonly defaults: AppSettings;

  constructor(private readonly db: ClaimoraDatabase, defaultTz: string) {
    this.defaults = buildDefaultSettings(defaultTz);
  }

  get(): AppSettings {
    const row = this.db.raw.prepare('SELECT value_json FROM settings WHERE key = ?').get('app_settings') as
      | { value_json: string }
      | undefined;
    if (!row) return structuredClone(this.defaults);
    try {
      const parsed = JSON.parse(row.value_json) as Partial<AppSettings>;
      return deepMerge(this.defaults, parsed);
    } catch {
      return structuredClone(this.defaults);
    }
  }

  update(patch: Partial<AppSettings>): AppSettings {
    const next = deepMerge(this.get(), patch);
    this.db.raw
      .prepare(
        `INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run('app_settings', JSON.stringify(next), new Date().toISOString());
    return next;
  }

  getDefaults(): AppSettings {
    return structuredClone(this.defaults);
  }
}
