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

// Categoria que perde o último filho volta a ser código; categoria criada
// vazia continua categoria. Desfazer devolve a categoria junto com o filho.
describe.skipIf(!nativeOk)('categoria que fica sem filhos', () => {
  let db: typeof import('../src/main/db')
  let repos: typeof import('../src/main/db/repositories')
  let history: typeof import('../src/main/history/stack')

  const isCategory = (id: number): boolean | undefined =>
    repos.listCodes().find((c) => c.id === id)?.isCategory

  beforeEach(async () => {
    db = await import('../src/main/db')
    repos = await import('../src/main/db/repositories')
    history = await import('../src/main/history/stack')
    history.clearAllHistory()
    db.openDatabase(':memory:')
  })

  it('categoria não recebe citação de área', () => {
    const cat = repos.createCode({ name: 'Cat', color: '#111', isCategory: true })
    const doc = repos.createDocument({ name: 'D', plainText: 'abc', originalFormat: 'txt', sourceFilename: 'd.txt' })
    expect(() =>
      repos.createCoding({
        documentId: doc.id,
        codeId: cat.id,
        startPos: 0,
        endPos: 0,
        area: { page: 0, x1: 10, y1: 10, x2: 50, y2: 50 }
      })
    ).toThrow('Categorias não recebem citações')
  })

  it('categoria criada vazia continua categoria', () => {
    const cat = repos.createCode({ name: 'Vazia', color: '#111', isCategory: true })
    expect(isCategory(cat.id)).toBe(true)
  })

  it('volta a código quando o último filho sai pelo arrasto, e o desfazer devolve', () => {
    const cat = repos.createCode({ name: 'Cat', color: '#111', isCategory: true })
    const a = repos.createCode({ name: 'A', color: '#222', parentId: cat.id })
    const b = repos.createCode({ name: 'B', color: '#333', parentId: cat.id })
    history.clearAllHistory()

    repos.moveCodes({ ids: [a.id], parentId: null })
    expect(isCategory(cat.id)).toBe(true)
    repos.moveCodes({ ids: [b.id], parentId: null })
    expect(isCategory(cat.id)).toBe(false)

    history.historyUndo()
    expect(isCategory(cat.id)).toBe(true)
    expect(repos.listCodes().find((c) => c.id === b.id)?.parentId).toBe(cat.id)
    history.historyRedo()
    expect(isCategory(cat.id)).toBe(false)
  })

  it('volta a código quando o último filho vai para outra categoria', () => {
    const origem = repos.createCode({ name: 'Origem', color: '#111', isCategory: true })
    const destino = repos.createCode({ name: 'Destino', color: '#222', isCategory: true })
    const a = repos.createCode({ name: 'A', color: '#333', parentId: origem.id })

    repos.updateCode({ id: a.id, parentId: destino.id })
    expect(isCategory(origem.id)).toBe(false)
    expect(isCategory(destino.id)).toBe(true)

    history.historyUndo()
    expect(isCategory(origem.id)).toBe(true)
  })

  it('volta a código quando o último filho é excluído, e o desfazer devolve', () => {
    const cat = repos.createCode({ name: 'Cat', color: '#111', isCategory: true })
    const a = repos.createCode({ name: 'A', color: '#222', parentId: cat.id })
    history.clearAllHistory()

    repos.deleteCode(a.id)
    expect(isCategory(cat.id)).toBe(false)

    history.historyUndo()
    expect(isCategory(cat.id)).toBe(true)
    expect(repos.listCodes().find((c) => c.id === a.id)?.parentId).toBe(cat.id)
    history.historyRedo()
    expect(isCategory(cat.id)).toBe(false)
  })

  it('volta a código quando o último filho entra numa categoria nova', () => {
    const cat = repos.createCode({ name: 'Cat', color: '#111', isCategory: true })
    const a = repos.createCode({ name: 'A', color: '#222', parentId: cat.id })
    const solto = repos.createCode({ name: 'Solto', color: '#333' })
    history.clearAllHistory()

    repos.createGroupFromCodes('Nova', '#444', [a.id, solto.id])
    expect(isCategory(cat.id)).toBe(false)

    history.historyUndo()
    expect(isCategory(cat.id)).toBe(true)
  })
})
