import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc'
import type { PedidoVocabulario, ResultadoVocabulario } from '@shared/vocabulario/tipos'
import { hasActiveProject } from '../db'
import { juntarTexto } from '../vocabulario/corpus'
import criarWorker from '../vocabulario/worker?nodeWorker'

type Resposta = { ok: true; resultado: ResultadoVocabulario } | { ok: false; erro: string }

/**
 * O texto é lido do banco aqui (é rápido, e o banco é deste processo) e as
 * contas vão para uma thread própria, uma por pedido.
 */
function rodarNoWorker(pedido: PedidoVocabulario): Promise<ResultadoVocabulario> {
  const unidades = juntarTexto(pedido.origem)
  return new Promise((resolve, reject) => {
    const worker = criarWorker({
      workerData: { unidades, preparo: pedido.preparo, analise: pedido.analise }
    })
    let respondeu = false
    worker.once('message', (resposta: Resposta) => {
      respondeu = true
      if (resposta.ok) resolve(resposta.resultado)
      else reject(new Error(resposta.erro))
      void worker.terminate()
    })
    worker.once('error', (erro) => {
      respondeu = true
      reject(erro)
    })
    worker.once('exit', (codigo) => {
      if (!respondeu) reject(new Error(`A análise parou sem resposta (código ${codigo}).`))
    })
  })
}

export function registerVocabularioHandlers(): void {
  ipcMain.handle(
    IPC.vocabulario.analisar,
    async (_e, pedido: PedidoVocabulario): Promise<ResultadoVocabulario> => {
      if (!hasActiveProject()) throw new Error('Nenhum projeto aberto')
      return rodarNoWorker(pedido)
    }
  )
}
