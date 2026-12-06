import { describe, expect, it } from 'vitest'
import {
  PDF_PAGE_SEPARATOR,
  layoutPdfText,
  onlyTextItems,
  pageOfPos,
  pdfHasText,
  sliceItems
} from '../src/shared/pdfText'

const item = (str: string, hasEOL = false): { str: string; hasEOL: boolean } => ({ str, hasEOL })

describe('layoutPdfText', () => {
  it('junta os itens, quebra linha no fim de linha e separa páginas', () => {
    const layout = layoutPdfText([
      [item('Olá', false), item(' ', false), item('mundo', true), item('fim')],
      [item('página dois')]
    ])
    expect(layout.text).toBe(`Olá mundo\nfim${PDF_PAGE_SEPARATOR}página dois`)
    expect(layout.pageStarts).toEqual([0, 15])
    expect(layout.itemStarts).toEqual([[0, 3, 4, 10], [15]])
  })

  it('cada item começa onde o texto dele está', () => {
    const pages = [[item('ab', true), item(''), item('cd')], [], [item('ef')]]
    const { text, itemStarts } = layoutPdfText(pages)
    pages.forEach((items, p) =>
      items.forEach((it, i) => {
        expect(text.slice(itemStarts[p][i], itemStarts[p][i] + it.str.length)).toBe(it.str)
      })
    )
  })

  it('página sem texto ainda ocupa seu lugar', () => {
    const layout = layoutPdfText([[item('a')], [], [item('b')]])
    expect(layout.text).toBe('a\n\n\n\nb')
    expect(layout.pageStarts).toEqual([0, 3, 5])
  })

  it('documento sem página dá texto vazio', () => {
    expect(layoutPdfText([])).toEqual({ text: '', pageStarts: [], itemStarts: [] })
  })
})

describe('pageOfPos', () => {
  const starts = [0, 15, 40]
  it('acha a página pela posição', () => {
    expect(pageOfPos(starts, 0)).toBe(0)
    expect(pageOfPos(starts, 14)).toBe(0)
    expect(pageOfPos(starts, 15)).toBe(1)
    expect(pageOfPos(starts, 39)).toBe(1)
    expect(pageOfPos(starts, 99)).toBe(2)
  })
  it('sem páginas, devolve a primeira', () => {
    expect(pageOfPos([], 5)).toBe(0)
  })
})

describe('sliceItems', () => {
  const items = [item('Olá'), item(' '), item('mundo', true), item(''), item('fim')]
  const starts = [0, 3, 4, 10, 10]

  it('corta só os itens que o intervalo atravessa', () => {
    expect(sliceItems(items, starts, 1, 7)).toEqual([
      { item: 0, from: 1, to: 3 },
      { item: 1, from: 0, to: 1 },
      { item: 2, from: 0, to: 3 }
    ])
  })

  it('ignora item vazio e o fim de linha entre itens', () => {
    expect(sliceItems(items, starts, 9, 12)).toEqual([{ item: 4, from: 0, to: 2 }])
  })

  it('intervalo fora da página não corta nada', () => {
    expect(sliceItems(items, starts, 50, 60)).toEqual([])
  })
})

describe('onlyTextItems e pdfHasText', () => {
  it('descarta marcadores de conteúdo sem texto', () => {
    const mixed = [item('a'), { type: 'beginMarkedContent' }, item('b')]
    expect(onlyTextItems(mixed).map((i) => i.str)).toEqual(['a', 'b'])
  })
  it('só espaço e quebra de linha não contam como texto', () => {
    expect(pdfHasText(' \n\n ')).toBe(false)
    expect(pdfHasText('\n x')).toBe(true)
  })
})
