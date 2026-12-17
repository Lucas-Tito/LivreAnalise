import type { AiExportScope } from './aiExport'
import type { ResultadoComparacao } from './concordancia'
import type { ProjectVersion } from './projectVersions'
import type {
  Code,
  Collection,
  CollectionMember,
  CodeWithCount,
  Coding,
  CodingWithCode,
  CreateCodeInput,
  CreateCodingInput,
  CreateCollectionInput,
  CreateGroupInput,
  CreateGroupFromCodesInput,
  CreateNoteInput,
  DocumentRecord,
  ImportDocumentsResult,
  DocumentWithText,
  ExportResult,
  ImportReport,
  MoveCodesInput,
  Note,
  OpenProjectResult,
  ProjectMeta,
  RecentProject,
  RecentProjectWithStats,
  RenameProjectResult,
  TranscriptionEnv,
  TranscriptionEvent,
  TranscriptionModel,
  TranscriptionStartInput,
  UpdateCodingInput,
  UpdateCodeInput,
  UpdateCollectionInput,
  UpdateNoteInput
} from './types'

export const IPC = {
  project: {
    create: 'project:create',
    open: 'project:open',
    openPath: 'project:openPath',
    current: 'project:current',
    close: 'project:close',
    recents: 'project:recents',
    rename: 'project:rename',
    trash: 'project:trash'
  },
  documents: {
    list: 'documents:list',
    get: 'documents:get',
    import: 'documents:import',
    rename: 'documents:rename',
    updateText: 'documents:updateText',
    getFile: 'documents:getFile',
    reconcilePdfText: 'documents:reconcilePdfText',
    delete: 'documents:delete'
  },
  codes: {
    list: 'codes:list',
    create: 'codes:create',
    createGroup: 'codes:createGroup',
    createGroupFrom: 'codes:createGroupFrom',
    update: 'codes:update',
    delete: 'codes:delete',
    moveMany: 'codes:moveMany'
  },
  collections: {
    list: 'collections:list',
    create: 'collections:create',
    update: 'collections:update',
    delete: 'collections:delete',
    members: 'collections:members',
    allMembers: 'collections:allMembers',
    addMember: 'collections:addMember',
    addMembers: 'collections:addMembers',
    removeMember: 'collections:removeMember'
  },
  codings: {
    listByDocument: 'codings:listByDocument',
    listByCode: 'codings:listByCode',
    create: 'codings:create',
    update: 'codings:update',
    delete: 'codings:delete'
  },
  notes: {
    listByDocument: 'notes:listByDocument',
    listProject: 'notes:listProject',
    create: 'notes:create',
    update: 'notes:update',
    delete: 'notes:delete'
  },
  transcription: {
    env: 'transcription:env',
    models: 'transcription:models',
    modelSize: 'transcription:modelSize',
    pickMedia: 'transcription:pickMedia',
    downloadModel: 'transcription:downloadModel',
    downloadBinary: 'transcription:downloadBinary',
    start: 'transcription:start',
    cancel: 'transcription:cancel',
    event: 'transcription:event'
  },
  aiExport: {
    export: 'aiExport:export',
    cliInstructions: 'aiExport:cliInstructions'
  },
  qdpx: {
    export: 'qdpx:export'
  },
  concordancia: {
    comparar: 'concordancia:comparar'
  },
  history: {
    state: 'history:state',
    undo: 'history:undo',
    redo: 'history:redo'
  },
  versions: {
    list: 'versions:list',
    create: 'versions:create',
    prune: 'versions:prune',
    delete: 'versions:delete',
    restore: 'versions:restore',
    changed: 'versions:changed'
  },
  view: {
    zoomIn: 'view:zoom-in',
    zoomOut: 'view:zoom-out',
    resetZoom: 'view:zoom-reset',
    fontSans: 'view:font-sans',
    fontSerif: 'view:font-serif',
    fontDyslexic: 'view:font-dyslexic',
    fontChanged: 'view:font-changed'
  },
  app: {
    textDirty: 'app:text-dirty',
    closeRequested: 'app:close-requested',
    confirmClose: 'app:confirm-close'
  }
} as const

export interface Api {
  project: {
    create: () => Promise<OpenProjectResult | null>
    open: () => Promise<(OpenProjectResult & { report?: ImportReport }) | null>
    openPath: (path: string) => Promise<OpenProjectResult | null>
    current: () => Promise<ProjectMeta | null>
    close: () => Promise<void>
    recents: () => Promise<RecentProjectWithStats[]>
    rename: (path: string, name: string) => Promise<RenameProjectResult>
    trash: (path: string) => Promise<void>
  }
  documents: {
    list: () => Promise<DocumentRecord[]>
    get: (id: number) => Promise<DocumentWithText | null>
    import: () => Promise<ImportDocumentsResult>
    rename: (id: number, name: string) => Promise<void>
    updateText: (id: number, text: string) => Promise<void>
    /** Bytes do arquivo original (o PDF); null para documento de texto. */
    getFile: (id: number) => Promise<Uint8Array | null>
    /** Alinha o texto guardado do PDF ao que o leitor extraiu; true se mudou. */
    reconcilePdfText: (id: number, text: string) => Promise<boolean>
    delete: (id: number) => Promise<void>
  }
  codes: {
    list: () => Promise<CodeWithCount[]>
    create: (input: CreateCodeInput) => Promise<Code>
    createGroup: (input: CreateGroupInput) => Promise<Code>
    createGroupFrom: (input: CreateGroupFromCodesInput) => Promise<Code>
    update: (input: UpdateCodeInput) => Promise<void>
    delete: (id: number) => Promise<void>
    moveMany: (input: MoveCodesInput) => Promise<void>
  }
  collections: {
    list: () => Promise<Collection[]>
    create: (input: CreateCollectionInput) => Promise<Collection>
    update: (input: UpdateCollectionInput) => Promise<void>
    delete: (id: number) => Promise<void>
    members: (collectionId: number) => Promise<number[]>
    allMembers: () => Promise<CollectionMember[]>
    addMember: (collectionId: number, codeId: number) => Promise<void>
    addMembers: (collectionId: number, codeIds: number[]) => Promise<void>
    removeMember: (collectionId: number, codeId: number) => Promise<void>
  }
  codings: {
    listByDocument: (documentId: number) => Promise<Coding[]>
    listByCode: (codeId: number) => Promise<CodingWithCode[]>
    create: (input: CreateCodingInput) => Promise<Coding>
    update: (input: UpdateCodingInput) => Promise<Coding>
    delete: (id: number) => Promise<void>
  }
  notes: {
    listByDocument: (documentId: number) => Promise<Note[]>
    listProject: () => Promise<Note[]>
    create: (input: CreateNoteInput) => Promise<Note>
    update: (input: UpdateNoteInput) => Promise<Note>
    delete: (id: number) => Promise<void>
  }
  transcription: {
    env: () => Promise<TranscriptionEnv>
    models: () => Promise<TranscriptionModel[]>
    modelSize: (modelId: string) => Promise<number>
    pickMedia: () => Promise<string | null>
    downloadModel: (modelId: string) => Promise<boolean>
    downloadBinary: () => Promise<string>
    start: (input: TranscriptionStartInput) => Promise<void>
    cancel: () => Promise<void>
    onEvent: (listener: (event: TranscriptionEvent) => void) => () => void
  }
  aiExport: {
    export: (
      scope: AiExportScope,
      documentId: number | null,
      includeNotes?: boolean,
      includeQuotes?: boolean
    ) => Promise<ExportResult | null>
    cliInstructions: () => Promise<string>
  }
  qdpx: {
    export: () => Promise<ExportResult | null>
  }
  concordancia: {
    /**
     * Compara o projeto aberto com o arquivo de outro codificador (.liva ou
     * .qdpx), que só é lido. Sem caminho, pergunta qual arquivo; null se a
     * pessoa cancelar.
     */
    comparar: (caminho?: string) => Promise<ComparacaoComOutro | null>
  }
  view: {
    notifyFont: (font: string) => void
    setInterfaceScale: (scale: number) => void
    onAction: (listener: (action: string) => void) => () => void
  }
  app: {
    setTextDirty: (dirty: boolean) => void
    onCloseRequested: (listener: () => void) => () => void
    confirmClose: () => void
  }
  history: {
    state: () => Promise<HistoryState>
    undo: () => Promise<string | null>
    redo: () => Promise<string | null>
  }
  versions: {
    list: () => Promise<ProjectVersion[]>
    create: (label: string | null) => Promise<ProjectVersion>
    prune: () => Promise<ProjectVersion[]>
    delete: (id: string) => Promise<ProjectVersion[]>
    restore: (id: string) => Promise<OpenProjectResult | null>
    onChanged: (listener: () => void) => () => void
  }
}

export interface ComparacaoComOutro {
  /** Caminho do arquivo do outro codificador, para comparar de novo. */
  caminho: string
  /** Nome do arquivo, que a tela usa para dizer quem marcou. */
  arquivo: string
  resultado: ResultadoComparacao
}

export interface HistoryState {
  canUndo: boolean
  canRedo: boolean
  undoLabel: string | null
  redoLabel: string | null
}
