import {
  classifyContentType,
  cleanDisplayTitle,
  computeOfferStatus,
  extractBaseGameTitle,
  mapStoreName,
  normalizeTitle,
} from '../normalize.js';
import type { DiscoveryAdapter } from '../types.js';
import type { NormalizedOffer } from '../../types.js';

interface RedditPost {
  data: {
    id: string;
    title: string;
    url: string;
    permalink: string;
    created_utc: number;
    link_flair_text?: string | null;
    thumbnail?: string;
    preview?: { images?: Array<{ source?: { url?: string } }> };
    over_18?: boolean;
  };
}

export const freeGameFindingsAdapter: DiscoveryAdapter = {
  id: 'freegamefindings',
  name: 'r/FreeGameFindings',
  category: 'community',
  authoritative: false,
  defaultEnabled: true,
  attribution: { label: 'r/FreeGameFindings', url: 'https://www.reddit.com/r/FreeGameFindings/' },

  async fetchOffers(userAgent: string): Promise<NormalizedOffer[]> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      // Try Reddit JSON feed first
      const res = await fetch('https://www.reddit.com/r/FreeGameFindings/new.json?limit=40', {
        signal: controller.signal,
        headers: {
          'User-Agent': userAgent,
          Accept: 'application/json',
        },
      });
      if (res.status === 403 || res.status === 429) {
        // Fallback to public Atom RSS feed when Reddit blocks anonymous JSON requests
        const rssRes = await fetch('https://www.reddit.com/r/FreeGameFindings/.rss', {
          signal: controller.signal,
          headers: { 'User-Agent': userAgent, Accept: 'application/atom+xml,application/xml;q=0.9,*/*;q=0.8' },
        });
        if (!rssRes.ok) {
          throw new Error(`r/FreeGameFindings JSON returned HTTP ${res.status} and RSS returned HTTP ${rssRes.status}`);
        }
        return parseRedditAtom(await rssRes.text());
      }
      if (!res.ok) {
        throw new Error(`r/FreeGameFindings returned HTTP ${res.status}`);
      }
      const json = (await res.json()) as { data?: { children?: RedditPost[] } };
      const posts = json?.data?.children ?? [];
      const offers: NormalizedOffer[] = [];

      for (const post of posts) {
        const d = post.data;
        if (!d?.title || !d.url) continue;
        // Skip expired/PSA/discussion meta posts
        const flair = (d.link_flair_text || '').toLowerCase();
        if (flair.includes('expired') || flair.includes('ended') || flair.includes('psa') || flair.includes('meta')) {
          continue;
        }
        if (/^\[psa\]/i.test(d.title) || /\b(expired|ended)\b/i.test(flair)) continue;

        const bracketMatch = /^\[([^\]]+)\]\s*\(([^)]+)\)\s*(.+)$/.exec(d.title);
        const rawStore = bracketMatch ? bracketMatch[1] : d.title;
        const rawType = bracketMatch ? bracketMatch[2] : 'game';
        const rawTitle = bracketMatch ? bracketMatch[3] : d.title;

        const cleanTitle = cleanDisplayTitle(rawTitle);
        if (!cleanTitle || cleanTitle.length < 2) continue;

        const { store, platform } = mapStoreName(rawStore);
        const contentType = classifyContentType(cleanTitle, rawType);
        const externalIds: Record<string, string> = { redditId: d.id };
        const steamMatch = /store\.steampowered\.com\/app\/(\d+)/i.exec(d.url);
        if (steamMatch) externalIds.steamAppId = steamMatch[1];
        const epicMatch = /store\.epicgames\.com\/(?:[a-z-]+\/)?(?:p|bundles)\/([a-z0-9-]+)/i.exec(d.url);
        if (epicMatch) externalIds.epicSlug = epicMatch[1].toLowerCase();

        const previewUrl = d.preview?.images?.[0]?.source?.url?.replace(/&amp;/g, '&');
        const thumb = previewUrl || (d.thumbnail && /^https?:\/\//i.test(d.thumbnail) ? d.thumbnail : null);

        // Extract optional region restriction hint from flair (e.g. "Regional Issues")
        const regionRestrictions = /regional|region/i.test(flair) ? 'Regional restrictions may apply' : null;

        const startsAt = d.created_utc ? new Date(d.created_utc * 1000).toISOString() : null;
        // Community Reddit posts rarely provide exact expiry; keep active
        const endsAt = null;

        offers.push({
          canonicalTitle: cleanTitle,
          normalizedTitle: normalizeTitle(cleanTitle),
          contentType,
          store,
          platform,
          originalUrl: `https://www.reddit.com${d.permalink}`,
          claimUrl: d.url,
          startsAt,
          endsAt,
          regionRestrictions,
          coverUrl: thumb,
          status: computeOfferStatus(endsAt),
          sourceName: 'r/FreeGameFindings',
          sourceId: 'freegamefindings',
          externalIds,
          worth: null,
          description: d.title,
          instructions: null,
          baseGameTitle: contentType === 'dlc' ? extractBaseGameTitle(cleanTitle) : null,
          isAuthoritative: false,
        });
      }

      return offers;
    } finally {
      clearTimeout(timeout);
    }
  },
};

function decodeXml(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function parseRedditAtom(xml: string): NormalizedOffer[] {
  const offers: NormalizedOffer[] = [];
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/gi) ?? [];
  for (const entry of entries) {
    const titleMatch = /<title>([\s\S]*?)<\/title>/i.exec(entry);
    const linkMatch = /<link[^>]+href="([^"]+)"/i.exec(entry);
    const idMatch = /<id>([^<]+)<\/id>/i.exec(entry);
    const updatedMatch = /<updated>([^<]+)<\/updated>/i.exec(entry);
    if (!titleMatch || !linkMatch) continue;

    const rawFullTitle = decodeXml(titleMatch[1]).trim();
    if (/^\[psa\]/i.test(rawFullTitle)) continue;
    const bracketMatch = /^\[([^\]]+)\]\s*\(([^)]+)\)\s*(.+)$/.exec(rawFullTitle);
    const rawStore = bracketMatch ? bracketMatch[1] : rawFullTitle;
    const rawType = bracketMatch ? bracketMatch[2] : 'game';
    const rawTitle = bracketMatch ? bracketMatch[3] : rawFullTitle;
    const cleanTitle = cleanDisplayTitle(rawTitle);
    if (!cleanTitle || cleanTitle.length < 2) continue;

    const { store, platform } = mapStoreName(rawStore);
    const contentType = classifyContentType(cleanTitle, rawType);
    const permalink = decodeXml(linkMatch[1]);
    const externalUrlMatch = /href="(https?:\/\/(?!www\.reddit\.com)[^"]+)"/i.exec(decodeXml(entry));
    const claimUrl = externalUrlMatch ? externalUrlMatch[1] : permalink;
    const externalIds: Record<string, string> = {};
    if (idMatch) externalIds.redditId = idMatch[1];
    const steamMatch = /store\.steampowered\.com\/app\/(\d+)/i.exec(claimUrl);
    if (steamMatch) externalIds.steamAppId = steamMatch[1];
    const epicMatch = /store\.epicgames\.com\/(?:[a-z-]+\/)?(?:p|bundles)\/([a-z0-9-]+)/i.exec(claimUrl);
    if (epicMatch) externalIds.epicSlug = epicMatch[1].toLowerCase();

    offers.push({
      canonicalTitle: cleanTitle,
      normalizedTitle: normalizeTitle(cleanTitle),
      contentType,
      store,
      platform,
      originalUrl: permalink,
      claimUrl,
      startsAt: updatedMatch ? new Date(updatedMatch[1]).toISOString() : null,
      endsAt: null,
      regionRestrictions: null,
      coverUrl: null,
      status: computeOfferStatus(null),
      sourceName: 'r/FreeGameFindings',
      sourceId: 'freegamefindings',
      externalIds,
      worth: null,
      description: rawFullTitle,
      instructions: null,
      baseGameTitle: contentType === 'dlc' ? extractBaseGameTitle(cleanTitle) : null,
      isAuthoritative: false,
    });
  }
  return offers;
}
