import path from 'node:path';
import fs from 'node:fs';

export interface AppConfig {
  port: number;
  host: string;
  configDir: string;
  dbPath: string;
  masterKeyPath: string;
  sessionsDir: string;
  imageCacheDir: string;
  webDistDir: string;
  tz: string;
  puid: number;
  pgid: number;
  secretKeyEnv: string | null;
  novncEnabled: boolean;
  novncPort: number;
  novncPublicUrl: string | null;
  enableMockProvider: boolean;
  userAgent: string;
  version: string;
}

function resolveDefaultConfigDir(): string {
  if (process.env.CONFIG_DIR && process.env.CONFIG_DIR.trim() !== '') {
    return path.resolve(process.env.CONFIG_DIR.trim());
  }
  // Default to /config inside Docker containers, ./config during local dev
  if (fs.existsSync('/config')) {
    return '/config';
  }
  return path.resolve(process.cwd(), '..', 'config');
}

function resolveWebDistDir(): string {
  const candidates = [
    path.resolve(process.cwd(), 'web', 'dist'),
    path.resolve(process.cwd(), '..', 'web', 'dist'),
    '/app/web/dist',
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return path.resolve(process.cwd(), '..', 'web', 'dist');
}

export function loadConfig(): AppConfig {
  const configDir = resolveDefaultConfigDir();
  return {
    port: Number(process.env.PORT || 3621),
    host: process.env.HOST || '0.0.0.0',
    configDir,
    dbPath: path.join(configDir, 'claimora.db'),
    masterKeyPath: path.join(configDir, 'master.key'),
    sessionsDir: path.join(configDir, 'sessions'),
    imageCacheDir: path.join(configDir, 'cache', 'images'),
    webDistDir: resolveWebDistDir(),
    tz: process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    puid: Number(process.env.PUID || 99),
    pgid: Number(process.env.PGID || 100),
    secretKeyEnv: process.env.CLAIMORA_SECRET_KEY?.trim() || null,
    novncEnabled: process.env.NOVNC_ENABLED === 'true',
    novncPort: Number(process.env.NOVNC_PORT || 3721),
    novncPublicUrl: process.env.NOVNC_PUBLIC_URL?.trim() || null,
    enableMockProvider: process.env.CLAIMORA_ENABLE_MOCK_PROVIDER === 'true',
    userAgent:
      process.env.CLAIMORA_USER_AGENT ||
      'Claimora/1.0 (Self-hosted free game vault; +https://github.com/PirateBrainDead/Claimora)',
    version: '1.0.0',
  };
}

export function ensureConfigDirs(cfg: AppConfig): void {
  for (const dir of [cfg.configDir, cfg.sessionsDir, cfg.imageCacheDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}
