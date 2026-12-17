import { unidadesDosTrechos } from '@shared/vocabulario/texto'
import type { OrigemVocabulario, UnidadeDeTexto } from '@shared/vocabulario/tipos'
import { getDocument, listAllCodings, listDocuments } from '../db/repositories'

/**
 * Junta do projeto aberto o texto que a análise vai ler: o texto de cada
 * documento (no PDF, o texto extraído que já fica guardado) ou só os trechos
 * marcados com os códigos escolhidos.
 */
export function juntarTexto(origem: OrigemVocabulario): UnidadeDeTexto[] {
  const documentos = listDocuments()
    .map((d) => getDocument(d.id))
    .filter((d): d is NonNullable<typeof d> => d !== null)

  if (origem.tipo === 'documentos') {
    return documentos.map((d) => ({ documentoId: d.id, documentoNome: d.name, texto: d.plainText }))
  }

  const codeIds = new Set(origem.codeIds)
  if (codeIds.size === 0) return []
  const codings = listAllCodings()
  return documentos.flatMap((d) => unidadesDosTrechos(d, codings, codeIds))
}
