export const NOTES_DDL = `
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guid TEXT NOT NULL UNIQUE,
  title TEXT,
  body TEXT NOT NULL DEFAULT '',
  scope TEXT NOT NULL,
  document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,
  start_pos INTEGER,
  end_pos INTEGER,
  anchor_status TEXT NOT NULL DEFAULT 'attached',
  anchor_text TEXT,
  area TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS notes_by_document ON notes(document_id);
CREATE INDEX IF NOT EXISTS notes_by_scope ON notes(scope);
`

// O arquivo original de um documento que é exibido como ele é (o PDF), e não
// como texto. Fica numa tabela à parte para a listagem de documentos não
// carregar os bytes: só abrir o documento os lê.
export const DOCUMENT_FILES_DDL = `
CREATE TABLE IF NOT EXISTS document_files (
  document_id INTEGER PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
  mime_type TEXT NOT NULL,
  data BLOB NOT NULL,
  sha256 TEXT NOT NULL
);
`

// Uma citação de texto não se repete: mesmo documento, código e intervalo. A
// citação por área (coluna \`area\`) não tem intervalo de texto próprio, só uma
// âncora, e duas áreas diferentes podem ter a mesma; por isso o índice vale só
// para as de texto. Ele fica fora do SCHEMA_DDL porque cita a coluna nova: num
// projeto antigo o DDL roda antes da migração que a cria.
export const CODINGS_UNIQUE_TEXT_SPAN_DDL = `
CREATE UNIQUE INDEX IF NOT EXISTS codings_unique_text_span
  ON codings(document_id, code_id, start_pos, end_pos) WHERE area IS NULL;
`

export const SCHEMA_DDL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS project_meta (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guid TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  app_version TEXT NOT NULL DEFAULT '0.1.0'
);

CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guid TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  plain_text TEXT NOT NULL,
  original_format TEXT NOT NULL,
  source_filename TEXT,
  char_count INTEGER NOT NULL DEFAULT 0,
  imported_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guid TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#2563eb',
  description TEXT,
  memo TEXT NOT NULL DEFAULT '',
  is_category INTEGER NOT NULL DEFAULT 0,
  parent_id INTEGER REFERENCES codes(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS code_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guid TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  memo TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS code_group_members (
  group_id INTEGER NOT NULL REFERENCES code_groups(id) ON DELETE CASCADE,
  code_id INTEGER NOT NULL REFERENCES codes(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, code_id)
);

CREATE TABLE IF NOT EXISTS codings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guid TEXT NOT NULL UNIQUE,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  code_id INTEGER NOT NULL REFERENCES codes(id) ON DELETE CASCADE,
  start_pos INTEGER NOT NULL,
  end_pos INTEGER NOT NULL,
  area TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS codings_by_document ON codings(document_id);
CREATE INDEX IF NOT EXISTS codings_by_code ON codings(code_id);
CREATE INDEX IF NOT EXISTS codes_by_parent ON codes(parent_id);
${NOTES_DDL}
${DOCUMENT_FILES_DDL}
`
