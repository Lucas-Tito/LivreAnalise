import { buildLibraryTree, type CodeNode } from './codeTree'
import { computeSegments } from './segments'
import { areaRef } from './pdfArea'
import type { AttributeType, Code, Coding, Collection, CollectionMember, Note, PageArea } from './types'

export type AiExportScope = 'structure' | 'document' | 'full'

export interface AiExportDocument {
  id?: number
  name: string
  plainText: string
  codings: Coding[]
  /** Características do documento já legíveis ("Gênero" / "Feminino"). */
  attributes?: Array<{ name: string; value: string }>
}

/** Uma característica de documento, para a IA saber o que ela quer dizer. */
export interface AiExportAttribute {
  name: string
  type: AttributeType
  options: string[]
  description: string | null
}

export interface AiExportInput {
  projectName: string
  scope: AiExportScope
  codes: Code[]
  collections: Collection[]
  members: CollectionMember[]
  documents: AiExportDocument[]
  // contagem de uso dos códigos: vale em todos os escopos, inclusive no que não
  // leva texto nenhum
  allCodings: Coding[]
  // opt-in explícito: notas entram como comentário do pesquisador, nunca
  // escondidas no escopo "só estrutura" sem aviso
  includeNotes?: boolean
  // Só no escopo estrutura: o texto de cada trecho marcado, agrupado por código,
  // sem o documento inteiro. Os documentos vêm aqui só para tirar o texto.
  includeQuotes?: boolean
  quoteDocuments?: AiExportDocument[]
  projectNotes?: Note[]
  notesByDocument?: Map<number, Note[]> | Record<number, Note[]>
  // Características de documento (Gênero, Idade...). No escopo estrutura, que
  // não leva documento, os valores vêm em `attributeDocuments`.
  attributes?: AiExportAttribute[]
  attributeDocuments?: Array<{ name: string; attributes: Array<{ name: string; value: string }> }>
}

const AVISO =
  'AVISO: este arquivo contém material de pesquisa. Ao enviá-lo para um serviço de ' +
  'IA, esse material sai do seu computador. Em entrevistas isso pode incluir fala de ' +
  'participante identificável — confirme o consentimento e as regras do seu comitê de ' +
  'ética antes.'

const LEGENDA =
  'Trechos entre « » estão codificados, e o código aparece entre colchetes logo ' +
  'depois: «trecho» [CÓDIGO]. Quando mais de um código cobre o mesmo trecho, eles ' +
  'aparecem separados por vírgula.'

function contagem(codings: Coding[]): Map<number, number> {
  const total = new Map<number, number>()
  for (const c of codings) total.set(c.codeId, (total.get(c.codeId) ?? 0) + 1)
  return total
}

// A Descrição de código, categoria e grupo vai logo abaixo do nome: é o que
// diz à IA o que cada um significa na análise.
function linhaDaDescricao(descricao: string | null | undefined): string | null {
  const texto = descricao?.trim()
  return texto ? `Descrição: ${sanearNota(texto)}` : null
}

function linhaDoCodigo(
  node: CodeNode,
  usos: Map<number, number>,
  nivel: number
): string[] {
  const recuo = '  '.repeat(nivel)
  const categoria = node.code.isCategory || node.children.length > 0
  const uso = usos.get(node.code.id) ?? 0
  const sufixo = categoria ? ' (categoria)' : uso > 0 ? ` — ${uso} citações` : ''
  const linhas = [`${recuo}- ${node.code.name}${sufixo}`]
  const descricao = linhaDaDescricao(node.code.description)
  if (descricao) linhas.push(`${recuo}  ${descricao}`)
  for (const filho of node.children) {
    linhas.push(...linhaDoCodigo(filho, usos, nivel + 1))
  }
  return linhas
}

export function buildStructureSection(
  codes: Code[],
  collections: Collection[],
  members: CollectionMember[],
  todasAsCodings: Coding[]
): string {
  const usos = contagem(todasAsCodings)
  const arvore = buildLibraryTree(codes, collections, members)
  const linhas: string[] = ['## Códigos, categorias e grupos', '']

  for (const grupo of arvore.collections) {
    linhas.push(`### Grupo: ${grupo.collection.name}`)
    const descricao = linhaDaDescricao(grupo.collection.description)
    if (descricao) linhas.push(descricao)
    if (grupo.children.length === 0) linhas.push('_(vazio)_')
    for (const filho of grupo.children) linhas.push(...linhaDoCodigo(filho, usos, 0))
    linhas.push('')
  }

  if (arvore.loose.length > 0) {
    linhas.push('### Sem grupo')
    for (const node of arvore.loose) linhas.push(...linhaDoCodigo(node, usos, 0))
    linhas.push('')
  }

  return linhas.join('\n')
}

// Reaproveita o computeSegments que pinta os destaques na tela: o texto marcado
// sai igual ao que o usuário vê, e a sobreposição de códigos é resolvida uma vez só.
export function buildDocumentSection(
  documento: AiExportDocument,
  codes: Code[]
): string {
  const nomePorId = new Map(codes.map((c) => [c.id, c.name]))
  const deTexto = documento.codings.filter((c) => c.area == null)
  const codingPorId = new Map(deTexto.map((c) => [c.id, c]))
  const segmentos = computeSegments(documento.plainText.length, deTexto)

  const partes: string[] = []
  for (const seg of segmentos) {
    const trecho = documento.plainText.slice(seg.start, seg.end)
    if (seg.codingIds.length === 0) {
      partes.push(trecho)
      continue
    }
    const nomes = seg.codingIds
      .map((id) => codingPorId.get(id))
      .map((coding) => (coding ? nomePorId.get(coding.codeId) : undefined))
      .filter((nome): nome is string => Boolean(nome))
    const unicos = [...new Set(nomes)]
    partes.push(unicos.length > 0 ? `«${trecho}» [${unicos.join(', ')}]` : trecho)
  }

  const caracteristicas = linhaDasCaracteristicas(documento.attributes)
  const secao = `## Documento: ${documento.name}\n\n${caracteristicas ? `${caracteristicas}\n\n` : ''}${partes.join('')}`
  const areas = linhasDasAreas(documento.codings, nomePorId)
  if (areas.length === 0) return secao
  return `${secao}\n\n### Citações por área — ${documento.name}\n\n${areas.join('\n')}`
}

// "Características: Gênero: Feminino; Idade: 34", numa linha só e saneada:
// o valor é digitado pela pessoa e pode imitar a estrutura do arquivo.
function linhaDasCaracteristicas(
  atributos: Array<{ name: string; value: string }> | undefined
): string | null {
  if (!atributos || atributos.length === 0) return null
  const pares = atributos.map((a) => `${sanearLinha(a.name)}: ${sanearLinha(a.value)}`)
  return `Características: ${pares.join('; ')}`
}

const TIPO_DA_CARACTERISTICA: Record<AttributeType, string> = {
  text: 'texto',
  number: 'número',
  date: 'data',
  list: 'lista'
}

/**
 * O que cada característica de documento quer dizer e, no escopo estrutura
 * (que não leva os documentos), o valor dela em cada documento.
 */
export function buildAttributesSection(
  atributos: AiExportAttribute[],
  documentos: Array<{ name: string; attributes: Array<{ name: string; value: string }> }> | null
): string {
  const linhas = ['## Características dos documentos', '']
  linhas.push('_Classificam o documento inteiro (quem foi entrevistado, quando), não um trecho._', '')
  for (const a of atributos) {
    const tipo =
      a.type === 'list' && a.options.length > 0
        ? `lista: ${a.options.map(sanearLinha).join(', ')}`
        : TIPO_DA_CARACTERISTICA[a.type]
    linhas.push(`- ${sanearLinha(a.name)} (${tipo})`)
    const descricao = linhaDaDescricao(a.description)
    if (descricao) linhas.push(`  ${descricao}`)
  }
  if (documentos) {
    linhas.push('', '### Valores por documento', '')
    for (const d of documentos) {
      const linha = linhaDasCaracteristicas(d.attributes)
      linhas.push(`- ${sanearLinha(d.name)} — ${linha ? linha.replace(/^Características: /, '') : '(sem valores)'}`)
    }
  }
  return linhas.join('\n')
}

// Área de um PDF (figura, tabela, página digitalizada): não tem lugar no fluxo
// do texto, então vem numa lista depois dele, um retângulo por linha com os
// códigos juntos, na ordem das páginas.
function linhasDasAreas(codings: Coding[], nomePorId: Map<number, string>): string[] {
  const porRetangulo = new Map<string, { area: PageArea; nomes: string[] }>()
  for (const c of codings) {
    if (!c.area) continue
    const a = c.area
    const k = `${a.page}:${a.x1}:${a.y1}:${a.x2}:${a.y2}`
    const item = porRetangulo.get(k) ?? { area: a, nomes: [] }
    const nome = nomePorId.get(c.codeId)
    if (nome && !item.nomes.includes(nome)) item.nomes.push(nome)
    porRetangulo.set(k, item)
  }
  return [...porRetangulo.values()]
    .sort((x, y) => x.area.page - y.area.page || y.area.y2 - x.area.y2 || x.area.x1 - y.area.x1)
    .map(({ area, nomes }) => `- [${areaRef(area)}] [${nomes.join(', ')}]`)
}

function notesForDocument(
  notesByDocument: Map<number, Note[]> | Record<number, Note[]>,
  documentId: number
): Note[] {
  if (notesByDocument instanceof Map) return notesByDocument.get(documentId) ?? []
  return (notesByDocument as Record<number, Note[]>)[documentId] ?? []
}

const NOTA_MAX = 2000

/**
 * O export ensina a IA a ler a estrutura ("## Documento:", «trecho» [CODIGO]).
 * Uma nota que contenha esse padrao forja a estrutura e desloca tudo que vem
 * depois para o documento errado -- e nao precisa de ma fe: basta o pesquisador
 * ter escrito um memo sobre a propria ferramenta.
 */
export function sanearNota(texto: string): string {
  const cortado =
    texto.length > NOTA_MAX ? `${texto.slice(0, NOTA_MAX)}… (nota truncada)` : texto
  return sanearLinha(cortado)
}

// O mesmo cuidado vale para o texto de um trecho citado: ele também pode ter
// quebra de linha, cabeçalho ou aspas angulares.
function sanearLinha(texto: string): string {
  return texto
    // cabecalho no comeco de linha e o que define secao no arquivo
    .replace(/^(\s*)(#{1,6})(\s)/gm, '$1\u200b$2$3')
    // as aspas angulares delimitam trecho codificado
    .replace(/[«»]/g, '"')
    .replace(/\r?\n/g, ' ')
}

function linhaDaNota(nota: Note, texto: string | null): string {
  const titulo = nota.title ? `${sanearNota(nota.title)} — ` : ''
  const corpo = sanearNota(nota.body)
  if (nota.scope === 'excerpt' && nota.anchorStatus === 'attached' && nota.area) {
    return `- [${areaRef(nota.area)}] ${titulo}${corpo}`
  }
  if (nota.scope === 'excerpt' && nota.anchorStatus === 'attached' && nota.startPos != null && nota.endPos != null && texto != null) {
    // o trecho vem do documento e pode ter quebra de linha: sem sanear, a linha
    // do item partia em duas e o resto aparecia solto, fora de qualquer nota
    const trecho = sanearNota(texto.slice(nota.startPos, nota.endPos))
    return `- [trecho ${nota.startPos}–${nota.endPos} «${trecho}»] ${titulo}${corpo}`
  }
  if (nota.scope === 'excerpt' && nota.anchorStatus === 'detached') {
    const original = nota.anchorText
      ? ` (âncora perdida, texto original: «${sanearNota(nota.anchorText)}»)`
      : ' (âncora perdida)'
    return `- [trecho desvinculado] ${titulo}${corpo}${original}`
  }
  if (nota.scope === 'document') return `- [documento] ${titulo}${corpo}`
  return `- ${titulo}${corpo}`
}

// Notas como comentário do pesquisador: marcadas, por documento + globais.
// No escopo "só estrutura" com opt-in, só contagem/títulos — nunca o corpo.
export function buildNotesSection(
  scope: AiExportScope,
  projectNotes: Note[],
  documentNotes: Note[],
  documentName: string | null,
  texto: string | null
): string {
  const linhas = [
    scope === 'structure'
      ? '## Notas do pesquisador (só títulos — escopo estrutura)'
      : documentName
        ? `## Notas do pesquisador — ${documentName}`
        : '## Notas do pesquisador'
  ]
  linhas.push('')
  linhas.push('_Comentário do pesquisador, não fala de participante._')
  linhas.push('')
  if (scope === 'structure') {
    if (projectNotes.length === 0 && documentNotes.length === 0) {
      linhas.push('_(nenhuma)_')
    } else {
      linhas.push(`Notas de projeto: ${projectNotes.length}`)
      for (const n of projectNotes) linhas.push(`- ${n.title ?? '(sem título)'}`)
      if (documentNotes.length > 0) {
        linhas.push(`Notas de documentos/trechos: ${documentNotes.length} (títulos omitidos no escopo estrutura)`)
      }
    }
    return linhas.join('\n')
  }
  if (documentNotes.length === 0 && (documentName || projectNotes.length === 0)) {
    linhas.push('_(nenhuma)_')
    return linhas.join('\n')
  }
  for (const n of documentNotes) linhas.push(linhaDaNota(n, texto))
  if (!documentName && projectNotes.length > 0) {
    linhas.push('', '### Notas do projeto')
    linhas.push('')
    for (const n of projectNotes) linhas.push(linhaDaNota(n, null))
  }
  return linhas.join('\n')
}

// Trechos marcados sem o documento: cada código-folha com o texto dos trechos
// dele, na ordem da árvore. A categoria entra no título para desfazer nomes
// iguais em categorias diferentes.
export function buildQuotesSection(
  codes: Code[],
  allCodings: Coding[],
  documents: AiExportDocument[]
): string {
  const porId = new Map(codes.map((c) => [c.id, c]))
  const docPorId = new Map(documents.map((d) => [d.id, d]))
  const porCodigo = new Map<number, Coding[]>()
  for (const c of allCodings) {
    const lista = porCodigo.get(c.codeId) ?? []
    lista.push(c)
    porCodigo.set(c.codeId, lista)
  }

  const linhas = ['## Trechos marcados por código', '']
  let algum = false
  for (const code of codes) {
    const codings = porCodigo.get(code.id)
    if (!codings || codings.length === 0) continue
    algum = true
    const pai = code.parentId != null ? porId.get(code.parentId) : undefined
    const titulo = pai ? `${pai.name} › ${code.name}` : code.name
    linhas.push(`### ${titulo} (${codings.length})`)
    const ordenados = [...codings].sort(
      (a, b) => a.documentId - b.documentId || a.startPos - b.startPos
    )
    for (const c of ordenados) {
      const doc = docPorId.get(c.documentId)
      if (!doc) continue
      if (c.area) {
        linhas.push(`- [${doc.name}] [${areaRef(c.area)}]`)
        continue
      }
      const trecho = sanearLinha(doc.plainText.slice(c.startPos, c.endPos))
      linhas.push(`- [${doc.name}] «${trecho}»`)
    }
    linhas.push('')
  }
  if (!algum) linhas.push('_(nenhum trecho marcado)_', '')
  return linhas.join('\n').trimEnd()
}

export function buildAiExport(input: AiExportInput): string {
  const blocos: string[] = [
    `# ${input.projectName} — exportação para IA`,
    '',
    AVISO,
    ''
  ]

  if (input.scope !== 'structure') {
    blocos.push(LEGENDA, '')
  }
  if (input.includeNotes && input.scope !== 'structure') {
    blocos.push('Notas do pesquisador vêm em seção própria, marcadas como comentário do pesquisador.', '')
  }

  blocos.push(
    buildStructureSection(
      input.codes,
      input.collections,
      input.members,
      input.allCodings
    )
  )

  if ((input.attributes ?? []).length > 0) {
    blocos.push(
      '',
      buildAttributesSection(
        input.attributes ?? [],
        input.scope === 'structure' ? input.attributeDocuments ?? [] : null
      )
    )
  }

  if (input.includeQuotes && input.scope === 'structure') {
    blocos.push(
      '',
      buildQuotesSection(input.codes, input.allCodings, input.quoteDocuments ?? [])
    )
  }

  for (const documento of input.documents) {
    blocos.push('', buildDocumentSection(documento, input.codes))
    if (input.includeNotes && documento.id != null) {
      blocos.push(
        '',
        buildNotesSection(
          input.scope,
          [],
          notesForDocument(input.notesByDocument ?? {}, documento.id),
          documento.name,
          documento.plainText
        )
      )
    }
  }

  if (input.includeNotes && input.scope === 'full' && (input.projectNotes ?? []).length > 0) {
    blocos.push('', buildNotesSection(input.scope, input.projectNotes ?? [], [], null, null))
  }

  if (input.includeNotes && input.scope === 'structure') {
    const docNotes: Note[] = []
    const source = input.notesByDocument ?? {}
    const all = source instanceof Map
      ? [...source.values()].flat()
      : Object.values(source).flat()
    docNotes.push(...all)
    blocos.push('', buildNotesSection(input.scope, input.projectNotes ?? [], docNotes, null, null))
  }

  return blocos.join('\n').trimEnd() + '\n'
}

// Nome sugerido no diálogo de salvar; o usuário pode trocar.
// No escopo de documento o nome do documento entra no arquivo: sem ele, exportar
// duas entrevistas sugeria o mesmo nome e a segunda sobrescrevia a primeira.
export function suggestedFileName(
  projectName: string,
  scope: AiExportScope,
  documentName?: string,
  includeQuotes?: boolean
): string {
  if (scope === 'document' && documentName) {
    return `${projectName} - ${semBarras(documentName)} - para IA.txt`
  }
  const rotulo =
    scope === 'structure'
      ? includeQuotes
        ? 'estrutura e trechos'
        : 'estrutura'
      : scope === 'document'
        ? 'documento'
        : 'completo'
  return `${projectName} - para IA (${rotulo}).txt`
}

function semBarras(nome: string): string {
  return nome.replace(/[\\/]/g, '-')
}

// Modo avançado: instruções para uma IA de terminal ler o projeto direto, sem
// export manual. O somente-leitura aqui é garantia do driver, não promessa.
export function buildCliInstructions(projectPath: string): string {
  return `Este é um projeto do LivreAnalise. O arquivo é um banco SQLite.

Abra SEMPRE em modo somente-leitura — nunca escreva neste arquivo, é o material de
pesquisa de alguém:

  sqlite3 -readonly "${projectPath}"

Em Python:  sqlite3.connect("file:CAMINHO?mode=ro", uri=True)
Em Node:    new Database("CAMINHO", { readonly: true })

Três regras do modelo que o esquema não deixa óbvias:

1. "categoria" não é tabela: é um código marcado por codes.is_category ou que
   tem filhos (codes.parent_id apontando para ele). Categorias não recebem citação.
2. "grupo" é a tabela code_groups, e code_group_members liga grupo a código.
3. A citação é posição de caractere no texto do documento. O trecho sai com:
   substr(d.plain_text, c.start_pos + 1, c.end_pos - c.start_pos)
   Exceção: num PDF, a citação por área (figura, tabela, página digitalizada)
   tem a coluna area preenchida, um JSON com page (do zero) e x1, y1, x2, y2 em
   pontos do PDF; ela não tem texto, e start_pos = end_pos.
4. "Característica" classifica o documento inteiro (Gênero, Idade): a pergunta
   fica em document_attributes (type: text, number, date ou list; options é um
   JSON com as opções da lista) e o valor em document_attribute_values, um por
   documento e característica. Número usa ponto decimal e data é AAAA-MM-DD.
   A pasta do documento é documents.folder_id -> document_folders(parent_id).

Tabelas: project_meta, documents(plain_text, folder_id), codes(parent_id), code_groups,
code_group_members(group_id, code_id), codings(document_id, code_id, start_pos, end_pos, area),
notes(scope, document_id, start_pos, end_pos, anchor_status, area),
document_attributes(name, type, options), document_attribute_values(document_id, attribute_id, value),
document_folders(name, parent_id)

Consultas de exemplo:

-- códigos mais usados
SELECT c.name, COUNT(g.id) AS usos FROM codes c
LEFT JOIN codings g ON g.code_id = c.id
GROUP BY c.id ORDER BY usos DESC;

-- todos os trechos de um código
SELECT d.name, CASE WHEN g.area IS NULL
  THEN substr(d.plain_text, g.start_pos + 1, g.end_pos - g.start_pos)
  ELSE 'área, página ' || (json_extract(g.area, '$.page') + 1) END AS trecho
FROM codings g JOIN documents d ON d.id = g.document_id
JOIN codes c ON c.id = g.code_id WHERE c.name = 'NOME DO CÓDIGO';

-- a árvore grupo > categoria > código
SELECT gr.name AS grupo, pai.name AS categoria, f.name AS codigo
FROM code_groups gr
JOIN code_group_members m ON m.group_id = gr.id
JOIN codes pai ON pai.id = m.code_id
LEFT JOIN codes f ON f.parent_id = pai.id
ORDER BY gr.name, pai.name, f.name;

-- documentos com uma característica (ex.: Gênero = Feminino)
SELECT d.name FROM documents d
JOIN document_attribute_values v ON v.document_id = d.id
JOIN document_attributes a ON a.id = v.attribute_id
WHERE a.name = 'Gênero' AND v.value = 'Feminino';

-- códigos que aparecem no mesmo trecho (co-ocorrência)
SELECT a.name, b.name, COUNT(*) AS juntos
FROM codings x JOIN codings y
  ON x.document_id = y.document_id AND x.id < y.id
  AND x.start_pos < y.end_pos AND y.start_pos < x.end_pos
JOIN codes a ON a.id = x.code_id JOIN codes b ON b.id = y.code_id
GROUP BY a.id, b.id ORDER BY juntos DESC;`
}
