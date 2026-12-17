import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { v4 as uuid } from 'uuid'
import {
  cleanOptions,
  folderSubtreeIds,
  formatAttributeValue,
  isAttributeType,
  normalizeAttributeValue
} from '@shared/attributes'
import type {
  AttributeType,
  CreateAttributeInput,
  DocumentAttribute,
  DocumentAttributeValue,
  DocumentFolder,
  SetAttributeValueInput,
  UpdateAttributeInput,
  UpdateAttributeResult
} from '@shared/types'
import { pushHistory } from '../history/stack'
import { getDb } from './index'
import { touchProject } from './repositories'
import {
  documentAttributeValues,
  documentAttributes,
  documentFolders,
  documents
} from './schema'

// Características e pastas de documento. Tudo aqui é pequeno (dezenas de
// características e pastas, um valor por documento e característica), então o
// desfazer guarda a classificação inteira antes e depois de cada mudança, em
// vez de uma lógica de volta para cada operação. Como o histórico é uma pilha,
// desfazer sempre encontra os documentos como estavam quando a foto foi tirada.

type AttributeRow = typeof documentAttributes.$inferSelect
type ValueRow = typeof documentAttributeValues.$inferSelect
type FolderRow = typeof documentFolders.$inferSelect

interface ClassificationSnapshot {
  attributes: AttributeRow[]
  values: ValueRow[]
  folders: FolderRow[]
  docFolders: Array<{ id: number; folderId: number | null }>
}

function snapshot(): ClassificationSnapshot {
  const db = getDb()
  return {
    attributes: db.select().from(documentAttributes).orderBy(asc(documentAttributes.id)).all(),
    values: db
      .select()
      .from(documentAttributeValues)
      .orderBy(asc(documentAttributeValues.documentId), asc(documentAttributeValues.attributeId))
      .all(),
    folders: db.select().from(documentFolders).orderBy(asc(documentFolders.id)).all(),
    docFolders: db
      .select({ id: documents.id, folderId: documents.folderId })
      .from(documents)
      .orderBy(asc(documents.id))
      .all()
  }
}

function restore(s: ClassificationSnapshot): void {
  getDb().transaction((tx) => {
    tx.delete(documentAttributeValues).run()
    tx.delete(documentAttributes).run()
    tx.update(documents).set({ folderId: null }).run()
    tx.delete(documentFolders).run()
    // Sem o pai primeiro: a ordem dos ids não garante que o pai venha antes.
    for (const f of s.folders) tx.insert(documentFolders).values({ ...f, parentId: null }).run()
    for (const f of s.folders) {
      if (f.parentId != null) {
        tx.update(documentFolders).set({ parentId: f.parentId }).where(eq(documentFolders.id, f.id)).run()
      }
    }
    for (const a of s.attributes) tx.insert(documentAttributes).values(a).run()
    const existentes = new Set(tx.select({ id: documents.id }).from(documents).all().map((d) => d.id))
    for (const v of s.values) {
      if (existentes.has(v.documentId)) tx.insert(documentAttributeValues).values(v).run()
    }
    for (const d of s.docFolders) {
      if (d.folderId != null && existentes.has(d.id)) {
        tx.update(documents).set({ folderId: d.folderId }).where(eq(documents.id, d.id)).run()
      }
    }
  })
}

/** Aplica a mudança numa transação e empilha o desfazer, se algo mudou. */
function record<T>(label: string, mutate: () => T): T {
  const antes = snapshot()
  const resultado = getDb().transaction(() => mutate())
  const depois = snapshot()
  if (JSON.stringify(antes) === JSON.stringify(depois)) return resultado
  touchProject()
  pushHistory({
    label,
    undo: () => {
      restore(antes)
      touchProject()
    },
    redo: () => {
      restore(depois)
      touchProject()
    }
  })
  return resultado
}

// ---------- Características ----------

function rowToAttribute(r: AttributeRow): DocumentAttribute {
  const type: AttributeType = isAttributeType(r.type) ? r.type : 'text'
  return {
    id: r.id,
    guid: r.guid,
    name: r.name,
    type,
    options: type === 'list' && Array.isArray(r.options) ? r.options.map(String) : [],
    description: r.description,
    sortOrder: r.sortOrder
  }
}

export function listAttributes(): DocumentAttribute[] {
  return getDb()
    .select()
    .from(documentAttributes)
    .orderBy(asc(documentAttributes.sortOrder), asc(documentAttributes.id))
    .all()
    .map(rowToAttribute)
}

function getAttribute(id: number): DocumentAttribute | null {
  const row = getDb().select().from(documentAttributes).where(eq(documentAttributes.id, id)).get()
  return row ? rowToAttribute(row) : null
}

function chave(nome: string): string {
  return nome.trim().toLocaleLowerCase('pt-BR')
}

function conferirNome(nome: string, exceto?: number): string {
  const limpo = nome.trim()
  if (!limpo) throw new Error('Dê um nome à característica.')
  const repetida = listAttributes().find((a) => a.id !== exceto && chave(a.name) === chave(limpo))
  if (repetida) throw new Error(`Já existe a característica "${repetida.name}".`)
  return limpo
}

function conferirOpcoes(type: AttributeType, options: readonly string[] | undefined): string[] {
  if (type !== 'list') return []
  const limpas = cleanOptions(options)
  if (limpas.length === 0) throw new Error('Uma lista de opções precisa de pelo menos uma opção.')
  return limpas
}

export function createAttribute(input: CreateAttributeInput): DocumentAttribute {
  const name = conferirNome(input.name)
  if (!isAttributeType(input.type)) throw new Error('Tipo de característica desconhecido.')
  const options = conferirOpcoes(input.type, input.options)
  const description = input.description?.trim() || null
  return record(`criar característica "${name}"`, () => {
    const db = getDb()
    const ultima = db
      .select({ max: sql<number | null>`max(${documentAttributes.sortOrder})` })
      .from(documentAttributes)
      .get()
    const res = db
      .insert(documentAttributes)
      .values({
        guid: uuid(),
        name,
        type: input.type,
        options,
        description,
        sortOrder: (ultima?.max ?? -1) + 1
      })
      .run()
    return getAttribute(Number(res.lastInsertRowid)) as DocumentAttribute
  })
}

/**
 * Muda nome, tipo, opções ou Descrição. Os valores que já existem seguem o
 * tipo novo quando dá ("12/03/2024" num texto que vira data); os que não cabem
 * mais (uma opção removida da lista) saem, e o número volta para quem pediu
 * avisar a pessoa. Tudo num passo só do desfazer.
 */
export function updateAttribute(input: UpdateAttributeInput): UpdateAttributeResult {
  const antes = getAttribute(input.id)
  if (!antes) throw new Error('A característica não existe mais.')
  const name = input.name !== undefined ? conferirNome(input.name, antes.id) : antes.name
  const type = input.type ?? antes.type
  if (!isAttributeType(type)) throw new Error('Tipo de característica desconhecido.')
  const options = conferirOpcoes(type, input.options ?? antes.options)
  const description =
    input.description !== undefined ? input.description?.trim() || null : antes.description
  const renomeadas = new Map(
    (input.renamedOptions ?? [])
      .filter(([de, para]) => de.trim() && para.trim())
      .map(([de, para]) => [chave(de), para.trim()])
  )

  let removedValues = 0
  record(`editar característica "${name}"`, () => {
    const db = getDb()
    db.update(documentAttributes)
      .set({ name, type, options, description })
      .where(eq(documentAttributes.id, antes.id))
      .run()
    const valores = db
      .select()
      .from(documentAttributeValues)
      .where(eq(documentAttributeValues.attributeId, antes.id))
      .all()
    for (const v of valores) {
      let bruto = v.value
      if (antes.type === 'list') bruto = renomeadas.get(chave(bruto)) ?? bruto
      // Ao virar texto, o valor fica como a pessoa o lia (data DD/MM/AAAA).
      if (type === 'text' && antes.type !== 'text') bruto = formatAttributeValue(antes.type, bruto)
      const novo = normalizeAttributeValue(type, options, bruto)
      const onde = and(
        eq(documentAttributeValues.documentId, v.documentId),
        eq(documentAttributeValues.attributeId, v.attributeId)
      )
      if (novo == null) {
        db.delete(documentAttributeValues).where(onde).run()
        removedValues += 1
      } else if (novo !== v.value) {
        db.update(documentAttributeValues).set({ value: novo }).where(onde).run()
      }
    }
  })
  return { removedValues }
}

export function deleteAttribute(id: number): void {
  const atributo = getAttribute(id)
  if (!atributo) return
  record(`excluir característica "${atributo.name}"`, () => {
    getDb().delete(documentAttributes).where(eq(documentAttributes.id, id)).run()
  })
}

export function listAttributeValues(): DocumentAttributeValue[] {
  return getDb()
    .select()
    .from(documentAttributeValues)
    .orderBy(asc(documentAttributeValues.documentId), asc(documentAttributeValues.attributeId))
    .all()
}

function motivoInvalido(atributo: DocumentAttribute, bruto: string): string {
  switch (atributo.type) {
    case 'number':
      return `"${bruto}" não é um número (${atributo.name}).`
    case 'date':
      return `"${bruto}" não é uma data (${atributo.name}). Use DD/MM/AAAA.`
    case 'list':
      return `"${bruto}" não é uma das opções de ${atributo.name}.`
    default:
      return `Valor inválido para ${atributo.name}.`
  }
}

/**
 * Grava os valores de um documento de uma vez (o diálogo do documento salva
 * todos juntos, num passo só do desfazer). Valor vazio apaga.
 */
export function setDocumentAttributeValues(documentId: number, inputs: SetAttributeValueInput[]): void {
  const db = getDb()
  const doc = db.select({ name: documents.name }).from(documents).where(eq(documents.id, documentId)).get()
  if (!doc) throw new Error('O documento não existe mais.')
  const porId = new Map(listAttributes().map((a) => [a.id, a]))
  const normalizados = inputs.map((input) => {
    const atributo = porId.get(input.attributeId)
    if (!atributo) throw new Error('Uma das características não existe mais.')
    const bruto = (input.value ?? '').trim()
    const valor = normalizeAttributeValue(atributo.type, atributo.options, bruto)
    if (bruto && valor == null) throw new Error(motivoInvalido(atributo, bruto))
    return { attributeId: atributo.id, value: valor }
  })
  record(`editar características de "${doc.name}"`, () => {
    for (const { attributeId, value } of normalizados) {
      const onde = and(
        eq(documentAttributeValues.documentId, documentId),
        eq(documentAttributeValues.attributeId, attributeId)
      )
      if (value == null) {
        db.delete(documentAttributeValues).where(onde).run()
      } else {
        db.insert(documentAttributeValues)
          .values({ documentId, attributeId, value })
          .onConflictDoUpdate({
            target: [documentAttributeValues.documentId, documentAttributeValues.attributeId],
            set: { value }
          })
          .run()
      }
    }
  })
}

/**
 * Documentos em que a característica tem o valor dado ("Gênero = Feminino").
 * O valor passa pela mesma normalização da gravação, então "feminino" acha
 * "Feminino" e "1/3/2024" acha 2024-03-01. Base para filtrar as análises por
 * característica.
 */
export function findDocumentsByAttribute(attributeId: number, value: string): number[] {
  const atributo = getAttribute(attributeId)
  if (!atributo) return []
  const alvo = normalizeAttributeValue(atributo.type, atributo.options, value)
  if (alvo == null) return []
  return getDb()
    .select({ documentId: documentAttributeValues.documentId })
    .from(documentAttributeValues)
    .where(
      and(eq(documentAttributeValues.attributeId, attributeId), eq(documentAttributeValues.value, alvo))
    )
    .orderBy(asc(documentAttributeValues.documentId))
    .all()
    .map((r) => r.documentId)
}

// ---------- Pastas ----------

export function listFolders(): DocumentFolder[] {
  return getDb()
    .select()
    .from(documentFolders)
    .orderBy(asc(documentFolders.sortOrder), asc(documentFolders.name))
    .all()
}

function getFolder(id: number): DocumentFolder | null {
  return getDb().select().from(documentFolders).where(eq(documentFolders.id, id)).get() ?? null
}

function conferirNomeDaPasta(nome: string, parentId: number | null, exceto?: number): string {
  const limpo = nome.trim()
  if (!limpo) throw new Error('Dê um nome à pasta.')
  const irmas = getDb()
    .select()
    .from(documentFolders)
    .where(parentId == null ? isNull(documentFolders.parentId) : eq(documentFolders.parentId, parentId))
    .all()
  if (irmas.some((f) => f.id !== exceto && chave(f.name) === chave(limpo))) {
    throw new Error(`Já existe uma pasta "${limpo}" aqui.`)
  }
  return limpo
}

export function createFolder(input: { name: string; parentId?: number | null }): DocumentFolder {
  const parentId = input.parentId ?? null
  if (parentId != null && !getFolder(parentId)) throw new Error('A pasta de destino não existe mais.')
  const name = conferirNomeDaPasta(input.name, parentId)
  return record(`criar pasta "${name}"`, () => {
    const db = getDb()
    const ultima = db
      .select({ max: sql<number | null>`max(${documentFolders.sortOrder})` })
      .from(documentFolders)
      .get()
    const res = db
      .insert(documentFolders)
      .values({ guid: uuid(), name, parentId, sortOrder: (ultima?.max ?? -1) + 1 })
      .run()
    return getFolder(Number(res.lastInsertRowid)) as DocumentFolder
  })
}

export function renameFolder(id: number, name: string): void {
  const pasta = getFolder(id)
  if (!pasta) throw new Error('A pasta não existe mais.')
  const nome = conferirNomeDaPasta(name, pasta.parentId, id)
  record('renomear pasta', () => {
    getDb().update(documentFolders).set({ name: nome }).where(eq(documentFolders.id, id)).run()
  })
}

/** Põe a pasta dentro de outra (ou na raiz, com null). */
export function moveFolder(id: number, parentId: number | null): void {
  const pasta = getFolder(id)
  if (!pasta) throw new Error('A pasta não existe mais.')
  if (parentId != null) {
    if (!getFolder(parentId)) throw new Error('A pasta de destino não existe mais.')
    if (folderSubtreeIds(listFolders(), id).has(parentId)) {
      throw new Error('Uma pasta não pode ir para dentro dela mesma.')
    }
  }
  if (pasta.parentId === parentId) return
  conferirNomeDaPasta(pasta.name, parentId, id)
  record(`mover pasta "${pasta.name}"`, () => {
    getDb().update(documentFolders).set({ parentId }).where(eq(documentFolders.id, id)).run()
  })
}

/**
 * Apaga a pasta e as subpastas dela. Os documentos não são apagados: voltam
 * para fora das pastas. Devolve quantos documentos saíram dela.
 */
export function deleteFolder(id: number): number {
  const pasta = getFolder(id)
  if (!pasta) return 0
  const ids = [...folderSubtreeIds(listFolders(), id)]
  return record(`excluir pasta "${pasta.name}"`, () => {
    const db = getDb()
    // Explícito, além do ON DELETE SET NULL: um projeto em que a coluna foi
    // acrescentada pela conferência do schema não tem a referência.
    const soltos = db
      .update(documents)
      .set({ folderId: null })
      .where(inArray(documents.folderId, ids))
      .run().changes
    db.delete(documentFolders).where(inArray(documentFolders.id, ids)).run()
    return soltos
  })
}

export function moveDocumentsToFolder(documentIds: number[], folderId: number | null): void {
  if (documentIds.length === 0) return
  if (folderId != null && !getFolder(folderId)) throw new Error('A pasta de destino não existe mais.')
  const label = documentIds.length === 1 ? 'mover documento' : `mover ${documentIds.length} documentos`
  record(label, () => {
    getDb().update(documents).set({ folderId }).where(inArray(documents.id, documentIds)).run()
  })
}
