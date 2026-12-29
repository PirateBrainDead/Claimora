declare module 'steam-user' {
  import { EventEmitter } from 'node:events';

  interface SteamID {
    getSteamID64(): string;
  }

  interface OwnedApp {
    appid: number;
    name?: string;
    playtime_forever?: number;
  }

  interface LogOnOptions {
    accountName?: string;
    password?: string;
    authCode?: string;
    twoFactorCode?: string;
    refreshToken?: string;
    machineName?: string;
  }

  interface SteamUserOptions {
    enablePicsCache?: boolean;
    autoRelogin?: boolean;
  }

  export default class SteamUser extends EventEmitter {
    constructor(options?: SteamUserOptions);
    steamID: SteamID | null;
    accountInfo: { name?: string } | null;
    logOn(details?: LogOnOptions): void;
    logOff(): void;
    requestFreeLicense(appIDs: number[], callback?: (err: Error | null, grantedPackageIds?: number[], grantedAppIds?: number[]) => void): void;
    getUserOwnedApps(
      steamID: SteamID | string,
      options?: { includePlayedFreeGames?: boolean; includeFreeSub?: boolean }
    ): Promise<{ app_count: number; apps: OwnedApp[] }>;
  }
}
