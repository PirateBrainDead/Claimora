import crypto from 'node:crypto';
import fs from 'node:fs';
import type { AppConfig } from '../config.js';
import { logger } from '../logger.js';
import type { AccountRecord, NoVncSessionRecord } from '../types.js';

export class NoVncManager {
  private sessions = new Map<string, NoVncSessionRecord>();

  constructor(private readonly cfg: AppConfig) {}

  isAvailable(): boolean {
    return this.cfg.novncEnabled;
  }

  getStatus() {
    return {
      enabled: this.cfg.novncEnabled,
      port: this.cfg.novncPort,
      publicUrl: this.cfg.novncPublicUrl,
      activeSessions: Array.from(this.sessions.values()).filter((s) => s.status === 'active' || s.status === 'starting'),
    };
  }

  startSession(account: AccountRecord, reqHost?: string): NoVncSessionRecord {
    // Ensure isolated per-account browser profile directory exists
    fs.mkdirSync(account.sessionDir, { recursive: true });

    const targetUrl =
      account.provider === 'epic'
        ? 'https://store.epicgames.com/en-US/login'
        : account.provider === 'steam'
          ? 'https://store.steampowered.com/login/'
          : 'https://www.gamerpower.com';

    const id = `vnc_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();

    if (!this.cfg.novncEnabled) {
      const record: NoVncSessionRecord = {
        id,
        accountId: account.id,
        provider: account.provider,
        status: 'unavailable',
        url: null,
        targetUrl,
        message:
          'noVNC browser auth is disabled in this runtime. Enable NOVNC_ENABLED=true in the Docker container (or Unraid template) to launch an isolated interactive browser session.',
        startedAt: now.toISOString(),
        expiresAt: null,
      };
      this.sessions.set(id, record);
      return record;
    }

    const baseUrl =
      this.cfg.novncPublicUrl ||
      `http://${reqHost ? reqHost.split(':')[0] : 'localhost'}:${this.cfg.novncPort}`;
    const vncUrl = `${baseUrl.replace(/\/$/, '')}/vnc.html?autoconnect=true&resize=scale&reconnect=true`;

    const record: NoVncSessionRecord = {
      id,
      accountId: account.id,
      provider: account.provider,
      status: 'active',
      url: vncUrl,
      targetUrl,
      message: `Isolated browser profile ready at ${account.sessionDir}. Navigate to ${targetUrl} inside noVNC to complete sign-in.`,
      startedAt: now.toISOString(),
      expiresAt,
    };
    this.sessions.set(id, record);
    logger.info('novnc', `Started noVNC session ${id} for "${account.label}" (${account.provider})`, {
      accountId: account.id,
    });
    return record;
  }

  stopSession(id: string): boolean {
    const s = this.sessions.get(id);
    if (!s) return false;
    s.status = 'stopped';
    s.message = 'Session stopped by user';
    return true;
  }

  listSessions(): NoVncSessionRecord[] {
    return Array.from(this.sessions.values()).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }
}
