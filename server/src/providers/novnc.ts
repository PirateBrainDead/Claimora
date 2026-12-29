import crypto from 'node:crypto';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { AppConfig } from '../config.js';
import { logger } from '../logger.js';
import type { AccountRecord, NoVncSessionRecord } from '../types.js';
import { EPIC_AUTH_REDIRECT_URL } from './epic.js';

const execFileAsync = promisify(execFile);
const CDP_BASE = 'http://127.0.0.1:9222';
const X_ENV = { ...process.env, DISPLAY: process.env.DISPLAY || ':99' };

interface CdpTarget {
  id: string;
  type: string;
  url: string;
  title?: string;
  webSocketDebuggerUrl?: string;
}

export class NoVncManager {
  private sessions = new Map<string, NoVncSessionRecord>();

  constructor(private readonly cfg: AppConfig) {}

  isAvailable(): boolean {
    return this.cfg.novncEnabled;
  }

  async getStatus() {
    const browser = await this.getBrowserHealth();
    return {
      enabled: this.cfg.novncEnabled,
      port: this.cfg.novncPort,
      publicUrl: this.cfg.novncPublicUrl,
      browser,
      activeSessions: Array.from(this.sessions.values()).filter((s) => s.status === 'active' || s.status === 'starting'),
    };
  }

  async getBrowserHealth(): Promise<{ running: boolean; cdpReachable: boolean; logTail: string | null }> {
    if (!this.cfg.novncEnabled) {
      return { running: false, cdpReachable: false, logTail: null };
    }
    const target = await this.getPageTarget();
    let logTail: string | null = null;
    try {
      if (fs.existsSync('/tmp/chromium.log')) {
        const raw = fs.readFileSync('/tmp/chromium.log', 'utf8').trim();
        logTail = raw.split(/\r?\n/).slice(-6).join('\n') || null;
      }
    } catch {
      // ignore log read failure
    }
    return {
      running: Boolean(target),
      cdpReachable: Boolean(target),
      logTail,
    };
  }

  async relaunchBrowser(url = 'https://store.epicgames.com/en-US/login'): Promise<{ launched: boolean; message: string; logTail: string | null }> {
    if (!this.cfg.novncEnabled) {
      throw new Error('noVNC is disabled');
    }
    if (!fs.existsSync('/usr/local/bin/claimora-launch-browser')) {
      throw new Error('Browser launcher script not found in container.');
    }
    await execFileAsync('/usr/local/bin/claimora-launch-browser', [url], { env: X_ENV });
    await new Promise((r) => setTimeout(r, 2500));
    const health = await this.getBrowserHealth();
    if (health.running) {
      return { launched: true, message: 'Sandboxed Chromium relaunched and ready!', logTail: health.logTail };
    }
    return {
      launched: false,
      message:
        'Sandboxed Chromium exited immediately. Make sure your container has "--security-opt seccomp=unconfined" in Unraid Extra Parameters (required to run Chromium sandboxed inside Docker without --no-sandbox).',
      logTail: health.logTail,
    };
  }

  startSession(account: AccountRecord, reqHost?: string): NoVncSessionRecord {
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
      message: `Connected to remote browser. After signing in, click "Save Signed-In Session" below.`,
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

  // ---- Bidirectional Clipboard & Input Helpers (xclip + xdotool) ----

  async setClipboard(text: string): Promise<void> {
    if (!this.cfg.novncEnabled) throw new Error('noVNC is disabled');
    await new Promise<void>((resolve, reject) => {
      const proc = execFile('xclip', ['-selection', 'clipboard', '-in'], { env: X_ENV }, (err) => {
        if (err) reject(err);
        else resolve();
      });
      proc.stdin?.end(text, 'utf8');
    });
  }

  async getClipboard(): Promise<string> {
    if (!this.cfg.novncEnabled) throw new Error('noVNC is disabled');
    try {
      const { stdout } = await execFileAsync('xclip', ['-selection', 'clipboard', '-out'], { env: X_ENV });
      return stdout;
    } catch {
      return '';
    }
  }

  async pasteOrType(text: string, mode: 'paste' | 'type'): Promise<void> {
    if (!this.cfg.novncEnabled) throw new Error('noVNC is disabled');
    if (mode === 'paste') {
      await this.setClipboard(text);
      await execFileAsync('xdotool', ['key', '--clearmodifiers', 'ctrl+v'], { env: X_ENV });
      return;
    }
    await execFileAsync('xdotool', ['type', '--clearmodifiers', '--delay', '12', '--', text], { env: X_ENV });
  }

  // ---- CDP Browser Navigation & One-Click Session Capture ----

  private async getPageTarget(): Promise<CdpTarget | null> {
    try {
      const res = await fetch(`${CDP_BASE}/json/list`, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) return null;
      const list = (await res.json()) as CdpTarget[];
      return list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl) ?? null;
    } catch {
      return null;
    }
  }

  private async sendCdpCommand<T = any>(wsUrl: string, method: string, params?: Record<string, unknown>): Promise<T> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      const id = 1;
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error(`CDP timeout on ${method}`));
      }, 10_000);

      ws.addEventListener('open', () => {
        ws.send(JSON.stringify({ id, method, params: params ?? {} }));
      });
      ws.addEventListener('message', (event) => {
        try {
          const msg = JSON.parse(String(event.data));
          if (msg.id === id) {
            clearTimeout(timer);
            ws.close();
            if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
            else resolve(msg.result as T);
          }
        } catch (err) {
          clearTimeout(timer);
          ws.close();
          reject(err);
        }
      });
      ws.addEventListener('error', (err) => {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error('CDP WebSocket error'));
      });
    });
  }

  async navigateBrowser(url: string): Promise<{ navigated: boolean; method: string }> {
    if (!this.cfg.novncEnabled) throw new Error('noVNC is disabled');
    const target = await this.getPageTarget();
    if (target?.webSocketDebuggerUrl) {
      await this.sendCdpCommand(target.webSocketDebuggerUrl, 'Page.navigate', { url });
      return { navigated: true, method: 'cdp' };
    }
    // Fallback to xdotool address-bar shortcut if CDP is unavailable
    await this.setClipboard(url);
    await execFileAsync('xdotool', ['key', '--clearmodifiers', 'ctrl+l'], { env: X_ENV });
    await execFileAsync('xdotool', ['key', '--clearmodifiers', 'ctrl+v'], { env: X_ENV });
    await execFileAsync('xdotool', ['key', '--clearmodifiers', 'Return'], { env: X_ENV });
    return { navigated: true, method: 'xdotool' };
  }

  /**
   * Captures the Epic Games OAuth authorizationCode from the signed-in Chromium browser
   * via loopback CDP (no password stored, respects interactive login/CAPTCHA completely).
   */
  async captureEpicAuthorizationCode(): Promise<{ ok: boolean; code?: string; message: string }> {
    if (!this.cfg.novncEnabled) {
      return { ok: false, message: 'noVNC is disabled in this container.' };
    }
    const target = await this.getPageTarget();
    if (!target?.webSocketDebuggerUrl) {
      return {
        ok: false,
        message: 'Browser debugging port (127.0.0.1:9222) not reachable. Click "Open Epic Auth Code" above and paste the authorizationCode manually.',
      };
    }

    // Navigate the signed-in tab to Epic's OAuth redirect endpoint and read the JSON response
    await this.sendCdpCommand(target.webSocketDebuggerUrl, 'Page.navigate', { url: EPIC_AUTH_REDIRECT_URL });
    await new Promise((r) => setTimeout(r, 2500));

    const evalRes = await this.sendCdpCommand<{ result?: { value?: string } }>(
      target.webSocketDebuggerUrl,
      'Runtime.evaluate',
      { expression: 'document.body ? document.body.innerText : ""', returnByValue: true }
    );
    const bodyText = evalRes?.result?.value ?? '';
    try {
      const parsed = JSON.parse(bodyText) as { authorizationCode?: string; errorCode?: string };
      if (parsed.authorizationCode) {
        return { ok: true, code: parsed.authorizationCode, message: 'Captured Epic authorization code from signed-in browser!' };
      }
    } catch {
      const m = /"authorizationCode"\s*:\s*"([^"]+)"/i.exec(bodyText);
      if (m) return { ok: true, code: m[1], message: 'Captured Epic authorization code from signed-in browser!' };
    }

    return {
      ok: false,
      message: 'Did not find an Epic authorization code yet. Make sure you are signed in to Epic Games inside the Remote Browser, then click "Save Signed-In Session" again (or paste the code shown in the browser).',
    };
  }

  /**
   * Auto-fills the Epic or Steam login form inside the noVNC Chromium browser using
   * locally stored encrypted credentials. Stops cleanly if CAPTCHA/2FA appears so the
   * user completes it interactively and clicks "Save Signed-In Session".
   */
  async autoFillLogin(
    provider: AccountRecord['provider'],
    email: string,
    password: string
  ): Promise<{ ok: boolean; message: string }> {
    if (!this.cfg.novncEnabled) {
      return { ok: false, message: 'noVNC is disabled in this container.' };
    }
    const target = await this.getPageTarget();
    if (!target?.webSocketDebuggerUrl) {
      return { ok: false, message: 'Chromium is not currently running inside noVNC. Click Relaunch Browser first.' };
    }

    const loginUrl =
      provider === 'epic'
        ? 'https://www.epicgames.com/id/login'
        : provider === 'steam'
          ? 'https://store.steampowered.com/login/'
          : null;
    if (!loginUrl) return { ok: false, message: `Auto-fill not supported for provider ${provider}.` };

    // Only navigate if not already on the provider login domain
    if (!target.url.includes(provider === 'epic' ? 'epicgames.com' : 'steampowered.com')) {
      await this.sendCdpCommand(target.webSocketDebuggerUrl, 'Page.navigate', { url: loginUrl });
      await new Promise((r) => setTimeout(r, 3000));
    }

    const safeEmail = JSON.stringify(email);
    const safePassword = JSON.stringify(password);

    const fillScript =
      provider === 'epic'
        ? `(async () => {
            const wait = (ms) => new Promise(r => setTimeout(r, ms));
            const setVal = (el, val) => {
              const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
              proto?.set?.call(el, val);
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
            };
            const emailInput = document.querySelector('#email, input[type="email"], input[name="email"]');
            if (emailInput) {
              setVal(emailInput, ${safeEmail});
              await wait(250);
              const cont = document.querySelector('#continue, button[type="submit"]');
              if (cont && !document.querySelector('#password, input[type="password"]')) {
                cont.click();
                await wait(1800);
              }
            }
            const passInput = document.querySelector('#password, input[type="password"], input[name="password"]');
            if (passInput) {
              setVal(passInput, ${safePassword});
              await wait(300);
              const signIn = document.querySelector('#sign-in, button[type="submit"]');
              if (signIn) signIn.click();
              return 'submitted';
            }
            return 'email_step';
          })()`
        : `(async () => {
            const setVal = (el, val) => {
              const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
              proto?.set?.call(el, val);
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
            };
            const inputs = Array.from(document.querySelectorAll('input'));
            const userEl = inputs.find(i => i.type === 'text' && !i.hidden);
            const passEl = inputs.find(i => i.type === 'password');
            if (userEl && passEl) {
              setVal(userEl, ${safeEmail});
              setVal(passEl, ${safePassword});
              const btn = document.querySelector('button[type="submit"]');
              if (btn) btn.click();
              return 'submitted';
            }
            return 'not_found';
          })()`;

    const res = await this.sendCdpCommand<{ result?: { value?: string } }>(
      target.webSocketDebuggerUrl,
      'Runtime.evaluate',
      { expression: fillScript, awaitPromise: true, returnByValue: true }
    );
    const state = res?.result?.value;
    if (state === 'submitted') {
      return {
        ok: true,
        message: 'Credentials filled & submitted! Complete any CAPTCHA/2FA inside noVNC, then click "Save Signed-In Session".',
      };
    }
    if (state === 'email_step') {
      return {
        ok: true,
        message: 'Email filled! Wait for the password field (or click Continue), then click "Auto-Fill & Sign In" again if needed.',
      };
    }
    return {
      ok: false,
      message: 'Could not detect the login inputs on the current page. Click Quick Go → Epic/Steam Login and try again.',
    };
  }
}
