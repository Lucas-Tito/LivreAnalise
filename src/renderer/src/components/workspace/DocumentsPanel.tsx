import { type JSX, useMemo, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  ClipboardList,
  FileText,
  FilePlus,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  MoreVertical,
  Pencil,
  Trash2
} from 'lucide-react'
import { useAppStore } from '@/stores/appStore'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { SimplePromptDialog } from './SimplePromptDialog'
import { AttributesDialog } from './AttributesDialog'
import { DocumentAttributesDialog } from './DocumentAttributesDialog'
import { MoveToFolderDialog } from './MoveToFolderDialog'
import { ContextActions, DropdownActions, type ItemAction } from './itemActions'
import { cn } from '@/lib/utils'
import { mensagemDeErro } from '@/lib/erros'
import { casaBusca } from '@shared/busca'
import { buildFolderTree, describeDocumentAttributes, folderSubtreeIds, type FolderNode } from '@shared/attributes'
import { SearchButton, SearchField } from './SearchField'
import type { DocumentFolder, DocumentRecord } from '@shared/types'

type Prompt =
  | { kind: 'renameDocument'; doc: DocumentRecord }
  | { kind: 'newFolder'; parentId: number | null }
  | { kind: 'renameFolder'; folder: DocumentFolder }

type Moving = { kind: 'document'; doc: DocumentRecord } | { kind: 'folder'; folder: DocumentFolder }

const PROMPT_TITLE: Record<Prompt['kind'], string> = {
  renameDocument: 'Renomear documento',
  newFolder: 'Nova pasta',
  renameFolder: 'Renomear pasta'
}

function tentar(acao: Promise<unknown>): void {
  acao.catch((e) => alert(mensagemDeErro(e)))
}

export function DocumentsPanel(): JSX.Element {
  const documents = useAppStore((s) => s.documents)
  const currentDocument = useAppStore((s) => s.currentDocument)
  const selectDocument = useAppStore((s) => s.selectDocument)
  const importDocuments = useAppStore((s) => s.importDocuments)
  const renameDocument = useAppStore((s) => s.renameDocument)
  const deleteDocument = useAppStore((s) => s.deleteDocument)
  const folders = useAppStore((s) => s.folders)
  const attributes = useAppStore((s) => s.attributes)
  const attributeValues = useAppStore((s) => s.attributeValues)
  const createFolder = useAppStore((s) => s.createFolder)
  const renameFolder = useAppStore((s) => s.renameFolder)
  const moveFolder = useAppStore((s) => s.moveFolder)
  const deleteFolder = useAppStore((s) => s.deleteFolder)
  const moveDocumentsToFolder = useAppStore((s) => s.moveDocumentsToFolder)
  const busy = useAppStore((s) => s.busy)

  const [prompt, setPrompt] = useState<Prompt | null>(null)
  const [moving, setMoving] = useState<Moving | null>(null)
  const [attrsDoc, setAttrsDoc] = useState<DocumentRecord | null>(null)
  const [manageOpen, setManageOpen] = useState(false)
  // Gerenciar a partir do diálogo de um documento: ao fechar, volta para ele.
  const [voltarPara, setVoltarPara] = useState<DocumentRecord | null>(null)
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set())
  const [buscaAberta, setBuscaAberta] = useState(false)
  const [termo, setTermo] = useState('')
  const fecharBusca = (): void => {
    setBuscaAberta(false)
    setTermo('')
  }
  const filtrando = termo.trim() !== ''
  const visiveis = documents.filter((doc) => casaBusca(doc.name, termo))
  const arvore = useMemo(() => buildFolderTree(folders, documents), [folders, documents])

  const abrirGerenciar = (): void => setManageOpen(true)

  const toggle = (id: number): void =>
    setCollapsed((atual) => {
      const proximo = new Set(atual)
      if (proximo.has(id)) proximo.delete(id)
      else proximo.add(id)
      return proximo
    })

  // Uma lista só para o `···` e para o botão direito (ver itemActions).
  const documentActions = (doc: DocumentRecord): ItemAction[] => [
    { label: 'Renomear', icon: Pencil, run: () => setPrompt({ kind: 'renameDocument', doc }) },
    { label: 'Características…', icon: ClipboardList, run: () => setAttrsDoc(doc) },
    ...(folders.length > 0
      ? [{ label: 'Mover para pasta…', icon: FolderInput, run: () => setMoving({ kind: 'document', doc }) }]
      : []),
    {
      label: 'Excluir',
      icon: Trash2,
      destructive: true,
      run: () => {
        if (confirm(`Excluir "${doc.name}" e todas as suas citações?`)) {
          void deleteDocument(doc.id)
        }
      }
    }
  ]

  const folderActions = (folder: DocumentFolder): ItemAction[] => {
    const destinos = folders.length - folderSubtreeIds(folders, folder.id).size
    return [
      { label: 'Nova subpasta', icon: FolderPlus, run: () => setPrompt({ kind: 'newFolder', parentId: folder.id }) },
      { label: 'Renomear', icon: Pencil, run: () => setPrompt({ kind: 'renameFolder', folder }) },
      ...(destinos > 0 || folder.parentId != null
        ? [{ label: 'Mover para pasta…', icon: FolderInput, run: () => setMoving({ kind: 'folder', folder }) }]
        : []),
      {
        label: 'Excluir',
        icon: Trash2,
        destructive: true,
        run: () => {
          const subpastas = folderSubtreeIds(folders, folder.id).size > 1
          if (
            confirm(
              `Excluir a pasta "${folder.name}"${subpastas ? ' e as subpastas dela' : ''}? ` +
                'Os documentos não são apagados: voltam para fora das pastas.'
            )
          ) {
            tentar(deleteFolder(folder.id))
          }
        }
      }
    ]
  }

  const renderDocument = (doc: DocumentRecord, nivel: number): JSX.Element => {
    const actions = documentActions(doc)
    const caracteristicas = describeDocumentAttributes(attributes, attributeValues, doc.id)
    return (
      <li key={`doc-${doc.id}`}>
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <div
              data-document-row={doc.id}
              onContextMenu={(e) => e.stopPropagation()}
              className={cn(
                'group flex items-center gap-2 rounded-md py-1.5 pr-2 text-sm',
                currentDocument?.id === doc.id ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/50'
              )}
              style={{ paddingLeft: nivel * 14 + 8 }}
            >
              <button
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                onClick={() => selectDocument(doc.id)}
                title={
                  caracteristicas.length > 0
                    ? caracteristicas.map((c) => `${c.name}: ${c.value}`).join('\n')
                    : undefined
                }
              >
                <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{doc.name}</span>
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="opacity-0 group-hover:opacity-100" aria-label={`Ações de ${doc.name}`}>
                    <MoreVertical className="h-4 w-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownActions actions={actions} />
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent>
            <ContextActions actions={actions} />
          </ContextMenuContent>
        </ContextMenu>
      </li>
    )
  }

  const renderFolder = (no: FolderNode, nivel: number): JSX.Element => {
    const recolhida = collapsed.has(no.folder.id)
    const actions = folderActions(no.folder)
    return (
      <li key={`folder-${no.folder.id}`}>
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <div
              data-folder-row={no.folder.id}
              onContextMenu={(e) => e.stopPropagation()}
              className="group flex items-center gap-1 rounded-md py-1.5 pr-2 text-sm hover:bg-accent/50"
              style={{ paddingLeft: nivel * 14 + 4 }}
            >
              <button
                className="flex min-w-0 flex-1 items-center gap-1 text-left"
                onClick={() => toggle(no.folder.id)}
                aria-expanded={!recolhida}
              >
                <span className="flex h-4 w-4 shrink-0 items-center justify-center text-muted-foreground">
                  {recolhida ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </span>
                {recolhida ? (
                  <Folder className="h-4 w-4 shrink-0 text-muted-foreground" />
                ) : (
                  <FolderOpen className="h-4 w-4 shrink-0 text-muted-foreground" />
                )}
                <span className="ml-1 truncate">{no.folder.name}</span>
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="opacity-0 group-hover:opacity-100" aria-label={`Ações de ${no.folder.name}`}>
                    <MoreVertical className="h-4 w-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownActions actions={actions} />
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent>
            <ContextActions actions={actions} />
          </ContextMenuContent>
        </ContextMenu>
        {!recolhida && (no.children.length > 0 || no.documents.length > 0) && (
          <ul className="space-y-0.5">
            {no.children.map((filho) => renderFolder(filho, nivel + 1))}
            {no.documents.map((doc) => renderDocument(doc, nivel + 1))}
          </ul>
        )}
      </li>
    )
  }

  const submitPrompt = (valor: string): void => {
    if (!prompt) return
    if (prompt.kind === 'renameDocument') tentar(renameDocument(prompt.doc.id, valor))
    else if (prompt.kind === 'renameFolder') tentar(renameFolder(prompt.folder.id, valor))
    else {
      const pai = prompt.parentId
      tentar(
        createFolder(valor, pai).then(() => {
          // a subpasta nova aparece: a pasta onde ela entrou abre
          if (pai != null) setCollapsed((atual) => new Set([...atual].filter((id) => id !== pai)))
        })
      )
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b p-2">
        <div className="flex gap-1">
          {/* Botão dividido, como o Novo código: o clique importa, que é o
              caso comum; a seta abre pasta e características. */}
          <div className="flex min-w-0 flex-1">
            <Button
              size="sm"
              variant="secondary"
              className="min-w-0 flex-1 rounded-r-none"
              disabled={busy}
              onClick={importDocuments}
            >
              <FilePlus className="h-4 w-4" /> Importar documentos
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="sm"
                  variant="secondary"
                  className="rounded-l-none border-l border-background/60 px-1.5"
                  title="Nova pasta ou características"
                  aria-label="Nova pasta ou características"
                >
                  <ChevronDown className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setPrompt({ kind: 'newFolder', parentId: null })}>
                  <FolderPlus className="h-4 w-4" /> Nova pasta
                </DropdownMenuItem>
                <DropdownMenuItem onClick={abrirGerenciar}>
                  <ClipboardList className="h-4 w-4" /> Características dos documentos
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <SearchButton
            active={buscaAberta}
            title="Buscar documento"
            onClick={() => (buscaAberta ? fecharBusca() : setBuscaAberta(true))}
          />
        </div>
        {buscaAberta && (
          <SearchField
            value={termo}
            onChange={setTermo}
            onClose={fecharBusca}
            placeholder="Nome do documento"
          />
        )}
      </div>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div data-document-root className="flex-1 overflow-auto p-1">
            {documents.length === 0 && folders.length === 0 ? (
              <p className="p-4 text-center text-xs text-muted-foreground">
                Nenhum documento importado.
              </p>
            ) : filtrando ? (
              visiveis.length === 0 ? (
                <p className="p-4 text-center text-xs text-muted-foreground">
                  Nenhum documento encontrado.
                </p>
              ) : (
                // Na busca a lista é plana: um documento dentro de pasta
                // recolhida ficaria escondido.
                <ul className="space-y-0.5">{visiveis.map((doc) => renderDocument(doc, 0))}</ul>
              )
            ) : (
              <ul className="space-y-0.5">
                {arvore.folders.map((no) => renderFolder(no, 0))}
                {arvore.loose.map((doc) => renderDocument(doc, 0))}
              </ul>
            )}
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem disabled={busy} onClick={importDocuments}>
            <FilePlus className="h-4 w-4" /> Importar documentos
          </ContextMenuItem>
          <ContextMenuItem onClick={() => setPrompt({ kind: 'newFolder', parentId: null })}>
            <FolderPlus className="h-4 w-4" /> Nova pasta
          </ContextMenuItem>
          <ContextMenuItem onClick={abrirGerenciar}>
            <ClipboardList className="h-4 w-4" /> Características dos documentos
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>

      <SimplePromptDialog
        open={prompt !== null}
        onOpenChange={(o) => !o && setPrompt(null)}
        title={prompt ? PROMPT_TITLE[prompt.kind] : ''}
        label="Nome"
        initialValue={
          prompt?.kind === 'renameDocument'
            ? prompt.doc.name
            : prompt?.kind === 'renameFolder'
              ? prompt.folder.name
              : ''
        }
        onSubmit={submitPrompt}
      />

      <MoveToFolderDialog
        open={moving !== null}
        onOpenChange={(o) => !o && setMoving(null)}
        title={moving?.kind === 'document' ? `Mover "${moving.doc.name}"` : moving ? `Mover a pasta "${moving.folder.name}"` : ''}
        folders={folders}
        currentFolderId={
          moving?.kind === 'document' ? moving.doc.folderId ?? null : moving?.kind === 'folder' ? moving.folder.parentId : null
        }
        excluded={moving?.kind === 'folder' ? folderSubtreeIds(folders, moving.folder.id) : undefined}
        onPick={(destino) => {
          if (!moving) return
          if (moving.kind === 'document') tentar(moveDocumentsToFolder([moving.doc.id], destino))
          else tentar(moveFolder(moving.folder.id, destino))
        }}
      />

      <DocumentAttributesDialog
        document={attrsDoc}
        onOpenChange={(o) => !o && setAttrsDoc(null)}
        onManage={() => {
          setVoltarPara(attrsDoc)
          setAttrsDoc(null)
          setManageOpen(true)
        }}
      />

      <AttributesDialog
        open={manageOpen}
        onOpenChange={(o) => {
          setManageOpen(o)
          if (!o && voltarPara) {
            setAttrsDoc(voltarPara)
            setVoltarPara(null)
          }
        }}
      />
    </div>
  )
}
