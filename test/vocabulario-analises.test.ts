import { describe, expect, it } from 'vitest'
import { preparar } from '../src/shared/vocabulario/texto'
import { contarExpressoes, contarPalavras } from '../src/shared/vocabulario/frequencia'
import { arvoreDePalavras } from '../src/shared/vocabulario/arvore'
import { associacoesDe, quiQuadrado } from '../src/shared/vocabulario/associacoes'
import { distanciaDeEdicao, palavrasChave } from '../src/shared/vocabulario/yake'
import { posicionarNuvem, tamanhoDaFonte } from '../src/shared/vocabulario/nuvem'
import { analisar } from '../src/shared/vocabulario/analisar'
import { PALAVRAS_VAZIAS_PADRAO } from '../src/shared/vocabulario/palavrasVazias'
import type { OpcoesDePreparo, UnidadeDeTexto } from '../src/shared/vocabulario/tipos'

const OPCOES: OpcoesDePreparo = {
  reduzir: false,
  removerVazias: true,
  palavrasVazias: [...PALAVRAS_VAZIAS_PADRAO],
  tamanhoDoSegmento: 40
}

function unidade(texto: string, documentoId = 1): UnidadeDeTexto {
  return { documentoId, documentoNome: `Doc ${documentoId}`, texto }
}

describe('contarPalavras', () => {
  it('conta ocorrências e documentos e mostra a forma mais frequente', () => {
    const corpus = preparar(
      [unidade('Trabalho e trabalho. O trabalhador trabalha.'), unidade('Trabalhadores!', 2)],
      { ...OPCOES, reduzir: true }
    )
    const { itens, estatisticas } = contarPalavras(corpus)
    expect(itens).toHaveLength(1)
    expect(itens[0]).toMatchObject({ chave: 'trabalh', forma: 'trabalho', ocorrencias: 5, documentos: 2 })
    expect(itens[0].formas[0]).toEqual({ forma: 'trabalho', ocorrencias: 2 })
    expect(estatisticas).toMatchObject({
      documentos: 2,
      unidades: 2,
      palavras: 7,
      palavrasContadas: 5,
      distintas: 1,
      hapax: 0
    })
  })

  it('sem redução, cada forma é uma palavra', () => {
    const { itens } = contarPalavras(preparar([unidade('casa casas casa')], OPCOES))
    expect(itens.map((i) => [i.forma, i.ocorrencias])).toEqual([
      ['casa', 2],
      ['casas', 1]
    ])
  })
})

describe('contarExpressoes', () => {
  const texto =
    'Falta de recursos na escola. A falta de recursos atrapalha. ' +
    'Recursos humanos, recursos humanos e falta de recursos.'

  it('conta bigramas sem atravessar pontuação nem começar em palavra vazia', () => {
    const bigramas = contarExpressoes(preparar([unidade(texto)], OPCOES), 2)
    expect(bigramas.map((b) => [b.forma, b.ocorrencias])).toEqual([['recursos humanos', 2]])
  })

  it('trigramas aceitam palavra vazia no meio', () => {
    const trigramas = contarExpressoes(preparar([unidade(texto)], OPCOES), 3)
    expect(trigramas.map((b) => [b.forma, b.ocorrencias])).toEqual([['falta de recursos', 3]])
  })

  it('número quebra a expressão', () => {
    const bigramas = contarExpressoes(preparar([unidade('nota 10 alta, nota 10 alta')], OPCOES), 2)
    expect(bigramas).toEqual([])
  })

  it('não junta palavras de unidades diferentes', () => {
    const corpus = preparar([unidade('escola pública'), unidade('escola pública', 2)], OPCOES)
    expect(contarExpressoes(corpus, 2)[0]).toMatchObject({ ocorrencias: 2, documentos: 2 })
    const separadas = preparar([unidade('escola'), unidade('pública')], OPCOES)
    expect(contarExpressoes(separadas, 2, 1)).toEqual([])
  })
})

describe('arvoreDePalavras', () => {
  const corpus = preparar(
    [
      unidade(
        'Eu acho que sim. Eu acho que não. Ela acho que talvez. ' +
          'Então eu acho importante estudar.'
      )
    ],
    OPCOES
  )

  it('agrupa o que vem depois e junta o ramo que não se divide', () => {
    const r = arvoreDePalavras(corpus, 'acho')
    expect(r.ocorrencias).toBe(4)
    expect(r.depois).toEqual([
      {
        texto: 'que',
        ocorrencias: 3,
        ocultos: 0,
        filhos: [
          { texto: 'não', ocorrencias: 1, filhos: [], ocultos: 0 },
          { texto: 'sim', ocorrencias: 1, filhos: [], ocultos: 0 },
          { texto: 'talvez', ocorrencias: 1, filhos: [], ocultos: 0 }
        ]
      },
      { texto: 'importante estudar', ocorrencias: 1, filhos: [], ocultos: 0 }
    ])
  })

  it('o lado de antes para no começo da frase e fica em ordem de leitura', () => {
    const r = arvoreDePalavras(corpus, 'acho')
    expect(r.antes).toEqual([
      {
        texto: 'eu',
        ocorrencias: 3,
        ocultos: 0,
        filhos: [{ texto: 'então', ocorrencias: 1, filhos: [], ocultos: 0 }]
      },
      { texto: 'ela', ocorrencias: 1, filhos: [], ocultos: 0 }
    ])
  })

  it('aceita expressão e devolve os contextos com o texto original', () => {
    const r = arvoreDePalavras(corpus, 'Eu acho')
    expect(r.termo).toBe('eu acho')
    expect(r.ocorrencias).toBe(3)
    expect(r.contextos[0]).toEqual({
      documentoNome: 'Doc 1',
      antes: '',
      termo: 'Eu acho',
      depois: ' que sim. Eu acho que não. Ela acho que talvez. Então eu acho importante…'
    })
  })

  it('corta os ramos e conta os que ficaram de fora', () => {
    const r = arvoreDePalavras(corpus, 'acho', { ramos: 1 })
    expect(r.depois).toHaveLength(1)
    expect(r.ocultosDepois).toBe(1)
    expect(r.depois[0].ocultos).toBe(2)
  })

  it('com redução, acha as outras formas da palavra', () => {
    const reduzido = preparar([unidade('Os trabalhadores chegaram. Estava trabalhando cedo.')], {
      ...OPCOES,
      reduzir: true
    })
    expect(arvoreDePalavras(reduzido, 'trabalhadores').ocorrencias).toBe(2)
  })
})

describe('associacoesDe', () => {
  it('qui-quadrado da tabela 2x2', () => {
    expect(quiQuadrado(10, 0, 0, 10)).toBe(20)
    expect(quiQuadrado(5, 5, 5, 5)).toBe(0)
  })

  it('lista as palavras que dividem segmento com o termo, só as positivas', () => {
    // segmentos de 2 palavras: cada frase é um segmento
    const corpus = preparar(
      [
        unidade(
          'escola merenda. escola merenda. escola merenda. escola professor. ' +
            'professor salário. professor salário. merenda cozinha. professor salário.'
        )
      ],
      { ...OPCOES, tamanhoDoSegmento: 2 }
    )
    const r = associacoesDe(corpus, 'escola', { minimo: 1 })
    expect(r.segmentos).toBe(8)
    expect(r.segmentosDoTermo).toBe(4)
    expect(r.associacoes.map((a) => a.forma)).toEqual(['merenda'])
    expect(r.associacoes[0]).toMatchObject({ juntas: 3, segmentosDaPalavra: 4, proporcao: 0.75 })
    expect(r.associacoes[0].quiQuadrado).toBeCloseTo(2, 5)
  })

  it('termo que não aparece não tem associação', () => {
    const corpus = preparar([unidade('escola merenda')], OPCOES)
    expect(associacoesDe(corpus, 'hospital')).toMatchObject({ segmentosDoTermo: 0, associacoes: [] })
  })
})

describe('palavrasChave (YAKE)', () => {
  const texto =
    'A Universidade Federal do Ceará abriu inscrições para o programa de residência médica. ' +
    'O programa de residência médica tem vagas em Fortaleza. ' +
    'As inscrições vão até sexta e os candidatos fazem prova. ' +
    'Segundo a Universidade Federal do Ceará, o programa de residência médica é gratuito. ' +
    'Os candidatos aprovados começam em março.'

  function chaves(t: string) {
    const corpus = preparar([unidade(t)], OPCOES)
    return palavrasChave([corpus.unidades[0].tokens], corpus.vazias, { limite: 10 })
  }

  it('põe a expressão repetida e característica entre as primeiras', () => {
    const r = chaves(texto)
    const top = r.slice(0, 5).map((k) => k.expressao)
    expect(top).toContain('residência médica')
    // pontuação crescente: a menor é a mais característica
    for (let i = 1; i < r.length; i++) expect(r[i].pontuacao).toBeGreaterThanOrEqual(r[i - 1].pontuacao)
  })

  it('nenhuma expressão começa ou termina em palavra vazia nem tem mais de três palavras', () => {
    for (const k of chaves(texto)) {
      const palavras = k.expressao.split(' ')
      expect(palavras.length).toBeLessThanOrEqual(3)
      expect(PALAVRAS_VAZIAS_PADRAO).not.toContain(palavras[0])
      expect(PALAVRAS_VAZIAS_PADRAO).not.toContain(palavras[palavras.length - 1])
    }
  })

  it('não repete a mesma expressão no plural', () => {
    const r = chaves('Os candidatos fizeram prova. O candidato passou. Candidatos e candidato.')
    const formas = r.map((k) => k.expressao)
    expect(formas.filter((f) => f === 'candidato' || f === 'candidatos')).toHaveLength(1)
  })

  it('texto só de palavras vazias não tem palavra-chave', () => {
    expect(chaves('de que o a e')).toEqual([])
  })

  it('distância de edição', () => {
    expect(distanciaDeEdicao('casa', 'casas')).toBe(1)
    expect(distanciaDeEdicao('', 'abc')).toBe(3)
    expect(distanciaDeEdicao('gato', 'pato')).toBe(1)
  })
})

describe('nuvem', () => {
  const medir = (texto: string, tamanho: number) => ({ largura: texto.length * tamanho * 0.6, altura: tamanho })

  it('tamanho da fonte entre o mínimo e o máximo', () => {
    expect(tamanhoDaFonte(100, 1, 100, 10, 50)).toBe(50)
    expect(tamanhoDaFonte(1, 1, 100, 10, 50)).toBe(10)
    expect(tamanhoDaFonte(5, 5, 5, 10, 50)).toBe(50)
  })

  it('posiciona sem sobreposição e dentro da área', () => {
    const palavras = Array.from({ length: 60 }, (_, i) => ({ texto: `pal${i}`, peso: 60 - i }))
    const postas = posicionarNuvem(palavras, { largura: 800, altura: 450, medir })
    expect(postas.length).toBeGreaterThan(40)
    expect(postas[0].texto).toBe('pal0')
    for (const p of postas) {
      expect(p.x - p.largura / 2).toBeGreaterThanOrEqual(0)
      expect(p.y - p.altura / 2).toBeGreaterThanOrEqual(0)
      expect(p.x + p.largura / 2).toBeLessThanOrEqual(800)
      expect(p.y + p.altura / 2).toBeLessThanOrEqual(450)
    }
    for (let i = 0; i < postas.length; i++) {
      for (let j = i + 1; j < postas.length; j++) {
        const a = postas[i]
        const b = postas[j]
        const sobrepoe =
          Math.abs(a.x - b.x) < (a.largura + b.largura) / 2 &&
          Math.abs(a.y - b.y) < (a.altura + b.altura) / 2
        expect(sobrepoe).toBe(false)
      }
    }
  })

  it('é determinística', () => {
    const palavras = [
      { texto: 'escola', peso: 10 },
      { texto: 'merenda', peso: 4 }
    ]
    const opcoes = { largura: 400, altura: 300, medir }
    expect(posicionarNuvem(palavras, opcoes)).toEqual(posicionarNuvem(palavras, opcoes))
  })
})

describe('analisar', () => {
  it('a análise geral traz estatísticas, listas e palavras-chave por documento', () => {
    const r = analisar(
      [unidade('Escola pública e escola pública.'), unidade('Merenda na escola pública.', 2)],
      OPCOES,
      { tipo: 'geral' }
    )
    if (r.tipo !== 'geral') throw new Error('tipo errado')
    expect(r.frequencia[0]).toMatchObject({ forma: 'escola', ocorrencias: 3 })
    expect(r.bigramas[0]).toMatchObject({ forma: 'escola pública', ocorrencias: 3, documentos: 2 })
    expect(r.palavrasChave.map((p) => p.documentoNome)).toEqual(['Doc 1', 'Doc 2'])
  })
})
