import { describe, expect, it } from 'vitest'
import {
  buildCodeSets,
  codeDocumentCsv,
  codeDocumentTable,
  codeSequence,
  codingsOverlap,
  cooccurrenceTable,
  coverageCsv,
  coverageTable,
  formatPercent,
  toCsv,
  unionLength,
  type AnalysisCoding,
  type AnalysisDocument,
  type CodeSet
} from '../src/shared/codeAnalysis'
import type { Code, PageArea } from '../src/shared/types'

let nextId = 1
function cod(
  documentId: number,
  codeId: number,
  startPos: number,
  endPos: number,
  area: PageArea | null = null
): AnalysisCoding {
  return { id: nextId++, documentId, codeId, startPos, endPos, area }
}

function code(id: number, name: string, parentId: number | null = null, isCategory = false): Code {
  return {
    id,
    guid: `g${id}`,
    name,
    color: '#000',
    description: null,
    parentId,
    isCategory,
    sortOrder: 0,
    createdAt: ''
  }
}

const set = (key: string, codeIds: number[], kind: CodeSet['kind'] = 'code'): CodeSet => ({
  key,
  kind,
  label: key,
  color: '#000',
  codeIds,
  depth: 0
})

const docs: AnalysisDocument[] = [
  { id: 1, name: 'Entrevista A', charCount: 100 },
  { id: 2, name: 'Entrevista B', charCount: 200 },
  { id: 3, name: 'Sem citação', charCount: 50 }
]

const area = (page: number, x1: number, y1: number, x2: number, y2: number): PageArea => ({
  page,
  x1,
  y1,
  x2,
  y2
})

describe('buildCodeSets', () => {
  it('lista grupo, categoria somando os filhos e código solto, na ordem da aba', () => {
    const codes = [code(1, 'Família', null, true), code(2, 'Mãe', 1), code(3, 'Pai', 1), code(4, 'Trabalho')]
    const sets = buildCodeSets(
      codes,
      [{ id: 10, guid: 'c', name: 'Vida', description: null, sortOrder: 0 }],
      [{ collectionId: 10, codeId: 1 }]
    )
    expect(sets.map((s) => [s.key, s.kind, s.depth])).toEqual([
      ['g-10', 'group', 0],
      ['c-1', 'category', 1],
      ['c-2', 'code', 2],
      ['c-3', 'code', 2],
      ['c-4', 'code', 0]
    ])
    expect(sets[0].codeIds.sort()).toEqual([1, 2, 3])
    expect(sets[1].codeIds.sort()).toEqual([1, 2, 3])
    expect(sets[4].codeIds).toEqual([4])
  })

  it('código em dois grupos entra uma vez só como linha de código', () => {
    const codes = [code(1, 'A')]
    const sets = buildCodeSets(
      codes,
      [
        { id: 10, guid: 'x', name: 'G1', description: null, sortOrder: 0 },
        { id: 11, guid: 'y', name: 'G2', description: null, sortOrder: 1 }
      ],
      [
        { collectionId: 10, codeId: 1 },
        { collectionId: 11, codeId: 1 }
      ]
    )
    expect(sets.filter((s) => s.key === 'c-1')).toHaveLength(1)
    expect(sets.filter((s) => s.kind === 'group')).toHaveLength(2)
  })
})

describe('codingsOverlap', () => {
  it('trechos que se tocam na borda não se sobrepõem', () => {
    expect(codingsOverlap(cod(1, 1, 0, 10), cod(1, 2, 10, 20))).toBe(false)
    expect(codingsOverlap(cod(1, 1, 0, 11), cod(1, 2, 10, 20))).toBe(true)
  })

  it('documentos diferentes nunca se cruzam', () => {
    expect(codingsOverlap(cod(1, 1, 0, 10), cod(2, 2, 0, 10))).toBe(false)
  })

  it('área cruza área na mesma página e não cruza trecho de texto', () => {
    const a = cod(1, 1, 5, 5, area(0, 0, 0, 10, 10))
    const b = cod(1, 2, 5, 5, area(0, 5, 5, 20, 20))
    const outraPagina = cod(1, 2, 5, 5, area(1, 5, 5, 20, 20))
    const texto = cod(1, 3, 0, 50)
    expect(codingsOverlap(a, b)).toBe(true)
    expect(codingsOverlap(a, outraPagina)).toBe(false)
    expect(codingsOverlap(a, texto)).toBe(false)
  })
})

describe('codeDocumentTable', () => {
  it('conta citações por linha e documento, com totais e presença', () => {
    const codings = [cod(1, 1, 0, 10), cod(1, 1, 20, 30), cod(2, 1, 0, 5), cod(2, 2, 0, 5)]
    const sets = [set('a', [1]), set('b', [2])]
    const t = codeDocumentTable(sets, docs, codings)
    expect(t.cells.map((r) => r.map((c) => c.count))).toEqual([
      [2, 1, 0],
      [0, 1, 0]
    ])
    expect(t.rowTotals.map((c) => c.count)).toEqual([3, 1])
    expect(t.columnTotals.map((c) => c.count)).toEqual([2, 2, 0])
    expect(t.total.count).toBe(4)
    expect(t.rowPresence).toEqual([2, 1])
    expect(t.columnPresence).toEqual([1, 2, 0])
    expect(t.cells[0][0].codingIds).toEqual([codings[0].id, codings[1].id])
  })

  it('categoria soma os filhos e o total da coluna não conta a mesma citação duas vezes', () => {
    const codings = [cod(1, 2, 0, 10), cod(1, 3, 20, 30)]
    const sets = [set('cat', [1, 2, 3], 'category'), set('filho', [2])]
    const t = codeDocumentTable(sets, docs, codings)
    expect(t.cells[0][0].count).toBe(2)
    expect(t.cells[1][0].count).toBe(1)
    expect(t.columnTotals[0].count).toBe(2)
    expect(t.total.count).toBe(2)
  })

  it('ignora citações de documentos fora da escolha', () => {
    const codings = [cod(1, 1, 0, 10), cod(2, 1, 0, 10)]
    const t = codeDocumentTable([set('a', [1])], [docs[0]], codings)
    expect(t.rowTotals[0].count).toBe(1)
  })

  it('conta a citação por área como citação', () => {
    const codings = [cod(1, 1, 3, 3, area(0, 0, 0, 5, 5))]
    const t = codeDocumentTable([set('a', [1])], docs, codings)
    expect(t.cells[0][0].count).toBe(1)
  })

  it('sem linhas ou sem documentos devolve tabela vazia', () => {
    const t = codeDocumentTable([], [], [])
    expect(t.cells).toEqual([])
    expect(t.total.count).toBe(0)
  })
})

describe('cooccurrenceTable', () => {
  it('conta pares de citações sobrepostas ou no mesmo trecho, de forma simétrica', () => {
    const codings = [
      cod(1, 1, 0, 10), // A
      cod(1, 2, 5, 15), // B, sobrepõe A
      cod(1, 2, 0, 10), // B, mesmo trecho de A
      cod(1, 3, 50, 60), // C, sozinho
      cod(2, 1, 0, 10), // A em outro documento
      cod(2, 3, 9, 12) // C, sobrepõe A no doc 2
    ]
    const sets = [set('A', [1]), set('B', [2]), set('C', [3])]
    const t = cooccurrenceTable(sets, docs, codings)
    expect(t[0][0]).toBeNull()
    expect(t[0][1]?.count).toBe(2)
    expect(t[1][0]?.count).toBe(2)
    expect(t[0][2]?.count).toBe(1)
    expect(t[1][2]?.count).toBe(0)
    expect(new Set(t[0][1]?.codingIds)).toEqual(new Set([codings[0].id, codings[1].id, codings[2].id]))
  })

  it('não junta citações de documentos diferentes nem de documentos fora da escolha', () => {
    const codings = [cod(1, 1, 0, 10), cod(2, 2, 0, 10), cod(2, 1, 0, 10)]
    const sets = [set('A', [1]), set('B', [2])]
    expect(cooccurrenceTable(sets, docs, codings)[0][1]?.count).toBe(1)
    expect(cooccurrenceTable(sets, [docs[0]], codings)[0][1]?.count).toBe(0)
  })

  it('a mesma citação não faz par com ela mesma quando as linhas se cruzam', () => {
    const codings = [cod(1, 2, 0, 10)]
    const sets = [set('cat', [1, 2], 'category'), set('filho', [2])]
    expect(cooccurrenceTable(sets, docs, codings)[0][1]?.count).toBe(0)
  })

  it('áreas sobrepostas na mesma página coocorrem; área e texto não', () => {
    const codings = [
      cod(1, 1, 0, 0, area(0, 0, 0, 10, 10)),
      cod(1, 2, 0, 0, area(0, 5, 5, 15, 15)),
      cod(1, 3, 0, 50)
    ]
    const sets = [set('A', [1]), set('B', [2]), set('C', [3])]
    const t = cooccurrenceTable(sets, docs, codings)
    expect(t[0][1]?.count).toBe(1)
    expect(t[0][2]?.count).toBe(0)
  })
})

describe('unionLength', () => {
  it('junta sobreposições e corta no tamanho do texto', () => {
    expect(unionLength([], 10)).toBe(0)
    expect(unionLength([[0, 10], [5, 15], [20, 25]], 100)).toBe(20)
    expect(unionLength([[0, 10], [10, 20]], 100)).toBe(20)
    expect(unionLength([[90, 120]], 100)).toBe(10)
    expect(unionLength([[5, 5]], 100)).toBe(0)
  })
})

describe('coverageTable', () => {
  it('cobertura por caractere juntando a sobreposição do mesmo código', () => {
    const codings = [cod(1, 1, 0, 20), cod(1, 1, 10, 30), cod(2, 1, 0, 50)]
    const t = coverageTable([set('A', [1])], docs, codings)
    expect(t.cells[0][0].chars).toBe(30)
    expect(t.cells[0][0].ratio).toBeCloseTo(0.3)
    expect(t.cells[0][1].ratio).toBeCloseTo(0.25)
    expect(t.cells[0][2]).toEqual({ chars: 0, ratio: 0, areas: 0, codingIds: [] })
    // 80 de 350 caracteres
    expect(t.rowTotals[0].ratio).toBeCloseTo(80 / 350)
  })

  it('a citação por área fica fora da porcentagem e é contada à parte', () => {
    const codings = [cod(1, 1, 0, 10), cod(1, 1, 40, 40, area(0, 0, 0, 5, 5))]
    const t = coverageTable([set('A', [1])], docs, codings)
    expect(t.cells[0][0].chars).toBe(10)
    expect(t.cells[0][0].areas).toBe(1)
    expect(t.cells[0][0].codingIds).toHaveLength(2)
    expect(t.rowTotals[0].areas).toBe(1)
  })

  it('o total do documento junta códigos diferentes sem contar o caractere duas vezes', () => {
    const codings = [cod(1, 1, 0, 20), cod(1, 2, 10, 40)]
    const t = coverageTable([set('A', [1]), set('B', [2])], docs, codings)
    expect(t.columnTotals[0].chars).toBe(40)
    expect(t.columnTotals[0].ratio).toBeCloseTo(0.4)
  })

  it('documento sem texto não tem porcentagem', () => {
    const vazio: AnalysisDocument = { id: 9, name: 'vazio', charCount: 0 }
    const t = coverageTable([set('A', [1])], [vazio], [cod(9, 1, 0, 0, area(0, 0, 0, 1, 1))])
    expect(t.cells[0][0].ratio).toBeNull()
    expect(t.cells[0][0].areas).toBe(1)
    expect(t.rowTotals[0].ratio).toBeNull()
  })
})

describe('codeSequence', () => {
  it('posição relativa de cada citação, em ordem, com documento sem citação vazio', () => {
    const codings = [cod(1, 1, 50, 60), cod(1, 1, 0, 10), cod(2, 1, 150, 200), cod(1, 2, 0, 5)]
    const rows = codeSequence(set('A', [1]), docs, codings)
    expect(rows.map((r) => r.documentId)).toEqual([1, 2, 3])
    expect(rows[0].marks.map((m) => [m.start, m.end])).toEqual([
      [0, 0.1],
      [0.5, 0.6]
    ])
    expect(rows[1].marks[0]).toMatchObject({ start: 0.75, end: 1, isArea: false })
    expect(rows[2].marks).toEqual([])
  })

  it('a citação por área entra pela âncora, como um ponto', () => {
    const rows = codeSequence(set('A', [1]), [docs[0]], [cod(1, 1, 30, 30, area(2, 0, 0, 5, 5))])
    expect(rows[0].marks[0]).toMatchObject({ start: 0.3, end: 0.3, isArea: true })
  })

  it('documento sem texto põe a marca no começo', () => {
    const vazio: AnalysisDocument = { id: 9, name: 'vazio', charCount: 0 }
    const rows = codeSequence(set('A', [1]), [vazio], [cod(9, 1, 0, 0, area(0, 0, 0, 1, 1))])
    expect(rows[0].marks[0].start).toBe(0)
  })
})

describe('CSV', () => {
  it('usa ponto e vírgula, BOM e aspas quando preciso', () => {
    expect(toCsv([['a', 'b;c'], ['d "e"', 1]])).toBe('\uFEFFa;"b;c"\r\n"d ""e""";1\r\n')
  })

  it('porcentagem com vírgula decimal', () => {
    expect(formatPercent(0.1234)).toBe('12,3%')
    expect(formatPercent(null)).toBe('—')
  })

  it('tabela de códigos nos documentos em contagem e em presença', () => {
    const codings = [cod(1, 1, 0, 10), cod(1, 1, 20, 30)]
    const sets = [set('A', [1])]
    const t = codeDocumentTable(sets, docs.slice(0, 2), codings)
    expect(codeDocumentCsv(sets, docs.slice(0, 2), t, false)).toBe(
      '\uFEFFCódigo;Entrevista A;Entrevista B;Total\r\nA;2;0;2\r\nTotal;2;0;2\r\n'
    )
    expect(codeDocumentCsv(sets, docs.slice(0, 2), t, true)).toBe(
      '\uFEFFCódigo;Entrevista A;Entrevista B;Total\r\nA;1;0;1\r\nTotal;1;0;\r\n'
    )
  })

  it('cobertura acrescenta as áreas num bloco à parte só quando há área', () => {
    const sets = [set('A', [1])]
    const semArea = coverageCsv(sets, [docs[0]], coverageTable(sets, [docs[0]], [cod(1, 1, 0, 10)]))
    expect(semArea).not.toContain('área')
    const comArea = coverageCsv(
      sets,
      [docs[0]],
      coverageTable(sets, [docs[0]], [cod(1, 1, 0, 0, area(0, 0, 0, 1, 1))])
    )
    expect(comArea).toContain('Citações por área')
  })
})
