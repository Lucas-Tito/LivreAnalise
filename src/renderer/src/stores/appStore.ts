import { create } from 'zustand'
import type {
  Code,
  Collection,
  CollectionMember,
  CodeWithCount,
  Coding,
  CreateCodeInput,
  CreateCollectionInput,
  CreateGroupInput,
  CreateGroupFromCodesInput,
  CreateNoteInput,
  DocumentRecord,
  DocumentWithText,
  Note,
  PageArea,
  ProjectMeta,
  RecentProjectWithStats,
  RenameProjectResult,
  UpdateCodeInput,
  UpdateCollectionInput,
  UpdateNoteInput,
  CreateAttributeInput,
  DocumentAttribute,
  DocumentAttributeValue,
  DocumentFolder,
  SetAttributeValueInput,
  UpdateAttributeInput,
  UpdateAttributeResult
} from '@shared/types'
import type { HistoryState } from '@shared/ipc'
import type { ProjectVersion } from '@shared/projectVersions'

interface AppState {
  project: ProjectMeta | null
  recents: RecentProjectWithStats[]
  documents: DocumentRecord[]
  currentDocument: DocumentWithText | null
  codes: CodeWithCount[]
  collections: Collection[]
  collectionMembers: CollectionMember[]
  codings: Coding[]
  lastUsedCodeId: number | null
  busy: boolean

  loadRecents: () => Promise<void>
  renameProject: (path: string, name: string) => Promise<RenameProjectResult>
  trashProject: (path: string) => Promise<void>
  bootstrap: () => Promise<void>
  createProject: () => Promise<void>
  openProject: () => Promise<void>
  openRecent: (path: string) => Promise<void>
  closeProject: () => Promise<void>

  refreshDocuments: () => Promise<void>
  importDocuments: () => Promise<void>
  selectDocument: (id: number) => Promise<boolean>
  renameDocument: (id: number, name: string) => Promise<void>
  updateDocumentText: (id: number, text: string) => Promise<void>
  deleteDocument: (id: number) => Promise<void>

  // Características e pastas: classificam o documento inteiro.
  attributes: DocumentAttribute[]
  attributeValues: DocumentAttributeValue[]
  folders: DocumentFolder[]
  refreshClassification: () => Promise<void>
  createAttribute: (input: CreateAttributeInput) => Promise<DocumentAttribute>
  updateAttribute: (input: UpdateAttributeInput) => Promise<UpdateAttributeResult>
  deleteAttribute: (id: number) => Promise<void>
  setDocumentAttributes: (documentId: number, values: SetAttributeValueInput[]) => Promise<void>
  createFolder: (name: string, parentId: number | null) => Promise<DocumentFolder>
  renameFolder: (id: number, name: string) => Promise<void>
  moveFolder: (id: number, parentId: number | null) => Promise<void>
  deleteFolder: (id: number) => Promise<void>
  moveDocumentsToFolder: (documentIds: number[], folderId: number | null) => Promise<void>

  refreshCodes: () => Promise<void>
  createCode: (input: CreateCodeInput) => Promise<Code>
  createGroup: (input: CreateGroupInput) => Promise<Code>
  createGroupFrom: (input: CreateGroupFromCodesInput) => Promise<Code>
  updateCode: (input: UpdateCodeInput) => Promise<void>
  deleteCode: (id: number) => Promise<void>
  moveCodes: (
    ids: number[],
    parentId: number | null,
    placement?: { anchorId?: number | null; position?: 'before' | 'after' | 'end' }
  ) => Promise<void>

  history: HistoryState
  refreshHistory: () => Promise<void>
  undo: () => Promise<string | null>
  redo: () => Promise<string | null>

  versions: ProjectVersion[]
  refreshVersions: () => Promise<void>
  createVersion: (label: string | null) => Promise<void>
  deleteVersion: (id: string) => Promise<void>
  restoreVersion: (id: string) => Promise<void>

  refreshCollections: () => Promise<void>
  createCollection: (input: CreateCollectionInput) => Promise<Collection>
  updateCollection: (input: UpdateCollectionInput) => Promise<void>
  deleteCollection: (id: number) => Promise<void>
  addCollectionMember: (collectionId: number, codeId: number) => Promise<void>
  addCollectionMembers: (collectionId: number, codeIds: number[]) => Promise<void>
  removeCollectionMember: (collectionId: number, codeId: number) => Promise<void>

  refreshCodings: () => Promise<void>
  /** `area`: citação por área num PDF; aí `startPos` = `endPos` é só a âncora. */
  addCoding: (codeId: number, startPos: number, endPos: number, area?: PageArea | null) => Promise<void>
  updateCoding: (id: number, startPos: number, endPos: number, area?: PageArea) => Promise<void>
  removeCoding: (id: number) => Promise<void>
  setLastUsedCode: (id: number) => void

  notesPanelOpen: boolean
  toggleNotesPanel: () => void
  documentNotes: Note[]
  projectNotes: Note[]
  navigateNoteId: number | null
  navigateToNote: (id: number) => void
  clearNavigateNote: () => void
  // Ocorrência em foco: fica no store para o painel de trechos mostrar
  // "2 de 7" e marcar a linha. `locateSeq` é o que dispara o scroll/piscar
  // na transcrição — separado do id para que localizar a MESMA ocorrência de
  // novo (F3 no fim da lista) volte a rolar, já que o id não muda.
  locateCodingId: number | null
  locateSeq: number
  locateOccurrence: (coding: Coding) => Promise<boolean>
  editorNoteId: number | null
  openNoteEditor: (id: number | null) => void
  refreshNotes: () => Promise<void>
  createNote: (input: CreateNoteInput) => Promise<Note>
  updateNote: (input: UpdateNoteInput) => Promise<Note>
  deleteNote: (id: number) => Promise<void>
  notesFlush: (() => Promise<void>) | null
  registerNotesFlush: (fn: (() => Promise<void>) | null) => void
  // Edição de texto do documento ainda não salva (#31). O TranscriptPanel
  // registra como salvar e descartar; quem vai sair do documento pergunta antes
  // pelo podeSairDoTexto, que abre o UnsavedTextDialog.
  textoSujo: boolean
  textoAcoes: { salvar: () => Promise<boolean>; descartar: () => void } | null
  saidaDoTexto: ((ok: boolean) => void) | null
  setTextoSujo: (sujo: boolean) => void
  registerTextoAcoes: (acoes: AppState['textoAcoes']) => void
  podeSairDoTexto: () => Promise<boolean>
  responderSaidaDoTexto: (ok: boolean) => void
}

async function refreshAfterHistory(
  get: () => AppState,
  set: (partial: Partial<AppState>) => void
): Promise<void> {
  const editorId = get().editorNoteId
  const editedNote = [...get().documentNotes, ...get().projectNotes].find((n) => n.id === editorId)
  await get().refreshDocuments()
  await get().refreshCodes()
  await get().refreshCollections()
  await get().refreshClassification()
  const current = get().currentDocument
  if (current) {
    // Recarrega texto + citações + notas do documento aberto.
    try {
      const doc = await window.api.documents.get(current.id)
      set({ currentDocument: doc })
      if (!doc) set({ navigateNoteId: null, editorNoteId: null, locateCodingId: null })
    } catch {
      set({ currentDocument: null, codings: [], navigateNoteId: null, editorNoteId: null, locateCodingId: null })
    }
    await get().refreshCodings()
  } else {
    set({ codings: [] })
  }
  await get().refreshNotes()
  const restoredNote = [...get().documentNotes, ...get().projectNotes].find((n) => n.id === editorId)
  if (editedNote && (!restoredNote || editedNote.title !== restoredNote.title || editedNote.body !== restoredNote.body)) {
    // O editor tem um rascunho local: fecha quando o histórico muda seu conteúdo.
    set({ editorNoteId: null })
  }
  await get().refreshHistory()
}

const EMPTY_CLASSIFICATION = {
  attributes: [] as DocumentAttribute[],
  attributeValues: [] as DocumentAttributeValue[],
  folders: [] as DocumentFolder[]
}

// Características e pastas dos documentos. Sem projeto aberto (ou com uma
// ponte que não as tem) a lista fica vazia em vez de derrubar o carregamento.
async function loadClassification(): Promise<typeof EMPTY_CLASSIFICATION> {
  try {
    const [attributes, attributeValues, folders] = await Promise.all([
      window.api.attributes.list(),
      window.api.attributes.values(),
      window.api.folders.list()
    ])
    return { attributes, attributeValues, folders }
  } catch {
    return { ...EMPTY_CLASSIFICATION }
  }
}

async function loadProjectData(set: (partial: Partial<AppState>) => void): Promise<void> {
  const [documents, codes, collections, collectionMembers, projectNotes] =
    await Promise.all([
      window.api.documents.list(),
      window.api.codes.list(),
      window.api.collections.list(),
      window.api.collections.allMembers(),
      window.api.notes.listProject()
    ])
  set({ documents, codes, collections, collectionMembers, projectNotes, ...(await loadClassification()) })
  try {
    set({ history: await window.api.history.state() })
  } catch {
    // sem projeto aberto o histórico não existe
  }
  try {
    set({ versions: await window.api.versions.list() })
  } catch {
    set({ versions: [] })
  }
}

function resetNotesState(): Partial<AppState> {
  return {
    documentNotes: [],
    projectNotes: [],
    navigateNoteId: null,
    locateCodingId: null,
    editorNoteId: null
  }
}

export const useAppStore = create<AppState>((set, get) => ({
  project: null,
  recents: [],
  documents: [],
  currentDocument: null,
  codes: [],
  collections: [],
  collectionMembers: [],
  ...EMPTY_CLASSIFICATION,
  codings: [],
  lastUsedCodeId: null,
  busy: false,
  notesPanelOpen: false,
  documentNotes: [],
  projectNotes: [],
  navigateNoteId: null,
  locateCodingId: null,
  locateSeq: 0,
  editorNoteId: null,
  notesFlush: null,
  history: { canUndo: false, canRedo: false, undoLabel: null, redoLabel: null },
  versions: [],

  loadRecents: async () => {
    const recents = await window.api.project.recents()
    set({ recents })
  },

  bootstrap: async () => {
    const project = await window.api.project.current()
    if (project) {
      set({ project })
      await loadProjectData(set)
    }
    await get().loadRecents()
  },

  renameProject: async (path, name) => {
    const result = await window.api.project.rename(path, name)
    await get().loadRecents()
    return result
  },

  trashProject: async (path) => {
    await window.api.project.trash(path)
    await get().loadRecents()
  },

  createProject: async () => {
    const result = await window.api.project.create()
    if (!result) return
    await get().notesFlush?.()
    set({
      project: result.meta,
      currentDocument: null,
      codings: [],
      documents: [],
      codes: [],
      collections: [],
      collectionMembers: [],
      ...EMPTY_CLASSIFICATION,
      ...resetNotesState()
    })
    await loadProjectData(set)
    await get().loadRecents()
  },

  // "Abrir projeto" aceita .liva e .qdpx (#41). O .qdpx vira um projeto novo e
  // volta com o relatório da importação.
  openProject: async () => {
    const result = await window.api.project.open()
    if (!result) return
    await get().notesFlush?.()
    set({
      project: result.meta,
      currentDocument: null,
      codings: [],
      documents: [],
      codes: [],
      collections: [],
      collectionMembers: [],
      ...EMPTY_CLASSIFICATION,
      ...resetNotesState()
    })
    await loadProjectData(set)
    await get().loadRecents()
    const skipped = result.report?.skipped ?? []
    if (result.report && skipped.length > 0) {
      alert(`Importado com ${result.report.codes} códigos, ${result.report.documents} documentos, ${result.report.codings} citações e ${result.report.notes} notas.\n\nIgnorado:\n- ${skipped.join('\n- ')}`)
    }
  },

  openRecent: async (path) => {
    const result = await window.api.project.openPath(path)
    if (!result) return
    await get().notesFlush?.()
    set({ project: result.meta, currentDocument: null, codings: [], ...resetNotesState() })
    await loadProjectData(set)
    await get().loadRecents()
  },

  closeProject: async () => {
    if (!(await get().podeSairDoTexto())) return
    await get().notesFlush?.()
    await window.api.project.close()
    set({
      project: null,
      documents: [],
      currentDocument: null,
      codes: [],
      collections: [],
      collectionMembers: [],
      ...EMPTY_CLASSIFICATION,
      codings: [],
      ...resetNotesState()
    })
    await get().loadRecents()
  },

  refreshDocuments: async () => {
    set({ documents: await window.api.documents.list() })
  },

  importDocuments: async () => {
    set({ busy: true })
    try {
      const { warnings } = await window.api.documents.import()
      await get().refreshDocuments()
      await get().refreshHistory()
      if (warnings.length > 0) alert(warnings.join('\n\n'))
    } finally {
      set({ busy: false })
    }
  },

  selectDocument: async (id) => {
    // O salvar do próprio texto chama selectDocument no mesmo documento para
    // recarregar; só trocar de documento é sair da edição.
    if (get().currentDocument?.id !== id && !(await get().podeSairDoTexto())) return false
    await get().notesFlush?.()
    const doc = await window.api.documents.get(id)
    // Documento apagado: manter o que esta aberto. Publicar `null` aqui
    // esvaziava a tela e fazia a pessoa perder o documento que estava lendo,
    // por causa de um clique num item de lista desatualizada.
    if (!doc) return false
    const [codings, documentNotes] = await Promise.all([
      window.api.codings.listByDocument(doc.id),
      window.api.notes.listByDocument(doc.id)
    ])
    // Publica tudo junto: medir o texto novo com as citações do documento
    // anterior pode criar colunas extras e deixar a faixa de códigos enorme.
    set({ currentDocument: doc, codings, documentNotes, navigateNoteId: null, editorNoteId: null })
    return true
  },

  renameDocument: async (id, name) => {
    await window.api.documents.rename(id, name)
    await get().refreshDocuments()
    const current = get().currentDocument
    if (current && current.id === id) {
      set({ currentDocument: { ...current, name } })
    }
    await get().refreshHistory()
  },

  updateDocumentText: async (id, text) => {
    await get().notesFlush?.()
    await window.api.documents.updateText(id, text)
    await get().refreshDocuments()
    const current = get().currentDocument
    if (current && current.id === id) {
      await get().selectDocument(id)
    }
    await get().refreshCodes()
    await get().refreshHistory()
  },

  deleteDocument: async (id) => {
    // Descobre a nota aberta no editor ANTES de mexer no estado: depois do
    // refresh ela sumiu da lista e nao da mais para saber de que documento era.
    const editorId = get().editorNoteId
    const editada = [...get().documentNotes, ...get().projectNotes].find((n) => n.id === editorId)

    await window.api.documents.delete(id)
    const current = get().currentDocument
    if (current && current.id === id) {
      set({ currentDocument: null, codings: [], documentNotes: [] })
    }
    // O cascade do banco apaga as notas do documento, mas o store continuava
    // com elas: o contador somava notas inexistentes, a lista mostrava notas
    // fantasmas, e o editor podia ficar aberto sobre uma nota que ja nao existe.
    if (editada && editada.documentId === id) {
      set({ editorNoteId: null, navigateNoteId: null })
    }
    await get().refreshDocuments()
    await get().refreshNotes()
    await get().refreshCodes()
    // os valores das características saem junto com o documento
    await get().refreshClassification()
    await get().refreshHistory()
  },

  refreshClassification: async () => {
    set(await loadClassification())
  },

  createAttribute: async (input) => {
    const created = await window.api.attributes.create(input)
    await get().refreshClassification()
    await get().refreshHistory()
    return created
  },

  updateAttribute: async (input) => {
    const result = await window.api.attributes.update(input)
    await get().refreshClassification()
    await get().refreshHistory()
    return result
  },

  deleteAttribute: async (id) => {
    await window.api.attributes.delete(id)
    await get().refreshClassification()
    await get().refreshHistory()
  },

  setDocumentAttributes: async (documentId, values) => {
    await window.api.attributes.setValues(documentId, values)
    await get().refreshClassification()
    await get().refreshHistory()
  },

  createFolder: async (name, parentId) => {
    const folder = await window.api.folders.create(name, parentId)
    await get().refreshClassification()
    await get().refreshHistory()
    return folder
  },

  renameFolder: async (id, name) => {
    await window.api.folders.rename(id, name)
    await get().refreshClassification()
    await get().refreshHistory()
  },

  moveFolder: async (id, parentId) => {
    await window.api.folders.move(id, parentId)
    await get().refreshClassification()
    await get().refreshHistory()
  },

  deleteFolder: async (id) => {
    await window.api.folders.delete(id)
    await get().refreshClassification()
    await get().refreshDocuments()
    await get().refreshHistory()
  },

  moveDocumentsToFolder: async (documentIds, folderId) => {
    await window.api.folders.moveDocuments(documentIds, folderId)
    await get().refreshDocuments()
    await get().refreshHistory()
  },

  refreshCodes: async () => {
    set({ codes: await window.api.codes.list() })
  },

  createCode: async (input) => {
    const code = await window.api.codes.create(input)
    await get().refreshCodes()
    await get().refreshHistory()
    return code
  },

  createGroup: async (input) => {
    const group = await window.api.codes.createGroup(input)
    await get().refreshCodes()
    if (input.collectionId != null) await get().refreshCollections()
    await get().refreshHistory()
    return group
  },

  // Une vários códigos em um grupo novo: um só comando, um só undo.
  createGroupFrom: async (input) => {
    const group = await window.api.codes.createGroupFrom(input)
    await get().refreshCodes()
    if (input.collectionId != null) await get().refreshCollections()
    await get().refreshHistory()
    return group
  },

  updateCode: async (input) => {
    await window.api.codes.update(input)
    await get().refreshCodes()
    await get().refreshHistory()
  },

  deleteCode: async (id) => {
    await window.api.codes.delete(id)
    await get().refreshCodes()
    await get().refreshCodings()
    await get().refreshHistory()
  },

  moveCodes: async (ids, parentId, placement) => {
    await window.api.codes.moveMany({
      ids,
      parentId,
      anchorId: placement?.anchorId ?? null,
      position: placement?.position ?? 'end'
    })
    await get().refreshCodes()
    await get().refreshHistory()
  },

  refreshHistory: async () => {
    try {
      set({ history: await window.api.history.state() })
    } catch {
      set({ history: { canUndo: false, canRedo: false, undoLabel: null, redoLabel: null } })
    }
  },

  undo: async () => {
    await get().notesFlush?.()
    const label = await window.api.history.undo()
    await refreshAfterHistory(get, set)
    return label
  },

  redo: async () => {
    await get().notesFlush?.()
    const label = await window.api.history.redo()
    await refreshAfterHistory(get, set)
    return label
  },

  refreshVersions: async () => {
    try {
      set({ versions: await window.api.versions.list() })
    } catch {
      set({ versions: [] })
    }
  },

  createVersion: async (label) => {
    await get().notesFlush?.()
    await window.api.versions.create(label)
    await get().refreshVersions()
  },

  deleteVersion: async (id) => {
    await window.api.versions.delete(id)
    await get().refreshVersions()
  },

  restoreVersion: async (id) => {
    if (!(await get().podeSairDoTexto())) return
    await get().notesFlush?.()
    const result = await window.api.versions.restore(id)
    if (!result) return
    set({
      project: result.meta,
      currentDocument: null,
      codings: [],
      documents: [],
      codes: [],
      collections: [],
      collectionMembers: [],
      ...EMPTY_CLASSIFICATION,
      documentNotes: [],
      projectNotes: [],
      navigateNoteId: null,
      editorNoteId: null,
      locateCodingId: null,
      versions: []
    })
    await loadProjectData(set)
    await get().refreshVersions()
    await get().loadRecents()
  },

  refreshCollections: async () => {
    const [collections, collectionMembers] = await Promise.all([
      window.api.collections.list(),
      window.api.collections.allMembers()
    ])
    set({ collections, collectionMembers })
  },

  createCollection: async (input) => {
    const collection = await window.api.collections.create(input)
    await get().refreshCollections()
    await get().refreshHistory()
    return collection
  },

  updateCollection: async (input) => {
    await window.api.collections.update(input)
    await get().refreshCollections()
    await get().refreshHistory()
  },

  deleteCollection: async (id) => {
    await window.api.collections.delete(id)
    await get().refreshCollections()
    await get().refreshHistory()
  },

  addCollectionMember: async (collectionId, codeId) => {
    await window.api.collections.addMember(collectionId, codeId)
    await get().refreshCollections()
    await get().refreshHistory()
  },

  addCollectionMembers: async (collectionId, codeIds) => {
    await window.api.collections.addMembers(collectionId, codeIds)
    await get().refreshCollections()
    await get().refreshHistory()
  },

  removeCollectionMember: async (collectionId, codeId) => {
    await window.api.collections.removeMember(collectionId, codeId)
    await get().refreshCollections()
    await get().refreshHistory()
  },

  refreshCodings: async () => {
    const doc = get().currentDocument
    if (!doc) {
      set({ codings: [] })
      return
    }
    set({ codings: await window.api.codings.listByDocument(doc.id) })
  },

  addCoding: async (codeId, startPos, endPos, area) => {
    const doc = get().currentDocument
    if (!doc) return
    await window.api.codings.create({ documentId: doc.id, codeId, startPos, endPos, area })
    set({ lastUsedCodeId: codeId })
    await get().refreshCodings()
    await get().refreshCodes()
    await get().refreshHistory()
  },

  updateCoding: async (id, startPos, endPos, area) => {
    await window.api.codings.update({ id, startPos, endPos, area })
    await get().refreshCodings()
    await get().refreshHistory()
  },

  removeCoding: async (id) => {
    await window.api.codings.delete(id)
    await get().refreshCodings()
    await get().refreshCodes()
    await get().refreshHistory()
  },

  setLastUsedCode: (id) => set({ lastUsedCodeId: id }),

  toggleNotesPanel: () => set({ notesPanelOpen: !get().notesPanelOpen }),

  navigateToNote: (id) => set({ navigateNoteId: id, notesPanelOpen: true }),

  clearNavigateNote: () => set({ navigateNoteId: null }),

  // Localizar ocorrência: troca de documento primeiro (o selectDocument não
  // mexe neste campo) e só então marca o alvo, para a transcrição rolar.
  // O id fica guardado para o painel mostrar a posição; `locateSeq` sempre
  // avança para o efeito da transcrição rodar mesmo repetindo a mesma.
  locateOccurrence: async (coding) => {
    const doc = get().currentDocument
    if (!doc || doc.id !== coding.documentId) {
      // devolve false em vez de marcar um alvo que a transcricao nao vai achar:
      // sem isto o clique nao rolava, nao piscava e nao dizia nada
      if (!(await get().selectDocument(coding.documentId))) return false
    }
    set((s) => ({ locateCodingId: coding.id, locateSeq: s.locateSeq + 1 }))
    return true
  },

  openNoteEditor: (id) => set({ editorNoteId: id, notesPanelOpen: true }),

  refreshNotes: async () => {
    const doc = get().currentDocument
    const [documentNotes, projectNotes] = await Promise.all([
      doc ? window.api.notes.listByDocument(doc.id) : Promise.resolve([]),
      window.api.notes.listProject()
    ])
    set({ documentNotes, projectNotes })
  },

  createNote: async (input) => {
    const note = await window.api.notes.create(input)
    await get().refreshNotes()
    await get().refreshHistory()
    return note
  },

  updateNote: async (input) => {
    const note = await window.api.notes.update(input)
    const patch = (list: Note[]): Note[] =>
      list.map((n) => (n.id === note.id ? note : n))
    set({
      documentNotes: patch(get().documentNotes),
      projectNotes: patch(get().projectNotes)
    })
    await get().refreshHistory()
    return note
  },

  deleteNote: async (id) => {
    await window.api.notes.delete(id)
    set({
      documentNotes: get().documentNotes.filter((n) => n.id !== id),
      projectNotes: get().projectNotes.filter((n) => n.id !== id)
    })
    await get().refreshHistory()
  },

  registerNotesFlush: (fn) => set({ notesFlush: fn }),

  textoSujo: false,
  textoAcoes: null,
  saidaDoTexto: null,
  setTextoSujo: (sujo) => {
    if (get().textoSujo === sujo) return
    set({ textoSujo: sujo })
    window.api.app.setTextDirty(sujo)
  },
  registerTextoAcoes: (acoes) => set({ textoAcoes: acoes }),
  podeSairDoTexto: () => {
    if (!get().textoSujo) return Promise.resolve(true)
    // Uma pergunta por vez: um segundo pedido enquanto o diálogo está aberto
    // responde "não" ao primeiro.
    get().saidaDoTexto?.(false)
    return new Promise<boolean>((resolve) => set({ saidaDoTexto: resolve }))
  },
  responderSaidaDoTexto: (ok) => {
    const resolve = get().saidaDoTexto
    set({ saidaDoTexto: null })
    resolve?.(ok)
  }
}))
