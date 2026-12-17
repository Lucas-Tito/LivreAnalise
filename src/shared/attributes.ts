import type {
  AttributeType,
  DocumentAttribute,
  DocumentAttributeValue,
  DocumentFolder,
  DocumentRecord
} from './types'

export const ATTRIBUTE_TYPES: AttributeType[] = ['text', 'number', 'date', 'list']

export const ATTRIBUTE_TYPE_LABEL: Record<AttributeType, string> = {
  text: 'Texto',
  number: 'Número',
  date: 'Data',
  list: 'Lista de opções'
}

export function isAttributeType(value: unknown): value is AttributeType {
  return typeof value === 'string' && (ATTRIBUTE_TYPES as string[]).includes(value)
}

/** Opções de uma lista: sem espaço nas pontas, sem vazias e sem repetidas. */
export function cleanOptions(options: readonly string[] | null | undefined): string[] {
  const vistas = new Set<string>()
  const limpas: string[] = []
  for (const bruta of options ?? []) {
    const opcao = String(bruta).trim()
    const chave = opcao.toLocaleLowerCase('pt-BR')
    if (!opcao || vistas.has(chave)) continue
    vistas.add(chave)
    limpas.push(opcao)
  }
  return limpas
}

function dataValida(ano: number, mes: number, dia: number): boolean {
  if (mes < 1 || mes > 12 || dia < 1) return false
  const d = new Date(Date.UTC(ano, mes - 1, dia))
  return d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia
}

function doisDigitos(n: number): string {
  return String(n).padStart(2, '0')
}

/**
 * O valor como ele é guardado, ou null quando ele não cabe na característica.
 * Texto vazio também é null: apagar o campo é tirar o valor.
 *
 * - número: aceita vírgula decimal ("34,5") e guarda com ponto;
 * - data: aceita AAAA-MM-DD (o que o campo de data devolve) e DD/MM/AAAA;
 *   guarda AAAA-MM-DD, que ordena e é o DateValue do REFI-QDA;
 * - lista: só uma das opções, sem diferença de maiúscula, guardada como a opção.
 */
export function normalizeAttributeValue(
  type: AttributeType,
  options: readonly string[],
  raw: string | null | undefined
): string | null {
  const valor = (raw ?? '').trim()
  if (!valor) return null
  switch (type) {
    case 'text':
      return valor
    case 'number': {
      const semMilhar = /^-?\d{1,3}(\.\d{3})+,\d+$/.test(valor) ? valor.replace(/\./g, '') : valor
      const texto = semMilhar.replace(',', '.')
      if (!/^-?(\d+\.?\d*|\.\d+)$/.test(texto)) return null
      const n = Number(texto)
      return Number.isFinite(n) ? String(n) : null
    }
    case 'date': {
      let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(valor)
      if (m) {
        const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])]
        return dataValida(ano, mes, dia) ? `${ano}-${doisDigitos(mes)}-${doisDigitos(dia)}` : null
      }
      m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(valor)
      if (m) {
        const [dia, mes, ano] = [Number(m[1]), Number(m[2]), Number(m[3])]
        return dataValida(ano, mes, dia) ? `${ano}-${doisDigitos(mes)}-${doisDigitos(dia)}` : null
      }
      return null
    }
    case 'list': {
      const chave = valor.toLocaleLowerCase('pt-BR')
      return options.find((o) => o.toLocaleLowerCase('pt-BR') === chave) ?? null
    }
  }
}

/** O valor guardado como a pessoa lê: data em DD/MM/AAAA, número com vírgula. */
export function formatAttributeValue(type: AttributeType, value: string): string {
  if (type === 'date') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
    return m ? `${m[3]}/${m[2]}/${m[1]}` : value
  }
  if (type === 'number') return value.replace('.', ',')
  return value
}

/** "Gênero: Feminino" por linha, na ordem das características; vazio sem valor. */
export function describeDocumentAttributes(
  attributes: readonly DocumentAttribute[],
  values: readonly DocumentAttributeValue[],
  documentId: number
): Array<{ name: string; value: string }> {
  const doDocumento = new Map(
    values.filter((v) => v.documentId === documentId).map((v) => [v.attributeId, v.value])
  )
  const linhas: Array<{ name: string; value: string }> = []
  for (const a of attributes) {
    const valor = doDocumento.get(a.id)
    if (valor != null) linhas.push({ name: a.name, value: formatAttributeValue(a.type, valor) })
  }
  return linhas
}

// ---------- Pastas ----------

export interface FolderNode {
  folder: DocumentFolder
  children: FolderNode[]
  documents: DocumentRecord[]
}

export interface FolderTree {
  folders: FolderNode[]
  /** Documentos fora de qualquer pasta. */
  loose: DocumentRecord[]
}

function porOrdem(a: DocumentFolder, b: DocumentFolder): number {
  return a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'pt-BR')
}

/**
 * Árvore de pastas com os documentos de cada uma. Documento numa pasta que
 * não existe (não deveria acontecer: a exclusão da pasta solta os documentos)
 * aparece fora das pastas em vez de sumir da lista.
 */
export function buildFolderTree(
  folders: readonly DocumentFolder[],
  documents: readonly DocumentRecord[]
): FolderTree {
  const nos = new Map<number, FolderNode>()
  for (const f of [...folders].sort(porOrdem)) nos.set(f.id, { folder: f, children: [], documents: [] })
  const raiz: FolderNode[] = []
  for (const no of nos.values()) {
    const pai = no.folder.parentId != null ? nos.get(no.folder.parentId) : undefined
    if (pai) pai.children.push(no)
    else raiz.push(no)
  }
  const loose: DocumentRecord[] = []
  for (const doc of documents) {
    const no = doc.folderId != null ? nos.get(doc.folderId) : undefined
    if (no) no.documents.push(doc)
    else loose.push(doc)
  }
  return { folders: raiz, loose }
}

/** A pasta e todas as que estão dentro dela, em qualquer nível. */
export function folderSubtreeIds(folders: readonly DocumentFolder[], id: number): Set<number> {
  const ids = new Set<number>([id])
  let cresceu = true
  while (cresceu) {
    cresceu = false
    for (const f of folders) {
      if (f.parentId != null && ids.has(f.parentId) && !ids.has(f.id)) {
        ids.add(f.id)
        cresceu = true
      }
    }
  }
  return ids
}

/** "Entrevistas / 2024": o caminho da pasta desde a raiz. */
export function folderPath(folders: readonly DocumentFolder[], id: number): string[] {
  const porId = new Map(folders.map((f) => [f.id, f]))
  const nomes: string[] = []
  const vistos = new Set<number>()
  let atual = porId.get(id)
  while (atual && !vistos.has(atual.id)) {
    vistos.add(atual.id)
    nomes.unshift(atual.name)
    atual = atual.parentId != null ? porId.get(atual.parentId) : undefined
  }
  return nomes
}
