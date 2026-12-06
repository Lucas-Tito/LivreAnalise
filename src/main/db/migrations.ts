import type Database from 'better-sqlite3'
import { CODINGS_UNIQUE_TEXT_SPAN_DDL, DOCUMENT_FILES_DDL, NOTES_DDL, SCHEMA_DDL } from './ddl'

/**
 * Versão do schema do banco, independente da versão do aplicativo
 * (`project_meta.app_version`). Bancos legados, criados antes de existir
 * versionamento, não têm carimbo (`user_version = 0`) e correspondem à
 * versão 1.
 */
export const CURRENT_SCHEMA_VERSION = 6

export interface Migration {
  version: number
  description: string
  /**
   * Aplica a migração. Precisa ser idempotente (usar `IF NOT EXISTS`):
   * o carimbo da versão só é gravado depois que a transação commita,
   * então uma queda no meio do caminho faz a migração rodar de novo
   * na próxima abertura.
   */
  up: (raw: Database.Database) => void
}

/**
 * Registro ordenado das migrações. Mudanças futuras de schema entram aqui
 * com a próxima versão.
 */
export const MIGRATIONS: Migration[] = [
  {
    version: 2,
    description: 'cria a tabela de notas (memos de projeto, documento e trecho)',
    up: (raw) => {
      raw.exec(NOTES_DDL)
    }
  },
  {
    version: 3,
    description: 'cria a tabela do arquivo original dos documentos (PDF)',
    up: (raw) => {
      raw.exec(DOCUMENT_FILES_DDL)
    }
  },
  {
    version: 4,
    description: 'citação e nota por área num PDF (coluna area) e índice único só para as de texto',
    up: (raw) => {
      addColumnIfMissing(raw, 'codings', 'area', 'TEXT')
      addColumnIfMissing(raw, 'notes', 'area', 'TEXT')
      raw.exec('DROP INDEX IF EXISTS codings_unique_span')
      raw.exec(CODINGS_UNIQUE_TEXT_SPAN_DDL)
    }
  },
  {
    version: 5,
    description: 'permite categorias vazias',
    up: (raw) => {
      const columns = raw.pragma('table_info(codes)') as { name: string }[]
      if (!columns.some((column) => column.name === 'is_category')) {
        raw.exec('ALTER TABLE codes ADD COLUMN is_category INTEGER NOT NULL DEFAULT 0')
      }
      raw.exec('UPDATE codes SET is_category = 1 WHERE id IN (SELECT parent_id FROM codes WHERE parent_id IS NOT NULL)')
    }
  },
  {
    version: 6,
    description: 'adiciona memos de códigos, categorias e grupos',
    up: (raw) => {
      for (const table of ['codes', 'code_groups']) {
        const columns = raw.pragma(`table_info(${table})`) as { name: string }[]
        if (!columns.some((column) => column.name === 'memo')) {
          raw.exec(`ALTER TABLE ${table} ADD COLUMN memo TEXT NOT NULL DEFAULT ''`)
        }
      }
    }
  }
]

// O ALTER TABLE não tem IF NOT EXISTS: num projeto novo a coluna já vem do
// SCHEMA_DDL, e a migração precisa continuar idempotente.
function addColumnIfMissing(raw: Database.Database, table: string, column: string, type: string): void {
  const cols = raw.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>
  if (!cols.some((c) => c.name === column)) raw.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`)
}

export function getSchemaVersion(raw: Database.Database): number {
  const row = raw.prepare('PRAGMA user_version').get() as { user_version: number }
  return row.user_version
}

export function setSchemaVersion(raw: Database.Database, version: number): void {
  raw.pragma(`user_version = ${version}`)
}

export interface MigrateOptions {
  migrations?: Migration[]
  targetVersion?: number
}

/**
 * Garante o schema e aplica as migrações pendentes na abertura do projeto.
 *
 * - Nada é escrito antes das checagens: um banco de um app mais novo é recusado
 *   com o arquivo intacto.
 * - Banco legado (sem carimbo) conta como versão 1 e passa pelo mesmo pipeline
 *   dos demais, em vez de ser carimbado direto no alvo.
 * - As migrações pendentes e o carimbo da versão vão na MESMA transação: se
 *   qualquer uma falhar, nada é aplicado e a versão não muda.
 */
export function migrateDatabase(raw: Database.Database, options?: MigrateOptions): void {
  const migrations = options?.migrations ?? MIGRATIONS
  const target = options?.targetVersion ?? CURRENT_SCHEMA_VERSION

  // As checagens vem antes de qualquer escrita. O `exec(SCHEMA_DDL)` ficava
  // antes delas, entao a recusa que promete "nao corromper" ja tinha escrito:
  // num projeto de um app mais novo, onde uma tabela tivesse sido renomeada, o
  // `CREATE TABLE IF NOT EXISTS` recriava a antiga, vazia, antes do erro.
  const seen = new Set<number>()
  for (const m of migrations) {
    if (seen.has(m.version)) {
      throw new Error(`Migração duplicada para a versão ${m.version}`)
    }
    seen.add(m.version)
  }

  const stamped = getSchemaVersion(raw)
  if (stamped > target) {
    throw new Error(
      `O projeto foi criado por uma versão mais nova do aplicativo (schema ${stamped}, esperado ${target}). Atualize o LivreAnalise para abri-lo.`
    )
  }

  raw.exec(SCHEMA_DDL)

  // Banco legado nao tem carimbo (0) e corresponde a versao 1. Tratar como 1,
  // em vez de carimbar direto no alvo, faz ele passar pelo mesmo pipeline de
  // todo mundo: carimbar e pular as migracoes so funciona enquanto cada uma
  // for um CREATE espelhado no DDL, acoplamento que nada no codigo garante --
  // o primeiro ALTER TABLE deixaria o projeto MAIS ANTIGO sem a coluna nova.
  const current = stamped === 0 ? 1 : stamped

  const pending = migrations
    .filter((m) => m.version > current && m.version <= target)
    .sort((a, b) => a.version - b.version)

  // O carimbo entra na MESMA transacao das migracoes. Fora dela havia uma
  // janela entre o commit e o carimbo: queda de energia ali fazia tudo rodar de
  // novo na abertura seguinte. Hoje e inofensivo (a unica migracao e um CREATE
  // IF NOT EXISTS), mas a primeira que tiver INSERT ou UPDATE duplicaria dado.
  // `PRAGMA user_version` e transacional: volta no rollback junto com o resto.
  const apply = raw.transaction((list: Migration[]) => {
    for (const m of list) m.up(raw)
    setSchemaVersion(raw, target)
  })
  apply(pending)
}
