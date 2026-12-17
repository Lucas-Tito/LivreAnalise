import { type JSX, useEffect, useMemo, useState } from 'react'
import { Download, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/stores/appStore'
import { useAnalysisStore, type AnalysisTab } from '@/stores/analysisStore'
import { cn } from '@/lib/utils'
import { mensagemDeErro } from '@/lib/erros'
import {
  buildCodeSets,
  codeDocumentCsv,
  codeDocumentTable,
  codeSequence,
  cooccurrenceCsv,
  cooccurrenceTable,
  coverageCsv,
  coverageTable,
  formatPercent,
  sequenceCsv,
  setLabel,
  type CodeSet
} from '@shared/codeAnalysis'
import type { CodingWithCode, DocumentRecord } from '@shared/types'
import { CodePicker, DocumentPicker } from './AnalysisPickers'
import { CitationsDialog, type CitationList } from './CitationsDialog'

const TABS: { id: AnalysisTab; label: string; explicacao: string }[] = [
  {
    id: 'documents',
    label: 'Códigos nos documentos',
    explicacao: 'Quantas citações de cada código há em cada documento.'
  },
  {
    id: 'cooccurrence',
    label: 'Coocorrência',
    explicacao:
      'Quantas vezes dois códigos marcam o mesmo trecho ou trechos que se sobrepõem. Citação por área só se cruza com outra área da mesma página.'
  },
  {
    id: 'coverage',
    label: 'Cobertura',
    explicacao:
      'Quanto do texto de cada documento cada código cobre. Trechos sobrepostos do mesmo código contam uma vez.'
  },
  {
    id: 'sequence',
    label: 'Ordem dos códigos',
    explicacao:
      'Onde as citações do código aparecem em cada documento, do início ao fim. Clique numa faixa para ver as citações.'
  }
]

// Sombra da célula: mais forte quanto maior o número, para a tabela se ler de
// relance. Zero fica sem cor.
function shade(value: number): React.CSSProperties | undefined {
  if (value <= 0) return undefined
  return { backgroundColor: `hsl(var(--primary) / ${0.08 + 0.3 * Math.min(1, value)})` }
}

function SetName({ set }: { set: CodeSet }): JSX.Element {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      {set.kind !== 'group' && (
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: set.color }} />
      )}
      <span className="truncate" title={setLabel(set)}>
        {setLabel(set)}
      </span>
    </span>
  )
}

const th = 'border-b border-r bg-card px-2 py-1.5 text-left text-xs font-medium text-muted-foreground'
const rowHead = 'sticky left-0 z-10 max-w-[16rem] border-b border-r bg-card px-2 py-1.5 font-normal'
const td = 'border-b border-r px-2 py-1.5 text-right tabular-nums'

function ColumnHead({ label }: { label: string }): JSX.Element {
  return (
    <th className={cn(th, 'sticky top-0 z-20 max-w-[9rem] text-right')}>
      <span className="block truncate" title={label}>
        {label}
      </span>
    </th>
  )
}

function CellButton({
  onClick,
  disabled,
  children
}: {
  onClick: () => void
  disabled: boolean
  children: React.ReactNode
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={disabled ? undefined : 'Ver as citações'}
      className="w-full text-right enabled:hover:underline disabled:cursor-default"
    >
      {children}
    </button>
  )
}

export function AnalysisView(): JSX.Element {
  const project = useAppStore((s) => s.project)
  const documents = useAppStore((s) => s.documents)
  const codes = useAppStore((s) => s.codes)
  const collections = useAppStore((s) => s.collections)
  const collectionMembers = useAppStore((s) => s.collectionMembers)
  const toggleAnalysis = useAppStore((s) => s.toggleAnalysis)
  const a = useAnalysisStore()
  const syncProject = useAnalysisStore((s) => s.syncProject)
  const [codings, setCodings] = useState<CodingWithCode[]>([])
  const [citations, setCitations] = useState<CitationList | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    syncProject(project?.guid ?? null)
  }, [project?.guid, syncProject])

  // `codes` muda a cada mutação de citação (o usageCount vem junto) e com o
  // desfazer; `documents`, quando um texto é editado. Os dois servem de sinal
  // para recontar.
  useEffect(() => {
    let vivo = true
    window.api.codings
      .listAll()
      .then((lista) => {
        if (vivo) setCodings(lista)
      })
      .catch((e) => {
        if (vivo) setErro(mensagemDeErro(e))
      })
    return () => {
      vivo = false
    }
  }, [codes, documents])

  const allSets = useMemo(
    () => buildCodeSets(codes, collections, collectionMembers),
    [codes, collections, collectionMembers]
  )
  const sets = useMemo(
    () =>
      a.setKeys == null
        ? allSets.filter((s) => s.kind === 'code')
        : allSets.filter((s) => a.setKeys?.includes(s.key)),
    [allSets, a.setKeys]
  )
  const docs: DocumentRecord[] = useMemo(
    () => (a.documentIds == null ? documents : documents.filter((d) => a.documentIds?.includes(d.id))),
    [documents, a.documentIds]
  )
  const byId = useMemo(() => new Map(codings.map((c) => [c.id, c])), [codings])

  const showCitations = (title: string, ids: number[]): void => {
    const quotes = ids
      .map((id) => byId.get(id))
      .filter((q): q is CodingWithCode => q != null)
      .sort((x, y) => x.documentId - y.documentId || x.startPos - y.startPos)
    setCitations({ title, quotes })
  }

  const tab = TABS.find((t) => t.id === a.tab) ?? TABS[0]
  const sequenceSet = sets.find((s) => s.key === a.sequenceKey) ?? sets[0] ?? null

  const csv = (): string | null => {
    if (sets.length === 0 || docs.length === 0) return null
    switch (a.tab) {
      case 'documents':
        return codeDocumentCsv(sets, docs, codeDocumentTable(sets, docs, codings), a.presence)
      case 'cooccurrence':
        return cooccurrenceCsv(sets, cooccurrenceTable(sets, docs, codings))
      case 'coverage':
        return coverageCsv(sets, docs, coverageTable(sets, docs, codings))
      case 'sequence':
        return sequenceSet ? sequenceCsv(sequenceSet, docs, codeSequence(sequenceSet, docs, codings)) : null
    }
  }

  const exportar = async (): Promise<void> => {
    const content = csv()
    if (!content) return
    try {
      await window.api.analysis.saveCsv(`${project?.name ?? 'Projeto'} - ${tab.label}.csv`, content)
    } catch (e) {
      alert(`Erro ao exportar: ${mensagemDeErro(e)}`)
    }
  }

  const vazio =
    docs.length === 0
      ? 'Escolha ao menos um documento.'
      : sets.length === 0
        ? 'Escolha ao menos um código.'
        : null

  return (
    <div className="flex min-w-0 flex-1 flex-col bg-background">
      <div className="flex shrink-0 items-center gap-1 border-b bg-card px-3">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => a.setTab(t.id)}
            className={cn(
              'border-b-2 px-3 py-2.5 text-sm transition-colors',
              a.tab === t.id
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            {t.label}
          </button>
        ))}
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto"
          onClick={() => void toggleAnalysis()}
          aria-label="Fechar análises"
          title="Fechar análises"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b px-3 py-2">
        <DocumentPicker documents={documents} selected={a.documentIds} onChange={a.setDocumentIds} />
        <CodePicker sets={allSets} selected={sets} onChange={a.setSetKeys} />
        {a.tab === 'documents' && (
          <div className="flex items-center gap-0.5 rounded-md border p-0.5 text-xs">
            {[
              { on: false, label: 'Número de citações' },
              { on: true, label: 'Presença' }
            ].map((o) => (
              <button
                key={o.label}
                type="button"
                onClick={() => a.setPresence(o.on)}
                className={cn(
                  'rounded px-2 py-1 transition-colors',
                  a.presence === o.on
                    ? 'bg-accent font-medium text-foreground'
                    : 'text-muted-foreground hover:bg-accent/50'
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}
        {a.tab === 'sequence' && sets.length > 0 && (
          <select
            value={sequenceSet?.key ?? ''}
            onChange={(e) => a.setSequenceKey(e.target.value)}
            className="h-8 max-w-[16rem] rounded-md border border-input bg-transparent px-2 text-xs"
            aria-label="Código"
          >
            {sets.map((s) => (
              <option key={s.key} value={s.key}>
                {setLabel(s)}
              </option>
            ))}
          </select>
        )}
        <Button size="sm" variant="outline" className="ml-auto" disabled={vazio != null} onClick={() => void exportar()}>
          <Download className="h-4 w-4" />
          Exportar CSV
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-4">
        <p className="mb-3 text-sm text-muted-foreground">{tab.explicacao}</p>
        {erro && (
          <p className="mb-3 rounded-md border border-destructive/40 bg-destructive/10 px-2 py-1.5 text-xs text-destructive">
            Não foi possível ler as citações: {erro}
          </p>
        )}
        {vazio ? (
          <p className="py-10 text-center text-sm text-muted-foreground">{vazio}</p>
        ) : a.tab === 'documents' ? (
          <DocumentsTable sets={sets} docs={docs} codings={codings} presence={a.presence} onCell={showCitations} />
        ) : a.tab === 'cooccurrence' ? (
          <CooccurrenceTable sets={sets} docs={docs} codings={codings} onCell={showCitations} />
        ) : a.tab === 'coverage' ? (
          <CoverageView sets={sets} docs={docs} codings={codings} onCell={showCitations} />
        ) : sequenceSet ? (
          <SequenceView set={sequenceSet} docs={docs} codings={codings} onRow={showCitations} />
        ) : null}
      </div>

      <CitationsDialog list={citations} onClose={() => setCitations(null)} />
    </div>
  )
}

interface TableProps {
  sets: CodeSet[]
  docs: DocumentRecord[]
  codings: CodingWithCode[]
  onCell: (title: string, ids: number[]) => void
}

function DocumentsTable({ sets, docs, codings, presence, onCell }: TableProps & { presence: boolean }): JSX.Element {
  const t = useMemo(() => codeDocumentTable(sets, docs, codings), [sets, docs, codings])
  const max = Math.max(1, ...t.cells.flat().map((c) => c.count))
  return (
    <table className="border-separate border-spacing-0 border-l border-t text-sm">
      <thead>
        <tr>
          <th className={cn(th, 'sticky left-0 top-0 z-30')}>Código</th>
          {docs.map((d) => (
            <ColumnHead key={d.id} label={d.name} />
          ))}
          <th className={cn(th, 'sticky top-0 z-20 text-right')}>Total</th>
        </tr>
      </thead>
      <tbody>
        {sets.map((s, r) => (
          <tr key={s.key}>
            <th className={rowHead}>
              <SetName set={s} />
            </th>
            {t.cells[r].map((c, i) => (
              <td key={docs[i].id} className={td} style={shade(presence ? (c.count > 0 ? 0.5 : 0) : c.count / max)}>
                <CellButton
                  disabled={c.count === 0}
                  onClick={() => onCell(`${setLabel(s)} em ${docs[i].name}`, c.codingIds)}
                >
                  {presence ? (c.count > 0 ? '●' : '') : c.count || <span className="text-muted-foreground/50">0</span>}
                </CellButton>
              </td>
            ))}
            <td className={cn(td, 'font-medium')}>
              <CellButton
                disabled={t.rowTotals[r].count === 0}
                onClick={() => onCell(`${setLabel(s)} nos documentos escolhidos`, t.rowTotals[r].codingIds)}
              >
                {presence ? t.rowPresence[r] : t.rowTotals[r].count}
              </CellButton>
            </td>
          </tr>
        ))}
        <tr>
          <th className={cn(rowHead, 'font-medium')}>Total</th>
          {docs.map((d, i) => (
            <td key={d.id} className={cn(td, 'font-medium')}>
              <CellButton
                disabled={t.columnTotals[i].count === 0}
                onClick={() => onCell(`Códigos escolhidos em ${d.name}`, t.columnTotals[i].codingIds)}
              >
                {presence ? t.columnPresence[i] : t.columnTotals[i].count}
              </CellButton>
            </td>
          ))}
          <td className={cn(td, 'font-medium')}>{presence ? '' : t.total.count}</td>
        </tr>
      </tbody>
    </table>
  )
}

function CooccurrenceTable({ sets, docs, codings, onCell }: TableProps): JSX.Element {
  const t = useMemo(() => cooccurrenceTable(sets, docs, codings), [sets, docs, codings])
  const max = Math.max(1, ...t.flat().map((c) => c?.count ?? 0))
  return (
    <table className="border-separate border-spacing-0 border-l border-t text-sm">
      <thead>
        <tr>
          <th className={cn(th, 'sticky left-0 top-0 z-30')} />
          {sets.map((s) => (
            <ColumnHead key={s.key} label={setLabel(s)} />
          ))}
        </tr>
      </thead>
      <tbody>
        {sets.map((s, r) => (
          <tr key={s.key}>
            <th className={rowHead}>
              <SetName set={s} />
            </th>
            {t[r].map((c, i) =>
              c == null ? (
                <td key={sets[i].key} className={cn(td, 'bg-muted/40 text-muted-foreground/50')}>
                  —
                </td>
              ) : (
                <td key={sets[i].key} className={td} style={shade(c.count / max)}>
                  <CellButton
                    disabled={c.count === 0}
                    onClick={() => onCell(`${setLabel(s)} e ${setLabel(sets[i])}`, c.codingIds)}
                  >
                    {c.count || <span className="text-muted-foreground/50">0</span>}
                  </CellButton>
                </td>
              )
            )}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function CoverageView({ sets, docs, codings, onCell }: TableProps): JSX.Element {
  const t = useMemo(() => coverageTable(sets, docs, codings), [sets, docs, codings])
  const temArea = t.rowTotals.some((c) => c.areas > 0)
  const areaNote = (n: number): JSX.Element | null =>
    n > 0 ? (
      <span className="block text-[10px] text-muted-foreground">
        +{n} {n === 1 ? 'área' : 'áreas'}
      </span>
    ) : null
  return (
    <>
      <table className="border-separate border-spacing-0 border-l border-t text-sm">
        <thead>
          <tr>
            <th className={cn(th, 'sticky left-0 top-0 z-30')}>Código</th>
            {docs.map((d) => (
              <ColumnHead key={d.id} label={d.name} />
            ))}
            <th className={cn(th, 'sticky top-0 z-20 text-right')}>Total</th>
          </tr>
        </thead>
        <tbody>
          {sets.map((s, r) => (
            <tr key={s.key}>
              <th className={rowHead}>
                <SetName set={s} />
              </th>
              {t.cells[r].map((c, i) => (
                <td key={docs[i].id} className={td} style={shade(c.ratio ?? 0)}>
                  <CellButton
                    disabled={c.codingIds.length === 0}
                    onClick={() => onCell(`${setLabel(s)} em ${docs[i].name}`, c.codingIds)}
                  >
                    {c.codingIds.length === 0 ? (
                      <span className="text-muted-foreground/50">{formatPercent(c.ratio)}</span>
                    ) : (
                      formatPercent(c.ratio)
                    )}
                    {areaNote(c.areas)}
                  </CellButton>
                </td>
              ))}
              <td className={cn(td, 'font-medium')}>
                {formatPercent(t.rowTotals[r].ratio)}
                {areaNote(t.rowTotals[r].areas)}
              </td>
            </tr>
          ))}
          <tr>
            <th className={cn(rowHead, 'font-medium')} title="Parte do documento coberta por qualquer um dos códigos escolhidos">
              Qualquer código escolhido
            </th>
            {t.columnTotals.map((c, i) => (
              <td key={docs[i].id} className={cn(td, 'font-medium')}>
                {formatPercent(c.ratio)}
                {areaNote(c.areas)}
              </td>
            ))}
            <td className={td} />
          </tr>
        </tbody>
      </table>
      {temArea && (
        <p className="mt-3 text-xs text-muted-foreground">
          Citação por área (figura ou página digitalizada de PDF) não tem caractere, então fica fora da
          porcentagem e aparece contada à parte.
        </p>
      )}
    </>
  )
}

function SequenceView({
  set,
  docs,
  codings,
  onRow
}: {
  set: CodeSet
  docs: DocumentRecord[]
  codings: CodingWithCode[]
  onRow: (title: string, ids: number[]) => void
}): JSX.Element {
  const rows = useMemo(() => codeSequence(set, docs, codings), [set, docs, codings])
  const color = set.color || 'hsl(var(--primary))'
  return (
    <div className="max-w-4xl space-y-1.5">
      <div className="grid grid-cols-[minmax(8rem,14rem)_1fr_3rem] gap-3 text-[10px] text-muted-foreground">
        <span />
        <span className="flex justify-between">
          <span>início</span>
          <span>meio</span>
          <span>fim</span>
        </span>
        <span />
      </div>
      {rows.map((row, i) => (
        <button
          key={row.documentId}
          type="button"
          disabled={row.marks.length === 0}
          onClick={() => onRow(`${setLabel(set)} em ${docs[i].name}`, row.marks.map((m) => m.codingId))}
          title={row.marks.length === 0 ? undefined : 'Ver as citações'}
          className="grid w-full grid-cols-[minmax(8rem,14rem)_1fr_3rem] items-center gap-3 rounded px-1 py-1 text-left text-sm enabled:hover:bg-accent disabled:cursor-default"
        >
          <span className="truncate" title={docs[i].name}>
            {docs[i].name}
          </span>
          <span className="relative h-4 rounded-sm bg-muted">
            {row.marks.map((m) => (
              <span
                key={m.codingId}
                className={cn(
                  'absolute top-0 h-full rounded-[1px]',
                  // a área é um ponto (a âncora dela), desenhado vazado
                  m.isArea && 'border-2 bg-transparent'
                )}
                style={{
                  left: `${m.start * 100}%`,
                  width: `max(3px, ${(m.end - m.start) * 100}%)`,
                  backgroundColor: m.isArea ? undefined : color,
                  borderColor: m.isArea ? color : undefined,
                  opacity: m.isArea ? 1 : 0.85
                }}
              />
            ))}
          </span>
          <span className="text-right text-xs tabular-nums text-muted-foreground">{row.marks.length}</span>
        </button>
      ))}
      {rows.some((r) => r.marks.some((m) => m.isArea)) && (
        <p className="pt-2 text-xs text-muted-foreground">
          A marca vazada é uma citação por área de PDF, posta no ponto do texto onde a área começa.
        </p>
      )}
    </div>
  )
}
