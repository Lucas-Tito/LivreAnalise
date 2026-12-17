import { type JSX, useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  FolderOpen,
  GitCompareArrows,
  Loader2,
  RefreshCw,
  TriangleAlert,
  X
} from 'lucide-react'
import { useAppStore } from '@/stores/appStore'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { mensagemDeErro } from '@/lib/erros'
import type {
  Divergencia,
  ItemSemPar,
  Medida,
  ParteDaDivergencia,
  QuemMarcou
} from '@shared/concordancia'

const ESTE_PROJETO = 'Este projeto'

// As duas cores de quem marcou, as mesmas na legenda e no texto. Nenhuma é a
// cor de um código: aqui a cor diz quem, não o quê.
const COR_DE: Record<Exclude<QuemMarcou, 'ambos'>, string> = {
  a: 'bg-sky-500/25 decoration-sky-600',
  b: 'bg-orange-500/25 decoration-orange-600'
}

function porcentagem(m: Medida): string {
  if (m.concordancia == null) return '—'
  return `${(m.concordancia * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
}

function kappa(m: Medida): string {
  if (m.kappa == null) return '—'
  return m.kappa.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const plural = (n: number, um: string, varios: string): string => `${n} ${n === 1 ? um : varios}`

/** O texto de uma parte; o miolo comum aos dois, se longo, vira reticências. */
function textoDaParte(p: ParteDaDivergencia, primeira: boolean, ultima: boolean): string {
  const t = p.texto.replace(/\s+/g, ' ')
  if (p.quem !== 'ambos' || t.length <= 160) return t
  if (primeira) return `… ${t.slice(-80)}`
  if (ultima) return `${t.slice(0, 80)} …`
  return `${t.slice(0, 70)} … ${t.slice(-70)}`
}

function ItemDivergencia({
  d,
  rotuloB,
  ativo,
  indice,
  onAbrir
}: {
  d: Divergencia
  rotuloB: string
  ativo: boolean
  indice: number
  onAbrir: () => void
}): JSX.Element {
  const tipo =
    d.tipo === 'so-a'
      ? 'Só este projeto marcou'
      : d.tipo === 'so-b'
        ? `Só ${rotuloB} marcou`
        : 'Os dois marcaram, com extensões diferentes'
  return (
    <button
      data-indice={indice}
      onClick={onAbrir}
      title="Ir até o trecho no documento"
      className={cn(
        'block w-full rounded-md border bg-background px-3 py-2 text-left transition-colors hover:border-primary/50',
        ativo && 'border-primary/60 bg-accent/60'
      )}
    >
      <div className="flex items-center gap-1.5 text-xs">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: d.codigoCor }} />
        <span className="truncate font-medium">{d.codigoNome}</span>
      </div>
      <div className="mt-0.5 text-[11px] text-muted-foreground">{tipo}</div>
      <p className="mt-1 line-clamp-5 text-xs leading-relaxed">
        {d.partes.map((p, i) => (
          <span
            key={p.inicio}
            className={cn(p.quem !== 'ambos' && cn('rounded-sm underline decoration-2', COR_DE[p.quem]))}
          >
            {textoDaParte(p, i === 0, i === d.partes.length - 1)}
          </span>
        ))}
      </p>
    </button>
  )
}

function ListaSemPar({
  titulo,
  itens,
  rotuloB
}: {
  titulo: string
  itens: ItemSemPar[]
  rotuloB: string
}): JSX.Element | null {
  if (itens.length === 0) return null
  const doLado = (lado: 'a' | 'b'): string =>
    itens
      .filter((i) => i.lado === lado)
      .map((i) => i.nome)
      .join(', ')
  const partes = [
    doLado('a') && `só neste projeto: ${doLado('a')}`,
    doLado('b') && `só em ${rotuloB}: ${doLado('b')}`
  ].filter(Boolean)
  return (
    <li>
      {titulo} {partes.join('; ')}.
    </li>
  )
}

export function ComparacaoPanel(): JSX.Element {
  const comparacao = useAppStore((s) => s.comparacao)
  const compararCom = useAppStore((s) => s.compararCom)
  const fecharComparacao = useAppStore((s) => s.fecharComparacao)
  const localizarTrecho = useAppStore((s) => s.localizarTrecho)
  const codes = useAppStore((s) => s.codes)
  const documents = useAppStore((s) => s.documents)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [filtroCodigo, setFiltroCodigo] = useState<string | null>(null)
  const [atual, setAtual] = useState(-1)
  const listaRef = useRef<HTMLDivElement>(null)

  const comparar = async (caminho?: string): Promise<void> => {
    setCarregando(true)
    setErro(null)
    setAviso(null)
    try {
      await compararCom(caminho)
    } catch (e) {
      setErro(mensagemDeErro(e, 'Não foi possível comparar.'))
    } finally {
      setCarregando(false)
    }
  }

  // Revisar é mexer nas próprias citações: a cada mudança (o `codes` traz a
  // contagem de uso, então muda junto) a comparação se refaz, para a lista não
  // mostrar divergência que já foi resolvida. O main guarda a leitura do
  // arquivo do colega, então refazer é só reler este projeto.
  const caminhoRef = useRef<string | null>(null)
  caminhoRef.current = comparacao?.caminho ?? null
  useEffect(() => {
    const caminho = caminhoRef.current
    if (!caminho) return
    compararCom(caminho).catch((e) => setErro(mensagemDeErro(e, 'Não foi possível comparar.')))
  }, [codes, documents, compararCom])

  const resultado = comparacao?.resultado ?? null
  const rotuloB = comparacao?.arquivo ?? ''

  const visiveis = useMemo(
    () =>
      (resultado?.divergencias ?? []).filter(
        (d) => filtroCodigo == null || d.codigoGuid === filtroCodigo
      ),
    [resultado, filtroCodigo]
  )
  const indice = visiveis.length === 0 ? -1 : Math.min(atual, visiveis.length - 1)

  useEffect(() => {
    if (filtroCodigo != null && !resultado?.porCodigo.some((p) => p.codigo.guid === filtroCodigo)) {
      setFiltroCodigo(null)
    }
  }, [resultado, filtroCodigo])

  useEffect(() => {
    if (indice < 0) return
    listaRef.current?.querySelector(`[data-indice="${indice}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [indice])

  const abrir = async (i: number): Promise<void> => {
    const d = visiveis[i]
    if (!d) return
    setAtual(i)
    setAviso(null)
    const ok = await localizarTrecho(d.documentoId, d.inicio, d.fim)
    if (!ok && !documents.some((doc) => doc.id === d.documentoId)) {
      setAviso('Esse documento não existe mais neste projeto. Compare de novo.')
    }
  }

  const andar = (dir: 1 | -1): void => {
    if (visiveis.length === 0) return
    void abrir(indice < 0 ? 0 : (indice + dir + visiveis.length) % visiveis.length)
  }

  // agrupadas por documento, na ordem em que vieram (documento, posição)
  const grupos = useMemo(() => {
    const res: Array<{ nome: string; itens: Array<{ d: Divergencia; i: number }> }> = []
    visiveis.forEach((d, i) => {
      const ultimo = res[res.length - 1]
      if (ultimo && ultimo.nome === d.documentoNome) ultimo.itens.push({ d, i })
      else res.push({ nome: d.documentoNome, itens: [{ d, i }] })
    })
    return res
  }, [visiveis])

  const avisos = resultado
    ? {
        textoDiferente: resultado.documentosComTextoDiferente,
        docsSemPar: resultado.documentosSemPar,
        codigosSemPar: resultado.codigosSemPar,
        areas: resultado.areasIgnoradas.a + resultado.areasIgnoradas.b
      }
    : null
  const temAviso =
    avisos != null &&
    (avisos.textoDiferente.length > 0 ||
      avisos.docsSemPar.length > 0 ||
      avisos.codigosSemPar.length > 0 ||
      avisos.areas > 0)

  return (
    <div className="flex h-full w-96 shrink-0 flex-col border-l bg-card">
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <GitCompareArrows className="h-4 w-4 text-muted-foreground" />
        <span className="font-medium">Comparar codificadores</span>
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto"
          onClick={fecharComparacao}
          title="Fechar a comparação"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      {erro && (
        <p className="border-b bg-destructive/10 px-3 py-1.5 text-[11px] text-destructive">{erro}</p>
      )}

      {!comparacao ? (
        <div className="space-y-3 p-4 text-sm">
          <p>
            Cada pesquisador codifica sozinho a própria cópia do projeto. Escolha o arquivo do
            colega (<code>.liva</code> ou <code>.qdpx</code>) para ver o quanto vocês concordam e
            em quais trechos divergem.
          </p>
          <p className="text-xs text-muted-foreground">
            O arquivo do colega só é lido, nada nele muda. Documentos e códigos são reconhecidos
            nos dois lados quando as duas cópias saíram do mesmo projeto.
          </p>
          <Button onClick={() => void comparar()} disabled={carregando}>
            {carregando ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderOpen className="h-4 w-4" />}
            Escolher o arquivo do colega
          </Button>
        </div>
      ) : (
        resultado && (
          <div className="min-h-0 flex-1 space-y-4 overflow-auto p-3">
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <span className="min-w-0 flex-1 truncate" title={comparacao.caminho}>
                Comparando com <span className="font-medium text-foreground">{rotuloB}</span>
              </span>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-1.5"
                disabled={carregando}
                onClick={() => void comparar(comparacao.caminho)}
                title="Comparar de novo (o arquivo do colega pode ter mudado)"
              >
                {carregando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-1.5"
                disabled={carregando}
                onClick={() => void comparar()}
                title="Comparar com outro arquivo"
              >
                <FolderOpen className="h-3.5 w-3.5" />
              </Button>
            </div>

            <section>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-md border bg-background px-3 py-2">
                  <div className="text-[11px] uppercase text-muted-foreground">Concordância</div>
                  <div className="text-xl font-semibold">{porcentagem(resultado.total)}</div>
                </div>
                <div className="rounded-md border bg-background px-3 py-2">
                  <div className="text-[11px] uppercase text-muted-foreground">Kappa de Cohen</div>
                  <div className="text-xl font-semibold">{kappa(resultado.total)}</div>
                </div>
              </div>
              <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">
                Por caractere, em {plural(resultado.documentosComparados, 'documento', 'documentos')}.
                O kappa desconta a concordância que viria por acaso: 1 é concordância total, 0 é o
                que o acaso daria.
              </p>
            </section>

            {temAviso && avisos && (
              <ul className="space-y-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-400">
                {avisos.textoDiferente.length > 0 && (
                  <li>
                    <TriangleAlert className="mr-1 inline h-3 w-3" />
                    Texto diferente nos dois, ficou de fora: {avisos.textoDiferente.join(', ')}.
                  </li>
                )}
                <ListaSemPar titulo="Documentos sem par:" itens={avisos.docsSemPar} rotuloB={rotuloB} />
                <ListaSemPar titulo="Códigos sem par:" itens={avisos.codigosSemPar} rotuloB={rotuloB} />
                {avisos.areas > 0 && (
                  <li>
                    {plural(avisos.areas, 'citação por área de PDF foi ignorada', 'citações por área de PDF foram ignoradas')}{' '}
                    ({resultado.areasIgnoradas.a} aqui, {resultado.areasIgnoradas.b} em {rotuloB}): a
                    comparação ainda não mede áreas.
                  </li>
                )}
              </ul>
            )}

            {resultado.porCodigo.length > 0 && (
              <section>
                <h3 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Por código</h3>
                <table className="w-full text-xs">
                  <thead className="text-[11px] text-muted-foreground">
                    <tr>
                      <th className="pb-1 text-left font-normal">Código</th>
                      <th className="pb-1 text-right font-normal">Concord.</th>
                      <th className="pb-1 text-right font-normal">Kappa</th>
                      <th className="pb-1 text-right font-normal" title="Divergências">Diverg.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resultado.porCodigo.map((p) => {
                      const ativo = filtroCodigo === p.codigo.guid
                      return (
                        <tr
                          key={p.codigo.guid}
                          onClick={() => {
                            setFiltroCodigo(ativo ? null : p.codigo.guid)
                            setAtual(-1)
                          }}
                          title={ativo ? 'Mostrar as divergências de todos os códigos' : 'Mostrar só as divergências deste código'}
                          className={cn('cursor-pointer hover:bg-accent/60', ativo && 'bg-accent')}
                        >
                          <td className="max-w-0 py-0.5 pr-2">
                            <span className="flex items-center gap-1.5">
                              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: p.codigo.cor }} />
                              <span className="truncate">{p.codigo.nome}</span>
                            </span>
                          </td>
                          <td className="py-0.5 text-right tabular-nums">{porcentagem(p.medida)}</td>
                          <td className="py-0.5 text-right tabular-nums">{kappa(p.medida)}</td>
                          <td className="py-0.5 text-right tabular-nums">{p.divergencias}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </section>
            )}

            <section>
              <div className="mb-1 flex items-center gap-1">
                <h3 className="text-xs font-semibold uppercase text-muted-foreground">
                  Divergências ({visiveis.length})
                </h3>
                {visiveis.length > 0 && (
                  <span className="ml-auto flex items-center gap-1">
                    <span className="text-xs text-muted-foreground">
                      {indice < 0 ? '' : `${indice + 1} de ${visiveis.length}`}
                    </span>
                    <Button size="sm" variant="ghost" className="h-6 px-1" onClick={() => andar(-1)} title="Divergência anterior">
                      <ChevronUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="sm" variant="ghost" className="h-6 px-1" onClick={() => andar(1)} title="Próxima divergência">
                      <ChevronDown className="h-3.5 w-3.5" />
                    </Button>
                  </span>
                )}
              </div>
              {filtroCodigo != null && (
                <button
                  onClick={() => setFiltroCodigo(null)}
                  className="mb-1 text-[11px] text-primary hover:underline"
                >
                  Mostrar todos os códigos
                </button>
              )}
              {visiveis.length > 0 && (
                <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                  <span className={cn('rounded-sm px-1 underline decoration-2', COR_DE.a)}>{ESTE_PROJETO}</span>
                  <span className={cn('max-w-[12rem] truncate rounded-sm px-1 underline decoration-2', COR_DE.b)}>
                    {rotuloB}
                  </span>
                  <span>sem cor: os dois</span>
                </div>
              )}
              {aviso && (
                <p className="mb-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-xs text-amber-600 dark:text-amber-400">
                  {aviso}
                </p>
              )}
              <div ref={listaRef} className="space-y-3">
                {grupos.map((g) => (
                  <div key={`${g.nome}-${g.itens[0].i}`}>
                    <div className="mb-1 truncate text-xs font-medium">{g.nome}</div>
                    <div className="space-y-2">
                      {g.itens.map(({ d, i }) => (
                        <ItemDivergencia
                          key={`${d.codigoGuid}-${d.documentoGuid}-${d.inicio}`}
                          d={d}
                          rotuloB={rotuloB}
                          ativo={i === indice}
                          indice={i}
                          onAbrir={() => void abrir(i)}
                        />
                      ))}
                    </div>
                  </div>
                ))}
                {visiveis.length === 0 && (
                  <p className="py-4 text-center text-xs text-muted-foreground">
                    {resultado.documentosComparados === 0
                      ? 'Nenhum documento em comum para comparar.'
                      : 'Nenhuma divergência: os dois marcaram os mesmos trechos.'}
                  </p>
                )}
              </div>
            </section>
          </div>
        )
      )}
    </div>
  )
}
