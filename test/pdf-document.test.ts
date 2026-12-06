import { createRequire } from 'module'
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { minimalPdf } from './helpers/minimalPdf'

const require = createRequire(import.meta.url)
let nativeOk = true
try {
  const Database = require('better-sqlite3')
  new Database(':memory:').close()
} catch {
  nativeOk = false
}

describe.skipIf(!nativeOk)('documento PDF no projeto', () => {
  let db: typeof import('../src/main/db')
  let repos: typeof import('../src/main/db/repositories')
  let history: typeof import('../src/main/history/stack')
  let importer: typeof import('../src/main/services/documentImport')
  let dir = ''

  const escrever = (nome: string, conteudo: Uint8Array | string): string => {
    const path = join(dir, nome)
    writeFileSync(path, conteudo)
    return path
  }

  beforeEach(async () => {
    db = await import('../src/main/db')
    repos = await import('../src/main/db/repositories')
    history = await import('../src/main/history/stack')
    importer = await import('../src/main/services/documentImport')
    dir = mkdtempSync(join(tmpdir(), 'atlas-pdf-'))
    db.openDatabase(':memory:')
    history.clearAllHistory()
  })

  afterEach(() => {
    db.closeDatabase()
    history.clearAllHistory()
    rmSync(dir, { recursive: true, force: true })
  })

  it('importa o PDF com o texto extraído e guarda o arquivo intacto', async () => {
    const bytes = minimalPdf([['Entrevista com a professora']])
    const { documents, warnings } = await importer.importDocumentFiles([escrever('Artigo.pdf', bytes)])
    expect(warnings).toEqual([])
    expect(documents).toHaveLength(1)
    const doc = repos.getDocument(documents[0].id)!
    expect(doc.originalFormat).toBe('pdf')
    expect(doc.name).toBe('Artigo')
    expect(doc.sourceFilename).toBe('Artigo.pdf')
    expect(doc.plainText).toBe('Entrevista com a professora')
    expect(repos.getDocumentFile(doc.id)).toEqual({ mimeType: 'application/pdf', data: bytes })
  })

  it('a listagem não carrega os bytes do PDF', async () => {
    await importer.importDocumentFiles([escrever('a.pdf', minimalPdf([['x']]))])
    expect(Object.keys(repos.listDocuments()[0])).not.toContain('data')
  })

  it('PDF sem texto entra com aviso; arquivo com erro não impede os outros', async () => {
    const { documents, warnings } = await importer.importDocumentFiles([
      escrever('escaneado.pdf', minimalPdf([[]])),
      escrever('quebrado.pdf', 'isto não é um pdf'),
      escrever('notas.txt', 'texto simples')
    ])
    expect(documents.map((d) => d.name)).toEqual(['escaneado', 'notas'])
    expect(warnings).toHaveLength(2)
    expect(warnings[0]).toMatch(/"escaneado\.pdf" não tem texto selecionável/)
    expect(warnings[1]).toMatch(/"quebrado\.pdf" não foi importado/)
  })

  it('desfazer e refazer a importação trazem o arquivo de volta', async () => {
    const bytes = minimalPdf([['abc']])
    const { documents } = await importer.importDocumentFiles([escrever('a.pdf', bytes)])
    const id = documents[0].id
    history.historyUndo()
    expect(repos.getDocument(id)).toBeNull()
    expect(repos.getDocumentFile(id)).toBeNull()
    history.historyRedo()
    expect(repos.getDocumentFile(id)?.data).toEqual(bytes)
  })

  it('desfazer a exclusão devolve o PDF junto com citações', async () => {
    const bytes = minimalPdf([['medo de falar']])
    const { documents } = await importer.importDocumentFiles([escrever('a.pdf', bytes)])
    const id = documents[0].id
    const code = repos.createCode({ name: 'Medo', color: '#f00' })
    repos.createCoding({ documentId: id, codeId: code.id, startPos: 0, endPos: 4 })
    repos.deleteDocument(id)
    expect(repos.getDocumentFile(id)).toBeNull()
    history.historyUndo()
    expect(repos.getDocumentFile(id)?.data).toEqual(bytes)
    expect(repos.listCodingsByDocument(id)).toHaveLength(1)
  })

  it('recusa editar o texto de um PDF', async () => {
    const { documents } = await importer.importDocumentFiles([escrever('a.pdf', minimalPdf([['abc']]))])
    expect(() => repos.updateDocumentText(documents[0].id, 'outro')).toThrow(/PDF/)
    expect(repos.getDocument(documents[0].id)?.plainText).toBe('abc')
  })

  it('realinhar o texto leva citações e notas junto, sem entrar no desfazer', async () => {
    const doc = repos.createDocument({
      name: 'Artigo',
      plainText: 'o medo de falar em publico',
      originalFormat: 'pdf',
      file: { mimeType: 'application/pdf', data: new Uint8Array([1]) }
    })
    const code = repos.createCode({ name: 'Medo', color: '#f00' })
    repos.createCoding({ documentId: doc.id, codeId: code.id, startPos: 2, endPos: 6 })
    const note = repos.createNote({ scope: 'excerpt', documentId: doc.id, startPos: 10, endPos: 15 })
    history.clearAllHistory()

    // a extração nova juntou um espaço a mais no começo
    const novo = 'o  medo de falar em publico'
    expect(repos.reconcilePdfText(doc.id, novo)).toBe(true)

    expect(repos.getDocument(doc.id)?.plainText).toBe(novo)
    const [c] = repos.listCodingsByDocument(doc.id)
    expect(novo.slice(c.startPos, c.endPos)).toBe('medo')
    const n = repos.listNotesByDocument(doc.id).find((x) => x.id === note.id)!
    expect(novo.slice(n.startPos!, n.endPos!)).toBe('falar')
    expect(history.historyState().canUndo).toBe(false)
  })

  it('realinhar não mexe em documento de texto nem em texto igual', () => {
    const txt = repos.createDocument({ name: 't', plainText: 'abc', originalFormat: 'txt' })
    expect(repos.reconcilePdfText(txt.id, 'xyz')).toBe(false)
    expect(repos.getDocument(txt.id)?.plainText).toBe('abc')
    const pdf = repos.createDocument({ name: 'p', plainText: 'abc', originalFormat: 'pdf' })
    expect(repos.reconcilePdfText(pdf.id, 'abc')).toBe(false)
  })
})
