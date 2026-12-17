import { and, asc, eq, isNull, sql } from 'drizzle-orm'
import { createHash } from 'crypto'
import { v4 as uuid } from 'uuid'
import type {
  Code,
  Collection,
  CollectionMember,
  CodeWithCount,
  Coding,
  CodingWithCode,
  CreateCodeInput,
  CreateCodingInput,
  CreateNoteInput,
  UpdateCodingInput,
  CreateCollectionInput,
  DocumentRecord,
  DocumentWithText,
  Note,
  PageArea,
  UpdateCodeInput,
  UpdateCollectionInput,
  UpdateNoteInput
} from '@shared/types'
import { adjustCodings, relocalizarTrecho, type CodingUpdate } from '@shared/editAdjust'
import { normalizeRect } from '@shared/pdfArea'
import {
  computeMoveOrder,
  isNoopMove,
  validateParentChange
} from '@shared/codeTree'
import { pushHistory } from '../history/stack'
import type { MoveCodesInput, NoteAnchorStatus, NoteScope } from '@shared/types'
import { findConnectedCodings } from '../services/codingMerge'
import { getDb } from './index'
import {
  collectionMembers,
  collections,
  codes,
  codings,
  documentFiles,
  documents,
  notes
} from './schema'

function touchProject(): void {
  const db = getDb()
  db.run(
    sql`UPDATE project_meta SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = 1`
  )
}

function reinsertCodes(rows: Array<typeof codes.$inferSelect>): void {
  const db = getDb()
  for (const r of rows) {
    db.insert(codes).values(r).onConflictDoNothing().run()
  }
}

function reinsertCodings(rows: Array<typeof codings.$inferSelect>): void {
  const db = getDb()
  for (const r of rows) {
    db.insert(codings).values(r).onConflictDoNothing().run()
  }
}

function reinsertNotes(rows: Array<typeof notes.$inferSelect>): void {
  const db = getDb()
  for (const r of rows) {
    db.insert(notes).values(r).onConflictDoNothing().run()
  }
}

// ---------- Documents ----------

export function listDocuments(): DocumentRecord[] {
  const db = getDb()
  const rows = db
    .select({
      id: documents.id,
      guid: documents.guid,
      name: documents.name,
      originalFormat: documents.originalFormat,
      sourceFilename: documents.sourceFilename,
      charCount: documents.charCount,
      importedAt: documents.importedAt
    })
    .from(documents)
    .orderBy(asc(documents.name))
    .all()
  return rows as DocumentRecord[]
}

export function getDocument(id: number): DocumentWithText | null {
  const db = getDb()
  const row = db.select().from(documents).where(eq(documents.id, id)).get()
  return (row as DocumentWithText) ?? null
}

export interface DocumentFileInput {
  mimeType: string
  data: Uint8Array
}

export function createDocument(input: {
  name: string
  plainText: string
  originalFormat: string
  sourceFilename?: string | null
  /** O arquivo original, para o formato que é exibido como é (o PDF). */
  file?: DocumentFileInput | null
}): DocumentRecord {
  const db = getDb()
  const guid = uuid()
  const fileRow = (documentId: number): typeof documentFiles.$inferInsert | null =>
    input.file
      ? {
          documentId,
          mimeType: input.file.mimeType,
          data: Buffer.from(input.file.data),
          sha256: createHash('sha256').update(input.file.data).digest('hex')
        }
      : null
  // Documento e arquivo entram juntos: um PDF sem os bytes não teria o que
  // mostrar, e o texto sozinho pareceria um documento de texto qualquer.
  const id = db.transaction((tx) => {
    const res = tx
      .insert(documents)
      .values({
        guid,
        name: input.name,
        plainText: input.plainText,
        originalFormat: input.originalFormat,
        sourceFilename: input.sourceFilename ?? null,
        charCount: input.plainText.length
      })
      .run()
    const newId = Number(res.lastInsertRowid)
    const file = fileRow(newId)
    if (file) tx.insert(documentFiles).values(file).run()
    return newId
  })
  const created = getDocument(id) as DocumentWithText
  touchProject()
  const snapshot = { ...created }
  const snapshotFile = fileRow(id)
  pushHistory({
    label: `importar "${created.name}"`,
    undo: () => {
      getDb().delete(documents).where(eq(documents.id, snapshot.id)).run()
      touchProject()
    },
    redo: () => {
      getDb().transaction((tx) => {
        tx.insert(documents).values(snapshot).onConflictDoNothing().run()
        if (snapshotFile) tx.insert(documentFiles).values(snapshotFile).onConflictDoNothing().run()
      })
      touchProject()
    }
  })
  return created as DocumentRecord
}

/** Bytes do arquivo original do documento, ou null quando ele é só texto. */
export function getDocumentFile(id: number): { mimeType: string; data: Uint8Array } | null {
  const row = getDb()
    .select({ mimeType: documentFiles.mimeType, data: documentFiles.data })
    .from(documentFiles)
    .where(eq(documentFiles.documentId, id))
    .get()
  if (!row) return null
  return { mimeType: row.mimeType, data: new Uint8Array(row.data) }
}

export function renameDocument(id: number, name: string): void {
  const db = getDb()
  const before = getDocument(id)
  if (!before || before.name === name) return
  db.update(documents).set({ name }).where(eq(documents.id, id)).run()
  touchProject()
  const oldName = before?.name ?? ''
  pushHistory({
    label: `renomear documento`,
    undo: () => {
      getDb().update(documents).set({ name: oldName }).where(eq(documents.id, id)).run()
      touchProject()
    },
    redo: () => {
      getDb().update(documents).set({ name }).where(eq(documents.id, id)).run()
      touchProject()
    }
  })
}

export function updateDocumentText(id: number, newText: string): void {
  const current = getDocument(id)
  if (!current) return
  // O texto de um PDF vem do arquivo: editá-lo desalinharia as citações das
  // palavras que a página mostra. A interface nem oferece; isto é a garantia.
  if (current.originalFormat === 'pdf') {
    throw new Error('O texto de um PDF não pode ser editado.')
  }
  applyDocumentText(current, newText, { history: true })
}

/**
 * Troca o texto guardado de um PDF pelo que o leitor extraiu agora, levando
 * citações e notas junto. Só acontece quando a extração mudou (o pdf.js foi
 * atualizado, por exemplo): o texto guardado é o que as posições das citações
 * medem, e o leitor desenha as citações sobre o texto que ele extrai. Não entra
 * no desfazer, porque desfazer devolveria as posições que não batem mais.
 */
export function reconcilePdfText(id: number, extractedText: string): boolean {
  const current = getDocument(id)
  if (!current || current.originalFormat !== 'pdf') return false
  if (current.plainText === extractedText) return false
  applyDocumentText(current, extractedText, { history: false })
  return true
}

function applyDocumentText(
  current: DocumentWithText,
  newText: string,
  options: { history: boolean }
): void {
  const db = getDb()
  const id = current.id
  const oldText = current.plainText
  const beforeCodings = (db.select().from(codings).where(eq(codings.documentId, id)).all() as Array<typeof codings.$inferSelect>)
  const beforeNotes = (db.select().from(notes).where(eq(notes.documentId, id)).all() as Array<typeof notes.$inferSelect>)
  // A citação por área não mede texto: o retângulo fica onde está, e só a
  // âncora de ordenação precisa caber no texto novo.
  const todasAsCitacoes = listCodingsByDocument(id)
  const codingsList = todasAsCitacoes.filter((c) => c.area == null)
  const ancorasDeArea = todasAsCitacoes
    .filter((c) => c.area != null && c.startPos > newText.length)
    .map((c) => ({ id: c.id, startPos: newText.length, endPos: newText.length }))
  const { updates, removeIds } = adjustCodings(codingsList, current.plainText, newText)

  // As notas de trecho passam pelo mesmo pipeline de ajuste das citações.
  // A diferença: âncora invalidada não apaga a nota, só a desvincula,
  // preservando o conteúdo e o trecho original como referência.
  const anchoredNotes = listNotesByDocument(id).filter(
    (n): n is Note & { startPos: number; endPos: number } =>
      n.scope === 'excerpt' &&
      n.anchorStatus === 'attached' &&
      n.area == null &&
      n.startPos != null &&
      n.endPos != null
  )
  const notasDeAreaForaDoTexto = listNotesByDocument(id)
    .filter((n) => n.area != null && n.startPos != null && n.startPos > newText.length)
    .map((n) => ({ id: n.id, startPos: newText.length, endPos: newText.length }))
  const noteAdjust = adjustCodings(anchoredNotes, current.plainText, newText)

  // Antes de desistir de uma ancora, procura o trecho original no texto novo.
  // Mover um paragrafo apaga as posicoes mas preserva o texto: sem isto a
  // citacao era apagada e a nota desvinculada com o trecho inteiro ainda ali.
  const citacoesRelocalizadas: CodingUpdate[] = []
  const citacoesPerdidas: number[] = []
  // Os spans ocupados sao os de DESTINO, nao os de origem: as citacoes que
  // sobreviveram ja foram deslocadas por `adjustCodings` para posicoes novas.
  // Comparar contra as posicoes velhas deixava uma citacao relocalizada cair em
  // cima de outra que acabara de ser movida para ali -- o indice unico recusava,
  // a transacao inteira fazia rollback e SALVAR O TEXTO FALHAVA. Antes desta
  // relocalizacao existir, a citacao era apagada e o texto salvava.
  const destino = new Map(
    codingsList.map((c) => [c.id, { codeId: c.codeId, startPos: c.startPos, endPos: c.endPos }])
  )
  for (const u of updates) {
    const d = destino.get(u.id)
    if (d) {
      d.startPos = u.startPos
      d.endPos = u.endPos
    }
  }
  for (const rid of removeIds) destino.delete(rid)
  const ocupados = new Set(
    [...destino.values()].map((d) => `${d.codeId}:${d.startPos}:${d.endPos}`)
  )
  for (const rid of removeIds) {
    const c = codingsList.find((x) => x.id === rid)
    const achado = c
      ? relocalizarTrecho(current.plainText.slice(c.startPos, c.endPos), newText)
      : null
    // o indice unico (documento, codigo, inicio, fim) recusaria uma citacao
    // que caisse em cima de outra igual: nesse caso ela e mesmo duplicata
    if (c && achado && !ocupados.has(`${c.codeId}:${achado.startPos}:${achado.endPos}`)) {
      ocupados.add(`${c.codeId}:${achado.startPos}:${achado.endPos}`)
      citacoesRelocalizadas.push({ id: rid, ...achado })
    } else {
      citacoesPerdidas.push(rid)
    }
  }

  const notasRelocalizadas: CodingUpdate[] = []
  const detachedSnapshots = new Map<number, string>()
  for (const noteId of noteAdjust.removeIds) {
    const note = anchoredNotes.find((n) => n.id === noteId)
    if (!note) continue
    const trecho = current.plainText.slice(note.startPos, note.endPos)
    const achado = relocalizarTrecho(trecho, newText)
    if (achado) notasRelocalizadas.push({ id: noteId, ...achado })
    else detachedSnapshots.set(noteId, trecho)
  }

  db.transaction((tx) => {
    tx.update(documents)
      .set({ plainText: newText, charCount: newText.length })
      .where(eq(documents.id, id))
      .run()
    for (const rid of citacoesPerdidas) {
      tx.delete(codings).where(eq(codings.id, rid)).run()
    }
    for (const u of [...updates, ...citacoesRelocalizadas, ...ancorasDeArea]) {
      tx.update(codings)
        .set({ startPos: u.startPos, endPos: u.endPos })
        .where(eq(codings.id, u.id))
        .run()
    }
    for (const u of [...noteAdjust.updates, ...notasRelocalizadas, ...notasDeAreaForaDoTexto]) {
      tx.update(notes)
        .set({ startPos: u.startPos, endPos: u.endPos })
        .where(eq(notes.id, u.id))
        .run()
    }
    for (const noteId of detachedSnapshots.keys()) {
      tx.update(notes)
        .set({
          anchorStatus: 'detached',
          anchorText: detachedSnapshots.get(noteId) ?? null,
          // Zera junto, igual o importador faz. Manter as posicoes antigas
          // deixava a nota apontando para um trecho que o texto nao tem mais, e
          // so a ordem das verificacoes na interface impedia alguem de ler isso
          // como se fosse valido.
          startPos: null,
          endPos: null
        })
        .where(eq(notes.id, noteId))
        .run()
    }
  })
  touchProject()
  if (!options.history) return
  const afterCodings = (getDb().select().from(codings).where(eq(codings.documentId, id)).all() as Array<typeof codings.$inferSelect>)
  const afterNotes = (getDb().select().from(notes).where(eq(notes.documentId, id)).all() as Array<typeof notes.$inferSelect>)
  const docName = current.name
  pushHistory({
    label: `editar texto de "${docName}"`,
    undo: () => {
      const db2 = getDb()
      db2.transaction((tx) => {
        tx.update(documents).set({ plainText: oldText, charCount: oldText.length }).where(eq(documents.id, id)).run()
        tx.delete(codings).where(eq(codings.documentId, id)).run()
        for (const r of beforeCodings) tx.insert(codings).values(r).onConflictDoNothing().run()
        tx.delete(notes).where(eq(notes.documentId, id)).run()
        for (const r of beforeNotes) tx.insert(notes).values(r).onConflictDoNothing().run()
      })
      touchProject()
    },
    redo: () => {
      const db2 = getDb()
      db2.transaction((tx) => {
        tx.update(documents).set({ plainText: newText, charCount: newText.length }).where(eq(documents.id, id)).run()
        tx.delete(codings).where(eq(codings.documentId, id)).run()
        for (const r of afterCodings) tx.insert(codings).values(r).onConflictDoNothing().run()
        tx.delete(notes).where(eq(notes.documentId, id)).run()
        for (const r of afterNotes) tx.insert(notes).values(r).onConflictDoNothing().run()
      })
      touchProject()
    }
  })
}

export function deleteDocument(id: number): void {
  const db = getDb()
  const snapshot = getDocument(id)
  const snapshotCodings = (db.select().from(codings).where(eq(codings.documentId, id)).all() as Array<typeof codings.$inferSelect>)
  const snapshotNotes = (db.select().from(notes).where(eq(notes.documentId, id)).all() as Array<typeof notes.$inferSelect>)
  // O arquivo sai junto por cascata; sem guardá-lo, desfazer a exclusão
  // traria de volta um PDF sem página nenhuma para mostrar.
  const snapshotFile = db.select().from(documentFiles).where(eq(documentFiles.documentId, id)).get()
  db.delete(documents).where(eq(documents.id, id)).run()
  touchProject()
  if (!snapshot) return
  const docName = snapshot.name
  pushHistory({
    label: `excluir "${docName}"`,
    undo: () => {
      const db2 = getDb()
      db2.transaction((tx) => {
        tx.insert(documents).values(snapshot).onConflictDoNothing().run()
        if (snapshotFile) tx.insert(documentFiles).values(snapshotFile).onConflictDoNothing().run()
        for (const r of snapshotCodings) tx.insert(codings).values(r).onConflictDoNothing().run()
        for (const r of snapshotNotes) tx.insert(notes).values(r).onConflictDoNothing().run()
      })
      touchProject()
    },
    redo: () => {
      getDb().delete(documents).where(eq(documents.id, id)).run()
      touchProject()
    }
  })
}

// ---------- Codes ----------

export function listCodes(): CodeWithCount[] {
  const db = getDb()
  const rows = db
    .select({
      id: codes.id,
      guid: codes.guid,
      name: codes.name,
      color: codes.color,
      description: codes.description,
      parentId: codes.parentId,
      isCategory: codes.isCategory,
      sortOrder: codes.sortOrder,
      createdAt: codes.createdAt,
      usageCount: sql<number>`cast(count(${codings.id}) as integer)`
    })
    .from(codes)
    .leftJoin(codings, eq(codings.codeId, codes.id))
    .groupBy(codes.id)
    .orderBy(asc(codes.sortOrder), asc(codes.name))
    .all()
  return rows.map((row) => ({
    ...row,
    usageCount: Number(row.usageCount)
  }))
}

function getCode(id: number): Code {
  const db = getDb()
  return db.select().from(codes).where(eq(codes.id, id)).get() as Code
}

type Tx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0]

/**
 * Categoria que perdeu o último filho volta a ser código. Só passa por aqui
 * quem perdeu filho: categoria criada vazia continua categoria. Devolve as que
 * voltaram, para o desfazer marcá-las de novo antes de devolver os filhos.
 */
function revertEmptiedCategories(tx: Tx, parentIds: Array<number | null | undefined>): number[] {
  const reverted: number[] = []
  for (const id of new Set(parentIds)) {
    if (id == null) continue
    const parent = tx.select({ isCategory: codes.isCategory }).from(codes).where(eq(codes.id, id)).get()
    if (!parent?.isCategory) continue
    if (tx.select({ id: codes.id }).from(codes).where(eq(codes.parentId, id)).get()) continue
    tx.update(codes).set({ isCategory: false }).where(eq(codes.id, id)).run()
    reverted.push(id)
  }
  return reverted
}

function markCategories(tx: Tx, ids: number[]): void {
  for (const id of ids) tx.update(codes).set({ isCategory: true }).where(eq(codes.id, id)).run()
}

export function createCode(input: CreateCodeInput): Code {
  const db = getDb()
  let parentWasCategory = false
  if (input.isCategory && input.parentId != null) throw new Error('Uma categoria deve ficar no 1º nível.')
  if (input.parentId != null) {
    const all = db.select().from(codes).all() as Code[]
    const byId = new Map(all.map((c) => [c.id, c]))
    const target = byId.get(input.parentId)
    if (!target) throw new Error('Categoria de destino não encontrada.')
    parentWasCategory = target.isCategory ?? false
    if (target.parentId != null) {
      throw new Error('O destino precisa ser uma categoria de 1º nível (sem criar 3º nível).')
    }
  }
  const guid = uuid()
  // Nasce no fim do seu nível: com sort_order 0 ele cairia no meio da lista
  // por ordem alfabética, não onde o usuário acabou de criar.
  const siblings = db.select().from(codes).all() as Code[]
  const nextOrder =
    siblings
      .filter((c) => c.parentId === (input.parentId ?? null))
      .reduce((max, c) => Math.max(max, c.sortOrder), -1) + 1
  const res = db.transaction((tx) => {
    if (input.parentId != null) {
      tx.update(codes).set({ isCategory: true }).where(eq(codes.id, input.parentId)).run()
    }
    return tx.insert(codes).values({
      guid,
      name: input.name,
      color: input.color,
      description: input.description ?? null,
      parentId: input.parentId ?? null,
      isCategory: input.isCategory ?? false,
      sortOrder: nextOrder
    })
    .run()
  })
  touchProject()
  const created = getCode(Number(res.lastInsertRowid))
  pushHistory({
    label: `criar ${created.isCategory ? 'categoria' : 'código'} "${created.name}"`,
    undo: () => {
      getDb().transaction((tx) => {
        tx.delete(codes).where(eq(codes.id, created.id)).run()
        if (created.parentId != null && !parentWasCategory) {
          tx.update(codes).set({ isCategory: false }).where(eq(codes.id, created.parentId)).run()
        }
      })
      touchProject()
    },
    redo: () => {
      getDb().transaction((tx) => {
        if (created.parentId != null) {
          tx.update(codes).set({ isCategory: true }).where(eq(codes.id, created.parentId)).run()
        }
        tx.insert(codes).values(created).onConflictDoNothing().run()
      })
      touchProject()
    }
  })
  return created
}

export function updateCode(input: UpdateCodeInput): void {
  const db = getDb()
  let parentWasCategory = false
  if (input.parentId !== undefined) {
    const all = db.select().from(codes).all() as Code[]
    validateParentChange(all, input.id, input.parentId)
    parentWasCategory = all.find((c) => c.id === input.parentId)?.isCategory ?? false
  }
  const before = getCode(input.id)
  if (!before) throw new Error('Código não encontrado.')
  const patch: Record<string, unknown> = {}
  if (input.name !== undefined) patch.name = input.name
  if (input.color !== undefined) patch.color = input.color
  if (input.description !== undefined) patch.description = input.description
  if (input.parentId !== undefined) patch.parentId = input.parentId
  if (input.sortOrder !== undefined) patch.sortOrder = input.sortOrder
  if (Object.keys(patch).length === 0) return
  const unchanged = Object.entries(patch).every(
    ([k, v]) => (before as unknown as Record<string, unknown>)[k] === v
  )
  if (unchanged) return
  const leftParent = input.parentId !== undefined && input.parentId !== before.parentId ? before.parentId : null
  let emptied: number[] = []
  db.transaction((tx) => {
    if (input.parentId != null) tx.update(codes).set({ isCategory: true }).where(eq(codes.id, input.parentId)).run()
    tx.update(codes).set(patch).where(eq(codes.id, input.id)).run()
    emptied = revertEmptiedCategories(tx, [leftParent])
  })
  touchProject()
  const after = getCode(input.id)
  const beforeSnap = { ...before }
  const afterSnap = { ...after }
  const isMove = input.parentId !== undefined && Object.keys(patch).length === 1
  pushHistory({
    label: isMove
      ? input.parentId == null
        ? `remover "${after.name}" da categoria`
        : `mover "${after.name}"`
      : `editar código "${after.name}"`,
    undo: () => {
      getDb().transaction((tx) => markCategories(tx, emptied))
      getDb().update(codes).set({
        name: beforeSnap.name,
        color: beforeSnap.color,
        description: beforeSnap.description,
        parentId: beforeSnap.parentId,
        sortOrder: beforeSnap.sortOrder
      }).where(eq(codes.id, beforeSnap.id)).run()
      if (input.parentId != null && !parentWasCategory) {
        getDb().update(codes).set({ isCategory: false }).where(eq(codes.id, input.parentId)).run()
      }
      touchProject()
    },
    redo: () => {
      if (input.parentId != null) getDb().update(codes).set({ isCategory: true }).where(eq(codes.id, input.parentId)).run()
      getDb().update(codes).set({
        name: afterSnap.name,
        color: afterSnap.color,
        description: afterSnap.description,
        parentId: afterSnap.parentId,
        sortOrder: afterSnap.sortOrder
      }).where(eq(codes.id, afterSnap.id)).run()
      getDb().transaction((tx) => revertEmptiedCategories(tx, [leftParent]))
      touchProject()
    }
  })
}

// Movimentação atômica de N códigos: valida tudo antes, aplica em transação.
// Preserva ID/GUID, citações e memberships (nunca delete+recreate).
export function moveCodes(input: MoveCodesInput): void {
  const db = getDb()
  const all = db.select().from(codes).all() as Code[]
  const unique = [...new Set(input.ids)]
  if (unique.length === 0) return
  for (const id of unique) {
    validateParentChange(all, id, input.parentId)
  }
  // Soltar onde já estava não é erro nem movimento: sai antes de tocar no
  // banco e no histórico, para o desfazer não ganhar passos vazios.
  if (
    isNoopMove(all, unique, {
      parentId: input.parentId,
      anchorId: input.anchorId,
      position: input.position
    })
  ) {
    return
  }
  const { ordered } = computeMoveOrder(
    all,
    unique,
    input.parentId,
    input.anchorId,
    input.position
  )
  const parentWasCategory = all.find((c) => c.id === input.parentId)?.isCategory ?? false

  // Um sort_order novo para todos os irmãos do destino: é o que faz a lista
  // obedecer à ordem escolhida no arrasto em vez de ao alfabeto.
  const before = new Map<number, { parentId: number | null; sortOrder: number }>()
  for (const c of all) {
    if (c.parentId === input.parentId || unique.includes(c.id)) {
      before.set(c.id, { parentId: c.parentId, sortOrder: c.sortOrder })
    }
  }
  const leftParents = all.filter((c) => unique.includes(c.id) && c.parentId !== input.parentId).map((c) => c.parentId)
  let emptied: number[] = []
  db.transaction((tx) => {
    if (input.parentId != null) tx.update(codes).set({ isCategory: true }).where(eq(codes.id, input.parentId)).run()
    ordered.forEach((code, position) => {
      if (unique.includes(code.id)) {
        tx.update(codes)
          .set({ parentId: input.parentId, sortOrder: position })
          .where(eq(codes.id, code.id))
          .run()
      } else if (code.sortOrder !== position) {
        tx.update(codes)
          .set({ sortOrder: position })
          .where(eq(codes.id, code.id))
          .run()
      }
    })
    emptied = revertEmptiedCategories(tx, leftParents)
  })
  touchProject()
  const snapshot = [...before.entries()]
  const afterParent = input.parentId
  const count = unique.length
  pushHistory({
    label: afterParent == null ? `remover ${count} da categoria` : `mover ${count} código${count > 1 ? 's' : ''}`,
    undo: () => {
      const db2 = getDb()
      db2.transaction((tx) => {
        markCategories(tx, emptied)
        for (const [id, prev] of snapshot) {
          tx.update(codes)
            .set({ parentId: prev.parentId, sortOrder: prev.sortOrder })
            .where(eq(codes.id, id))
            .run()
        }
        if (afterParent != null && !parentWasCategory) {
          tx.update(codes).set({ isCategory: false }).where(eq(codes.id, afterParent)).run()
        }
      })
      touchProject()
    },
    redo: () => {
      const db2 = getDb()
      db2.transaction((tx) => {
        if (afterParent != null) tx.update(codes).set({ isCategory: true }).where(eq(codes.id, afterParent)).run()
        ordered.forEach((code, position) => {
          if (unique.includes(code.id)) {
            tx.update(codes)
              .set({ parentId: afterParent, sortOrder: position })
              .where(eq(codes.id, code.id))
              .run()
          } else if (code.sortOrder !== position) {
            tx.update(codes)
              .set({ sortOrder: position })
              .where(eq(codes.id, code.id))
              .run()
          }
        })
        revertEmptiedCategories(tx, leftParents)
      })
      touchProject()
    }
  })
}

// Ação composta atômica: criar grupo + reparentar o código de origem.
// Um único comando no histórico (desfazer remove o grupo e restaura o pai).
export function createGroupCode(name: string, color: string, codeId: number, collectionId?: number): Code {
  const all = getDb().select().from(codes).all() as Code[]
  const origin = all.find((c) => c.id === codeId)
  if (!origin) throw new Error('Código de origem não encontrado.')
  if (origin.parentId != null || origin.isCategory || all.some((c) => c.parentId === codeId)) {
    throw new Error('Só um código solto sem filhos pode virar categoria.')
  }
  return createGroupFromCodes(name, color, [codeId], collectionId)
}

// Mesmo comando, com vários códigos: é o "unir códigos em um grupo" do arrasto.
// Todos entram como filhos do grupo novo e o grupo nasce na raiz.
export function createGroupFromCodes(
  name: string,
  color: string,
  codeIds: number[],
  collectionId?: number
): Code {
  const db = getDb()
  const unique = [...new Set(codeIds)]
  if (unique.length === 0) throw new Error('Escolha ao menos um código.')
  const all = db.select().from(codes).all() as Code[]
  const members = unique.map((id) => {
    const code = all.find((c) => c.id === id)
    if (!code) throw new Error('Código não encontrado.')
    if (code.isCategory || all.some((c) => c.parentId === id)) {
      throw new Error(`"${code.name}" já é uma categoria e não pode entrar em outra.`)
    }
    return code
  })
  const guid = uuid()
  // O grupo nasce onde os membros estavam, nao no comeco da lista. Sem isto ele
  // caia no DEFAULT 0 do schema e saltava para o topo, longe do gesto que o
  // criou -- o mesmo descuido que o createCode evita de proposito logo acima.
  const naRaiz = members.filter((m) => m.parentId === null)
  const sortOrder =
    naRaiz.length > 0
      ? Math.min(...naRaiz.map((m) => m.sortOrder))
      : all.filter((c) => c.parentId === null).reduce((max, c) => Math.max(max, c.sortOrder), -1) + 1
  let group!: Code
  let emptied: number[] = []
  db.transaction((tx) => {
    const res = tx
      .insert(codes)
      .values({ guid, name, color, description: null, parentId: null, isCategory: true, sortOrder })
      .run()
    group = tx
      .select()
      .from(codes)
      .where(eq(codes.id, Number(res.lastInsertRowid)))
      .get() as Code
    if (collectionId != null) {
      tx.insert(collectionMembers).values({ collectionId, codeId: group.id }).run()
    }
    members.forEach((member, position) => {
      tx.update(codes)
        .set({ parentId: group.id, sortOrder: position })
        .where(eq(codes.id, member.id))
        .run()
    })
    emptied = revertEmptiedCategories(tx, members.map((m) => m.parentId))
  })
  touchProject()
  const groupSnap = { ...group }
  const previous = members.map((m) => ({ parentId: m.parentId, sortOrder: m.sortOrder }))
  const ids = members.map((m) => m.id)
  pushHistory({
    label: `criar categoria "${name}"`,
    undo: () => {
      const db2 = getDb()
      db2.transaction((tx) => {
        markCategories(tx, emptied)
        ids.forEach((id, index) => {
          tx.update(codes).set(previous[index]).where(eq(codes.id, id)).run()
        })
        tx.delete(codes).where(eq(codes.id, groupSnap.id)).run()
      })
      touchProject()
    },
    redo: () => {
      const db2 = getDb()
      db2.transaction((tx) => {
        tx.insert(codes).values(groupSnap).onConflictDoNothing().run()
        if (collectionId != null) {
          tx.insert(collectionMembers).values({ collectionId, codeId: groupSnap.id }).run()
        }
        ids.forEach((id, position) => {
          tx.update(codes)
            .set({ parentId: groupSnap.id, sortOrder: position })
            .where(eq(codes.id, id))
            .run()
        })
        revertEmptiedCategories(tx, previous.map((p) => p.parentId))
      })
      touchProject()
    }
  })
  return group
}

export function deleteCode(id: number): void {
  const db = getDb()
  const all = db.select().from(codes).all() as Code[]
  // Subárvore por BFS (o CASCADE do banco apagaria o resto sem snapshot).
  const doomed = new Set<number>([id])
  let grew = true
  while (grew) {
    grew = false
    for (const c of all) {
      if (c.parentId != null && doomed.has(c.parentId) && !doomed.has(c.id)) {
        doomed.add(c.id)
        grew = true
      }
    }
  }
  const codeRows = all.filter((c) => doomed.has(c.id))
  const codingRows = (db.select().from(codings).all() as Array<typeof codings.$inferSelect>).filter((r) => doomed.has(r.codeId))
  const memberRows = (db.select().from(collectionMembers).all() as Array<typeof collectionMembers.$inferSelect>).filter((r) => doomed.has(r.codeId))
  const deletedName = all.find((c) => c.id === id)?.name ?? ''
  const parentId = all.find((c) => c.id === id)?.parentId ?? null
  let emptied: number[] = []
  db.transaction((tx) => {
    tx.delete(codes).where(eq(codes.id, id)).run()
    emptied = revertEmptiedCategories(tx, [parentId])
  })
  touchProject()
  pushHistory({
    label: `excluir código "${deletedName}"`,
    undo: () => {
      const db2 = getDb()
      db2.transaction((tx) => {
        // Restaura pais antes dos filhos (ordem topológica: vale para
        // qualquer profundidade, ex. árvores de QDPX importado).
        const byId = new Map(codeRows.map((r) => [r.id, r]))
        const depthOf = (rowId: number): number => {
          let d = 0
          let cur = byId.get(rowId)
          while (cur?.parentId != null && byId.has(cur.parentId)) {
            d += 1
            cur = byId.get(cur.parentId)
          }
          return d
        }
        markCategories(tx, emptied)
        const ordered = [...codeRows].sort((a, b) => depthOf(a.id) - depthOf(b.id))
        for (const r of ordered) tx.insert(codes).values(r).onConflictDoNothing().run()
        for (const r of codingRows) tx.insert(codings).values(r).onConflictDoNothing().run()
        for (const r of memberRows) tx.insert(collectionMembers).values(r).onConflictDoNothing().run()
      })
      touchProject()
    },
    redo: () => {
      getDb().transaction((tx) => {
        tx.delete(codes).where(eq(codes.id, id)).run()
        revertEmptiedCategories(tx, [parentId])
      })
      touchProject()
    }
  })
}

// ---------- Groups ----------

export function listCollections(): Collection[] {
  const db = getDb()
  return db
    .select()
    .from(collections)
    .orderBy(asc(collections.sortOrder), asc(collections.name))
    .all() as Collection[]
}

function getCollection(id: number): Collection {
  const db = getDb()
  return db
    .select()
    .from(collections)
    .where(eq(collections.id, id))
    .get() as Collection
}

export function createCollection(input: CreateCollectionInput): Collection {
  const db = getDb()
  const guid = uuid()
  const res = db
    .insert(collections)
    .values({
      guid,
      name: input.name,
      description: input.description ?? null
    })
    .run()
  const created = getCollection(Number(res.lastInsertRowid))
  touchProject()
  pushHistory({
    label: `criar grupo "${created.name}"`,
    undo: () => {
      getDb().delete(collections).where(eq(collections.id, created.id)).run()
      touchProject()
    },
    redo: () => {
      getDb().insert(collections).values(created).onConflictDoNothing().run()
      touchProject()
    }
  })
  return created
}

export function updateCollection(input: UpdateCollectionInput): void {
  const db = getDb()
  const before = getCollection(input.id)
  const patch: Record<string, unknown> = {}
  if (input.name !== undefined) patch.name = input.name
  if (input.description !== undefined) patch.description = input.description
  if (input.sortOrder !== undefined) patch.sortOrder = input.sortOrder
  if (Object.keys(patch).length === 0) return
  if (Object.entries(patch).every(([key, value]) => (before as unknown as Record<string, unknown>)[key] === value)) return
  db.update(collections).set(patch).where(eq(collections.id, input.id)).run()
  touchProject()
  const after = getCollection(input.id)
  const b = { ...before }
  const a = { ...after }
  pushHistory({
    label: `editar grupo "${a.name}"`,
    undo: () => {
      getDb().update(collections).set({ name: b.name, description: b.description, sortOrder: b.sortOrder }).where(eq(collections.id, b.id)).run()
      touchProject()
    },
    redo: () => {
      getDb().update(collections).set({ name: a.name, description: a.description, sortOrder: a.sortOrder }).where(eq(collections.id, a.id)).run()
      touchProject()
    }
  })
}

export function deleteCollection(id: number): void {
  const db = getDb()
  const snapshot = getCollection(id)
  const snapshotMembers = (db.select().from(collectionMembers).where(eq(collectionMembers.collectionId, id)).all() as Array<typeof collectionMembers.$inferSelect>)
  db.delete(collections).where(eq(collections.id, id)).run()
  touchProject()
  if (!snapshot) return
  const snap = { ...snapshot }
  pushHistory({
    label: `excluir grupo "${snap.name}"`,
    undo: () => {
      const db2 = getDb()
      db2.transaction((tx) => {
        tx.insert(collections).values(snap).onConflictDoNothing().run()
        for (const r of snapshotMembers) tx.insert(collectionMembers).values(r).onConflictDoNothing().run()
      })
      touchProject()
    },
    redo: () => {
      getDb().delete(collections).where(eq(collections.id, id)).run()
      touchProject()
    }
  })
}

export function listCollectionMembers(collectionId: number): number[] {
  const db = getDb()
  const rows = db
    .select({ codeId: collectionMembers.codeId })
    .from(collectionMembers)
    .where(eq(collectionMembers.collectionId, collectionId))
    .all()
  return rows.map((r) => r.codeId)
}

export function listAllCollectionMembers(): CollectionMember[] {
  const db = getDb()
  return db
    .select({
      collectionId: collectionMembers.collectionId,
      codeId: collectionMembers.codeId
    })
    .from(collectionMembers)
    .all()
}

export function addCollectionMember(collectionId: number, codeId: number): void {
  addCollectionMembers(collectionId, [codeId])
}

export function addCollectionMembers(collectionId: number, codeIds: number[]): void {
  const db = getDb()
  const members = db.transaction(() => {
    const added: CollectionMember[] = []
    for (const codeId of new Set(codeIds)) {
      const member = { collectionId, codeId }
      if (db.insert(collectionMembers).values(member).onConflictDoNothing().run().changes) {
        added.push(member)
      }
    }
    if (added.length > 0) touchProject()
    return added
  })
  if (members.length === 0) return
  pushHistory({
    label: 'adicionar ao grupo',
    undo: () => {
      const current = getDb()
      current.transaction(() => {
        for (const { codeId } of members) {
          current.delete(collectionMembers).where(
            and(eq(collectionMembers.collectionId, collectionId), eq(collectionMembers.codeId, codeId))
          ).run()
        }
        touchProject()
      })
    },
    redo: () => {
      const current = getDb()
      current.transaction(() => {
        for (const member of members) current.insert(collectionMembers).values(member).onConflictDoNothing().run()
        touchProject()
      })
    }
  })
}

export function removeCollectionMember(collectionId: number, codeId: number): void {
  const db = getDb()
  const existed = db.select().from(collectionMembers).where(
    and(eq(collectionMembers.collectionId, collectionId), eq(collectionMembers.codeId, codeId))
  ).get()
  db.delete(collectionMembers)
    .where(
      and(
        eq(collectionMembers.collectionId, collectionId),
        eq(collectionMembers.codeId, codeId)
      )
    )
    .run()
  touchProject()
  if (!existed) return
  pushHistory({
    label: `remover do grupo`,
    undo: () => {
      getDb().insert(collectionMembers).values({ collectionId, codeId }).onConflictDoNothing().run()
      touchProject()
    },
    redo: () => {
      getDb().delete(collectionMembers).where(
        and(eq(collectionMembers.collectionId, collectionId), eq(collectionMembers.codeId, codeId))
      ).run()
      touchProject()
    }
  })
}

// ---------- Codings ----------

export function listAllCodings(): Coding[] {
  const db = getDb()
  return db.select().from(codings).all() as Coding[]
}

export function listCodingsByDocument(documentId: number): Coding[] {
  const db = getDb()
  return db
    .select()
    .from(codings)
    .where(eq(codings.documentId, documentId))
    .orderBy(asc(codings.startPos))
    .all() as Coding[]
}

// Citações com o nome e a cor do código e o texto do trecho. Sem `codeId`,
// todas as do projeto: é o que as tabelas de análise usam para contar e para
// listar as citações de uma célula.
function selectCodingsWithText(codeId: number | null): CodingWithCode[] {
  const db = getDb()
  const rows = db
    .select({
      id: codings.id,
      guid: codings.guid,
      documentId: codings.documentId,
      codeId: codings.codeId,
      startPos: codings.startPos,
      endPos: codings.endPos,
      area: codings.area,
      createdAt: codings.createdAt,
      codeName: codes.name,
      codeColor: codes.color,
      // a citação por área não tem texto: a lista mostra "Área · página N"
      text: sql<string>`CASE WHEN ${codings.area} IS NULL
        THEN substr(${documents.plainText}, ${codings.startPos} + 1, ${codings.endPos} - ${codings.startPos})
        ELSE '' END`
    })
    .from(codings)
    .innerJoin(codes, eq(codings.codeId, codes.id))
    .innerJoin(documents, eq(codings.documentId, documents.id))
    .where(codeId == null ? undefined : eq(codings.codeId, codeId))
    .orderBy(asc(codings.documentId), asc(codings.startPos))
    .all()
  return rows as CodingWithCode[]
}

export function listCodingsByCode(codeId: number): CodingWithCode[] {
  return selectCodingsWithText(codeId)
}

export function listAllCodingsWithText(): CodingWithCode[] {
  return selectCodingsWithText(null)
}

function getCoding(id: number): Coding {
  const db = getDb()
  return db.select().from(codings).where(eq(codings.id, id)).get() as Coding
}

export function createCoding(input: CreateCodingInput): Coding {
  // vale para texto e para área: a checagem vem antes de escolher o caminho
  const db = getDb()
  const code = getCode(input.codeId)
  if (!code) throw new Error('Código não encontrado.')
  if (code.isCategory || db.select({ id: codes.id }).from(codes).where(eq(codes.parentId, input.codeId)).get()) {
    throw new Error('Categorias não recebem citações. Escolha um código dentro da categoria.')
  }
  if (input.area) return createAreaCoding(input, input.area)
  const beforeRows = (db.select().from(codings).where(
    and(eq(codings.documentId, input.documentId), eq(codings.codeId, input.codeId))
  ).all() as Array<typeof codings.$inferSelect>)

  const result = db.transaction(() => {
    // a citação de texto só se funde com outra de texto, nunca com uma área
    const existing = (db
      .select()
      .from(codings)
      .where(
        and(
          eq(codings.documentId, input.documentId),
          eq(codings.codeId, input.codeId)
        )
      )
      .all() as Coding[]).filter((c) => c.area == null)

    const { ids: mergeIds, start, end } = findConnectedCodings(
      existing,
      input.startPos,
      input.endPos
    )

    if (mergeIds.length > 0) {
      const keeper = existing
        .filter((c) => mergeIds.includes(c.id))
        .reduce((a, b) => (a.id < b.id ? a : b))

      for (const id of mergeIds) {
        if (id !== keeper.id) {
          db.delete(codings).where(eq(codings.id, id)).run()
        }
      }

      db.update(codings)
        .set({ startPos: start, endPos: end })
        .where(eq(codings.id, keeper.id))
        .run()

      touchProject()
      return getCoding(keeper.id)
    }

    const guid = uuid()
    const res = db
      .insert(codings)
      .values({
        guid,
        documentId: input.documentId,
        codeId: input.codeId,
        startPos: input.startPos,
        endPos: input.endPos
      })
      .onConflictDoNothing()
      .run()

    touchProject()
    if (res.changes === 0) {
      const duplicate = db
        .select()
        .from(codings)
        .where(
          and(
            eq(codings.documentId, input.documentId),
            eq(codings.codeId, input.codeId),
            eq(codings.startPos, input.startPos),
            eq(codings.endPos, input.endPos),
            isNull(codings.area)
          )
        )
        .get()
      return duplicate as Coding
    }
    return getCoding(Number(res.lastInsertRowid))
  })
  const afterRows = (getDb().select().from(codings).where(
    and(eq(codings.documentId, input.documentId), eq(codings.codeId, input.codeId))
  ).all() as Array<typeof codings.$inferSelect>)
  const beforeSnap = beforeRows.map((r) => ({ ...r }))
  const afterSnap = afterRows.map((r) => ({ ...r }))
  // Sem mudança (duplicata exata): não empilha.
  if (beforeSnap.length !== afterSnap.length || afterSnap.some((r) => !beforeSnap.some((b) => b.id === r.id && b.startPos === r.startPos && b.endPos === r.endPos))) {
    pushHistory({
      label: `aplicar código`,
      undo: () => {
        const db2 = getDb()
        db2.transaction((tx) => {
          tx.delete(codings).where(and(eq(codings.documentId, input.documentId), eq(codings.codeId, input.codeId))).run()
          for (const r of beforeSnap) tx.insert(codings).values(r).onConflictDoNothing().run()
        })
        touchProject()
      },
      redo: () => {
        const db2 = getDb()
        db2.transaction((tx) => {
          tx.delete(codings).where(and(eq(codings.documentId, input.documentId), eq(codings.codeId, input.codeId))).run()
          for (const r of afterSnap) tx.insert(codings).values(r).onConflictDoNothing().run()
        })
        touchProject()
      }
    })
  }
  return result
}

export function updateCoding(input: UpdateCodingInput): Coding {
  const db = getDb()
  const before = getCoding(input.id)
  if (!before) throw new Error('Essa citação não existe mais.')
  // a área só troca por área: uma citação de texto não vira retângulo aqui
  const area = before.area != null && input.area ? validarArea(before.documentId, input.area) : before.area
  if (
    before.startPos === input.startPos &&
    before.endPos === input.endPos &&
    JSON.stringify(before.area) === JSON.stringify(area)
  ) {
    return before
  }
  db.update(codings)
    .set({ startPos: input.startPos, endPos: input.endPos, area })
    .where(eq(codings.id, input.id))
    .run()
  touchProject()
  const after = getCoding(input.id)
  const b = { ...before }
  pushHistory({
    label: area ? `ajustar área` : `ajustar citação`,
    undo: () => {
      getDb().update(codings).set({ startPos: b.startPos, endPos: b.endPos, area: b.area }).where(eq(codings.id, b.id)).run()
      touchProject()
    },
    redo: () => {
      getDb().update(codings).set({ startPos: input.startPos, endPos: input.endPos, area }).where(eq(codings.id, input.id)).run()
      touchProject()
    }
  })
  return after
}

/**
 * A área chega do leitor: a página precisa existir no documento (um PDF) e o
 * retângulo, ter cantos finitos. Os cantos saem em ordem.
 */
function validarArea(documentId: number, area: PageArea): PageArea {
  const doc = getDocument(documentId)
  if (!doc || doc.originalFormat !== 'pdf') {
    throw new Error('Só dá para marcar área num PDF.')
  }
  const nums = [area.page, area.x1, area.y1, area.x2, area.y2]
  if (!nums.every((n) => typeof n === 'number' && Number.isFinite(n)) || !Number.isInteger(area.page) || area.page < 0) {
    throw new Error('A área marcada é inválida.')
  }
  const r = normalizeRect(area)
  if (r.x2 - r.x1 <= 0 || r.y2 - r.y1 <= 0) throw new Error('A área marcada é inválida.')
  return { page: area.page, ...r }
}

function ancoraValida(documentId: number, pos: number): number {
  const len = getDocument(documentId)?.plainText.length ?? 0
  return Number.isInteger(pos) ? Math.max(0, Math.min(pos, len)) : 0
}

/**
 * Citação por área: não se funde com nada (dois retângulos que se tocam
 * continuam duas figuras) e só se recusa repetir o mesmo retângulo com o
 * mesmo código.
 */
function createAreaCoding(input: CreateCodingInput, rawArea: PageArea): Coding {
  const db = getDb()
  const area = validarArea(input.documentId, rawArea)
  const anchor = ancoraValida(input.documentId, input.startPos)
  const igual = (db
    .select()
    .from(codings)
    .where(and(eq(codings.documentId, input.documentId), eq(codings.codeId, input.codeId)))
    .all() as Coding[]).find((c) => c.area != null && mesmoRetangulo(c.area, area))
  if (igual) return igual
  const res = db
    .insert(codings)
    .values({
      guid: uuid(),
      documentId: input.documentId,
      codeId: input.codeId,
      startPos: anchor,
      endPos: anchor,
      area
    })
    .run()
  touchProject()
  const created = getCoding(Number(res.lastInsertRowid))
  const snap = { ...(db.select().from(codings).where(eq(codings.id, created.id)).get() as typeof codings.$inferSelect) }
  pushHistory({
    label: `aplicar código`,
    undo: () => {
      getDb().delete(codings).where(eq(codings.id, snap.id)).run()
      touchProject()
    },
    redo: () => {
      reinsertCodings([snap])
      touchProject()
    }
  })
  return created
}

function mesmoRetangulo(a: PageArea, b: PageArea): boolean {
  return a.page === b.page && a.x1 === b.x1 && a.y1 === b.y1 && a.x2 === b.x2 && a.y2 === b.y2
}

export function deleteCoding(id: number): void {
  const db = getDb()
  const snapshot = db.select().from(codings).where(eq(codings.id, id)).get() as typeof codings.$inferSelect | undefined
  db.delete(codings).where(eq(codings.id, id)).run()
  touchProject()
  if (!snapshot) return
  const snap = { ...snapshot }
  pushHistory({
    label: `remover citação`,
    undo: () => {
      reinsertCodings([snap])
      touchProject()
    },
    redo: () => {
      getDb().delete(codings).where(eq(codings.id, id)).run()
      touchProject()
    }
  })
}

// ---------- Notes ----------

function rowToNote(row: typeof notes.$inferSelect): Note {
  return {
    id: row.id,
    guid: row.guid,
    title: row.title,
    body: row.body,
    scope: row.scope as Note['scope'],
    documentId: row.documentId,
    startPos: row.startPos,
    endPos: row.endPos,
    anchorStatus: (row.anchorStatus ?? 'attached') as Note['anchorStatus'],
    anchorText: row.anchorText,
    area: row.area ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  }
}

export function listNotesByDocument(documentId: number): Note[] {
  const db = getDb()
  const rows = db
    .select()
    .from(notes)
    .where(
      and(eq(notes.documentId, documentId), sql`${notes.scope} != 'project'`)
    )
    .orderBy(asc(notes.createdAt))
    .all()
  return rows.map(rowToNote)
}

export function listProjectNotes(): Note[] {
  const db = getDb()
  const rows = db
    .select()
    .from(notes)
    .where(eq(notes.scope, 'project'))
    .orderBy(asc(notes.createdAt))
    .all()
  return rows.map(rowToNote)
}

function getNote(id: number): Note {
  const db = getDb()
  return rowToNote(
    db.select().from(notes).where(eq(notes.id, id)).get() as typeof notes.$inferSelect
  )
}

export function createNote(input: CreateNoteInput): Note {
  const db = getDb()
  const scope = input.scope

  let documentId: number | null = null
  let startPos: number | null = null
  let endPos: number | null = null

  if (scope === 'document' || scope === 'excerpt') {
    if (input.documentId == null) {
      throw new Error('A nota precisa de um documento.')
    }
    const doc = getDocument(input.documentId)
    if (!doc) {
      throw new Error('Documento não encontrado para a nota.')
    }
    documentId = doc.id
  }

  let area: PageArea | null = null
  if (scope === 'excerpt' && input.area) {
    area = validarArea(documentId!, input.area)
    startPos = endPos = ancoraValida(documentId!, input.startPos ?? 0)
  } else if (scope === 'excerpt') {
    if (input.startPos == null || input.endPos == null) {
      throw new Error('A nota de trecho precisa de um intervalo no texto.')
    }
    if (
      !Number.isInteger(input.startPos) ||
      !Number.isInteger(input.endPos) ||
      input.startPos < 0 ||
      input.endPos <= input.startPos ||
      input.endPos > (getDocument(documentId!)?.plainText.length ?? 0)
    ) {
      throw new Error('O trecho da nota é inválido para este documento.')
    }
    startPos = input.startPos
    endPos = input.endPos
  }

  const guid = uuid()
  const res = db
    .insert(notes)
    .values({
      guid,
      title: input.title ?? null,
      body: input.body ?? '',
      scope,
      documentId,
      startPos,
      endPos,
      area,
      anchorStatus: 'attached',
      anchorText: null
    })
    .run()
  touchProject()
  const created = getNote(Number(res.lastInsertRowid))
  const createdRow = (getDb().select().from(notes).where(eq(notes.id, created.id)).get() as typeof notes.$inferSelect)
  const snap = { ...createdRow }
  pushHistory({
    label: `criar nota`,
    undo: () => {
      getDb().delete(notes).where(eq(notes.id, snap.id)).run()
      touchProject()
    },
    redo: () => {
      reinsertNotes([snap])
      touchProject()
    }
  })
  return created
}

export function updateNote(input: UpdateNoteInput): Note {
  const db = getDb()
  // O cast mentia: `.get()` devolve undefined quando nao ha linha, e o getNote
  // la embaixo quebrava com "Cannot read properties of undefined". Apagar o
  // documento com o editor de nota aberto fazia todo autosave rejeitar e o
  // painel travar em erro permanente.
  const beforeRow = db.select().from(notes).where(eq(notes.id, input.id)).get() as
    | typeof notes.$inferSelect
    | undefined
  if (!beforeRow) throw new Error('Essa nota não existe mais.')
  const patch: {
    title?: string | null
    body?: string
    startPos?: number
    endPos?: number
    anchorStatus?: NoteAnchorStatus
    anchorText?: string | null
    area?: PageArea | null
    scope?: NoteScope
    updatedAt: string
  } = {
    updatedAt: new Date().toISOString()
  }
  if (input.title !== undefined) patch.title = input.title
  if (input.body !== undefined) patch.body = input.body
  // Religar: ate aqui 'attached' so era escrito ao criar a nota e ao importar,
  // entao uma nota desvinculada por uma edicao de texto nao tinha volta -- so
  // apagar e reescrever. O trecho original guardado na desvinculacao perde o
  // sentido assim que a ancora existe de novo.
  if (input.startPos !== undefined && input.endPos !== undefined) {
    patch.startPos = input.startPos
    patch.endPos = input.endPos
    // religar numa área do PDF, ou num trecho de texto (que desfaz a área)
    if (input.area && beforeRow.documentId != null) {
      patch.area = validarArea(beforeRow.documentId, input.area)
      patch.startPos = patch.endPos = ancoraValida(beforeRow.documentId, input.startPos)
    } else {
      patch.area = null
    }
    patch.anchorStatus = 'attached'
    patch.anchorText = null
    // nota que voltou de um .qdpx chega como nota de documento: religar
    // devolve o escopo junto, senao ela fica ancorada e fora da lista de trechos
    if (beforeRow?.documentId != null) patch.scope = 'excerpt'
  }
  db.update(notes).set(patch).where(eq(notes.id, input.id)).run()
  touchProject()
  const after = getNote(input.id)
  const b = { ...beforeRow }
  const afterRow = (getDb().select().from(notes).where(eq(notes.id, input.id)).get() as typeof notes.$inferSelect)
  const a = { ...afterRow }
  pushHistory({
      label: `editar nota`,
      // o autosave grava a cada pausa de digitacao: sem isto um memo longo
      // enchia a pilha de 100 e enterrava as acoes de verdade
      coalesceKey: `nota:${b.id}`,
      undo: () => {
        // a ancora vai junto: desfazer um religamento precisa devolver a nota
        // ao estado desvinculado, com o trecho original que ela guardava
        getDb().update(notes).set({
          title: b.title, body: b.body, updatedAt: b.updatedAt,
          startPos: b.startPos, endPos: b.endPos,
          anchorStatus: b.anchorStatus, anchorText: b.anchorText,
          area: b.area,
          // o scope tambem muda ao religar: sem ele o desfazer devolvia as
          // posicoes nulas mas deixava a nota como 'excerpt' ancorada e sem
          // trecho guardado -- invisivel na lista e sem a oferta de religar
          scope: b.scope
        }).where(eq(notes.id, b.id)).run()
        touchProject()
      },
      redo: () => {
        getDb().update(notes).set({
          title: a.title, body: a.body, updatedAt: a.updatedAt,
          startPos: a.startPos, endPos: a.endPos,
          anchorStatus: a.anchorStatus, anchorText: a.anchorText,
          area: a.area,
          scope: a.scope
        }).where(eq(notes.id, a.id)).run()
        touchProject()
      }
  })
  return after
}

export function deleteNote(id: number): void {
  const db = getDb()
  const snapshot = (db.select().from(notes).where(eq(notes.id, id)).get() as typeof notes.$inferSelect | undefined)
  db.delete(notes).where(eq(notes.id, id)).run()
  touchProject()
  if (!snapshot) return
  const snap = { ...snapshot }
  pushHistory({
    label: `excluir nota`,
    undo: () => {
      reinsertNotes([snap])
      touchProject()
    },
    redo: () => {
      getDb().delete(notes).where(eq(notes.id, id)).run()
      touchProject()
    }
  })
}
