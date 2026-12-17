import { create } from 'zustand'

export type AnalysisTab = 'documents' | 'cooccurrence' | 'coverage' | 'sequence'

// O que a pessoa escolheu na tela de análises. Fica fora do componente para
// sobreviver a ida e volta: clicar numa citação abre o documento e fecha a
// tela, e ao voltar a escolha continua lá. Troca de projeto zera (os ids são
// de outro banco).
interface AnalysisState {
  projectGuid: string | null
  tab: AnalysisTab
  /** null: todos os documentos, inclusive os importados depois. */
  documentIds: number[] | null
  /** null: todos os códigos (sem categorias e grupos). */
  setKeys: string[] | null
  presence: boolean
  sequenceKey: string | null

  syncProject: (guid: string | null) => void
  setTab: (tab: AnalysisTab) => void
  setDocumentIds: (ids: number[] | null) => void
  setSetKeys: (keys: string[] | null) => void
  setPresence: (presence: boolean) => void
  setSequenceKey: (key: string | null) => void
}

const initial = {
  tab: 'documents' as AnalysisTab,
  documentIds: null,
  setKeys: null,
  presence: false,
  sequenceKey: null
}

export const useAnalysisStore = create<AnalysisState>((set, get) => ({
  projectGuid: null,
  ...initial,
  syncProject: (guid) => {
    if (get().projectGuid !== guid) set({ projectGuid: guid, ...initial })
  },
  setTab: (tab) => set({ tab }),
  setDocumentIds: (documentIds) => set({ documentIds }),
  setSetKeys: (setKeys) => set({ setKeys }),
  setPresence: (presence) => set({ presence }),
  setSequenceKey: (sequenceKey) => set({ sequenceKey })
}))
