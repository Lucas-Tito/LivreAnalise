import { type JSX } from 'react'
import { cn } from '@/lib/utils'
import type { NoDaArvore, ResultadoArvore } from '@shared/vocabulario/tipos'

type Lado = 'antes' | 'depois'

// O tamanho da letra acompanha quantos contextos passam pelo ramo.
function tamanho(ocorrencias: number, total: number): number {
  return Math.round(12 + 14 * Math.sqrt(ocorrencias / Math.max(1, total)))
}

function Ocultos({ n }: { n: number }): JSX.Element | null {
  if (n <= 0) return null
  return (
    <span className="px-1 text-xs text-muted-foreground" title="Contextos em ramos menos frequentes, que não aparecem">
      +{n}
    </span>
  )
}

function Ramos({
  nos,
  ocultos,
  lado,
  total
}: {
  nos: NoDaArvore[]
  ocultos: number
  lado: Lado
  total: number
}): JSX.Element | null {
  if (nos.length === 0 && ocultos <= 0) return null
  return (
    <div
      className={cn(
        'flex flex-col justify-center py-0.5',
        lado === 'depois' ? 'items-start border-l pl-2' : 'items-end border-r pr-2'
      )}
    >
      {nos.map((no, i) => (
        <Ramo key={`${no.texto}-${i}`} no={no} lado={lado} total={total} />
      ))}
      <Ocultos n={ocultos} />
    </div>
  )
}

function Ramo({ no, lado, total }: { no: NoDaArvore; lado: Lado; total: number }): JSX.Element {
  return (
    <div className={cn('flex items-center', lado === 'antes' && 'flex-row-reverse')}>
      <span
        className="whitespace-nowrap px-1 leading-tight"
        style={{ fontSize: tamanho(no.ocorrencias, total) }}
        title={`${no.ocorrencias} ${no.ocorrencias === 1 ? 'contexto' : 'contextos'}`}
      >
        {no.texto}
      </span>
      <Ramos nos={no.filhos} ocultos={no.ocultos} lado={lado} total={total} />
    </div>
  )
}

export function ArvoreDePalavras({ resultado }: { resultado: ResultadoArvore }): JSX.Element {
  if (resultado.ocorrencias === 0) {
    return (
      <p className="p-6 text-center text-sm text-muted-foreground">
        “{resultado.termo}” não aparece no texto analisado.
      </p>
    )
  }
  const total = resultado.ocorrencias
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-[3] overflow-auto p-4">
        <div className="flex min-w-max items-center justify-center">
          <Ramos nos={resultado.antes} ocultos={resultado.ocultosAntes} lado="antes" total={total} />
          <span
            className="mx-1 whitespace-nowrap rounded-md bg-primary px-2 py-1 font-semibold text-primary-foreground"
            style={{ fontSize: 26 }}
            title={`${total} ocorrências`}
          >
            {resultado.termo}
          </span>
          <Ramos nos={resultado.depois} ocultos={resultado.ocultosDepois} lado="depois" total={total} />
        </div>
      </div>
      <div className="min-h-0 flex-[2] overflow-auto border-t">
        <p className="sticky top-0 bg-card px-3 py-2 text-xs text-muted-foreground">
          {total} {total === 1 ? 'ocorrência' : 'ocorrências'}
          {resultado.contextos.length < total && `, mostrando as ${resultado.contextos.length} primeiras`}
        </p>
        <div className="divide-y divide-border/50">
          {resultado.contextos.map((c, i) => (
            <div
              key={i}
              className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_10rem] items-center gap-1 px-3 py-1 text-sm"
            >
              {/* rtl só para o corte ficar à esquerda, perto do termo; o
                  bdi mantém o texto na ordem de leitura */}
              <span className="truncate text-right text-muted-foreground" dir="rtl">
                <bdi>{c.antes}</bdi>
              </span>
              <span className="whitespace-nowrap font-semibold">{c.termo}</span>
              <span className="truncate text-muted-foreground">{c.depois}</span>
              <span className="truncate pl-2 text-xs text-muted-foreground" title={c.documentoNome}>
                {c.documentoNome}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
