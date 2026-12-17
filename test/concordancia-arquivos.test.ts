import { createRequire } from 'module'
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { createHash } from 'crypto'
import { join } from 'path'
import { tmpdir } from 'os'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
let nativeOk = true
try {
  const Database = require('better-sqlite3')
  new Database(':memory:').close()
} catch {
  nativeOk = false
}

const hash = (caminho: string): string =>
  createHash('sha256').update(readFileSync(caminho)).digest('hex')

/**
 * O fluxo de verdade: um projeto com documentos e códigos é copiado para o
 * colega, cada um codifica a sua cópia, e a comparação lê a do colega.
 */
describe.skipIf(!nativeOk)('comparação com o arquivo do outro codificador', () => {
  let db: typeof import('../src/main/db')
  let repos: typeof import('../src/main/db/repositories')
  let servico: typeof import('../src/main/services/concordancia')
  let pasta = ''
  let caminhoA = ''
  let caminhoB = ''

  beforeEach(async () => {
    db = await import('../src/main/db')
    repos = await import('../src/main/db/repositories')
    servico = await import('../src/main/services/concordancia')
    pasta = mkdtempSync(join(tmpdir(), 'atlas-concordancia-'))
    caminhoA = join(pasta, 'ana.liva')
    caminhoB = join(pasta, 'bruno.liva')

    // projeto de partida, com o livro de códigos e os documentos
    db.openDatabase(caminhoA)
    const medo = repos.createCode({ name: 'Medo', color: '#f00' })
    const categoria = repos.createCode({ name: 'Emoções', color: '#999', isCategory: true })
    repos.createCode({ name: 'Raiva', color: '#0f0', parentId: categoria.id })
    const d1 = repos.createDocument({ name: 'Entrevista 1', plainText: 'abcdefghij', originalFormat: 'txt' })
    repos.createDocument({ name: 'Entrevista 2', plainText: 'texto que muda', originalFormat: 'txt' })
    // codificado antes da cópia: os dois partem dele
    repos.createCoding({ documentId: d1.id, codeId: medo.id, startPos: 0, endPos: 4 })
    db.closeDatabase()
    copyFileSync(caminhoA, caminhoB)

    // o colega codifica a cópia dele
    db.openDatabase(caminhoB)
    const codigosB = repos.listCodes()
    const docsB = repos.listDocuments()
    const doc1 = docsB.find((d) => d.name === 'Entrevista 1')!
    const doc2 = docsB.find((d) => d.name === 'Entrevista 2')!
    const raivaB = codigosB.find((c) => c.name === 'Raiva')!
    const [codMedo] = repos.listCodingsByDocument(doc1.id)
    repos.updateCoding({ id: codMedo.id, startPos: 2, endPos: 6 })
    repos.createCoding({ documentId: doc1.id, codeId: raivaB.id, startPos: 7, endPos: 9 })
    const novo = repos.createCode({ name: 'Ironia', color: '#00f' })
    repos.createCoding({ documentId: doc1.id, codeId: novo.id, startPos: 0, endPos: 1 })
    repos.updateDocumentText(doc2.id, 'texto que mudou')
    repos.createDocument({ name: 'Diário de campo', plainText: 'notas', originalFormat: 'txt' })
    db.closeDatabase()

    db.openDatabase(caminhoA)
  })

  afterEach(() => {
    db.closeDatabase()
    rmSync(pasta, { recursive: true, force: true })
  })

  it('lê o .liva do colega sem alterar o arquivo', () => {
    const antes = hash(caminhoB)
    const outro = servico.lerProjetoLiva(caminhoB)
    expect(hash(caminhoB)).toBe(antes)
    // a categoria não entra: não recebe citação
    expect(outro.codigos.map((c) => c.nome).sort()).toEqual(['Ironia', 'Medo', 'Raiva'])
    expect(outro.documentos.map((d) => d.nome)).toEqual(['Diário de campo', 'Entrevista 1', 'Entrevista 2'])
  })

  it('casa documentos e códigos pelo guid e monta as divergências', async () => {
    const r = await servico.compararComArquivo(caminhoB)

    expect(r.documentosComparados).toBe(1)
    expect(r.documentosComTextoDiferente).toEqual(['Entrevista 2'])
    expect(r.documentosSemPar).toEqual([{ nome: 'Diário de campo', lado: 'b' }])
    expect(r.codigosSemPar).toEqual([{ nome: 'Ironia', lado: 'b' }])

    // Medo: ana 0-4, bruno 2-6; Raiva: só bruno 7-9
    expect(r.porCodigo.map((p) => [p.codigo.nome, p.medida.ambos, p.medida.soA, p.medida.soB])).toEqual([
      ['Medo', 2, 2, 2],
      ['Raiva', 0, 0, 2]
    ])
    expect(
      r.divergencias.map((d) => [d.tipo, d.codigoNome, d.partes.map((p) => `${p.quem}:${p.texto}`)])
    ).toEqual([
      ['extensao', 'Medo', ['a:ab', 'ambos:cd', 'b:ef']],
      ['so-b', 'Raiva', ['b:hi']]
    ])
    const doc1 = repos.listDocuments().find((d) => d.name === 'Entrevista 1')!
    expect(r.divergencias[0].documentoId).toBe(doc1.id)
  })

  it('o .qdpx exportado pelo colega dá o mesmo resultado que o .liva', async () => {
    const { exportQdpx } = await import('../src/main/qdpx/export')
    const caminhoQdpx = join(pasta, 'bruno.qdpx')
    db.closeDatabase()
    db.openDatabase(caminhoB)
    await exportQdpx(caminhoQdpx, 'bruno')
    db.closeDatabase()
    db.openDatabase(caminhoA)

    const pelaCopia = await servico.compararComArquivo(caminhoB)
    const peloQdpx = await servico.compararComArquivo(caminhoQdpx)
    expect(peloQdpx).toEqual(pelaCopia)
  })

  it('recusa arquivo que não é projeto', () => {
    const lixo = join(pasta, 'lixo.liva')
    writeFileSync(lixo, 'isto não é um banco SQLite, só texto qualquer '.repeat(200))
    expect(() => servico.lerProjetoLiva(lixo)).toThrow('não é um projeto')
  })
})
