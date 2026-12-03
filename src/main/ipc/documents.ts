import { dialog, ipcMain } from 'electron'
import { IPC } from '@shared/ipc'
import type { ImportDocumentsResult } from '@shared/types'
import {
  deleteDocument,
  getDocument,
  getDocumentFile,
  listDocuments,
  reconcilePdfText,
  renameDocument,
  updateDocumentText
} from '../db/repositories'
import { IMPORTABLE_EXTENSIONS, importDocumentFiles } from '../services/documentImport'

export function registerDocumentHandlers(): void {
  ipcMain.handle(IPC.documents.list, async () => listDocuments())

  ipcMain.handle(IPC.documents.get, async (_e, id: number) => getDocument(id))

  ipcMain.handle(IPC.documents.import, async (): Promise<ImportDocumentsResult> => {
    const result = await dialog.showOpenDialog({
      title: 'Importar documentos',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Documentos', extensions: IMPORTABLE_EXTENSIONS }]
    })
    if (result.canceled || result.filePaths.length === 0) {
      return { documents: [], warnings: [] }
    }
    return importDocumentFiles(result.filePaths)
  })

  ipcMain.handle(IPC.documents.getFile, async (_e, id: number) => {
    return getDocumentFile(id)?.data ?? null
  })

  ipcMain.handle(
    IPC.documents.reconcilePdfText,
    async (_e, id: number, text: string) => reconcilePdfText(id, text)
  )

  ipcMain.handle(IPC.documents.rename, async (_e, id: number, name: string) => {
    renameDocument(id, name)
  })

  ipcMain.handle(
    IPC.documents.updateText,
    async (_e, id: number, text: string) => {
      updateDocumentText(id, text)
    }
  )

  ipcMain.handle(IPC.documents.delete, async (_e, id: number) => {
    deleteDocument(id)
  })
}
