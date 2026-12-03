import { extractPdf, PdfPasswordError } from '../services/pdfExtract'
import type { ParsedQdpx, QdpxDocument, QdpxPdfArea, QdpxPdfSource, QdpxSelection } from './model'
import { criarLocalizador, naoEspacosAntes } from './pdfSelections'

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
    noteGuids: [...src.noteGuids, ...src.areas.flatMap((a) => a.noteGuids)]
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
    try {
      texto = (await extractPdf(src.data)).text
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
    const soltas = areasSoltas(src)
    notasResgatadas.push(...soltas.flatMap((a) => a.noteGuids))

    parsed.project.documents.push({
      guid: src.guid,
      name: semExtensao(src.name),
      plainText: texto,
      selections,
      noteGuids: [...src.noteGuids, ...notasResgatadas],
      format: 'pdf',
      file: src.data
    })
    if (perdidas > 0) {
      parsed.skipped.push(
        `PDF ${nome}: ${perdidas === 1 ? '1 citação de texto não foi encontrada' : `${perdidas} citações de texto não foram encontradas`} no texto do PDF`
      )
    }
    if (soltas.length > 0) {
      const paginas = [...new Set(soltas.map((a) => a.page + 1))].sort((a, b) => a - b)
      parsed.skipped.push(
        `PDF ${nome}: ${soltas.length === 1 ? '1 citação por área' : `${soltas.length} citações por área`} ` +
          `(página${paginas.length > 1 ? 's' : ''} ${paginas.join(', ')}) — o LivreAnalise ainda não marca áreas`
      )
    }
  }
}

