/**
 * Comparação entre dois codificadores (#84): cada pesquisador codifica sozinho
 * a própria cópia do projeto, e aqui as duas codificações viram um número
 * (concordância e kappa de Cohen, por caractere) e uma lista de divergências
 * trecho a trecho para a dupla revisar.
 *
 * Tudo aqui é puro: quem lê os arquivos é o main, e a tela só mostra.
 *
 * A unidade é o caractere do texto (posição na string). Para cada código, cada
 * caractere de cada documento comparado é marcado ou não por cada lado, o que
 * dá a tabela 2x2 de onde saem as duas medidas. O total soma as tabelas dos
 * códigos, como se cada par (caractere, código) fosse uma decisão.
 */

/** "a" é o projeto aberto; "b" é o arquivo do outro codificador. */
export type Lado = 'a' | 'b'

export interface DocumentoParaComparar {
  guid: string
  /** Id no projeto de origem; no lado "a" é o que a tela abre ao clicar. */
  id: number
  nome: string
  texto: string
}

export interface CodigoParaComparar {
  guid: string
  nome: string
  cor: string
}

export interface CodificacaoParaComparar {
  documentoGuid: string
  codigoGuid: string
  inicio: number
  fim: number
  /** Citação por área num PDF: não tem texto e fica fora desta versão. */
  area: boolean
}

export interface ProjetoParaComparar {
  documentos: DocumentoParaComparar[]
  /** Só códigos aplicáveis: categoria não recebe citação. */
  codigos: CodigoParaComparar[]
  codificacoes: CodificacaoParaComparar[]
}

/** Intervalo semiaberto [inicio, fim) de posições no texto. */
export interface Intervalo {
  inicio: number
  fim: number
}

/** Tabela 2x2 de um código: quantos caracteres cada combinação teve. */
export interface Tabela {
  ambos: number
  soA: number
  soB: number
  nenhum: number
}

export interface Medida extends Tabela {
  total: number
  /** Fração de 0 a 1; null quando não há caractere nenhum. */
  concordancia: number | null
  /**
   * Kappa de Cohen; null quando o acaso já explica tudo (os dois não marcaram
   * nada, ou marcaram tudo) e a fórmula divide por zero.
   */
  kappa: number | null
}

export type QuemMarcou = 'ambos' | Lado

export interface ParteDaDivergencia {
  inicio: number
  fim: number
  quem: QuemMarcou
  texto: string
}

export type TipoDivergencia = 'so-a' | 'so-b' | 'extensao'

export interface Divergencia {
  tipo: TipoDivergencia
  documentoGuid: string
  /** Id do documento no projeto aberto, para ir até o trecho. */
  documentoId: number
  documentoNome: string
  codigoGuid: string
  codigoNome: string
  codigoCor: string
  /** O trecho inteiro em que os dois divergem: a união do que cada um marcou. */
  inicio: number
  fim: number
  /** O trecho em pedaços contíguos, cada um com quem o marcou. */
  partes: ParteDaDivergencia[]
}

export interface MedidaDoCodigo {
  codigo: CodigoParaComparar
  medida: Medida
  divergencias: number
}

export interface ItemSemPar {
  nome: string
  /** Em qual dos dois projetos ele existe. */
  lado: Lado
}

export interface ResultadoComparacao {
  total: Medida
  porCodigo: MedidaDoCodigo[]
  divergencias: Divergencia[]
  documentosComparados: number
  documentosSemPar: ItemSemPar[]
  /** Existem nos dois, mas alguém editou o texto: ficam fora da comparação. */
  documentosComTextoDiferente: string[]
  codigosSemPar: ItemSemPar[]
  /** Citações por área nos documentos comparados, ignoradas nesta versão. */
  areasIgnoradas: { a: number; b: number }
}

const TABELA_VAZIA: Tabela = { ambos: 0, soA: 0, soB: 0, nenhum: 0 }

/**
 * Concordância e kappa de Cohen de uma tabela 2x2.
 *
 * concordância (po) = (ambos + nenhum) / total
 * acaso (pe)        = pA·pB + (1 − pA)·(1 − pB), com pA e pB a fração que
 *                     cada lado marcou
 * kappa             = (po − pe) / (1 − pe)
 */
export function medirTabela(t: Tabela): Medida {
  const total = t.ambos + t.soA + t.soB + t.nenhum
  if (total === 0) return { ...t, total, concordancia: null, kappa: null }
  const po = (t.ambos + t.nenhum) / total
  const pA = (t.ambos + t.soA) / total
  const pB = (t.ambos + t.soB) / total
  const pe = pA * pB + (1 - pA) * (1 - pB)
  const kappa = Math.abs(1 - pe) < 1e-12 ? null : (po - pe) / (1 - pe)
  return { ...t, total, concordancia: po, kappa }
}

export function somarTabelas(tabelas: Tabela[]): Tabela {
  return tabelas.reduce(
    (s, t) => ({
      ambos: s.ambos + t.ambos,
      soA: s.soA + t.soA,
      soB: s.soB + t.soB,
      nenhum: s.nenhum + t.nenhum
    }),
    TABELA_VAZIA
  )
}

/**
 * Junta os trechos de um lado num conjunto de caracteres: ordena, corta no
 * tamanho do texto e une os que se sobrepõem ou se encostam. Duas citações do
 * mesmo código lado a lado marcam os mesmos caracteres que uma só.
 */
export function unirIntervalos(lista: Intervalo[], tamanho: number): Intervalo[] {
  const validos = lista
    .map((i) => ({ inicio: Math.max(0, i.inicio), fim: Math.min(tamanho, i.fim) }))
    .filter((i) => i.fim > i.inicio)
    .sort((x, y) => x.inicio - y.inicio || x.fim - y.fim)
  const res: Intervalo[] = []
  for (const i of validos) {
    const ultimo = res[res.length - 1]
    if (ultimo && i.inicio <= ultimo.fim) ultimo.fim = Math.max(ultimo.fim, i.fim)
    else res.push({ ...i })
  }
  return res
}

const comprimento = (lista: Intervalo[]): number =>
  lista.reduce((s, i) => s + (i.fim - i.inicio), 0)

/** Quantos caracteres estão nos dois conjuntos (já unidos e ordenados). */
function caracteresEmComum(a: Intervalo[], b: Intervalo[]): number {
  let i = 0
  let j = 0
  let soma = 0
  while (i < a.length && j < b.length) {
    const inicio = Math.max(a[i].inicio, b[j].inicio)
    const fim = Math.min(a[i].fim, b[j].fim)
    if (fim > inicio) soma += fim - inicio
    if (a[i].fim < b[j].fim) i += 1
    else j += 1
  }
  return soma
}

/** Tabela 2x2 de um código num documento, com os trechos já unidos. */
export function tabelaDoDocumento(tamanho: number, a: Intervalo[], b: Intervalo[]): Tabela {
  const ambos = caracteresEmComum(a, b)
  const soA = comprimento(a) - ambos
  const soB = comprimento(b) - ambos
  return { ambos, soA, soB, nenhum: tamanho - ambos - soA - soB }
}

export interface TrechoDivergente {
  tipo: TipoDivergencia
  inicio: number
  fim: number
  partes: Array<{ inicio: number; fim: number; quem: QuemMarcou }>
}

/**
 * Os trechos em que os dois divergem num código e num documento.
 *
 * Os trechos dos dois lados que se sobrepõem formam um bloco só. O bloco que
 * só um dos dois marcou é "só a" ou "só b"; o que os dois marcaram com as
 * mesmas fronteiras é concordância e não entra; o resto é "extensão": os dois
 * marcaram, mas não o mesmo pedaço.
 */
export function trechosDivergentes(a: Intervalo[], b: Intervalo[]): TrechoDivergente[] {
  const todos = [
    ...a.map((i) => ({ ...i, lado: 'a' as const })),
    ...b.map((i) => ({ ...i, lado: 'b' as const }))
  ].sort((x, y) => x.inicio - y.inicio || x.fim - y.fim)

  // blocos: sobreposição de verdade (algum caractere em comum), não encostar
  const blocos: Array<{ inicio: number; fim: number; membros: typeof todos }> = []
  for (const t of todos) {
    const ultimo = blocos[blocos.length - 1]
    if (ultimo && t.inicio < ultimo.fim) {
      ultimo.fim = Math.max(ultimo.fim, t.fim)
      ultimo.membros.push(t)
    } else {
      blocos.push({ inicio: t.inicio, fim: t.fim, membros: [t] })
    }
  }

  const res: TrechoDivergente[] = []
  for (const bloco of blocos) {
    const cortes = Array.from(
      new Set(bloco.membros.flatMap((m) => [m.inicio, m.fim]))
    ).sort((x, y) => x - y)
    const partes: TrechoDivergente['partes'] = []
    for (let k = 0; k < cortes.length - 1; k++) {
      const inicio = cortes[k]
      const fim = cortes[k + 1]
      const cobre = (lado: Lado): boolean =>
        bloco.membros.some((m) => m.lado === lado && m.inicio <= inicio && m.fim >= fim)
      const emA = cobre('a')
      const emB = cobre('b')
      if (!emA && !emB) continue
      const quem: QuemMarcou = emA && emB ? 'ambos' : emA ? 'a' : 'b'
      const anterior = partes[partes.length - 1]
      if (anterior && anterior.quem === quem && anterior.fim === inicio) anterior.fim = fim
      else partes.push({ inicio, fim, quem })
    }
    if (partes.every((p) => p.quem === 'ambos')) continue
    const tipo: TipoDivergencia = partes.every((p) => p.quem === 'a')
      ? 'so-a'
      : partes.every((p) => p.quem === 'b')
        ? 'so-b'
        : 'extensao'
    res.push({ tipo, inicio: bloco.inicio, fim: bloco.fim, partes })
  }
  return res
}

function agruparPorDocumentoECodigo(
  codificacoes: CodificacaoParaComparar[]
): Map<string, Intervalo[]> {
  const mapa = new Map<string, Intervalo[]>()
  for (const c of codificacoes) {
    if (c.area) continue
    const chave = `${c.documentoGuid}\u0000${c.codigoGuid}`
    const lista = mapa.get(chave)
    const intervalo = { inicio: c.inicio, fim: c.fim }
    if (lista) lista.push(intervalo)
    else mapa.set(chave, [intervalo])
  }
  return mapa
}

const ordenarPorNome = <T extends { nome: string }>(lista: T[]): T[] =>
  [...lista].sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR'))

/**
 * Compara o projeto aberto ("a") com o do outro codificador ("b").
 *
 * Documentos e códigos são casados pelo guid, que a cópia do .liva e o .qdpx
 * preservam. O que só existe de um lado é listado como sem par. Documento com
 * texto diferente nos dois lados fica de fora: as posições não batem mais.
 */
export function compararProjetos(
  a: ProjetoParaComparar,
  b: ProjetoParaComparar
): ResultadoComparacao {
  const docsB = new Map(b.documentos.map((d) => [d.guid, d]))
  const docsA = new Set(a.documentos.map((d) => d.guid))
  const comparados: DocumentoParaComparar[] = []
  const documentosComTextoDiferente: string[] = []
  const documentosSemPar: ItemSemPar[] = []
  for (const d of a.documentos) {
    const par = docsB.get(d.guid)
    if (!par) documentosSemPar.push({ nome: d.nome, lado: 'a' })
    else if (par.texto !== d.texto) documentosComTextoDiferente.push(d.nome)
    else comparados.push(d)
  }
  for (const d of b.documentos) {
    if (!docsA.has(d.guid)) documentosSemPar.push({ nome: d.nome, lado: 'b' })
  }

  const codigosB = new Set(b.codigos.map((c) => c.guid))
  const codigosA = new Set(a.codigos.map((c) => c.guid))
  const pareados = a.codigos.filter((c) => codigosB.has(c.guid))
  const codigosSemPar: ItemSemPar[] = [
    ...a.codigos.filter((c) => !codigosB.has(c.guid)).map((c) => ({ nome: c.nome, lado: 'a' as const })),
    ...b.codigos.filter((c) => !codigosA.has(c.guid)).map((c) => ({ nome: c.nome, lado: 'b' as const }))
  ]

  const guidsComparados = new Set(comparados.map((d) => d.guid))
  const areasIgnoradas = {
    a: a.codificacoes.filter((c) => c.area && guidsComparados.has(c.documentoGuid)).length,
    b: b.codificacoes.filter((c) => c.area && guidsComparados.has(c.documentoGuid)).length
  }

  const trechosA = agruparPorDocumentoECodigo(a.codificacoes)
  const trechosB = agruparPorDocumentoECodigo(b.codificacoes)

  const porCodigo: MedidaDoCodigo[] = []
  const divergencias: Divergencia[] = []
  for (const codigo of pareados) {
    const tabelas: Tabela[] = []
    let divergenciasDoCodigo = 0
    for (const doc of comparados) {
      const chave = `${doc.guid}\u0000${codigo.guid}`
      const tamanho = doc.texto.length
      const ia = unirIntervalos(trechosA.get(chave) ?? [], tamanho)
      const ib = unirIntervalos(trechosB.get(chave) ?? [], tamanho)
      tabelas.push(tabelaDoDocumento(tamanho, ia, ib))
      for (const t of trechosDivergentes(ia, ib)) {
        divergenciasDoCodigo += 1
        divergencias.push({
          tipo: t.tipo,
          documentoGuid: doc.guid,
          documentoId: doc.id,
          documentoNome: doc.nome,
          codigoGuid: codigo.guid,
          codigoNome: codigo.nome,
          codigoCor: codigo.cor,
          inicio: t.inicio,
          fim: t.fim,
          partes: t.partes.map((p) => ({ ...p, texto: doc.texto.slice(p.inicio, p.fim) }))
        })
      }
    }
    const soma = somarTabelas(tabelas)
    // Código que nenhum dos dois usou nos documentos comparados não diz nada:
    // entraria só com "nenhum" e inflaria a concordância do total.
    if (soma.ambos + soma.soA + soma.soB === 0) continue
    porCodigo.push({ codigo, medida: medirTabela(soma), divergencias: divergenciasDoCodigo })
  }

  const ordemDoc = new Map(comparados.map((d, i) => [d.guid, i]))
  divergencias.sort(
    (x, y) =>
      (ordemDoc.get(x.documentoGuid) ?? 0) - (ordemDoc.get(y.documentoGuid) ?? 0) ||
      x.inicio - y.inicio ||
      x.fim - y.fim ||
      x.codigoNome.localeCompare(y.codigoNome, 'pt-BR')
  )

  return {
    total: medirTabela(somarTabelas(porCodigo.map((p) => p.medida))),
    porCodigo: porCodigo.sort((x, y) => x.codigo.nome.localeCompare(y.codigo.nome, 'pt-BR')),
    divergencias,
    documentosComparados: comparados.length,
    documentosSemPar: ordenarPorNome(documentosSemPar),
    documentosComTextoDiferente: [...documentosComTextoDiferente].sort((x, y) =>
      x.localeCompare(y, 'pt-BR')
    ),
    codigosSemPar: ordenarPorNome(codigosSemPar),
    areasIgnoradas
  }
}
