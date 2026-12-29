import test from 'node:test';
import assert from 'node:assert/strict';
import { isBlockedIp } from '../services/imageCache.js';
import { normalizeTitle, extractBaseGameTitle, classifyContentType, computeOfferStatus } from '../discovery/normalize.js';
import { parseGamerPowerDate } from '../discovery/adapters/gamerpower.js';

test('isBlockedIp blocks loopback, private LAN, link-local, CGNAT/Tailscale, and IPv4-mapped IPv6', () => {
  assert.equal(isBlockedIp('localhost'), true);
  assert.equal(isBlockedIp('unraid.local'), true);
  assert.equal(isBlockedIp('127.0.0.1'), true);
  assert.equal(isBlockedIp('10.39.78.157'), true);
  assert.equal(isBlockedIp('192.168.1.1'), true);
  assert.equal(isBlockedIp('172.16.0.5'), true);
  assert.equal(isBlockedIp('169.254.169.254'), true);
  assert.equal(isBlockedIp('100.64.0.10'), true);
  assert.equal(isBlockedIp('::1'), true);
  assert.equal(isBlockedIp('::ffff:127.0.0.1'), true);

  assert.equal(isBlockedIp('1.1.1.1'), false);
  assert.equal(isBlockedIp('8.8.8.8'), false);
  assert.equal(isBlockedIp('cdn.cloudflare.steamstatic.com'), false);
});

test('normalizeTitle, extractBaseGameTitle, classifyContentType, and parseGamerPowerDate handle edge cases safely', () => {
  assert.equal(normalizeTitle('[Steam] (Game) The Witcher 3: Wild Hunt™'), 'witcher 3 wild hunt');
  assert.equal(extractBaseGameTitle('Stellaris - Galactic Paragons DLC'), 'stellaris');
  assert.equal(classifyContentType('Apex Legends Weapon Skin Pack', 'loot'), 'loot');
  assert.equal(classifyContentType('Deadlock Closed Beta Key'), 'beta');
  assert.equal(classifyContentType('Hollow Knight'), 'game');
  assert.equal(computeOfferStatus(new Date(Date.now() - 1000).toISOString()), 'expired');
  assert.equal(computeOfferStatus(new Date(Date.now() + 2 * 3600 * 1000).toISOString()), 'ending_soon');
  assert.equal(parseGamerPowerDate('N/A'), null);
  assert.equal(parseGamerPowerDate('not-a-valid-date'), null);
  assert.ok(parseGamerPowerDate('2026-12-31 23:59:59')?.startsWith('2026-12-31T23:59:59'));
});
