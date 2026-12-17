import { type JSX, useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useAppStore } from '@/stores/appStore'
import { QuoteCard } from '../workspace/QuoteCard'
import type { CodingWithCode } from '@shared/types'

export interface CitationList {
  title: string
  quotes: CodingWithCode[]
}

interface Props {
  list: CitationList | null
  onClose: () => void
}

// As citações que formam o número de uma célula. Clicar abre o trecho no
// documento (e a tela de análises sai da frente; a escolha fica guardada).
export function CitationsDialog({ list, onClose }: Props): JSX.Element {
  const documents = useAppStore((s) => s.documents)
  const locateOccurrence = useAppStore((s) => s.locateOccurrence)
  const [aviso, setAviso] = useState<string | null>(null)
  const docName = (id: number): string => documents.find((d) => d.id === id)?.name ?? '?'

  const abrir = async (q: CodingWithCode): Promise<void> => {
    if (!(await locateOccurrence(q))) {
      setAviso('Esse trecho não existe mais: o documento foi apagado.')
      return
    }
    onClose()
  }

  return (
    <Dialog
      open={list !== null}
      onOpenChange={(open) => {
        if (!open) {
          setAviso(null)
          onClose()
        }
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {list?.title} ({list?.quotes.length ?? 0})
          </DialogTitle>
        </DialogHeader>
        {aviso && (
          <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-xs text-amber-600 dark:text-amber-400">
            {aviso}
          </p>
        )}
        <div className="max-h-[60vh] space-y-2 overflow-auto pr-2.5">
          {list?.quotes.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma citação.</p>
          ) : (
            list?.quotes.map((q) => (
              <QuoteCard
                key={q.id}
                quote={q}
                documentName={docName(q.documentId)}
                showCode
                onClick={() => void abrir(q)}
              />
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
