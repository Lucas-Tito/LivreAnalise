import { readFile } from 'fs/promises'
import { basename, extname } from 'path'
import type { DocumentRecord, ImportDocumentsResult } from '@shared/types'
import { createDocument } from '../db/repositories'
import { extractText } from './textExtract'
import { extractPdf, PdfPasswordError } from './pdfExtract'

export const IMPORTABLE_EXTENSIONS = ['txt', 'docx', 'pdf']

async function importOne(filePath: string): Promise<{ doc: DocumentRecord; warning?: string }> {
  const name = basename(filePath, extname(filePath))
  const sourceFilename = basename(filePath)
  if (extname(filePath).toLowerCase() === '.pdf') {
    const data = new Uint8Array(await readFile(filePath))
    const pdf = await extractPdf(data)
    const doc = createDocument({
      name,
      plainText: pdf.text,
      originalFormat: 'pdf',
      sourceFilename,
      file: { mimeType: 'application/pdf', data }
    })
    return {
      doc,
      warning: pdf.hasText
        ? undefined
        : `"${sourceFilename}" não tem texto selecionável (parece digitalizado). ` +
          'Ele foi importado e pode ser lido, mas ainda não dá para codificar trechos dele.'
    }
  }
  const extracted = await extractText(filePath)
  const doc = createDocument({
    name,
    plainText: extracted.text,
    originalFormat: extracted.format,
    sourceFilename
  })
  return { doc }
}

/**
 * Importa cada arquivo por conta própria: um que falha vira aviso e os outros
 * seguem. Antes, o primeiro erro interrompia a leva e os arquivos seguintes
 * nem eram tentados, sem dizer quais tinham entrado.
 */
export async function importDocumentFiles(filePaths: string[]): Promise<ImportDocumentsResult> {
  const result: ImportDocumentsResult = { documents: [], warnings: [] }
  for (const filePath of filePaths) {
    try {
      const { doc, warning } = await importOne(filePath)
      result.documents.push(doc)
      if (warning) result.warnings.push(warning)
    } catch (err) {
      const file = basename(filePath)
      if (err instanceof PdfPasswordError) {
        result.warnings.push(
          `"${file}" é protegido por senha e não foi importado. ` +
            'Remova a senha (por exemplo, imprimindo para PDF) e importe de novo.'
        )
      } else {
        result.warnings.push(`"${file}" não foi importado: ${(err as Error)?.message ?? String(err)}`)
      }
    }
  }
  return result
}
