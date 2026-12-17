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

describe.skipIf(!nativeOk)('juntarTexto', () => {
  let db: typeof import('../src/main/db')
  let repos: typeof import('../src/main/db/repositories')
  let corpus: typeof import('../src/main/vocabulario/corpus')

  beforeEach(async () => {
    db = await import('../src/main/db')
    repos = await import('../src/main/db/repositories')
    corpus = await import('../src/main/vocabulario/corpus')
    db.openDatabase(':memory:')
  })

  it('documentos inteiros: o texto de cada documento', () => {
    repos.createDocument({ name: 'B', plainText: 'texto do B', originalFormat: 'txt' })
    repos.createDocument({ name: 'A', plainText: 'texto do A', originalFormat: 'txt' })
    expect(corpus.juntarTexto({ tipo: 'documentos' }).map((u) => [u.documentoNome, u.texto])).toEqual([
      ['A', 'texto do A'],
      ['B', 'texto do B']
    ])
  })

  it('trechos: só o texto marcado com os códigos escolhidos', () => {
    const x = repos.createCode({ name: 'X', color: '#f00' })
    const y = repos.createCode({ name: 'Y', color: '#0f0' })
    const doc = repos.createDocument({ name: 'Doc', plainText: 'escola pública e merenda', originalFormat: 'txt' })
    repos.createCoding({ documentId: doc.id, codeId: x.id, startPos: 0, endPos: 14 })
    repos.createCoding({ documentId: doc.id, codeId: y.id, startPos: 17, endPos: 24 })

    expect(corpus.juntarTexto({ tipo: 'trechos', codeIds: [x.id] }).map((u) => u.texto)).toEqual([
      'escola pública'
    ])
    expect(corpus.juntarTexto({ tipo: 'trechos', codeIds: [] })).toEqual([])
  })
})
