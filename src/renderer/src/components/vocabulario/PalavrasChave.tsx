import { type JSX } from 'react'
import { FileText } from 'lucide-react'
import type { PalavrasChaveDoDocumento } from '@shared/vocabulario/tipos'

export function PalavrasChave({ documentos }: { documentos: PalavrasChaveDoDocumento[] }): JSX.Element {
  const comPalavras = documentos.filter((d) => d.palavras.length > 0)
  if (comPalavras.length === 0) {
    return (
      <p className="p-6 text-center text-sm text-muted-foreground">
        O texto é curto demais para tirar palavras-chave.
      </p>
    )
  }
  return (
    <div className="min-h-0 flex-1 overflow-auto p-3">
      <p className="mb-3 max-w-3xl text-xs text-muted-foreground">
        As expressões mais características de cada documento pelo método YAKE (Campos e outros,
        2020), que olha um documento por vez: conta onde a expressão aparece, quantas vezes, em
        quantas frases e com que vizinhas. A primeira da lista é a mais característica.
      </p>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-3">
        {comPalavras.map((d) => (
          <section key={d.documentoId} className="rounded-md border bg-card">
            <h3 className="flex items-center gap-2 border-b px-3 py-2 text-sm font-medium">
              <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="truncate" title={d.documentoNome}>
                {d.documentoNome}
              </span>
            </h3>
            <ol className="space-y-0.5 p-2 text-sm">
              {d.palavras.map((p, i) => (
                <li
                  key={p.expressao}
                  className="flex items-baseline gap-2 rounded px-1 py-0.5 hover:bg-accent/50"
                  title={`Pontuação YAKE ${p.pontuacao.toPrecision(3)} (menor é mais característica)`}
                >
                  <span className="w-5 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">{p.expressao}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {p.ocorrencias}×
                  </span>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </div>
  )
}
