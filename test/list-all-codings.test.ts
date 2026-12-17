import { createRequire } from 'module'
import { beforeEach, describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
let nativeOk = true
try {
  const Database = require('better-sqlite3')
  new Database(':memory:').close()
} catch {
  nativeOk = false
}

// As tabelas de análise leem todas as citações do projeto de uma vez, com o
// texto do trecho para a lista que abre ao clicar numa célula.
describe.skipIf(!nativeOk)('listAllCodingsWithText', () => {
  let db: typeof import('../src/main/db')
  let repos: typeof import('../src/main/db/repositories')

  beforeEach(async () => {
    db = await import('../src/main/db')
    repos = await import('../src/main/db/repositories')
    db.openDatabase(':memory:')
  })

  it('devolve as citações de todos os códigos e documentos, com o texto', () => {
    const x = repos.createCode({ name: 'X', color: '#f00' })
    const y = repos.createCode({ name: 'Y', color: '#0f0' })
    const d1 = repos.createDocument({ name: 'D1', plainText: 'abc def', originalFormat: 'txt' })
    const d2 = repos.createDocument({ name: 'D2', plainText: 'ghi jkl', originalFormat: 'txt' })
    repos.createCoding({ documentId: d1.id, codeId: x.id, startPos: 4, endPos: 7 })
    repos.createCoding({ documentId: d2.id, codeId: y.id, startPos: 0, endPos: 3 })

    const all = repos.listAllCodingsWithText()

    expect(all.map((c) => [c.documentId, c.codeName, c.text])).toEqual([
      [d1.id, 'X', 'def'],
      [d2.id, 'Y', 'ghi']
    ])
    // a lista de um código continua filtrando
    expect(repos.listCodingsByCode(y.id).map((c) => c.text)).toEqual(['ghi'])
  })
})
