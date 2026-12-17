// Layout da nuvem de palavras: cada palavra, da mais para a menos frequente,
// sai do centro numa espiral até achar um lugar onde não encosta em nenhuma
// das já postas. Determinístico: os mesmos dados dão a mesma nuvem.

export interface PalavraDaNuvem {
  texto: string
  peso: number
}

export interface PalavraPosta {
  texto: string
  peso: number
  tamanho: number
  /** Centro da palavra. */
  x: number
  y: number
  largura: number
  altura: number
}

export interface OpcoesDaNuvem {
  largura: number
  altura: number
  tamanhoMinimo?: number
  tamanhoMaximo?: number
  /** Espaço livre em volta de cada palavra. */
  folga?: number
  /** Mede o texto no tamanho de fonte dado. */
  medir: (texto: string, tamanho: number) => { largura: number; altura: number }
}

interface Caixa {
  x1: number
  y1: number
  x2: number
  y2: number
}

function encosta(a: Caixa, b: Caixa): boolean {
  return a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2
}

/** Tamanho da fonte pela raiz do peso, para a mais frequente não engolir o resto. */
export function tamanhoDaFonte(
  peso: number,
  menor: number,
  maior: number,
  tamanhoMinimo: number,
  tamanhoMaximo: number
): number {
  if (maior <= menor) return tamanhoMaximo
  const t = (Math.sqrt(peso) - Math.sqrt(menor)) / (Math.sqrt(maior) - Math.sqrt(menor))
  return Math.round(tamanhoMinimo + t * (tamanhoMaximo - tamanhoMinimo))
}

/** Posiciona as palavras; as que não couberem ficam de fora. */
export function posicionarNuvem(
  palavras: PalavraDaNuvem[],
  opcoes: OpcoesDaNuvem
): PalavraPosta[] {
  const { largura, altura, medir } = opcoes
  const tamanhoMinimo = opcoes.tamanhoMinimo ?? 12
  const tamanhoMaximo = opcoes.tamanhoMaximo ?? 56
  const folga = opcoes.folga ?? 2
  const ordenadas = [...palavras].sort((a, b) => b.peso - a.peso || a.texto.localeCompare(b.texto, 'pt-BR'))
  if (ordenadas.length === 0) return []
  const maior = ordenadas[0].peso
  const menor = ordenadas[ordenadas.length - 1].peso

  const postas: PalavraPosta[] = []
  const caixas: Caixa[] = []
  const cx = largura / 2
  const cy = altura / 2
  // a nuvem é mais larga que alta, como o espaço em que ela fica
  const achatamento = altura / largura
  const raioMaximo = Math.hypot(largura, altura) / 2

  for (const p of ordenadas) {
    const tamanho = tamanhoDaFonte(p.peso, menor, maior, tamanhoMinimo, tamanhoMaximo)
    const medida = medir(p.texto, tamanho)
    const w = medida.largura + folga * 2
    const h = medida.altura + folga * 2
    if (w > largura || h > altura) continue

    // espiral com voltas a cerca de 7 px uma da outra, andando uns 5 px por vez
    for (let angulo = 0; ; angulo += Math.min(0.5, 5 / Math.max(1, 1.2 * angulo))) {
      const raio = 1.2 * angulo
      if (raio > raioMaximo) break
      const x = cx + raio * Math.cos(angulo)
      const y = cy + raio * Math.sin(angulo) * achatamento
      const caixa = { x1: x - w / 2, y1: y - h / 2, x2: x + w / 2, y2: y + h / 2 }
      if (caixa.x1 < 0 || caixa.y1 < 0 || caixa.x2 > largura || caixa.y2 > altura) continue
      if (caixas.some((c) => encosta(c, caixa))) continue
      caixas.push(caixa)
      postas.push({
        texto: p.texto,
        peso: p.peso,
        tamanho,
        x,
        y,
        largura: medida.largura,
        altura: medida.altura
      })
      break
    }
  }
  return postas
}
