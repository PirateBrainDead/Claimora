export type ProviderId = 'epic' | 'steam' | 'mock';
export type AccountAuthStatus = 'connected' | 'expired' | 'reauth_required' | 'error' | 'pending';
export type ContentType = 'game' | 'dlc' | 'beta' | 'loot' | 'other';
export type OfferStatus = 'active' | 'ending_soon' | 'expired';
export type ClaimOutcome = 'claimed' | 'already_owned' | 'skipped' | 'dry_run' | 'failed';

export interface SteamGuardChallengeState {
  accountId: string;
  type: 'email' | 'totp' | 'confirmation';
  domain?: string;
  message: string;
  createdAt: string;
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
  locked?: boolean;
  steamGuardChallenge?: SteamGuardChallengeState | null;
  createdAt: string;
  updatedAt: string;
}

export interface OfferSourceLink {
  id: string;
  canonicalOfferId: string;
  sourceId: string;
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
  primarySourceId: string;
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
  updatedAt: string;
}

export interface ClaimJobRecord {
  id: string;
  trigger: string;
  scopeProvider: ProviderId | null;
  scopeAccountId: string | null;
  status: 'running' | 'completed' | 'completed_with_errors' | 'failed';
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

export interface LogEntry {
  id: number;
  level: 'debug' | 'info' | 'warn' | 'error';
  component: string;
  accountId: string | null;
  jobId: string | null;
  message: string;
  meta: Record<string, unknown> | null;
  timestamp: string;
}

export interface SourceHealthRecord {
  sourceId: string;
  sourceName: string;
  enabled: boolean;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastStatus: 'ok' | 'error' | 'disabled' | 'never';
  lastError: string | null;
  offersFound: number;
  latencyMs: number | null;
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

export interface AppSettings {
  schedule: {
    runOnStart: boolean;
    startDelaySeconds: number;
    mode: 'daily' | 'cron' | 'disabled';
    dailyTime: string;
    cronExpression: string;
    timezone: string;
  };
  claimEngine: {
    globalConcurrency: number;
    perProviderConcurrency: { epic: number; steam: number; mock: number };
    minDelayMs: number;
    maxDelayMs: number;
    maxRetries: number;
    retryBaseDelayMs: number;
    globalRateLimitPerMinute: number;
    perAccountRateLimitPerMinute: number;
    defaultDryRunForNewAccounts: boolean;
  };
  filters: {
    includeFullGames: boolean;
    includeDlc: boolean;
    includeBeta: boolean;
    includeLoot: boolean;
    excludedStores: string[];
    excludedSources: string[];
    minRemainingMinutes: number;
    regionFilter: string;
    platformFilter: string[];
  };
  providerFilters: {
    epic: { includeFullGames: boolean; includeDlc: boolean; includeBeta: boolean; includeLoot: boolean };
    steam: { includeFullGames: boolean; includeDlc: boolean; includeBeta: boolean; includeLoot: boolean };
  };
  discovery: {
    refreshIntervalMinutes: number;
    enabledSources: Record<string, boolean>;
    showExpiredOffers: boolean;
  };
  ui: {
    defaultLibraryView: 'grid' | 'list';
  };
}

export interface DashboardPayload {
  app: string;
  version: string;
  timezone: string;
  scheduleMode: string;
  nextScheduledRunAt: string | null;
  lastJob: ClaimJobRecord | null;
  recentJobs: ClaimJobRecord[];
  metrics: {
    totalAccounts: number;
    connectedAccounts: number;
    needsAttentionCount: number;
    totalOwnedGames: number;
    activeFreeOffers: number;
    endingSoonCount: number;
    claimedToday: number;
    claimedAllTime: number;
    pendingDedupReviews: number;
    healthySources: number;
    enabledSources: number;
  };
  needsAttention: AccountRecord[];
  endingSoon: CanonicalOfferRecord[];
  sourceHealth: SourceHealthRecord[];
  lastDiscoveryRefreshAt: string | null;
  discoveryRefreshing: boolean;
  runningJobs: number;
  novncEnabled: boolean;
  vault: { algorithm: string; keySource: string; keyFingerprint: string };
  attribution: { gamerpower: { label: string; url: string } };
}
