import type { JSX } from 'react'
import type { LucideIcon } from 'lucide-react'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { ContextMenuItem } from '@/components/ui/context-menu'

/**
 * Uma ação do menu de um código, categoria ou grupo.
 *
 * O `···` e o botão direito renderizam a mesma lista: quem clica com o botão
 * direito espera as mesmas ações do `···`, e duas listas escritas à mão
 * divergem a cada mudança (decisão registrada no AGENTS.md).
 */
export interface ItemAction {
  label: string
  icon: LucideIcon
  run: () => void
  destructive?: boolean
}

const DESTRUCTIVE = 'text-destructive focus:text-destructive'

export function DropdownActions({ actions }: { actions: ItemAction[] }): JSX.Element {
  return (
    <>
      {actions.map(({ label, icon: Icon, run, destructive }) => (
        <DropdownMenuItem key={label} className={destructive ? DESTRUCTIVE : undefined} onClick={run}>
          <Icon className="h-4 w-4" /> {label}
        </DropdownMenuItem>
      ))}
    </>
  )
}

export function ContextActions({ actions }: { actions: ItemAction[] }): JSX.Element {
  return (
    <>
      {actions.map(({ label, icon: Icon, run, destructive }) => (
        <ContextMenuItem key={label} className={destructive ? DESTRUCTIVE : undefined} onClick={run}>
          <Icon className="h-4 w-4" /> {label}
        </ContextMenuItem>
      ))}
    </>
  )
}
