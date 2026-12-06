import { XMLBuilder, XMLParser } from 'fast-xml-parser'
import { v4 as uuid } from 'uuid'
import { APP_ORIGIN, nowIso, QDPX_NAMESPACE } from './constants'
import type {
  ParsedQdpx,
  QdpxCode,
  QdpxDocument,
  QdpxNote,
  QdpxPdfArea,
  QdpxPdfSource,
  QdpxSet,
  QdpxProject,
  QdpxSelection,
  QdpxUser
} from './model'

const ARRAY_ELEMENTS = new Set([
  'Code',
  'TextSource',
  'PlainTextSelection',
  'Set',
  'MemberCode',
  'Coding',
  'User',
  'Note',
  'NoteRef',
  'PDFSource',
  'PDFSelection',
  'MemberNote'
])

function codingNodes(codeGuids: string[]): object {
  return codeGuids.length > 0
    ? {
        Coding: codeGuids.map((codeGuid) => ({
          '@_guid': uuid(),
          CodeRef: { '@_targetGUID': codeGuid }
        }))
      }
    : {}
}

function noteRefNodes(noteGuids: string[]): object {
  return noteGuids.length > 0
    ? { NoteRef: noteGuids.map((guid) => ({ '@_targetGUID': guid })) }
    : {}
}

function plainTextSelectionNode(sel: QdpxSelection): object {
  return {
    '@_guid': sel.guid,
    ...(sel.name ? { '@_name': sel.name } : {}),
    '@_startPosition': String(sel.startPosition),
    '@_endPosition': String(sel.endPosition),
    ...codingNodes(sel.codeGuids ?? []),
    ...noteRefNodes(sel.noteGuids ?? [])
  }
}

// Ordem do XSD no PDFSource: PDFSelection*, Representation?, Coding*, NoteRef*.
function pdfSourceNode(src: QdpxPdfSource): object {
  const rep = src.representation
  return {
    '@_guid': src.guid,
    '@_name': src.name,
    '@_path': `internal://${src.guid}.pdf`,
    ...(src.areas.length > 0
      ? {
          PDFSelection: src.areas.map((a: QdpxPdfArea) => ({
            '@_guid': a.guid,
            ...(a.name ? { '@_name': a.name } : {}),
            '@_page': String(a.page),
            '@_firstX': String(a.firstX),
            '@_firstY': String(a.firstY),
            '@_secondX': String(a.secondX),
            '@_secondY': String(a.secondY),
            ...codingNodes(a.codeGuids),
            ...noteRefNodes(a.noteGuids)
          }))
        }
      : {}),
    Representation: {
      '@_guid': rep.guid,
      '@_name': `Representation_for_${src.name}`,
      '@_plainTextPath': `internal://${rep.guid}.txt`,
      ...(rep.selections.length > 0
        ? { PlainTextSelection: rep.selections.map(plainTextSelectionNode) }
        : {})
    },
    ...noteRefNodes(src.noteGuids)
  }
}

interface XmlCodeNode {
  '@_guid': string
  '@_name': string
  '@_isCodable': string
  '@_color'?: string
  Description?: string
  NoteRef?: { '@_targetGUID': string }[]
  Code?: XmlCodeNode[]
}

function buildCodeNodes(codes: QdpxCode[]): XmlCodeNode[] {
  const byParent = new Map<string | null, QdpxCode[]>()
  for (const c of codes) {
    const key = c.parentGuid ?? null
    if (!byParent.has(key)) byParent.set(key, [])
    byParent.get(key)!.push(c)
  }
  const build = (parentGuid: string | null): XmlCodeNode[] =>
    (byParent.get(parentGuid) ?? []).map((c) => {
      const node: XmlCodeNode = {
        '@_guid': c.guid,
        '@_name': c.name,
        '@_isCodable': c.isCodable === false ? 'false' : 'true'
      }
      if (c.color) node['@_color'] = c.color
      if (c.description) node.Description = c.description
      if (c.noteGuids?.length) node.NoteRef = c.noteGuids.map((guid) => ({ '@_targetGUID': guid }))
      const children = build(c.guid)
      if (children.length > 0) node.Code = children
      return node
    })
  return build(null)
}

export function buildQde(project: QdpxProject): string {
  const obj = {
    Project: {
      '@_xmlns': QDPX_NAMESPACE,
      '@_name': project.name,
      '@_origin': APP_ORIGIN,
      '@_modifiedDateTime': nowIso(),
      Users: {
        User: (project.users.length > 0
          ? project.users
          : [{ guid: '00000000-0000-0000-0000-000000000001', name: 'LivreAnalise' }]
        ).map((u) => ({ '@_guid': u.guid, '@_name': u.name }))
      },
      ...(project.codes.length > 0
        ? {
            CodeBook: {
              Codes: { Code: buildCodeNodes(project.codes) }
            }
          }
        : {}),
      ...(project.documents.length > 0 || (project.pdfSources ?? []).length > 0
        ? {
            Sources: {
              ...((project.pdfSources ?? []).length > 0
                ? { PDFSource: (project.pdfSources ?? []).map(pdfSourceNode) }
                : {}),
              TextSource: project.documents.map((doc) => ({
                '@_guid': doc.guid,
                '@_name': doc.name,
                '@_plainTextPath': `internal://${doc.guid}.txt`,
                ...(doc.selections.length > 0
                  ? { PlainTextSelection: doc.selections.map(plainTextSelectionNode) }
                  : {}),
                ...((doc.noteGuids ?? []).length > 0
                  ? {
                      NoteRef: (doc.noteGuids ?? []).map((guid) => ({
                        '@_targetGUID': guid
                      }))
                    }
                  : {})
              }))
            }
          }
        : {}),
      // Ordem do XSD: Notes entre Sources e Sets.
      ...((project.notes ?? []).length > 0
        ? {
            Notes: {
              Note: (project.notes ?? []).map((note) => ({
                '@_guid': note.guid,
                ...(note.name ? { '@_name': note.name } : {}),
                ...(note.description ? { Description: note.description } : {}),
                PlainTextContent: note.plainText
              }))
            }
          }
        : {}),
      ...(project.groups.length > 0
        ? {
            Sets: {
              Set: project.groups.map((g) => ({
                '@_guid': g.guid,
                '@_name': g.name,
                ...(g.description ? { Description: g.description } : {}),
                ...(g.memberCodeGuids.length > 0
                  ? {
                      MemberCode: g.memberCodeGuids.map((guid) => ({
                        '@_targetGUID': guid
                      }))
                    }
                  : {})
              }))
            }
          }
        : {}),
      ...((project.projectNoteGuids ?? []).length > 0
        ? {
            NoteRef: (project.projectNoteGuids ?? []).map((guid) => ({
              '@_targetGUID': guid
            }))
          }
        : {})
    }
  }

  const builder = new XMLBuilder({
    attributeNamePrefix: '@_',
    ignoreAttributes: false,
    format: true,
    suppressEmptyNode: true,
    suppressBooleanAttributes: false
  })
  return `<?xml version="1.0" encoding="utf-8"?>\n${builder.build(obj)}`
}

function asArray<T>(value: T | T[] | undefined): T[] {
  if (value === undefined || value === null) return []
  return Array.isArray(value) ? value : [value]
}

export interface ParseResult extends ParsedQdpx {
  sourcePaths: Map<string, string>
}

export function parseQde(xml: string): ParseResult {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    // Sem isso, '0123' vira número 123 e descrições/nomes numéricos se perdem
    // (o código só aceita string; posições já usam Number() explícito).
    parseTagValue: false,
    isArray: (name) => ARRAY_ELEMENTS.has(name)
  })
  const parsed = parser.parse(xml)
  const project = parsed.Project
  if (!project) {
    throw new Error('Arquivo QDPX inválido: elemento Project ausente')
  }

  const skipped: string[] = []
  const sourcePaths = new Map<string, string>()

  const users: QdpxUser[] = asArray<any>(project.Users?.User).map((u) => ({
    guid: u['@_guid'],
    name: u['@_name'] ?? ''
  }))

  const codes: QdpxCode[] = []
  const walkCodes = (node: any, parentGuid: string | null): void => {
    const guid = node['@_guid']
    codes.push({
      guid,
      name: node['@_name'] ?? 'Sem nome',
      color: node['@_color'],
      description: typeof node.Description === 'string' ? node.Description : null,
      noteGuids: asArray<any>(node.NoteRef).map((ref) => ref['@_targetGUID']).filter(Boolean),
      parentGuid,
      isCodable: node['@_isCodable'] !== 'false' && node['@_isCodable'] !== '0'
    })
    for (const child of asArray<any>(node.Code)) walkCodes(child, guid)
  }
  for (const node of asArray<any>(project.CodeBook?.Codes?.Code)) {
    walkCodes(node, null)
  }

  const groups: QdpxSet[] = asArray<any>(project.Sets?.Set).map((set) => ({
    guid: set['@_guid'],
    name: set['@_name'] ?? 'Grupo',
    description: typeof set.Description === 'string' ? set.Description : null,
    memberCodeGuids: asArray<any>(set.MemberCode)
      .map((m) => m['@_targetGUID'])
      .filter(Boolean)
  }))
  for (const set of asArray<any>(project.Sets?.Set)) {
    if (asArray<any>(set.MemberNote).length) skipped.push(`Vínculos de notas do grupo "${set['@_name'] ?? 'Grupo'}" não foram importados como memo.`)
  }

  const documents: QdpxDocument[] = asArray<any>(project.Sources?.TextSource).map(
    (source) => {
      const guid = source['@_guid']
      const plainTextPath: string | undefined = source['@_plainTextPath']
      if (plainTextPath) sourcePaths.set(guid, plainTextPath)
      const inline =
        typeof source.PlainTextContent === 'string'
          ? source.PlainTextContent
          : ''
      const selections: QdpxSelection[] = asArray<any>(
        source.PlainTextSelection
      ).map((sel) => ({
        guid: sel['@_guid'],
        startPosition: Number(sel['@_startPosition']),
        endPosition: Number(sel['@_endPosition']),
        codeGuids: asArray<any>(sel.Coding)
          .map((coding) => coding.CodeRef?.['@_targetGUID'])
          .filter(Boolean),
        noteGuids: asArray<any>(sel.NoteRef)
          .map((ref) => ref['@_targetGUID'])
          .filter(Boolean)
      }))
      return {
        guid,
        name: source['@_name'] ?? 'Documento',
        plainText: inline,
        selections,
        noteGuids: asArray<any>(source.NoteRef)
          .map((ref: any) => ref['@_targetGUID'])
          .filter(Boolean)
      }
    }
  )

  const parseSelections = (node: any): QdpxSelection[] =>
    asArray<any>(node?.PlainTextSelection).map((sel) => ({
      guid: sel['@_guid'],
      name: typeof sel['@_name'] === 'string' ? sel['@_name'] : null,
      startPosition: Number(sel['@_startPosition']),
      endPosition: Number(sel['@_endPosition']),
      codeGuids: asArray<any>(sel.Coding)
        .map((coding) => coding.CodeRef?.['@_targetGUID'])
        .filter(Boolean),
      noteGuids: asArray<any>(sel.NoteRef)
        .map((ref) => ref['@_targetGUID'])
        .filter(Boolean)
    }))

  // O texto da representação e os bytes do PDF vêm dos arquivos do .qdpx,
  // que o deserialize lê pelas chaves guardadas aqui.
  const pdfSources: QdpxPdfSource[] = asArray<any>(project.Sources?.PDFSource).map((source) => {
    const guid = source['@_guid']
    if (source['@_path']) sourcePaths.set(`pdf:${guid}`, source['@_path'])
    const rep = source.Representation
    const repGuid = rep?.['@_guid'] ?? uuid()
    if (rep?.['@_plainTextPath']) sourcePaths.set(`pdfrep:${guid}`, rep['@_plainTextPath'])
    return {
      guid,
      name: source['@_name'] ?? 'Documento',
      data: null,
      representation: {
        guid: repGuid,
        plainText: typeof rep?.PlainTextContent === 'string' ? rep.PlainTextContent : '',
        selections: parseSelections(rep)
      },
      areas: asArray<any>(source.PDFSelection).map((a) => ({
        guid: a['@_guid'],
        name: typeof a['@_name'] === 'string' ? a['@_name'] : null,
        page: Number(a['@_page']),
        firstX: Number(a['@_firstX']),
        firstY: Number(a['@_firstY']),
        secondX: Number(a['@_secondX']),
        secondY: Number(a['@_secondY']),
        codeGuids: asArray<any>(a.Coding)
          .map((coding) => coding.CodeRef?.['@_targetGUID'])
          .filter(Boolean),
        noteGuids: asArray<any>(a.NoteRef)
          .map((ref) => ref['@_targetGUID'])
          .filter(Boolean)
      })),
      noteGuids: asArray<any>(source.NoteRef)
        .map((ref: any) => ref['@_targetGUID'])
        .filter(Boolean)
    }
  })

  let memosRtf = 0
  const notes: QdpxNote[] = asArray<any>(project.Notes?.Note).map((note) => {
    const guid = note['@_guid']
    // So texto puro, igual aos documentos. O richTextPath aponta para um RTF:
    // lido como string ele entrega a marcacao crua ("{\\rtf1\\ansi...") como se
    // fosse o texto da pessoa. Melhor avisar que o memo nao veio do que mostrar
    // lixo no lugar dele.
    const plainTextPath: string | undefined = note['@_plainTextPath']
    if (plainTextPath) sourcePaths.set(`note:${guid}`, plainTextPath)
    else if (note['@_richTextPath']) memosRtf += 1
    return {
      guid,
      name: note['@_name'] ?? null,
      plainText: typeof note.PlainTextContent === 'string' ? note.PlainTextContent : '',
      description: typeof note.Description === 'string' ? note.Description : null
    }
  })

  // Uma linha por memo poluía a lista de ignorados: um .qdpx com 30 memos RTF
  // produzia 30 linhas idênticas.
  if (memosRtf > 0) {
    skipped.push(
      memosRtf === 1
        ? 'Memo em RTF (conteúdo não importado)'
        : `Memos em RTF: ${memosRtf} (conteúdo não importado)`
    )
  }

  const projectNoteGuids: string[] = asArray<any>(project.NoteRef)
    .map((ref: any) => ref['@_targetGUID'])
    .filter(Boolean)

  for (const key of ['Links', 'Cases', 'Variables', 'Graphs']) {
    if (project[key]) skipped.push(key)
  }
  for (const key of ['AudioSource', 'VideoSource', 'PictureSource']) {
    if (project.Sources?.[key]) skipped.push(key)
  }

  return {
    project: { name: project['@_name'] ?? 'Projeto', users, codes, groups, documents, pdfSources, notes, projectNoteGuids },
    skipped,
    sourcePaths
  }
}
