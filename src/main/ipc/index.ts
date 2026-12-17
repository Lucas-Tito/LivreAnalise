import { registerCodeHandlers } from './codes'
import { registerCodingHandlers } from './codings'
import { registerHistoryHandlers } from './history'
import { registerVersionHandlers } from './versions'
import { registerNoteHandlers } from './notes'
import { registerDocumentHandlers } from './documents'
import { registerCollectionHandlers } from './collections'
import { registerClassificationHandlers } from './classification'
import { registerProjectHandlers } from './project'
import { registerAiExportHandlers } from './aiExport'
import { registerQdpxHandlers } from './qdpx'
import { registerTranscriptionHandlers } from './transcription'

export function registerIpcHandlers(): void {
  registerProjectHandlers()
  registerDocumentHandlers()
  registerCodeHandlers()
  registerCollectionHandlers()
  registerClassificationHandlers()
  registerCodingHandlers()
  registerNoteHandlers()
  registerQdpxHandlers()
  registerAiExportHandlers()
  registerTranscriptionHandlers()
  registerHistoryHandlers()
  registerVersionHandlers()
}
