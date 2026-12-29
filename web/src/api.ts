import type {
  AccountRecord,
  AppSettings,
  CanonicalOfferRecord,
  ClaimJobRecord,
  ClaimResultRecord,
  DashboardPayload,
  DedupReviewRecord,
  LogEntry,
  NoVncSessionRecord,
  OwnedGameRecord,
  ProviderId,
  SourceHealthRecord,
} from './types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const err = (await res.json()) as { error?: string };
      if (err.error) msg = err.error;
    } catch {
      // Fallback to status string
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export const api = {
  getDashboard: () => request<DashboardPayload>('/api/dashboard'),

  getAccounts: () => request<{ accounts: AccountRecord[] }>('/api/accounts'),
  createAccount: (payload: {
    provider: ProviderId;
    label: string;
    identity?: string | null;
    dryRun?: boolean;
    enabled?: boolean;
    claimSettings?: Partial<AccountRecord['claimSettings']>;
  }) => request<{ account: AccountRecord }>('/api/accounts', { method: 'POST', body: JSON.stringify(payload) }),
  updateAccount: (id: string, patch: Partial<AccountRecord>) =>
    request<{ account: AccountRecord }>(`/api/accounts/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteAccount: (id: string) => request<{ deleted: boolean }>(`/api/accounts/${id}`, { method: 'DELETE' }),
  saveAccountCredentials: (id: string, email: string, password: string) =>
    request<{ saved: boolean; hasSavedCredentials: boolean; savedCredentialEmail: string | null }>(`/api/accounts/${id}/credentials`, {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  clearAccountCredentials: (id: string) =>
    request<{ deleted: boolean }>(`/api/accounts/${id}/credentials`, { method: 'DELETE' }),
  autoFillNoVncLogin: (accountId: string) =>
    request<{ ok: boolean; message: string }>('/api/novnc/autofill', {
      method: 'POST',
      body: JSON.stringify({ accountId }),
    }),
  refreshAccountLibrary: (id: string) =>
    request<{ synced: number; account: AccountRecord }>(`/api/accounts/${id}/refresh-library`, { method: 'POST' }),

  startEpicDeviceAuth: (id: string) =>
    request<{
      challenge: {
        deviceCode: string;
        userCode: string;
        verificationUri: string;
        verificationUriComplete: string;
        expiresIn: number;
      };
    }>(`/api/accounts/${id}/epic/device-auth`, { method: 'POST' }),
  completeEpicOAuth: (id: string, grantType: 'device_code' | 'authorization_code', code: string) =>
    request<{ result: { valid: boolean; message: string }; account: AccountRecord }>(`/api/accounts/${id}/epic/complete`, {
      method: 'POST',
      body: JSON.stringify({ grantType, code }),
    }),

  steamLogin: (id: string, accountName: string, password: string, authCode?: string) =>
    request<{ result: { status: string; message: string }; account: AccountRecord }>(`/api/accounts/${id}/steam/login`, {
      method: 'POST',
      body: JSON.stringify({ accountName, password, authCode }),
    }),
  steamSubmitGuard: (id: string, code: string) =>
    request<{ submitted: boolean }>(`/api/accounts/${id}/steam/guard`, { method: 'POST', body: JSON.stringify({ code }) }),
  steamImportToken: (id: string, accountName: string, refreshToken: string) =>
    request<{ stored: boolean; account: AccountRecord }>(`/api/accounts/${id}/steam/token`, {
      method: 'POST',
      body: JSON.stringify({ accountName, refreshToken }),
    }),

  runJob: (payload: { scope: 'all' | 'provider' | 'account'; provider?: ProviderId; accountId?: string; dryRun?: boolean }) =>
    request<{ started?: boolean; job?: ClaimJobRecord }>('/api/jobs/run', { method: 'POST', body: JSON.stringify(payload) }),
  getJobs: (limit = 30) => request<{ jobs: ClaimJobRecord[] }>(`/api/jobs?limit=${limit}`),
  getJobDetail: (id: string) => request<{ job: ClaimJobRecord; results: ClaimResultRecord[] }>(`/api/jobs/${id}`),

  getOffers: (params?: { search?: string; store?: string; source?: string; type?: string; status?: string; includeExpired?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.store && params.store !== 'all') qs.set('store', params.store);
    if (params?.source && params.source !== 'all') qs.set('source', params.source);
    if (params?.type && params.type !== 'all') qs.set('type', params.type);
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    if (params?.includeExpired) qs.set('includeExpired', 'true');
    return request<{
      offers: CanonicalOfferRecord[];
      stores: string[];
      total: number;
      sources: SourceHealthRecord[];
      lastRefreshAt: string | null;
      refreshing: boolean;
      attribution: { label: string; url: string };
    }>(`/api/discovery/offers?${qs.toString()}`);
  },
  refreshDiscovery: () =>
    request<{ summary: { sourcesRun: number; rawOffers: number; canonicalOffers: number; errors: string[] } }>(
      '/api/discovery/refresh',
      { method: 'POST' }
    ),
  getReviews: () => request<{ reviews: DedupReviewRecord[] }>('/api/discovery/reviews'),
  resolveReview: (id: string, action: 'merge' | 'dismiss') =>
    request<{ resolved: boolean }>(`/api/discovery/reviews/${id}`, { method: 'POST', body: JSON.stringify({ action }) }),

  getLibrary: (params: { accountId?: string; accountIds?: string[]; store?: string; type?: string; search?: string; sort?: string }) => {
    const qs = new URLSearchParams();
    if (params.accountId) qs.set('accountId', params.accountId);
    if (params.accountIds?.length) qs.set('accountIds', params.accountIds.join(','));
    if (params.store && params.store !== 'all') qs.set('store', params.store);
    if (params.type && params.type !== 'all') qs.set('type', params.type);
    if (params.search) qs.set('search', params.search);
    if (params.sort) qs.set('sort', params.sort);
    return request<{ games: OwnedGameRecord[]; total: number; stores: string[] }>(`/api/library?${qs.toString()}`);
  },

  getLogs: (params?: { level?: string; component?: string; search?: string; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.level && params.level !== 'all') qs.set('level', params.level);
    if (params?.component && params.component !== 'all') qs.set('component', params.component);
    if (params?.search) qs.set('search', params.search);
    qs.set('limit', String(params?.limit ?? 200));
    return request<{ logs: LogEntry[] }>(`/api/logs?${qs.toString()}`);
  },

  getNoVncStatus: () =>
    request<{
      enabled: boolean;
      port: number;
      publicUrl: string | null;
      activeAccountId?: string | null;
      browser?: { running: boolean; cdpReachable: boolean; logTail: string | null };
      activeSessions: NoVncSessionRecord[];
    }>('/api/novnc/status'),
  relaunchNoVncBrowser: (url?: string, accountId?: string) =>
    request<{ launched: boolean; message: string; activeAccountId?: string | null; logTail: string | null }>('/api/novnc/relaunch', {
      method: 'POST',
      body: JSON.stringify({ ...(url ? { url } : {}), ...(accountId ? { accountId } : {}) }),
    }),
  startNoVncSession: (accountId: string) =>
    request<{ session: NoVncSessionRecord }>('/api/novnc/sessions', { method: 'POST', body: JSON.stringify({ accountId }) }),
  stopNoVncSession: (id: string) => request<{ stopped: boolean }>(`/api/novnc/sessions/${id}`, { method: 'DELETE' }),
  getNoVncClipboard: () => request<{ text: string }>('/api/novnc/clipboard'),
  setNoVncClipboard: (text: string) =>
    request<{ copied: boolean }>('/api/novnc/clipboard', { method: 'POST', body: JSON.stringify({ text }) }),
  typeInNoVnc: (text: string, mode: 'paste' | 'type' = 'type') =>
    request<{ sent: boolean }>('/api/novnc/type', { method: 'POST', body: JSON.stringify({ text, mode }) }),
  navigateNoVnc: (url: string) =>
    request<{ navigated: boolean; method: string }>('/api/novnc/navigate', { method: 'POST', body: JSON.stringify({ url }) }),
  captureNoVncSession: (accountId: string) =>
    request<{ saved: boolean; result: { valid: boolean; message: string }; account: AccountRecord }>('/api/novnc/capture', {
      method: 'POST',
      body: JSON.stringify({ accountId }),
    }),

  getSettings: () =>
    request<{
      settings: AppSettings;
      sources: Array<{ id: string; name: string; category: string; authoritative: boolean; defaultEnabled: boolean }>;
      vault: { algorithm: string; keySource: string; keyFingerprint: string };
      envTimezone: string;
      novncEnabled: boolean;
    }>('/api/settings'),
  saveSettings: (patch: Partial<AppSettings>) =>
    request<{ settings: AppSettings; nextScheduledRunAt: string | null }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),
};
