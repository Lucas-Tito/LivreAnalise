/**
 * Palavras vazias (stop words) em português: artigos, preposições, pronomes e
 * formas de ser, estar, ter e haver, que aparecem em todo texto e não dizem
 * nada sobre o assunto dele.
 *
 * A lista padrão é a do projeto Snowball, publicada em
 * https://snowballstem.org/algorithms/portuguese/stop.txt sob a licença BSD de
 * 3 cláusulas (Copyright (c) 2001, Dr Martin Porter; (c) 2004,2005, Richard
 * Boulton; (c) 2013, Yoshiki Shibukawa; (c) 2006-2025, Olly Betts). Está aqui
 * como foi publicada, inclusive o "tém" que ela traz. Quem pesquisa pode editar
 * a lista na tela de vocabulário.
 *
 * Palavras de uma letra só ("a", "é", "e") já ficam de fora pelo tamanho
 * mínimo, mesmo que alguém as tire desta lista.
 */
export const PALAVRAS_VAZIAS_PADRAO: readonly string[] = [
  'de', 'a', 'o', 'que', 'e', 'do', 'da', 'em', 'um', 'para', 'com', 'não', 'uma', 'os',
  'no', 'se', 'na', 'por', 'mais', 'as', 'dos', 'como', 'mas', 'ao', 'ele', 'das', 'à',
  'seu', 'sua', 'ou', 'quando', 'muito', 'nos', 'já', 'eu', 'também', 'só', 'pelo',
  'pela', 'até', 'isso', 'ela', 'entre', 'depois', 'sem', 'mesmo', 'aos', 'seus', 'quem',
  'nas', 'me', 'esse', 'eles', 'você', 'essa', 'num', 'nem', 'suas', 'meu', 'às', 'minha',
  'numa', 'pelos', 'elas', 'qual', 'nós', 'lhe', 'deles', 'essas', 'esses', 'pelas',
  'este', 'dele', 'tu', 'te', 'vocês', 'vos', 'lhes', 'meus', 'minhas', 'teu', 'tua',
  'teus', 'tuas', 'nosso', 'nossa', 'nossos', 'nossas', 'dela', 'delas', 'esta', 'estes',
  'estas', 'aquele', 'aquela', 'aqueles', 'aquelas', 'isto', 'aquilo', 'estou', 'está',
  'estamos', 'estão', 'estive', 'esteve', 'estivemos', 'estiveram', 'estava', 'estávamos',
  'estavam', 'estivera', 'estivéramos', 'esteja', 'estejamos', 'estejam', 'estivesse',
  'estivéssemos', 'estivessem', 'estiver', 'estivermos', 'estiverem', 'hei', 'há',
  'havemos', 'hão', 'houve', 'houvemos', 'houveram', 'houvera', 'houvéramos', 'haja',
  'hajamos', 'hajam', 'houvesse', 'houvéssemos', 'houvessem', 'houver', 'houvermos',
  'houverem', 'houverei', 'houverá', 'houveremos', 'houverão', 'houveria', 'houveríamos',
  'houveriam', 'sou', 'somos', 'são', 'era', 'éramos', 'eram', 'fui', 'foi', 'fomos',
  'foram', 'fora', 'fôramos', 'seja', 'sejamos', 'sejam', 'fosse', 'fôssemos', 'fossem',
  'for', 'formos', 'forem', 'serei', 'será', 'seremos', 'serão', 'seria', 'seríamos',
  'seriam', 'tenho', 'tem', 'temos', 'tém', 'tinha', 'tínhamos', 'tinham', 'tive', 'teve',
  'tivemos', 'tiveram', 'tivera', 'tivéramos', 'tenha', 'tenhamos', 'tenham', 'tivesse',
  'tivéssemos', 'tivessem', 'tiver', 'tivermos', 'tiverem', 'terei', 'terá', 'teremos',
  'terão', 'teria', 'teríamos', 'teriam'
]

/**
 * Lê a lista editada pela pessoa: uma palavra por linha (ou separadas por
 * vírgula ou espaço), em minúsculas, sem repetição. Linha que começa com "#"
 * é comentário.
 */
export function lerPalavrasVazias(texto: string): string[] {
  const vistas = new Set<string>()
  for (const linha of texto.split(/\r?\n/)) {
    if (linha.trim().startsWith('#')) continue
    for (const bruta of linha.split(/[\s,;]+/)) {
      const palavra = bruta.trim().toLocaleLowerCase('pt-BR')
      if (palavra) vistas.add(palavra)
    }
  }
  return [...vistas]
}
