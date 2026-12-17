import Database from 'better-sqlite3'
import { readFile, stat } from 'fs/promises'
import {
  compararProjetos,
  type CodificacaoParaComparar,
  type ProjetoParaComparar,
  type ResultadoComparacao
} from '@shared/concordancia'
import { getRaw } from '../db'
import { normalizarDocumento } from '../qdpx/import'
import { preparePdfSources } from '../qdpx/pdfImport'
import { deserializeQdpx } from '../qdpx/serialize'

const NAO_E_PROJETO = 'Este arquivo não é um projeto do LivreAnalise.'

function temTabela(raw: Database.Database, nome: string): boolean {
  return (
    raw.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(nome) !==
    undefined
  )
}

function temColuna(raw: Database.Database, tabela: string, coluna: string): boolean {
  const colunas = raw.prepare(`PRAGMA table_info(${tabela})`).all() as Array<{ name: string }>
  return colunas.some((c) => c.name === coluna)
}

/**
 * Lê documentos, códigos e citações de um banco do LivreAnalise, sem escrever
 * nada. Serve ao projeto aberto e ao arquivo do colega, que pode ser de uma
 * versão anterior: por isso SQL direto, sem passar pelas migrações, e a coluna
 * da área só quando ela existe.
 */
export function lerProjetoDoBanco(raw: Database.Database): ProjetoParaComparar {
  if (!['documents', 'codes', 'codings'].every((t) => temTabela(raw, t))) {
    throw new Error(NAO_E_PROJETO)
  }
  const documentos = (
    raw
      .prepare('SELECT id, guid, name, plain_text FROM documents ORDER BY name, id')
      .all() as Array<{ id: number; guid: string; name: string; plain_text: string }>
  ).map((d) => ({ id: d.id, guid: d.guid, nome: d.name, texto: d.plain_text }))

  // Categoria não recebe citação: marcada como tal, ou pai de alguém.
  const codigos = (
    raw
      .prepare(
        `SELECT guid, name, color FROM codes
         WHERE is_category = 0
           AND id NOT IN (SELECT parent_id FROM codes WHERE parent_id IS NOT NULL)
         ORDER BY sort_order, name`
      )
      .all() as Array<{ guid: string; name: string; color: string }>
  ).map((c) => ({ guid: c.guid, nome: c.name, cor: c.color }))

  const area = temColuna(raw, 'codings', 'area') ? 'c.area IS NOT NULL' : '0'
  const codificacoes = (
    raw
      .prepare(
        `SELECT d.guid AS documentoGuid, k.guid AS codigoGuid,
                c.start_pos AS inicio, c.end_pos AS fim, ${area} AS area
         FROM codings c
         JOIN documents d ON d.id = c.document_id
         JOIN codes k ON k.id = c.code_id`
      )
      .all() as Array<Omit<CodificacaoParaComparar, 'area'> & { area: number }>
  ).map((c) => ({ ...c, area: c.area === 1 }))

  return { documentos, codigos, codificacoes }
}

/** O .liva do colega, aberto só para leitura. */
export function lerProjetoLiva(caminho: string): ProjetoParaComparar {
  const naoEBanco = (err: unknown): boolean => (err as { code?: string })?.code === 'SQLITE_NOTADB'
  let raw: Database.Database
  try {
    raw = new Database(caminho, { readonly: true, fileMustExist: true })
  } catch (err) {
    throw new Error(
      naoEBanco(err) ? NAO_E_PROJETO : 'Não foi possível abrir o arquivo do outro codificador.'
    )
  }
  try {
    return lerProjetoDoBanco(raw)
  } catch (err) {
    // arquivo que não é SQLite pode falhar só na primeira consulta
    if (naoEBanco(err)) throw new Error(NAO_E_PROJETO)
    throw err
  } finally {
    raw.close()
  }
}

/**
 * O .qdpx do colega, pelo mesmo caminho da importação (PDF incluído), mas sem
 * gravar em banco nenhum. A importação preserva o guid de documento e de
 * código, que é o que casa os dois lados.
 */
export async function lerProjetoQdpx(caminho: string): Promise<ProjetoParaComparar> {
  const parsed = await deserializeQdpx(await readFile(caminho))
  await preparePdfSources(parsed)
  const docs = parsed.project.documents.filter((d) => d.guid).map(normalizarDocumento)

  const pais = new Set(parsed.project.codes.map((c) => c.parentGuid).filter(Boolean))
  const codigos = parsed.project.codes
    .filter((c) => c.guid && c.isCodable !== false && !pais.has(c.guid))
    .map((c) => ({ guid: c.guid, nome: c.name, cor: c.color ?? '#2563eb' }))

  const codificacoes: CodificacaoParaComparar[] = []
  for (const doc of docs) {
    for (const sel of doc.selections) {
      if (!Number.isInteger(sel.startPosition) || !Number.isInteger(sel.endPosition)) continue
      for (const codigoGuid of sel.codeGuids) {
        codificacoes.push({
          documentoGuid: doc.guid,
          codigoGuid,
          inicio: sel.startPosition,
          fim: sel.endPosition,
          area: false
        })
      }
    }
    for (const q of doc.areas ?? []) {
      for (const codigoGuid of q.codeGuids) {
        codificacoes.push({ documentoGuid: doc.guid, codigoGuid, inicio: q.anchor, fim: q.anchor, area: true })
      }
    }
  }

  return {
    documentos: docs.map((d, i) => ({ id: -(i + 1), guid: d.guid, nome: d.name, texto: d.plainText })),
    codigos,
    codificacoes
  }
}

// A tela compara de novo a cada citação mudada durante a revisão. O arquivo do
// colega não muda nesse meio-tempo, e ler um .qdpx com PDF passa pelo pdf.js:
// guarda a última leitura enquanto o arquivo for o mesmo.
let ultimaLeitura: { caminho: string; marca: string; projeto: ProjetoParaComparar } | null = null

export async function lerProjetoDoOutro(caminho: string): Promise<ProjetoParaComparar> {
  const info = await stat(caminho).catch(() => null)
  if (!info) throw new Error('O arquivo do outro codificador não foi encontrado.')
  const marca = `${info.mtimeMs}:${info.size}`
  if (ultimaLeitura?.caminho === caminho && ultimaLeitura.marca === marca) {
    return ultimaLeitura.projeto
  }
  const projeto = /\.qdpx$/i.test(caminho) ? await lerProjetoQdpx(caminho) : lerProjetoLiva(caminho)
  ultimaLeitura = { caminho, marca, projeto }
  return projeto
}

/** Compara o projeto aberto com o arquivo do outro codificador. */
export async function compararComArquivo(caminho: string): Promise<ResultadoComparacao> {
  const outro = await lerProjetoDoOutro(caminho)
  return compararProjetos(lerProjetoDoBanco(getRaw()), outro)
}
