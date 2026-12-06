/**
 * Coluna de comentários do painel de texto: um balão por linha de citação com
 * nota. Pura, para testar sem DOM; o painel mede as linhas e passa os centros.
 */

/**
 * Centro da linha visual mais perto do meio do trecho (desempate para cima).
 *
 * O meio exato de um trecho de 2 linhas cai no vão entre elas: um marcador
 * posto ali flutua sem tocar nenhuma e parece torto. Sem linhas, null.
 */
export function snapToLine(centers: number[]): number | null {
  if (centers.length === 0) return null
  const sorted = [...centers].sort((a, b) => a - b)
  const mid = (sorted[0] + sorted[sorted.length - 1]) / 2
  let best = sorted[0]
  for (const center of sorted) {
    if (Math.abs(center - mid) < Math.abs(best - mid) - 1e-9) best = center
  }
  return best
}

export interface NoteMark {
  ids: number[]
  top: number
}

/**
 * Notas da mesma linha dividem um balão (com contador), em vez de uma delas
 * ser empurrada para fora da própria citação; o clique escolhe entre elas.
 */
export function groupNoteMarks(marks: Array<{ id: number; top: number }>): NoteMark[] {
  const grouped: NoteMark[] = []
  for (const mark of [...marks].sort((a, b) => a.top - b.top)) {
    const last = grouped[grouped.length - 1]
    if (last && Math.abs(mark.top - last.top) < 2) last.ids.push(mark.id)
    else grouped.push({ ids: [mark.id], top: mark.top })
  }
  return grouped
}

/**
 * O que o clique num trecho com nota faz: com uma nota só e nenhum código,
 * abre a nota; com mais de uma coisa (notas e códigos), abre o menu para
 * escolher. Trecho sem nota continua selecionando o código no clique.
 */
export function noteExcerptAction(codingIds: number[], noteIds: number[]): 'note' | 'choose' {
  return noteIds.length === 1 && codingIds.length === 0 ? 'note' : 'choose'
}
