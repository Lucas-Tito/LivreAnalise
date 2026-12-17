import type { ComponentPropsWithoutRef, JSX } from 'react'
import { cn } from '@/lib/utils'
import { areaLabel } from '@shared/pdfArea'
import type { CodingWithCode } from '@shared/types'

interface Props extends Omit<ComponentPropsWithoutRef<'button'>, 'children'> {
  quote: CodingWithCode
  documentName: string
  active?: boolean
  /** Mostra o código da citação: na lista de um código só, ele é o título. */
  showCode?: boolean
}

// Uma citação na lista: documento, posição e o texto do trecho. Clicar abre o
// trecho no documento. Usada nos trechos de um código e nas tabelas de análise.
export function QuoteCard({
  quote,
  documentName,
  active = false,
  showCode = false,
  className,
  ...props
}: Props): JSX.Element {
  return (
    <button
      type="button"
      title="Localizar no texto"
      className={cn(
        'block w-full rounded-md border p-3 text-left text-sm transition-colors hover:bg-accent',
        active && 'border-primary/60 bg-accent/60',
        className
      )}
      {...props}
    >
      <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        {showCode && (
          <>
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: quote.codeColor }}
            />
            <span className="text-foreground">{quote.codeName}</span>
            <span>·</span>
          </>
        )}
        <span className="truncate">
          {documentName} ·{' '}
          {quote.area ? areaLabel(quote.area) : `${quote.startPos}-${quote.endPos}`}
        </span>
      </div>
      {quote.text && <div className="line-clamp-3">{quote.text}</div>}
    </button>
  )
}
