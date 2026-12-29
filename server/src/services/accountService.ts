import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ClaimoraDatabase } from '../db/index.js';
import type { SecretVault } from '../crypto.js';
import type { AccountAuthStatus, AccountRecord, ProviderId } from '../types.js';
import type { SettingsService } from './settingsService.js';

export interface CreateAccountInput {
  provider: ProviderId;
  label: string;
  identity?: string | null;
  displayName?: string | null;
  enabled?: boolean;
  dryRun?: boolean;
  claimSettings?: Partial<AccountRecord['claimSettings']>;
  scheduleOverride?: AccountRecord['scheduleOverride'];
}

export interface UpdateAccountInput {
  label?: string;
  identity?: string | null;
  displayName?: string | null;
  authStatus?: AccountAuthStatus;
  authMessage?: string | null;
  enabled?: boolean;
  dryRun?: boolean;
  claimSettings?: Partial<AccountRecord['claimSettings']>;
  scheduleOverride?: AccountRecord['scheduleOverride'];
}

export class AccountService {
  constructor(
    private readonly db: ClaimoraDatabase,
    private readonly vault: SecretVault,
    private readonly sessionsDir: string,
    private readonly settings: SettingsService
  ) {}

  private mapRow(row: any): AccountRecord {
    const countRow = this.db.raw
      .prepare('SELECT COUNT(*) as cnt FROM owned_games WHERE account_id = ?')
      .get(row.id) as { cnt: number };
    return {
      id: row.id,
      provider: row.provider as ProviderId,
      label: row.label,
      identity: row.identity ?? null,
      displayName: row.display_name ?? null,
      authStatus: row.auth_status as AccountAuthStatus,
      authMessage: row.auth_message ?? null,
      lastLoginAt: row.last_login_at ?? null,
      lastClaimRunAt: row.last_claim_run_at ?? null,
      lastLibrarySyncAt: row.last_library_sync_at ?? null,
      enabled: Boolean(row.enabled),
      dryRun: Boolean(row.dry_run),
      claimSettings: JSON.parse(row.claim_settings_json),
      scheduleOverride: row.schedule_override_json ? JSON.parse(row.schedule_override_json) : null,
      sessionDir: row.session_dir,
      gameCount: Number(countRow?.cnt ?? 0),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  list(filter?: { provider?: ProviderId; enabledOnly?: boolean }): AccountRecord[] {
    const clauses: string[] = [];
    const params: any[] = [];
    if (filter?.provider) {
      clauses.push('provider = ?');
      params.push(filter.provider);
    }
    if (filter?.enabledOnly) {
      clauses.push('enabled = 1');
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.db.raw
      .prepare(`SELECT * FROM accounts ${where} ORDER BY provider ASC, label COLLATE NOCASE ASC`)
      .all(...params);
    return rows.map((r) => this.mapRow(r));
  }

  getById(id: string): AccountRecord | null {
    const row = this.db.raw.prepare('SELECT * FROM accounts WHERE id = ?').get(id);
    return row ? this.mapRow(row) : null;
  }

  create(input: CreateAccountInput): AccountRecord {
    const id = `${input.provider}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const now = new Date().toISOString();
    const appSettings = this.settings.get();
    const providerDefaults =
      input.provider === 'epic'
        ? appSettings.providerFilters.epic
        : input.provider === 'steam'
          ? appSettings.providerFilters.steam
          : { includeFullGames: true, includeDlc: true, includeBeta: false, includeLoot: false };

    const claimSettings: AccountRecord['claimSettings'] = {
      includeFullGames: input.claimSettings?.includeFullGames ?? providerDefaults.includeFullGames,
      includeDlc: input.claimSettings?.includeDlc ?? providerDefaults.includeDlc,
      includeBeta: input.claimSettings?.includeBeta ?? providerDefaults.includeBeta,
      includeLoot: input.claimSettings?.includeLoot ?? providerDefaults.includeLoot,
    };

    const sessionDir = path.join(this.sessionsDir, input.provider, id);
    fs.mkdirSync(sessionDir, { recursive: true });

    // Safety boundary: dry-run enabled by default for newly added accounts unless explicitly set false
    const dryRun = input.dryRun ?? appSettings.claimEngine.defaultDryRunForNewAccounts;
    const initialAuth: AccountAuthStatus = input.provider === 'mock' ? 'connected' : 'pending';

    this.db.raw
      .prepare(
        `INSERT INTO accounts (
          id, provider, label, identity, display_name, auth_status, auth_message,
          enabled, dry_run, claim_settings_json, schedule_override_json, session_dir,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.provider,
        input.label.trim(),
        input.identity ?? null,
        input.displayName ?? null,
        initialAuth,
        input.provider === 'mock' ? 'Mock session ready' : 'Not yet authenticated',
        input.enabled === false ? 0 : 1,
        dryRun ? 1 : 0,
        JSON.stringify(claimSettings),
        input.scheduleOverride ? JSON.stringify(input.scheduleOverride) : null,
        sessionDir,
        now,
        now
      );

    return this.getById(id)!;
  }

  update(id: string, input: UpdateAccountInput): AccountRecord | null {
    const existing = this.getById(id);
    if (!existing) return null;
    const now = new Date().toISOString();
    const mergedClaimSettings = input.claimSettings
      ? { ...existing.claimSettings, ...input.claimSettings }
      : existing.claimSettings;

    this.db.raw
      .prepare(
        `UPDATE accounts SET
          label = ?, identity = ?, display_name = ?, auth_status = ?, auth_message = ?,
          enabled = ?, dry_run = ?, claim_settings_json = ?, schedule_override_json = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        input.label !== undefined ? input.label.trim() : existing.label,
        input.identity !== undefined ? input.identity : existing.identity,
        input.displayName !== undefined ? input.displayName : existing.displayName,
        input.authStatus !== undefined ? input.authStatus : existing.authStatus,
        input.authMessage !== undefined ? input.authMessage : existing.authMessage,
        input.enabled !== undefined ? (input.enabled ? 1 : 0) : existing.enabled ? 1 : 0,
        input.dryRun !== undefined ? (input.dryRun ? 1 : 0) : existing.dryRun ? 1 : 0,
        JSON.stringify(mergedClaimSettings),
        input.scheduleOverride !== undefined
          ? input.scheduleOverride
            ? JSON.stringify(input.scheduleOverride)
            : null
          : existing.scheduleOverride
            ? JSON.stringify(existing.scheduleOverride)
            : null,
        now,
        id
      );

    return this.getById(id);
  }

  delete(id: string): boolean {
    const existing = this.getById(id);
    if (!existing) return false;
    this.db.raw.prepare('DELETE FROM accounts WHERE id = ?').run(id);
    this.clearLoginCredentials(id);
    try {
      if (existing.sessionDir && fs.existsSync(existing.sessionDir)) {
        fs.rmSync(existing.sessionDir, { recursive: true, force: true });
      }
    } catch {
      // Best-effort cleanup of isolated browser profile dir
    }
    return true;
  }

  setAuthState(id: string, status: AccountAuthStatus, message: string | null, opts?: { identity?: string; displayName?: string; markLogin?: boolean }): void {
    const now = new Date().toISOString();
    const existing = this.getById(id);
    if (!existing) return;
    this.db.raw
      .prepare(
        `UPDATE accounts SET
          auth_status = ?, auth_message = ?, identity = ?, display_name = ?,
          last_login_at = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        status,
        message,
        opts?.identity ?? existing.identity,
        opts?.displayName ?? existing.displayName,
        opts?.markLogin ? now : existing.lastLoginAt,
        now,
        id
      );
  }

  markClaimRun(id: string): void {
    const now = new Date().toISOString();
    this.db.raw.prepare('UPDATE accounts SET last_claim_run_at = ?, updated_at = ? WHERE id = ?').run(now, now, id);
  }

  markLibrarySync(id: string): void {
    const now = new Date().toISOString();
    this.db.raw.prepare('UPDATE accounts SET last_library_sync_at = ?, updated_at = ? WHERE id = ?').run(now, now, id);
  }

  saveSecret<T>(accountId: string, secret: T): void {
    const encrypted = this.vault.encryptJson(secret, `account:${accountId}`);
    const now = new Date().toISOString();
    this.db.raw
      .prepare(
        `INSERT INTO account_secrets (account_id, encrypted_blob, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(account_id) DO UPDATE SET encrypted_blob = excluded.encrypted_blob, updated_at = excluded.updated_at`
      )
      .run(accountId, encrypted, now);
  }

  loadSecret<T>(accountId: string): T | null {
    const row = this.db.raw
      .prepare('SELECT encrypted_blob FROM account_secrets WHERE account_id = ?')
      .get(accountId) as { encrypted_blob: string } | undefined;
    if (!row) return null;
    return this.vault.decryptJson<T>(row.encrypted_blob, `account:${accountId}`);
  }

  clearSecret(accountId: string): void {
    this.db.raw.prepare('DELETE FROM account_secrets WHERE account_id = ?').run(accountId);
  }

  /**
   * Optional user-supplied login email & password encrypted separately with its own HKDF context
   * for interactive Remote Browser auto-fill (never logged, never returned over API).
   * Stores non-secret login_email in a dedicated column so GET /api/accounts never decrypts on poll.
   */
  saveLoginCredentials(accountId: string, email: string, password: string): void {
    const cleanEmail = email.trim();
    const encrypted = this.vault.encryptJson(
      { email: cleanEmail, password, savedAt: new Date().toISOString() },
      `creds:${accountId}`
    );
    const now = new Date().toISOString();
    this.db.raw
      .prepare(
        `INSERT INTO account_credentials (account_id, login_email, encrypted_blob, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(account_id) DO UPDATE SET
           login_email = excluded.login_email,
           encrypted_blob = excluded.encrypted_blob,
           updated_at = excluded.updated_at`
      )
      .run(accountId, cleanEmail, encrypted, now);
    // Clean up any legacy entry in settings table
    this.db.raw.prepare('DELETE FROM settings WHERE key = ?').run(`creds:${accountId}`);
  }

  loadLoginCredentials(accountId: string): { email: string; password: string } | null {
    const row = this.db.raw
      .prepare('SELECT encrypted_blob FROM account_credentials WHERE account_id = ?')
      .get(accountId) as { encrypted_blob: string } | undefined;
    if (row) {
      try {
        return this.vault.decryptJson<{ email: string; password: string }>(row.encrypted_blob, `creds:${accountId}`);
      } catch {
        return null;
      }
    }
    // One-time transparent fallback/migration for legacy settings-table entries
    const legacy = this.db.raw
      .prepare('SELECT value_json FROM settings WHERE key = ?')
      .get(`creds:${accountId}`) as { value_json: string } | undefined;
    if (!legacy) return null;
    try {
      const creds = this.vault.decryptJson<{ email: string; password: string }>(legacy.value_json, `creds:${accountId}`);
      this.saveLoginCredentials(accountId, creds.email, creds.password);
      return creds;
    } catch {
      return null;
    }
  }

  clearLoginCredentials(accountId: string): void {
    this.db.raw.prepare('DELETE FROM account_credentials WHERE account_id = ?').run(accountId);
    this.db.raw.prepare('DELETE FROM settings WHERE key = ?').run(`creds:${accountId}`);
  }

  getCredentialMeta(accountId: string): { hasSavedCredentials: boolean; savedCredentialEmail: string | null } {
    const row = this.db.raw
      .prepare('SELECT login_email FROM account_credentials WHERE account_id = ?')
      .get(accountId) as { login_email: string } | undefined;
    if (row) {
      return { hasSavedCredentials: true, savedCredentialEmail: row.login_email };
    }
    // Check legacy entry once if present and migrate lazily
    const legacy = this.db.raw
      .prepare('SELECT 1 FROM settings WHERE key = ?')
      .get(`creds:${accountId}`);
    if (legacy) {
      const creds = this.loadLoginCredentials(accountId);
      return { hasSavedCredentials: Boolean(creds), savedCredentialEmail: creds?.email ?? null };
    }
    return { hasSavedCredentials: false, savedCredentialEmail: null };
  }
}
