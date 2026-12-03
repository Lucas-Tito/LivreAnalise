import { describe, expect, it } from 'vitest'
import { itemTop, locateRange, multiply } from '../src/renderer/src/lib/pdfGeometry'
import { layoutPdfText } from '../src/shared/pdfText'

// viewport do pdf.js na escala 1 para uma página carta (792 pt de altura):
// inverte o eixo y, que no PDF cresce para cima
const VIEWPORT = [1, 0, 0, -1, 0, 792]
const item = (str: string, y: number, hasEOL = false) => ({
  str,
  hasEOL,
  transform: [12, 0, 0, 12, 72, y]
})

describe('multiply', () => {
  it('identidade não muda a matriz', () => {
    expect(multiply([1, 0, 0, 1, 0, 0], [2, 0, 0, 3, 4, 5])).toEqual([2, 0, 0, 3, 4, 5])
  })
})

describe('itemTop', () => {
  it('é a linha de base vista de cima menos a altura da fonte', () => {
    // base em y=720 no PDF fica a 72 px do topo; a fonte tem 12
    expect(itemTop(VIEWPORT, item('x', 720))).toBe(60)
  })
})

describe('locateRange', () => {
  const pagesItems = [
    [item('Primeira', 720, true), item('Segunda', 704)],
    [item('Outra', 720)]
  ]
  const layout = layoutPdfText(pagesItems)
  const pages = pagesItems.map((items, p) => ({
    items,
    itemStarts: layout.itemStarts[p],
    viewportTransform: VIEWPORT
  }))

  it('acha página e altura da linha onde o trecho começa', () => {
    const start = layout.text.indexOf('Segunda')
    expect(locateRange(pages, layout.pageStarts, start, start + 3)).toEqual({ page: 0, top: 76 })
  })

  it('trecho que começa no separador é medido pela página seguinte', () => {
    const sep = layout.text.indexOf('Outra') - 1
    expect(locateRange(pages, layout.pageStarts, sep, sep + 3)).toEqual({ page: 1, top: 60 })
  })

  it('trecho fora do texto não tem lugar', () => {
    expect(locateRange(pages, layout.pageStarts, 500, 510)).toBeNull()
  })
})
