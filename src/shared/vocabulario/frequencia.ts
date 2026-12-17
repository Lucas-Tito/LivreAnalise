// Frequência de palavras e de expressões de duas ou três palavras.

import { ordenarFormas, type CorpusPreparado } from './texto'
import type { EstatisticasDoTexto, ItemDeExpressao, ItemDeFrequencia } from './tipos'

interface Acumulado {
  ocorrencias: number
  formas: Map<string, number>
  documentos: Set<number>
}

function acumular(mapa: Map<string, Acumulado>, chave: string, forma: string, doc: number): void {
  let item = mapa.get(chave)
  if (!item) {
    item = { ocorrencias: 0, formas: new Map(), documentos: new Set() }
    mapa.set(chave, item)
  }
  item.ocorrencias++
  item.formas.set(forma, (item.formas.get(forma) ?? 0) + 1)
  item.documentos.add(doc)
}

function porOcorrencias<T extends { ocorrencias: number; forma: string }>(a: T, b: T): number {
  return b.ocorrencias - a.ocorrencias || a.forma.localeCompare(b.forma, 'pt-BR')
}

export function contarPalavras(corpus: CorpusPreparado): {
  itens: ItemDeFrequencia[]
  estatisticas: EstatisticasDoTexto
} {
  const mapa = new Map<string, Acumulado>()
  let palavras = 0
  let contadas = 0
  const documentos = new Set<number>()
  for (const u of corpus.unidades) {
    documentos.add(u.documentoId)
    for (const t of u.tokens) {
      if (t.numero) continue
      palavras++
      if (!t.conta) continue
      contadas++
      acumular(mapa, t.chave, t.forma, u.documentoId)
    }
  }

  const itens: ItemDeFrequencia[] = [...mapa].map(([chave, a]) => {
    const formas = ordenarFormas(a.formas)
    return {
      chave,
      forma: formas[0].forma,
      formas,
      ocorrencias: a.ocorrencias,
      documentos: a.documentos.size
    }
  })
  itens.sort(porOcorrencias)

  return {
    itens,
    estatisticas: {
      documentos: documentos.size,
      unidades: corpus.unidades.length,
      segmentos: corpus.segmentos.length,
      palavras,
      palavrasContadas: contadas,
      distintas: itens.length,
      hapax: itens.filter((i) => i.ocorrencias === 1).length
    }
  }
}

/**
 * Sequências de `n` palavras seguidas, sem pontuação no meio. A primeira e a
 * última precisam contar (não são vazias nem curtas); as do meio podem ser
 * vazias, para "falta de recursos" entrar. Número quebra a expressão. Só
 * entra o que se repete (`minimo` vezes).
 */
export function contarExpressoes(
  corpus: CorpusPreparado,
  n: number,
  minimo = 2
): ItemDeExpressao[] {
  const mapa = new Map<string, Acumulado>()
  for (const u of corpus.unidades) {
    const t = u.tokens
    for (let i = 0; i + n <= t.length; i++) {
      if (!t[i].conta || !t[i + n - 1].conta) continue
      let valida = true
      for (let k = i; k < i + n; k++) {
        if (t[k].numero || (k < i + n - 1 && t[k].pausa !== 0)) {
          valida = false
          break
        }
      }
      if (!valida) continue
      const janela = t.slice(i, i + n)
      acumular(
        mapa,
        janela.map((x) => x.chave).join(' '),
        janela.map((x) => x.forma).join(' '),
        u.documentoId
      )
    }
  }

  const itens: ItemDeExpressao[] = []
  for (const [chave, a] of mapa) {
    if (a.ocorrencias < minimo) continue
    itens.push({
      chave,
      forma: ordenarFormas(a.formas)[0].forma,
      ocorrencias: a.ocorrencias,
      documentos: a.documentos.size
    })
  }
  return itens.sort(porOcorrencias)
}
