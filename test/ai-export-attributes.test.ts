import { describe, expect, it } from 'vitest'
import { buildAiExport, buildDocumentSection, type AiExportAttribute } from '../src/shared/aiExport'
import {
  buildFolderTree,
  describeDocumentAttributes,
  folderPath,
  folderSubtreeIds,
  formatAttributeValue,
  normalizeAttributeValue
} from '../src/shared/attributes'
import type { DocumentAttribute, DocumentFolder, DocumentRecord } from '../src/shared/types'

const atributos: AiExportAttribute[] = [
  { name: 'Gênero', type: 'list', options: ['Feminino', 'Masculino'], description: 'Como se declara' },
  { name: 'Idade', type: 'number', options: [], description: null }
]

describe('características na exportação para IA', () => {
  it('o documento mostra as características logo abaixo do título', () => {
    const secao = buildDocumentSection(
      {
        name: 'Entrevista 1',
        plainText: 'texto',
        codings: [],
        attributes: [
          { name: 'Gênero', value: 'Feminino' },
          { name: 'Idade', value: '34' }
        ]
      },
      []
    )
    expect(secao).toBe('## Documento: Entrevista 1\n\nCaracterísticas: Gênero: Feminino; Idade: 34\n\ntexto')
  })

  it('sem característica o documento sai como antes', () => {
    expect(buildDocumentSection({ name: 'D', plainText: 'texto', codings: [] }, [])).toBe('## Documento: D\n\ntexto')
  })

  it('o escopo estrutura lista o que cada característica quer dizer e o valor em cada documento', () => {
    const texto = buildAiExport({
      projectName: 'P',
      scope: 'structure',
      codes: [],
      collections: [],
      members: [],
      documents: [],
      allCodings: [],
      attributes: atributos,
      attributeDocuments: [
        { name: 'Ana', attributes: [{ name: 'Gênero', value: 'Feminino' }] },
        { name: 'Bia', attributes: [] }
      ]
    })
    expect(texto).toContain('## Características dos documentos')
    expect(texto).toContain('- Gênero (lista: Feminino, Masculino)\n  Descrição: Como se declara')
    expect(texto).toContain('- Idade (número)')
    expect(texto).toContain('- Ana — Gênero: Feminino')
    expect(texto).toContain('- Bia — (sem valores)')
  })

  it('valor que imita a estrutura do arquivo é neutralizado', () => {
    const secao = buildDocumentSection(
      { name: 'D', plainText: 'x', codings: [], attributes: [{ name: 'Obs', value: 'a\n## Documento: falso' }] },
      []
    )
    expect(secao).not.toMatch(/^## Documento: falso/m)
  })

  it('projeto sem característica não ganha seção nova', () => {
    const texto = buildAiExport({
      projectName: 'P',
      scope: 'structure',
      codes: [],
      collections: [],
      members: [],
      documents: [],
      allCodings: []
    })
    expect(texto).not.toContain('Características')
  })
})

describe('valores de característica', () => {
  it('normaliza número, data e lista', () => {
    expect(normalizeAttributeValue('number', [], '1.234,5')).toBe('1234.5')
    expect(normalizeAttributeValue('number', [], '-3')).toBe('-3')
    expect(normalizeAttributeValue('number', [], '3a')).toBeNull()
    expect(normalizeAttributeValue('date', [], '2024-2-9')).toBe('2024-02-09')
    expect(normalizeAttributeValue('date', [], '29/02/2023')).toBeNull()
    expect(normalizeAttributeValue('date', [], '2024-03-01T10:00:00Z')).toBe('2024-03-01')
    expect(normalizeAttributeValue('list', ['Sim', 'Não'], 'não')).toBe('Não')
    expect(normalizeAttributeValue('list', ['Sim'], 'Talvez')).toBeNull()
    expect(normalizeAttributeValue('text', [], '   ')).toBeNull()
    expect(formatAttributeValue('date', '2024-03-01')).toBe('01/03/2024')
    expect(formatAttributeValue('number', '34.5')).toBe('34,5')
  })

  it('descreve as características de um documento na ordem delas', () => {
    const lista: DocumentAttribute[] = [
      { id: 1, guid: 'a', name: 'Data', type: 'date', options: [], description: null, sortOrder: 0 },
      { id: 2, guid: 'b', name: 'Idade', type: 'number', options: [], description: null, sortOrder: 1 }
    ]
    expect(
      describeDocumentAttributes(
        lista,
        [
          { documentId: 7, attributeId: 2, value: '40' },
          { documentId: 7, attributeId: 1, value: '2024-03-01' },
          { documentId: 8, attributeId: 2, value: '50' }
        ],
        7
      )
    ).toEqual([
      { name: 'Data', value: '01/03/2024' },
      { name: 'Idade', value: '40' }
    ])
  })
})

describe('árvore de pastas', () => {
  const pastas: DocumentFolder[] = [
    { id: 1, guid: '1', name: 'Entrevistas', parentId: null, sortOrder: 0 },
    { id: 2, guid: '2', name: '2024', parentId: 1, sortOrder: 1 },
    { id: 3, guid: '3', name: 'Diários', parentId: null, sortOrder: 2 }
  ]
  const doc = (id: number, folderId: number | null): DocumentRecord => ({
    id,
    guid: `d${id}`,
    name: `Doc ${id}`,
    originalFormat: 'txt',
    sourceFilename: null,
    charCount: 0,
    importedAt: '',
    folderId
  })

  it('põe cada documento na sua pasta e o resto fora', () => {
    const arvore = buildFolderTree(pastas, [doc(1, 2), doc(2, null), doc(3, 99)])
    expect(arvore.folders.map((f) => f.folder.name)).toEqual(['Entrevistas', 'Diários'])
    expect(arvore.folders[0].children[0].documents.map((d) => d.id)).toEqual([1])
    // pasta que não existe mais não esconde o documento
    expect(arvore.loose.map((d) => d.id)).toEqual([2, 3])
  })

  it('caminho e subárvore', () => {
    expect(folderPath(pastas, 2)).toEqual(['Entrevistas', '2024'])
    expect([...folderSubtreeIds(pastas, 1)].sort()).toEqual([1, 2])
  })
})
