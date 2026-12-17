import { dialog, ipcMain } from 'electron'
import { writeFileSync } from 'fs'
import { IPC } from '@shared/ipc'
import { SAVE_DIALOG_PROPERTIES } from './saveDialog'

// O CSV das tabelas de análise é montado no renderer (é o que está na tela);
// aqui só se pergunta onde salvar e grava.
export function registerAnalysisHandlers(): void {
  ipcMain.handle(
    IPC.analysis.saveCsv,
    async (_e, defaultName: string, content: string): Promise<string | null> => {
      const result = await dialog.showSaveDialog({
        title: 'Exportar tabela',
        defaultPath: defaultName,
        filters: [{ name: 'CSV', extensions: ['csv'] }],
        properties: SAVE_DIALOG_PROPERTIES
      })
      if (result.canceled || !result.filePath) return null
      writeFileSync(result.filePath, content, 'utf-8')
      return result.filePath
    }
  )
}
