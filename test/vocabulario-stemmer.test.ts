import { describe, expect, it } from 'vitest'
import { reduzir } from '../src/shared/vocabulario/stemmer'

// Pares tirados da amostra oficial do Snowball (snowball-data/portuguese,
// voc.txt e output.txt). A implementação foi conferida contra as 32 mil
// palavras da amostra inteira; aqui fica uma de cada regra.
const CASOS: Array<[string, string]> = [
  // passo 1, sufixos apagados em R2
  ['maravilhoso', 'maravilh'],
  ['jornalista', 'jornal'],
  ['comunismo', 'comun'],
  ['movimento', 'moviment'],
  ['trabalhadores', 'trabalh'],
  ['importância', 'import'],
  ['ambulante', 'ambul'],
  ['amável', 'amável'],
  // -logia vira -log, -ução vira -u, -ência vira -ente
  ['biologia', 'biolog'],
  ['evolução', 'evolu'],
  ['frequência', 'frequênc'],
  // -amente e -mente
  ['rapidamente', 'rapid'],
  ['naturalmente', 'natural'],
  ['tranquilamente', 'tranquil'],
  ['felizmente', 'feliz'],
  // -idade, com -abil e -ic antes
  ['felicidade', 'felic'],
  ['possibilidade', 'possibil'],
  ['ansiedade', 'ansiedad'],
  // -ivo, -ivas
  ['criativo', 'criativ'],
  // -eira
  ['brasileira', 'brasileir'],
  ['brasileiras', 'brasileir'],
  // passo 2, verbos
  ['trabalhando', 'trabalh'],
  ['acharam', 'achar'],
  ['achei', 'ache'],
  ['aconteceria', 'acontec'],
  // passo 4, vogal residual
  ['antigo', 'antig'],
  ['digo', 'dig'],
  ['pequenininho', 'pequenininh'],
  // passo 5, e final e cedilha
  ['cansaço', 'cansac'],
  // ã e õ voltam no fim
  ['nação', 'naçã'],
  ['nações', 'naçõ'],
  ['corações', 'coraçõ'],
  ['alemães', 'alemã'],
  ['construções', 'construçõ'],
  // da página do algoritmo
  ['boataria', 'boat'],
  ['bobagem', 'bobag'],
  ['bobalhões', 'bobalhõ'],
  ['bóia', 'bói'],
  ['quilométricas', 'quilométr'],
  ['quintessência', 'quintessent'],
  ['quintuplicou', 'quintuplic']
]

describe('reduzir (Snowball português)', () => {
  it.each(CASOS)('%s → %s', (palavra, raiz) => {
    expect(reduzir(palavra)).toBe(raiz)
  })

  it('não mexe em palavra curta demais para ter região', () => {
    expect(reduzir('pé')).toBe('pé')
    expect(reduzir('a')).toBe('a')
    expect(reduzir('')).toBe('')
  })

  it('junta formas da mesma palavra', () => {
    expect(reduzir('trabalhadores')).toBe(reduzir('trabalhando'))
    expect(reduzir('brasileira')).toBe(reduzir('brasileiras'))
  })
})
