import express from 'express';
import cors from 'cors';
import { ensureConfigDirs, loadConfig } from './config.js';
import { SecretVault } from './crypto.js';
import { ClaimoraDatabase } from './db/index.js';
import { logger } from './logger.js';
import { SettingsService } from './services/settingsService.js';
import { AccountService } from './services/accountService.js';
import { ImageCacheService } from './services/imageCache.js';
import { LibraryService } from './services/libraryService.js';
import { ClaimEngine } from './services/claimEngine.js';
import { ClaimScheduler } from './services/scheduler.js';
import { ProviderRegistry } from './providers/registry.js';
import { EpicProvider } from './providers/epic.js';
import { SteamProvider } from './providers/steam.js';
import { MockProvider } from './providers/mock.js';
import { NoVncManager } from './providers/novnc.js';
import { DiscoveryManager } from './discovery/manager.js';
import { attachSpaFallback, createApiRouter } from './api/router.js';

async function main() {
  const cfg = loadConfig();
  ensureConfigDirs(cfg);

  const db = new ClaimoraDatabase(cfg.dbPath);

  // Wire structured logger persistence into SQLite logs table (prunes >5000 rows occasionally)
  let logWrites = 0;
  const insertLogStmt = db.raw.prepare(`
    INSERT INTO logs (level, component, account_id, job_id, message, meta_json, timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  logger.setPersistFn((entry) => {
    const info = insertLogStmt.run(
      entry.level,
      entry.component,
      entry.accountId,
      entry.jobId,
      entry.message,
      entry.meta ? JSON.stringify(entry.meta) : null,
      entry.timestamp
    );
    logWrites++;
    if (logWrites % 250 === 0) {
      db.raw.exec(`DELETE FROM logs WHERE id NOT IN (SELECT id FROM logs ORDER BY id DESC LIMIT 5000)`);
    }
    return Number(info.lastInsertRowid);
  });

  const vault = new SecretVault(cfg.masterKeyPath, cfg.secretKeyEnv);
  const settings = new SettingsService(db, cfg.tz);
  const accounts = new AccountService(db, vault, cfg.sessionsDir, settings);
  const imageCache = new ImageCacheService(cfg.imageCacheDir, cfg.userAgent);
  const library = new LibraryService(db, imageCache);

  const registry = new ProviderRegistry();
  const novnc = new NoVncManager(cfg);
  const epicProvider = new EpicProvider(accounts, cfg.userAgent, novnc);
  const steamProvider = new SteamProvider(accounts, cfg.userAgent);
  registry.register(epicProvider);
  registry.register(steamProvider);
  if (cfg.enableMockProvider) {
    registry.register(new MockProvider());
    logger.info('boot', 'Mock provider enabled (CLAIMORA_ENABLE_MOCK_PROVIDER=true)');
  }

  const claimEngine = new ClaimEngine(db, accounts, library, settings, registry);
  const discovery = new DiscoveryManager(db, settings, library, imageCache, cfg.userAgent);
  const scheduler = new ClaimScheduler(settings, accounts, claimEngine);
  scheduler.setDiscoveryCallback(() => discovery.refreshAll());

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.use(
    '/api',
    createApiRouter({
      cfg,
      db,
      vault,
      settings,
      accounts,
      library,
      claimEngine,
      scheduler,
      imageCache,
      discovery,
      epicProvider,
      steamProvider,
      novnc,
      registry,
    })
  );

  attachSpaFallback(app, cfg.webDistDir);

  const server = app.listen(cfg.port, cfg.host, () => {
    logger.info('boot', `Claimora v${cfg.version} listening on http://${cfg.host}:${cfg.port}`, {
      meta: {
        configDir: cfg.configDir,
        tz: settings.get().schedule.timezone,
        keySource: vault.keySource,
        novncEnabled: novnc.isAvailable(),
      },
    });
    scheduler.start();
    // Kick off initial non-blocking free game discovery refresh
    void discovery.refreshAll();
  });

  const shutdown = (signal: string) => {
    logger.info('boot', `Received ${signal}, shutting down gracefully...`);
    scheduler.stop();
    server.close(() => {
      db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('Fatal Claimora startup error:', err);
  process.exit(1);
});
