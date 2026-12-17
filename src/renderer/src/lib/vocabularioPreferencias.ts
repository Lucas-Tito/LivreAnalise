import { PALAVRAS_VAZIAS_PADRAO } from '@shared/vocabulario/palavrasVazias'
import { OPCOES_PADRAO } from '@shared/vocabulario/tipos'

// Preferências da tela de vocabulário, guardadas no aplicativo (valem para
// todos os projetos), como o tema: juntar formas, tirar palavras vazias e a
// lista de palavras vazias editada.

const CHAVE = 'livreanalise-vocabulario'

export interface PreferenciasDeVocabulario {
  reduzir: boolean
  removerVazias: boolean
  /** null: a lista padrão do Snowball. */
  palavrasVazias: string[] | null
}

export function lerPreferencias(): PreferenciasDeVocabulario {
  const padrao: PreferenciasDeVocabulario = {
    reduzir: OPCOES_PADRAO.reduzir,
    removerVazias: OPCOES_PADRAO.removerVazias,
    palavrasVazias: null
  }
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE) ?? 'null') as Partial<PreferenciasDeVocabulario> | null
    if (!salvo || typeof salvo !== 'object') return padrao
    return {
      reduzir: typeof salvo.reduzir === 'boolean' ? salvo.reduzir : padrao.reduzir,
      removerVazias: typeof salvo.removerVazias === 'boolean' ? salvo.removerVazias : padrao.removerVazias,
      palavrasVazias: Array.isArray(salvo.palavrasVazias)
        ? salvo.palavrasVazias.filter((p): p is string => typeof p === 'string')
        : null
    }
  } catch {
    return padrao
  }
}

export function salvarPreferencias(preferencias: PreferenciasDeVocabulario): void {
  localStorage.setItem(CHAVE, JSON.stringify(preferencias))
}

export function palavrasVaziasEmUso(preferencias: PreferenciasDeVocabulario): string[] {
  return preferencias.palavrasVazias ?? [...PALAVRAS_VAZIAS_PADRAO]
}
