import { createRequire } from 'module'
import { dirname, join, sep } from 'path'
import { layoutPdfText, onlyTextItems, pdfHasText } from '@shared/pdfText'
import type { PdfGeometryPage } from '../qdpx/pdfSelections'

export interface ExtractedPdf {
  text: string
  pageCount: number
  /** false quando o PDF não tem texto selecionável (escaneado, só imagem). */
  hasText: boolean
}

export class PdfPasswordError extends Error {
  constructor() {
    super('PDF protegido por senha')
    this.name = 'PdfPasswordError'
  }
}

// O pdf.js extrai texto de fonte não embutida com as métricas das fontes
// padrão, e os espaços entre palavras saem dessas métricas. Sem os mesmos
// arquivos que o leitor usa, a importação e a tela montariam textos diferentes.
function pdfjsAssetDir(name: string): string {
  const require = createRequire(__filename)
  const root = dirname(require.resolve('pdfjs-dist/package.json'))
  // dentro do asar o pdf.js lê com fs, que o Electron sabe abrir
  return join(root, name) + sep
}

type PdfjsDoc = Awaited<ReturnType<typeof import('pdfjs-dist/legacy/build/pdf.mjs')['getDocument']>['promise']>

async function openPdf(data: Uint8Array): Promise<PdfjsDoc> {
  // O pdf.js cria um DOMMatrix ao carregar, pensando em desenhar páginas. No
  // Node ele viria do @napi-rs/canvas, um binário de 30 MB que o instalador
  // não leva: aqui só se extrai texto, que não usa a matriz (o texto sai
  // idêntico com e sem o pacote). Sem o stub, o import quebraria.
  const g = globalThis as { DOMMatrix?: unknown }
  g.DOMMatrix ??= class DOMMatrix {}
  // o build legado roda no Node do Electron (20), que o build moderno não cobre
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  // o pdf.js transfere o buffer para o worker: uma cópia preserva o do chamador
  const task = pdfjs.getDocument({
    data: new Uint8Array(data),
    standardFontDataUrl: pdfjsAssetDir('standard_fonts'),
    cMapUrl: pdfjsAssetDir('cmaps'),
    cMapPacked: true,
    isEvalSupported: false,
    verbosity: 0
  })
  try {
    return await task.promise
  } catch (err) {
    if ((err as Error)?.name === 'PasswordException') throw new PdfPasswordError()
    throw err
  }
}

/**
 * Itens de texto de cada página, com a posição deles: o mesmo material do
 * texto do documento, mais a geometria para desenhar retângulos (o
 * PDFSelection que o .qdpx leva).
 */
export async function extractPdfGeometry(data: Uint8Array): Promise<PdfGeometryPage[]> {
  const doc = await openPdf(data)
  try {
    const pages: PdfGeometryPage[] = []
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p)
      const content = await page.getTextContent()
      pages.push({
        view: [...page.view],
        items: onlyTextItems(content.items).map((i) => ({
          str: i.str,
          hasEOL: i.hasEOL,
          transform: [...(i as { transform: number[] }).transform],
          width: (i as { width: number }).width
        }))
      })
      page.cleanup()
    }
    return pages
  } finally {
    await doc.destroy()
  }
}

/**
 * Extrai o texto de um PDF com a regra de `@shared/pdfText`, a mesma que o
 * leitor usa para achar cada citação na página.
 */
export async function extractPdf(data: Uint8Array): Promise<ExtractedPdf> {
  const pages = await extractPdfGeometry(data)
  const { text } = layoutPdfText(pages.map((p) => p.items))
  return { text, pageCount: pages.length, hasText: pdfHasText(text) }
}
