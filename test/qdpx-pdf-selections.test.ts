import { describe, expect, it } from 'vitest'
import {
  areasDoTrecho,
  criarLocalizador,
  mapearPosicoesNormalizadas,
  naoEspacosAntes
} from '../src/main/qdpx/pdfSelections'
import { layoutPdfText } from '../src/shared/pdfText'

describe('criarLocalizador', () => {
  it('acha o trecho mesmo com quebras de linha e espaços diferentes', () => {
    const nosso = 'O medo de\nfalar em  publico'
    const achado = criarLocalizador(nosso)('medo de falar\r\nem publico')
    expect(achado).toEqual({ start: 2, end: nosso.length })
  })

  it('com várias ocorrências, fica com a mais perto da posição esperada', () => {
    const texto = 'granola aqui, granola ali, granola acolá'
    const localizar = criarLocalizador(texto)
    expect(localizar('granola', 0)).toEqual({ start: 0, end: 7 })
    expect(localizar('granola', naoEspacosAntes(texto, 14))).toEqual({ start: 14, end: 21 })
    expect(localizar('granola', 1000)).toEqual({ start: 27, end: 34 })
  })

  it('trecho que não existe, ou só de espaço, não tem lugar', () => {
    const localizar = criarLocalizador('abc')
    expect(localizar('xyz')).toBeNull()
    expect(localizar(' \r\n ')).toBeNull()
  })
})

describe('mapearPosicoesNormalizadas', () => {
  it('desconta os \\r de \\r\\n e o BOM antes da posição', () => {
    const bruto = '﻿linha 1\r\nlinha 2\r\nalvo'
    const mapear = mapearPosicoesNormalizadas(bruto)
    const normal = 'linha 1\nlinha 2\nalvo'
    expect(normal.slice(mapear(bruto.indexOf('alvo')), mapear(bruto.length))).toBe('alvo')
    expect(mapear(0)).toBe(0)
  })

  it('\\r sozinho continua contando, porque vira \\n', () => {
    const mapear = mapearPosicoesNormalizadas('a\rb')
    expect(mapear(2)).toBe(2)
  })
})

describe('areasDoTrecho', () => {
  const item = (str: string, x: number, y: number, width: number, hasEOL = false) => ({
    str,
    hasEOL,
    transform: [12, 0, 0, 12, x, y],
    width
  })
  const paginas = [
    { view: [0, 0, 612, 792], items: [item('Primeira linha', 72, 720, 100, true), item('Segunda', 72, 704, 50)] },
    { view: [0, 0, 612, 792], items: [item('Outra pagina', 72, 720, 80)] }
  ]
  const { text } = layoutPdfText(paginas.map((p) => p.items))

  it('envolve o trecho numa página, em pontos a partir de baixo', () => {
    const start = text.indexOf('linha')
    expect(areasDoTrecho(paginas, start, start + 5)).toEqual([
      { page: 0, firstX: 136, firstY: 720, secondX: 172, secondY: 732 }
    ])
  })

  it('trecho que atravessa páginas dá um retângulo por página', () => {
    const start = text.indexOf('Segunda')
    const end = text.indexOf('Outra') + 5
    expect(areasDoTrecho(paginas, start, end).map((a) => a.page)).toEqual([0, 1])
  })

  it('desconta a origem da página quando ela não é zero', () => {
    const deslocada = [{ view: [10, 20, 622, 812], items: [item('abc', 72, 720, 30)] }]
    expect(areasDoTrecho(deslocada, 0, 3)[0]).toMatchObject({ firstX: 62, firstY: 700 })
  })
})
