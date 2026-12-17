import { describe, expect, it } from 'vitest'
import {
  compararProjetos,
  medirTabela,
  tabelaDoDocumento,
  trechosDivergentes,
  unirIntervalos,
  type ProjetoParaComparar
} from '@shared/concordancia'

const i = (inicio: number, fim: number): { inicio: number; fim: number } => ({ inicio, fim })

describe('medirTabela (concordância e kappa de Cohen)', () => {
  it('exemplo de livro: 20 ambos, 5 só A, 10 só B, 15 nenhum', () => {
    // po = 35/50 = 0,7; pA = 25/50 = 0,5; pB = 30/50 = 0,6
    // pe = 0,5·0,6 + 0,5·0,4 = 0,5; kappa = (0,7 − 0,5)/(1 − 0,5) = 0,4
    const m = medirTabela({ ambos: 20, soA: 5, soB: 10, nenhum: 15 })
    expect(m.total).toBe(50)
    expect(m.concordancia).toBeCloseTo(0.7, 10)
    expect(m.kappa).toBeCloseTo(0.4, 10)
  })

  it('sobreposição parcial num texto de 10: kappa 1/6', () => {
    // A marca 0-4, B marca 2-6: ambos 2, só A 2, só B 2, nenhum 4
    // po = 0,6; pA = pB = 0,4; pe = 0,16 + 0,36 = 0,52; kappa = 0,08/0,48
    const m = medirTabela({ ambos: 2, soA: 2, soB: 2, nenhum: 4 })
    expect(m.concordancia).toBeCloseTo(0.6, 10)
    expect(m.kappa).toBeCloseTo(1 / 6, 10)
  })

  it('concordância total dá kappa 1', () => {
    const m = medirTabela({ ambos: 5, soA: 0, soB: 0, nenhum: 5 })
    expect(m.concordancia).toBe(1)
    expect(m.kappa).toBeCloseTo(1, 10)
  })

  it('discordância total, metade cada um, dá kappa −1', () => {
    // po = 0; pA = pB = 0,5; pe = 0,5; kappa = −0,5/0,5
    const m = medirTabela({ ambos: 0, soA: 5, soB: 5, nenhum: 0 })
    expect(m.concordancia).toBe(0)
    expect(m.kappa).toBeCloseTo(-1, 10)
  })

  it('kappa fica indefinido quando o acaso explica tudo', () => {
    expect(medirTabela({ ambos: 0, soA: 0, soB: 0, nenhum: 10 }).kappa).toBeNull()
    expect(medirTabela({ ambos: 10, soA: 0, soB: 0, nenhum: 0 }).kappa).toBeNull()
    const vazia = medirTabela({ ambos: 0, soA: 0, soB: 0, nenhum: 0 })
    expect(vazia.concordancia).toBeNull()
    expect(vazia.kappa).toBeNull()
  })
})

describe('unirIntervalos', () => {
  it('une sobrepostos e encostados, corta no texto e descarta vazios', () => {
    expect(unirIntervalos([i(5, 8), i(0, 3), i(3, 4), i(7, 12), i(20, 30), i(9, 9)], 25)).toEqual([
      i(0, 4),
      i(5, 12),
      i(20, 25)
    ])
  })
})

describe('tabelaDoDocumento', () => {
  it('conta caractere por caractere', () => {
    expect(tabelaDoDocumento(10, [i(0, 4)], [i(2, 6)])).toEqual({ ambos: 2, soA: 2, soB: 2, nenhum: 4 })
    expect(tabelaDoDocumento(20, [i(0, 5), i(10, 15)], [i(3, 12)])).toEqual({
      ambos: 4,
      soA: 6,
      soB: 5,
      nenhum: 5
    })
  })
})

describe('trechosDivergentes', () => {
  it('trecho que só um marcou', () => {
    expect(trechosDivergentes([i(0, 4)], [])).toEqual([
      { tipo: 'so-a', inicio: 0, fim: 4, partes: [{ inicio: 0, fim: 4, quem: 'a' }] }
    ])
    expect(trechosDivergentes([], [i(2, 6)])).toEqual([
      { tipo: 'so-b', inicio: 2, fim: 6, partes: [{ inicio: 2, fim: 6, quem: 'b' }] }
    ])
  })

  it('o mesmo trecho nos dois não é divergência', () => {
    expect(trechosDivergentes([i(0, 4)], [i(0, 4)])).toEqual([])
  })

  it('extensões diferentes viram um trecho só, com as partes de cada um', () => {
    expect(trechosDivergentes([i(0, 6)], [i(3, 10)])).toEqual([
      {
        tipo: 'extensao',
        inicio: 0,
        fim: 10,
        partes: [
          { inicio: 0, fim: 3, quem: 'a' },
          { inicio: 3, fim: 6, quem: 'ambos' },
          { inicio: 6, fim: 10, quem: 'b' }
        ]
      }
    ])
    // um trecho de B dentro de um de A
    expect(trechosDivergentes([i(0, 10)], [i(4, 6)])[0].partes.map((p) => p.quem)).toEqual([
      'a',
      'ambos',
      'a'
    ])
  })

  it('trechos que só se encostam são divergências separadas', () => {
    expect(trechosDivergentes([i(0, 5)], [i(5, 9)]).map((t) => t.tipo)).toEqual(['so-a', 'so-b'])
  })

  it('dois trechos de A cobertos por um de B formam um bloco', () => {
    const [t, ...resto] = trechosDivergentes([i(0, 3), i(5, 8)], [i(0, 8)])
    expect(resto).toEqual([])
    expect(t.tipo).toBe('extensao')
    expect(t.partes).toEqual([
      { inicio: 0, fim: 3, quem: 'ambos' },
      { inicio: 3, fim: 5, quem: 'b' },
      { inicio: 5, fim: 8, quem: 'ambos' }
    ])
  })
})

describe('compararProjetos', () => {
  const texto = 'abcdefghij'
  const base = (): ProjetoParaComparar => ({
    documentos: [
      { guid: 'D1', id: 1, nome: 'Entrevista 1', texto },
      { guid: 'D2', id: 2, nome: 'Entrevista 2', texto: 'outro texto' }
    ],
    codigos: [
      { guid: 'X', nome: 'Medo', cor: '#f00' },
      { guid: 'Y', nome: 'Raiva', cor: '#0f0' },
      { guid: 'Z', nome: 'Nunca usado', cor: '#00f' }
    ],
    codificacoes: []
  })

  it('casa por guid, mede por código e soma as tabelas no total', () => {
    const a = base()
    const b = base()
    a.codificacoes = [
      { documentoGuid: 'D1', codigoGuid: 'X', inicio: 0, fim: 4, area: false },
      { documentoGuid: 'D1', codigoGuid: 'Y', inicio: 0, fim: 5, area: false }
    ]
    b.codificacoes = [
      { documentoGuid: 'D1', codigoGuid: 'X', inicio: 2, fim: 6, area: false },
      { documentoGuid: 'D1', codigoGuid: 'Y', inicio: 0, fim: 5, area: false }
    ]
    // o colega renomeou o código: o guid é o mesmo, e vale o nome deste lado
    b.codigos[0] = { ...b.codigos[0], nome: 'Medo (renomeado)' }
    const r = compararProjetos(a, b)

    expect(r.documentosComparados).toBe(2)
    expect(r.porCodigo.map((p) => p.codigo.nome)).toEqual(['Medo', 'Raiva'])
    // Medo nos dois documentos: D1 dá 2/2/2/4, D2 (11 caracteres) só "nenhum"
    const medo = r.porCodigo[0]
    expect(medo.medida).toMatchObject({ ambos: 2, soA: 2, soB: 2, nenhum: 4 + 11 })
    expect(medo.divergencias).toBe(1)
    expect(r.porCodigo[1].medida.kappa).toBeCloseTo(1, 10)
    expect(r.porCodigo[1].divergencias).toBe(0)

    // total = Medo + Raiva: ambos 7, só A 2, só B 2, nenhum 15 + 16 = 31 (N 42)
    // po = 38/42; pA = pB = 9/42; pe = (9/42)² + (33/42)²
    const po = 38 / 42
    const pe = (9 / 42) ** 2 + (33 / 42) ** 2
    expect(r.total).toMatchObject({ ambos: 7, soA: 2, soB: 2, nenhum: 31, total: 42 })
    expect(r.total.concordancia).toBeCloseTo(po, 10)
    expect(r.total.kappa).toBeCloseTo((po - pe) / (1 - pe), 10)

    expect(r.divergencias).toHaveLength(1)
    expect(r.divergencias[0]).toMatchObject({
      tipo: 'extensao',
      documentoId: 1,
      documentoNome: 'Entrevista 1',
      codigoNome: 'Medo',
      inicio: 0,
      fim: 6,
      partes: [
        { quem: 'a', texto: 'ab' },
        { quem: 'ambos', texto: 'cd' },
        { quem: 'b', texto: 'ef' }
      ]
    })
  })

  it('lista o que não tem par, pula texto editado e conta as áreas ignoradas', () => {
    const a = base()
    const b = base()
    a.documentos.push({ guid: 'SO-A', id: 3, nome: 'Só aqui', texto: 'x' })
    b.documentos.push({ guid: 'SO-B', id: -1, nome: 'Só lá', texto: 'y' })
    b.documentos[1] = { ...b.documentos[1], texto: 'outro texto, editado' }
    b.codigos.push({ guid: 'NOVO', nome: 'Criado pelo colega', cor: '#000' })
    a.codificacoes = [
      { documentoGuid: 'D1', codigoGuid: 'X', inicio: 0, fim: 2, area: false },
      { documentoGuid: 'D1', codigoGuid: 'X', inicio: 3, fim: 3, area: true },
      // no documento editado: não conta nem como área nem como divergência
      { documentoGuid: 'D2', codigoGuid: 'X', inicio: 0, fim: 5, area: false },
      { documentoGuid: 'D2', codigoGuid: 'X', inicio: 1, fim: 1, area: true }
    ]
    b.codificacoes = [
      { documentoGuid: 'D1', codigoGuid: 'NOVO', inicio: 0, fim: 2, area: false },
      { documentoGuid: 'D1', codigoGuid: 'Y', inicio: 4, fim: 4, area: true },
      { documentoGuid: 'D1', codigoGuid: 'Y', inicio: 5, fim: 5, area: true }
    ]
    const r = compararProjetos(a, b)

    expect(r.documentosComparados).toBe(1)
    expect(r.documentosComTextoDiferente).toEqual(['Entrevista 2'])
    expect(r.documentosSemPar).toEqual([
      { nome: 'Só aqui', lado: 'a' },
      { nome: 'Só lá', lado: 'b' }
    ])
    expect(r.codigosSemPar).toEqual([{ nome: 'Criado pelo colega', lado: 'b' }])
    expect(r.areasIgnoradas).toEqual({ a: 1, b: 2 })
    // o código do colega sem par não entra na medida
    expect(r.porCodigo.map((p) => p.codigo.guid)).toEqual(['X'])
    expect(r.divergencias.map((d) => [d.tipo, d.codigoNome])).toEqual([['so-a', 'Medo']])
  })

  it('sem nenhum código usado, o total fica indefinido', () => {
    const r = compararProjetos(base(), base())
    expect(r.porCodigo).toEqual([])
    expect(r.total.concordancia).toBeNull()
    expect(r.total.kappa).toBeNull()
    expect(r.divergencias).toEqual([])
  })
})
