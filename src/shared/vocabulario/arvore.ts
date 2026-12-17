// Árvore de palavras: o que vem antes e depois de um termo, com os contextos
// iguais juntos num ramo só (Wattenberg e Viégas, "The Word Tree", 2008).

import { termoEmPalavras, type CorpusPreparado, type TokenPreparado } from './texto'
import type { Contexto, NoDaArvore, ResultadoArvore } from './tipos'

export interface OpcoesDaArvore {
  /** Quantas palavras seguir para cada lado. */
  profundidade?: number
  /** Ramos mostrados em cada nó; o resto vira "ocultos". */
  ramos?: number
  /** Contextos devolvidos para a lista. */
  contextos?: number
}

interface NoDeContagem {
  ocorrencias: number
  filhos: Map<string, NoDeContagem>
}

function novoNo(): NoDeContagem {
  return { ocorrencias: 0, filhos: new Map() }
}

function inserir(raiz: NoDeContagem, palavras: string[]): void {
  let no = raiz
  for (const p of palavras) {
    let filho = no.filhos.get(p)
    if (!filho) {
      filho = novoNo()
      no.filhos.set(p, filho)
    }
    filho.ocorrencias++
    no = filho
  }
}

/**
 * Converte a contagem em ramos. Mantém os `ramos` mais frequentes de cada nó
 * e junta num nó só a sequência que segue sem se dividir ("de acordo com"),
 * em ordem de leitura: do lado de antes, a palavra mais distante vem primeiro.
 */
function ramificar(no: NoDeContagem, ramos: number, antes: boolean): NoDaArvore[] {
  const ordenados = [...no.filhos].sort(
    (a, b) => b[1].ocorrencias - a[1].ocorrencias || a[0].localeCompare(b[0], 'pt-BR')
  )
  return ordenados.slice(0, ramos).map(([palavra, filho]) => {
    let texto = palavra
    let atual = filho
    while (atual.filhos.size === 1) {
      const [proxima, neto] = [...atual.filhos][0]
      // só junta se todo contexto que passa por aqui segue pelo mesmo caminho
      if (neto.ocorrencias !== atual.ocorrencias) break
      texto = antes ? `${proxima} ${texto}` : `${texto} ${proxima}`
      atual = neto
    }
    const filhos = ramificar(atual, ramos, antes)
    const mostrados = filhos.reduce((s, f) => s + f.ocorrencias, 0)
    const seguem = [...atual.filhos.values()].reduce((s, f) => s + f.ocorrencias, 0)
    return { texto, ocorrencias: atual.ocorrencias, filhos, ocultos: seguem - mostrados }
  })
}

/** Posições (índice da primeira palavra) onde o termo aparece na unidade. */
function ocorrenciasDoTermo(
  tokens: TokenPreparado[],
  chaves: string[]
): number[] {
  const achados: number[] = []
  for (let i = 0; i + chaves.length <= tokens.length; i++) {
    let igual = true
    for (let k = 0; k < chaves.length; k++) {
      if (tokens[i + k].chave !== chaves[k]) {
        igual = false
        break
      }
      // a expressão buscada não atravessa fim de frase
      if (k < chaves.length - 1 && tokens[i + k].pausa === 2) {
        igual = false
        break
      }
    }
    if (igual) achados.push(i)
  }
  return achados
}

const CONTEXTO_EM_LETRAS = 80

function umaLinha(texto: string): string {
  return texto.replace(/\s+/g, ' ')
}

function contexto(texto: string, inicio: number, fim: number, documentoNome: string): Contexto {
  let a = Math.max(0, inicio - CONTEXTO_EM_LETRAS)
  let b = Math.min(texto.length, fim + CONTEXTO_EM_LETRAS)
  // não corta palavra ao meio
  if (a > 0) {
    const espaco = texto.indexOf(' ', a)
    if (espaco !== -1 && espaco < inicio) a = espaco + 1
  }
  if (b < texto.length) {
    const espaco = texto.lastIndexOf(' ', b)
    if (espaco > fim) b = espaco
  }
  return {
    documentoNome,
    antes: (a > 0 ? '…' : '') + umaLinha(texto.slice(a, inicio)),
    termo: umaLinha(texto.slice(inicio, fim)),
    depois: umaLinha(texto.slice(fim, b)) + (b < texto.length ? '…' : '')
  }
}

export function arvoreDePalavras(
  corpus: CorpusPreparado,
  termo: string,
  opcoes: OpcoesDaArvore = {}
): ResultadoArvore {
  const profundidade = opcoes.profundidade ?? 6
  const ramos = opcoes.ramos ?? 8
  const limiteDeContextos = opcoes.contextos ?? 200

  const palavras = termoEmPalavras(termo)
  const chaves = palavras.map(corpus.chaveDe)
  const raizAntes = novoNo()
  const raizDepois = novoNo()
  const contextos: Contexto[] = []
  let ocorrencias = 0

  if (chaves.length > 0) {
    for (const u of corpus.unidades) {
      const t = u.tokens
      for (const i of ocorrenciasDoTermo(t, chaves)) {
        ocorrencias++
        const fim = i + chaves.length - 1

        // depois: até o fim da frase
        const seguintes: string[] = []
        if (t[fim].pausa !== 2) {
          for (let k = fim + 1; k < t.length && seguintes.length < profundidade; k++) {
            seguintes.push(t[k].forma)
            if (t[k].pausa === 2) break
          }
        }
        inserir(raizDepois, seguintes)

        // antes: da palavra vizinha para trás, até o começo da frase
        const anteriores: string[] = []
        for (let k = i - 1; k >= 0 && anteriores.length < profundidade; k--) {
          if (t[k].pausa === 2) break
          anteriores.push(t[k].forma)
        }
        inserir(raizAntes, anteriores)

        if (contextos.length < limiteDeContextos) {
          contextos.push(contexto(u.texto, t[i].inicio, t[fim].fim, u.documentoNome))
        }
      }
    }
  }

  const antes = ramificar(raizAntes, ramos, true)
  const depois = ramificar(raizDepois, ramos, false)
  return {
    tipo: 'arvore',
    termo: palavras.join(' '),
    ocorrencias,
    antes,
    depois,
    ocultosAntes: ocultosDaRaiz(raizAntes, antes),
    ocultosDepois: ocultosDaRaiz(raizDepois, depois),
    contextos
  }
}

function ocultosDaRaiz(raiz: NoDeContagem, mostrados: NoDaArvore[]): number {
  const total = [...raiz.filhos.values()].reduce((s, f) => s + f.ocorrencias, 0)
  return total - mostrados.reduce((s, f) => s + f.ocorrencias, 0)
}
