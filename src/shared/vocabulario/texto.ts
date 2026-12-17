// Base comum das análises de vocabulário (#88): o texto vira palavras em
// minúsculas, cada uma com a raiz do Snowball e a marca de palavra vazia, e o
// texto é cortado em segmentos de cerca de 40 palavras. Todas as análises
// leem este mesmo texto preparado.

import type { Coding } from '../types'
import { reduzir } from './stemmer'
import type { OpcoesDePreparo, UnidadeDeTexto } from './tipos'

/**
 * O que separa uma palavra da seguinte:
 * 0 — só espaço (ou uma quebra de linha simples, que no PDF é o fim da linha
 *     da página, e não o fim da frase);
 * 1 — pontuação no meio da frase (vírgula, parênteses, aspas, travessão);
 * 2 — fim de frase (. ! ? ; : …) ou linha em branco.
 */
export type Pausa = 0 | 1 | 2

export interface Token {
  /** Em minúsculas, com os acentos. */
  forma: string
  /** Como está no texto, para o YAKE ler maiúsculas e siglas. */
  original: string
  inicio: number
  fim: number
  /** A pausa entre esta palavra e a seguinte. */
  pausa: Pausa
}

export interface TokenPreparado extends Token {
  /** A raiz, quando se reduz; senão, a própria forma. */
  chave: string
  /** Só algarismos: fica fora das contagens e quebra as expressões. */
  numero: boolean
  /** Entra nas contagens: não é número, nem curta, nem vazia (se for o caso). */
  conta: boolean
}

export interface UnidadePreparada extends UnidadeDeTexto {
  tokens: TokenPreparado[]
}

/** Um segmento: as palavras [inicio, fim) de uma unidade. */
export interface Segmento {
  unidade: number
  inicio: number
  fim: number
}

export interface CorpusPreparado {
  unidades: UnidadePreparada[]
  segmentos: Segmento[]
  opcoes: OpcoesDePreparo
  vazias: Set<string>
  /** Raiz de cada forma, já calculada; serve para reduzir o termo buscado. */
  chaveDe: (forma: string) => string
}

/** Palavras com menos letras que isto ficam fora das contagens. */
export const TAMANHO_MINIMO = 2

// Letras (com acento), algarismos e marcas combinantes; hífen e apóstrofo só
// no meio ("guarda-chuva", "d'água").
const PALAVRA = /[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu
const SO_NUMERO = /^[\p{N}'’-]+$/u
const FIM_DE_FRASE = /[.!?;:…]|\n[ \t\r]*\n/

function pausaEntre(intervalo: string): Pausa {
  if (FIM_DE_FRASE.test(intervalo)) return 2
  if (/[^\s]/u.test(intervalo)) return 1
  return 0
}

export function minusculas(texto: string): string {
  return texto.toLocaleLowerCase('pt-BR')
}

export function tokenizar(texto: string): Token[] {
  const tokens: Token[] = []
  for (const m of texto.matchAll(PALAVRA)) {
    const inicio = m.index ?? 0
    const original = m[0]
    if (tokens.length > 0) {
      const anterior = tokens[tokens.length - 1]
      anterior.pausa = pausaEntre(texto.slice(anterior.fim, inicio))
    }
    tokens.push({ forma: minusculas(original), original, inicio, fim: inicio + original.length, pausa: 2 })
  }
  return tokens
}

/**
 * Corta as palavras em segmentos de cerca de `tamanho` palavras. Depois de
 * chegar ao tamanho, o segmento espera o fim da frase para fechar, até uma vez
 * e meia o tamanho; frase mais longa que isso é cortada no meio.
 */
export function segmentar(tokens: Token[], tamanho: number): Array<[number, number]> {
  const alvo = Math.max(1, Math.floor(tamanho))
  const teto = Math.max(alvo, Math.floor(alvo * 1.5))
  const segmentos: Array<[number, number]> = []
  let inicio = 0
  for (let i = 0; i < tokens.length; i++) {
    const n = i - inicio + 1
    if ((n >= alvo && tokens[i].pausa === 2) || n >= teto) {
      segmentos.push([inicio, i + 1])
      inicio = i + 1
    }
  }
  if (inicio < tokens.length) segmentos.push([inicio, tokens.length])
  return segmentos
}

export function preparar(unidades: UnidadeDeTexto[], opcoes: OpcoesDePreparo): CorpusPreparado {
  const vazias = new Set(opcoes.palavrasVazias.map(minusculas))
  const raizes = new Map<string, string>()
  const chaveDe = (forma: string): string => {
    if (!opcoes.reduzir) return forma
    let raiz = raizes.get(forma)
    if (raiz === undefined) {
      raiz = reduzir(forma)
      raizes.set(forma, raiz)
    }
    return raiz
  }

  const preparadas: UnidadePreparada[] = []
  const segmentos: Segmento[] = []
  for (const unidade of unidades) {
    const tokens = tokenizar(unidade.texto).map((t): TokenPreparado => {
      const numero = SO_NUMERO.test(t.forma)
      const conta =
        !numero &&
        [...t.forma].length >= TAMANHO_MINIMO &&
        !(opcoes.removerVazias && vazias.has(t.forma))
      return { ...t, chave: chaveDe(t.forma), numero, conta }
    })
    if (tokens.length === 0) continue
    const indice = preparadas.length
    preparadas.push({ ...unidade, tokens })
    for (const [inicio, fim] of segmentar(tokens, opcoes.tamanhoDoSegmento)) {
      segmentos.push({ unidade: indice, inicio, fim })
    }
  }
  return { unidades: preparadas, segmentos, opcoes, vazias, chaveDe }
}

/**
 * Os trechos de texto de um documento marcados com algum dos códigos, cada um
 * uma unidade. Trechos que se sobrepõem ou se tocam viram um só, para o mesmo
 * texto não ser contado duas vezes quando dois códigos o cobrem. Citação por
 * área de PDF fica de fora: ela não tem texto próprio.
 */
export function unidadesDosTrechos(
  documento: { id: number; name: string; plainText: string },
  codings: Coding[],
  codeIds: ReadonlySet<number>
): UnidadeDeTexto[] {
  const intervalos = codings
    .filter((c) => c.documentId === documento.id && c.area == null && codeIds.has(c.codeId))
    .map((c) => [Math.max(0, c.startPos), Math.min(documento.plainText.length, c.endPos)])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0] || x[1] - y[1])

  const juntos: number[][] = []
  for (const [a, b] of intervalos) {
    const ultimo = juntos[juntos.length - 1]
    if (ultimo && a <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], b)
    else juntos.push([a, b])
  }
  return juntos.map(([a, b]) => ({
    documentoId: documento.id,
    documentoNome: documento.name,
    texto: documento.plainText.slice(a, b)
  }))
}

/**
 * Para cada chave, a forma mais frequente e a lista das formas. É o que a
 * tela mostra no lugar da raiz, que não é palavra de verdade.
 */
export function formasPorChave(
  corpus: CorpusPreparado
): Map<string, Array<{ forma: string; ocorrencias: number }>> {
  const contagem = new Map<string, Map<string, number>>()
  for (const u of corpus.unidades) {
    for (const t of u.tokens) {
      let formas = contagem.get(t.chave)
      if (!formas) {
        formas = new Map()
        contagem.set(t.chave, formas)
      }
      formas.set(t.forma, (formas.get(t.forma) ?? 0) + 1)
    }
  }
  const resultado = new Map<string, Array<{ forma: string; ocorrencias: number }>>()
  for (const [chave, formas] of contagem) {
    resultado.set(chave, ordenarFormas(formas))
  }
  return resultado
}

export function ordenarFormas(
  formas: Map<string, number>
): Array<{ forma: string; ocorrencias: number }> {
  return [...formas]
    .map(([forma, ocorrencias]) => ({ forma, ocorrencias }))
    .sort((a, b) => b.ocorrencias - a.ocorrencias || a.forma.localeCompare(b.forma, 'pt-BR'))
}

/** O termo digitado na busca, já em palavras. */
export function termoEmPalavras(termo: string): string[] {
  return tokenizar(termo).map((t) => t.forma)
}
