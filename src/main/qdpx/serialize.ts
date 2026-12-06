import JSZip from 'jszip'
import { QDE_FILENAME, SOURCES_DIR } from './constants'
import { buildQde, parseQde } from './xml'
import type { ParsedQdpx, QdpxProject } from './model'

export async function serializeQdpx(project: QdpxProject): Promise<Buffer> {
  const xml = buildQde(project)
  const zip = new JSZip()
  zip.file(QDE_FILENAME, xml)
  const sources = zip.folder(SOURCES_DIR)!
  for (const doc of project.documents) {
    sources.file(`${doc.guid}.txt`, doc.plainText)
  }
  for (const pdf of project.pdfSources ?? []) {
    if (pdf.data) sources.file(`${pdf.guid}.pdf`, pdf.data)
    sources.file(`${pdf.representation.guid}.txt`, pdf.representation.plainText)
  }
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
}

export async function deserializeQdpx(buffer: Buffer): Promise<ParsedQdpx> {
  const zip = await JSZip.loadAsync(buffer)
  const qde = zip.file(QDE_FILENAME) ?? zip.file(/project\.qde$/i)[0]
  if (!qde) {
    throw new Error('Arquivo .qdpx inválido: project.qde não encontrado')
  }
  const xml = await qde.async('string')
  const { project, skipped, sourcePaths } = parseQde(xml)

  // O arquivo dentro do .qdpx. O ATLAS.ti grava a pasta como "sources", em
  // minúsculas; a busca pelo fim do caminho cobre os dois.
  const internalEntry = (path: string | undefined): JSZip.JSZipObject | null => {
    if (!path) return null
    const rel = path.replace(/^internal:\/\//, '')
    return (
      zip.file(`${SOURCES_DIR}/${rel}`) ??
      zip.file(new RegExp(`${rel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`))[0] ??
      null
    )
  }

  for (const doc of project.documents) {
    if (doc.plainText) continue
    const entry = internalEntry(sourcePaths.get(doc.guid))
    if (entry) doc.plainText = await entry.async('string')
  }

  for (const pdf of project.pdfSources ?? []) {
    const file = internalEntry(sourcePaths.get(`pdf:${pdf.guid}`))
    if (file) pdf.data = await file.async('uint8array')
    if (!pdf.representation.plainText) {
      const rep = internalEntry(sourcePaths.get(`pdfrep:${pdf.guid}`))
      if (rep) pdf.representation.plainText = await rep.async('string')
    }
  }

  for (const note of project.notes) {
    if (note.plainText) continue
    const path = sourcePaths.get(`note:${note.guid}`)
    if (!path) continue
    const rel = path.replace(/^internal:\/\//, '')
    const entry =
      zip.file(`${SOURCES_DIR}/${rel}`) ??
      zip.file(
        new RegExp(`${rel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)
      )[0]
    if (entry) note.plainText = await entry.async('string')
  }

  return { project, skipped, origin }
}
