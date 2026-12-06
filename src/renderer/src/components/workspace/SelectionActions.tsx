import { type JSX, useState } from 'react'
import { useAppStore } from '@/stores/appStore'
import { randomColor } from '@/lib/utils'
import { mensagemDeErro } from '@/lib/erros'
import { CodingPopover } from './CodingPopover'
import { CodeDialog, type CodeDialogValue } from './CodeDialog'
import type { PageArea } from '@shared/types'

export interface PendingSelection {
  start: number
  end: number
  x: number
  y: number
  /** Área desenhada num PDF; aí `start` = `end` é só a âncora. */
  area?: PageArea
}

interface Props {
  pending: PendingSelection | null
  /** Texto do documento, de onde sai o trecho que o Ctrl+C copia. */
  text: string
  /** Fecha o popover; `aplicado` diz se o trecho virou citação ou nota. */
  onClose: (aplicado: boolean) => void
}

/**
 * O que se faz com um trecho selecionado: aplicar um código, criar um código
 * novo para ele, anotar, ou religar a nota aberta no editor. Igual no texto e
 * no PDF, que só diferem em como transformam a seleção em posições.
 */
export function SelectionActions({ pending, text, onClose }: Props): JSX.Element {
  const currentDocument = useAppStore((s) => s.currentDocument)
  const addCoding = useAppStore((s) => s.addCoding)
  const createCode = useAppStore((s) => s.createCode)
  const documentNotes = useAppStore((s) => s.documentNotes)
  const projectNotes = useAppStore((s) => s.projectNotes)
  const editorNoteId = useAppStore((s) => s.editorNoteId)
  const updateNote = useAppStore((s) => s.updateNote)
  const createNote = useAppStore((s) => s.createNote)
  const openNoteEditor = useAppStore((s) => s.openNoteEditor)

  // Código novo criado a partir de um trecho: guarda o trecho enquanto o
  // diálogo de configuração está aberto, porque o popover já fechou. A cor
  // sorteada mora aqui para não mudar a cada render do diálogo.
  const [novoCodigo, setNovoCodigo] = useState<{
    start: number
    end: number
    area?: PageArea
    initial: Partial<CodeDialogValue>
  } | null>(null)

  const applyCode = async (codeId: number): Promise<void> => {
    if (!pending) return
    await addCoding(codeId, pending.start, pending.end, pending.area)
    onClose(true)
    window.getSelection()?.removeAllRanges()
  }

  const startCreateCode = (name: string): void => {
    if (!pending) return
    setNovoCodigo({
      start: pending.start,
      end: pending.end,
      area: pending.area,
      initial: { name, color: randomColor() }
    })
    onClose(false)
  }

  const submitNovoCodigo = async (value: CodeDialogValue): Promise<boolean> => {
    if (!novoCodigo) return false
    try {
      const code = await createCode({
        name: value.name,
        color: value.color,
        description: value.description || null
      })
      await addCoding(code.id, novoCodigo.start, novoCodigo.end, novoCodigo.area)
      window.getSelection()?.removeAllRanges()
      return true
    } catch (err) {
      alert(mensagemDeErro(err, 'Não foi possível criar o código.'))
      return false
    }
  }

  const addNoteForPending = async (): Promise<void> => {
    if (!pending || !currentDocument) return
    const note = await createNote({
      scope: 'excerpt',
      documentId: currentDocument.id,
      startPos: pending.start,
      endPos: pending.end,
      area: pending.area
    })
    onClose(true)
    window.getSelection()?.removeAllRanges()
    openNoteEditor(note.id)
  }

  // Nota de trecho desvinculada so tinha saida por desfazer ou apagar: 'attached'
  // nunca era reescrito depois da criacao. Com o editor aberto numa nota assim,
  // selecionar um trecho deste documento oferece religar.
  const notaParaReligar =
    editorNoteId != null && currentDocument != null
      ? (documentNotes.find((n) => n.id === editorNoteId) ??
          projectNotes.find((n) => n.id === editorNoteId))
      : undefined
  // Vale para qualquer nota que ainda tenha o trecho original guardado, nao so
  // para as marcadas como desvinculadas: a nota que volta de um .qdpx chega como
  // nota de documento e, pelo criterio antigo, nunca receberia a oferta.
  const podeReligar =
    notaParaReligar != null &&
    notaParaReligar.scope !== 'project' &&
    notaParaReligar.anchorText != null &&
    notaParaReligar.documentId === currentDocument?.id

  const reattachPendingNote = async (): Promise<void> => {
    if (!pending || !podeReligar || !notaParaReligar) return
    await updateNote({
      id: notaParaReligar.id,
      startPos: pending.start,
      endPos: pending.end,
      area: pending.area ?? null
    })
    onClose(true)
    window.getSelection()?.removeAllRanges()
  }

  return (
    <>
      {pending && (
        <CodingPopover
          x={pending.x}
          y={pending.y}
          onClose={() => onClose(false)}
          onApply={applyCode}
          onCreate={startCreateCode}
          selectedText={pending.area ? '' : text.slice(pending.start, pending.end)}
          onAddNote={() => void addNoteForPending()}
          onReattachNote={podeReligar ? () => void reattachPendingNote() : undefined}
        />
      )}

      <CodeDialog
        open={novoCodigo !== null}
        onOpenChange={(o) => !o && setNovoCodigo(null)}
        title="Novo código"
        initial={novoCodigo?.initial}
        onSubmit={submitNovoCodigo}
      />
    </>
  )
}
