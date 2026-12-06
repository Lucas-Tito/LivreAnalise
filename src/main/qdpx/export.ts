import { writeFile } from 'fs/promises'
import { v4 as uuid } from 'uuid'
import type { ExportResult, PageArea } from '@shared/types'
import {
  getDocument,
  getDocumentFile,
  listCodes,
  listCodingsByDocument,
  listDocuments,
  listCollectionMembers,
  listCollections,
  listNotesByDocument,
  listProjectNotes
} from '../db/repositories'
import { extractPdfGeometry } from '../services/pdfExtract'
import { areasDoTrecho } from './pdfSelections'
import type {
  QdpxCode,
  QdpxDocument,
  QdpxNote,
  QdpxPdfArea,
  QdpxPdfSource,
  QdpxSet,
  QdpxProject,
  QdpxSelection
} from './model'
import { serializeQdpx } from './serialize'

export function buildProjectFromDb(projectName: string): {
  project: QdpxProject
  warnings: string[]
} {
  const warnings: string[] = []
  const codes = listCodes()
  const codeGuidById = new Map(codes.map((c) => [c.id, c.guid]))
  const codeMemos: QdpxNote[] = []

  const qdpxCodes: QdpxCode[] = codes.map((c) => {
    const noteGuid = c.memo ? uuid() : null
    if (noteGuid) codeMemos.push({ guid: noteGuid, name: `Memo: ${c.name}`, plainText: c.memo, description: null })
    return {
      guid: c.guid,
      name: c.name,
      color: c.color,
      description: c.description,
      parentGuid: c.parentId ? codeGuidById.get(c.parentId) ?? null : null,
      // Categorias que já tinham citações precisam continuar codificáveis no QDPX.
      isCodable: !c.isCategory || c.usageCount > 0,
      noteGuids: noteGuid ? [noteGuid] : []
    }
  })
  for (const code of codes) {
    if (code.isCategory && code.usageCount > 0 && !codes.some((c) => c.parentId === code.id)) {
      warnings.push(`A categoria vazia "${code.name}" possui citações e será exportada como código para preservá-las.`)
    }
  }

  const groups = listCollections()
  const groupsWithMemo = groups.filter((g) => g.memo !== '')
  if (groupsWithMemo.length) warnings.push(`Memos de ${groupsWithMemo.length} grupo(s) não foram exportados: o formato não representa memos próprios de grupos.`)
  const qdpxSets: QdpxSet[] = groups.map((g) => ({
    guid: g.guid,
    name: g.name,
    description: g.description,
    memberCodeGuids: listCollectionMembers(g.id)
      .map((id) => codeGuidById.get(id))
      .filter((guid): guid is string => Boolean(guid))
  }))

  const documentRecords = listDocuments()
  // Citações e notas por área de cada PDF: saem só como PDFSelection, sem
  // seleção de texto, que é como o ATLAS.ti grava uma área. Um retângulo com
  // vários códigos é uma citação só.
  const areasPorDoc = new Map<string, Map<string, QdpxPdfArea>>()
  const chaveDaArea = (a: PageArea): string => `${a.page}:${a.x1}:${a.y1}:${a.x2}:${a.y2}`
  const novaArea = (guid: string, a: PageArea): QdpxPdfArea => ({
    guid,
    name: `Área, página ${a.page + 1}`,
    page: a.page,
    // o formato só aceita inteiros: arredondar para fora mantém tudo dentro
    firstX: Math.floor(a.x1),
    firstY: Math.floor(a.y1),
    secondX: Math.ceil(a.x2),
    secondY: Math.ceil(a.y2),
    codeGuids: [],
    noteGuids: []
  })

  const qdpxDocuments: QdpxDocument[] = documentRecords.map((docRecord) => {
    const doc = getDocument(docRecord.id)
    const codings = listCodingsByDocument(docRecord.id)
    const groupedBySpan = new Map<string, QdpxSelection>()
    const areas = new Map<string, QdpxPdfArea>()
    for (const coding of codings) {
      if (coding.area) {
        const codeGuid = codeGuidById.get(coding.codeId)
        if (!codeGuid) continue
        const k = chaveDaArea(coding.area)
        const area = areas.get(k) ?? novaArea(coding.guid, coding.area)
        area.codeGuids.push(codeGuid)
        areas.set(k, area)
        continue
      }
      const key = `${coding.startPos}-${coding.endPos}`
      const codeGuid = codeGuidById.get(coding.codeId)
      if (!codeGuid) continue
      const existing = groupedBySpan.get(key)
      if (existing) {
        existing.codeGuids.push(codeGuid)
      } else {
        groupedBySpan.set(key, {
          guid: coding.guid,
          startPosition: coding.startPos,
          endPosition: coding.endPos,
          codeGuids: [codeGuid],
          noteGuids: []
        })
      }
    }
    areasPorDoc.set(docRecord.guid, areas)
    return {
      guid: docRecord.guid,
      name: docRecord.name,
      plainText: doc?.plainText ?? '',
      selections: Array.from(groupedBySpan.values()),
      noteGuids: []
    }
  })

  // Notas: projeto → Project/NoteRef; documento → TextSource/NoteRef;
  // trecho attached → NoteRef na seleção (reusa seleção codificada no mesmo
  // span ou cria seleção só-nota). Detached rebaixa com aviso, nunca some.
  const qdpxNotes: QdpxNote[] = [...codeMemos]
  const projectNoteGuids: string[] = []
  const docById = new Map(qdpxDocuments.map((d) => [d.guid, d]))
  for (const note of listProjectNotes()) {
    qdpxNotes.push({ guid: note.guid, name: note.title, plainText: note.body, description: note.anchorText })
    projectNoteGuids.push(note.guid)
  }
  for (const docRecord of listDocuments()) {
    const qdpxDoc = docById.get(docRecord.guid)
    if (!qdpxDoc) continue
    // listNotesByDocument nunca devolve scope 'project' (só document/excerpt).
    for (const note of listNotesByDocument(docRecord.id)) {
      if (note.scope === 'excerpt' && note.anchorStatus === 'attached' && note.area) {
        qdpxNotes.push({ guid: note.guid, name: note.title, plainText: note.body, description: null })
        // a nota vai na citação do mesmo retângulo, ou numa área só dela
        const areas = areasPorDoc.get(docRecord.guid) ?? new Map<string, QdpxPdfArea>()
        const k = chaveDaArea(note.area)
        const area = areas.get(k) ?? novaArea(uuid(), note.area)
        area.noteGuids.push(note.guid)
        areas.set(k, area)
        areasPorDoc.set(docRecord.guid, areas)
        continue
      }
      if (note.scope === 'document' || note.anchorStatus === 'detached' || note.startPos == null || note.endPos == null) {
        if (note.scope === 'excerpt' && note.anchorStatus === 'detached') {
          warnings.push(`Nota "${note.title ?? 'sem título'}" perdeu a âncora e foi exportada no documento "${docRecord.name}".`)
        }
        qdpxNotes.push({ guid: note.guid, name: note.title, plainText: note.body, description: note.anchorText })
        qdpxDoc.noteGuids.push(note.guid)
        continue
      }
      const key = `${note.startPos}-${note.endPos}`
      const sel = qdpxDoc.selections.find((s) => `${s.startPosition}-${s.endPosition}` === key)
      qdpxNotes.push({ guid: note.guid, name: note.title, plainText: note.body, description: null })
      if (sel) sel.noteGuids.push(note.guid)
      else {
        qdpxDoc.selections.push({
          // GUID proprio: no REFI-QDA o guid identifica o objeto no projeto
          // inteiro, e a selecao e um objeto diferente da nota. Reusar o guid da
          // nota punha dois objetos com a mesma matricula no mesmo arquivo.
          guid: uuid(),
          startPosition: note.startPos,
          endPosition: note.endPos,
          codeGuids: [],
          noteGuids: [note.guid]
        })
      }
    }
  }

  // PDFs saem como PDFSource: o arquivo original mais a representação em
  // texto, onde ficam as seleções (as mesmas de um documento de texto). Os
  // retângulos de cada citação entram depois, em addPdfAreas, porque medi-los
  // precisa do pdf.js, que é assíncrono.
  const pdfIds = new Set(documentRecords.filter((d) => d.originalFormat === 'pdf').map((d) => d.guid))
  const pdfSources: QdpxPdfSource[] = []
  for (const doc of qdpxDocuments) {
    if (!pdfIds.has(doc.guid)) continue
    const record = documentRecords.find((d) => d.guid === doc.guid)!
    const file = getDocumentFile(record.id)
    pdfSources.push({
      guid: doc.guid,
      name: doc.name,
      data: file?.data ?? null,
      representation: {
        guid: uuid(),
        plainText: doc.plainText,
        selections: doc.selections.map((sel) => ({
          ...sel,
          name: nomeDaCitacao(doc.plainText.slice(sel.startPosition, sel.endPosition))
        }))
      },
      areas: [...(areasPorDoc.get(doc.guid)?.values() ?? [])],
      noteGuids: doc.noteGuids
    })
  }

  return {
    project: {
      name: projectName,
      users: [],
      codes: qdpxCodes,
      groups: qdpxSets,
      documents: qdpxDocuments.filter((d) => !pdfIds.has(d.guid)),
      pdfSources,
      notes: qdpxNotes,
      projectNoteGuids
    },
    warnings
  }
}

/**
 * Nome da citação como o ATLAS.ti dá: o começo do trecho, numa linha só. É
 * por ele que os pedaços de uma citação que atravessa páginas se reconhecem
 * na volta.
 */
function nomeDaCitacao(trecho: string): string {
  const linha = trecho.replace(/\s+/g, ' ').trim()
  return linha.length > 70 ? `${linha.slice(0, 69)}…` : linha
}

/**
 * Um retângulo por página para cada citação de texto de um PDF, como o
 * ATLAS.ti grava: o da primeira página tem o mesmo guid da seleção de texto,
 * que é como ele sabe que os dois são a mesma citação. A nota fica só na
 * seleção de texto, para não entrar duas vezes.
 */
export async function addPdfAreas(sources: QdpxPdfSource[], warnings: string[]): Promise<void> {
  for (const src of sources) {
    if (!src.data) {
      warnings.push(`O PDF "${src.name}" saiu sem o arquivo original, só com o texto.`)
      continue
    }
    const comCodigo = src.representation.selections.filter((s) => s.codeGuids.length > 0)
    if (comCodigo.length === 0) continue
    let paginas
    try {
      paginas = await extractPdfGeometry(src.data)
    } catch {
      warnings.push(`O PDF "${src.name}" saiu sem os retângulos das citações: o arquivo não pôde ser lido.`)
      continue
    }
    for (const sel of comCodigo) {
      areasDoTrecho(paginas, sel.startPosition, sel.endPosition).forEach((area, i) => {
        src.areas.push({
          guid: i === 0 ? sel.guid : uuid(),
          name: sel.name ?? null,
          ...area,
          codeGuids: sel.codeGuids,
          noteGuids: []
        })
      })
    }
  }
}

export async function exportQdpx(
  outputPath: string,
  projectName: string
): Promise<ExportResult> {
  const { project, warnings } = buildProjectFromDb(projectName)
  await addPdfAreas(project.pdfSources ?? [], warnings)
  const buffer = await serializeQdpx(project)
  await writeFile(outputPath, buffer)
  return { path: outputPath, warnings }
}
