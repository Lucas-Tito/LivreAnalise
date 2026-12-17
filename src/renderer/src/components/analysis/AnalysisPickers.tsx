import type { JSX } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import type { CodeSet } from '@shared/codeAnalysis'
import type { DocumentRecord } from '@shared/types'

function Check({
  checked,
  onChange,
  children,
  className,
  style
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  children: React.ReactNode
  className?: string
  style?: React.CSSProperties
}): JSX.Element {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-accent',
        className
      )}
      style={style}
    >
      <input
        type="checkbox"
        className="h-3.5 w-3.5 shrink-0 accent-primary"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {children}
    </label>
  )
}

function QuickLink({ onClick, children }: { onClick: () => void; children: React.ReactNode }): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
    >
      {children}
    </button>
  )
}

interface DocumentPickerProps {
  documents: DocumentRecord[]
  /** null: todos. */
  selected: number[] | null
  onChange: (ids: number[] | null) => void
}

export function DocumentPicker({ documents, selected, onChange }: DocumentPickerProps): JSX.Element {
  const chosen = new Set(selected ?? documents.map((d) => d.id))
  const count = documents.filter((d) => chosen.has(d.id)).length
  const label = selected == null ? `Todos (${documents.length})` : `${count} de ${documents.length}`

  const toggle = (id: number, on: boolean): void => {
    const next = new Set(chosen)
    if (on) next.add(id)
    else next.delete(id)
    // escolher todos de novo volta a "todos": um documento importado depois entra sozinho
    onChange(next.size === documents.length ? null : documents.filter((d) => next.has(d.id)).map((d) => d.id))
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline">
          <span className="text-muted-foreground">Documentos:</span> {label}
          <ChevronDown className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-2">
        <div className="mb-1 flex gap-3 px-1.5">
          <QuickLink onClick={() => onChange(null)}>Todos</QuickLink>
          <QuickLink onClick={() => onChange([])}>Nenhum</QuickLink>
        </div>
        <div className="max-h-72 overflow-auto">
          {documents.length === 0 && (
            <p className="px-1.5 py-2 text-sm text-muted-foreground">O projeto ainda não tem documentos.</p>
          )}
          {documents.map((d) => (
            <Check key={d.id} checked={chosen.has(d.id)} onChange={(on) => toggle(d.id, on)}>
              <span className="truncate" title={d.name}>
                {d.name}
              </span>
            </Check>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}

interface CodePickerProps {
  sets: CodeSet[]
  /** As linhas escolhidas, já resolvidas (o padrão "todos os códigos" incluído). */
  selected: CodeSet[]
  onChange: (keys: string[] | null) => void
}

export function CodePicker({ sets, selected, onChange }: CodePickerProps): JSX.Element {
  const chosen = new Set(selected.map((s) => s.key))
  const toggle = (key: string, on: boolean): void => {
    const next = new Set(chosen)
    if (on) next.add(key)
    else next.delete(key)
    // mantém a ordem da aba de códigos, não a ordem dos cliques
    onChange(sets.filter((s) => next.has(s.key)).map((s) => s.key))
  }
  const only = (kind: CodeSet['kind']): void =>
    onChange(sets.filter((s) => s.kind === kind).map((s) => s.key))

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline">
          <span className="text-muted-foreground">Códigos:</span> {selected.length}
          <ChevronDown className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-96 p-2">
        <p className="mb-1.5 px-1.5 text-xs text-muted-foreground">
          Uma categoria ou um grupo marcado vira uma linha só, com a soma dos códigos dele.
        </p>
        <div className="mb-1 flex gap-3 px-1.5">
          <QuickLink onClick={() => onChange(null)}>Todos os códigos</QuickLink>
          <QuickLink onClick={() => only('category')}>Só categorias</QuickLink>
          <QuickLink onClick={() => only('group')}>Só grupos</QuickLink>
          <QuickLink onClick={() => onChange([])}>Nenhum</QuickLink>
        </div>
        <div className="max-h-80 overflow-auto">
          {sets.length === 0 && (
            <p className="px-1.5 py-2 text-sm text-muted-foreground">O projeto ainda não tem códigos.</p>
          )}
          {sets.map((s) => (
            <Check
              key={s.key}
              checked={chosen.has(s.key)}
              onChange={(on) => toggle(s.key, on)}
              style={{ paddingLeft: `${0.375 + s.depth * 1}rem` }}
            >
              {s.kind !== 'group' && (
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
              )}
              <span className={cn('truncate', s.kind !== 'code' && 'font-medium')} title={s.label}>
                {s.label}
              </span>
              {s.kind !== 'code' && (
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                  {s.kind === 'category' ? 'categoria' : 'grupo'}
                </span>
              )}
            </Check>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
