// Associações de uma palavra: as palavras que aparecem nos mesmos segmentos
// que ela mais do que o acaso explicaria.

import { formasPorChave, termoEmPalavras, type CorpusPreparado } from './texto'
import type { Associacao, ResultadoAssociacoes } from './tipos'

export interface OpcoesDeAssociacao {
  /** Segmentos em comum para uma palavra entrar na lista. */
  minimo?: number
  limite?: number
}

/**
 * Qui-quadrado da tabela 2x2 de presença nos segmentos:
 *   a = com as duas, b = só com o termo, c = só com a outra, d = sem nenhuma.
 */
export function quiQuadrado(a: number, b: number, c: number, d: number): number {
  const n = a + b + c + d
  const denominador = (a + b) * (c + d) * (a + c) * (b + d)
  if (denominador === 0) return 0
  const diferenca = a * d - b * c
  return (n * diferenca * diferenca) / denominador
}

/**
 * Para o termo (a primeira palavra do que foi digitado, reduzida à raiz se o
 * preparo reduz), lista as palavras que dividem segmento com ele. Só entram
 * associações positivas, as que aparecem junto mais do que o esperado se as
 * duas palavras fossem independentes, ordenadas pelo qui-quadrado.
 */
export function associacoesDe(
  corpus: CorpusPreparado,
  termo: string,
  opcoes: OpcoesDeAssociacao = {}
): ResultadoAssociacoes {
  const minimo = opcoes.minimo ?? 2
  const limite = opcoes.limite ?? 200
  const palavra = termoEmPalavras(termo)[0] ?? ''
  const alvo = palavra ? corpus.chaveDe(palavra) : ''

  const total = corpus.segmentos.length
  const presenca = new Map<string, number>()
  const juntas = new Map<string, number>()
  let segmentosDoTermo = 0

  for (const s of corpus.segmentos) {
    const tokens = corpus.unidades[s.unidade].tokens
    const chaves = new Set<string>()
    let temAlvo = false
    for (let i = s.inicio; i < s.fim; i++) {
      const t = tokens[i]
      if (alvo && t.chave === alvo) temAlvo = true
      if (t.conta) chaves.add(t.chave)
    }
    chaves.delete(alvo)
    for (const c of chaves) presenca.set(c, (presenca.get(c) ?? 0) + 1)
    if (temAlvo) {
      segmentosDoTermo++
      for (const c of chaves) juntas.set(c, (juntas.get(c) ?? 0) + 1)
    }
  }

  const formas = formasPorChave(corpus)
  const associacoes: Associacao[] = []
  for (const [chave, a] of juntas) {
    if (a < minimo) continue
    const nPalavra = presenca.get(chave) ?? 0
    const b = segmentosDoTermo - a
    const c = nPalavra - a
    const d = total - segmentosDoTermo - c
    // associação positiva: juntas mais vezes que o esperado
    if (a * d - b * c <= 0) continue
    associacoes.push({
      chave,
      forma: formas.get(chave)?.[0]?.forma ?? chave,
      juntas: a,
      segmentosDaPalavra: nPalavra,
      proporcao: segmentosDoTermo > 0 ? a / segmentosDoTermo : 0,
      quiQuadrado: quiQuadrado(a, b, c, d)
    })
  }
  associacoes.sort(
    (x, y) => y.quiQuadrado - x.quiQuadrado || y.juntas - x.juntas || x.forma.localeCompare(y.forma, 'pt-BR')
  )

  return {
    tipo: 'associacoes',
    termo: palavra,
    segmentosDoTermo,
    segmentos: total,
    associacoes: associacoes.slice(0, limite)
  }
}
