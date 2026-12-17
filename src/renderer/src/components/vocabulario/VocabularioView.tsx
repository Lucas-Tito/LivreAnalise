import { type JSX, type ReactNode, useMemo, useState } from 'react'
import { ArrowLeft, Info, ListTree, Loader2, Network } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useAppStore } from '@/stores/appStore'
import { cn } from '@/lib/utils'
import {
  lerPreferencias,
  palavrasVaziasEmUso,
  salvarPreferencias,
  type PreferenciasDeVocabulario
} from '@/lib/vocabularioPreferencias'
import { OPCOES_PADRAO } from '@shared/vocabulario/tipos'
import type {
  OrigemVocabulario,
  PedidoVocabulario,
  ResultadoArvore,
  ResultadoAssociacoes,
  ResultadoGeral
} from '@shared/vocabulario/tipos'
import type { CodeWithCount } from '@shared/types'
import { useAnalise } from './useAnalise'
import { TabelaDeContagem, type LinhaDeContagem } from './TabelaDeContagem'
import { CampoDeTermo } from './CampoDeTermo'
import { ArvoreDePalavras } from './ArvoreDePalavras'
import { NuvemDePalavras } from './NuvemDePalavras'
import { PalavrasChave } from './PalavrasChave'
import { Associacoes } from './Associacoes'
import { PalavrasVaziasDialog } from './PalavrasVaziasDialog'

type Aba = 'frequencia' | 'expressoes' | 'arvore' | 'nuvem' | 'chave' | 'associacoes'

const ABAS: Array<{ id: Aba; rotulo: string }> = [
  { id: 'frequencia', rotulo: 'Frequência' },
  { id: 'expressoes', rotulo: 'Expressões' },
  { id: 'arvore', rotulo: 'Árvore de palavras' },
  { id: 'nuvem', rotulo: 'Nuvem' },
  { id: 'chave', rotulo: 'Palavras-chave' },
  { id: 'associacoes', rotulo: 'Associações' }
]

interface Props {
  onVoltar: () => void
}

function Opcao({
  ativa,
  onClick,
  children
}: {
  ativa: boolean
  onClick: () => void
  children: ReactNode
}): JSX.Element {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-sm transition-colors',
        ativa ? 'border-primary bg-accent' : 'hover:bg-accent/50'
      )}
    >
      <span className={cn('h-3 w-3 shrink-0 rounded-full border', ativa && 'border-primary bg-primary')} />
      {children}
    </button>
  )
}

function Ajuda({ children }: { children: ReactNode }): JSX.Element {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground">
          <Info className="h-3.5 w-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 text-sm">
        {children}
      </PopoverContent>
    </Popover>
  )
}

/** Códigos para escolher a origem "trechos": categorias com os códigos dentro. */
function EscolhaDeCodigos({
  codes,
  escolhidos,
  onMudar
}: {
  codes: CodeWithCount[]
  escolhidos: Set<number>
  onMudar: (ids: Set<number>) => void
}): JSX.Element {
  const filhosDe = useMemo(() => {
    const mapa = new Map<number, CodeWithCount[]>()
    for (const c of codes) {
      if (c.parentId == null) continue
      mapa.set(c.parentId, [...(mapa.get(c.parentId) ?? []), c])
    }
    return mapa
  }, [codes])
  const raizes = codes.filter((c) => c.parentId == null)
  const aplicaveis = codes.filter((c) => !c.isCategory && !filhosDe.has(c.id))

  const alternar = (ids: number[], marcar: boolean): void => {
    const novo = new Set(escolhidos)
    for (const id of ids) {
      if (marcar) novo.add(id)
      else novo.delete(id)
    }
    onMudar(novo)
  }

  const linha = (c: CodeWithCount, recuo: boolean): JSX.Element => (
    <label
      key={c.id}
      className={cn(
        'flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm hover:bg-accent/50',
        recuo && 'pl-6',
        c.usageCount === 0 && 'text-muted-foreground'
      )}
    >
      <input
        type="checkbox"
        checked={escolhidos.has(c.id)}
        onChange={(e) => alternar([c.id], e.target.checked)}
      />
      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
      <span className="min-w-0 flex-1 truncate">{c.name}</span>
      <span className="text-xs tabular-nums text-muted-foreground">{c.usageCount}</span>
    </label>
  )

  if (aplicaveis.length === 0) {
    return <p className="px-1 py-2 text-xs text-muted-foreground">O projeto ainda não tem códigos.</p>
  }

  return (
    <div className="space-y-1">
      <div className="flex gap-2 px-1 text-xs">
        <button className="text-primary hover:underline" onClick={() => alternar(aplicaveis.map((c) => c.id), true)}>
          Todos
        </button>
        <button className="text-primary hover:underline" onClick={() => onMudar(new Set())}>
          Nenhum
        </button>
        <span className="ml-auto text-muted-foreground">{escolhidos.size} escolhidos</span>
      </div>
      <div className="max-h-72 overflow-auto rounded-md border p-1">
        {raizes.map((c) => {
          const filhos = filhosDe.get(c.id)
          if (!c.isCategory && !filhos) return linha(c, false)
          const ids = (filhos ?? []).map((f) => f.id)
          const todos = ids.length > 0 && ids.every((id) => escolhidos.has(id))
          return (
            <div key={c.id}>
              <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm font-medium hover:bg-accent/50">
                <input
                  type="checkbox"
                  checked={todos}
                  disabled={ids.length === 0}
                  onChange={(e) => alternar(ids, e.target.checked)}
                />
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
              </label>
              {(filhos ?? []).map((f) => linha(f, true))}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Estatisticas({
  geral,
  carregando,
  trechos
}: {
  geral: ResultadoGeral | null
  carregando: boolean
  trechos: boolean
}): JSX.Element {
  const e = geral?.estatisticas
  const n = (v: number): string => v.toLocaleString('pt-BR')
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-1 border-b px-3 py-2 text-xs text-muted-foreground">
      {e && (
        <>
          <span>
            <strong className="text-foreground">{n(e.documentos)}</strong> documentos
          </span>
          {trechos && (
            <span>
              <strong className="text-foreground">{n(e.unidades)}</strong> trechos
            </span>
          )}
          <span>
            <strong className="text-foreground">{n(e.segmentos)}</strong> segmentos
          </span>
          <span>
            <strong className="text-foreground">{n(e.palavras)}</strong> palavras
          </span>
          <span title="Palavras que entram nas contagens, sem as vazias, os números e as de uma letra">
            <strong className="text-foreground">{n(e.palavrasContadas)}</strong> contadas
          </span>
          <span>
            <strong className="text-foreground">{n(e.distintas)}</strong> distintas
          </span>
          <span title="Palavras que aparecem uma vez só">
            <strong className="text-foreground">{n(e.hapax)}</strong> aparecem uma vez
          </span>
        </>
      )}
      {carregando && (
        <span className="ml-auto flex items-center gap-1">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Analisando…
        </span>
      )}
    </div>
  )
}

export function VocabularioView({ onVoltar }: Props): JSX.Element {
  const codes = useAppStore((s) => s.codes)
  const documents = useAppStore((s) => s.documents)

  const [preferencias, setPreferencias] = useState<PreferenciasDeVocabulario>(lerPreferencias)
  const [tipoDeOrigem, setTipoDeOrigem] = useState<OrigemVocabulario['tipo']>('documentos')
  const [codigos, setCodigos] = useState<Set<number>>(new Set())
  const [aba, setAba] = useState<Aba>('frequencia')
  const [tamanhoDaExpressao, setTamanhoDaExpressao] = useState<2 | 3>(2)
  const [termoDaArvore, setTermoDaArvore] = useState('')
  const [termoDaAssociacao, setTermoDaAssociacao] = useState('')
  const [editandoVazias, setEditandoVazias] = useState(false)

  const mudarPreferencias = (mudanca: Partial<PreferenciasDeVocabulario>): void => {
    const novas = { ...preferencias, ...mudanca }
    setPreferencias(novas)
    salvarPreferencias(novas)
  }

  const palavrasVazias = useMemo(() => palavrasVaziasEmUso(preferencias), [preferencias])
  const preparo = useMemo(
    () => ({
      reduzir: preferencias.reduzir,
      removerVazias: preferencias.removerVazias,
      palavrasVazias,
      tamanhoDoSegmento: OPCOES_PADRAO.tamanhoDoSegmento
    }),
    [preferencias.reduzir, preferencias.removerVazias, palavrasVazias]
  )
  const origem: OrigemVocabulario | null = useMemo(() => {
    if (tipoDeOrigem === 'documentos') return { tipo: 'documentos' }
    if (codigos.size === 0) return null
    return { tipo: 'trechos', codeIds: [...codigos].sort((a, b) => a - b) }
  }, [tipoDeOrigem, codigos])

  const pedido = (analise: PedidoVocabulario['analise']): PedidoVocabulario | null =>
    origem && documents.length > 0 ? { origem, preparo, analise } : null

  const geral = useAnalise<ResultadoGeral>(pedido({ tipo: 'geral' }))
  const arvore = useAnalise<ResultadoArvore>(
    termoDaArvore ? pedido({ tipo: 'arvore', termo: termoDaArvore }) : null
  )
  const associacoes = useAnalise<ResultadoAssociacoes>(
    termoDaAssociacao ? pedido({ tipo: 'associacoes', termo: termoDaAssociacao }) : null
  )

  const verArvore = (termo: string): void => {
    setTermoDaArvore(termo)
    setAba('arvore')
  }
  const verAssociacoes = (termo: string): void => {
    setTermoDaAssociacao(termo)
    setAba('associacoes')
  }

  const acoesDaPalavra = (linha: LinhaDeContagem): ReactNode => (
    <>
      <Button size="sm" variant="ghost" className="h-6 px-1.5" title="Ver na árvore de palavras" onClick={() => verArvore(linha.forma)}>
        <ListTree className="h-3.5 w-3.5" />
      </Button>
      <Button size="sm" variant="ghost" className="h-6 px-1.5" title="Ver as associações" onClick={() => verAssociacoes(linha.forma)}>
        <Network className="h-3.5 w-3.5" />
      </Button>
    </>
  )

  const resultado = geral.resultado
  const semTexto = documents.length === 0
  const esperandoCodigos = tipoDeOrigem === 'trechos' && codigos.size === 0

  const conteudo = (): ReactNode => {
    if (semTexto) {
      return <Aviso>Importe documentos no projeto para analisar o vocabulário.</Aviso>
    }
    if (esperandoCodigos) {
      return <Aviso>Escolha ao menos um código para analisar os trechos marcados com ele.</Aviso>
    }
    const erro = aba === 'arvore' ? arvore.erro : aba === 'associacoes' ? associacoes.erro : geral.erro
    if (erro) return <Aviso>Não foi possível analisar: {erro}</Aviso>

    if (aba === 'arvore') {
      return (
        <>
          <CampoDeTermo
            termo={termoDaArvore}
            onTermo={setTermoDaArvore}
            placeholder="Palavra ou expressão"
            rotuloDoBotao="Montar árvore"
            carregando={arvore.carregando}
          />
          {arvore.resultado ? (
            <ArvoreDePalavras resultado={arvore.resultado} />
          ) : (
            <Aviso>
              Digite uma palavra para ver o que vem antes e depois dela no texto. Também dá para
              chegar aqui pela lista de frequência ou clicando numa palavra da nuvem.
            </Aviso>
          )}
        </>
      )
    }
    if (aba === 'associacoes') {
      return (
        <>
          <CampoDeTermo
            termo={termoDaAssociacao}
            onTermo={setTermoDaAssociacao}
            placeholder="Palavra"
            rotuloDoBotao="Ver associações"
            carregando={associacoes.carregando}
          />
          {associacoes.resultado ? (
            <Associacoes resultado={associacoes.resultado} onEscolher={verAssociacoes} />
          ) : (
            <Aviso>Digite uma palavra para ver as que aparecem junto com ela.</Aviso>
          )}
        </>
      )
    }

    if (!resultado) return geral.carregando ? null : <Aviso>Nada para mostrar.</Aviso>
    if (aba === 'frequencia') {
      return (
        <TabelaDeContagem
          linhas={resultado.frequencia}
          rotulo="Palavra"
          vazio="Nenhuma palavra no texto analisado."
          acoes={acoesDaPalavra}
        />
      )
    }
    if (aba === 'expressoes') {
      return (
        <>
          <div className="flex items-center gap-2 border-b p-2 text-sm">
            {([2, 3] as const).map((n) => (
              <button
                key={n}
                onClick={() => setTamanhoDaExpressao(n)}
                className={
                  tamanhoDaExpressao === n
                    ? 'rounded-md bg-accent px-2 py-0.5 font-medium'
                    : 'rounded-md px-2 py-0.5 text-muted-foreground hover:bg-accent/50'
                }
              >
                {n === 2 ? 'Duas palavras' : 'Três palavras'}
              </button>
            ))}
            <span className="text-xs text-muted-foreground">
              Só expressões que se repetem, sem pontuação no meio e sem começar ou terminar em
              palavra vazia.
            </span>
          </div>
          <TabelaDeContagem
            linhas={tamanhoDaExpressao === 2 ? resultado.bigramas : resultado.trigramas}
            rotulo="Expressão"
            vazio="Nenhuma expressão se repete no texto analisado."
            acoes={(linha) => (
              <Button size="sm" variant="ghost" className="h-6 px-1.5" title="Ver na árvore de palavras" onClick={() => verArvore(linha.forma)}>
                <ListTree className="h-3.5 w-3.5" />
              </Button>
            )}
          />
        </>
      )
    }
    if (aba === 'nuvem') return <NuvemDePalavras frequencia={resultado.frequencia} onEscolher={verArvore} />
    return <PalavrasChave documentos={resultado.palavrasChave} />
  }

  return (
    <div className="flex min-h-0 flex-1">
      <aside className="flex w-72 shrink-0 flex-col overflow-auto border-r bg-card">
        <div className="border-b p-2">
          <Button size="sm" variant="ghost" onClick={onVoltar}>
            <ArrowLeft className="h-4 w-4" />
            Voltar aos documentos
          </Button>
        </div>

        <section className="space-y-2 border-b p-3">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Texto analisado
          </h2>
          <Opcao ativa={tipoDeOrigem === 'documentos'} onClick={() => setTipoDeOrigem('documentos')}>
            Documentos inteiros
          </Opcao>
          <Opcao ativa={tipoDeOrigem === 'trechos'} onClick={() => setTipoDeOrigem('trechos')}>
            Trechos codificados
          </Opcao>
          {tipoDeOrigem === 'trechos' && (
            <EscolhaDeCodigos codes={codes} escolhidos={codigos} onMudar={setCodigos} />
          )}
          <p className="text-xs text-muted-foreground">
            No PDF, entra o texto extraído do arquivo. Citações por área ficam de fora.
          </p>
        </section>

        <section className="space-y-2 p-3">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Preparação do texto
          </h2>
          <div className="flex items-center gap-1">
            <label className="flex flex-1 cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={preferencias.reduzir}
                onChange={(e) => mudarPreferencias({ reduzir: e.target.checked })}
              />
              Juntar formas da mesma palavra
            </label>
            <Ajuda>
              Conta como uma palavra só as formas com a mesma raiz: “trabalhadores” e
              “trabalhando” viram uma linha, mostrada pela forma mais frequente. A raiz vem do
              redutor Snowball para português. Passe o mouse no “+” da lista para ver as formas
              juntadas.
            </Ajuda>
          </div>
          <div className="flex items-center gap-1">
            <label className="flex flex-1 cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={preferencias.removerVazias}
                onChange={(e) => mudarPreferencias({ removerVazias: e.target.checked })}
              />
              Tirar palavras vazias
            </label>
            <Ajuda>
              Palavras vazias são as que aparecem em todo texto e não dizem nada do assunto:
              artigos, preposições, pronomes e formas de ser, estar, ter e haver. Números e
              palavras de uma letra ficam sempre de fora das contagens.
            </Ajuda>
          </div>
          <Button size="sm" variant="secondary" className="w-full" onClick={() => setEditandoVazias(true)}>
            Editar palavras vazias ({palavrasVazias.length})
          </Button>
        </section>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <div className="flex border-b">
          {ABAS.map((a) => (
            <button
              key={a.id}
              onClick={() => setAba(a.id)}
              className={cn(
                'px-4 py-2 text-sm transition-colors',
                aba === a.id
                  ? 'border-b-2 border-primary text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {a.rotulo}
            </button>
          ))}
        </div>
        {!semTexto && !esperandoCodigos && <Estatisticas geral={resultado} carregando={geral.carregando} trechos={tipoDeOrigem === 'trechos'} />}
        <div className="flex min-h-0 flex-1 flex-col">{conteudo()}</div>
      </main>

      <PalavrasVaziasDialog
        open={editandoVazias}
        onOpenChange={setEditandoVazias}
        palavras={palavrasVazias}
        onSalvar={(palavras) => mudarPreferencias({ palavrasVazias: palavras })}
      />
    </div>
  )
}

function Aviso({ children }: { children: ReactNode }): JSX.Element {
  return <p className="mx-auto max-w-md p-6 text-center text-sm text-muted-foreground">{children}</p>
}
