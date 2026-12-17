import { createRequire } from 'module'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
let nativeOk = true
try {
  // require sozinho não basta: o dlopen é lazy e só falha no new Database.
  const Database = require('better-sqlite3')
  new Database(':memory:').close()
} catch {
  nativeOk = false
}

describe.skipIf(!nativeOk)('características e pastas de documento', () => {
  let db: typeof import('../src/main/db')
  let repos: typeof import('../src/main/db/repositories')
  let cls: typeof import('../src/main/db/classification')
  let history: typeof import('../src/main/history/stack')

  beforeEach(async () => {
    db = await import('../src/main/db')
    repos = await import('../src/main/db/repositories')
    cls = await import('../src/main/db/classification')
    history = await import('../src/main/history/stack')
    history.clearAllHistory()
    db.openDatabase(':memory:')
  })

  afterEach(() => {
    db.closeDatabase()
  })

  const doc = (name: string): number =>
    repos.createDocument({ name, plainText: `texto de ${name}`, originalFormat: 'txt' }).id

  const valoresDe = (documentId: number): Record<string, string> => {
    const nomes = new Map(cls.listAttributes().map((a) => [a.id, a.name]))
    return Object.fromEntries(
      cls
        .listAttributeValues()
        .filter((v) => v.documentId === documentId)
        .map((v) => [nomes.get(v.attributeId), v.value])
    )
  }

  describe('características', () => {
    it('cria os quatro tipos e grava os valores normalizados', () => {
      const d = doc('Entrevista 1')
      const genero = cls.createAttribute({ name: 'Gênero', type: 'list', options: ['Feminino', ' Masculino ', 'feminino', ''] })
      const idade = cls.createAttribute({ name: 'Idade', type: 'number' })
      const data = cls.createAttribute({ name: 'Data da entrevista', type: 'date' })
      const cidade = cls.createAttribute({ name: 'Cidade', type: 'text', description: 'Onde mora' })

      expect(genero.options).toEqual(['Feminino', 'Masculino'])
      expect(cls.listAttributes().map((a) => [a.name, a.type])).toEqual([
        ['Gênero', 'list'],
        ['Idade', 'number'],
        ['Data da entrevista', 'date'],
        ['Cidade', 'text']
      ])

      cls.setDocumentAttributeValues(d, [
        { attributeId: genero.id, value: 'feminino' },
        { attributeId: idade.id, value: '34,5' },
        { attributeId: data.id, value: '03/02/2024' },
        { attributeId: cidade.id, value: '  Fortaleza ' }
      ])
      expect(valoresDe(d)).toEqual({
        Gênero: 'Feminino',
        Idade: '34.5',
        'Data da entrevista': '2024-02-03',
        Cidade: 'Fortaleza'
      })

      // vazio apaga só aquele valor
      cls.setDocumentAttributeValues(d, [{ attributeId: cidade.id, value: '' }])
      expect(valoresDe(d)).not.toHaveProperty('Cidade')
      expect(valoresDe(d)).toHaveProperty('Idade', '34.5')
    })

    it('recusa nome repetido, lista sem opção e valor fora do tipo', () => {
      const d = doc('D')
      cls.createAttribute({ name: 'Idade', type: 'number' })
      expect(() => cls.createAttribute({ name: ' idade ', type: 'text' })).toThrow(/Já existe/)
      expect(() => cls.createAttribute({ name: 'Gênero', type: 'list', options: [' '] })).toThrow(/opção/)
      const idade = cls.listAttributes()[0]
      expect(() => cls.setDocumentAttributeValues(d, [{ attributeId: idade.id, value: 'trinta' }])).toThrow(
        /não é um número/
      )
      const data = cls.createAttribute({ name: 'Data', type: 'date' })
      expect(() => cls.setDocumentAttributeValues(d, [{ attributeId: data.id, value: '31/02/2024' }])).toThrow(
        /não é uma data/
      )
      expect(cls.listAttributeValues()).toEqual([])
    })

    it('renomear opção leva os valores junto; remover opção tira o valor e avisa quantos', () => {
      const a = doc('A')
      const b = doc('B')
      const genero = cls.createAttribute({ name: 'Gênero', type: 'list', options: ['F', 'M'] })
      cls.setDocumentAttributeValues(a, [{ attributeId: genero.id, value: 'F' }])
      cls.setDocumentAttributeValues(b, [{ attributeId: genero.id, value: 'M' }])

      const r1 = cls.updateAttribute({
        id: genero.id,
        options: ['Feminino', 'M'],
        renamedOptions: [['F', 'Feminino']]
      })
      expect(r1.removedValues).toBe(0)
      expect(valoresDe(a)).toEqual({ Gênero: 'Feminino' })

      const r2 = cls.updateAttribute({ id: genero.id, options: ['Feminino'] })
      expect(r2.removedValues).toBe(1)
      expect(valoresDe(b)).toEqual({})

      // desfazer devolve as opções e o valor que saiu
      history.historyUndo()
      expect(cls.listAttributes()[0].options).toEqual(['Feminino', 'M'])
      expect(valoresDe(b)).toEqual({ Gênero: 'M' })
    })

    it('trocar o tipo converte o que dá', () => {
      const a = doc('A')
      const b = doc('B')
      const quando = cls.createAttribute({ name: 'Quando', type: 'text' })
      cls.setDocumentAttributeValues(a, [{ attributeId: quando.id, value: '12/03/2024' }])
      cls.setDocumentAttributeValues(b, [{ attributeId: quando.id, value: 'no verão' }])
      const r = cls.updateAttribute({ id: quando.id, type: 'date' })
      expect(r.removedValues).toBe(1)
      expect(valoresDe(a)).toEqual({ Quando: '2024-03-12' })
      // e voltar para texto mostra a data como a pessoa lê
      cls.updateAttribute({ id: quando.id, type: 'text' })
      expect(valoresDe(a)).toEqual({ Quando: '12/03/2024' })
    })

    it('excluir a característica apaga os valores, e desfazer traz tudo de volta', () => {
      const a = doc('A')
      const idade = cls.createAttribute({ name: 'Idade', type: 'number' })
      cls.setDocumentAttributeValues(a, [{ attributeId: idade.id, value: '40' }])
      cls.deleteAttribute(idade.id)
      expect(cls.listAttributes()).toEqual([])
      expect(cls.listAttributeValues()).toEqual([])

      expect(history.historyUndo()).toMatch(/excluir característica "Idade"/)
      expect(cls.listAttributes().map((x) => x.name)).toEqual(['Idade'])
      expect(valoresDe(a)).toEqual({ Idade: '40' })

      history.historyRedo()
      expect(cls.listAttributeValues()).toEqual([])
    })

    it('editar os valores de um documento é um passo só do desfazer', () => {
      const a = doc('A')
      const idade = cls.createAttribute({ name: 'Idade', type: 'number' })
      const cidade = cls.createAttribute({ name: 'Cidade', type: 'text' })
      cls.setDocumentAttributeValues(a, [
        { attributeId: idade.id, value: '40' },
        { attributeId: cidade.id, value: 'Recife' }
      ])
      expect(history.historyState().undoLabel).toBe('editar características de "A"')
      history.historyUndo()
      expect(valoresDe(a)).toEqual({})
      history.historyRedo()
      expect(valoresDe(a)).toEqual({ Idade: '40', Cidade: 'Recife' })
    })

    it('gravar o mesmo valor de novo não empilha desfazer', () => {
      const a = doc('A')
      const idade = cls.createAttribute({ name: 'Idade', type: 'number' })
      cls.setDocumentAttributeValues(a, [{ attributeId: idade.id, value: '40' }])
      history.clearAllHistory()
      cls.setDocumentAttributeValues(a, [{ attributeId: idade.id, value: '40,0' }])
      expect(history.historyState().canUndo).toBe(false)
    })

    it('excluir o documento leva os valores, e desfazer a exclusão os devolve', () => {
      const a = doc('A')
      const idade = cls.createAttribute({ name: 'Idade', type: 'number' })
      cls.setDocumentAttributeValues(a, [{ attributeId: idade.id, value: '40' }])
      repos.deleteDocument(a)
      expect(cls.listAttributeValues()).toEqual([])
      history.historyUndo()
      expect(valoresDe(a)).toEqual({ Idade: '40' })
    })

    it('acha os documentos com característica X = Y', () => {
      const a = doc('A')
      const b = doc('B')
      const c = doc('C')
      const genero = cls.createAttribute({ name: 'Gênero', type: 'list', options: ['Feminino', 'Masculino'] })
      const data = cls.createAttribute({ name: 'Data', type: 'date' })
      cls.setDocumentAttributeValues(a, [{ attributeId: genero.id, value: 'Feminino' }, { attributeId: data.id, value: '2024-03-01' }])
      cls.setDocumentAttributeValues(b, [{ attributeId: genero.id, value: 'Masculino' }])
      cls.setDocumentAttributeValues(c, [{ attributeId: genero.id, value: 'Feminino' }])

      expect(cls.findDocumentsByAttribute(genero.id, 'feminino')).toEqual([a, c])
      expect(cls.findDocumentsByAttribute(genero.id, 'Masculino')).toEqual([b])
      expect(cls.findDocumentsByAttribute(genero.id, 'Outro')).toEqual([])
      expect(cls.findDocumentsByAttribute(data.id, '1/3/2024')).toEqual([a])
      expect(cls.findDocumentsByAttribute(9999, 'x')).toEqual([])
    })
  })

  describe('pastas', () => {
    it('cria subpastas e move documentos', () => {
      const a = doc('A')
      const b = doc('B')
      const entrevistas = cls.createFolder({ name: 'Entrevistas' })
      const de2024 = cls.createFolder({ name: '2024', parentId: entrevistas.id })
      cls.moveDocumentsToFolder([a, b], de2024.id)
      expect(repos.listDocuments().map((d) => [d.name, d.folderId])).toEqual([
        ['A', de2024.id],
        ['B', de2024.id]
      ])
      cls.moveDocumentsToFolder([b], null)
      expect(repos.listDocuments().find((d) => d.id === b)?.folderId).toBeNull()
      expect(() => cls.createFolder({ name: 'entrevistas' })).toThrow(/Já existe/)
      // o mesmo nome em outro lugar pode
      expect(cls.createFolder({ name: 'Entrevistas', parentId: de2024.id }).parentId).toBe(de2024.id)
    })

    it('excluir a pasta não apaga documento: eles voltam para a raiz, com as subpastas', () => {
      const a = doc('A')
      const b = doc('B')
      const c = doc('C')
      const pai = cls.createFolder({ name: 'Pai' })
      const filha = cls.createFolder({ name: 'Filha', parentId: pai.id })
      const outra = cls.createFolder({ name: 'Outra' })
      cls.moveDocumentsToFolder([a], pai.id)
      cls.moveDocumentsToFolder([b], filha.id)
      cls.moveDocumentsToFolder([c], outra.id)

      expect(cls.deleteFolder(pai.id)).toBe(2)
      expect(cls.listFolders().map((f) => f.name)).toEqual(['Outra'])
      expect(repos.listDocuments().map((d) => [d.name, d.folderId])).toEqual([
        ['A', null],
        ['B', null],
        ['C', outra.id]
      ])

      history.historyUndo()
      expect(cls.listFolders().map((f) => [f.name, f.parentId])).toEqual([
        ['Pai', null],
        ['Filha', pai.id],
        ['Outra', null]
      ])
      expect(repos.listDocuments().map((d) => d.folderId)).toEqual([pai.id, filha.id, outra.id])
    })

    it('pasta não vai para dentro dela mesma nem de uma subpasta sua', () => {
      const pai = cls.createFolder({ name: 'Pai' })
      const filha = cls.createFolder({ name: 'Filha', parentId: pai.id })
      expect(() => cls.moveFolder(pai.id, filha.id)).toThrow(/dentro dela mesma/)
      expect(() => cls.moveFolder(pai.id, pai.id)).toThrow(/dentro dela mesma/)
      cls.moveFolder(filha.id, null)
      expect(cls.listFolders().find((f) => f.id === filha.id)?.parentId).toBeNull()
    })

    it('desfazer a exclusão do documento devolve ele para a pasta', () => {
      const a = doc('A')
      const pasta = cls.createFolder({ name: 'P' })
      cls.moveDocumentsToFolder([a], pasta.id)
      repos.deleteDocument(a)
      history.historyUndo()
      expect(repos.listDocuments()[0].folderId).toBe(pasta.id)
    })
  })
})
