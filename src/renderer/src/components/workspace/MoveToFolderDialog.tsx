import { type JSX } from 'react'
import { Folder, FolderOutput } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { buildFolderTree, type FolderNode } from '@shared/attributes'
import type { DocumentFolder } from '@shared/types'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  folders: DocumentFolder[]
  /** Onde o item está hoje: aparece marcado e não é destino. */
  currentFolderId: number | null
  /** Pastas que não podem ser destino (a própria pasta e as de dentro dela). */
  excluded?: Set<number>
  onPick: (folderId: number | null) => void
}

/** Escolha da pasta de destino, com a opção de tirar de todas as pastas. */
export function MoveToFolderDialog({
  open,
  onOpenChange,
  title,
  folders,
  currentFolderId,
  excluded,
  onPick
}: Props): JSX.Element {
  const arvore = buildFolderTree(folders, []).folders

  const escolher = (id: number | null): void => {
    onPick(id)
    onOpenChange(false)
  }

  const linha = (no: FolderNode, nivel: number): JSX.Element[] => {
    if (excluded?.has(no.folder.id)) return []
    const atual = no.folder.id === currentFolderId
    return [
      <li key={no.folder.id}>
        <button
          disabled={atual}
          onClick={() => escolher(no.folder.id)}
          className={cn(
            'flex w-full items-center gap-2 rounded-md py-1.5 pr-2 text-left text-sm hover:bg-accent/50 disabled:cursor-default disabled:bg-accent disabled:opacity-70'
          )}
          style={{ paddingLeft: nivel * 14 + 8 }}
        >
          <Folder className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="truncate">{no.folder.name}</span>
          {atual && <span className="ml-auto shrink-0 text-xs text-muted-foreground">atual</span>}
        </button>
      </li>,
      ...no.children.flatMap((filho) => linha(filho, nivel + 1))
    ]
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="truncate">{title}</DialogTitle>
        </DialogHeader>
        <ul className="max-h-72 space-y-0.5 overflow-auto">
          <li>
            <button
              disabled={currentFolderId == null}
              onClick={() => escolher(null)}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/50 disabled:cursor-default disabled:bg-accent disabled:opacity-70"
            >
              <FolderOutput className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span>Fora das pastas</span>
              {currentFolderId == null && <span className="ml-auto text-xs text-muted-foreground">atual</span>}
            </button>
          </li>
          {arvore.flatMap((no) => linha(no, 0))}
        </ul>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
