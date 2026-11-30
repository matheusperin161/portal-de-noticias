const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('Faltou a variável DATABASE_URL (endereço do PostgreSQL).');
  process.exit(1);
}

// No Railway a conexão interna não usa SSL; a pública (proxy) usa.
const useSSL = process.env.PGSSL === 'true' || /proxy\.rlwy\.net|railway\.app/.test(connectionString);
const pool = new Pool({ connectionString, ssl: useSSL ? { rejectUnauthorized: false } : false });

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'editor',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS posts (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  editoria TEXT NOT NULL,
  format TEXT NOT NULL DEFAULT '',
  cover TEXT,
  video_url TEXT,
  featured BOOLEAN NOT NULL DEFAULT false,
  published BOOLEAN NOT NULL DEFAULT true,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS author_name TEXT NOT NULL DEFAULT '';
ALTER TABLE posts ADD COLUMN IF NOT EXISTS credits TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS posts_list_idx ON posts (published_at DESC, id DESC) WHERE published;
CREATE INDEX IF NOT EXISTS posts_editoria_idx ON posts (editoria, published_at DESC);

CREATE TABLE IF NOT EXISTS media (
  id SERIAL PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('image', 'video')),
  filename TEXT NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS media_post_idx ON media (post_id, position);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);
`;

const SOCIAL_KEYS = require('./social').NETWORKS.map(n => n.key);

async function migrate() {
  await pool.query(SCHEMA);
  for (const k of SOCIAL_KEYS) {
    await pool.query('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING', ['social_' + k, '']);
  }
  await pool.query("INSERT INTO settings (key, value) VALUES ('about', $1) ON CONFLICT (key) DO NOTHING", [
    'O Mosaico+ nasceu da percepção de que o jornalismo tradicional costuma tratar muitos temas de forma rápida e superficial. Aqui, cada editoria é uma peça de um retrato maior: meio ambiente, rural, esporte, política, moda e cultura se encontram para contar o mundo com mais profundidade.\n\nNossas reportagens unem texto, imagens, infográficos, vídeos e áudios, com apuração cuidadosa, fontes qualificadas e linguagem clara. Com os pés no Oeste catarinense e o olhar aberto para o mundo, damos espaço a histórias que muitas vezes ficam de fora da grande imprensa.'
  ]);

  // Primeiro usuário administrador, criado a partir das variáveis de ambiente.
  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM users');
  if (rows[0].n === 0) {
    const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD || '';
    if (!email || password.length < 8) {
      console.warn('Nenhum usuário ainda. Defina ADMIN_EMAIL e ADMIN_PASSWORD (mínimo 8 caracteres) para criar o administrador.');
    } else {
      const hash = await bcrypt.hash(password, 12);
      await pool.query('INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4)', [
        process.env.ADMIN_NAME || 'Administrador', email, hash, 'admin'
      ]);
      console.log('Administrador criado:', email);
    }
  }
}

async function getSettings() {
  const { rows } = await pool.query('SELECT key, value FROM settings');
  const s = {};
  for (const r of rows) s[r.key] = r.value;
  return s;
}

module.exports = { pool, migrate, getSettings, SOCIAL_KEYS };
