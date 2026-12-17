// Tipos compartilhados pelas análises de vocabulário (#88): o pedido que a
// tela faz, o texto que o main junta do projeto e o resultado de cada análise.

/** De onde vem o texto analisado. */
export type OrigemVocabulario =
  | { tipo: 'documentos' }
  /** Só os trechos de texto marcados com algum dos códigos. */
  | { tipo: 'trechos'; codeIds: number[] }

/**
 * Um pedaço contínuo de texto: o documento inteiro ou um trecho codificado.
 * Segmento, expressão e contexto nunca atravessam de uma unidade para outra.
 */
export interface UnidadeDeTexto {
  documentoId: number
  documentoNome: string
  texto: string
}

export interface OpcoesDePreparo {
  /** Junta as formas da mesma palavra pela raiz do Snowball. */
  reduzir: boolean
  /** Deixa as palavras vazias fora das contagens. */
  removerVazias: boolean
  palavrasVazias: string[]
  /** Tamanho alvo do segmento, em palavras. */
  tamanhoDoSegmento: number
}

export const OPCOES_PADRAO: Omit<OpcoesDePreparo, 'palavrasVazias'> = {
  reduzir: true,
  removerVazias: true,
  tamanhoDoSegmento: 40
}

export type AnaliseVocabulario =
  /** Estatísticas, frequência, expressões, nuvem e palavras-chave de uma vez. */
  | { tipo: 'geral' }
  | { tipo: 'arvore'; termo: string }
  | { tipo: 'associacoes'; termo: string }

export interface PedidoVocabulario {
  origem: OrigemVocabulario
  preparo: OpcoesDePreparo
  analise: AnaliseVocabulario
}

/** Uma palavra (ou a raiz que junta várias formas) com as contagens dela. */
export interface ItemDeFrequencia {
  /** A raiz, ou a própria forma quando não se reduz. */
  chave: string
  /** A forma mais frequente do grupo, a que aparece na tela. */
  forma: string
  /** Todas as formas, da mais para a menos frequente. */
  formas: Array<{ forma: string; ocorrencias: number }>
  ocorrencias: number
  /** Em quantos documentos aparece. */
  documentos: number
}

export interface ItemDeExpressao {
  chave: string
  forma: string
  ocorrencias: number
  documentos: number
}

export interface EstatisticasDoTexto {
  documentos: number
  /** Documentos inteiros ou trechos, conforme a origem. */
  unidades: number
  segmentos: number
  /** Todas as palavras, inclusive as vazias. */
  palavras: number
  /** Palavras que entram nas contagens (sem as vazias, se for o caso). */
  palavrasContadas: number
  /** Formas (ou raízes) distintas entre as contadas. */
  distintas: number
  /** Formas (ou raízes) que aparecem uma vez só. */
  hapax: number
}

export interface PalavraChave {
  expressao: string
  /** Pontuação do YAKE: quanto menor, mais característica. */
  pontuacao: number
  ocorrencias: number
}

export interface PalavrasChaveDoDocumento {
  documentoId: number
  documentoNome: string
  palavras: PalavraChave[]
}

export interface ResultadoGeral {
  tipo: 'geral'
  estatisticas: EstatisticasDoTexto
  frequencia: ItemDeFrequencia[]
  bigramas: ItemDeExpressao[]
  trigramas: ItemDeExpressao[]
  palavrasChave: PalavrasChaveDoDocumento[]
}

export interface NoDaArvore {
  /** Uma palavra, ou várias quando o ramo segue sem se dividir. */
  texto: string
  ocorrencias: number
  filhos: NoDaArvore[]
  /** Contextos que ficaram de fora por excederem o número de ramos. */
  ocultos: number
}

export interface Contexto {
  documentoNome: string
  antes: string
  termo: string
  depois: string
}

export interface ResultadoArvore {
  tipo: 'arvore'
  termo: string
  ocorrencias: number
  /** O que vem antes, lido da palavra para trás. */
  antes: NoDaArvore[]
  /** O que vem depois. */
  depois: NoDaArvore[]
  /** Contextos de cada lado que não couberam nos ramos mostrados. */
  ocultosAntes: number
  ocultosDepois: number
  /** Os contextos são cortados neste número; `ocorrencias` traz o total. */
  contextos: Contexto[]
}

export interface Associacao {
  chave: string
  forma: string
  /** Segmentos em que as duas aparecem. */
  juntas: number
  /** Segmentos em que a palavra associada aparece. */
  segmentosDaPalavra: number
  /** Fração dos segmentos do termo que trazem a palavra. */
  proporcao: number
  /** Qui-quadrado da tabela 2x2 de presença nos segmentos. */
  quiQuadrado: number
}

export interface ResultadoAssociacoes {
  tipo: 'associacoes'
  termo: string
  /** Segmentos em que o termo aparece. */
  segmentosDoTermo: number
  segmentos: number
  associacoes: Associacao[]
}

export type ResultadoVocabulario = ResultadoGeral | ResultadoArvore | ResultadoAssociacoes
