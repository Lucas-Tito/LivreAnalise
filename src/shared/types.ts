export interface ProjectMeta {
  id: number
  guid: string
  name: string
  createdAt: string
  updatedAt: string
  appVersion: string
}

export interface RecentProject {
  path: string
  name: string
  lastOpenedAt: string
}

export interface ProjectStats {
  documents: number
  quotes: number
  codesUsed: number
}

export interface RecentProjectWithStats extends RecentProject {
  stats: ProjectStats | null
}

export type DocumentFormat = 'txt' | 'docx' | 'pdf'

export interface DocumentRecord {
  id: number
  guid: string
  name: string
  originalFormat: DocumentFormat
  sourceFilename: string | null
  charCount: number
  importedAt: string
}

export interface DocumentWithText extends DocumentRecord {
  plainText: string
}

export interface Code {
  id: number
  guid: string
  name: string
  color: string
  description: string | null
  memo: string
  parentId: number | null
  isCategory?: boolean
  sortOrder: number
  createdAt: string
}

export interface CodeWithCount extends Code {
  usageCount: number
}

export interface Collection {
  id: number
  guid: string
  name: string
  description: string | null
  memo: string
  sortOrder: number
}

export interface CollectionMember {
  collectionId: number
  codeId: number
}

/**
 * Retângulo numa página de PDF: a citação (ou nota) por área, para figura,
 * tabela ou página digitalizada. Coordenadas em pontos do PDF a partir do
 * canto inferior esquerdo da página, como o PDFSelection do .qdpx, com
 * x1 < x2 e y1 < y2.
 *
 * Quem tem área não tem trecho de texto: `startPos` e `endPos` ficam iguais,
 * numa âncora que só serve para ordenar (o primeiro caractere coberto, ou o
 * começo da página). O texto coberto não é guardado: numa figura ele costuma
 * ser lixo, então a área se mostra sempre como "área, página N".
 */
export interface PageArea {
  /** Página, contada do zero. */
  page: number
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface Coding {
  id: number
  guid: string
  documentId: number
  codeId: number
  startPos: number
  endPos: number
  area: PageArea | null
  createdAt: string
}

export interface CodingWithCode extends Coding {
  codeName: string
  codeColor: string
  text: string
}

export interface CreateCodeInput {
  name: string
  color: string
  description?: string | null
  parentId?: number | null
  isCategory?: boolean
}

export interface UpdateCodeInput {
  id: number
  name?: string
  color?: string
  description?: string | null
  memo?: string
  parentId?: number | null
  sortOrder?: number
}

export interface MoveCodesInput {
  ids: number[]
  parentId: number | null
  // Reordenação dentro do destino: `anchorId` é o código vizinho e `position`
  // diz de que lado o arrastado entra. Sem anchor, o código vai para o fim.
  anchorId?: number | null
  position?: 'before' | 'after' | 'end'
}

export interface CreateGroupInput {
  name: string
  color: string
  codeId: number
  collectionId?: number
}

// União de vários códigos em um grupo novo (arrastar um sobre o outro).
export interface CreateGroupFromCodesInput {
  name: string
  color: string
  codeIds: number[]
  collectionId?: number
}

export interface CreateCollectionInput {
  name: string
  description?: string | null
}

export interface UpdateCollectionInput {
  id: number
  name?: string
  description?: string | null
  memo?: string
  sortOrder?: number
}

export interface CreateCodingInput {
  documentId: number
  codeId: number
  startPos: number
  endPos: number
  area?: PageArea | null
}

export interface UpdateCodingInput {
  id: number
  startPos: number
  endPos: number
  /** Só na citação por área: o retângulo movido ou redimensionado. */
  area?: PageArea
}

export type NoteScope = 'project' | 'document' | 'excerpt'

export type NoteAnchorStatus = 'attached' | 'detached'

export interface Note {
  id: number
  guid: string
  title: string | null
  body: string
  scope: NoteScope
  documentId: number | null
  startPos: number | null
  endPos: number | null
  anchorStatus: NoteAnchorStatus
  anchorText: string | null
  area: PageArea | null
  createdAt: string
  updatedAt: string
}

export interface CreateNoteInput {
  title?: string | null
  body?: string
  scope: NoteScope
  documentId?: number | null
  startPos?: number | null
  endPos?: number | null
  area?: PageArea | null
}

export interface UpdateNoteInput {
  id: number
  title?: string | null
  body?: string
  /**
   * Religa uma nota de trecho desvinculada. Passar os dois marca a nota como
   * ancorada de novo e descarta o trecho original guardado na desvinculacao.
   */
  startPos?: number
  endPos?: number
  /** Religa numa área do PDF em vez de num trecho de texto. */
  area?: PageArea | null
}

export interface OpenProjectResult {
  meta: ProjectMeta
  path: string
}

export interface ImportReport {
  codes: number
  groups: number
  documents: number
  codings: number
  notes: number
  skipped: string[]
}

export interface ImportDocumentsResult {
  documents: DocumentRecord[]
  /** Avisos por arquivo: o que não entrou, ou entrou com ressalva. */
  warnings: string[]
}

export interface ExportResult {
  path: string
  warnings: string[]
}

export interface TranscriptionEnv {
  ffmpeg: boolean
  binaryPath: string | null
  canDownloadBinary: boolean
  defaultModelId: string
}

export interface TranscriptionModel {
  id: string
  label: string
  approxBytes: number
  ready: boolean
}

export interface TranscriptionStartInput {
  mediaPath: string
  modelId: string
  language: string | null
  binaryPath?: string | null
}

export interface TranscriptionSegment {
  start: number
  end: number
  text: string
}

export type TranscriptionEvent =
  | { kind: 'phase'; phase: 'preparando' | 'transcrevendo'; detail?: string }
  | { kind: 'segment'; segment: TranscriptionSegment; progress: number }
  | { kind: 'done'; outputPath: string; segments: number }
  | { kind: 'error'; message: string }
  | { kind: 'canceled' }
  | {
      kind: 'download'
      what: 'modelo' | 'programa'
      receivedBytes: number
      totalBytes: number
    }

export interface RenameProjectResult {
  name: string
  path: string
  fileRenamed: boolean
  warning: string | null
}
