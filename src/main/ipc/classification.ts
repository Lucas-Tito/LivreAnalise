import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc'
import type {
  CreateAttributeInput,
  SetAttributeValueInput,
  UpdateAttributeInput
} from '@shared/types'
import {
  createAttribute,
  createFolder,
  deleteAttribute,
  deleteFolder,
  findDocumentsByAttribute,
  listAttributeValues,
  listAttributes,
  listFolders,
  moveDocumentsToFolder,
  moveFolder,
  renameFolder,
  setDocumentAttributeValues,
  updateAttribute
} from '../db/classification'

export function registerClassificationHandlers(): void {
  ipcMain.handle(IPC.attributes.list, async () => listAttributes())
  ipcMain.handle(IPC.attributes.create, async (_e, input: CreateAttributeInput) => createAttribute(input))
  ipcMain.handle(IPC.attributes.update, async (_e, input: UpdateAttributeInput) => updateAttribute(input))
  ipcMain.handle(IPC.attributes.delete, async (_e, id: number) => deleteAttribute(id))
  ipcMain.handle(IPC.attributes.values, async () => listAttributeValues())
  ipcMain.handle(
    IPC.attributes.setValues,
    async (_e, documentId: number, values: SetAttributeValueInput[]) =>
      setDocumentAttributeValues(documentId, values)
  )
  ipcMain.handle(
    IPC.attributes.findDocuments,
    async (_e, attributeId: number, value: string) => findDocumentsByAttribute(attributeId, value)
  )

  ipcMain.handle(IPC.folders.list, async () => listFolders())
  ipcMain.handle(
    IPC.folders.create,
    async (_e, name: string, parentId: number | null) => createFolder({ name, parentId })
  )
  ipcMain.handle(IPC.folders.rename, async (_e, id: number, name: string) => renameFolder(id, name))
  ipcMain.handle(IPC.folders.move, async (_e, id: number, parentId: number | null) => moveFolder(id, parentId))
  ipcMain.handle(IPC.folders.delete, async (_e, id: number) => deleteFolder(id))
  ipcMain.handle(
    IPC.folders.moveDocuments,
    async (_e, documentIds: number[], folderId: number | null) =>
      moveDocumentsToFolder(documentIds, folderId)
  )
}
