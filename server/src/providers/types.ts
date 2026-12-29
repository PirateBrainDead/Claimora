import type { AccountRecord, ContentType, OwnedGameRecord, ProviderId } from '../types.js';

export interface ClaimableOffer {
  offerId: string;
  title: string;
  normalizedTitle: string;
  contentType: ContentType;
  store: string;
  platform: string;
  claimUrl: string;
  endsAt: string | null;
  regionRestrictions: string | null;
  coverUrl: string | null;
  externalIds?: Record<string, string>;
  namespace?: string;
  metadata?: Record<string, unknown>;
}

export interface SessionValidationResult {
  valid: boolean;
  status: 'connected' | 'expired' | 'reauth_required' | 'error';
  message: string;
  identity?: string;
  displayName?: string;
}

export interface ClaimAttemptResult {
  outcome: 'claimed' | 'already_owned' | 'skipped' | 'failed';
  reason: string;
  errorCode?:
    | 'SESSION_EXPIRED'
    | 'REGION_RESTRICTED'
    | 'UNAVAILABLE'
    | 'PROVIDER_CHANGED'
    | 'STEAM_GUARD_REQUIRED'
    | 'RATE_LIMITED'
    | 'TRANSIENT'
    | 'CAPTCHA_REQUIRED'
    | 'MANUAL_CLAIM_REQUIRED';
  retryable?: boolean;
}

export interface ClaimProvider {
  readonly id: ProviderId;
  readonly displayName: string;
  validateSession(account: AccountRecord): Promise<SessionValidationResult>;
  fetchFreeOffers(account: AccountRecord): Promise<ClaimableOffer[]>;
  claimOffer(account: AccountRecord, offer: ClaimableOffer): Promise<ClaimAttemptResult>;
  fetchLibrary(account: AccountRecord): Promise<
    Array<{
      externalId: string;
      title: string;
      normalizedTitle: string;
      store: string;
      platform: string;
      contentType: ContentType;
      coverUrl: string | null;
      storeUrl: string | null;
      acquiredAt: string | null;
      metadata?: Record<string, unknown>;
    }>
  >;
}

export type { OwnedGameRecord };
