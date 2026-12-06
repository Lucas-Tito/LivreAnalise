import { createRequire } from 'module'
import { beforeEach, describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
let nativeOk = true
try {
  // require sozinho não basta: o dlopen é lazy e só falha no new Database.
  const Database = require('better-sqlite3')
  new Database(':memory:').close()
} catch {
  nativeOk = false
}

describe.skipIf(!nativeOk)('DB + QDPX round-trip (integration)', () => {
  let db: typeof import('../src/main/db')
  let repos: typeof import('../src/main/db/repositories')
  let exportMod: typeof import('../src/main/qdpx/export')
  let importMod: typeof import('../src/main/qdpx/import')
  let serialize: typeof import('../src/main/qdpx/serialize')

  beforeEach(async () => {
    db = await import('../src/main/db')
    repos = await import('../src/main/db/repositories')
    exportMod = await import('../src/main/qdpx/export')
    importMod = await import('../src/main/qdpx/import')
    serialize = await import('../src/main/qdpx/serialize')
  })

  it('exports the database to QDPX and re-imports it preserving data', async () => {
    db.openDatabase(':memory:')

    const parent = repos.createCode({ name: 'Emocoes', color: '#ff0000' })
    const child = repos.createCode({
      name: 'Medo',
      color: '#00ff00',
      parentId: parent.id
    })
    const work = repos.createCode({ name: 'Trabalho', color: '#0000ff' })

    const group = repos.createCollection({ name: 'Fase 1' })
    repos.addCollectionMember(group.id, child.id)
    repos.addCollectionMember(group.id, work.id)

    const doc = repos.createDocument({
      name: 'Entrevista 1',
      plainText: 'O medo de falar em publico apareceu no trabalho.',
      originalFormat: 'txt',
      sourceFilename: 'e1.txt'
    })
    repos.createCoding({ documentId: doc.id, codeId: child.id, startPos: 0, endPos: 4 })
    repos.createCoding({ documentId: doc.id, codeId: work.id, startPos: 0, endPos: 4 })
    repos.createCoding({ documentId: doc.id, codeId: work.id, startPos: 39, endPos: 47 })

    const { project } = exportMod.buildProjectFromDb('Projeto')
    const buffer = await serialize.serializeQdpx(project)

    db.openDatabase(':memory:')
    const parsed = await serialize.deserializeQdpx(buffer)
    const report = importMod.importProjectIntoDb(parsed)

    expect(report.codes).toBe(3)
    expect(report.groups).toBe(1)
    expect(report.documents).toBe(1)
    expect(report.codings).toBe(3)

    const codes = repos.listCodes()
    expect(codes).toHaveLength(3)
    const medo = codes.find((c) => c.name === 'Medo')!
    const emocoes = codes.find((c) => c.name === 'Emocoes')!
    expect(medo.parentId).toBe(emocoes.id)
    expect(medo.usageCount).toBe(1)

    const importedDoc = repos.listDocuments()[0]
    const full = repos.getDocument(importedDoc.id)!
    expect(full.plainText).toBe('O medo de falar em publico apareceu no trabalho.')

    db.closeDatabase()
  })

  it('preserves an empty category through QDPX', async () => {
    db.openDatabase(':memory:')
    repos.createCode({ name: 'Categoria vazia', color: '#111111', isCategory: true })
    repos.createCode({ name: 'Código', color: '#222222' })
    const { project, warnings } = exportMod.buildProjectFromDb('Projeto')
    expect(warnings).toEqual([])
    const buffer = await serialize.serializeQdpx(project)
    db.openDatabase(':memory:')
    importMod.importProjectIntoDb(await serialize.deserializeQdpx(buffer))
    const codes = repos.listCodes()
    expect(codes.find((c) => c.name === 'Categoria vazia')?.isCategory).toBe(true)
    expect(codes.find((c) => c.name === 'Código')?.isCategory).toBe(false)
    db.closeDatabase()
  })

  it('warns when an empty category with its own citations must be exported as a code', () => {
    db.openDatabase(':memory:')
    const code = repos.createCode({ name: 'Categoria com citações', color: '#111111' })
    const doc = repos.createDocument({ name: 'Doc', plainText: 'texto', originalFormat: 'txt' })
    repos.createCoding({ documentId: doc.id, codeId: code.id, startPos: 0, endPos: 3 })
    // Pelo app, a categoria que perde o último filho volta a ser código; este
    // estado só chega de um projeto antigo, então é montado direto no banco.
    db.getRaw().prepare('UPDATE codes SET is_category = 1 WHERE id = ?').run(code.id)
    const { project, warnings } = exportMod.buildProjectFromDb('Projeto')
    expect(project.codes.find((c) => c.guid === code.guid)?.isCodable).toBe(true)
    expect(warnings.join(' ')).toContain('Categoria com citações')
    db.closeDatabase()
  })
})
