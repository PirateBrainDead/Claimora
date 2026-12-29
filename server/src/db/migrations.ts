export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        provider TEXT NOT NULL CHECK (provider IN ('epic', 'steam', 'mock')),
        label TEXT NOT NULL,
        identity TEXT,
        display_name TEXT,
        auth_status TEXT NOT NULL DEFAULT 'pending',
        auth_message TEXT,
        last_login_at TEXT,
        last_claim_run_at TEXT,
        last_library_sync_at TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        dry_run INTEGER NOT NULL DEFAULT 1,
        claim_settings_json TEXT NOT NULL,
        schedule_override_json TEXT,
        session_dir TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS account_secrets (
        account_id TEXT PRIMARY KEY,
        encrypted_blob TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS owned_games (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        provider TEXT NOT NULL,
        store TEXT NOT NULL,
        platform TEXT NOT NULL,
        external_id TEXT NOT NULL,
        title TEXT NOT NULL,
        normalized_title TEXT NOT NULL,
        content_type TEXT NOT NULL DEFAULT 'game',
        cover_url TEXT,
        store_url TEXT,
        acquired_at TEXT,
        metadata_json TEXT,
        updated_at TEXT NOT NULL,
        UNIQUE(account_id, store, external_id),
        FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_owned_games_account_title ON owned_games(account_id, title COLLATE NOCASE);
      CREATE INDEX IF NOT EXISTS idx_owned_games_norm_title ON owned_games(normalized_title);

      CREATE TABLE IF NOT EXISTS canonical_offers (
        id TEXT PRIMARY KEY,
        canonical_title TEXT NOT NULL,
        normalized_title TEXT NOT NULL,
        content_type TEXT NOT NULL,
        store TEXT NOT NULL,
        platform TEXT NOT NULL,
        primary_source_id TEXT NOT NULL,
        primary_source_name TEXT NOT NULL,
        primary_claim_url TEXT NOT NULL,
        primary_original_url TEXT NOT NULL,
        starts_at TEXT,
        ends_at TEXT,
        region_restrictions TEXT,
        cover_url TEXT,
        status TEXT NOT NULL,
        worth TEXT,
        description TEXT,
        instructions TEXT,
        external_ids_json TEXT NOT NULL DEFAULT '{}',
        needs_review INTEGER NOT NULL DEFAULT 0,
        base_game_title TEXT,
        first_seen_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_canonical_offers_norm ON canonical_offers(normalized_title, platform);
      CREATE INDEX IF NOT EXISTS idx_canonical_offers_status ON canonical_offers(status);

      CREATE TABLE IF NOT EXISTS offer_sources (
        id TEXT PRIMARY KEY,
        canonical_offer_id TEXT NOT NULL,
        source_id TEXT NOT NULL,
        source_name TEXT NOT NULL,
        original_url TEXT NOT NULL,
        claim_url TEXT NOT NULL,
        external_ids_json TEXT NOT NULL DEFAULT '{}',
        is_primary INTEGER NOT NULL DEFAULT 0,
        is_authoritative INTEGER NOT NULL DEFAULT 0,
        discovered_at TEXT NOT NULL,
        UNIQUE(canonical_offer_id, source_id, original_url),
        FOREIGN KEY (canonical_offer_id) REFERENCES canonical_offers(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_offer_sources_canonical ON offer_sources(canonical_offer_id);

      CREATE TABLE IF NOT EXISTS dedup_reviews (
        id TEXT PRIMARY KEY,
        left_offer_id TEXT NOT NULL,
        right_offer_id TEXT NOT NULL,
        similarity_score REAL NOT NULL,
        reason TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        UNIQUE(left_offer_id, right_offer_id),
        FOREIGN KEY (left_offer_id) REFERENCES canonical_offers(id) ON DELETE CASCADE,
        FOREIGN KEY (right_offer_id) REFERENCES canonical_offers(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS claim_jobs (
        id TEXT PRIMARY KEY,
        trigger TEXT NOT NULL,
        scope_provider TEXT,
        scope_account_id TEXT,
        status TEXT NOT NULL,
        dry_run INTEGER NOT NULL DEFAULT 0,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        total_accounts INTEGER NOT NULL DEFAULT 0,
        claimed_count INTEGER NOT NULL DEFAULT 0,
        already_owned_count INTEGER NOT NULL DEFAULT 0,
        skipped_count INTEGER NOT NULL DEFAULT 0,
        dry_run_count INTEGER NOT NULL DEFAULT 0,
        failed_count INTEGER NOT NULL DEFAULT 0,
        summary TEXT
      );

      CREATE TABLE IF NOT EXISTS claim_results (
        id TEXT PRIMARY KEY,
        job_id TEXT NOT NULL,
        account_id TEXT NOT NULL,
        provider TEXT NOT NULL,
        offer_id TEXT NOT NULL,
        offer_title TEXT NOT NULL,
        content_type TEXT NOT NULL,
        status TEXT NOT NULL,
        reason TEXT,
        error_code TEXT,
        claim_url TEXT,
        dry_run INTEGER NOT NULL DEFAULT 0,
        attempted_at TEXT NOT NULL,
        FOREIGN KEY (job_id) REFERENCES claim_jobs(id) ON DELETE CASCADE,
        FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_claim_results_job ON claim_results(job_id);
      CREATE INDEX IF NOT EXISTS idx_claim_results_account_offer ON claim_results(account_id, offer_id, status);

      -- Idempotency ledger: prevents claiming the same entitlement twice per account
      CREATE TABLE IF NOT EXISTS claimed_entitlements (
        account_id TEXT NOT NULL,
        provider TEXT NOT NULL,
        offer_id TEXT NOT NULL,
        offer_title TEXT NOT NULL,
        status TEXT NOT NULL,
        claimed_at TEXT NOT NULL,
        PRIMARY KEY (account_id, provider, offer_id),
        FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS source_health (
        source_id TEXT PRIMARY KEY,
        source_name TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        last_run_at TEXT,
        last_success_at TEXT,
        last_status TEXT NOT NULL DEFAULT 'never',
        last_error TEXT,
        offers_found INTEGER NOT NULL DEFAULT 0,
        latency_ms INTEGER
      );

      CREATE TABLE IF NOT EXISTS logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        level TEXT NOT NULL,
        component TEXT NOT NULL,
        account_id TEXT,
        job_id TEXT,
        message TEXT NOT NULL,
        meta_json TEXT,
        timestamp TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_logs_ts ON logs(id DESC);
    `,
  },
  {
    version: 2,
    name: 'account_credentials_table',
    sql: `
      CREATE TABLE IF NOT EXISTS account_credentials (
        account_id TEXT PRIMARY KEY,
        login_email TEXT NOT NULL,
        encrypted_blob TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
      );
    `,
  },
];
