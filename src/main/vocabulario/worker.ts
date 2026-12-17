// Thread separada para as análises de vocabulário: num material grande a
// preparação e as contagens levam segundos, e no main elas travariam toda a
// comunicação com a janela enquanto isso.
import { parentPort, workerData } from 'node:worker_threads'
import { analisar } from '@shared/vocabulario/analisar'
import type {
  AnaliseVocabulario,
  OpcoesDePreparo,
  UnidadeDeTexto
} from '@shared/vocabulario/tipos'

interface Entrada {
  unidades: UnidadeDeTexto[]
  preparo: OpcoesDePreparo
  analise: AnaliseVocabulario
}

const { unidades, preparo, analise } = workerData as Entrada
try {
  parentPort?.postMessage({ ok: true, resultado: analisar(unidades, preparo, analise) })
} catch (e) {
  parentPort?.postMessage({ ok: false, erro: e instanceof Error ? e.message : String(e) })
}
