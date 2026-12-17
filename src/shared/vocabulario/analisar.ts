// Ponto de entrada das análises de vocabulário: recebe o texto já juntado do
// projeto e o pedido da tela, prepara o texto e roda a análise pedida. Roda
// numa thread separada do main (worker), para não segurar o app.

import { arvoreDePalavras } from './arvore'
import { associacoesDe } from './associacoes'
import { contarExpressoes, contarPalavras } from './frequencia'
import { preparar, type TokenPreparado } from './texto'
import type {
  AnaliseVocabulario,
  OpcoesDePreparo,
  PalavrasChaveDoDocumento,
  ResultadoVocabulario,
  UnidadeDeTexto
} from './tipos'
import { palavrasChave } from './yake'

/** Listas longas são cortadas aqui: a tela não mostra milhares de linhas. */
export const LIMITE_DA_LISTA = 3000

export function analisar(
  unidades: UnidadeDeTexto[],
  preparo: OpcoesDePreparo,
  analise: AnaliseVocabulario
): ResultadoVocabulario {
  const corpus = preparar(unidades, preparo)

  if (analise.tipo === 'arvore') return arvoreDePalavras(corpus, analise.termo)
  if (analise.tipo === 'associacoes') return associacoesDe(corpus, analise.termo)

  const { itens, estatisticas } = contarPalavras(corpus)

  // O YAKE é de um documento só: com a origem em trechos, os trechos de um
  // documento formam o documento dele, cada um como um bloco.
  const blocosPorDocumento = new Map<number, { nome: string; blocos: TokenPreparado[][] }>()
  for (const u of corpus.unidades) {
    const doc = blocosPorDocumento.get(u.documentoId) ?? { nome: u.documentoNome, blocos: [] }
    doc.blocos.push(u.tokens)
    blocosPorDocumento.set(u.documentoId, doc)
  }
  const chave: PalavrasChaveDoDocumento[] = [...blocosPorDocumento].map(([id, doc]) => ({
    documentoId: id,
    documentoNome: doc.nome,
    palavras: palavrasChave(doc.blocos, corpus.vazias)
  }))

  return {
    tipo: 'geral',
    estatisticas,
    frequencia: itens.slice(0, LIMITE_DA_LISTA),
    bigramas: contarExpressoes(corpus, 2).slice(0, LIMITE_DA_LISTA),
    trigramas: contarExpressoes(corpus, 3).slice(0, LIMITE_DA_LISTA),
    palavrasChave: chave
  }
}
