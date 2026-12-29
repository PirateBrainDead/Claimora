import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { logger } from '../logger.js';

function isPrivateIp(host: string): boolean {
  const lower = host.toLowerCase();
  if (lower === 'localhost' || lower.endsWith('.local')) return true;
  if (net.isIPv4(host)) {
    const parts = host.split('.').map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
  }
  if (net.isIPv6(host)) {
    if (lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) {
      return true;
    }
  }
  return false;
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

  async getOrFetch(rawUrl: string): Promise<{ filePath: string; contentType: string } | null> {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return null;
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (isPrivateIp(parsed.hostname)) return null;

    const key = this.cacheKey(rawUrl);
    const metaPath = path.join(this.cacheDir, `${key}.json`);
    if (fs.existsSync(metaPath)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { ext: string; contentType: string; cachedAt: number };
        const filePath = path.join(this.cacheDir, `${key}${meta.ext}`);
        // Cache TTL: 14 days
        if (fs.existsSync(filePath) && Date.now() - meta.cachedAt < 14 * 24 * 60 * 60 * 1000) {
          return { filePath, contentType: meta.contentType };
        }
      } catch {
        // Refetch corrupted metadata
      }
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      const res = await fetch(rawUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent': this.userAgent,
          Accept: 'image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8',
        },
        redirect: 'follow',
      });
      clearTimeout(timeout);

      if (!res.ok) return null;
      const contentType = res.headers.get('content-type') || 'image/jpeg';
      if (!contentType.toLowerCase().startsWith('image/')) return null;

      const buf = Buffer.from(await res.arrayBuffer());
      // Cap image cache size per asset at 8 MB
      if (buf.length === 0 || buf.length > 8 * 1024 * 1024) return null;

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
