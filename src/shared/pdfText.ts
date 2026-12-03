/**
 * Texto canônico de um PDF: a mesma regra monta o texto na importação (main)
 * e no leitor (renderer). As citações guardam posições nesse texto, e o leitor
 * acha cada posição na página pelo item de texto que a contém. Se as duas
 * pontas montassem o texto de jeitos diferentes, toda citação apareceria
 * deslocada; por isso a regra existe uma vez só, aqui.
 *
 * A versão do pdfjs-dist fica fixa (sem ^) no package.json: atualizar pode
 * mudar a extração. Quando muda, o leitor percebe ao abrir o documento e
 * realinha o texto guardado, levando as citações junto.
 *
 * Cada item é um pedaço de texto que o pdf.js devolve em `getTextContent()`
 * (e que a camada de texto vira um `<span>`). `hasEOL` marca fim de linha.
 */
export interface PdfTextItem {
  str: string
  hasEOL: boolean
}

/** Separador entre páginas: uma linha em branco, como entre parágrafos. */
export const PDF_PAGE_SEPARATOR = '\n\n'

export interface PdfTextLayout {
  text: string
  /** Posição, no texto, do início de cada página. */
  pageStarts: number[]
  /** Posição, no texto, do início de cada item, página a página. */
  itemStarts: number[][]
}

/**
 * O pdf.js devolve, além dos itens de texto, marcadores de conteúdo sem `str`
 * quando pedido. Eles não viram texto nem `<span>`, então ficam de fora.
 */
export function onlyTextItems<T>(items: readonly T[]): Array<T & PdfTextItem> {
  return items.filter(
    (i): i is T & PdfTextItem => typeof (i as Partial<PdfTextItem>).str === 'string'
  )
}

export function layoutPdfText(pages: ReadonlyArray<ReadonlyArray<PdfTextItem>>): PdfTextLayout {
  let text = ''
  const pageStarts: number[] = []
  const itemStarts: number[][] = []
  pages.forEach((items, p) => {
    if (p > 0) text += PDF_PAGE_SEPARATOR
    pageStarts.push(text.length)
    const starts: number[] = []
    for (const item of items) {
      starts.push(text.length)
      text += item.str
      if (item.hasEOL) text += '\n'
    }
    itemStarts.push(starts)
  })
  return { text, pageStarts, itemStarts }
}

/** Página (base 0) que contém a posição; o separador conta como da anterior. */
export function pageOfPos(pageStarts: readonly number[], pos: number): number {
  let lo = 0
  let hi = pageStarts.length - 1
  if (hi < 0) return 0
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (pageStarts[mid] <= pos) lo = mid
    else hi = mid - 1
  }
  return lo
}

export interface ItemSlice {
  item: number
  /** Início e fim dentro do `str` do item. */
  from: number
  to: number
}

/**
 * Pedaços de cada item de uma página cobertos pelo intervalo [start, end).
 * É o que o leitor precisa para desenhar o destaque sobre a página: o
 * intervalo de uma citação vira um trecho de cada `<span>` que ele atravessa.
 */
export function sliceItems(
  items: ReadonlyArray<PdfTextItem>,
  starts: readonly number[],
  start: number,
  end: number
): ItemSlice[] {
  const out: ItemSlice[] = []
  for (let i = 0; i < items.length; i++) {
    const itemStart = starts[i]
    const len = items[i].str.length
    if (len === 0) continue
    const itemEnd = itemStart + len
    if (itemEnd <= start) continue
    if (itemStart >= end) break
    out.push({
      item: i,
      from: Math.max(0, start - itemStart),
      to: Math.min(len, end - itemStart)
    })
  }
  return out
}

/** Sem nenhum caractere visível: PDF escaneado, só imagem. */
export function pdfHasText(text: string): boolean {
  return text.trim().length > 0
}
