import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface AgentConfig {
  agentPkgDir: string;
  kidPort: number;
  adminPort: number;
  dbPath: string;
  dataDir: string;
  deskRoot: string;
  backupRoot: string;
  appsRoot: string;
  mailMediaDir: string;
  grokbotMediaDir: string;
  worksheetsDir: string;
  gdriveSyncDir: string;
  starterGamesDir: string;
  parentDashboardDist: string;
  shellDistDir: string;
  profilesRoot: string | undefined;
  sharedAssetsDirs: string[];
  tlsDir: string;
  initialCoinBalance: number;
}

export function loadAgentConfig(): AgentConfig {
  const agentPkgDir = path.resolve(__dirname, '../..');
  const kidPort = Number(process.env.XPLOREOS_KID_PORT ?? 4000);
  const adminPort = Number(process.env.XPLOREOS_ADMIN_PORT ?? 8443);
  const dbPath = process.env.XPLOREOS_DB_PATH ?? './xploreos-dev.sqlite';
  const dataDir = process.env.XPLOREOS_DATA_DIR ?? path.dirname(path.resolve(dbPath));
  const deskRoot = process.env.XPLOREOS_DESK_ROOT ?? './dev-kid-desk';
  const backupRoot = process.env.XPLOREOS_BACKUP_ROOT ?? './dev-xploreos-backups';
  const appsRoot = process.env.XPLOREOS_APPS_ROOT ?? './dev-xploreos-apps';
  const mailMediaDir =
    process.env.XPLOREOS_MAIL_MEDIA_DIR ??
    process.env.XPLOREOS_MAIL_MEDIA_ROOT ??
    './dev-xploreos-mail-media';
  const grokbotMediaDir =
    process.env.XPLOREOS_GROKBOT_MEDIA_DIR ?? './dev-xploreos-grokbot-media';
  const worksheetsDir =
    process.env.XPLOREOS_WORKSHEETS_DIR ?? path.join(dataDir, 'worksheets');
  const gdriveSyncDir =
    process.env.XPLOREOS_GDRIVE_SYNC_DIR ??
    (process.platform === 'linux' && process.getuid?.() === 0
      ? '/var/lib/xploreos/gdrive-sync'
      : './dev-xploreos-gdrive-sync');
  const starterGamesDir =
    process.env.XPLOREOS_STARTER_GAMES_DIR ?? path.resolve(agentPkgDir, '../starter-games');
  const parentDashboardDist =
    process.env.XPLOREOS_PARENT_DASHBOARD_DIR ??
    process.env.XPLOREOS_PARENT_DASHBOARD_DIST ??
    path.resolve(agentPkgDir, '../parent-dashboard/dist');
  const shellDistDir =
    process.env.XPLOREOS_SHELL_DIST_DIR ??
    (existsSync(path.resolve(agentPkgDir, '../xploreos-shell/dist'))
      ? path.resolve(agentPkgDir, '../xploreos-shell/dist')
      : '/usr/share/xploreos/shell-dist');
  const profilesRoot = process.env.XPLOREOS_PROFILES_ROOT || undefined;
  const sharedAssetsDirs = [
    process.env.XPLOREOS_ASSETS_DIR,
    path.resolve(shellDistDir, 'assets'),
    path.resolve(agentPkgDir, '../xploreos-shell/public/assets'),
    '/usr/share/xploreos/assets',
  ].filter((d): d is string => Boolean(d));
  const tlsDir =
    process.env.XPLOREOS_TLS_DIR ?? path.resolve(path.dirname(path.resolve(dbPath)), 'xploreos-tls');

  return {
    agentPkgDir,
    kidPort,
    adminPort,
    dbPath,
    dataDir,
    deskRoot,
    backupRoot,
    appsRoot,
    mailMediaDir,
    grokbotMediaDir,
    worksheetsDir,
    gdriveSyncDir,
    starterGamesDir,
    parentDashboardDist,
    shellDistDir,
    profilesRoot,
    sharedAssetsDirs,
    tlsDir,
    initialCoinBalance: 45,
  };
}

export async function ensureRuntimeDirs(config: AgentConfig): Promise<void> {
  await fs.mkdir(path.resolve(config.appsRoot), { recursive: true });
  await fs.mkdir(path.resolve(config.mailMediaDir), { recursive: true });
  await fs.mkdir(path.resolve(config.grokbotMediaDir), { recursive: true });
  await fs.mkdir(path.resolve(config.worksheetsDir), { recursive: true });
}
