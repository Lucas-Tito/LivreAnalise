import { describe, expect, it } from 'vitest'
import {
  preparar,
  segmentar,
  tokenizar,
  unidadesDosTrechos
} from '../src/shared/vocabulario/texto'
import { lerPalavrasVazias, PALAVRAS_VAZIAS_PADRAO } from '../src/shared/vocabulario/palavrasVazias'
import type { OpcoesDePreparo } from '../src/shared/vocabulario/tipos'
import type { Coding } from '../src/shared/types'

const OPCOES: OpcoesDePreparo = {
  reduzir: false,
  removerVazias: true,
  palavrasVazias: [...PALAVRAS_VAZIAS_PADRAO],
  tamanhoDoSegmento: 40
}

function unidade(texto: string, documentoId = 1) {
  return { documentoId, documentoNome: `Doc ${documentoId}`, texto }
}

describe('tokenizar', () => {
  it('põe em minúsculas, tira a pontuação e preserva os acentos', () => {
    const t = tokenizar('A Educação, hoje: AÇÃO!')
    expect(t.map((x) => x.forma)).toEqual(['a', 'educação', 'hoje', 'ação'])
    expect(t.map((x) => x.original)).toEqual(['A', 'Educação', 'hoje', 'AÇÃO'])
  })

  it('guarda a posição de cada palavra no texto', () => {
    const texto = 'O guarda-chuva  ficou'
    const t = tokenizar(texto)
    expect(t.map((x) => texto.slice(x.inicio, x.fim))).toEqual(['O', 'guarda-chuva', 'ficou'])
  })

  it('mantém hífen e apóstrofo no meio da palavra', () => {
    expect(tokenizar("copo d'água, bem-te-vi").map((x) => x.forma)).toEqual([
      'copo',
      "d'água",
      'bem-te-vi'
    ])
  })

  it('marca a pausa entre uma palavra e a seguinte', () => {
    const t = tokenizar('eu acho, sabe. Depois\nvoltei\n\nfim')
    expect(t.map((x) => [x.forma, x.pausa])).toEqual([
      ['eu', 0],
      ['acho', 1],
      ['sabe', 2],
      // quebra de linha simples (fim de linha de PDF) não é fim de frase
      ['depois', 0],
      // linha em branco é
      ['voltei', 2],
      ['fim', 2]
    ])
  })
})

describe('segmentar', () => {
  const palavras = (n: number, pontoA: number[] = []): ReturnType<typeof tokenizar> =>
    tokenizar(
      Array.from({ length: n }, (_, i) => `p${i}${pontoA.includes(i) ? '.' : ''}`).join(' ')
    )

  it('fecha o segmento no primeiro fim de frase depois do tamanho', () => {
    const t = palavras(100, [44, 90])
    expect(segmentar(t, 40)).toEqual([
      [0, 45],
      [45, 91],
      [91, 100]
    ])
  })

  it('corta a frase longa demais em uma vez e meia o tamanho', () => {
    const t = palavras(130)
    expect(segmentar(t, 40)).toEqual([
      [0, 60],
      [60, 120],
      [120, 130]
    ])
  })

  it('texto vazio não tem segmento', () => {
    expect(segmentar([], 40)).toEqual([])
  })
})

describe('preparar', () => {
  it('tira das contagens as palavras vazias, os números e as de uma letra', () => {
    const corpus = preparar([unidade('Eu fui à escola em 2020 e a escola é boa')], OPCOES)
    const contadas = corpus.unidades[0].tokens.filter((t) => t.conta).map((t) => t.forma)
    expect(contadas).toEqual(['escola', 'escola', 'boa'])
    expect(corpus.unidades[0].tokens.find((t) => t.forma === '2020')?.numero).toBe(true)
  })

  it('com as vazias mantidas, só número e letra solta ficam de fora', () => {
    const corpus = preparar([unidade('Eu fui à escola em 2020')], { ...OPCOES, removerVazias: false })
    expect(corpus.unidades[0].tokens.filter((t) => t.conta).map((t) => t.forma)).toEqual([
      'eu',
      'fui',
      'escola',
      'em'
    ])
  })

  it('usa a lista de vazias editada', () => {
    const corpus = preparar([unidade('nosso entrevistador perguntou')], {
      ...OPCOES,
      palavrasVazias: ['Entrevistador']
    })
    // "nosso" é da lista padrão, que deixou de valer
    expect(corpus.unidades[0].tokens.filter((t) => t.conta).map((t) => t.forma)).toEqual([
      'nosso',
      'perguntou'
    ])
  })

  it('reduz as formas a uma chave comum quando pedido', () => {
    const corpus = preparar([unidade('trabalhadores trabalhando')], { ...OPCOES, reduzir: true })
    const [a, b] = corpus.unidades[0].tokens
    expect(a.chave).toBe('trabalh')
    expect(b.chave).toBe('trabalh')
    expect(a.forma).toBe('trabalhadores')
  })

  it('segmenta cada unidade por si, sem juntar textos diferentes', () => {
    const corpus = preparar([unidade('um texto curto'), unidade('', 2), unidade('outro texto', 3)], OPCOES)
    expect(corpus.unidades).toHaveLength(2)
    expect(corpus.segmentos).toEqual([
      { unidade: 0, inicio: 0, fim: 3 },
      { unidade: 1, inicio: 0, fim: 2 }
    ])
  })
})

describe('unidadesDosTrechos', () => {
  const doc = { id: 7, name: 'Entrevista', plainText: 'abcdefghijklmnopqrstuvwxyz' }
  const coding = (id: number, codeId: number, start: number, end: number, area = false): Coding => ({
    id,
    guid: `g${id}`,
    documentId: 7,
    codeId,
    startPos: start,
    endPos: end,
    area: area ? { page: 0, x1: 0, y1: 0, x2: 1, y2: 1 } : null,
    createdAt: ''
  })

  it('pega só os trechos dos códigos escolhidos e junta os sobrepostos', () => {
    const codings = [
      coding(1, 1, 0, 3),
      coding(2, 2, 2, 5),
      coding(3, 3, 10, 12),
      coding(4, 1, 20, 22)
    ]
    expect(unidadesDosTrechos(doc, codings, new Set([1, 2])).map((u) => u.texto)).toEqual([
      'abcde',
      'uv'
    ])
  })

  it('deixa de fora a citação por área e a de outro documento', () => {
    const codings = [coding(1, 1, 0, 0, true), { ...coding(2, 1, 0, 4), documentId: 8 }]
    expect(unidadesDosTrechos(doc, codings, new Set([1]))).toEqual([])
  })
})

describe('palavras vazias', () => {
  it('a lista padrão é a do Snowball', () => {
    expect(PALAVRAS_VAZIAS_PADRAO).toHaveLength(203)
    expect(PALAVRAS_VAZIAS_PADRAO).toContain('não')
    expect(new Set(PALAVRAS_VAZIAS_PADRAO).size).toBe(PALAVRAS_VAZIAS_PADRAO.length)
  })

  it('lê a lista editada: uma por linha, comentário com #, sem repetição', () => {
    expect(lerPalavrasVazias('# minhas\nNé\ntipo, assim\n\nné')).toEqual(['né', 'tipo', 'assim'])
  })
})
