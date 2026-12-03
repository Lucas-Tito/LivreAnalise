import {
  type CSSProperties,
  type JSX,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { ChevronDown, ChevronUp, FileText, Minus, MoveHorizontal, Plus, Search, X } from 'lucide-react'
import {
  RenderingCancelledException,
  TextLayer,
  type PDFDocumentProxy
} from 'pdfjs-dist/legacy/build/pdf.mjs'
import { useAppStore } from '@/stores/appStore'
import { ZOOM_MAX, ZOOM_MIN, useZoomStore } from '@/stores/zoomStore'
import {
  computeSegments,
  markNoteAnchors,
  markPendingSelection,
  markSearchHits,
  type DisplaySegment
} from '@shared/segments'
import { acharOcorrencias } from '@shared/busca'
import { pdfHasText, sliceItems } from '@shared/pdfText'
import { packBarColumns } from '@/lib/barLayout'
import { loadPdf, readPdf, type LoadedPdf, type PdfPageInfo } from '@/lib/pdf'
import { locateRange } from '@/lib/pdfGeometry'
import { formatCount } from '@/lib/utils'
import { mensagemDeErro } from '@/lib/erros'
import { Button } from '@/components/ui/button'
import { CodeLane, type Bar } from './CodeLane'
import { SelectionActions, type PendingSelection } from './SelectionActions'
import type { CodeWithCount } from '@shared/types'

// Folgas da coluna de páginas, em pixels de tela: em cima, entre páginas e dos
// lados. As alturas das páginas saem delas, sem medir o DOM.
const PAD_TOP = 16
const PAGE_GAP = 16
const PAD_X = 24
// Quanto além da área visível as páginas já ficam desenhadas, para a rolagem
// não mostrar página em branco.
const RENDER_MARGIN = '150% 0px'

// Sobre a página branca do PDF o destaque usa sempre a mesma intensidade,
// com ou sem tema escuro: o papel não muda de cor.
const ALPHA = { bg: '55', bgHover: '88', bar: 'cc' }

/**
 * Posição no texto do documento de um ponto da seleção. Cada `<span>` da
 * camada de texto carrega em `data-pos` onde o item dele começa no texto.
 * Fora de um span (no vão entre linhas, no fim da página), vale o span mais
 * próximo: o seguinte, se houver, senão o fim do anterior.
 */
function resolvePdfOffset(node: Node, offset: number): number | null {
  const el = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element)
  if (!el) return null
  const own = el.getAttribute('data-pos')
  if (own != null) {
    if (node.nodeType === Node.TEXT_NODE) return Number(own) + offset
    return Number(own) + (offset === 0 ? 0 : (el.textContent?.length ?? 0))
  }
  const layer = el.closest('.textLayer')
  if (!layer) return null
  const point = document.createRange()
  point.setStart(node, offset)
  let before: Element | null = null
  for (const span of Array.from(layer.querySelectorAll('[data-pos]'))) {
    if (point.comparePoint(span, 0) > 0) return Number(span.getAttribute('data-pos'))
    before = span
  }
  if (!before) return null
  return Number(before.getAttribute('data-pos')) + (before.textContent?.length ?? 0)
}

function posFromPoint(x: number, y: number): number | null {
  const range = document.caretRangeFromPoint?.(x, y)
  if (!range) return null
  return resolvePdfOffset(range.startContainer, range.startOffset)
}

interface Rect {
  left: number
  top: number
  width: number
  height: number
}

interface Handles {
  startPos: number
  endPos: number
  color: string
}

interface PdfPageProps {
  doc: PDFDocumentProxy
  index: number
  info: PdfPageInfo
  itemStarts: number[]
  scale: number
  visible: boolean
  segments: DisplaySegment[]
  styleFor: (seg: DisplaySegment) => CSSProperties
  handles: Handles | null
  onHandleDown: (end: 'start' | 'end') => void
  register: (index: number, el: HTMLDivElement | null) => void
}

/**
 * Uma página: a imagem (canvas), os destaques por baixo da camada de texto e a
 * camada de texto do pdf.js por cima, que é o que se seleciona. Fora da área
 * visível a página é só um retângulo do tamanho certo.
 */
const PdfPage = memo(function PdfPage({
  doc,
  index,
  info,
  itemStarts,
  scale,
  visible,
  segments,
  styleFor,
  handles,
  onHandleDown,
  register
}: PdfPageProps): JSX.Element {
  const pageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const layerRef = useRef<HTMLDivElement>(null)
  const divsRef = useRef<HTMLElement[] | null>(null)
  const [layerVersion, setLayerVersion] = useState(0)
  const [rendered, setRendered] = useState(false)

  useEffect(() => {
    register(index, pageRef.current)
    return () => register(index, null)
  }, [index, register])

  useEffect(() => {
    const canvas = canvasRef.current
    const layer = layerRef.current
    if (!canvas || !layer) return
    if (!visible) {
      // libera a memória do bitmap das páginas longe da tela
      canvas.width = 0
      canvas.height = 0
      layer.replaceChildren()
      divsRef.current = null
      setRendered(false)
      setLayerVersion((v) => v + 1)
      return
    }
    let cancelled = false
    let renderTask: ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['render']> | null = null
    let textLayer: TextLayer | null = null
    void (async () => {
      try {
        const page = await doc.getPage(index + 1)
        if (cancelled) return
        const viewport = page.getViewport({ scale })
        const ratio = window.devicePixelRatio || 1
        canvas.width = Math.floor(viewport.width * ratio)
        canvas.height = Math.floor(viewport.height * ratio)
        renderTask = page.render({
          canvas,
          viewport,
          transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined
        })
        // A camada de texto recebe o mesmo conteúdo que montou o texto do
        // documento: é isso que faz o span N corresponder ao item N.
        layer.replaceChildren()
        textLayer = new TextLayer({ textContentSource: info.textContent, container: layer, viewport })
        await textLayer.render()
        if (cancelled) return
        const divs = textLayer.textDivs
        divs.forEach((div, i) => {
          if (itemStarts[i] != null) div.setAttribute('data-pos', String(itemStarts[i]))
        })
        const end = document.createElement('div')
        end.className = 'endOfContent'
        layer.append(end)
        divsRef.current = divs
        setLayerVersion((v) => v + 1)
        await renderTask.promise
        if (!cancelled) setRendered(true)
      } catch (err) {
        if (err instanceof RenderingCancelledException || cancelled) return
        console.error('Falha ao desenhar a página', index + 1, err)
      }
    })()
    return () => {
      cancelled = true
      renderTask?.cancel()
      textLayer?.cancel()
    }
  }, [doc, index, info, itemStarts, scale, visible])

  // Retângulos de cada trecho destacado, medidos nos spans da camada de texto:
  // assim o destaque cobre exatamente o que a seleção do mouse cobriu.
  const [segRects, setSegRects] = useState<Array<{ seg: DisplaySegment; rects: Rect[] }>>([])
  const [handleRects, setHandleRects] = useState<{ start: Rect | null; end: Rect | null }>({
    start: null,
    end: null
  })
  useLayoutEffect(() => {
    const page = pageRef.current
    const divs = divsRef.current
    if (!page || !divs) {
      setSegRects([])
      setHandleRects({ start: null, end: null })
      return
    }
    const origin = page.getBoundingClientRect()
    const range = document.createRange()
    const measure = (start: number, end: number): Rect[] => {
      const out: Rect[] = []
      for (const s of sliceItems(info.items, itemStarts, start, end)) {
        const node = divs[s.item]?.firstChild
        if (!node || !divs[s.item].isConnected) continue
        range.setStart(node, s.from)
        range.setEnd(node, s.to)
        for (const r of Array.from(range.getClientRects())) {
          if (r.width === 0 || r.height === 0) continue
          out.push({ left: r.left - origin.left, top: r.top - origin.top, width: r.width, height: r.height })
        }
      }
      return out
    }
    setSegRects(segments.map((seg) => ({ seg, rects: measure(seg.start, seg.end) })))
    if (handles) {
      const first = measure(handles.startPos, handles.startPos + 1)[0] ?? null
      const lastList = measure(handles.endPos - 1, handles.endPos)
      setHandleRects({ start: first, end: lastList[lastList.length - 1] ?? null })
    } else {
      setHandleRects({ start: null, end: null })
    }
  }, [segments, handles, layerVersion, info, itemStarts])

  const width = info.width * scale
  const height = info.height * scale
  const dot = (side: 'start' | 'end', r: Rect): JSX.Element => (
    <span
      key={side}
      className="absolute rounded-full"
      style={{
        width: 10,
        height: 10,
        left: side === 'start' ? r.left - 6 : r.left + r.width - 4,
        top: r.top + r.height / 2 - 5,
        backgroundColor: handles?.color,
        boxShadow: '0 0 0 2px white',
        cursor: 'col-resize',
        pointerEvents: 'auto'
      }}
      onMouseDown={(e) => {
        e.preventDefault()
        e.stopPropagation()
        onHandleDown(side)
      }}
    />
  )

  return (
    <div
      ref={pageRef}
      data-page={index}
      className="pdf-page relative mx-auto bg-white shadow-md"
      style={
        {
          width,
          height,
          marginBottom: PAGE_GAP,
          '--total-scale-factor': scale,
          '--scale-factor': scale,
          '--scale-round-x': '1px',
          '--scale-round-y': '1px'
        } as CSSProperties
      }
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      {!rendered && visible && (
        <div className="absolute inset-0 flex items-center justify-center text-xs text-neutral-400">
          Página {index + 1}
        </div>
      )}
      <div className="pointer-events-none absolute inset-0 z-[1]" style={{ mixBlendMode: 'multiply' }}>
        {segRects.map(({ seg, rects }) =>
          rects.map((r, i) => (
            <div
              key={`${seg.start}-${i}`}
              className={seg.isPending ? 'pending-selection absolute' : 'absolute'}
              style={{ left: r.left, top: r.top, width: r.width, height: r.height, ...styleFor(seg) }}
            />
          ))
        )}
      </div>
      <div ref={layerRef} className="textLayer" />
      {(handleRects.start || handleRects.end) && (
        <div className="pointer-events-none absolute inset-0 z-[3]">
          {handleRects.start && dot('start', handleRects.start)}
          {handleRects.end && dot('end', handleRects.end)}
        </div>
      )}
    </div>
  )
})

export function PdfViewer(): JSX.Element {
  const currentDocument = useAppStore((s) => s.currentDocument)
  const codings = useAppStore((s) => s.codings)
  const codes = useAppStore((s) => s.codes)
  const updateCoding = useAppStore((s) => s.updateCoding)
  const removeCoding = useAppStore((s) => s.removeCoding)
  const selectDocument = useAppStore((s) => s.selectDocument)
  const refreshDocuments = useAppStore((s) => s.refreshDocuments)
  const documentNotes = useAppStore((s) => s.documentNotes)
  const navigateNoteId = useAppStore((s) => s.navigateNoteId)
  const clearNavigateNote = useAppStore((s) => s.clearNavigateNote)
  const locateCodingId = useAppStore((s) => s.locateCodingId)
  const locateSeq = useAppStore((s) => s.locateSeq)
  const zoom = useZoomStore((s) => s.zoom)
  const zoomIn = useZoomStore((s) => s.zoomIn)
  const zoomOut = useZoomStore((s) => s.zoomOut)
  const resetZoom = useZoomStore((s) => s.resetZoom)

  const documentId = currentDocument?.id ?? null
  const text = currentDocument?.plainText ?? ''

  const [loaded, setLoaded] = useState<LoadedPdf | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  // Abrir: bytes do projeto → pdf.js → texto e medidas de todas as páginas.
  // Se o texto extraído agora não for o guardado (o pdf.js mudou), o guardado
  // é alinhado a ele antes de mostrar, levando citações e notas junto.
  useEffect(() => {
    if (documentId == null) return
    const signal = { cancelled: false }
    let doc: PDFDocumentProxy | null = null
    setLoaded(null)
    setErro(null)
    void (async () => {
      try {
        const bytes = await window.api.documents.getFile(documentId)
        if (signal.cancelled) return
        if (!bytes) {
          setErro('O arquivo deste PDF não está no projeto.')
          return
        }
        doc = await loadPdf(bytes)
        const result = await readPdf(doc, signal)
        if (!result || signal.cancelled) return
        const guardado = useAppStore.getState().currentDocument?.plainText
        if (guardado != null && guardado !== result.layout.text) {
          const mudou = await window.api.documents.reconcilePdfText(documentId, result.layout.text)
          if (signal.cancelled) return
          if (mudou) {
            await selectDocument(documentId)
            await refreshDocuments()
          }
        }
        if (!signal.cancelled) setLoaded(result)
      } catch (err) {
        if (!signal.cancelled) setErro(mensagemDeErro(err, 'Não foi possível abrir o PDF.'))
      }
    })()
    return () => {
      signal.cancelled = true
      void doc?.destroy()
    }
  }, [documentId, selectDocument, refreshDocuments])

  const scrollRef = useRef<HTMLDivElement>(null)
  const pagesRef = useRef<HTMLDivElement>(null)

  // Ajustar à largura: a página mais larga ocupa a coluna; o zoom do app
  // (Ctrl+, Ctrl−, Ctrl+0) multiplica a partir daí.
  const [columnWidth, setColumnWidth] = useState(0)
  useLayoutEffect(() => {
    const el = pagesRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setColumnWidth(el.clientWidth))
    ro.observe(el)
    setColumnWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [loaded])
  const maxPageWidth = useMemo(
    () => (loaded ? Math.max(...loaded.pages.map((p) => p.width)) : 0),
    [loaded]
  )
  const fitScale =
    maxPageWidth > 0 && columnWidth > 0
      ? Math.min(4, Math.max(0.25, (columnWidth - 2 * PAD_X) / maxPageWidth))
      : 1
  const scale = Math.round(fitScale * zoom * 1000) / 1000

  const pageTops = useMemo(() => {
    const tops: number[] = []
    let y = PAD_TOP
    for (const p of loaded?.pages ?? []) {
      tops.push(y)
      y += p.height * scale + PAGE_GAP
    }
    tops.push(y)
    return tops
  }, [loaded, scale])
  const totalHeight = pageTops[pageTops.length - 1] ?? 0

  // Mantém o ponto de leitura ao mudar o zoom: sem isto, ampliar deixava a
  // rolagem no mesmo número de pixels e a página pulava para outro lugar.
  const scrollRatioRef = useRef(0)
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el || totalHeight === 0) return
    el.scrollTop = scrollRatioRef.current * totalHeight
  }, [totalHeight])

  const [currentPage, setCurrentPage] = useState(0)
  const onScroll = (): void => {
    const el = scrollRef.current
    if (!el || totalHeight === 0) return
    scrollRatioRef.current = el.scrollTop / totalHeight
    const probe = el.scrollTop + el.clientHeight * 0.3
    let p = 0
    while (p + 1 < pageTops.length - 1 && pageTops[p + 1] <= probe) p++
    setCurrentPage(p)
  }

  // Páginas perto da área visível: só essas têm imagem e camada de texto.
  const [visible, setVisible] = useState<Set<number>>(new Set())
  const observerRef = useRef<IntersectionObserver | null>(null)
  const pageEls = useRef(new Map<number, HTMLDivElement>())
  useEffect(() => {
    const root = scrollRef.current
    if (!root || !loaded) return
    const io = new IntersectionObserver(
      (entries) => {
        setVisible((prev) => {
          const next = new Set(prev)
          for (const e of entries) {
            const i = Number((e.target as HTMLElement).dataset.page)
            if (e.isIntersecting) next.add(i)
            else next.delete(i)
          }
          return next
        })
      },
      { root, rootMargin: RENDER_MARGIN }
    )
    observerRef.current = io
    for (const el of pageEls.current.values()) io.observe(el)
    return () => {
      io.disconnect()
      observerRef.current = null
    }
  }, [loaded])
  const registerPage = useCallback((index: number, el: HTMLDivElement | null) => {
    const old = pageEls.current.get(index)
    if (old) observerRef.current?.unobserve(old)
    if (el) {
      pageEls.current.set(index, el)
      observerRef.current?.observe(el)
    } else {
      pageEls.current.delete(index)
    }
  }, [])

  // Ctrl+roda amplia, como em todo leitor de PDF. Precisa de listener não
  // passivo para impedir a rolagem junto.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onWheel = (e: WheelEvent): void => {
      if (!(e.ctrlKey || e.metaKey)) return
      e.preventDefault()
      if (e.deltaY < 0) zoomIn()
      else if (e.deltaY > 0) zoomOut()
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomIn, zoomOut, loaded])

  const geometry = useMemo(
    () =>
      loaded?.pages.map((p, i) => ({
        items: p.items,
        itemStarts: loaded.layout.itemStarts[i],
        viewportTransform: p.viewportTransform
      })) ?? [],
    [loaded]
  )

  // Altura, no conteúdo rolável, de onde começa um trecho.
  const topOf = useCallback(
    (start: number, end: number): number | null => {
      if (!loaded) return null
      const loc = locateRange(geometry, loaded.layout.pageStarts, start, end)
      return loc ? pageTops[loc.page] + loc.top * scale : null
    },
    [loaded, geometry, pageTops, scale]
  )
  const scrollToRange = useCallback(
    (start: number, end: number): void => {
      const el = scrollRef.current
      const top = topOf(start, end)
      if (!el || top == null) return
      el.scrollTo({ top: Math.max(0, top - el.clientHeight / 3) })
    },
    [topOf]
  )

  const [pending, setPending] = useState<PendingSelection | null>(null)
  const [hoverCoding, setHoverCoding] = useState<number | null>(null)
  const [selectedCodingId, setSelectedCodingId] = useState<number | null>(null)
  const [dragging, setDragging] = useState<{ codingId: number; end: 'start' | 'end' } | null>(null)
  const [dragPreviewPos, setDragPreviewPos] = useState<number | null>(null)
  const [flashNoteId, setFlashNoteId] = useState<number | null>(null)
  const [flashCodingId, setFlashCodingId] = useState<number | null>(null)
  const [buscaAberta, setBuscaAberta] = useState(false)
  const [termo, setTermo] = useState('')
  const [hitAtual, setHitAtual] = useState(0)
  const [buscaSeq, setBuscaSeq] = useState(0)
  const buscaInputRef = useRef<HTMLInputElement>(null)

  const codeMap = useMemo(() => {
    const map = new Map<number, CodeWithCount>()
    for (const c of codes) map.set(c.id, c)
    return map
  }, [codes])

  // Arrastar a ponta de uma citação selecionada, como no texto.
  useEffect(() => {
    if (!dragging) return
    const onMove = (e: MouseEvent): void => setDragPreviewPos(posFromPoint(e.clientX, e.clientY))
    const onUp = (e: MouseEvent): void => {
      const coding = codings.find((c) => c.id === dragging.codingId)
      const pos = posFromPoint(e.clientX, e.clientY)
      if (coding && pos != null) {
        if (dragging.end === 'start') {
          const newStart = Math.max(0, Math.min(pos, coding.endPos - 1))
          if (newStart !== coding.startPos) void updateCoding(coding.id, newStart, coding.endPos)
        } else {
          const newEnd = Math.max(coding.startPos + 1, Math.min(pos, text.length))
          if (newEnd !== coding.endPos) void updateCoding(coding.id, coding.startPos, newEnd)
        }
      }
      setDragging(null)
      setDragPreviewPos(null)
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
    return () => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }
  }, [dragging, codings, text, updateCoding])

  const previewCodings = useMemo(() => {
    if (!dragging || dragPreviewPos == null) return codings
    return codings.map((c) => {
      if (c.id !== dragging.codingId) return c
      if (dragging.end === 'start') {
        return { ...c, startPos: Math.max(0, Math.min(dragPreviewPos, c.endPos - 1)) }
      }
      return { ...c, endPos: Math.max(c.startPos + 1, Math.min(dragPreviewPos, text.length)) }
    })
  }, [dragging, dragPreviewPos, codings, text])

  const noteAnchors = useMemo(
    () =>
      documentNotes
        .filter(
          (n): n is typeof n & { startPos: number; endPos: number } =>
            n.scope === 'excerpt' &&
            n.anchorStatus === 'attached' &&
            n.startPos != null &&
            n.endPos != null
        )
        .map((n) => ({ id: n.id, start: n.startPos, end: n.endPos })),
    [documentNotes]
  )

  const hits = useMemo(
    () => (buscaAberta ? acharOcorrencias(text, termo).map((o, i) => ({ id: i, ...o })) : []),
    [text, termo, buscaAberta]
  )
  const hitIndex = Math.min(hitAtual, hits.length - 1)

  const displaySegments = useMemo(() => {
    const segs = markPendingSelection(computeSegments(text.length, previewCodings), pending)
    return markSearchHits(markNoteAnchors(segs, noteAnchors), hits).filter(
      (s) => s.codingIds.length > 0 || s.isPending || s.noteIds.length > 0 || (s.hitIds?.length ?? 0) > 0
    )
  }, [text, previewCodings, pending, noteAnchors, hits])

  // Os trechos de cada página, com a mesma identidade entre renders quando
  // nada mudou nela: a página é memo e não remede à toa.
  const segmentsByPage = useMemo(() => {
    if (!loaded) return []
    const starts = loaded.layout.pageStarts
    return starts.map((pageStart, p) => {
      const pageEnd = p + 1 < starts.length ? starts[p + 1] : Infinity
      return displaySegments.filter((s) => s.end > pageStart && s.start < pageEnd)
    })
  }, [loaded, displaySegments])

  const styleFor = useCallback(
    (seg: DisplaySegment): CSSProperties => {
      const ehHit = (seg.hitIds?.length ?? 0) > 0
      const ehHitAtual = ehHit && seg.hitIds!.includes(hitIndex)
      const flash =
        (flashNoteId != null && seg.noteIds.includes(flashNoteId)) ||
        (flashCodingId != null && seg.codingIds.includes(flashCodingId))
      const nota: CSSProperties =
        seg.noteIds.length > 0 ? { borderBottom: '2px dotted rgba(30, 64, 175, 0.9)' } : {}
      const busca = ehHit
        ? `inset 0 0 0 999px rgba(250, 204, 21, ${ehHitAtual ? '0.6' : '0.3'})`
        : ''
      if (flash) return { ...nota, backgroundColor: 'rgba(250, 204, 21, 0.6)' }
      if (seg.codingIds.length === 0) return { ...nota, boxShadow: busca || undefined }
      const top = codings.find((c) => c.id === seg.codingIds[seg.codingIds.length - 1])
      const color = top ? (codeMap.get(top.codeId)?.color ?? '#888') : '#888'
      const forte = seg.codingIds.includes(hoverCoding ?? -1) || seg.codingIds.includes(selectedCodingId ?? -1)
      return {
        ...nota,
        backgroundColor: `${color}${forte ? ALPHA.bgHover : ALPHA.bg}`,
        boxShadow: [`inset 0 -2px 0 0 ${color}${ALPHA.bar}`, busca].filter(Boolean).join(', ')
      }
    },
    [codings, codeMap, hoverCoding, selectedCodingId, flashNoteId, flashCodingId, hitIndex]
  )

  const selectedCoding = useMemo(() => {
    const c = previewCodings.find((x) => x.id === selectedCodingId)
    if (!c) return null
    return { startPos: c.startPos, endPos: c.endPos, color: codeMap.get(c.codeId)?.color ?? '#888' }
  }, [previewCodings, selectedCodingId, codeMap])
  const handlesFor = useCallback(
    (p: number): Handles | null => {
      if (!selectedCoding || !loaded) return null
      const starts = loaded.layout.pageStarts
      const pageEnd = p + 1 < starts.length ? starts[p + 1] : Infinity
      return selectedCoding.endPos > starts[p] && selectedCoding.startPos < pageEnd ? selectedCoding : null
    },
    [selectedCoding, loaded]
  )
  const onHandleDown = useCallback(
    (end: 'start' | 'end') => {
      if (selectedCodingId != null) setDragging({ codingId: selectedCodingId, end })
    },
    [selectedCodingId]
  )

  // Etiquetas na margem: a altura sai da geometria do texto, não do DOM, então
  // a citação de uma página ainda não desenhada já tem a etiqueta no lugar.
  const [bars, setBars] = useState<Bar[]>([])
  const [columnCount, setColumnCount] = useState(1)
  const columnFloorRef = useRef(1)
  useLayoutEffect(() => {
    const raw = codings
      .map((c) => {
        const top = topOf(c.startPos, c.endPos)
        const code = codeMap.get(c.codeId)
        if (top == null || !code) return null
        return { codingId: c.id, codeId: c.codeId, color: code.color, name: code.name, top }
      })
      .filter((b): b is Omit<Bar, 'column' | 'columnSpan'> => b !== null)
    const layout = packBarColumns(raw, columnFloorRef.current)
    columnFloorRef.current = layout.columnCount
    setBars(layout.bars)
    setColumnCount(layout.columnCount)
  }, [codings, codeMap, topOf])

  // Seleção do mouse → trecho pendente, com o popover de códigos.
  const handleMouseUp = (): void => {
    document.querySelectorAll('.textLayer.selecting').forEach((l) => l.classList.remove('selecting'))
    if (dragging) return
    const selection = window.getSelection()
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return
    const range = selection.getRangeAt(0)
    const a = resolvePdfOffset(range.startContainer, range.startOffset)
    const b = resolvePdfOffset(range.endContainer, range.endOffset)
    if (a == null || b == null) return
    const start = Math.min(a, b)
    const end = Math.max(a, b)
    if (end <= start || text.slice(start, end).trim() === '') return
    const rect = range.getBoundingClientRect()
    setPending({ start, end, x: rect.left, y: rect.bottom + 6 })
  }

  // Clique sem arrastar: sobre um trecho codificado seleciona a citação (e
  // mostra as alças para ajustar), fora dele limpa a seleção.
  const handleClick = (e: React.MouseEvent): void => {
    const selection = window.getSelection()
    if (selection && !selection.isCollapsed) return
    const pos = posFromPoint(e.clientX, e.clientY)
    const seg =
      pos == null ? undefined : displaySegments.find((s) => s.codingIds.length > 0 && s.start <= pos && pos < s.end)
    setSelectedCodingId(seg ? seg.codingIds[seg.codingIds.length - 1] : null)
    if (seg) setPending(null)
  }

  // Navegação vinda de fora (nota no painel, "localizar" no painel de códigos).
  useEffect(() => {
    if (navigateNoteId == null || !loaded) return
    const note = documentNotes.find((n) => n.id === navigateNoteId)
    if (note?.scope !== 'excerpt' || note.startPos == null || note.endPos == null) {
      clearNavigateNote()
      return
    }
    scrollToRange(note.startPos, note.endPos)
    setFlashNoteId(note.id)
    clearNavigateNote()
    const timer = setTimeout(() => setFlashNoteId(null), 2500)
    return () => clearTimeout(timer)
  }, [navigateNoteId, documentNotes, clearNavigateNote, loaded, scrollToRange])

  useEffect(() => {
    if (locateCodingId == null || !loaded) return
    const coding = codings.find((c) => c.id === locateCodingId)
    if (!coding) return
    scrollToRange(coding.startPos, coding.endPos)
    setFlashCodingId(coding.id)
    const timer = setTimeout(() => setFlashCodingId(null), 2500)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locateSeq, loaded])

  // Busca: Ctrl+F abre, Enter/F3 anda, Esc fecha — como no texto.
  const irParaHit = (dir: 1 | -1): void => {
    if (hits.length === 0) return
    setHitAtual((atual) => (atual + dir + hits.length) % hits.length)
    setBuscaSeq((n) => n + 1)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        setBuscaAberta(true)
        setTimeout(() => buscaInputRef.current?.select(), 0)
        return
      }
      if (!buscaAberta) return
      if (e.key === 'Escape') {
        e.preventDefault()
        setBuscaAberta(false)
        setTermo('')
        return
      }
      if (e.key === 'F3') {
        e.preventDefault()
        irParaHit(e.shiftKey ? -1 : 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buscaAberta, hits.length])
  useEffect(() => {
    setHitAtual(0)
    if (termo.trim() !== '') setBuscaSeq((n) => n + 1)
  }, [termo])
  useEffect(() => {
    if (!buscaAberta || hits.length === 0) return
    const hit = hits[Math.min(hitAtual, hits.length - 1)]
    scrollToRange(hit.start, hit.end)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buscaSeq])

  const [pageInput, setPageInput] = useState<string | null>(null)
  const goToPage = (n: number): void => {
    const el = scrollRef.current
    if (!el || !loaded) return
    const p = Math.min(loaded.pages.length, Math.max(1, n)) - 1
    el.scrollTo({ top: pageTops[p] - PAD_TOP })
  }

  if (!currentDocument) return <div className="flex-1" />

  const pageCount = loaded?.pages.length ?? 0
  const semTexto = loaded != null && !pdfHasText(loaded.layout.text)
  const codesUsedInDoc = new Set(codings.map((c) => c.codeId)).size

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-3 border-b px-4 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="truncate font-medium">{currentDocument.name}</span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {formatCount(codings.length, 'citação', 'citações')} ·{' '}
            {formatCount(codesUsedInDoc, 'código usado', 'códigos usados')}
          </span>
          {pageCount > 0 && (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              Página
              <input
                value={pageInput ?? String(currentPage + 1)}
                onFocus={(e) => {
                  setPageInput(String(currentPage + 1))
                  e.target.select()
                }}
                onChange={(e) => setPageInput(e.target.value.replace(/\D/g, ''))}
                onBlur={() => setPageInput(null)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    goToPage(Number(pageInput))
                    e.currentTarget.blur()
                  } else if (e.key === 'Escape') {
                    e.currentTarget.blur()
                  }
                }}
                className="h-6 w-10 rounded border border-input bg-transparent text-center text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                aria-label="Ir para a página"
              />
              de {pageCount}
            </span>
          )}
          <div className="flex items-center">
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-1.5"
              title="Reduzir (Ctrl −)"
              disabled={zoom <= ZOOM_MIN + 1e-9}
              onClick={zoomOut}
            >
              <Minus className="h-3.5 w-3.5" />
            </Button>
            <span className="w-10 text-center text-xs tabular-nums text-muted-foreground">
              {Math.round(zoom * 100)}%
            </span>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-1.5"
              title="Ampliar (Ctrl +)"
              disabled={zoom >= ZOOM_MAX - 1e-9}
              onClick={zoomIn}
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-1.5"
              title="Ajustar à largura (Ctrl 0)"
              onClick={resetZoom}
            >
              <MoveHorizontal className="h-3.5 w-3.5" />
            </Button>
          </div>
          <Button
            size="sm"
            variant={buscaAberta ? 'secondary' : 'ghost'}
            title="Buscar no documento (Ctrl+F)"
            onClick={() => {
              if (buscaAberta) {
                setBuscaAberta(false)
                setTermo('')
              } else {
                setBuscaAberta(true)
                setTimeout(() => buscaInputRef.current?.select(), 0)
              }
            }}
          >
            <Search className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {buscaAberta && (
        <div className="relative z-20 h-0">
          <div className="absolute right-4 top-2 flex w-96 max-w-[calc(100%-2rem)] items-center gap-1 rounded-md border bg-popover px-2 py-1.5 shadow-md">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <input
              ref={buscaInputRef}
              autoFocus
              value={termo}
              onChange={(e) => setTermo(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  irParaHit(e.shiftKey ? -1 : 1)
                }
              }}
              placeholder="Buscar no documento"
              className="h-7 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
            <span className="shrink-0 text-xs text-muted-foreground">
              {termo.trim() === ''
                ? ''
                : hits.length === 0
                  ? 'nada encontrado'
                  : `${hitIndex + 1} de ${hits.length}`}
            </span>
            <Button size="sm" variant="ghost" className="h-7 px-1.5" disabled={hits.length === 0} onClick={() => irParaHit(-1)} title="Anterior (Shift+Enter)">
              <ChevronUp className="h-3.5 w-3.5" />
            </Button>
            <Button size="sm" variant="ghost" className="h-7 px-1.5" disabled={hits.length === 0} onClick={() => irParaHit(1)} title="Próxima (Enter ou F3)">
              <ChevronDown className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-1.5"
              onClick={() => {
                setBuscaAberta(false)
                setTermo('')
              }}
              title="Fechar (Esc)"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}

      {semTexto && (
        <p className="border-b bg-amber-500/10 px-4 py-2 text-xs text-amber-600 dark:text-amber-400">
          Este PDF não tem texto selecionável (parece digitalizado): dá para lê-lo, mas ainda não
          dá para codificar trechos dele.
        </p>
      )}

      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="relative flex-1 overflow-auto bg-muted/40"
        style={dragging ? { cursor: 'col-resize', userSelect: 'none' } : undefined}
      >
        <div className="relative flex" style={{ minHeight: totalHeight || '100%' }}>
          <div
            ref={pagesRef}
            className="min-w-0 flex-1"
            style={{ paddingTop: PAD_TOP, paddingLeft: PAD_X, paddingRight: PAD_X }}
            onMouseDown={(e) => {
              ;(e.target as Element).closest('.textLayer')?.classList.add('selecting')
            }}
            onMouseUp={handleMouseUp}
            onClick={handleClick}
          >
            {erro ? (
              <p className="pt-10 text-center text-sm text-muted-foreground">{erro}</p>
            ) : !loaded ? (
              <p className="pt-10 text-center text-sm text-muted-foreground">Abrindo o PDF…</p>
            ) : (
              loaded.pages.map((info, i) => (
                <PdfPage
                  key={i}
                  doc={loaded.doc}
                  index={i}
                  info={info}
                  itemStarts={loaded.layout.itemStarts[i]}
                  scale={scale}
                  visible={visible.has(i)}
                  segments={segmentsByPage[i]}
                  styleFor={styleFor}
                  handles={handlesFor(i)}
                  onHandleDown={onHandleDown}
                  register={registerPage}
                />
              ))
            )}
          </div>
          <CodeLane
            bars={bars}
            columnCount={columnCount}
            selectedCodingId={selectedCodingId}
            onHover={setHoverCoding}
            onSelect={setSelectedCodingId}
            onRemove={(id) => void removeCoding(id)}
          />
        </div>
      </div>

      <SelectionActions pending={pending} text={text} onClose={() => setPending(null)} />
    </div>
  )
}
