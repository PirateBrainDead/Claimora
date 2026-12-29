import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ClaimoraDatabase } from '../db/index.js';
import { SecretVault } from '../crypto.js';
import { SettingsService } from '../services/settingsService.js';
import { AccountService } from '../services/accountService.js';
import { ImageCacheService } from '../services/imageCache.js';
import { LibraryService } from '../services/libraryService.js';
import { ProviderRegistry } from '../providers/registry.js';
import { MockProvider } from '../providers/mock.js';
import { ClaimEngine } from '../services/claimEngine.js';

function setupHarness() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'claimora-engine-'));
  const db = new ClaimoraDatabase(':memory:');
  const vault = new SecretVault(path.join(tmpDir, 'master.key'), null);
  const settings = new SettingsService(db, 'UTC');
  const accounts = new AccountService(db, vault, path.join(tmpDir, 'sessions'), settings);
  const imageCache = new ImageCacheService(path.join(tmpDir, 'images'), 'ClaimoraTest/1.0');
  const library = new LibraryService(db, imageCache);
  const registry = new ProviderRegistry();
  registry.register(new MockProvider());
  const engine = new ClaimEngine(db, accounts, library, settings, registry);
  return { tmpDir, db, settings, accounts, library, engine };
}

test('New accounts default to dry-run mode and claiming is strictly idempotent', async () => {
  const h = setupHarness();
  try {
    const acc = h.accounts.create({ provider: 'mock', label: 'Sandbox Mock' });
    // Safety boundary: dry-run ON by default
    assert.equal(acc.dryRun, true);

    // Dry-run job reports what would be claimed without creating ledger entries
    const dryJob = await h.engine.runJob({ trigger: 'manual_account', accountId: acc.id, delayScale: 0 });
    assert.equal(dryJob.dryRunCount, 2); // full game + DLC (beta disabled by default)
    assert.equal(dryJob.claimedCount, 0);

    // Disable dry-run and run twice: second run must NOT claim duplicates
    h.accounts.update(acc.id, { dryRun: false });
    const firstRun = await h.engine.runJob({ trigger: 'manual_account', accountId: acc.id, delayScale: 0 });
    assert.equal(firstRun.claimedCount, 2);
    assert.equal(firstRun.skippedCount, 1); // beta filtered

    const secondRun = await h.engine.runJob({ trigger: 'manual_account', accountId: acc.id, delayScale: 0 });
    assert.equal(secondRun.claimedCount, 0);
    assert.equal(secondRun.alreadyOwnedCount, 2);

    // Library should contain both claimed items alphabetically
    const lib = h.library.query({ accountId: acc.id, sort: 'alpha_asc' });
    assert.equal(lib.total, 2);
    assert.equal(lib.games[0].title, 'Starbound Drift');
    assert.equal(lib.games[1].title, 'Starbound Drift - Synthwave Soundtrack DLC');
  } finally {
    h.db.close();
    fs.rmSync(h.tmpDir, { recursive: true, force: true });
  }
});

test('Disabling DLC stops DLC claims without disabling full-game claims', async () => {
  const h = setupHarness();
  try {
    const acc = h.accounts.create({
      provider: 'mock',
      label: 'Games Only',
      dryRun: false,
      claimSettings: { includeFullGames: true, includeDlc: false, includeBeta: false, includeLoot: false },
    });

    const job = await h.engine.runJob({ trigger: 'manual_account', accountId: acc.id, delayScale: 0 });
    assert.equal(job.claimedCount, 1);
    assert.equal(job.skippedCount, 2); // DLC + beta skipped

    const lib = h.library.query({ accountId: acc.id });
    assert.equal(lib.total, 1);
    assert.equal(lib.games[0].contentType, 'game');
  } finally {
    h.db.close();
    fs.rmSync(h.tmpDir, { recursive: true, force: true });
  }
});

test('ClaimEngine enforces globalConcurrency=1 strictly without waking multiple waiters at once', async () => {
  const h = setupHarness();
  try {
    h.settings.update({ claimEngine: { ...h.settings.get().claimEngine, globalConcurrency: 1 } });
    let running = 0;
    let maxRunning = 0;
    const origGet = (h.engine as any).registry.get.bind((h.engine as any).registry);
    const mock = origGet('mock');
    const origValidate = mock.validateSession.bind(mock);
    mock.validateSession = async (account: any) => {
      running++;
      if (running > maxRunning) maxRunning = running;
      await new Promise((r) => setTimeout(r, 40));
      running--;
      return origValidate(account);
    };

    const a1 = h.accounts.create({ provider: 'mock', label: 'A1', dryRun: true });
    const a2 = h.accounts.create({ provider: 'mock', label: 'A2', dryRun: true });
    const a3 = h.accounts.create({ provider: 'mock', label: 'A3', dryRun: true });
    const a4 = h.accounts.create({ provider: 'mock', label: 'A4', dryRun: true });
    assert.ok(a1 && a2 && a3 && a4);

    await h.engine.runJob({ trigger: 'manual_all', delayScale: 0 });
    assert.equal(maxRunning, 1, `Expected max concurrency 1, saw ${maxRunning}`);
  } finally {
    h.db.close();
    fs.rmSync(h.tmpDir, { recursive: true, force: true });
  }
});

test('Empty normalizedTitle never falsely matches another owned game in the same store', () => {
  const h = setupHarness();
  try {
    const acc = h.accounts.create({ provider: 'mock', label: 'Unicode Check', dryRun: false });
    h.library.upsertGames(acc.id, [
      {
        accountId: acc.id,
        provider: 'mock',
        store: 'Steam',
        platform: 'pc',
        externalId: '100',
        title: '原神',
        normalizedTitle: '',
        contentType: 'game',
        coverUrl: null,
        storeUrl: null,
        acquiredAt: new Date().toISOString(),
        metadata: null,
      },
    ]);

    const owned = (h.engine as any).isOwnedInLibrary(acc.id, {
      offerId: 'steam:200',
      title: '黒神話',
      normalizedTitle: '',
      contentType: 'game',
      store: 'Steam',
      platform: 'pc',
      claimUrl: 'https://store.steampowered.com/app/200',
      externalIds: { steamAppId: '200' },
    });
    assert.equal(owned, false);
  } finally {
    h.db.close();
    fs.rmSync(h.tmpDir, { recursive: true, force: true });
  }
});
