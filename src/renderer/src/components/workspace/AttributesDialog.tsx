import { type JSX, useEffect, useState } from 'react'
import { Pencil, Plus, Trash2, X } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useAppStore } from '@/stores/appStore'
import { mensagemDeErro } from '@/lib/erros'
import { ATTRIBUTE_TYPES, ATTRIBUTE_TYPE_LABEL, cleanOptions } from '@shared/attributes'
import type { AttributeType, DocumentAttribute } from '@shared/types'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
}

// Uma linha do editor de opções. `original` é o texto que a opção tinha ao
// abrir o editor: é por ele que uma opção renomeada leva junto os documentos
// que já a usavam, em vez de eles perderem o valor.
interface OpcaoEditada {
  chave: number
  texto: string
  original: string | null
}

/**
 * Lista das características de documento (Gênero, Idade...) com criar,
 * editar e excluir. A edição troca o conteúdo do mesmo diálogo, em vez de
 * abrir um segundo por cima.
 */
export function AttributesDialog({ open, onOpenChange }: Props): JSX.Element {
  const attributes = useAppStore((s) => s.attributes)
  const attributeValues = useAppStore((s) => s.attributeValues)
  const deleteAttribute = useAppStore((s) => s.deleteAttribute)
  // undefined: a lista; null: criando; uma característica: editando
  const [editando, setEditando] = useState<DocumentAttribute | null | undefined>(undefined)
  const [aviso, setAviso] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setEditando(undefined)
      setAviso(null)
    }
  }, [open])

  const usos = (id: number): number => attributeValues.filter((v) => v.attributeId === id).length

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {editando === undefined
              ? 'Características dos documentos'
              : editando === null
                ? 'Nova característica'
                : `Editar ${editando.name}`}
          </DialogTitle>
        </DialogHeader>
        {editando === undefined ? (
          <>
            <p className="text-xs text-muted-foreground">
              Descrevem o documento inteiro, como o gênero ou a idade de quem foi entrevistado. O valor
              de cada documento fica no menu dele, em Características.
            </p>
            {aviso && (
              <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-xs">{aviso}</p>
            )}
            {attributes.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">Nenhuma característica ainda.</p>
            ) : (
              <ul className="max-h-72 space-y-0.5 overflow-auto">
                {attributes.map((a) => (
                  <li key={a.id} className="group flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent/50">
                    <span className="min-w-0 flex-1 truncate" title={a.description ?? undefined}>
                      {a.name}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">{ATTRIBUTE_TYPE_LABEL[a.type]}</span>
                    <button
                      className="text-muted-foreground hover:text-foreground"
                      aria-label={`Editar ${a.name}`}
                      title="Editar"
                      onClick={() => {
                        setAviso(null)
                        setEditando(a)
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      className="text-muted-foreground hover:text-destructive"
                      aria-label={`Excluir ${a.name}`}
                      title="Excluir"
                      onClick={() => {
                        const n = usos(a.id)
                        const detalhe =
                          n === 0 ? '' : n === 1 ? ' O valor dela sai de 1 documento.' : ` O valor dela sai de ${n} documentos.`
                        if (confirm(`Excluir a característica "${a.name}"?${detalhe}`)) {
                          deleteAttribute(a.id).catch((e) => alert(mensagemDeErro(e)))
                        }
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  setAviso(null)
                  setEditando(null)
                }}
              >
                <Plus className="h-4 w-4" /> Nova característica
              </Button>
              <Button onClick={() => onOpenChange(false)}>Fechar</Button>
            </DialogFooter>
          </>
        ) : (
          <AttributeEditor
            attribute={editando}
            onDone={(mensagem) => {
              setAviso(mensagem)
              setEditando(undefined)
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function AttributeEditor({
  attribute,
  onDone
}: {
  attribute: DocumentAttribute | null
  onDone: (aviso: string | null) => void
}): JSX.Element {
  const createAttribute = useAppStore((s) => s.createAttribute)
  const updateAttribute = useAppStore((s) => s.updateAttribute)
  const [name, setName] = useState(attribute?.name ?? '')
  const [type, setType] = useState<AttributeType>(attribute?.type ?? 'text')
  const [description, setDescription] = useState(attribute?.description ?? '')
  const [opcoes, setOpcoes] = useState<OpcaoEditada[]>(() =>
    attribute && attribute.type === 'list'
      ? attribute.options.map((o, i) => ({ chave: i, texto: o, original: o }))
      : [{ chave: 0, texto: '', original: null }]
  )
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  const novaOpcao = (): void =>
    setOpcoes((atual) => [...atual, { chave: Math.max(-1, ...atual.map((o) => o.chave)) + 1, texto: '', original: null }])

  const salvar = async (): Promise<void> => {
    if (enviando) return
    if (!name.trim()) {
      setErro('Dê um nome à característica.')
      return
    }
    const options = type === 'list' ? cleanOptions(opcoes.map((o) => o.texto)) : []
    if (type === 'list' && options.length === 0) {
      setErro('Uma lista de opções precisa de pelo menos uma opção.')
      return
    }
    setEnviando(true)
    try {
      if (!attribute) {
        await createAttribute({ name, type, options, description })
        onDone(null)
        return
      }
      const renamedOptions = opcoes
        .filter((o) => o.original != null && o.texto.trim() && o.texto.trim() !== o.original)
        .map((o): [string, string] => [o.original as string, o.texto.trim()])
      const { removedValues } = await updateAttribute({
        id: attribute.id,
        name,
        type,
        options,
        renamedOptions,
        description
      })
      onDone(
        removedValues === 0
          ? null
          : `${removedValues === 1 ? '1 documento perdeu o valor' : `${removedValues} documentos perderam o valor`} de ${name.trim()}, que não cabia mais. Desfazer traz de volta.`
      )
    } catch (e) {
      setErro(mensagemDeErro(e))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <>
      <div className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="attr-name" className="text-sm font-medium">Nome</label>
          <Input
            id="attr-name"
            autoFocus
            value={name}
            placeholder="Ex.: Gênero, Idade, Cidade"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void salvar()
            }}
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="attr-type" className="text-sm font-medium">Tipo</label>
          <select
            id="attr-type"
            value={type}
            onChange={(e) => setType(e.target.value as AttributeType)}
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
          >
            {ATTRIBUTE_TYPES.map((t) => (
              <option key={t} value={t}>{ATTRIBUTE_TYPE_LABEL[t]}</option>
            ))}
          </select>
        </div>
        {type === 'list' && (
          <div className="space-y-1.5">
            <span className="text-sm font-medium">Opções</span>
            <ul className="space-y-1">
              {opcoes.map((o, i) => (
                <li key={o.chave} className="flex items-center gap-1">
                  <Input
                    aria-label={`Opção ${i + 1}`}
                    value={o.texto}
                    autoFocus={o.original == null && i > 0}
                    onChange={(e) =>
                      setOpcoes((atual) => atual.map((x) => (x.chave === o.chave ? { ...x, texto: e.target.value } : x)))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        novaOpcao()
                      }
                    }}
                  />
                  <button
                    className="shrink-0 p-1 text-muted-foreground hover:text-destructive"
                    aria-label={`Remover opção ${i + 1}`}
                    title="Remover opção"
                    onClick={() => setOpcoes((atual) => atual.filter((x) => x.chave !== o.chave))}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
            <Button size="sm" variant="ghost" onClick={novaOpcao}>
              <Plus className="h-3.5 w-3.5" /> Adicionar opção
            </Button>
          </div>
        )}
        <div className="space-y-1.5">
          <label htmlFor="attr-description" className="text-sm font-medium">Descrição</label>
          <Textarea
            id="attr-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Descrição opcional da característica"
          />
        </div>
        {erro && <p className="text-xs text-destructive">{erro}</p>}
      </div>
      <DialogFooter>
        <Button variant="ghost" onClick={() => onDone(null)}>
          Voltar
        </Button>
        <Button onClick={() => void salvar()} disabled={enviando}>
          Salvar
        </Button>
      </DialogFooter>
    </>
  )
}
