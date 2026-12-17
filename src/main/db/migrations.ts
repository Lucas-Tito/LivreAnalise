import Database from 'better-sqlite3'
import {
  CODINGS_UNIQUE_TEXT_SPAN_DDL,
  DOCUMENT_CLASSIFICATION_DDL,
  DOCUMENT_FILES_DDL,
  DOCUMENT_FOLDER_COLUMN,
  NOTES_DDL,
  SCHEMA_DDL
} from './ddl'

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
    description: 'características e pastas de documento',
    up: (raw) => {
      raw.exec(DOCUMENT_CLASSIFICATION_DDL)
      // Com a referência à pasta: a conferência do schema acrescentaria a
      // coluna sem ela, e apagar a pasta deixaria o documento apontando para
      // uma pasta que não existe.
      const [coluna, ...definicao] = DOCUMENT_FOLDER_COLUMN.split(' ')
      addColumnIfMissing(raw, 'documents', coluna, definicao.join(' '))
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
  // A conferência só vale com o registro de verdade: os testes que passam
  // migrações de mentira esperam o banco exatamente como elas deixam.
  const conferir = migrations === MIGRATIONS && target === CURRENT_SCHEMA_VERSION
  const apply = raw.transaction((list: Migration[]) => {
    for (const m of list) m.up(raw)
    if (conferir) repairSchema(raw)
    setSchemaVersion(raw, target)
  })
  apply(pending)
}

// Índices que valem para todo projeto mas não estão no SCHEMA_DDL, porque nascem
// de uma migração (o índice único de citação só para texto, da v4).
const EXTRA_INDEX_DDL = [CODINGS_UNIQUE_TEXT_SPAN_DDL]

/**
 * Confere o banco contra a estrutura de um projeto novo e acrescenta a coluna
 * ou o índice que faltar; índice que um projeto novo não tem sai.
 *
 * O número da versão sozinho não basta: um projeto aberto numa versão de
 * desenvolvimento pode ter o número de uma versão e o conteúdo de outra (duas
 * branches usaram a v4 para coisas diferentes). Como a referência é o próprio
 * SCHEMA_DDL de um projeto novo, não existe lista à parte para esquecer de
 * atualizar. Só acrescenta, nunca apaga coluna nem dado. Mudança de dado (como
 * marcar categoria na v5) não dá para conferir aqui: fica na migração, que
 * precisa poder rodar de novo sem estragar nada.
 */
export function repairSchema(raw: Database.Database): string[] {
  const ref = new Database(':memory:')
  const feito: string[] = []
  try {
    ref.exec(SCHEMA_DDL)
    for (const ddl of EXTRA_INDEX_DDL) ref.exec(ddl)

    const tabelas = ref
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .all() as Array<{ name: string }>
    for (const { name: tabela } of tabelas) {
      const existentes = new Set(
        (raw.prepare(`PRAGMA table_info(${tabela})`).all() as Array<{ name: string }>).map((c) => c.name)
      )
      if (existentes.size === 0) continue // a tabela vem do SCHEMA_DDL, que já rodou
      const colunas = ref.prepare(`PRAGMA table_info(${tabela})`).all() as Array<{
        name: string
        type: string
        notnull: number
        dflt_value: string | null
        pk: number
      }>
      for (const c of colunas) {
        if (existentes.has(c.name) || c.pk) continue
        // O ALTER TABLE não aceita default que não seja constante; NOT NULL
        // sem default também não.
        const constante = c.dflt_value != null && !c.dflt_value.includes('(')
        const def = [c.name, c.type]
        if (constante && c.notnull) def.push('NOT NULL')
        if (constante) def.push(`DEFAULT ${c.dflt_value}`)
        raw.exec(`ALTER TABLE ${tabela} ADD COLUMN ${def.join(' ')}`)
        feito.push(`coluna ${tabela}.${c.name}`)
      }
    }

    const indices = (db: Database.Database): Map<string, string> =>
      new Map(
        (db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL").all() as Array<{
          name: string
          sql: string
        }>).map((i) => [i.name, i.sql])
      )
    const esperados = indices(ref)
    for (const [nome] of indices(raw)) {
      if (esperados.has(nome)) continue
      raw.exec(`DROP INDEX IF EXISTS ${nome}`)
      feito.push(`índice ${nome} removido`)
    }
    const atuais = indices(raw)
    for (const [nome, sql] of esperados) {
      if (atuais.has(nome)) continue
      raw.exec(sql)
      feito.push(`índice ${nome}`)
    }
  } finally {
    ref.close()
  }
  if (feito.length > 0) console.warn(`[schema] conferência acrescentou ou acertou: ${feito.join(', ')}`)
  return feito
}
