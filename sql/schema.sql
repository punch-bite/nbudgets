-- N Budget · Schéma PostgreSQL complet (architecture microservices)
-- Exécuté automatiquement lors de la première connexion si les tables n'existent pas encore.

CREATE TABLE IF NOT EXISTS user_profiles (
  device_id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(80) NOT NULL DEFAULT '',
  email VARCHAR(160) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_profiles_email
  ON user_profiles (LOWER(email));

-- Microservice : Agences (métadonnées séparées des finances personnelles)
CREATE TABLE IF NOT EXISTS agency_workspaces (
  id VARCHAR(128) PRIMARY KEY,
  owner_device_id VARCHAR(64) NOT NULL,
  name VARCHAR(120) NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'EUR',
  owner_email VARCHAR(160) NOT NULL DEFAULT '',
  member_count INTEGER NOT NULL DEFAULT 1,
  project_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agency_workspaces_owner
  ON agency_workspaces (owner_device_id);

CREATE TABLE IF NOT EXISTS agency_invitations (
  id VARCHAR(64) PRIMARY KEY,
  workspace_id VARCHAR(128) NOT NULL,
  workspace_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL,
  role VARCHAR(32) NOT NULL DEFAULT 'member',
  invited_by_device_id VARCHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Microservice : Gestion de stock
CREATE TABLE IF NOT EXISTS stock_items (
  id VARCHAR(64) PRIMARY KEY,
  workspace_id VARCHAR(64) NOT NULL,
  sku VARCHAR(48) NOT NULL DEFAULT '',
  name VARCHAR(120) NOT NULL,
  category VARCHAR(60) NOT NULL DEFAULT 'Général',
  quantity NUMERIC(14, 2) NOT NULL DEFAULT 0,
  min_threshold NUMERIC(14, 2) NOT NULL DEFAULT 0,
  unit VARCHAR(24) NOT NULL DEFAULT 'unité',
  unit_price NUMERIC(14, 2) NOT NULL DEFAULT 0,
  tax_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
  image_data_url TEXT NOT NULL DEFAULT '',
  supplier VARCHAR(100) NOT NULL DEFAULT '',
  location VARCHAR(100) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stock_items_workspace
  ON stock_items (workspace_id);

CREATE TABLE IF NOT EXISTS stock_movements (
  id VARCHAR(64) PRIMARY KEY,
  workspace_id VARCHAR(64) NOT NULL,
  item_id VARCHAR(64) NOT NULL,
  item_name VARCHAR(120) NOT NULL,
  type VARCHAR(24) NOT NULL,
  quantity NUMERIC(14, 2) NOT NULL,
  previous_qty NUMERIC(14, 2) NOT NULL,
  new_qty NUMERIC(14, 2) NOT NULL,
  reason VARCHAR(160) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_workspace
  ON stock_movements (workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS stock_company_profiles (
  workspace_id VARCHAR(64) PRIMARY KEY,
  company_name VARCHAR(140) NOT NULL DEFAULT '',
  legal_form VARCHAR(60) NOT NULL DEFAULT '',
  registration_number VARCHAR(80) NOT NULL DEFAULT '',
  tax_id VARCHAR(80) NOT NULL DEFAULT '',
  address VARCHAR(200) NOT NULL DEFAULT '',
  city VARCHAR(80) NOT NULL DEFAULT '',
  country VARCHAR(80) NOT NULL DEFAULT '',
  phone VARCHAR(40) NOT NULL DEFAULT '',
  email VARCHAR(160) NOT NULL DEFAULT '',
  website VARCHAR(160) NOT NULL DEFAULT '',
  default_tax_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
  payment_terms VARCHAR(200) NOT NULL DEFAULT '',
  legal_notes VARCHAR(500) NOT NULL DEFAULT '',
  logo_data_url TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stock_suppliers (
  id VARCHAR(64) PRIMARY KEY,
  workspace_id VARCHAR(64) NOT NULL,
  name VARCHAR(140) NOT NULL,
  contact_name VARCHAR(100) NOT NULL DEFAULT '',
  email VARCHAR(160) NOT NULL DEFAULT '',
  phone VARCHAR(40) NOT NULL DEFAULT '',
  address VARCHAR(200) NOT NULL DEFAULT '',
  city VARCHAR(80) NOT NULL DEFAULT '',
  category VARCHAR(80) NOT NULL DEFAULT '',
  lead_time VARCHAR(60) NOT NULL DEFAULT '',
  payment_terms VARCHAR(120) NOT NULL DEFAULT '',
  notes VARCHAR(400) NOT NULL DEFAULT '',
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stock_suppliers_workspace
  ON stock_suppliers (workspace_id);

CREATE TABLE IF NOT EXISTS stock_clients (
  id VARCHAR(64) PRIMARY KEY,
  workspace_id VARCHAR(64) NOT NULL,
  name VARCHAR(140) NOT NULL,
  company_name VARCHAR(140) NOT NULL DEFAULT '',
  email VARCHAR(160) NOT NULL DEFAULT '',
  phone VARCHAR(40) NOT NULL DEFAULT '',
  address VARCHAR(200) NOT NULL DEFAULT '',
  city VARCHAR(80) NOT NULL DEFAULT '',
  tax_id VARCHAR(80) NOT NULL DEFAULT '',
  notes VARCHAR(400) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stock_clients_workspace
  ON stock_clients (workspace_id);

CREATE TABLE IF NOT EXISTS stock_invoices (
  id VARCHAR(64) PRIMARY KEY,
  workspace_id VARCHAR(64) NOT NULL,
  invoice_number VARCHAR(40) NOT NULL,
  invoice_type VARCHAR(24) NOT NULL DEFAULT 'sale',
  status VARCHAR(20) NOT NULL DEFAULT 'envoyee',
  supplier_id VARCHAR(64) NOT NULL DEFAULT '',
  client_id VARCHAR(64) NOT NULL DEFAULT '',
  source_invoice_id VARCHAR(64) NOT NULL DEFAULT '',
  party_name VARCHAR(140) NOT NULL,
  party_email VARCHAR(160) NOT NULL DEFAULT '',
  party_phone VARCHAR(40) NOT NULL DEFAULT '',
  party_address VARCHAR(240) NOT NULL DEFAULT '',
  issue_date VARCHAR(20) NOT NULL,
  due_date VARCHAR(20) NOT NULL DEFAULT '',
  items_json TEXT NOT NULL DEFAULT '[]',
  subtotal NUMERIC(14, 2) NOT NULL DEFAULT 0,
  discount_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
  tax_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
  total NUMERIC(14, 2) NOT NULL DEFAULT 0,
  notes VARCHAR(500) NOT NULL DEFAULT '',
  stock_applied BOOLEAN NOT NULL DEFAULT FALSE,
  wallet_id VARCHAR(64) NOT NULL DEFAULT '',
  finance_synced BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stock_invoices_workspace
  ON stock_invoices (workspace_id, created_at DESC);

-- Microservice : Télémétrie, connexions, téléchargements et appareils
CREATE TABLE IF NOT EXISTS telemetry_devices (
  device_id VARCHAR(64) PRIMARY KEY,
  user_name VARCHAR(80) NOT NULL DEFAULT '',
  user_email VARCHAR(160) NOT NULL DEFAULT '',
  device_type VARCHAR(24) NOT NULL DEFAULT 'mobile',
  device_model VARCHAR(120) NOT NULL DEFAULT 'Appareil inconnu',
  os_name VARCHAR(60) NOT NULL DEFAULT 'Inconnu',
  browser_name VARCHAR(60) NOT NULL DEFAULT 'Inconnu',
  app_mode VARCHAR(24) NOT NULL DEFAULT 'web',
  app_version VARCHAR(32) NOT NULL DEFAULT '1.0.0',
  screen_size VARCHAR(32) NOT NULL DEFAULT '',
  language VARCHAR(24) NOT NULL DEFAULT '',
  timezone VARCHAR(64) NOT NULL DEFAULT '',
  ip_address VARCHAR(64) NOT NULL DEFAULT '',
  downloaded BOOLEAN NOT NULL DEFAULT FALSE,
  connections_count INTEGER NOT NULL DEFAULT 0,
  downloads_count INTEGER NOT NULL DEFAULT 0,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_telemetry_devices_last_seen
  ON telemetry_devices (last_seen_at DESC);

CREATE TABLE IF NOT EXISTS telemetry_events (
  id VARCHAR(64) PRIMARY KEY,
  device_id VARCHAR(64) NOT NULL,
  event_type VARCHAR(40) NOT NULL,
  service_name VARCHAR(40) NOT NULL DEFAULT 'core',
  user_name VARCHAR(80) NOT NULL DEFAULT '',
  user_email VARCHAR(160) NOT NULL DEFAULT '',
  device_model VARCHAR(120) NOT NULL DEFAULT '',
  platform VARCHAR(40) NOT NULL DEFAULT '',
  app_version VARCHAR(32) NOT NULL DEFAULT '1.0.0',
  detail VARCHAR(200) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_telemetry_events_created
  ON telemetry_events (created_at DESC);

-- Microservice : Administration (hash scrypt du mot de passe administrateur)
CREATE TABLE IF NOT EXISTS admin_config (
  key VARCHAR(64) PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Base administrative consolidée (annuaire central alimenté par le script de collecte)
CREATE TABLE IF NOT EXISTS admin_directory (
  device_id VARCHAR(64) PRIMARY KEY,
  user_name VARCHAR(80) NOT NULL DEFAULT '',
  user_email VARCHAR(160) NOT NULL DEFAULT '',
  device_type VARCHAR(24) NOT NULL DEFAULT 'mobile',
  device_model VARCHAR(120) NOT NULL DEFAULT 'Appareil inconnu',
  os_name VARCHAR(60) NOT NULL DEFAULT 'Inconnu',
  browser_name VARCHAR(60) NOT NULL DEFAULT 'Inconnu',
  app_mode VARCHAR(24) NOT NULL DEFAULT 'web',
  app_version VARCHAR(32) NOT NULL DEFAULT '1.0.0',
  screen_size VARCHAR(32) NOT NULL DEFAULT '',
  language VARCHAR(24) NOT NULL DEFAULT '',
  timezone VARCHAR(64) NOT NULL DEFAULT '',
  ip_address VARCHAR(64) NOT NULL DEFAULT '',
  downloaded BOOLEAN NOT NULL DEFAULT FALSE,
  connections_count INTEGER NOT NULL DEFAULT 0,
  downloads_count INTEGER NOT NULL DEFAULT 0,
  agencies_count INTEGER NOT NULL DEFAULT 0,
  source VARCHAR(64) NOT NULL DEFAULT 'telemetry',
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_directory_email
  ON admin_directory (LOWER(user_email));

CREATE INDEX IF NOT EXISTS idx_admin_directory_last_seen
  ON admin_directory (last_seen_at DESC);

