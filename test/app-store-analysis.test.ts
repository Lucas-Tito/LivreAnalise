import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '../src/renderer/src/stores/appStore'
import type { Coding, DocumentWithText } from '../src/shared/types'

const doc = (id: number): DocumentWithText => ({
  id,
  guid: `d${id}`,
  name: `Entrevista ${id}`,
  originalFormat: 'txt',
  sourceFilename: null,
  charCount: 5,
  importedAt: '2026-12-17',
  plainText: 'texto'
})

const coding = (id: number, documentId: number): Coding => ({
  id,
  guid: `c${id}`,
  documentId,
  codeId: 1,
  startPos: 0,
  endPos: 3,
  area: null,
  createdAt: ''
})

// A tela de análises ocupa o lugar do documento: abrir não pode jogar fora o
// texto editado, e voltar a um documento fecha a tela.
describe('tela de análises', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true)
    vi.stubGlobal('window', {
      api: {
        app: { setTextDirty: vi.fn() },
        documents: { get: async (id: number) => doc(id) },
        codings: { listByDocument: async () => [] },
        notes: { listByDocument: async () => [] }
      }
    })
    useAppStore.setState({ currentDocument: doc(1) })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('abre e fecha pelo mesmo botão', async () => {
    await useAppStore.getState().toggleAnalysis()
    expect(useAppStore.getState().analysisOpen).toBe(true)
    await useAppStore.getState().toggleAnalysis()
    expect(useAppStore.getState().analysisOpen).toBe(false)
  })

  it('com texto não salvo, pergunta antes e fica no documento se a pessoa continuar editando', async () => {
    useAppStore.getState().setTextoSujo(true)
    const abrir = useAppStore.getState().toggleAnalysis()
    expect(useAppStore.getState().saidaDoTexto).not.toBeNull()
    useAppStore.getState().responderSaidaDoTexto(false)
    await abrir
    expect(useAppStore.getState().analysisOpen).toBe(false)
  })

  it('escolher um documento fecha as análises', async () => {
    await useAppStore.getState().toggleAnalysis()
    await useAppStore.getState().selectDocument(2)
    expect(useAppStore.getState().analysisOpen).toBe(false)
    expect(useAppStore.getState().currentDocument?.id).toBe(2)
  })

  it('localizar uma citação do documento aberto também fecha as análises', async () => {
    await useAppStore.getState().toggleAnalysis()
    expect(await useAppStore.getState().locateOccurrence(coding(7, 1))).toBe(true)
    expect(useAppStore.getState()).toMatchObject({ analysisOpen: false, locateCodingId: 7 })
  })
})
