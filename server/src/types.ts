export type ProviderId = 'epic' | 'steam' | 'mock';
export type AccountAuthStatus = 'connected' | 'expired' | 'reauth_required' | 'error' | 'pending';
export type ContentType = 'game' | 'dlc' | 'beta' | 'loot' | 'other';
export type OfferStatus = 'active' | 'ending_soon' | 'expired';
export type ClaimOutcome = 'claimed' | 'already_owned' | 'skipped' | 'dry_run' | 'failed';
export type JobTrigger = 'startup' | 'scheduled' | 'manual_all' | 'manual_provider' | 'manual_account';
export type JobStatus = 'running' | 'completed' | 'completed_with_errors' | 'failed';
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type DiscoverySourceId =
  | 'epic'
  | 'steam'
  | 'gamerpower'
  | 'freegamefindings'
  | 'indiegala'
  | 'playstation'
  | 'xbox'
  | 'fanatical'
  | 'humble'
  | 'lenovo'
  | 'ubisoft'
  | 'steamdb';

export interface ContentFilterSettings {
  includeFullGames: boolean;
  includeDlc: boolean;
  includeBeta: boolean;
  includeLoot: boolean;
  excludedStores: string[];
  excludedSources: string[];
  minRemainingMinutes: number;
  regionFilter: string; // e.g. "" for any, or "US", "EU", "GLOBAL"
  platformFilter: string[]; // empty = all
}

export interface ProviderFilterSettings {
  includeFullGames: boolean;
  includeDlc: boolean;
  includeBeta: boolean;
  includeLoot: boolean;
}

export interface ScheduleSettings {
  runOnStart: boolean;
  startDelaySeconds: number;
  mode: 'daily' | 'cron' | 'disabled';
  dailyTime: string; // HH:MM
  cronExpression: string;
  timezone: string;
}

export interface ClaimEngineSettings {
  globalConcurrency: number;
  perProviderConcurrency: {
    epic: number;
    steam: number;
    mock: number;
  };
  minDelayMs: number;
  maxDelayMs: number;
  maxRetries: number;
  retryBaseDelayMs: number;
  globalRateLimitPerMinute: number;
  perAccountRateLimitPerMinute: number;
  defaultDryRunForNewAccounts: boolean;
}

export interface DiscoverySettings {
  refreshIntervalMinutes: number;
  enabledSources: Record<DiscoverySourceId, boolean>;
  showExpiredOffers: boolean;
}

export interface AppSettings {
  schedule: ScheduleSettings;
  claimEngine: ClaimEngineSettings;
  filters: ContentFilterSettings;
  providerFilters: {
    epic: ProviderFilterSettings;
    steam: ProviderFilterSettings;
  };
  discovery: DiscoverySettings;
  ui: {
    defaultLibraryView: 'grid' | 'list';
  };
}

export interface AccountRecord {
  id: string;
  provider: ProviderId;
  label: string;
  identity: string | null;
  displayName: string | null;
  authStatus: AccountAuthStatus;
  authMessage: string | null;
  lastLoginAt: string | null;
  lastClaimRunAt: string | null;
  lastLibrarySyncAt: string | null;
  enabled: boolean;
  dryRun: boolean;
  claimSettings: {
    includeFullGames: boolean;
    includeDlc: boolean;
    includeBeta: boolean;
    includeLoot: boolean;
  };
  scheduleOverride: {
    enabled: boolean;
    mode: 'daily' | 'cron';
    dailyTime: string;
    cronExpression: string;
  } | null;
  sessionDir: string;
  gameCount: number;
  hasSavedCredentials?: boolean;
  savedCredentialEmail?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OwnedGameRecord {
  id: string;
  accountId: string;
  accountLabel?: string;
  provider: ProviderId;
  store: string;
  platform: string;
  externalId: string;
  title: string;
  normalizedTitle: string;
  contentType: ContentType;
  coverUrl: string | null;
  cachedCoverUrl: string | null;
  storeUrl: string | null;
  acquiredAt: string | null;
  metadataJson: string | null;
  updatedAt: string;
}

export interface NormalizedOffer {
  canonicalTitle: string;
  normalizedTitle: string;
  contentType: ContentType;
  store: string;
  platform: string;
  originalUrl: string;
  claimUrl: string;
  startsAt: string | null;
  endsAt: string | null;
  regionRestrictions: string | null;
  coverUrl: string | null;
  status: OfferStatus;
  sourceName: string;
  sourceId: DiscoverySourceId;
  externalIds: Record<string, string>;
  worth: string | null;
  description: string | null;
  instructions: string | null;
  baseGameTitle: string | null;
  isAuthoritative: boolean;
  rawPayload?: Record<string, unknown>;
}

export interface OfferSourceLink {
  id: string;
  canonicalOfferId: string;
  sourceId: DiscoverySourceId;
  sourceName: string;
  originalUrl: string;
  claimUrl: string;
  externalIds: Record<string, string>;
  isPrimary: boolean;
  isAuthoritative: boolean;
  discoveredAt: string;
}

export interface CanonicalOfferRecord {
  id: string;
  canonicalTitle: string;
  normalizedTitle: string;
  contentType: ContentType;
  store: string;
  platform: string;
  primarySourceId: DiscoverySourceId;
  primarySourceName: string;
  primaryClaimUrl: string;
  primaryOriginalUrl: string;
  startsAt: string | null;
  endsAt: string | null;
  regionRestrictions: string | null;
  coverUrl: string | null;
  cachedCoverUrl: string | null;
  status: OfferStatus;
  worth: string | null;
  description: string | null;
  instructions: string | null;
  externalIds: Record<string, string>;
  needsReview: boolean;
  baseGameTitle: string | null;
  sources: OfferSourceLink[];
  claimedOn: Array<{
    accountId: string;
    label: string;
    provider: ProviderId;
    status: 'claimed' | 'owned';
  }>;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface DedupReviewRecord {
  id: string;
  leftOfferId: string;
  leftTitle: string;
  leftStore: string;
  leftSource: string;
  rightOfferId: string;
  rightTitle: string;
  rightStore: string;
  rightSource: string;
  similarityScore: number;
  reason: string;
  status: 'pending' | 'merged' | 'dismissed';
  createdAt: string;
}

export interface ClaimResultRecord {
  id: string;
  jobId: string;
  accountId: string;
  accountLabel: string;
  provider: ProviderId;
  offerId: string;
  offerTitle: string;
  contentType: ContentType;
  status: ClaimOutcome;
  reason: string | null;
  errorCode: string | null;
  claimUrl: string | null;
  dryRun: boolean;
  attemptedAt: string;
}

export interface ClaimJobRecord {
  id: string;
  trigger: JobTrigger;
  scopeProvider: ProviderId | null;
  scopeAccountId: string | null;
  status: JobStatus;
  dryRun: boolean;
  startedAt: string;
  finishedAt: string | null;
  totalAccounts: number;
  claimedCount: number;
  alreadyOwnedCount: number;
  skippedCount: number;
  dryRunCount: number;
  failedCount: number;
  summary: string | null;
}

export interface LogEntry {
  id: number;
  level: LogLevel;
  component: string;
  accountId: string | null;
  jobId: string | null;
  message: string;
  meta: Record<string, unknown> | null;
  timestamp: string;
}

export interface SourceHealthRecord {
  sourceId: DiscoverySourceId;
  sourceName: string;
  enabled: boolean;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastStatus: 'ok' | 'error' | 'disabled' | 'never';
  lastError: string | null;
  offersFound: number;
  latencyMs: number | null;
}

export interface NoVncSessionRecord {
  id: string;
  accountId: string;
  provider: ProviderId;
  status: 'starting' | 'active' | 'stopped' | 'unavailable';
  url: string | null;
  targetUrl: string;
  message: string;
  startedAt: string;
  expiresAt: string | null;
}
