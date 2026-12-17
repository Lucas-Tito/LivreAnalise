import { APP_VERSION } from '@shared/version'

export const QDPX_NAMESPACE = 'urn:QDA-XML:project:1.0'
export const QDE_FILENAME = 'project.qde'
export const SOURCES_DIR = 'Sources'
export const APP_ORIGIN = `LivreAnalise ${APP_VERSION}`

/**
 * Descrição do Set que é uma pasta de documentos do LivreAnalise. O REFI-QDA
 * não tem pasta: ela sai como grupo de documentos (Set com MemberSource), que
 * é o que o ATLAS.ti mostra, e esta marca diz na volta que era pasta.
 */
export const FOLDER_SET_DESCRIPTION = 'Pasta de documentos do LivreAnalise'

export function nowIso(): string {
  return new Date().toISOString()
}
