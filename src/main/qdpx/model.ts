import type { PageArea } from '@shared/types'

export interface QdpxCode {
  guid: string
  name: string
  color?: string
  description?: string | null
  parentGuid: string | null
  isCodable?: boolean
  noteGuids?: string[]
}

export interface QdpxSelection {
  guid: string
  /** Nome da citação; no ATLAS.ti, o começo do trecho. */
  name?: string | null
  startPosition: number
  endPosition: number
  codeGuids: string[]
  noteGuids: string[]
}

export interface QdpxDocument {
  guid: string
  name: string
  plainText: string
  selections: QdpxSelection[]
  noteGuids: string[]
  /** Documento que é um PDF: o arquivo vai junto, e o texto é o extraído. */
  format?: 'txt' | 'pdf'
  file?: Uint8Array
  /** Citações por área de um PDF, já com o texto que cada retângulo cobre. */
  areas?: QdpxAreaQuote[]
}

export interface QdpxAreaQuote {
  area: PageArea
  /** Âncora de ordenação no texto: o primeiro caractere coberto, ou a página. */
  anchor: number
  codeGuids: string[]
  noteGuids: string[]
}

/**
 * Retângulo numa página do PDF (PDFSelection do REFI-QDA): página contada do
 * zero e coordenadas em pontos do PDF, a partir do canto inferior esquerdo.
 */
export interface QdpxPdfArea {
  guid: string
  name: string | null
  page: number
  firstX: number
  firstY: number
  secondX: number
  secondY: number
  codeGuids: string[]
  noteGuids: string[]
}

/**
 * PDFSource: o PDF original e a representação em texto dele, onde ficam as
 * seleções de texto. O ATLAS.ti grava cada citação de texto duas vezes, como
 * posição na representação e como retângulo com o mesmo guid; a citação que
 * atravessa páginas vira um retângulo por página (o formato não aceita mais
 * de uma), mas continua uma posição só na representação.
 */
export interface QdpxPdfSource {
  guid: string
  name: string
  /** Bytes do PDF; null quando o arquivo não veio no .qdpx. */
  data: Uint8Array | null
  representation: {
    guid: string
    /** Texto bruto como veio, inclusive com \r\n: as posições contam com ele. */
    plainText: string
    selections: QdpxSelection[]
  }
  areas: QdpxPdfArea[]
  noteGuids: string[]
}

export interface QdpxNote {
  guid: string
  name: string | null
  plainText: string
  description: string | null
}

export interface QdpxSet {
  guid: string
  name: string
  description?: string | null
  memberCodeGuids: string[]
}

export interface QdpxUser {
  guid: string
  name: string
}

export interface QdpxProject {
  name: string
  users: QdpxUser[]
  codes: QdpxCode[]
  groups: QdpxSet[]
  documents: QdpxDocument[]
  /** PDFs ainda no formato do .qdpx; a importação os converte em documentos. */
  pdfSources?: QdpxPdfSource[]
  notes: QdpxNote[]
  projectNoteGuids: string[]
}

export interface ParsedQdpx {
  project: QdpxProject
  skipped: string[]
  origin?: string
}
