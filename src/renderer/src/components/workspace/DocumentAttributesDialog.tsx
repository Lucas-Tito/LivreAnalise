import { type JSX, useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAppStore } from '@/stores/appStore'
import { mensagemDeErro } from '@/lib/erros'
import { formatAttributeValue, normalizeAttributeValue } from '@shared/attributes'
import type { DocumentAttribute, DocumentRecord } from '@shared/types'

interface Props {
  document: DocumentRecord | null
  onOpenChange: (open: boolean) => void
  /** Abre a lista de características, para criar ou editar. */
  onManage: () => void
}

// O campo mostra o valor como a pessoa escreve: número com vírgula. A data
// fica em AAAA-MM-DD, que é o que o campo de data do navegador usa.
function valorDoCampo(a: DocumentAttribute, guardado: string | undefined): string {
  if (guardado == null) return ''
  return a.type === 'number' ? formatAttributeValue('number', guardado) : guardado
}

function mensagemDoCampo(a: DocumentAttribute): string {
  if (a.type === 'number') return 'Não é um número.'
  if (a.type === 'date') return 'Não é uma data.'
  return 'Valor inválido.'
}

/** As características de um documento: um campo por característica. */
export function DocumentAttributesDialog({ document, onOpenChange, onManage }: Props): JSX.Element {
  const attributes = useAppStore((s) => s.attributes)
  const attributeValues = useAppStore((s) => s.attributeValues)
  const setDocumentAttributes = useAppStore((s) => s.setDocumentAttributes)
  const [campos, setCampos] = useState<Record<number, string>>({})
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  const docId = document?.id ?? null
  useEffect(() => {
    if (docId == null) return
    const guardados = new Map(
      attributeValues.filter((v) => v.documentId === docId).map((v) => [v.attributeId, v.value])
    )
    setCampos(Object.fromEntries(attributes.map((a) => [a.id, valorDoCampo(a, guardados.get(a.id))])))
    setErro(null)
    // Só ao abrir (ou trocar de documento ou de características): os valores
    // guardados não entram na dependência para não apagar o que está sendo
    // digitado.
  }, [docId, attributes])

  const invalidos = new Set(
    attributes
      .filter((a) => (campos[a.id] ?? '').trim() && normalizeAttributeValue(a.type, a.options, campos[a.id]) == null)
      .map((a) => a.id)
  )

  const salvar = async (): Promise<void> => {
    if (!document || enviando || invalidos.size > 0) return
    setEnviando(true)
    try {
      await setDocumentAttributes(
        document.id,
        attributes.map((a) => ({ attributeId: a.id, value: campos[a.id] ?? '' }))
      )
      onOpenChange(false)
    } catch (e) {
      setErro(mensagemDeErro(e))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Dialog open={document !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="truncate">Características — {document?.name}</DialogTitle>
        </DialogHeader>
        {attributes.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhuma característica criada ainda. Características descrevem o documento inteiro, como o
            gênero ou a idade de quem foi entrevistado, e valem para todos os documentos do projeto.
          </p>
        ) : (
          <div className="max-h-[60vh] space-y-3 overflow-auto pr-1">
            {attributes.map((a) => {
              const id = `attr-value-${a.id}`
              const valor = campos[a.id] ?? ''
              const mudar = (v: string): void => setCampos((atual) => ({ ...atual, [a.id]: v }))
              return (
                <div key={a.id} className="space-y-1">
                  <label htmlFor={id} className="text-sm font-medium" title={a.description ?? undefined}>
                    {a.name}
                  </label>
                  {a.type === 'list' ? (
                    <select
                      id={id}
                      value={valor}
                      onChange={(e) => mudar(e.target.value)}
                      className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                    >
                      <option value="">—</option>
                      {a.options.map((o) => (
                        <option key={o} value={o}>{o}</option>
                      ))}
                    </select>
                  ) : (
                    <Input
                      id={id}
                      type={a.type === 'date' ? 'date' : 'text'}
                      inputMode={a.type === 'number' ? 'decimal' : undefined}
                      value={valor}
                      onChange={(e) => mudar(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void salvar()
                      }}
                    />
                  )}
                  {invalidos.has(a.id) && <p className="text-xs text-destructive">{mensagemDoCampo(a)}</p>}
                </div>
              )
            })}
          </div>
        )}
        {erro && <p className="text-xs text-destructive">{erro}</p>}
        <DialogFooter className="sm:justify-between">
          <Button variant="ghost" onClick={onManage}>
            {attributes.length === 0 ? 'Criar característica' : 'Gerenciar características'}
          </Button>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            {attributes.length > 0 && (
              <Button onClick={() => void salvar()} disabled={enviando || invalidos.size > 0}>
                Salvar
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
