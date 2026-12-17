import { type JSX, useMemo, useState } from 'react'
import { posicionarNuvem } from '@shared/vocabulario/nuvem'
import type { ItemDeFrequencia } from '@shared/vocabulario/tipos'

const LARGURA = 900
const ALTURA = 520
const OPCOES_DE_QUANTIDADE = [50, 100, 150]

// Mede o texto com a mesma fonte da tela, num canvas que não é desenhado.
function criarMedidor(): (texto: string, tamanho: number) => { largura: number; altura: number } {
  const contexto = document.createElement('canvas').getContext('2d')
  const familia = getComputedStyle(document.body).fontFamily || 'sans-serif'
  return (texto, tamanho) => {
    if (!contexto) return { largura: texto.length * tamanho * 0.6, altura: tamanho }
    contexto.font = `600 ${tamanho}px ${familia}`
    return { largura: contexto.measureText(texto).width, altura: tamanho * 1.1 }
  }
}

interface Props {
  frequencia: ItemDeFrequencia[]
  onEscolher: (forma: string) => void
}

export function NuvemDePalavras({ frequencia, onEscolher }: Props): JSX.Element {
  const [quantidade, setQuantidade] = useState(100)

  const postas = useMemo(
    () =>
      posicionarNuvem(
        frequencia.slice(0, quantidade).map((f) => ({ texto: f.forma, peso: f.ocorrencias })),
        { largura: LARGURA, altura: ALTURA, medir: criarMedidor() }
      ),
    [frequencia, quantidade]
  )

  if (frequencia.length === 0) {
    return <p className="p-6 text-center text-sm text-muted-foreground">Nenhuma palavra para mostrar.</p>
  }

  const maiorTamanho = Math.max(...postas.map((p) => p.tamanho))

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b p-2 text-sm">
        <span className="text-muted-foreground">Palavras na nuvem:</span>
        {OPCOES_DE_QUANTIDADE.map((n) => (
          <button
            key={n}
            onClick={() => setQuantidade(n)}
            className={
              quantidade === n
                ? 'rounded-md bg-accent px-2 py-0.5 font-medium'
                : 'rounded-md px-2 py-0.5 text-muted-foreground hover:bg-accent/50'
            }
          >
            {n}
          </button>
        ))}
        {postas.length < Math.min(quantidade, frequencia.length) && (
          <span className="text-xs text-muted-foreground">
            ({Math.min(quantidade, frequencia.length) - postas.length} não couberam)
          </span>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-4">
        <svg
          viewBox={`0 0 ${LARGURA} ${ALTURA}`}
          className="mx-auto h-auto w-full max-w-5xl"
          role="img"
          aria-label="Nuvem de palavras"
        >
          {postas.map((p) => (
            <text
              key={p.texto}
              x={p.x}
              y={p.y}
              fontSize={p.tamanho}
              fontWeight={600}
              textAnchor="middle"
              dominantBaseline="central"
              // as maiores na cor de destaque; as outras mais apagadas quanto menores
              className={p.tamanho >= maiorTamanho * 0.7 ? 'fill-primary' : 'fill-foreground'}
              opacity={p.tamanho >= maiorTamanho * 0.7 ? 1 : 0.45 + 0.55 * (p.tamanho / maiorTamanho)}
              style={{ cursor: 'pointer' }}
              onClick={() => onEscolher(p.texto)}
            >
              <title>{`${p.texto}: ${p.peso} ocorrências`}</title>
              {p.texto}
            </text>
          ))}
        </svg>
        <p className="mt-2 text-center text-xs text-muted-foreground">
          Clique numa palavra para ver a árvore dela.
        </p>
      </div>
    </div>
  )
}
