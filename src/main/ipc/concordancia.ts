import { dialog, ipcMain } from 'electron'
import { basename, resolve } from 'path'
import { IPC, type ComparacaoComOutro } from '@shared/ipc'
import { getActivePath, hasActiveProject } from '../db'
import { compararComArquivo } from '../services/concordancia'

export function registerConcordanciaHandlers(): void {
  ipcMain.handle(
    IPC.concordancia.comparar,
    async (_e, caminhoDado?: string): Promise<ComparacaoComOutro | null> => {
      if (!hasActiveProject()) throw new Error('Nenhum projeto aberto')
      let caminho = caminhoDado
      if (!caminho) {
        const escolha = await dialog.showOpenDialog({
          title: 'Comparar com outro codificador',
          buttonLabel: 'Comparar',
          properties: ['openFile'],
          filters: [
            { name: 'Projeto LivreAnalise ou QDPX', extensions: ['liva', 'qdpx'] },
            { name: 'Projeto LivreAnalise', extensions: ['liva'] },
            { name: 'REFI-QDA Project', extensions: ['qdpx'] }
          ]
        })
        if (escolha.canceled || escolha.filePaths.length === 0) return null
        caminho = escolha.filePaths[0]
      }
      const aberto = getActivePath()
      if (aberto && resolve(aberto) === resolve(caminho)) {
        throw new Error(
          'Esse é o próprio projeto aberto. Escolha a cópia em que o outro codificador trabalhou.'
        )
      }
      const resultado = await compararComArquivo(caminho)
      return { caminho, arquivo: basename(caminho), resultado }
    }
  )
}
