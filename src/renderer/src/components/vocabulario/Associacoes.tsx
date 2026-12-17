import { type JSX } from 'react'
import type { ResultadoAssociacoes } from '@shared/vocabulario/tipos'

interface Props {
  resultado: ResultadoAssociacoes
  onEscolher: (forma: string) => void
}

export function Associacoes({ resultado, onEscolher }: Props): JSX.Element {
  if (resultado.segmentosDoTermo === 0) {
    return (
      <p className="p-6 text-center text-sm text-muted-foreground">
        “{resultado.termo}” não aparece no texto analisado.
      </p>
    )
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <p className="border-b px-3 py-2 text-xs text-muted-foreground">
        “{resultado.termo}” aparece em {resultado.segmentosDoTermo} de {resultado.segmentos}{' '}
        segmentos (pedaços de cerca de 40 palavras). A lista traz as palavras que aparecem nesses
        segmentos mais do que o acaso explicaria, da associação mais forte para a mais fraca,
        medida pelo qui-quadrado. Só entram palavras que dividem ao menos 2 segmentos com o termo.
      </p>
      {resultado.associacoes.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted-foreground">Nenhuma associação encontrada.</p>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-card text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="px-3 py-2 text-left font-medium">Palavra</th>
                <th className="w-40 px-3 py-2 text-right font-medium">Segmentos juntos</th>
                <th className="w-48 px-3 py-2 text-right font-medium">
                  % dos segmentos do termo
                </th>
                <th className="w-40 px-3 py-2 text-right font-medium">Segmentos da palavra</th>
                <th className="w-28 px-3 py-2 text-right font-medium">Qui-quadrado</th>
              </tr>
            </thead>
            <tbody>
              {resultado.associacoes.map((a) => (
                <tr key={a.chave} className="border-b border-border/50 hover:bg-accent/50">
                  <td className="px-3 py-1.5">
                    <button
                      className="hover:underline"
                      title="Ver as associações desta palavra"
                      onClick={() => onEscolher(a.forma)}
                    >
                      {a.forma}
                    </button>
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{a.juntas}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {(a.proporcao * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{a.segmentosDaPalavra}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {a.quiQuadrado.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
