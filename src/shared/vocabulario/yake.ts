// Palavras-chave pelo YAKE, implementado a partir do artigo: Campos, R.,
// Mangaravite, V., Pasquali, A., Jorge, A., Nunes, C. e Jatowt, A. (2020).
// "YAKE! Keyword extraction from single documents using multiple local
// features". Information Sciences, 509, 257–289.
//
// O YAKE olha um documento só, sem comparar com outros: pontua cada palavra
// por cinco características (maiúsculas, posição, frequência, variedade de
// vizinhos e espalhamento pelas frases) e combina as pontuações nas
// expressões de até três palavras. Quanto menor a pontuação, mais
// característica do documento é a expressão.

import { reduzir } from './stemmer'
import type { TokenPreparado } from './texto'
import type { PalavraChave } from './tipos'

export interface OpcoesDoYake {
  /** Palavras por expressão, no máximo. */
  tamanhoMaximo?: number
  /** Expressões devolvidas. */
  limite?: number
  /** Semelhança (0 a 1) a partir da qual uma expressão repete outra. */
  limiteDeSemelhanca?: number
}

/** Palavras com menos letras que isto valem como vazias no YAKE. */
const TAMANHO_MINIMO_DO_YAKE = 3

interface Termo {
  tf: number
  /** Vezes em que começa com maiúscula fora do início da frase. */
  maiusculas: number
  /** Vezes em que está todo em maiúsculas (sigla). */
  siglas: number
  frases: number[]
  vazia: boolean
  peso: number
}

function sigla(original: string): boolean {
  const letras = original.replace(/[^\p{L}]/gu, '')
  return letras.length >= 2 && letras === letras.toLocaleUpperCase('pt-BR') && letras !== letras.toLocaleLowerCase('pt-BR')
}

function comecaMaiuscula(original: string): boolean {
  const primeira = original[0] ?? ''
  return primeira !== primeira.toLocaleLowerCase('pt-BR')
}

function mediana(valores: number[]): number {
  const v = [...valores].sort((a, b) => a - b)
  const meio = Math.floor(v.length / 2)
  return v.length % 2 === 1 ? v[meio] : (v[meio - 1] + v[meio]) / 2
}

/** Distância de edição (Levenshtein) entre duas cadeias. */
export function distanciaDeEdicao(a: string, b: string): number {
  if (a === b) return 0
  let anterior = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const atual = [i]
    for (let j = 1; j <= b.length; j++) {
      atual[j] = Math.min(
        anterior[j] + 1,
        atual[j - 1] + 1,
        anterior[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      )
    }
    anterior = atual
  }
  return anterior[b.length]
}

function semelhanca(a: string, b: string): number {
  const maior = Math.max(a.length, b.length)
  return maior === 0 ? 1 : 1 - distanciaDeEdicao(a, b) / maior
}

/**
 * As palavras-chave de um documento. `tokens` são as palavras dele, na ordem,
 * já com a pausa depois de cada uma; quando o documento vem em vários trechos,
 * cada trecho chega como um bloco separado.
 */
export function palavrasChave(
  blocos: TokenPreparado[][],
  vazias: ReadonlySet<string>,
  opcoes: OpcoesDoYake = {}
): PalavraChave[] {
  const tamanhoMaximo = opcoes.tamanhoMaximo ?? 3
  const limite = opcoes.limite ?? 20
  const limiteDeSemelhanca = opcoes.limiteDeSemelhanca ?? 0.9

  // 1. Frases e pedaços. A frase acaba no fim de frase; o pedaço, em qualquer
  //    pontuação ou número. Expressão e vizinhança não atravessam pedaço.
  const pedacos: Array<{ frase: number; tokens: TokenPreparado[] }> = []
  const termos = new Map<string, Termo>()
  let frase = 0
  for (const bloco of blocos) {
    let pedaco: TokenPreparado[] = []
    let inicioDeFrase = true
    const fecharPedaco = (): void => {
      if (pedaco.length > 0) pedacos.push({ frase, tokens: pedaco })
      pedaco = []
    }
    for (const t of bloco) {
      if (t.numero) {
        fecharPedaco()
      } else {
        let termo = termos.get(t.forma)
        if (!termo) {
          termo = {
            tf: 0,
            maiusculas: 0,
            siglas: 0,
            frases: [],
            vazia: vazias.has(t.forma) || [...t.forma].length < TAMANHO_MINIMO_DO_YAKE,
            peso: 0
          }
          termos.set(t.forma, termo)
        }
        termo.tf++
        termo.frases.push(frase)
        if (sigla(t.original)) termo.siglas++
        else if (!inicioDeFrase && comecaMaiuscula(t.original)) termo.maiusculas++
        pedaco.push(t)
      }
      inicioDeFrase = false
      if (t.pausa >= 1) fecharPedaco()
      if (t.pausa === 2) {
        frase++
        inicioDeFrase = true
      }
    }
    fecharPedaco()
    // o bloco seguinte começa frase nova
    if (bloco.length > 0 && bloco[bloco.length - 1].pausa !== 2) frase++
  }
  const totalDeFrases = Math.max(1, frase)

  // 2. Vizinhança (janela de uma palavra): quantos vizinhos diferentes cada
  //    termo tem à esquerda e à direita, e quantas vezes os encontra.
  const esquerda = new Map<string, Map<string, number>>()
  const direita = new Map<string, Map<string, number>>()
  const somar = (m: Map<string, Map<string, number>>, a: string, b: string): void => {
    let viz = m.get(a)
    if (!viz) {
      viz = new Map()
      m.set(a, viz)
    }
    viz.set(b, (viz.get(b) ?? 0) + 1)
  }
  for (const { tokens } of pedacos) {
    for (let i = 1; i < tokens.length; i++) {
      somar(esquerda, tokens[i].forma, tokens[i - 1].forma)
      somar(direita, tokens[i - 1].forma, tokens[i].forma)
    }
  }
  const coocorrencias = (a: string, b: string): number => direita.get(a)?.get(b) ?? 0
  const dispersao = (viz: Map<string, number> | undefined): number => {
    if (!viz || viz.size === 0) return 0
    let soma = 0
    for (const n of viz.values()) soma += n
    return viz.size / soma
  }

  // 3. Peso de cada termo. Média, desvio e máximo da frequência vêm só dos
  //    termos que não são vazios.
  const validos = [...termos.values()].filter((t) => !t.vazia)
  if (validos.length === 0) return []
  const media = validos.reduce((s, t) => s + t.tf, 0) / validos.length
  const desvio = Math.sqrt(validos.reduce((s, t) => s + (t.tf - media) ** 2, 0) / validos.length)
  const maximo = Math.max(...validos.map((t) => t.tf))

  for (const [forma, t] of termos) {
    const tCase = Math.max(t.maiusculas, t.siglas) / (1 + Math.log(t.tf))
    const tPos = Math.log(Math.log(3 + mediana(t.frases)))
    const tFreq = t.tf / (media + desvio)
    const tRel = 1 + (dispersao(esquerda.get(forma)) + dispersao(direita.get(forma))) * (t.tf / maximo)
    const tSent = new Set(t.frases).size / totalDeFrases
    t.peso = (tRel * tPos) / (tCase + tFreq / tRel + tSent / tRel)
  }

  // 4. Candidatas: de 1 a `tamanhoMaximo` palavras dentro de um pedaço, sem
  //    começar nem terminar em palavra vazia.
  const candidatas = new Map<string, { formas: string[]; tf: number }>()
  for (const { tokens } of pedacos) {
    for (let i = 0; i < tokens.length; i++) {
      if (termos.get(tokens[i].forma)?.vazia) continue
      for (let n = 1; n <= tamanhoMaximo && i + n <= tokens.length; n++) {
        const ultima = tokens[i + n - 1].forma
        if (termos.get(ultima)?.vazia) continue
        const formas = tokens.slice(i, i + n).map((x) => x.forma)
        const chave = formas.join(' ')
        const c = candidatas.get(chave)
        if (c) c.tf++
        else candidatas.set(chave, { formas, tf: 1 })
      }
    }
  }

  // 5. Pontuação da expressão: produto dos pesos sobre (frequência vezes
  //    1 + soma dos pesos). A palavra vazia do meio ("falta de recursos") entra
  //    pela probabilidade de ligar as vizinhas.
  const pontuadas: Array<PalavraChave & { raizes: string }> = []
  for (const [expressao, c] of candidatas) {
    let produto = 1
    let soma = 0
    c.formas.forEach((forma, k) => {
      const t = termos.get(forma) as Termo
      if (!t.vazia) {
        produto *= t.peso
        soma += t.peso
        return
      }
      const antes = c.formas[k - 1]
      const depois = c.formas[k + 1]
      const p1 = antes ? coocorrencias(antes, forma) / (termos.get(antes) as Termo).tf : 0
      const p2 = depois ? coocorrencias(forma, depois) / (termos.get(depois) as Termo).tf : 0
      const p = p1 * p2
      produto *= 1 + (1 - p)
      soma -= 1 - p
    })
    pontuadas.push({
      expressao,
      pontuacao: produto / (c.tf * (1 + soma)),
      ocorrencias: c.tf,
      raizes: c.formas.map(reduzir).join(' ')
    })
  }
  pontuadas.sort((a, b) => a.pontuacao - b.pontuacao || a.expressao.localeCompare(b.expressao, 'pt-BR'))

  // 6. Tira as repetidas: mesma sequência de raízes ("trabalho"/"trabalhos")
  //    ou escrita quase igual.
  const escolhidas: Array<PalavraChave & { raizes: string }> = []
  for (const p of pontuadas) {
    if (escolhidas.length >= limite) break
    const repete = escolhidas.some(
      (e) => e.raizes === p.raizes || semelhanca(e.expressao, p.expressao) >= limiteDeSemelhanca
    )
    if (!repete) escolhidas.push(p)
  }
  return escolhidas.map(({ expressao, pontuacao, ocorrencias }) => ({ expressao, pontuacao, ocorrencias }))
}
