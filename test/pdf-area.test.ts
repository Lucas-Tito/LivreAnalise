import { createRequire } from 'module'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { areaAnchor, normalizeRect, type AreaTextItem } from '../src/shared/pdfArea'
import { layoutPdfText } from '../src/shared/pdfText'
import { areaToBox, boxToArea } from '../src/renderer/src/lib/pdfGeometry'
import { buildAiExport } from '../src/shared/aiExport'
import type { Code, Coding, Note, PageArea } from '../src/shared/types'

// Item de 6 pontos por caractere, fonte de 10, na linha de base y.
const item = (str: string, x: number, y: number, hasEOL = false): AreaTextItem => ({
  str,
  hasEOL,
  transform: [10, 0, 0, 10, x, y],
  width: str.length * 6
})

describe('âncora de uma área', () => {
  const items = [
    item('Figura ', 100, 700),
    item('1', 142, 700, true),
    item('legenda da figura', 100, 680, true),
    item('fora daqui', 400, 500)
  ]
  const { itemStarts } = layoutPdfText([items])
  const view = [0, 0, 612, 792]

  it('é o primeiro caractere coberto, na ordem do texto', () => {
    expect(areaAnchor(items, itemStarts[0], view, { x1: 90, y1: 670, x2: 250, y2: 720 })).toBe(0)
  })

  it('conta só caracteres cujo centro está dentro', () => {
    // o retângulo começa no meio de "legenda": o "l" (centro em 103) fica de fora
    expect(areaAnchor(items, itemStarts[0], view, { x1: 105, y1: 675, x2: 133, y2: 695 })).toBe(
      itemStarts[0][2] + 1
    )
  })

  it('figura sem texto não tem âncora', () => {
    expect(areaAnchor(items, itemStarts[0], view, { x1: 0, y1: 0, x2: 50, y2: 50 })).toBeNull()
  })

  it('conta as coordenadas a partir do canto da caixa da página', () => {
    const deslocada = [50, 50, 662, 842]
    expect(areaAnchor(items, itemStarts[0], deslocada, { x1: 340, y1: 440, x2: 420, y2: 470 })).toBe(
      itemStarts[0][3]
    )
  })

  it('normaliza cantos invertidos e arredonda', () => {
    expect(normalizeRect({ x1: 10.123, y1: 50, x2: 2, y2: 5.555 })).toEqual({ x1: 2, y1: 5.56, x2: 10.12, y2: 50 })
  })
})

describe('área na tela e de volta', () => {
  // viewport do pdf.js na escala 1 para uma página 612x792 sem rotação
  const vt = [1, 0, 0, -1, 0, 792]
  const view = [0, 0, 612, 792]

  it('o y do PDF cresce para cima; o da tela, para baixo', () => {
    expect(areaToBox(vt, view, { x1: 100, y1: 700, x2: 200, y2: 750 })).toEqual({
      left: 100,
      top: 42,
      width: 100,
      height: 50
    })
  })

  it('caixa desenhada vira a mesma área, inclusive com a página girada', () => {
    const rect = { x1: 100, y1: 200, x2: 300, y2: 260 }
    expect(boxToArea(vt, view, areaToBox(vt, view, rect))).toEqual(rect)
    const girada = [0, 1, 1, 0, 0, 0] // rotação de 90°: troca os eixos
    expect(boxToArea(girada, view, areaToBox(girada, view, rect))).toEqual(rect)
  })
})

describe('exportação para IA com área', () => {
  const code = (id: number, name: string): Code => ({
    id,
    guid: `g${id}`,
    name,
    color: '#000',
    description: null,
    parentId: null,
    sortOrder: 0,
    createdAt: ''
  })
  const area = (page: number): PageArea => ({ page, x1: 0, y1: 0, x2: 10, y2: 10 })
  const coding = (id: number, codeId: number, a: PageArea | null, s = 0, e = 0): Coding => ({
    id,
    guid: `c${id}`,
    documentId: 1,
    codeId,
    startPos: s,
    endPos: e,
    area: a,
    createdAt: ''
  })

  it('lista as áreas depois do texto, como área e página, com os códigos juntos', () => {
    const codings = [
      coding(1, 1, null, 0, 5),
      coding(2, 2, { ...area(2), x1: 5 }),
      coding(3, 1, area(0)),
      coding(4, 2, area(0))
    ]
    const nota: Note = {
      id: 1,
      guid: 'n',
      title: 'Obs',
      body: 'figura central',
      scope: 'excerpt',
      documentId: 1,
      startPos: 0,
      endPos: 0,
      anchorStatus: 'attached',
      anchorText: null,
      area: area(0),
      createdAt: '',
      updatedAt: ''
    }
    const out = buildAiExport({
      projectName: 'P',
      scope: 'document',
      codes: [code(1, 'Medo'), code(2, 'Grafico')],
      collections: [],
      members: [],
      documents: [{ id: 1, name: 'Relatorio', plainText: 'texto corrido', codings }],
      allCodings: codings,
      includeNotes: true,
      notesByDocument: { 1: [nota] }
    })
    expect(out).toContain('«texto» [Medo] corrido')
    expect(out).toContain(
      '### Citações por área — Relatorio\n\n' +
        '- [área, página 1] [Medo, Grafico]\n' +
        '- [área, página 3] [Grafico]'
    )
    expect(out).toContain('- [área, página 1] Obs — figura central')
  })

  it('no escopo estrutura com trechos, a área entra como área e página', () => {
    const codings = [coding(1, 1, area(4))]
    const out = buildAiExport({
      projectName: 'P',
      scope: 'structure',
      codes: [code(1, 'Medo')],
      collections: [],
      members: [],
      documents: [],
      allCodings: codings,
      includeQuotes: true,
      quoteDocuments: [{ id: 1, name: 'Relatorio', plainText: '', codings }]
    })
    expect(out).toContain('- [Relatorio] [área, página 5]')
  })
})

const require = createRequire(import.meta.url)
let nativeOk = true
try {
  const Database = require('better-sqlite3')
  new Database(':memory:').close()
} catch {
  nativeOk = false
}

describe.skipIf(!nativeOk)('citação por área no banco', () => {
  let db: typeof import('../src/main/db')
  let repos: typeof import('../src/main/db/repositories')
  let history: typeof import('../src/main/history/stack')

  beforeEach(async () => {
    db = await import('../src/main/db')
    repos = await import('../src/main/db/repositories')
    history = await import('../src/main/history/stack')
    db.openDatabase(':memory:')
    history.clearAllHistory()
  })

  afterEach(() => {
    db.closeDatabase()
    history.clearAllHistory()
  })

  const pdf = (texto = 'Figura 1 legenda') =>
    repos.createDocument({
      name: 'Relatorio',
      plainText: texto,
      originalFormat: 'pdf',
      file: { mimeType: 'application/pdf', data: new Uint8Array([1, 2, 3]) }
    })
  const area = (x1: number): PageArea => ({ page: 0, x1, y1: 10, x2: x1 + 50, y2: 60 })

  it('duas áreas com a mesma âncora e o mesmo código não se fundem nem colidem', () => {
    const doc = pdf()
    const code = repos.createCode({ name: 'Grafico', color: '#0f0' })
    repos.createCoding({ documentId: doc.id, codeId: code.id, startPos: 0, endPos: 0, area: area(10) })
    repos.createCoding({ documentId: doc.id, codeId: code.id, startPos: 0, endPos: 0, area: area(40) })
    // repetir o mesmo retângulo devolve a citação que já existe
    repos.createCoding({ documentId: doc.id, codeId: code.id, startPos: 0, endPos: 0, area: area(40) })
    // e um trecho de texto encostado na âncora não engole as áreas
    repos.createCoding({ documentId: doc.id, codeId: code.id, startPos: 0, endPos: 6 })
    const lista = repos.listCodingsByDocument(doc.id)
    expect(lista.map((c) => c.area?.x1 ?? null).sort()).toEqual([10, 40, null])
    expect(lista.find((c) => !c.area)).toMatchObject({ startPos: 0, endPos: 6 })
  })

  it('o índice único continua valendo para citações de texto', () => {
    const doc = pdf()
    const code = repos.createCode({ name: 'Grafico', color: '#0f0' })
    repos.createCoding({ documentId: doc.id, codeId: code.id, startPos: 0, endPos: 6 })
    const raw = db.getRaw()
    expect(() =>
      raw
        .prepare('INSERT INTO codings (guid, document_id, code_id, start_pos, end_pos) VALUES (?, ?, ?, 0, 6)')
        .run('dup', doc.id, code.id)
    ).toThrow(/UNIQUE/)
  })

  it('mover a área grava o retângulo novo e o desfazer devolve o antigo', () => {
    const doc = pdf()
    const code = repos.createCode({ name: 'Grafico', color: '#0f0' })
    const c = repos.createCoding({ documentId: doc.id, codeId: code.id, startPos: 0, endPos: 0, area: area(10) })
    repos.updateCoding({ id: c.id, startPos: 9, endPos: 9, area: area(200) })
    expect(repos.listCodingsByDocument(doc.id)[0]).toMatchObject({ startPos: 9, area: area(200) })
    history.historyUndo()
    expect(repos.listCodingsByDocument(doc.id)[0]).toMatchObject({ startPos: 0, area: area(10) })
  })

  it('recusa área fora de PDF ou com retângulo vazio', () => {
    const txt = repos.createDocument({ name: 't', plainText: 'abc', originalFormat: 'txt' })
    const code = repos.createCode({ name: 'X', color: '#000' })
    expect(() =>
      repos.createCoding({ documentId: txt.id, codeId: code.id, startPos: 0, endPos: 0, area: area(1) })
    ).toThrow(/PDF/)
    const doc = pdf()
    expect(() =>
      repos.createCoding({
        documentId: doc.id,
        codeId: code.id,
        startPos: 0,
        endPos: 0,
        area: { page: 0, x1: 5, y1: 5, x2: 5, y2: 50 }
      })
    ).toThrow(/inválida/)
  })

  it('na lista de citações do código a área vem sem texto, e o que vier do leitor não é guardado', () => {
    const doc = pdf()
    const code = repos.createCode({ name: 'Grafico', color: '#0f0' })
    const comLixo = { ...area(10), text: 'l1x0 0CR' } as PageArea
    repos.createCoding({ documentId: doc.id, codeId: code.id, startPos: 0, endPos: 0, area: comLixo })
    repos.createCoding({ documentId: doc.id, codeId: code.id, startPos: 9, endPos: 16 })
    expect(repos.listCodingsByCode(code.id).map((q) => q.text)).toEqual(['', 'legenda'])
    expect(repos.listCodingsByDocument(doc.id).find((c) => c.area)?.area).toEqual(area(10))
  })

  it('realinhar o texto do PDF não mexe nas áreas, só traz a âncora para dentro', () => {
    const doc = pdf('Figura 1 legenda longa')
    const code = repos.createCode({ name: 'Grafico', color: '#0f0' })
    repos.createCoding({ documentId: doc.id, codeId: code.id, startPos: 20, endPos: 20, area: area(10) })
    repos.createNote({ scope: 'excerpt', documentId: doc.id, startPos: 20, area: area(10), body: 'n' })
    expect(repos.reconcilePdfText(doc.id, 'Figura 1')).toBe(true)
    expect(repos.listCodingsByDocument(doc.id)[0]).toMatchObject({ startPos: 8, endPos: 8, area: area(10) })
    const [nota] = repos.listNotesByDocument(doc.id)
    expect(nota).toMatchObject({ anchorStatus: 'attached', startPos: 8, area: area(10) })
  })

  it('religar uma nota numa área e depois num trecho de texto', () => {
    const doc = pdf()
    const nota = repos.createNote({ scope: 'excerpt', documentId: doc.id, startPos: 0, endPos: 6, body: 'n' })
    repos.updateNote({ id: nota.id, startPos: 3, endPos: 3, area: area(10) })
    expect(repos.listNotesByDocument(doc.id)[0]).toMatchObject({ startPos: 3, endPos: 3, area: area(10) })
    history.historyUndo()
    expect(repos.listNotesByDocument(doc.id)[0]).toMatchObject({ startPos: 0, endPos: 6, area: null })
    repos.updateNote({ id: nota.id, startPos: 3, endPos: 3, area: area(10) })
    repos.updateNote({ id: nota.id, startPos: 9, endPos: 16 })
    expect(repos.listNotesByDocument(doc.id)[0]).toMatchObject({ startPos: 9, endPos: 16, area: null })
  })
})
