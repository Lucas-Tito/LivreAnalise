/**
 * Redutor (stemmer) Snowball para português.
 *
 * Implementação própria, escrita a partir da descrição publicada do algoritmo
 * em https://snowballstem.org/algorithms/portuguese/stemmer.html. O Snowball é
 * distribuído sob a licença BSD de 3 cláusulas:
 *
 *   Copyright (c) 2001, Dr Martin Porter
 *   Copyright (c) 2004,2005, Richard Boulton
 *   Copyright (c) 2013, Yoshiki Shibukawa
 *   Copyright (c) 2006-2025, Olly Betts
 *   All rights reserved.
 *
 * Ele junta as formas de uma palavra numa raiz comum ("achou", "acharam" e
 * "achar" viram "ach"). A raiz não é uma palavra de verdade: serve só de chave
 * para agrupar. Na tela mostra-se a forma mais frequente do grupo.
 *
 * Espera a palavra já em minúsculas.
 */

const VOGAIS = new Set('aeiouáéíóúâêô')

function vogal(c: string | undefined): boolean {
  return c !== undefined && VOGAIS.has(c)
}

// Sufixos do passo 1, agrupados pela ação. "ã" e "õ" aparecem como "a~" e
// "o~", a forma que a palavra tem durante a redução.
const PASSO1: Array<{ sufixos: string[]; acao: string }> = [
  {
    acao: 'apagar',
    sufixos: [
      'eza', 'ezas', 'ico', 'ica', 'icos', 'icas', 'ismo', 'ismos', 'ável', 'ível',
      'ista', 'istas', 'oso', 'osa', 'osos', 'osas', 'amento', 'amentos', 'imento',
      'imentos', 'adora', 'ador', 'aça~o', 'adoras', 'adores', 'aço~es', 'ante',
      'antes', 'ância'
    ]
  },
  { acao: 'log', sufixos: ['logia', 'logias'] },
  { acao: 'u', sufixos: ['uça~o', 'uço~es'] },
  { acao: 'ente', sufixos: ['ência', 'ências'] },
  { acao: 'amente', sufixos: ['amente'] },
  { acao: 'mente', sufixos: ['mente'] },
  { acao: 'idade', sufixos: ['idade', 'idades'] },
  { acao: 'iva', sufixos: ['iva', 'ivo', 'ivas', 'ivos'] },
  { acao: 'ira', sufixos: ['ira', 'iras'] }
]

const ACAO_DO_SUFIXO1 = new Map<string, string>()
for (const grupo of PASSO1) for (const s of grupo.sufixos) ACAO_DO_SUFIXO1.set(s, grupo.acao)
const SUFIXOS1 = [...ACAO_DO_SUFIXO1.keys()].sort((a, b) => b.length - a.length)

const SUFIXOS2 = [
  'ada', 'ida', 'ia', 'aria', 'eria', 'iria', 'ará', 'ara', 'erá', 'era', 'irá', 'ava',
  'asse', 'esse', 'isse', 'aste', 'este', 'iste', 'ei', 'arei', 'erei', 'irei', 'am',
  'iam', 'ariam', 'eriam', 'iriam', 'aram', 'eram', 'iram', 'avam', 'em', 'arem',
  'erem', 'irem', 'assem', 'essem', 'issem', 'ado', 'ido', 'ando', 'endo', 'indo',
  'ara~o', 'era~o', 'ira~o', 'ar', 'er', 'ir', 'as', 'adas', 'idas', 'ias', 'arias',
  'erias', 'irias', 'arás', 'aras', 'erás', 'eras', 'irás', 'avas', 'es', 'ardes',
  'erdes', 'irdes', 'ares', 'eres', 'ires', 'asses', 'esses', 'isses', 'astes',
  'estes', 'istes', 'is', 'ais', 'eis', 'íeis', 'aríeis', 'eríeis', 'iríeis', 'áreis',
  'areis', 'éreis', 'ereis', 'íreis', 'ireis', 'ásseis', 'ésseis', 'ísseis', 'áveis',
  'ados', 'idos', 'ámos', 'amos', 'íamos', 'aríamos', 'eríamos', 'iríamos', 'áramos',
  'éramos', 'íramos', 'ávamos', 'emos', 'aremos', 'eremos', 'iremos', 'ássemos',
  'êssemos', 'íssemos', 'imos', 'armos', 'ermos', 'irmos', 'eu', 'iu', 'ou', 'ira',
  'iras'
].sort((a, b) => b.length - a.length)

const SUFIXOS4 = ['os', 'a', 'i', 'o', 'á', 'í', 'ó']

/** O sufixo mais longo da lista com que a palavra termina, ou null. */
function maisLongo(palavra: string, sufixos: string[], inicioMinimo = 0): string | null {
  for (const s of sufixos) {
    if (palavra.endsWith(s) && palavra.length - s.length >= inicioMinimo) return s
  }
  return null
}

interface Regioes {
  rv: number
  r1: number
  r2: number
}

/**
 * RV, R1 e R2 como o Snowball define: posições a partir das quais um sufixo
 * pode ser removido. Quando a posição não existe, ela fica no fim da palavra.
 */
function regioes(p: string): Regioes {
  const n = p.length
  let rv = n
  if (n >= 2) {
    if (!vogal(p[1])) {
      // segunda letra consoante: depois da vogal seguinte
      for (let i = 2; i < n; i++) {
        if (vogal(p[i])) {
          rv = i + 1
          break
        }
      }
    } else if (vogal(p[0])) {
      // duas primeiras vogais: depois da consoante seguinte
      for (let i = 2; i < n; i++) {
        if (!vogal(p[i])) {
          rv = i + 1
          break
        }
      }
    } else {
      // consoante seguida de vogal: depois da terceira letra
      rv = Math.min(3, n)
    }
  }

  const depoisDeVogalConsoante = (desde: number): number => {
    for (let i = desde + 1; i < n; i++) {
      if (!vogal(p[i]) && vogal(p[i - 1])) return i + 1
    }
    return n
  }
  const r1 = depoisDeVogalConsoante(0)
  const r2 = r1 >= n ? n : depoisDeVogalConsoante(r1)
  return { rv, r1, r2 }
}

/**
 * Passo 1. Acha o sufixo mais longo da lista; se a condição dele falha, o
 * passo falha inteiro, sem tentar um sufixo mais curto (é assim no Snowball).
 */
function passo1(p: string, r: Regioes): string | null {
  const s = maisLongo(p, SUFIXOS1)
  if (!s) return null
  const inicio = p.length - s.length
  const base = p.slice(0, inicio)
  switch (ACAO_DO_SUFIXO1.get(s)) {
    case 'apagar':
      return inicio >= r.r2 ? base : null
    case 'log':
      return inicio >= r.r2 ? base + 'log' : null
    case 'u':
      return inicio >= r.r2 ? base + 'u' : null
    case 'ente':
      return inicio >= r.r2 ? base + 'ente' : null
    case 'amente': {
      if (inicio < r.r1) return null
      let w = base
      const anterior = maisLongo(w, ['iv', 'os', 'ic', 'ad'])
      if (anterior && w.length - anterior.length >= r.r2) {
        w = w.slice(0, -anterior.length)
        if (anterior === 'iv' && w.endsWith('at') && w.length - 2 >= r.r2) w = w.slice(0, -2)
      }
      return w
    }
    case 'mente': {
      if (inicio < r.r2) return null
      let w = base
      const anterior = maisLongo(w, ['ante', 'avel', 'ível'])
      if (anterior && w.length - anterior.length >= r.r2) w = w.slice(0, -anterior.length)
      return w
    }
    case 'idade': {
      if (inicio < r.r2) return null
      let w = base
      const anterior = maisLongo(w, ['abil', 'ic', 'iv'])
      if (anterior && w.length - anterior.length >= r.r2) w = w.slice(0, -anterior.length)
      return w
    }
    case 'iva': {
      if (inicio < r.r2) return null
      let w = base
      if (w.endsWith('at') && w.length - 2 >= r.r2) w = w.slice(0, -2)
      return w
    }
    case 'ira':
      // -eira e -eiras: em geral não são verbo
      return inicio >= r.rv && base.endsWith('e') ? base + 'ir' : null
  }
  return null
}

/** Passo 2: terminação verbal, contida inteira em RV. */
function passo2(p: string, r: Regioes): string | null {
  const s = maisLongo(p, SUFIXOS2, r.rv)
  return s ? p.slice(0, p.length - s.length) : null
}

export function reduzir(palavra: string): string {
  // "ã" e "õ" valem como vogal seguida de consoante
  let p = palavra.replace(/ã/g, 'a~').replace(/õ/g, 'o~')
  const r = regioes(p)

  const alterada = passo1(p, r) ?? passo2(p, r)
  if (alterada !== null) {
    p = alterada
    // passo 3: "i" em RV depois de "c"
    if (p.endsWith('ci') && p.length - 1 >= r.rv) p = p.slice(0, -1)
  } else {
    // passo 4: vogal residual
    const s = maisLongo(p, SUFIXOS4, r.rv)
    if (s) p = p.slice(0, p.length - s.length)
  }

  // passo 5
  const e = maisLongo(p, ['e', 'é', 'ê'])
  if (e) {
    if (p.length - 1 >= r.rv) {
      p = p.slice(0, -1)
      if ((p.endsWith('gu') || p.endsWith('ci')) && p.length - 1 >= r.rv) p = p.slice(0, -1)
    }
  } else if (p.endsWith('ç')) {
    p = p.slice(0, -1) + 'c'
  }

  return p.replace(/a~/g, 'ã').replace(/o~/g, 'õ')
}
