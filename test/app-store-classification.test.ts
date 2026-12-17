import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as db from '../src/main/db'
import * as repos from '../src/main/db/repositories'
import * as cls from '../src/main/db/classification'
import * as history from '../src/main/history/stack'
import { useAppStore } from '../src/renderer/src/stores/appStore'

describe('app store: características e pastas (integração)', () => {
  beforeEach(() => {
    db.openDatabase(':memory:')
    history.clearAllHistory()
    useAppStore.setState(useAppStore.getInitialState(), true)
    vi.stubGlobal('window', {
      api: {
        documents: { list: repos.listDocuments, get: repos.getDocument },
        codes: { list: repos.listCodes },
        collections: { list: repos.listCollections, allMembers: repos.listAllCollectionMembers },
        notes: { listProject: repos.listProjectNotes, listByDocument: repos.listNotesByDocument },
        history: { state: history.historyState, undo: history.historyUndo, redo: history.historyRedo },
        attributes: {
          list: cls.listAttributes,
          values: cls.listAttributeValues,
          create: cls.createAttribute,
          setValues: cls.setDocumentAttributeValues
        },
        folders: {
          list: cls.listFolders,
          create: (name: string, parentId: number | null) => cls.createFolder({ name, parentId }),
          delete: cls.deleteFolder,
          moveDocuments: cls.moveDocumentsToFolder
        }
      }
    })
  })

  afterEach(() => {
    db.closeDatabase()
    history.clearAllHistory()
    vi.unstubAllGlobals()
  })

  it('mover para a pasta e excluir a pasta atualizam a lista; desfazer volta tudo', async () => {
    const doc = repos.createDocument({ name: 'Entrevista', plainText: 'x', originalFormat: 'txt' })
    await useAppStore.getState().refreshDocuments()
    const pasta = await useAppStore.getState().createFolder('Entrevistas', null)
    expect(useAppStore.getState().folders.map((f) => f.name)).toEqual(['Entrevistas'])

    await useAppStore.getState().moveDocumentsToFolder([doc.id], pasta.id)
    expect(useAppStore.getState().documents[0].folderId).toBe(pasta.id)

    await useAppStore.getState().deleteFolder(pasta.id)
    expect(useAppStore.getState().folders).toEqual([])
    expect(useAppStore.getState().documents.map((d) => d.name)).toEqual(['Entrevista'])
    expect(useAppStore.getState().documents[0].folderId).toBeNull()

    await useAppStore.getState().undo()
    expect(useAppStore.getState().folders.map((f) => f.name)).toEqual(['Entrevistas'])
    expect(useAppStore.getState().documents[0].folderId).toBe(pasta.id)
  })

  it('os valores gravados aparecem no store e somem com o desfazer', async () => {
    const doc = repos.createDocument({ name: 'Entrevista', plainText: 'x', originalFormat: 'txt' })
    const idade = await useAppStore.getState().createAttribute({ name: 'Idade', type: 'number' })
    await useAppStore.getState().setDocumentAttributes(doc.id, [{ attributeId: idade.id, value: '41' }])
    expect(useAppStore.getState().attributeValues).toEqual([{ documentId: doc.id, attributeId: idade.id, value: '41' }])
    expect(useAppStore.getState().history.undoLabel).toBe('editar características de "Entrevista"')

    await useAppStore.getState().undo()
    expect(useAppStore.getState().attributeValues).toEqual([])
  })

  it('sem a ponte das características o projeto abre com a lista vazia', async () => {
    const w = window as unknown as { api: Record<string, unknown> }
    delete w.api.attributes
    await useAppStore.getState().refreshClassification()
    expect(useAppStore.getState().attributes).toEqual([])
    expect(useAppStore.getState().folders).toEqual([])
  })
})
