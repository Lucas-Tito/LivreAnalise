import { type JSX, useEffect, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { lerPalavrasVazias, PALAVRAS_VAZIAS_PADRAO } from '@shared/vocabulario/palavrasVazias'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  palavras: string[]
  /** null volta para a lista padrão. */
  onSalvar: (palavras: string[] | null) => void
}

export function PalavrasVaziasDialog({ open, onOpenChange, palavras, onSalvar }: Props): JSX.Element {
  const [texto, setTexto] = useState('')

  useEffect(() => {
    if (open) setTexto(palavras.join('\n'))
  }, [open, palavras])

  const lidas = lerPalavrasVazias(texto)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Palavras vazias</DialogTitle>
          <DialogDescription>
            Palavras que ficam fora das contagens, uma por linha. A lista padrão é a do projeto
            Snowball, com artigos, preposições, pronomes e formas de ser, estar, ter e haver. A
            lista vale para todos os projetos.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          spellCheck={false}
          className="h-72 font-mono text-xs"
        />
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">{lidas.length} palavras</span>
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto"
            onClick={() => setTexto(PALAVRAS_VAZIAS_PADRAO.join('\n'))}
          >
            <RotateCcw className="h-4 w-4" />
            Restaurar padrão
          </Button>
          <Button
            size="sm"
            onClick={() => {
              const padrao =
                lidas.length === PALAVRAS_VAZIAS_PADRAO.length &&
                lidas.every((p, i) => p === PALAVRAS_VAZIAS_PADRAO[i])
              onSalvar(padrao ? null : lidas)
              onOpenChange(false)
            }}
          >
            Salvar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
