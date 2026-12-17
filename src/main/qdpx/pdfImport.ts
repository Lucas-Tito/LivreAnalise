import { layoutPdfText } from '@shared/pdfText'
import { areaAnchor, normalizeRect } from '@shared/pdfArea'
import { extractPdfGeometry, PdfPasswordError } from '../services/pdfExtract'
import type {
  ParsedQdpx,
  QdpxAreaQuote,
  QdpxDocument,
  QdpxPdfArea,
  QdpxPdfSource,
  QdpxSelection
} from './model'
import { criarLocalizador, naoEspacosAntes, type PdfGeometryPage } from './pdfSelections'

const semExtensao = (nome: string): string => nome.replace(/\.pdf$/i, '')

const mesmosCodigos = (a: string[], b: string[]): boolean =>
  a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|')

/**
 * Retângulos que não são citação por área: o par de uma citação de texto (o
 * ATLAS.ti grava as duas com o mesmo guid) e os pedaços dela nas páginas
 * seguintes, quando ela atravessa página. Os pedaços têm guid próprio, mas o
 * mesmo nome e os mesmos códigos do primeiro.
 */
function areasSoltas(src: QdpxPdfSource): QdpxPdfArea[] {
  const guidsDeTexto = new Set(src.representation.selections.map((s) => s.guid))
  const pares = src.areas.filter((a) => guidsDeTexto.has(a.guid))
  return src.areas.filter(
    (a) =>
      !guidsDeTexto.has(a.guid) &&
      !pares.some(
        (par) =>
          par.name != null &&
          par.name === a.name &&
          a.page > par.page &&
          mesmosCodigos(par.codeGuids, a.codeGuids)
      )
  )
}

/** O PDF entra como texto, a partir da representação, quando o arquivo falha. */
export function comoTexto(src: QdpxPdfSource): QdpxDocument {
  return {
    guid: src.guid,
    name: semExtensao(src.name),
    plainText: src.representation.plainText,
    selections: src.representation.selections,
    noteGuids: [...src.noteGuids, ...src.areas.flatMap((a) => a.noteGuids)],
    variableValues: src.variableValues
  }
}

/**
 * Converte cada PDFSource num documento PDF: o arquivo original entra no
 * projeto, o texto é o que o nosso pdf.js extrai, e cada citação de texto é
 * levada da representação do outro programa para esse texto pelo conteúdo.
 * Assíncrono por causa do pdf.js; a gravação no banco continua síncrona.
 */
export async function preparePdfSources(parsed: ParsedQdpx): Promise<void> {
  const sources = parsed.project.pdfSources ?? []
  parsed.project.pdfSources = []
  for (const src of sources) {
    const nome = `"${src.name}"`
    if (!src.data) {
      parsed.project.documents.push(comoTexto(src))
      parsed.skipped.push(`PDF ${nome}: o arquivo não veio no .qdpx; importado como texto`)
      continue
    }
    let texto: string
    let paginas: PdfGeometryPage[]
    let itemStarts: number[][]
    let pageStarts: number[]
    try {
      paginas = await extractPdfGeometry(src.data)
      ;({ text: texto, itemStarts, pageStarts } = layoutPdfText(paginas.map((p) => p.items)))
    } catch (err) {
      parsed.project.documents.push(comoTexto(src))
      parsed.skipped.push(
        err instanceof PdfPasswordError
          ? `PDF ${nome}: protegido por senha; importado como texto`
          : `PDF ${nome}: não foi possível ler o arquivo (${(err as Error)?.message ?? err}); importado como texto`
      )
      continue
    }

    const bruto = src.representation.plainText
    const localizar = criarLocalizador(texto)
    const selections: QdpxSelection[] = []
    // nota de citação que não se acha vira nota do documento, em vez de sumir
    const notasResgatadas: string[] = []
    let perdidas = 0
    for (const sel of src.representation.selections) {
      const valida =
        Number.isInteger(sel.startPosition) &&
        Number.isInteger(sel.endPosition) &&
        sel.startPosition >= 0 &&
        sel.endPosition > sel.startPosition &&
        sel.endPosition <= bruto.length
      const achado = valida
        ? localizar(bruto.slice(sel.startPosition, sel.endPosition), naoEspacosAntes(bruto, sel.startPosition))
        : null
      if (achado) {
        selections.push({ ...sel, startPosition: achado.start, endPosition: achado.end })
      } else {
        perdidas += 1
        notasResgatadas.push(...sel.noteGuids)
      }
    }
    // Citação por área: o retângulo vem como está, ancorado no nosso texto do
    // mesmo jeito que uma área marcada no leitor.
    const areas: QdpxAreaQuote[] = []
    const foraDoPdf: QdpxPdfArea[] = []
    for (const a of areasSoltas(src)) {
      const pagina = paginas[a.page]
      const nums = [a.firstX, a.firstY, a.secondX, a.secondY]
      const rect = normalizeRect({ x1: a.firstX, y1: a.firstY, x2: a.secondX, y2: a.secondY })
      if (!pagina || !Number.isInteger(a.page) || !nums.every(Number.isFinite) || rect.x2 <= rect.x1 || rect.y2 <= rect.y1) {
        foraDoPdf.push(a)
        notasResgatadas.push(...a.noteGuids)
        continue
      }
      areas.push({
        area: { page: a.page, ...rect },
        anchor: areaAnchor(pagina.items, itemStarts[a.page], pagina.view, rect) ?? pageStarts[a.page],
        codeGuids: a.codeGuids,
        noteGuids: a.noteGuids
      })
    }

    parsed.project.documents.push({
      guid: src.guid,
      name: semExtensao(src.name),
      plainText: texto,
      selections,
      noteGuids: [...src.noteGuids, ...notasResgatadas],
      format: 'pdf',
      file: src.data,
      areas,
      variableValues: src.variableValues
    })
    if (perdidas > 0) {
      parsed.skipped.push(
        `PDF ${nome}: ${perdidas === 1 ? '1 citação de texto não foi encontrada' : `${perdidas} citações de texto não foram encontradas`} no texto do PDF`
      )
    }
    if (foraDoPdf.length > 0) {
      parsed.skipped.push(
        `PDF ${nome}: ${foraDoPdf.length === 1 ? '1 citação por área aponta' : `${foraDoPdf.length} citações por área apontam`} ` +
          `para fora das páginas do arquivo e não entrou`
      )
    }
  }
}

