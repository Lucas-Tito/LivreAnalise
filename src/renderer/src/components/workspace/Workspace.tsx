import { type JSX, useEffect, useState } from 'react'
import { TopBar } from './TopBar'
import { Sidebar } from './Sidebar'
import { TranscriptPanel } from './TranscriptPanel'
import { PdfViewer } from './PdfViewer'
import { NotesPanel } from './NotesPanel'
import { CodeQuotationsDialog } from './CodeQuotationsDialog'
import { UnsavedTextDialog } from './UnsavedTextDialog'
import { VocabularioView } from '../vocabulario/VocabularioView'
import { useAppStore } from '@/stores/appStore'
import type { CodeWithCount } from '@shared/types'

export function Workspace(): JSX.Element {
  const [viewCode, setViewCode] = useState<CodeWithCount | null>(null)
  const [vocabulario, setVocabulario] = useState(false)
  const notesPanelOpen = useAppStore((s) => s.notesPanelOpen)
  const podeSairDoTexto = useAppStore((s) => s.podeSairDoTexto)
  const currentDocument = useAppStore((s) => s.currentDocument)

  // O main só pede isto quando há texto não salvo (#31).
  useEffect(
    () =>
      window.api.app.onCloseRequested(async () => {
        if (await podeSairDoTexto()) window.api.app.confirmClose()
      }),
    [podeSairDoTexto]
  )

  // A tela de vocabulário troca a de documentos; sair do documento com texto
  // não salvo passa pela mesma pergunta de trocar de documento (#31).
  const alternarVocabulario = async (): Promise<void> => {
    if (vocabulario) setVocabulario(false)
    else if (await podeSairDoTexto()) setVocabulario(true)
  }

  return (
    <div className="flex h-full flex-col">
      <TopBar vocabularioAberto={vocabulario} onVocabulario={() => void alternarVocabulario()} />
      {vocabulario ? (
        <div className="flex min-h-0 flex-1">
          <VocabularioView onVoltar={() => setVocabulario(false)} />
          {/* as notas seguem à mão, para anotar o que a análise mostra */}
          {notesPanelOpen && <NotesPanel />}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          <Sidebar onViewCode={setViewCode} />
          {/* O PDF é mostrado como a página que ele é; o resto, como texto. A
              chave recomeça o leitor a cada documento, sem estado do anterior. */}
          {currentDocument?.originalFormat === 'pdf' ? (
            <PdfViewer key={currentDocument.id} />
          ) : (
            <TranscriptPanel />
          )}
          {notesPanelOpen && <NotesPanel />}
        </div>
      )}
      <CodeQuotationsDialog
        code={viewCode}
        onOpenChange={(o) => !o && setViewCode(null)}
      />
      <UnsavedTextDialog />
    </div>
  )
}
