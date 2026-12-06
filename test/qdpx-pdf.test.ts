import { createRequire } from 'module'
import JSZip from 'jszip'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { minimalPdf } from './helpers/minimalPdf'

const require = createRequire(import.meta.url)
let nativeOk = true
try {
  const Database = require('better-sqlite3')
  new Database(':memory:').close()
} catch {
  nativeOk = false
}

const PDF_GUID = '50D293EA-A987-4653-96EB-3602A085552B'
const REP_GUID = 'EF2FB6FF-5E16-4BA5-80A9-393900C2453A'
const COD_MEDO = 'C0000000-0000-0000-0000-000000000001'
const COD_GRAF = 'C0000000-0000-0000-0000-000000000002'

/**
 * Um .qdpx como o ATLAS.ti 26 grava um PDF: a representação em texto com
 * \r\n e linhas juntadas de outro jeito, a citação de texto duas vezes (posição
 * e retângulo, mesmo guid), a que atravessa página em dois retângulos e uma só
 * posição, e uma citação só por área.
 */
async function qdpxDoAtlas(opcoes: { semPdf?: boolean } = {}): Promise<Buffer> {
  const pdf = minimalPdf([
    ['O medo de falar em publico', 'apareceu cedo na escola.'],
    ['A pressao dos prazos', 'cresceu no ultimo ano.']
  ])
  const rep = 'O medo de falar em publico apareceu cedo\r\nna escola.\r\n\r\nA pressao dos prazos cresceu\r\nno ultimo ano.\r\n'
  const pos = (t: string): [number, number] => [rep.indexOf(t), rep.indexOf(t) + t.length]
  const [m1, m2] = pos('medo de falar')
  const [p1, p2] = pos('na escola.\r\n\r\nA pressao')
  const xml = `<?xml version="1.0" encoding="utf-8"?>
<Project xmlns="urn:QDA-XML:project:1.0" name="Teste" origin="ATLAS.ti for Windows 26.0.2.33998">
  <CodeBook><Codes>
    <Code guid="${COD_MEDO}" name="Medo" isCodable="true"/>
    <Code guid="${COD_GRAF}" name="Grafico" isCodable="true"/>
  </Codes></CodeBook>
  <Sources>
    <PDFSource guid="${PDF_GUID}" name="entrevista.pdf" path="internal://${PDF_GUID}.pdf">
      <PDFSelection guid="S1" name="medo de falar" page="0" firstX="80" firstY="715" secondX="160" secondY="735">
        <Coding guid="K1"><CodeRef targetGUID="${COD_MEDO}"/></Coding>
      </PDFSelection>
      <PDFSelection guid="S2" name="na escola. A pressao" page="0" firstX="72" firstY="700" secondX="200" secondY="716">
        <Coding guid="K2"><CodeRef targetGUID="${COD_MEDO}"/></Coding>
      </PDFSelection>
      <PDFSelection guid="S2b" name="na escola. A pressao" page="1" firstX="72" firstY="715" secondX="180" secondY="735">
        <Coding guid="K3"><CodeRef targetGUID="${COD_MEDO}"/></Coding>
      </PDFSelection>
      <PDFSelection guid="S3" name="entrevista" page="1" firstX="300" firstY="300" secondX="500" secondY="500">
        <Coding guid="K4"><CodeRef targetGUID="${COD_GRAF}"/></Coding>
        <NoteRef targetGUID="N2"/>
      </PDFSelection>
      <Representation guid="${REP_GUID}" name="Representation_for_entrevista.pdf" plainTextPath="internal://${REP_GUID}.txt">
        <PlainTextSelection guid="S1" name="medo de falar" startPosition="${m1}" endPosition="${m2}">
          <Coding guid="K5"><CodeRef targetGUID="${COD_MEDO}"/></Coding>
          <NoteRef targetGUID="N1"/>
        </PlainTextSelection>
        <PlainTextSelection guid="S2" name="na escola. A pressao" startPosition="${p1}" endPosition="${p2}">
          <Coding guid="K6"><CodeRef targetGUID="${COD_MEDO}"/></Coding>
        </PlainTextSelection>
      </Representation>
    </PDFSource>
  </Sources>
  <Notes>
    <Note guid="N1" name="Sobre o medo"><PlainTextContent>nota do trecho</PlainTextContent></Note>
    <Note guid="N2" name="Sobre o grafico"><PlainTextContent>nota da area</PlainTextContent></Note>
  </Notes>
</Project>`
  const zip = new JSZip()
  zip.file('project.qde', xml)
  // o ATLAS.ti grava a pasta em minúsculas
  if (!opcoes.semPdf) zip.file(`sources/${PDF_GUID}.pdf`, pdf)
  zip.file(`sources/${REP_GUID}.txt`, rep)
  return zip.generateAsync({ type: 'nodebuffer' })
}

describe.skipIf(!nativeOk)('PDF no .qdpx', () => {
  let db: typeof import('../src/main/db')
  let repos: typeof import('../src/main/db/repositories')
  let serialize: typeof import('../src/main/qdpx/serialize')
  let importMod: typeof import('../src/main/qdpx/import')
  let exportMod: typeof import('../src/main/qdpx/export')
  let pdfImport: typeof import('../src/main/qdpx/pdfImport')

  beforeEach(async () => {
    db = await import('../src/main/db')
    repos = await import('../src/main/db/repositories')
    serialize = await import('../src/main/qdpx/serialize')
    importMod = await import('../src/main/qdpx/import')
    exportMod = await import('../src/main/qdpx/export')
    pdfImport = await import('../src/main/qdpx/pdfImport')
    db.openDatabase(':memory:')
  })

  afterEach(() => db.closeDatabase())

  const importar = async (buffer: Buffer) => {
    const parsed = await serialize.deserializeQdpx(buffer)
    await pdfImport.preparePdfSources(parsed)
    return importMod.importProjectIntoDb(parsed)
  }

  const citacoes = (docId: number) => {
    const doc = repos.getDocument(docId)!
    const nomes = new Map(repos.listCodes().map((c) => [c.id, c.name]))
    return repos
      .listCodingsByDocument(docId)
      .map((c) =>
        c.area
          ? `${nomes.get(c.codeId)}: [área p${c.area.page + 1}]`
          : `${nomes.get(c.codeId)}: ${doc.plainText.slice(c.startPos, c.endPos).replace(/\s+/g, ' ')}`
      )
      .sort()
  }

  it('importa o PDF do ATLAS.ti como PDF, com as citações de texto no lugar', async () => {
    const report = await importar(await qdpxDoAtlas())
    const [doc] = repos.listDocuments()
    expect(doc.originalFormat).toBe('pdf')
    expect(doc.name).toBe('entrevista')
    expect(repos.getDocumentFile(doc.id)?.data.slice(0, 5)).toEqual(new TextEncoder().encode('%PDF-'))
    // a que atravessa página é uma citação só, inteira; a área solta vira
    // citação por área, e o par e o pedaço da página seguinte não
    expect(citacoes(doc.id)).toEqual([
      'Grafico: [área p2]',
      'Medo: medo de falar',
      'Medo: na escola. A pressao'
    ])
    const area = repos.listCodingsByDocument(doc.id).find((c) => c.area)!.area
    expect(area).toEqual({ page: 1, x1: 300, y1: 300, x2: 500, y2: 500 })
    expect(report.skipped).toEqual([])
  })

  it('nota da citação de texto fica no trecho; a da área fica na área', async () => {
    await importar(await qdpxDoAtlas())
    const [doc] = repos.listDocuments()
    const notas = repos.listNotesByDocument(doc.id)
    const trecho = notas.find((n) => n.title === 'Sobre o medo')!
    expect(trecho.scope).toBe('excerpt')
    expect(repos.getDocument(doc.id)!.plainText.slice(trecho.startPos!, trecho.endPos!)).toBe('medo de falar')
    const daArea = notas.find((n) => n.title === 'Sobre o grafico')!
    expect(daArea.scope).toBe('excerpt')
    expect(daArea.area).toMatchObject({ page: 1, x1: 300, y1: 300, x2: 500, y2: 500 })
  })

  it('área sobre texto fica ancorada nele; área fora das páginas não entra', async () => {
    const buffer = await qdpxDoAtlas()
    const zip = await JSZip.loadAsync(buffer)
    const xml = (await zip.file('project.qde')!.async('string'))
      // a área da página 2 passa a cobrir a primeira linha dela
      .replace('firstX="300" firstY="300" secondX="500" secondY="500"', 'firstX="60" firstY="714" secondX="400" secondY="740"')
      .replace(
        '<Representation',
        `<PDFSelection guid="S9" name="fora" page="7" firstX="1" firstY="1" secondX="9" secondY="9">
        <Coding guid="K9"><CodeRef targetGUID="${COD_GRAF}"/></Coding>
      </PDFSelection>
      <Representation`
      )
    zip.file('project.qde', xml)
    const report = await importar(await zip.generateAsync({ type: 'nodebuffer' }))
    const [doc] = repos.listDocuments()
    const texto = repos.getDocument(doc.id)!.plainText
    const area = repos.listCodingsByDocument(doc.id).find((c) => c.area)!
    expect(area.startPos).toBe(texto.indexOf('A pressao'))
    expect(area.endPos).toBe(area.startPos)
    expect(report.skipped).toEqual([
      'PDF "entrevista.pdf": 1 citação por área aponta para fora das páginas do arquivo e não entrou'
    ])
  })

  it('ida e volta de área: sai só como PDFSelection, com os códigos e a nota juntos', async () => {
    const bytes = minimalPdf([['Figura 1: o fluxo'], []])
    const texto = (await (await import('../src/main/services/pdfExtract')).extractPdf(bytes)).text
    const doc = repos.createDocument({
      name: 'Relatorio',
      plainText: texto,
      originalFormat: 'pdf',
      file: { mimeType: 'application/pdf', data: bytes }
    })
    const medo = repos.createCode({ name: 'Medo', color: '#f00' })
    const graf = repos.createCode({ name: 'Grafico', color: '#0f0' })
    const area = { page: 1, x1: 100.25, y1: 200, x2: 300, y2: 400.5 }
    repos.createCoding({ documentId: doc.id, codeId: medo.id, startPos: 0, endPos: 0, area })
    repos.createCoding({ documentId: doc.id, codeId: graf.id, startPos: 0, endPos: 0, area })
    repos.createNote({ scope: 'excerpt', documentId: doc.id, startPos: 0, endPos: 0, area, body: 'obs' })

    const { project, warnings } = exportMod.buildProjectFromDb('P')
    await exportMod.addPdfAreas(project.pdfSources ?? [], warnings)
    const [src] = project.pdfSources!
    expect(src.representation.selections).toEqual([])
    expect(src.areas).toHaveLength(1)
    expect(src.areas[0]).toMatchObject({
      name: 'Área, página 2',
      page: 1,
      firstX: 100,
      firstY: 200,
      secondX: 300,
      secondY: 401
    })
    expect(src.areas[0].codeGuids).toHaveLength(2)
    expect(src.areas[0].noteGuids).toHaveLength(1)

    db.openDatabase(':memory:')
    const report = await importar(await serialize.serializeQdpx(project))
    expect(report.skipped).toEqual([])
    const [volta] = repos.listDocuments()
    expect(citacoes(volta.id)).toEqual(['Grafico: [área p2]', 'Medo: [área p2]'])
    const [nota] = repos.listNotesByDocument(volta.id)
    expect(nota.area).toMatchObject({ page: 1, x1: 100, y1: 200, x2: 300, y2: 401 })
    expect(nota.body).toBe('obs')
  })

  it('sem o arquivo PDF, entra como texto com as citações certas apesar do \\r\\n', async () => {
    const report = await importar(await qdpxDoAtlas({ semPdf: true }))
    const [doc] = repos.listDocuments()
    expect(doc.originalFormat).toBe('txt')
    expect(citacoes(doc.id)).toEqual(['Medo: medo de falar', 'Medo: na escola. A pressao'])
    expect(report.skipped[0]).toMatch(/não veio no \.qdpx; importado como texto/)
  })

  it('ida e volta: exporta PDFSource com retângulos e importa de novo igual', async () => {
    const bytes = minimalPdf([['O medo de falar em publico'], ['apareceu cedo na escola.']])
    const pdfText = (await import('../src/main/services/pdfExtract')).extractPdf
    const texto = (await pdfText(bytes)).text
    const doc = repos.createDocument({
      name: 'Entrevista',
      plainText: texto,
      originalFormat: 'pdf',
      file: { mimeType: 'application/pdf', data: bytes }
    })
    const code = repos.createCode({ name: 'Medo', color: '#f00' })
    const a = texto.indexOf('publico')
    const b = texto.indexOf('cedo') + 4
    repos.createCoding({ documentId: doc.id, codeId: code.id, startPos: a, endPos: b })
    repos.createNote({ scope: 'excerpt', documentId: doc.id, startPos: a, endPos: b, body: 'obs' })

    const { project, warnings } = exportMod.buildProjectFromDb('P')
    await exportMod.addPdfAreas(project.pdfSources ?? [], warnings)
    expect(warnings).toEqual([])
    const buffer = await serialize.serializeQdpx(project)

    const zip = await JSZip.loadAsync(buffer)
    const xml = await zip.file('project.qde')!.async('string')
    expect(xml).toContain('<PDFSource')
    expect(xml).not.toContain('<TextSource')
    const [src] = project.pdfSources!
    // um retângulo por página, o primeiro com o guid da seleção de texto
    expect(src.areas.map((x) => x.page)).toEqual([0, 1])
    expect(src.areas[0].guid).toBe(src.representation.selections[0].guid)
    expect(zip.file(`Sources/${doc.guid}.pdf`)).not.toBeNull()

    db.openDatabase(':memory:')
    const report = await importar(buffer)
    expect(report.skipped).toEqual([])
    const [volta] = repos.listDocuments()
    expect(volta.originalFormat).toBe('pdf')
    expect(repos.getDocumentFile(volta.id)?.data).toEqual(bytes)
    expect(citacoes(volta.id)).toEqual(['Medo: publico apareceu cedo'])
    const [nota] = repos.listNotesByDocument(volta.id)
    expect(nota.scope).toBe('excerpt')
    expect(nota.body).toBe('obs')
  })

  it('documento de texto com \\r\\n no .qdpx mantém as citações no lugar', async () => {
    const txt = 'linha um\r\nlinha dois\r\nalvo aqui'
    const s = txt.indexOf('alvo')
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<Project xmlns="urn:QDA-XML:project:1.0" name="T">
  <CodeBook><Codes><Code guid="${COD_MEDO}" name="Medo" isCodable="true"/></Codes></CodeBook>
  <Sources><TextSource guid="T1" name="doc" plainTextPath="internal://T1.txt">
    <PlainTextSelection guid="X1" startPosition="${s}" endPosition="${s + 4}">
      <Coding guid="K"><CodeRef targetGUID="${COD_MEDO}"/></Coding>
    </PlainTextSelection>
  </TextSource></Sources>
</Project>`
    const zip = new JSZip()
    zip.file('project.qde', xml)
    zip.file('sources/T1.txt', txt)
    await importar(await zip.generateAsync({ type: 'nodebuffer' }))
    const [doc] = repos.listDocuments()
    expect(citacoes(doc.id)).toEqual(['Medo: alvo'])
  })
})
