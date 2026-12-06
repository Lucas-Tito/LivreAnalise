import { layoutPdfText, sliceItems, type PdfTextItem } from '@shared/pdfText'

/**
 * Posições de texto sem espaço em branco: o texto "espremido" e, para cada
 * caractere dele, onde ele estava no texto original.
 */
function espremer(texto: string): { squashed: string; origem: number[] } {
  let squashed = ''
  const origem: number[] = []
  for (let i = 0; i < texto.length; i++) {
    if (/\s/.test(texto[i])) continue
    squashed += texto[i]
    origem.push(i)
  }
  return { squashed, origem }
}

/** Quantos caracteres que não são espaço há antes de `pos`. */
export function naoEspacosAntes(texto: string, pos: number): number {
  let n = 0
  for (let i = 0; i < pos && i < texto.length; i++) if (!/\s/.test(texto[i])) n++
  return n
}

/**
 * Acha trechos num texto que veio de outro extrator. Cada programa monta o
 * texto de um PDF com quebras de linha e espaços diferentes (o ATLAS.ti grava
 * \r\n e junta linhas que o pdf.js separa), mas os caracteres visíveis são os
 * mesmos. A busca compara só eles.
 *
 * Com mais de uma ocorrência, vale a mais perto de `esperado`: a posição, em
 * caracteres visíveis, que o trecho tinha no texto de origem. Como os dois
 * textos têm quase os mesmos caracteres visíveis na mesma ordem, essa posição
 * quase coincide com a certa.
 *
 * Devolve um localizador porque o texto é espremido uma vez só, e um PDF longo
 * pode ter centenas de citações.
 */
export function criarLocalizador(
  texto: string
): (trecho: string, esperado?: number) => { start: number; end: number } | null {
  const { squashed, origem } = espremer(texto)
  return (trecho, esperado = 0) => {
    const alvo = trecho.replace(/\s+/g, '')
    if (alvo.length === 0) return null
    let melhor = -1
    for (let i = squashed.indexOf(alvo); i !== -1; i = squashed.indexOf(alvo, i + 1)) {
      if (melhor === -1 || Math.abs(i - esperado) < Math.abs(melhor - esperado)) melhor = i
    }
    if (melhor === -1) return null
    return { start: origem[melhor], end: origem[melhor + alvo.length - 1] + 1 }
  }
}

/**
 * Posições de um texto com \r\n (ou BOM) levadas para o mesmo texto depois de
 * normalizado, que é como o app guarda. O REFI-QDA conta as posições no
 * arquivo como ele é; sem isto, cada \r\n antes da citação a empurraria um
 * caractere para frente.
 */
export function mapearPosicoesNormalizadas(bruto: string): (pos: number) => number {
  const removidosAte: number[] = new Array(bruto.length + 1)
  let removidos = 0
  for (let i = 0; i <= bruto.length; i++) {
    removidosAte[i] = removidos
    if (i === 0 && bruto[0] === '﻿') removidos++
    else if (bruto[i] === '\r' && bruto[i + 1] === '\n') removidos++
  }
  return (pos) => {
    const p = Math.max(0, Math.min(bruto.length, pos))
    return p - removidosAte[p]
  }
}

export interface PdfGeometryItem extends PdfTextItem {
  transform: number[]
  width: number
}

export interface PdfGeometryPage {
  /** [x1, y1, x2, y2] da página (media box). */
  view: number[]
  items: PdfGeometryItem[]
}

export interface PdfArea {
  page: number
  firstX: number
  firstY: number
  secondX: number
  secondY: number
}

/**
 * Retângulos que envolvem o trecho [start, end) do texto do PDF, um por
 * página, em pontos a partir do canto inferior esquerdo da página: o
 * PDFSelection do REFI-QDA. Um trecho dentro de um item ocupa a fração da
 * largura dele proporcional aos caracteres, o que basta para envolver o
 * trecho; a altura vai da linha de base à altura da fonte.
 */
export function areasDoTrecho(pages: PdfGeometryPage[], start: number, end: number): PdfArea[] {
  const layout = layoutPdfText(pages.map((p) => p.items))
  const out: PdfArea[] = []
  pages.forEach((page, p) => {
    let x1 = Infinity
    let y1 = Infinity
    let x2 = -Infinity
    let y2 = -Infinity
    for (const s of sliceItems(page.items, layout.itemStarts[p], start, end)) {
      const item = page.items[s.item]
      const [, , c, d, e, f] = item.transform
      const len = item.str.length
      const altura = Math.hypot(c, d)
      x1 = Math.min(x1, e + (item.width * s.from) / len)
      x2 = Math.max(x2, e + (item.width * s.to) / len)
      y1 = Math.min(y1, f)
      y2 = Math.max(y2, f + altura)
    }
    if (x1 === Infinity) return
    const [vx, vy] = page.view
    out.push({
      page: p,
      firstX: Math.floor(x1 - vx),
      firstY: Math.floor(y1 - vy),
      secondX: Math.ceil(x2 - vx),
      secondY: Math.ceil(y2 - vy)
    })
  })
  return out
}
