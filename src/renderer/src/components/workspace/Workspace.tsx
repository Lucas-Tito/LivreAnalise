import { type JSX, useEffect, useState } from 'react'
import { TopBar } from './TopBar'
import { Sidebar } from './Sidebar'
import { TranscriptPanel } from './TranscriptPanel'
import { PdfViewer } from './PdfViewer'
import { NotesPanel } from './NotesPanel'
import { ComparacaoPanel } from './ComparacaoPanel'
import { CodeQuotationsDialog } from './CodeQuotationsDialog'
import { UnsavedTextDialog } from './UnsavedTextDialog'
import { useAppStore } from '@/stores/appStore'
import type { CodeWithCount } from '@shared/types'

export function Workspace(): JSX.Element {
  const [viewCode, setViewCode] = useState<CodeWithCount | null>(null)
  const notesPanelOpen = useAppStore((s) => s.notesPanelOpen)
  const comparacaoAberta = useAppStore((s) => s.comparacaoAberta)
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

  return (
    <div className="flex h-full flex-col">
      <TopBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar onViewCode={setViewCode} />
        {/* O PDF é mostrado como a página que ele é; o resto, como texto. A
            chave recomeça o leitor a cada documento, sem estado do anterior. */}
        {currentDocument?.originalFormat === 'pdf' ? (
          <PdfViewer key={currentDocument.id} />
        ) : (
          <TranscriptPanel />
        )}
        {/* Notas e comparação dividem o lado direito: as notas abertas por
            cima da comparação a escondem até serem fechadas. */}
        {notesPanelOpen ? <NotesPanel /> : comparacaoAberta && <ComparacaoPanel />}
      </div>
      <CodeQuotationsDialog
        code={viewCode}
        onOpenChange={(o) => !o && setViewCode(null)}
      />
      <UnsavedTextDialog />
    </div>
  )
}
