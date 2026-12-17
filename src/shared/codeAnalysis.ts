import type { Code, Collection, CollectionMember, PageArea } from './types'
import { buildLibraryTree, groupIds, type CodeNode } from './codeTree'

/**
 * Tabelas de análise dos códigos: contagens prontas sobre a codificação.
 *
 * Tudo aqui é função pura. Quem chama decide QUAIS documentos entram (a lista
 * `documents`): hoje é "todos" ou "alguns"; o filtro por atributo de documento
 * entra depois sem mudar estas contas.
 *
 * Cada linha das tabelas é um `CodeSet`: um código sozinho, uma categoria
 * (soma os códigos dela) ou um grupo (soma os membros e os filhos deles).
 */

export interface AnalysisCoding {
  id: number
  documentId: number
  codeId: number
  startPos: number
  endPos: number
  area: PageArea | null
}

export interface AnalysisDocument {
  id: number
  name: string
  charCount: number
}

export type CodeSetKind = 'code' | 'category' | 'group'

export interface CodeSet {
  /** `c-<id>` para código e categoria, `g-<id>` para grupo. */
  key: string
  kind: CodeSetKind
  label: string
  color: string
  codeIds: number[]
  /** Recuo na lista de escolha: 0 no topo, 1 dentro de grupo ou categoria... */
  depth: number
}

// ---------- Linhas possíveis ----------

/**
 * Todas as linhas que a pessoa pode escolher, na ordem da aba de códigos:
 * cada grupo seguido do que está nele, depois o que está solto. Um código que
 * aparece em mais de um grupo entra uma vez só, na primeira posição.
 */
export function buildCodeSets(
  codes: Code[],
  collections: Collection[],
  members: CollectionMember[]
): CodeSet[] {
  const categories = groupIds(codes)
  const childrenOf = new Map<number, number[]>()
  for (const c of codes) {
    if (c.parentId == null) continue
    const list = childrenOf.get(c.parentId) ?? []
    list.push(c.id)
    childrenOf.set(c.parentId, list)
  }
  const tree = buildLibraryTree(codes, collections, members)
  const out: CodeSet[] = []
  const seen = new Set<string>()

  const idsOf = (node: CodeNode): number[] => [node.code.id, ...(childrenOf.get(node.code.id) ?? [])]

  const walk = (node: CodeNode, depth: number): void => {
    const key = `c-${node.code.id}`
    if (!seen.has(key)) {
      seen.add(key)
      const isCategory = categories.has(node.code.id)
      out.push({
        key,
        kind: isCategory ? 'category' : 'code',
        label: node.code.name,
        color: node.code.color,
        codeIds: isCategory ? idsOf(node) : [node.code.id],
        depth
      })
    }
    for (const child of node.children) walk(child, depth + 1)
  }

  for (const col of tree.collections) {
    const ids = new Set<number>()
    for (const child of col.children) for (const id of idsOf(child)) ids.add(id)
    out.push({
      key: `g-${col.collection.id}`,
      kind: 'group',
      label: col.collection.name,
      // grupo não tem cor própria; a linha usa a cor neutra da interface
      color: '',
      codeIds: [...ids],
      depth: 0
    })
    for (const child of col.children) walk(child, 1)
  }
  for (const node of tree.loose) walk(node, 0)
  return out
}

// ---------- Auxiliares ----------

function codingsBySet(set: CodeSet, codings: AnalysisCoding[]): AnalysisCoding[] {
  const ids = new Set(set.codeIds)
  return codings.filter((c) => ids.has(c.codeId))
}

function documentIdSet(documents: AnalysisDocument[]): Set<number> {
  return new Set(documents.map((d) => d.id))
}

/** Duas citações do mesmo documento se cruzam? Texto com texto, área com área. */
export function codingsOverlap(a: AnalysisCoding, b: AnalysisCoding): boolean {
  if (a.documentId !== b.documentId) return false
  if (a.area && b.area) {
    return (
      a.area.page === b.area.page &&
      a.area.x1 < b.area.x2 &&
      b.area.x1 < a.area.x2 &&
      a.area.y1 < b.area.y2 &&
      b.area.y1 < a.area.y2
    )
  }
  // A área não tem caracteres: não dá para dizer que ela cruza um trecho.
  if (a.area || b.area) return false
  return a.startPos < b.endPos && b.startPos < a.endPos
}

export interface Cell {
  count: number
  /** As citações que formam o número, para a lista ao clicar na célula. */
  codingIds: number[]
}

// ---------- 1. Códigos nos documentos ----------

export interface CodeDocumentTable {
  /** `cells[linha][documento]` */
  cells: Cell[][]
  /** Citações de cada linha somando os documentos escolhidos. */
  rowTotals: Cell[]
  /** Citações distintas de cada documento somando as linhas escolhidas. */
  columnTotals: Cell[]
  total: Cell
  /** Em quantos documentos a linha aparece (modo presença). */
  rowPresence: number[]
  /** Quantas linhas aparecem no documento (modo presença). */
  columnPresence: number[]
}

/**
 * Número de citações de cada linha em cada documento. Uma categoria e um
 * código dela podem estar na tabela ao mesmo tempo, então os totais das
 * colunas contam citações distintas, para a mesma citação não valer duas.
 */
export function codeDocumentTable(
  sets: CodeSet[],
  documents: AnalysisDocument[],
  codings: AnalysisCoding[]
): CodeDocumentTable {
  const docIndex = new Map(documents.map((d, i) => [d.id, i]))
  const cells = sets.map(() => documents.map((): Cell => ({ count: 0, codingIds: [] })))
  for (const [r, set] of sets.entries()) {
    for (const c of codingsBySet(set, codings)) {
      const col = docIndex.get(c.documentId)
      if (col == null) continue
      cells[r][col].count++
      cells[r][col].codingIds.push(c.id)
    }
  }
  const distinct = (lists: number[][]): Cell => {
    const ids = [...new Set(lists.flat())]
    return { count: ids.length, codingIds: ids }
  }
  const rowTotals = cells.map((row) => distinct(row.map((c) => c.codingIds)))
  const columnTotals = documents.map((_, col) => distinct(cells.map((row) => row[col].codingIds)))
  return {
    cells,
    rowTotals,
    columnTotals,
    total: distinct(columnTotals.map((c) => c.codingIds)),
    rowPresence: cells.map((row) => row.filter((c) => c.count > 0).length),
    columnPresence: documents.map((_, col) => cells.filter((row) => row[col].count > 0).length)
  }
}

// ---------- 2. Coocorrência ----------

/**
 * Linha contra linha: quantos pares de citações (uma de cada linha) estão no
 * mesmo trecho ou em trechos que se sobrepõem, no mesmo documento. A mesma
 * citação não faz par com ela mesma. A tabela é simétrica; a diagonal fica
 * `null`, porque um código "com ele mesmo" não diz nada.
 */
export function cooccurrenceTable(
  sets: CodeSet[],
  documents: AnalysisDocument[],
  codings: AnalysisCoding[]
): (Cell | null)[][] {
  const docs = documentIdSet(documents)
  const inDocs = codings.filter((c) => docs.has(c.documentId))
  const bySet = sets.map((s) => codingsBySet(s, inDocs))
  const table: (Cell | null)[][] = sets.map(() => sets.map(() => null))
  for (let i = 0; i < sets.length; i++) {
    for (let j = i + 1; j < sets.length; j++) {
      const cell = cooccurrenceCell(bySet[i], bySet[j])
      table[i][j] = cell
      table[j][i] = cell
    }
  }
  return table
}

function cooccurrenceCell(left: AnalysisCoding[], right: AnalysisCoding[]): Cell {
  let count = 0
  const involved = new Set<number>()
  const rightByDoc = new Map<number, AnalysisCoding[]>()
  for (const c of right) {
    const list = rightByDoc.get(c.documentId) ?? []
    list.push(c)
    rightByDoc.set(c.documentId, list)
  }
  for (const a of left) {
    for (const b of rightByDoc.get(a.documentId) ?? []) {
      if (a.id === b.id || !codingsOverlap(a, b)) continue
      count++
      involved.add(a.id)
      involved.add(b.id)
    }
  }
  return { count, codingIds: [...involved] }
}

// ---------- 3. Cobertura ----------

export interface CoverageCell {
  /** Caracteres cobertos, juntando as citações que se sobrepõem. */
  chars: number
  /** Parte do texto coberta, de 0 a 1; null num documento sem texto. */
  ratio: number | null
  /** Citações por área: não têm caractere, então ficam fora da porcentagem. */
  areas: number
  codingIds: number[]
}

export interface CoverageTable {
  /** `cells[linha][documento]` */
  cells: CoverageCell[][]
  /** Cada linha somando os documentos escolhidos. */
  rowTotals: CoverageCell[]
  /** Cada documento coberto por qualquer uma das linhas escolhidas. */
  columnTotals: CoverageCell[]
}

/** Tamanho da união dos intervalos [start, end), limitados ao texto. */
export function unionLength(ranges: Array<[number, number]>, textLength: number): number {
  const clipped = ranges
    .map(([s, e]): [number, number] => [Math.max(0, s), Math.min(textLength, e)])
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0])
  let total = 0
  let curStart = -1
  let curEnd = -1
  for (const [s, e] of clipped) {
    if (s > curEnd) {
      if (curEnd > curStart) total += curEnd - curStart
      curStart = s
      curEnd = e
    } else if (e > curEnd) {
      curEnd = e
    }
  }
  if (curEnd > curStart) total += curEnd - curStart
  return total
}

function coverageOf(list: AnalysisCoding[], charCount: number): CoverageCell {
  const text = list.filter((c) => !c.area)
  const chars = unionLength(
    text.map((c) => [c.startPos, c.endPos]),
    charCount
  )
  return {
    chars,
    ratio: charCount > 0 ? chars / charCount : null,
    areas: list.length - text.length,
    codingIds: list.map((c) => c.id)
  }
}

/**
 * Parte do texto de cada documento coberta por cada linha, por caractere.
 * Citações da mesma linha que se sobrepõem contam o caractere uma vez.
 */
export function coverageTable(
  sets: CodeSet[],
  documents: AnalysisDocument[],
  codings: AnalysisCoding[]
): CoverageTable {
  const byDoc = new Map<number, AnalysisCoding[]>()
  for (const c of codings) {
    const list = byDoc.get(c.documentId) ?? []
    list.push(c)
    byDoc.set(c.documentId, list)
  }
  const setIds = sets.map((s) => new Set(s.codeIds))
  const cells = sets.map((_, r) =>
    documents.map((d) =>
      coverageOf((byDoc.get(d.id) ?? []).filter((c) => setIds[r].has(c.codeId)), d.charCount)
    )
  )
  const totalChars = documents.reduce((sum, d) => sum + d.charCount, 0)
  const rowTotals = cells.map((row): CoverageCell => {
    const chars = row.reduce((sum, c) => sum + c.chars, 0)
    return {
      chars,
      ratio: totalChars > 0 ? chars / totalChars : null,
      areas: row.reduce((sum, c) => sum + c.areas, 0),
      codingIds: row.flatMap((c) => c.codingIds)
    }
  })
  const anySet = new Set(sets.flatMap((s) => s.codeIds))
  const columnTotals = documents.map((d) =>
    coverageOf((byDoc.get(d.id) ?? []).filter((c) => anySet.has(c.codeId)), d.charCount)
  )
  return { cells, rowTotals, columnTotals }
}

// ---------- 4. Ordem dos códigos ----------

export interface SequenceMark {
  codingId: number
  /** Começo e fim da citação, de 0 (início do texto) a 1 (fim). */
  start: number
  end: number
  /** Citação por área: a posição é a da âncora dela no texto. */
  isArea: boolean
}

export interface SequenceRow {
  documentId: number
  marks: SequenceMark[]
}

/**
 * Onde, do início ao fim de cada documento, aparecem as citações da linha
 * escolhida. A citação por área entra pela âncora (o primeiro caractere que
 * ela cobre, ou o começo da página), que é a posição dela no texto.
 */
export function codeSequence(
  set: CodeSet,
  documents: AnalysisDocument[],
  codings: AnalysisCoding[]
): SequenceRow[] {
  const mine = codingsBySet(set, codings)
  return documents.map((d) => {
    const len = d.charCount
    const pos = (n: number): number => (len > 0 ? Math.min(1, Math.max(0, n / len)) : 0)
    const marks = mine
      .filter((c) => c.documentId === d.id)
      .map((c) => ({
        codingId: c.id,
        start: pos(c.startPos),
        end: pos(c.area ? c.startPos : c.endPos),
        isArea: c.area != null
      }))
      .sort((a, b) => a.start - b.start || a.end - b.end)
    return { documentId: d.id, marks }
  })
}

// ---------- CSV ----------

/**
 * CSV para abrir no Excel e no LibreOffice em português: separador `;`
 * (a vírgula é a casa decimal aqui), aspas quando preciso e BOM para o Excel
 * reconhecer o UTF-8 dos acentos.
 */
export function toCsv(rows: Array<Array<string | number>>): string {
  const field = (v: string | number): string => {
    const s = String(v)
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '\uFEFF' + rows.map((row) => row.map(field).join(';')).join('\r\n') + '\r\n'
}

/** Porcentagem com uma casa e vírgula decimal: 0.1234 -> "12,3%". */
export function formatPercent(ratio: number | null): string {
  if (ratio == null) return '—'
  return `${(ratio * 100).toFixed(1).replace('.', ',')}%`
}

export function codeDocumentCsv(
  sets: CodeSet[],
  documents: AnalysisDocument[],
  table: CodeDocumentTable,
  presence: boolean
): string {
  const rows: Array<Array<string | number>> = [['Código', ...documents.map((d) => d.name), 'Total']]
  for (const [r, set] of sets.entries()) {
    rows.push([
      setLabel(set),
      ...table.cells[r].map((c) => (presence ? (c.count > 0 ? 1 : 0) : c.count)),
      presence ? table.rowPresence[r] : table.rowTotals[r].count
    ])
  }
  rows.push([
    'Total',
    ...documents.map((_, i) => (presence ? table.columnPresence[i] : table.columnTotals[i].count)),
    presence ? '' : table.total.count
  ])
  return toCsv(rows)
}

export function cooccurrenceCsv(sets: CodeSet[], table: (Cell | null)[][]): string {
  const rows: Array<Array<string | number>> = [['', ...sets.map(setLabel)]]
  for (const [r, set] of sets.entries()) {
    rows.push([setLabel(set), ...table[r].map((c) => (c ? c.count : ''))])
  }
  return toCsv(rows)
}

export function coverageCsv(
  sets: CodeSet[],
  documents: AnalysisDocument[],
  table: CoverageTable
): string {
  const rows: Array<Array<string | number>> = [['Código', ...documents.map((d) => d.name), 'Total']]
  for (const [r, set] of sets.entries()) {
    rows.push([setLabel(set), ...table.cells[r].map((c) => formatPercent(c.ratio)), formatPercent(table.rowTotals[r].ratio)])
  }
  rows.push(['Qualquer código escolhido', ...table.columnTotals.map((c) => formatPercent(c.ratio)), ''])
  const areas = table.rowTotals.some((c) => c.areas > 0)
  if (areas) {
    rows.push([])
    rows.push(['Citações por área (fora da porcentagem)', ...documents.map((d) => d.name), 'Total'])
    for (const [r, set] of sets.entries()) {
      rows.push([setLabel(set), ...table.cells[r].map((c) => c.areas), table.rowTotals[r].areas])
    }
  }
  return toCsv(rows)
}

export function sequenceCsv(
  set: CodeSet,
  documents: AnalysisDocument[],
  sequence: SequenceRow[]
): string {
  const rows: Array<Array<string | number>> = [['Documento', 'Código', 'Início', 'Fim', 'Tipo']]
  const names = new Map(documents.map((d) => [d.id, d.name]))
  for (const row of sequence) {
    for (const m of row.marks) {
      rows.push([
        names.get(row.documentId) ?? '',
        set.label,
        formatPercent(m.start),
        formatPercent(m.end),
        m.isArea ? 'Área' : 'Texto'
      ])
    }
  }
  return toCsv(rows)
}

/** Nome da linha como aparece na tabela e no CSV. */
export function setLabel(set: CodeSet): string {
  if (set.kind === 'category') return `${set.label} (categoria)`
  if (set.kind === 'group') return `${set.label} (grupo)`
  return set.label
}
