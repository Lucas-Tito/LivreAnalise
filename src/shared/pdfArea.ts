import type { PdfTextItem } from './pdfText'
import type { PageArea } from './types'

/**
 * Citação por área: um retângulo numa página do PDF. O leitor desenha e o
 * importador do .qdpx recebe retângulos; os dois ancoram a área no texto do
 * mesmo jeito, então a regra mora aqui.
 */

/** Item de texto com a posição na página, em pontos do PDF (escala 1). */
export interface AreaTextItem extends PdfTextItem {
  transform: readonly number[]
  width: number
}

export interface Rect {
  x1: number
  y1: number
  x2: number
  y2: number
}

// Duas casas bastam (um centésimo de ponto) e deixam o JSON guardado curto.
const arredondar = (n: number): number => Math.round(n * 100) / 100

/** Retângulo com os cantos em ordem (x1 < x2, y1 < y2) e arredondado. */
export function normalizeRect(r: Rect): Rect {
  return {
    x1: arredondar(Math.min(r.x1, r.x2)),
    y1: arredondar(Math.min(r.y1, r.y2)),
    x2: arredondar(Math.max(r.x1, r.x2)),
    y2: arredondar(Math.max(r.y1, r.y2))
  }
}

/**
 * Posição, no texto do documento, do primeiro caractere que o retângulo cobre;
 * null quando ele não cobre texto (uma figura). Só serve para ordenar a área
 * entre as citações de texto: o texto coberto não é usado, porque numa figura
 * ou página digitalizada ele costuma ser lixo de OCR ou rótulo solto.
 *
 * Um caractere conta quando o centro dele cai dentro do retângulo; a largura
 * de cada um é a do item dividida igualmente. `view` é a caixa da página
 * ([x1, y1, x2, y2]): as coordenadas do retângulo contam a partir do canto
 * dela, e as dos itens, a partir da origem do PDF.
 */
export function areaAnchor(
  items: ReadonlyArray<AreaTextItem>,
  itemStarts: readonly number[],
  view: readonly number[],
  rect: Rect
): number | null {
  const [vx, vy] = view
  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    const len = item.str.length
    if (len === 0) continue
    const [, , c, d, e, f] = item.transform
    const cy = f + Math.hypot(c, d) / 2 - vy
    if (cy < rect.y1 || cy > rect.y2) continue
    for (let k = 0; k < len; k++) {
      const cx = e + (item.width * (k + 0.5)) / len - vx
      if (cx >= rect.x1 && cx <= rect.x2) return itemStarts[i] + k
    }
  }
  return null
}

/** Como a área aparece na lista de citações e nas notas: "Área · página 3". */
export function areaLabel(area: PageArea): string {
  return `Área · página ${area.page + 1}`
}

/** Como a área entra na exportação para IA e no .qdpx: "área, página 3". */
export function areaRef(area: PageArea): string {
  return `área, página ${area.page + 1}`
}
