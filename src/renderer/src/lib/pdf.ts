import {
  GlobalWorkerOptions,
  getDocument,
  type PDFDocumentProxy
} from 'pdfjs-dist/legacy/build/pdf.mjs'
// O mesmo build legado que a importação usa no main: a regra de texto só bate
// se as duas pontas rodarem o mesmo pdf.js.
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import type { TextContent, TextItem } from 'pdfjs-dist/types/src/display/api'
import { layoutPdfText, onlyTextItems, type PdfTextLayout } from '@shared/pdfText'

GlobalWorkerOptions.workerSrc = workerUrl

// Fontes padrão, cmaps e decodificadores de imagem saem do pacote do pdf.js
// para a pasta pdfjs/ do renderer (plugin no electron.vite.config.ts).
const asset = (dir: string): string => new URL(`pdfjs/${dir}/`, document.baseURI).href

export function loadPdf(data: Uint8Array): Promise<PDFDocumentProxy> {
  return getDocument({
    // o pdf.js transfere o buffer para o worker; a cópia preserva o original
    data: new Uint8Array(data),
    standardFontDataUrl: asset('standard_fonts'),
    cMapUrl: asset('cmaps'),
    cMapPacked: true,
    wasmUrl: asset('wasm'),
    iccUrl: asset('iccs'),
    isEvalSupported: false,
    // links e formulários do PDF não fazem parte da leitura para codificar
    enableXfa: false
  }).promise
}

export interface PdfPageInfo {
  /** Tamanho da página em pontos, na escala 1. */
  width: number
  height: number
  /** Transformação do viewport na escala 1: PDF (y para cima) para a tela. */
  viewportTransform: number[]
  /** Caixa da página no PDF, [x1, y1, x2, y2]: a origem das áreas marcadas. */
  view: number[]
  /** O conteúdo de texto exato que a camada de texto vai receber. */
  textContent: TextContent
  items: TextItem[]
}

export interface LoadedPdf {
  doc: PDFDocumentProxy
  pages: PdfPageInfo[]
  layout: PdfTextLayout
}

/**
 * Lê as medidas e o texto de todas as páginas antes de mostrar a primeira:
 * a posição de uma citação na página N depende do texto das páginas
 * anteriores, então o mapa inteiro precisa existir desde o início.
 */
export async function readPdf(doc: PDFDocumentProxy, signal: { cancelled: boolean }): Promise<LoadedPdf | null> {
  const pages: PdfPageInfo[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    if (signal.cancelled) return null
    const page = await doc.getPage(p)
    const viewport = page.getViewport({ scale: 1 })
    const textContent = await page.getTextContent()
    pages.push({
      width: viewport.width,
      height: viewport.height,
      viewportTransform: viewport.transform,
      view: [...page.view],
      textContent,
      items: onlyTextItems(textContent.items) as TextItem[]
    })
  }
  return { doc, pages, layout: layoutPdfText(pages.map((p) => p.items)) }
}
