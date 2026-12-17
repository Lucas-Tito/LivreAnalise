import { type JSX, type ReactNode, useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { casaBusca } from '@shared/busca'

export interface LinhaDeContagem {
  chave: string
  forma: string
  ocorrencias: number
  documentos: number
  formas?: Array<{ forma: string; ocorrencias: number }>
}

const PAGINA = 100

interface Props {
  linhas: LinhaDeContagem[]
  rotulo: string
  /** Texto quando não há linha nenhuma. */
  vazio: string
  /** Botões que aparecem ao passar o mouse na linha. */
  acoes?: (linha: LinhaDeContagem) => ReactNode
}

function descreverFormas(linha: LinhaDeContagem): string | undefined {
  if (!linha.formas || linha.formas.length < 2) return undefined
  return `Formas juntadas: ${linha.formas.map((f) => `${f.forma} (${f.ocorrencias})`).join(', ')}`
}

export function TabelaDeContagem({ linhas, rotulo, vazio, acoes }: Props): JSX.Element {
  const [filtro, setFiltro] = useState('')
  const [mostradas, setMostradas] = useState(PAGINA)

  useEffect(() => setMostradas(PAGINA), [linhas, filtro])

  const filtradas = filtro
    ? linhas.filter((l) => casaBusca(l.forma, filtro) || l.formas?.some((f) => casaBusca(f.forma, filtro)))
    : linhas
  const maior = linhas[0]?.ocorrencias ?? 1
  const posicao = useMemo(() => new Map(linhas.map((l, i) => [l.chave, i + 1])), [linhas])

  if (linhas.length === 0) {
    return <p className="p-6 text-center text-sm text-muted-foreground">{vazio}</p>
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b p-2">
        <input
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
          placeholder={`Filtrar ${rotulo.toLowerCase()}`}
          className="h-8 w-64 rounded-md border border-input bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-card text-xs text-muted-foreground">
            <tr className="border-b">
              <th className="w-12 px-3 py-2 text-right font-medium">#</th>
              <th className="px-3 py-2 text-left font-medium">{rotulo}</th>
              <th className="w-28 px-3 py-2 text-right font-medium">Ocorrências</th>
              <th className="w-28 px-3 py-2 text-right font-medium">Documentos</th>
              <th className="w-48 px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {filtradas.slice(0, mostradas).map((linha) => (
              <tr key={linha.chave} className="group border-b border-border/50 hover:bg-accent/50">
                <td className="px-3 py-1.5 text-right tabular-nums text-muted-foreground">
                  {posicao.get(linha.chave)}
                </td>
                <td className="px-3 py-1.5">
                  <div className="flex items-center gap-2">
                    <span title={descreverFormas(linha)}>
                      {linha.forma}
                      {linha.formas && linha.formas.length > 1 && (
                        <span className="ml-1 text-xs text-muted-foreground">
                          +{linha.formas.length - 1}
                        </span>
                      )}
                    </span>
                    {acoes && (
                      <span className="ml-auto flex gap-1 opacity-0 group-hover:opacity-100">
                        {acoes(linha)}
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-3 py-1.5 text-right tabular-nums">{linha.ocorrencias}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{linha.documentos}</td>
                <td className="px-3 py-1.5">
                  <div className="h-2 rounded-sm bg-muted">
                    <div
                      className="h-2 rounded-sm bg-primary/70"
                      style={{ width: `${(linha.ocorrencias / maior) * 100}%` }}
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtradas.length === 0 && (
          <p className="p-6 text-center text-sm text-muted-foreground">Nada encontrado.</p>
        )}
        {filtradas.length > mostradas && (
          <div className="p-3 text-center">
            <Button size="sm" variant="secondary" onClick={() => setMostradas((n) => n + PAGINA)}>
              Mostrar mais ({filtradas.length - mostradas} restantes)
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
