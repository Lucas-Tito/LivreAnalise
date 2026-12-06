import { sliceItems, type PdfTextItem } from '@shared/pdfText'

/** Matriz afim do PDF: [a, b, c, d, e, f]. */
export type Matrix = readonly number[]

/** Composição de transformações, como o `Util.transform` do pdf.js. */
export function multiply(m1: Matrix, m2: Matrix): number[] {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5]
  ]
}

export interface GeometryItem extends PdfTextItem {
  transform: Matrix
}

/**
 * Topo de um item de texto na página, em pixels da escala 1: a linha de base
 * do texto menos a altura da fonte. Serve para alinhar a etiqueta da citação
 * e para rolar até ela sem precisar que a página já esteja desenhada.
 */
export function itemTop(viewportTransform: Matrix, item: GeometryItem): number {
  const tx = multiply(viewportTransform, item.transform)
  return tx[5] - Math.hypot(tx[2], tx[3])
}

export interface PageGeometry {
  items: ReadonlyArray<GeometryItem>
  itemStarts: readonly number[]
  viewportTransform: Matrix
}

/**
 * Onde começa o intervalo [start, end) no documento: a página e a altura, em
 * pixels da escala 1, do primeiro item de texto que ele cobre. Uma citação que
 * começa no separador entre páginas é medida pelo primeiro texto da seguinte.
 */
export function locateRange(
  pages: ReadonlyArray<PageGeometry>,
  pageStarts: readonly number[],
  start: number,
  end: number
): { page: number; top: number } | null {
  for (let p = 0; p < pages.length; p++) {
    const pageEnd = p + 1 < pageStarts.length ? pageStarts[p + 1] : Infinity
    if (pageEnd <= start) continue
    if (pageStarts[p] >= end) return null
    const { items, itemStarts, viewportTransform } = pages[p]
    const [first] = sliceItems(items, itemStarts, start, end)
    if (first) return { page: p, top: Math.max(0, itemTop(viewportTransform, items[first.item])) }
  }
  return null
}
