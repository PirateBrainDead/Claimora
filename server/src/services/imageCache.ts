import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { logger } from '../logger.js';

export function isBlockedIp(ipOrHost: string): boolean {
  const lower = ipOrHost.toLowerCase();
  if (lower === 'localhost' || lower.endsWith('.local') || lower.endsWith('.internal')) return true;

  // Handle IPv4-mapped IPv6 literals like ::ffff:127.0.0.1
  const v4Mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(lower);
  const candidate = v4Mapped ? v4Mapped[1] : ipOrHost;

  if (net.isIPv4(candidate)) {
    const parts = candidate.split('.').map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true; // CGNAT / Tailscale
    if (parts[0] >= 224) return true; // multicast / reserved
  }
  if (net.isIPv6(lower)) {
    if (lower === '::' || lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) {
      return true;
    }
  }
  return false;
}

export async function isSafePublicUrl(rawUrl: string): Promise<URL | null> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (isBlockedIp(parsed.hostname)) return null;

  // Resolve DNS to block hostnames pointing at loopback/private/LAN/Tailscale IPs
  if (!net.isIP(parsed.hostname)) {
    try {
      const addresses = await dns.lookup(parsed.hostname, { all: true, verbatim: true });
      if (addresses.length === 0) return null;
      if (addresses.some((a) => isBlockedIp(a.address))) return null;
    } catch {
      return null;
    }
  }
  return parsed;
}

function extFromContentType(ct: string | null): string {
  if (!ct) return '.jpg';
  const low = ct.toLowerCase();
  if (low.includes('png')) return '.png';
  if (low.includes('webp')) return '.webp';
  if (low.includes('avif')) return '.avif';
  if (low.includes('gif')) return '.gif';
  return '.jpg';
}

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const EVICT_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export class ImageCacheService {
  constructor(
    private readonly cacheDir: string,
    private readonly userAgent: string
  ) {
    fs.mkdirSync(cacheDir, { recursive: true });
  }

  public toProxyUrl(rawUrl: string | null | undefined): string | null {
    if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return null;
    return `/api/images/proxy?url=${encodeURIComponent(rawUrl)}`;
  }

  private cacheKey(url: string): string {
    return crypto.createHash('sha256').update(url).digest('hex');
  }

  /**
   * Prunes stale cached images older than 30 days to prevent unbounded /config growth on Unraid.
   */
  pruneOldEntries(maxAgeMs = EVICT_AGE_MS): number {
    let removed = 0;
    try {
      const now = Date.now();
      for (const file of fs.readdirSync(this.cacheDir)) {
        if (!file.endsWith('.json')) continue;
        const metaPath = path.join(this.cacheDir, file);
        try {
          const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { ext?: string; cachedAt?: number };
          if (!meta.cachedAt || now - meta.cachedAt > maxAgeMs) {
            const key = file.slice(0, -5);
            if (meta.ext) fs.rmSync(path.join(this.cacheDir, `${key}${meta.ext}`), { force: true });
            fs.rmSync(metaPath, { force: true });
            removed++;
          }
        } catch {
          fs.rmSync(metaPath, { force: true });
        }
      }
    } catch {
      // Ignore cleanup errors
    }
    return removed;
  }

  private async readBodyWithLimit(res: Response, limit: number): Promise<Buffer | null> {
    const clHeader = res.headers.get('content-length');
    if (clHeader && Number(clHeader) > limit) return null;
    if (!res.body) return null;

    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > limit) {
          await reader.cancel().catch(() => {});
          return null;
        }
        chunks.push(value);
      }
    }
    return total > 0 ? Buffer.concat(chunks) : null;
  }

  async getOrFetch(rawUrl: string): Promise<{ filePath: string; contentType: string } | null> {
    const initialUrl = await isSafePublicUrl(rawUrl);
    if (!initialUrl) return null;

    const key = this.cacheKey(rawUrl);
    const metaPath = path.join(this.cacheDir, `${key}.json`);
    if (fs.existsSync(metaPath)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { ext: string; contentType: string; cachedAt: number };
        const filePath = path.join(this.cacheDir, `${key}${meta.ext}`);
        if (fs.existsSync(filePath) && Date.now() - meta.cachedAt < CACHE_TTL_MS) {
          return { filePath, contentType: meta.contentType };
        }
      } catch {
        // Refetch corrupted metadata
      }
    }

    try {
      let currentUrl = initialUrl;
      let res: Response | null = null;

      // Manually follow up to 3 redirects, re-validating SSRF protection on every hop
      for (let hop = 0; hop <= 3; hop++) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);
        try {
          res = await fetch(currentUrl.toString(), {
            signal: controller.signal,
            headers: {
              'User-Agent': this.userAgent,
              Accept: 'image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8',
            },
            redirect: 'manual',
          });
        } finally {
          clearTimeout(timeout);
        }

        if (res.status >= 300 && res.status < 400) {
          const location = res.headers.get('location');
          if (!location || hop === 3) return null;
          const nextAbs = new URL(location, currentUrl).toString();
          const checked = await isSafePublicUrl(nextAbs);
          if (!checked) return null;
          currentUrl = checked;
          continue;
        }
        break;
      }

      if (!res || !res.ok) return null;
      const contentType = res.headers.get('content-type') || 'image/jpeg';
      if (!contentType.toLowerCase().startsWith('image/')) return null;

      const buf = await this.readBodyWithLimit(res, MAX_IMAGE_BYTES);
      if (!buf) return null;

      const ext = extFromContentType(contentType);
      const filePath = path.join(this.cacheDir, `${key}${ext}`);
      fs.writeFileSync(filePath, buf);
      fs.writeFileSync(metaPath, JSON.stringify({ ext, contentType, cachedAt: Date.now(), url: rawUrl }));
      return { filePath, contentType };
    } catch (err) {
      logger.debug('imageCache', `Failed to cache image ${rawUrl}: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }
}
