import { type JSX, useEffect, useRef, useState } from 'react'
import { Trash2 } from 'lucide-react'
import {
  clampLaneWidth,
  laneBounds,
  larguraGuardada,
  type LaneConfig
} from '@/lib/barLayout'
import { contrastText } from '@/lib/utils'

export interface Bar {
  codingId: number
  codeId: number
  color: string
  name: string
  top: number
  column: number
  columnSpan: number
}

const BAR_LANE_KEY = 'transcriptCodesWidth'
const BAR_LANE_MIN = 120
const BAR_LANE_MAX = 640
const BAR_LANE_AUTO_BASE = 150
const BAR_LANE_PAD = 16
const BAR_GAP = 8
const BAR_MIN_WIDTH = 72

// As medidas da faixa num lugar so: passar por parametro evita o barLayout
// repetir os numeros e discordar em silencio quando uma delas mudar.
const LANE: LaneConfig = {
  minimoPorColuna: BAR_MIN_WIDTH + BAR_GAP,
  padding: BAR_LANE_PAD,
  autoPorColuna: BAR_LANE_AUTO_BASE,
  tetoPadrao: BAR_LANE_MAX,
  pisoAbsoluto: BAR_LANE_MIN
}

// Nome da etiqueta com tooltip nativo só quando o texto está cortado: o
// `title` incondicional mostrava dica até em nomes curtos, poluindo o hover.
function BarName({ name }: { name: string }): JSX.Element {
  const ref = useRef<HTMLSpanElement>(null)
  const [truncated, setTruncated] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const check = (): void => {
      setTruncated(el.scrollWidth > el.clientWidth + 1)
    }
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
  }, [name])

  return (
    <span
      ref={ref}
      className="min-w-0 flex-1 truncate"
      title={truncated ? name : undefined}
    >
      {name}
    </span>
  )
}

interface Props {
  bars: Bar[]
  columnCount: number
  selectedCodingId: number | null
  onHover: (codingId: number | null) => void
  onSelect: (codingId: number) => void
  onRemove: (codingId: number) => void
}

/**
 * O divisor arrastável e a faixa de etiquetas à direita do documento: uma
 * etiqueta por citação, na altura em que ela começa. Serve ao texto e ao PDF,
 * que só diferem em como medem essa altura.
 */
export function CodeLane({
  bars,
  columnCount,
  selectedCodingId,
  onHover,
  onSelect,
  onRemove
}: Props): JSX.Element {
  const [laneWidth, setLaneWidth] = useState<number | null>(() => {
    try {
      return larguraGuardada(localStorage.getItem(BAR_LANE_KEY), LANE)
    } catch {
      return null
    }
  })
  const [laneResizing, setLaneResizing] = useState(false)
  const laneResizeRef = useRef<{ startX: number; startWidth: number } | null>(
    null
  )
  const laneWidthRef = useRef<number | null>(laneWidth)
  laneWidthRef.current = laneWidth

  // Arrasto do divisor: a faixa fica à direita, então mover o mouse para a
  // esquerda alarga (startX - clientX positivo) e para a direita estreita.
  // O overlay é pointer-events-none (para não quebrar o duplo clique), então
  // a seleção de texto durante o arrasto é bloqueada via body.
  useEffect(() => {
    if (!laneResizing) return
    const prevUserSelect = document.body.style.userSelect
    const prevCursor = document.body.style.cursor
    document.body.style.userSelect = 'none'
    document.body.style.cursor = 'col-resize'
    const persistir = (): void => {
      const finalWidth = laneWidthRef.current
      try {
        if (finalWidth != null)
          localStorage.setItem(BAR_LANE_KEY, String(Math.round(finalWidth)))
      } catch {
        // armazenamento indisponível: só não persiste
      }
    }
    const stop = (): void => {
      setLaneResizing(false)
      laneResizeRef.current = null
      persistir()
    }
    const onMove = (e: MouseEvent): void => {
      const start = laneResizeRef.current
      if (!start) return
      // Soltar o botão fora da janela não entrega mouseup: sem isto o arrasto
      // ficava preso e a faixa seguia o ponteiro no retorno, sem botão nenhum.
      if (e.buttons === 0) {
        stop()
        return
      }
      setLaneWidth(
        clampLaneWidth(
          start.startWidth + (start.startX - e.clientX),
          columnCount,
          LANE,
          start.startWidth
        )
      )
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', stop)
    // mesma guarda do arrasto de códigos: perder o foco encerra o gesto
    window.addEventListener('blur', stop)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', stop)
      window.removeEventListener('blur', stop)
      document.body.style.userSelect = prevUserSelect
      document.body.style.cursor = prevCursor
      // desmontar no meio do arrasto nao pode descartar a largura arrastada
      persistir()
    }
  }, [laneResizing, columnCount])

  // Largura efetiva: automática até o usuário arrastar; depois acompanha o
  // arrasto, mas nunca abaixo do mínimo que as colunas precisam para continuar
  // legíveis. As etiquetas dividem o espaço igualmente e truncam o nome.
  const autoLaneWidth = Math.max(180, columnCount * BAR_LANE_AUTO_BASE + 16)
  const minNeededLaneWidth = laneBounds(columnCount, LANE).minimo
  const effectiveLaneWidth =
    laneWidth == null ? autoLaneWidth : Math.max(minNeededLaneWidth, laneWidth)
  const barSlot = (effectiveLaneWidth - BAR_LANE_PAD) / Math.max(1, columnCount)

  return (
    <>
      <div
        onMouseDown={(e) => {
          if (e.button !== 0) return
          e.preventDefault()
          laneResizeRef.current = {
            startX: e.clientX,
            startWidth: effectiveLaneWidth
          }
          setLaneResizing(true)
        }}
        onDoubleClick={() => {
          setLaneWidth(null)
          try {
            localStorage.removeItem(BAR_LANE_KEY)
          } catch {
            // armazenamento indisponível: só não persiste
          }
        }}
        title="Arraste para redimensionar"
        className={`w-1.5 shrink-0 cursor-col-resize self-stretch hover:bg-primary/20 ${
          laneResizing ? 'bg-primary/30' : ''
        }`}
      />
      <div
        className="relative shrink-0 border-l bg-muted/30"
        style={{ width: effectiveLaneWidth }}
      >
        {bars.map((bar) => (
          <div
            key={bar.codingId}
            onMouseEnter={() => onHover(bar.codingId)}
            onMouseLeave={() => onHover(null)}
            onClick={(e) => { e.stopPropagation(); onSelect(bar.codingId) }}
            className="group absolute flex h-[22px] cursor-pointer items-center gap-1 rounded px-1.5 text-xs"
            style={{
              top: bar.top,
              left: BAR_LANE_PAD / 2 + bar.column * barSlot,
              width: Math.max(BAR_MIN_WIDTH, barSlot * bar.columnSpan - BAR_GAP),
              backgroundColor: bar.color,
              color: contrastText(bar.color),
              outline: selectedCodingId === bar.codingId ? `2px solid ${bar.color}` : undefined,
              outlineOffset: 2,
            }}
          >
            <BarName name={bar.name} />
            <button
              className="ml-auto shrink-0 opacity-0 group-hover:opacity-100"
              title="Remover citação"
              onClick={(e) => {
                // sem isto o clique sobe para a etiqueta e marca como
                // selecionada a citação que acabou de ser removida
                e.stopPropagation()
                onRemove(bar.codingId)
              }}
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        ))}
      </div>
    </>
  )
}
