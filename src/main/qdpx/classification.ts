import { v4 as uuid } from 'uuid'
import { cleanOptions, folderPath, normalizeAttributeValue } from '@shared/attributes'
import type { AttributeType, DocumentAttribute, ImportReport } from '@shared/types'
import { getDb } from '../db'
import { listAttributeValues, listAttributes, listFolders } from '../db/classification'
import { listDocuments } from '../db/repositories'
import { documentAttributeValues, documentAttributes, documentFolders, documents } from '../db/schema'
import { eq } from 'drizzle-orm'
import { FOLDER_SET_DESCRIPTION } from './constants'
import type {
  QdpxCase,
  QdpxDocumentSet,
  QdpxVariable,
  QdpxVariableType,
  QdpxVariableValue
} from './model'

// Características e pastas no .qdpx.
//
// - Característica = Variable, com o valor em VariableValue dentro de cada
//   TextSource/PDFSource (o REFI-QDA aceita variável direto na fonte, sem
//   precisar de um Case por documento).
// - O REFI-QDA não tem lista de opções: a lista sai como Text, e as opções vão
//   numa última linha da Descrição ("Opções da lista: A | B"), legível em
//   qualquer programa e reconhecida na volta.
// - Pasta não existe no formato: sai como grupo de documentos (Set com
//   MemberSource), marcado na Descrição. O ATLAS.ti mostra como grupo de
//   documentos, que é o que ele tem de mais parecido.
// - Na importação, o ATLAS.ti grava variável de documento como grupo de
//   documentos chamado "variável: valor" (anexo A da especificação 1.5) ou
//   "variável::valor": esses viram característica de lista.

const OPTIONS_PREFIX = 'Opções da lista: '
const OPTIONS_SEPARATOR = ' | '
const FOLDER_SEPARATOR = ' / '

export function encodeVariableDescription(attr: Pick<DocumentAttribute, 'type' | 'options' | 'description'>): string | null {
  const descricao = attr.description?.trim() ?? ''
  if (attr.type !== 'list' || attr.options.length === 0) return descricao || null
  const linha = `${OPTIONS_PREFIX}${attr.options.join(OPTIONS_SEPARATOR)}`
  return descricao ? `${descricao}\n\n${linha}` : linha
}

export function decodeVariableDescription(text: string | null | undefined): {
  description: string | null
  options: string[] | null
} {
  const bruto = (text ?? '').replace(/\r\n/g, '\n')
  const linhas = bruto.split('\n')
  const ultima = linhas[linhas.length - 1]?.trim() ?? ''
  if (!ultima.startsWith(OPTIONS_PREFIX)) return { description: bruto.trim() || null, options: null }
  const options = cleanOptions(ultima.slice(OPTIONS_PREFIX.length).split(OPTIONS_SEPARATOR.trim()))
  const description = linhas.slice(0, -1).join('\n').trim() || null
  return { description, options: options.length > 0 ? options : null }
}

export interface ClassificationExport {
  variables: QdpxVariable[]
  valuesByDocumentGuid: Map<string, QdpxVariableValue[]>
  documentSets: QdpxDocumentSet[]
}

export function buildClassificationExport(): ClassificationExport {
  const atributos = listAttributes()
  const valores = listAttributeValues()
  const docs = listDocuments()
  const guidDoDoc = new Map(docs.map((d) => [d.id, d.guid]))

  const tipoDe = (a: DocumentAttribute): QdpxVariableType => {
    switch (a.type) {
      case 'number':
        // Integer só quando todos os valores são inteiros; senão Float.
        return valores.every((v) => v.attributeId !== a.id || /^-?\d+$/.test(v.value)) ? 'Integer' : 'Float'
      case 'date':
        return 'Date'
      default:
        return 'Text'
    }
  }
  const variables: QdpxVariable[] = atributos.map((a) => ({
    guid: a.guid,
    name: a.name,
    type: tipoDe(a),
    description: encodeVariableDescription(a)
  }))
  const guidDoAtributo = new Map(atributos.map((a) => [a.id, a.guid]))

  const valuesByDocumentGuid = new Map<string, QdpxVariableValue[]>()
  for (const v of valores) {
    const docGuid = guidDoDoc.get(v.documentId)
    const variableGuid = guidDoAtributo.get(v.attributeId)
    if (!docGuid || !variableGuid) continue
    const lista = valuesByDocumentGuid.get(docGuid) ?? []
    lista.push({ variableGuid, value: v.value })
    valuesByDocumentGuid.set(docGuid, lista)
  }

  const pastas = listFolders()
  const documentSets: QdpxDocumentSet[] = pastas.map((p) => ({
    guid: p.guid,
    name: folderPath(pastas, p.id).join(FOLDER_SEPARATOR),
    description: FOLDER_SET_DESCRIPTION,
    memberSourceGuids: docs.filter((d) => d.folderId === p.id).map((d) => d.guid)
  }))

  return { variables, valuesByDocumentGuid, documentSets }
}

interface AtributoNovo {
  name: string
  type: AttributeType
  options: string[]
  description: string | null
}

function chave(nome: string): string {
  return nome.trim().toLocaleLowerCase('pt-BR')
}

/** "gênero: feminino" ou "gênero::feminino", como o ATLAS.ti nomeia. */
export function variableFromSetName(name: string): { name: string; value: string } | null {
  const m = /^(.+?)\s*::\s*(.+)$/.exec(name) ?? /^([^:]+?):\s+(.+)$/.exec(name)
  if (!m) return null
  const nome = m[1].trim()
  const valor = m[2].trim()
  return nome && valor ? { name: nome, value: valor } : null
}

function valorDoRefi(tipo: QdpxVariableType, bruto: string): string {
  if (tipo === 'Boolean') {
    const b = bruto.trim().toLowerCase()
    return b === 'true' || b === '1' ? 'Sim' : b === 'false' || b === '0' ? 'Não' : bruto
  }
  if (tipo === 'DateTime') return bruto.trim().slice(0, 10)
  return bruto
}

/**
 * Grava características, valores e pastas de um .qdpx no projeto novo. Roda
 * depois dos documentos, com o mapa guid -> id deles.
 */
export function importClassification(
  input: {
    variables: QdpxVariable[]
    cases: QdpxCase[]
    documentSets: QdpxDocumentSet[]
    documents: Array<{ guid: string; variableValues?: QdpxVariableValue[] }>
  },
  docIdByGuid: Map<string, number>,
  report: ImportReport
): void {
  const db = getDb()
  const atributos: AtributoNovo[] = []
  const indicePorNome = new Map<string, number>()
  const indicePorVariavel = new Map<string, { indice: number; tipo: QdpxVariableType }>()

  const atributoPorNome = (nome: string, criar: () => AtributoNovo): number => {
    const k = chave(nome)
    const existente = indicePorNome.get(k)
    if (existente != null) return existente
    atributos.push(criar())
    indicePorNome.set(k, atributos.length - 1)
    return atributos.length - 1
  }

  for (const v of input.variables) {
    const { description, options } = decodeVariableDescription(v.description)
    const indice = atributoPorNome(v.name, () => {
      if (v.type === 'Boolean') return { name: v.name.trim(), type: 'list', options: ['Sim', 'Não'], description }
      if (v.type === 'Integer' || v.type === 'Float') return { name: v.name.trim(), type: 'number', options: [], description }
      if (v.type === 'Date' || v.type === 'DateTime') return { name: v.name.trim(), type: 'date', options: [], description }
      return options
        ? { name: v.name.trim(), type: 'list', options, description }
        : { name: v.name.trim(), type: 'text', options: [], description }
    })
    indicePorVariavel.set(v.guid, { indice, tipo: v.type })
  }

  // documento -> característica -> valor bruto; o primeiro que chega vale
  const brutos = new Map<number, Map<number, string>>()
  const guardar = (docId: number | undefined, indice: number, valor: string): void => {
    if (docId == null || !valor.trim()) return
    const doDoc = brutos.get(docId) ?? new Map<number, string>()
    if (!doDoc.has(indice)) doDoc.set(indice, valor.trim())
    brutos.set(docId, doDoc)
  }
  const guardarDaVariavel = (docId: number | undefined, vv: QdpxVariableValue): void => {
    const alvo = indicePorVariavel.get(vv.variableGuid)
    if (!alvo) return
    guardar(docId, alvo.indice, valorDoRefi(alvo.tipo, vv.value))
  }

  for (const doc of input.documents) {
    for (const vv of doc.variableValues ?? []) guardarDaVariavel(docIdByGuid.get(doc.guid), vv)
  }

  let casosSemDocumento = 0
  for (const c of input.cases) {
    const docIds = c.sourceGuids.map((g) => docIdByGuid.get(g)).filter((id): id is number => id != null)
    if (docIds.length === 0) {
      casosSemDocumento += 1
      continue
    }
    for (const docId of docIds) for (const vv of c.variableValues) guardarDaVariavel(docId, vv)
  }
  if (casosSemDocumento > 0) {
    report.skipped.push(
      casosSemDocumento === 1
        ? 'Caso sem documento (não importado)'
        : `Casos sem documento: ${casosSemDocumento} (não importados)`
    )
  }

  // Grupos de documentos: pasta nossa, variável do ATLAS.ti ou nada.
  const pastaDoDoc = new Map<number, string[]>()
  const caminhosDePasta: string[][] = []
  for (const set of input.documentSets) {
    const membros = set.memberSourceGuids.map((g) => docIdByGuid.get(g)).filter((id): id is number => id != null)
    if (set.description === FOLDER_SET_DESCRIPTION) {
      const caminho = set.name.split(FOLDER_SEPARATOR).map((n) => n.trim()).filter(Boolean)
      if (caminho.length === 0) continue
      caminhosDePasta.push(caminho)
      for (const id of membros) if (!pastaDoDoc.has(id)) pastaDoDoc.set(id, caminho)
      continue
    }
    const variavel = variableFromSetName(set.name)
    if (!variavel) {
      report.skipped.push(`Grupo de documentos "${set.name}" (não importado)`)
      continue
    }
    const indice = atributoPorNome(variavel.name, () => ({
      name: variavel.name,
      type: 'list',
      options: [],
      description: null
    }))
    for (const id of membros) guardar(id, indice, variavel.value)
  }

  // Lista: valor que não está nas opções entra como opção, em vez de se perder.
  for (const doDoc of brutos.values()) {
    for (const [indice, valor] of doDoc) {
      const a = atributos[indice]
      if (a.type === 'list' && normalizeAttributeValue('list', a.options, valor) == null) {
        a.options = cleanOptions([...a.options, valor])
      }
    }
  }

  const idPorIndice: number[] = []
  atributos.forEach((a, i) => {
    // Lista sem opção nenhuma (variável de texto vazia) não seria editável.
    const tipo: AttributeType = a.type === 'list' && a.options.length === 0 ? 'text' : a.type
    const res = db
      .insert(documentAttributes)
      .values({ guid: uuid(), name: a.name, type: tipo, options: tipo === 'list' ? a.options : [], description: a.description, sortOrder: i })
      .run()
    idPorIndice[i] = Number(res.lastInsertRowid)
    a.type = tipo
  })
  report.attributes = atributos.length

  let foraDoTipo = 0
  for (const [docId, doDoc] of brutos) {
    for (const [indice, bruto] of doDoc) {
      const a = atributos[indice]
      const value = normalizeAttributeValue(a.type, a.options, bruto)
      if (value == null) {
        foraDoTipo += 1
        continue
      }
      db.insert(documentAttributeValues)
        .values({ documentId: docId, attributeId: idPorIndice[indice], value })
        .onConflictDoNothing()
        .run()
    }
  }
  if (foraDoTipo > 0) {
    report.skipped.push(
      foraDoTipo === 1
        ? '1 valor de característica não coube no tipo dela'
        : `${foraDoTipo} valores de característica não couberam no tipo deles`
    )
  }

  // Pastas pelo caminho, reaproveitando as do mesmo nome no mesmo lugar.
  const idDoCaminho = new Map<string, number>()
  let ordem = 0
  const criarCaminho = (caminho: string[]): number => {
    let pai: number | null = null
    for (let i = 0; i < caminho.length; i++) {
      const k = caminho.slice(0, i + 1).map(chave).join('\u0000')
      let id = idDoCaminho.get(k)
      if (id == null) {
        const res = db
          .insert(documentFolders)
          .values({ guid: uuid(), name: caminho[i], parentId: pai, sortOrder: ordem++ })
          .run()
        id = Number(res.lastInsertRowid)
        idDoCaminho.set(k, id)
      }
      pai = id
    }
    return pai as number
  }
  for (const caminho of caminhosDePasta) criarCaminho(caminho)
  for (const [docId, caminho] of pastaDoDoc) {
    db.update(documents).set({ folderId: criarCaminho(caminho) }).where(eq(documents.id, docId)).run()
  }
}
