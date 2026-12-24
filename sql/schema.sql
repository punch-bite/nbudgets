-- N Budget · Schéma PostgreSQL (compatible avec tout serveur PostgreSQL externe)
-- Exécuté automatiquement par l'API lors de la première connexion si les tables n'existent pas encore.

CREATE TABLE IF NOT EXISTS user_profiles (
  device_id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(80) NOT NULL DEFAULT '',
  email VARCHAR(160) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_profiles_email
  ON user_profiles (LOWER(email));
