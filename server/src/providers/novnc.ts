import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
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
  private activeAccountId: string | null = null;
  private activeProfileDir: string | null = null;
  private browserLockChain: Promise<void> = Promise.resolve();

  constructor(private readonly cfg: AppConfig) {}

  /**
   * Serializes access to the single Chromium instance so background claims and
   * interactive Remote Browser switches never kill each other mid-flow.
   */
  public async withBrowserLock<T>(fn: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const prev = this.browserLockChain;
    this.browserLockChain = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  isAvailable(): boolean {
    return this.cfg.novncEnabled;
  }

  getActiveAccountId(): string | null {
    return this.activeAccountId;
  }

  public getAccountBrowserProfileDir(account: AccountRecord): string {
    return path.join(account.sessionDir, 'browser');
  }

  async getStatus() {
    const browser = await this.getBrowserHealth();
    return {
      enabled: this.cfg.novncEnabled,
      port: this.cfg.novncPort,
      publicUrl: this.cfg.novncPublicUrl,
      activeAccountId: this.activeAccountId,
      activeProfileDir: this.activeProfileDir,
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

  async relaunchBrowser(
    url = 'https://store.epicgames.com/en-US/login',
    account?: AccountRecord | null
  ): Promise<{ launched: boolean; message: string; activeAccountId: string | null; logTail: string | null }> {
    return this.withBrowserLock(() => this.relaunchBrowserUnlocked(url, account));
  }

  private async relaunchBrowserUnlocked(
    url = 'https://store.epicgames.com/en-US/login',
    account?: AccountRecord | null
  ): Promise<{ launched: boolean; message: string; activeAccountId: string | null; logTail: string | null }> {
    if (!this.cfg.novncEnabled) {
      throw new Error('noVNC is disabled');
    }
    if (!fs.existsSync('/usr/local/bin/claimora-launch-browser')) {
      throw new Error('Browser launcher script not found in container.');
    }
    const profileDir = account ? this.getAccountBrowserProfileDir(account) : path.join(this.cfg.sessionsDir, 'interactive');
    fs.mkdirSync(profileDir, { recursive: true });

    await execFileAsync('/usr/local/bin/claimora-launch-browser', [url, profileDir], { env: X_ENV, timeout: 15_000 });
    this.activeAccountId = account?.id ?? null;
    this.activeProfileDir = profileDir;

    // Wait up to 6s for Chromium CDP endpoint to come online
    let health = await this.getBrowserHealth();
    for (let i = 0; i < 8 && !health.running; i++) {
      await new Promise((r) => setTimeout(r, 600));
      health = await this.getBrowserHealth();
    }
    if (health.running) {
      return {
        launched: true,
        activeAccountId: this.activeAccountId,
        message: account
          ? `Switched isolated browser profile to "${account.label}"`
          : 'Sandboxed Chromium relaunched and ready!',
        logTail: health.logTail,
      };
    }
    return {
      launched: false,
      activeAccountId: this.activeAccountId,
      message:
        'Sandboxed Chromium exited immediately. Make sure your container has "--security-opt seccomp=unconfined" in Unraid Extra Parameters.',
      logTail: health.logTail,
    };
  }

  /**
   * Ensures Chromium is running with this exact account's isolated profile directory
   * before performing interactive auth or automated claims.
   */
  async ensureAccountProfile(account: AccountRecord, targetUrl: string): Promise<boolean> {
    return this.withBrowserLock(() => this.ensureAccountProfileUnlocked(account, targetUrl));
  }

  private async ensureAccountProfileUnlocked(account: AccountRecord, targetUrl: string): Promise<boolean> {
    if (!this.cfg.novncEnabled) return false;
    const expectedProfile = this.getAccountBrowserProfileDir(account);
    const health = await this.getBrowserHealth();
    if (health.running && this.activeAccountId === account.id && this.activeProfileDir === expectedProfile) {
      return true;
    }
    const res = await this.relaunchBrowserUnlocked(targetUrl, account);
    return res.launched;
  }

  async startSession(account: AccountRecord, reqHost?: string): Promise<NoVncSessionRecord> {
    return this.withBrowserLock(async () => {
      const profileDir = this.getAccountBrowserProfileDir(account);
      fs.mkdirSync(profileDir, { recursive: true });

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

      // Switch Chromium to THIS account's isolated browser profile directory (fail closed on error)
      let switched = false;
      let switchError: string | null = null;
      try {
        switched = await this.ensureAccountProfileUnlocked(account, targetUrl);
      } catch (err) {
        switchError = err instanceof Error ? err.message : String(err);
      }
      if (!switched) {
        const msg = switchError
          ? `Could not switch Chromium profile for "${account.label}": ${switchError}`
          : `Could not launch isolated Chromium profile for "${account.label}". Check container seccomp/noVNC logs.`;
        logger.warn('novnc', msg, { accountId: account.id });
        const record: NoVncSessionRecord = {
          id,
          accountId: account.id,
          provider: account.provider,
          status: 'unavailable',
          url: null,
          targetUrl,
          message: msg,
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
        message: `Isolated profile active for "${account.label}" (${profileDir}). Sign in, then click "Save Signed-In Session".`,
        startedAt: now.toISOString(),
        expiresAt,
      };
      this.sessions.set(id, record);
      logger.info('novnc', `Started isolated noVNC session ${id} for "${account.label}" (${account.provider})`, {
        accountId: account.id,
        meta: { profileDir },
      });
      return record;
    });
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
    // xclip forks into the background to serve the X11 clipboard selection and keeps stdout/stderr open.
    // Ignoring stdio + unref ensures Node resolves immediately instead of hanging forever!
    await new Promise<void>((resolve, reject) => {
      const proc = spawn('xclip', ['-selection', 'clipboard', '-in', '-loops', '0'], {
        env: X_ENV,
        stdio: ['pipe', 'ignore', 'ignore'],
        detached: true,
      });
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve();
        }
      }, 1500);
      const fail = (err: Error) => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          reject(err);
        }
      };
      proc.on('error', fail);
      proc.stdin?.on('error', fail);
      proc.stdin?.on('finish', () => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          // Give X11 80ms to register selection ownership
          setTimeout(resolve, 80);
        }
      });
      proc.stdin?.end(text, 'utf8');
      proc.unref();
    });
  }

  async getClipboard(): Promise<string> {
    if (!this.cfg.novncEnabled) throw new Error('noVNC is disabled');
    try {
      const { stdout } = await execFileAsync('xclip', ['-selection', 'clipboard', '-out'], {
        env: X_ENV,
        timeout: 3000,
      });
      return stdout;
    } catch {
      return '';
    }
  }

  async pasteOrType(text: string, mode: 'paste' | 'type'): Promise<void> {
    if (!this.cfg.novncEnabled) throw new Error('noVNC is disabled');
    if (mode === 'paste') {
      await this.setClipboard(text);
      await execFileAsync('xdotool', ['key', '--clearmodifiers', 'ctrl+v'], { env: X_ENV, timeout: 4000 });
      return;
    }
    await execFileAsync('xdotool', ['type', '--clearmodifiers', '--delay', '12', '--', text], {
      env: X_ENV,
      timeout: Math.max(8000, text.length * 40),
    });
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
    return this.withBrowserLock(async () => {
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
    });
  }

  /**
   * Captures the Epic Games OAuth authorizationCode from the signed-in Chromium browser
   * via loopback CDP (no password stored, respects interactive login/CAPTCHA completely).
   */
  async captureEpicAuthorizationCode(account?: AccountRecord): Promise<{ ok: boolean; code?: string; message: string }> {
    if (!this.cfg.novncEnabled) {
      return { ok: false, message: 'noVNC is disabled in this container.' };
    }
    return this.withBrowserLock(async () => {
      if (account) {
        const expectedProfile = this.getAccountBrowserProfileDir(account);
        if (this.activeAccountId !== account.id || this.activeProfileDir !== expectedProfile) {
          return {
            ok: false,
            message: `Active Remote Browser profile does not match "${account.label}". Click Connect Browser first to switch profiles.`,
          };
        }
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
    });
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
    return this.withBrowserLock(async () => {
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
    });
  }

  /**
   * Best-effort Epic Games Store free-game claim via the user's already-signed-in
   * loopback Chromium browser (CDP). NEVER bypasses CAPTCHAs — if a challenge or
   * login screen appears, stops cleanly and notifies the user to finish in noVNC.
   */
  async claimEpicOfferViaBrowser(claimUrl: string, account?: AccountRecord): Promise<{
    outcome: 'claimed' | 'already_owned' | 'skipped' | 'failed';
    reason: string;
    errorCode?: 'CAPTCHA_REQUIRED' | 'SESSION_EXPIRED' | 'MANUAL_CLAIM_REQUIRED' | 'UNAVAILABLE';
  }> {
    if (!this.cfg.novncEnabled) {
      return {
        outcome: 'skipped',
        reason: 'Remote Browser (noVNC) is disabled. Open Claim URL manually or enable NOVNC_ENABLED=true.',
        errorCode: 'MANUAL_CLAIM_REQUIRED',
      };
    }
    return this.withBrowserLock(async () => {
      if (account) {
        let switched = false;
        let switchError: string | null = null;
        try {
          switched = await this.ensureAccountProfileUnlocked(account, claimUrl);
        } catch (err) {
          switchError = err instanceof Error ? err.message : String(err);
        }
        if (!switched) {
          return {
            outcome: 'failed',
            reason: switchError
              ? `Could not switch Remote Browser profile for "${account.label}": ${switchError}`
              : `Could not switch Remote Browser to isolated profile for "${account.label}". Aborting claim to avoid using the wrong account.`,
            errorCode: 'UNAVAILABLE',
          };
        }
      }
      const target = await this.getPageTarget();
    if (!target?.webSocketDebuggerUrl) {
      return {
        outcome: 'skipped',
        reason: 'Chromium is not running inside noVNC. Open Remote Browser and sign in first.',
        errorCode: 'MANUAL_CLAIM_REQUIRED',
      };
    }

    const wsUrl = target.webSocketDebuggerUrl;
    await this.sendCdpCommand(wsUrl, 'Page.navigate', { url: claimUrl });
    await new Promise((r) => setTimeout(r, 4500));

    const checkAndClickScript = `(async () => {
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      const text = (document.body?.innerText || '').toLowerCase();
      // Detect signed-out redirect
      if (location.pathname.includes('/id/login')) {
        return { state: 'signed_out' };
      }
      // Handle age-gate Continue button if shown
      const ageBtn = Array.from(document.querySelectorAll('button')).find(b => /^(continue|view page)$/i.test(b.innerText.trim()));
      if (ageBtn) {
        ageBtn.click();
        await wait(2000);
      }
      // Check if already owned
      const btns = Array.from(document.querySelectorAll('button, a'));
      const ownedBtn = btns.find(b => /^(in library|owned)$/i.test((b.innerText || '').trim()));
      if (ownedBtn) return { state: 'already_owned' };

      // Ensure offer actually appears free before clicking Get
      const getBtn = btns.find(b => /^get$/i.test((b.innerText || '').trim()));
      if (!getBtn) {
        if (text.includes('unavailable') || text.includes('not available in your region')) {
          return { state: 'unavailable' };
        }
        return { state: 'no_get_button' };
      }
      getBtn.click();
      await wait(4500);

      // Check for CAPTCHA / challenge iframes inside checkout — never bypass
      const hasCaptcha = Array.from(document.querySelectorAll('iframe')).some(f =>
        /hcaptcha|recaptcha|arkose|challenge|captcha/i.test(f.src || f.title || '')
      );
      if (hasCaptcha) return { state: 'captcha' };

      // Look for Place Order button (top document or accessible checkout)
      const placeOrder = Array.from(document.querySelectorAll('button')).find(b => /place order/i.test((b.innerText || '').trim()));
      if (placeOrder) {
        placeOrder.click();
        await wait(4000);
        const afterText = (document.body?.innerText || '').toLowerCase();
        if (afterText.includes('thank you') || afterText.includes('in library') || afterText.includes('receipt')) {
          return { state: 'claimed' };
        }
        const postCaptcha = Array.from(document.querySelectorAll('iframe')).some(f =>
          /hcaptcha|recaptcha|arkose|challenge|captcha/i.test(f.src || f.title || '')
        );
        if (postCaptcha) return { state: 'captcha' };
        return { state: 'order_clicked' };
      }

      // Checkout opens in a cross-origin webpurchase iframe which requires user interaction if gated
      const checkoutIframe = Array.from(document.querySelectorAll('iframe')).some(f => /purchase|checkout/i.test(f.src || ''));
      if (checkoutIframe) return { state: 'checkout_open' };

      return { state: 'unknown' };
    })()`;

    const res = await this.sendCdpCommand<{ result?: { value?: { state?: string } } }>(
      wsUrl,
      'Runtime.evaluate',
      { expression: checkAndClickScript, awaitPromise: true, returnByValue: true }
    );
    const state = res?.result?.value?.state;
    switch (state) {
      case 'already_owned':
        return { outcome: 'already_owned', reason: 'Already owned in Epic Games Store (verified in browser)' };
      case 'claimed':
        return { outcome: 'claimed', reason: 'Claimed via signed-in Epic Remote Browser session!' };
      case 'order_clicked':
        return { outcome: 'claimed', reason: 'Clicked Place Order in Remote Browser — verify receipt in Activity/Library.' };
      case 'signed_out':
        return {
          outcome: 'failed',
          reason: 'Remote Browser is not signed in to Epic Games. Sign in via Remote Browser first.',
          errorCode: 'SESSION_EXPIRED',
        };
      case 'captcha':
        return {
          outcome: 'skipped',
          reason: 'CAPTCHA challenge appeared during checkout (never bypassed). Complete it inside Remote Browser!',
          errorCode: 'CAPTCHA_REQUIRED',
        };
      case 'checkout_open':
        return {
          outcome: 'skipped',
          reason: 'Opened Epic checkout dialog in Remote Browser — click "Place Order" inside noVNC to confirm (respects Epic checkout frame protections).',
          errorCode: 'MANUAL_CLAIM_REQUIRED',
        };
      case 'unavailable':
        return {
          outcome: 'skipped',
          reason: 'Offer is unavailable or region-restricted on this Epic account.',
          errorCode: 'UNAVAILABLE',
        };
      default:
        return {
          outcome: 'skipped',
          reason: 'Could not auto-confirm Epic checkout button. Open the Claim URL or complete inside Remote Browser (noVNC).',
          errorCode: 'MANUAL_CLAIM_REQUIRED',
        };
    }
    });
  }
}
