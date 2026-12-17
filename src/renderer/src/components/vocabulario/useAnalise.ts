import { useEffect, useRef, useState } from 'react'
import { mensagemDeErro } from '@/lib/erros'
import type { PedidoVocabulario, ResultadoVocabulario } from '@shared/vocabulario/tipos'

interface Estado<T> {
  resultado: T | null
  carregando: boolean
  erro: string | null
}

/**
 * Roda a análise sempre que o pedido muda. A conta é feita numa thread do
 * main; se outro pedido sai antes de a resposta chegar, a resposta antiga é
 * jogada fora, para a tela não mostrar o resultado de uma escolha anterior.
 */
export function useAnalise<T extends ResultadoVocabulario>(pedido: PedidoVocabulario | null): Estado<T> {
  const [estado, setEstado] = useState<Estado<T>>({ resultado: null, carregando: false, erro: null })
  const ultimo = useRef(0)
  const chave = pedido ? JSON.stringify(pedido) : null

  useEffect(() => {
    const vez = ++ultimo.current
    if (!chave) {
      setEstado({ resultado: null, carregando: false, erro: null })
      return
    }
    setEstado((e) => ({ ...e, carregando: true, erro: null }))
    window.api.vocabulario
      .analisar(JSON.parse(chave) as PedidoVocabulario)
      .then((resultado) => {
        if (vez === ultimo.current) setEstado({ resultado: resultado as T, carregando: false, erro: null })
      })
      .catch((e: unknown) => {
        if (vez === ultimo.current) setEstado({ resultado: null, carregando: false, erro: mensagemDeErro(e) })
      })
  }, [chave])

  return estado
}
