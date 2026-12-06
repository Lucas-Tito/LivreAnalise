import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from 'fs'
import { join, resolve, sep } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Arquivos de que o pdf.js precisa em tempo de execução e que não entram pelo
// import: fontes padrão (texto de fonte não embutida), cmaps (texto em CJK e
// PDFs antigos), wasm (imagens JPEG 2000 e JBIG2, comuns em digitalizados) e
// perfis de cor. Servidos em pdfjs/ no dev e copiados para lá no build.
const PDFJS_DIRS = ['standard_fonts', 'cmaps', 'wasm', 'iccs']

function pdfjsAssets(): Plugin {
  const root = resolve('node_modules/pdfjs-dist')
  return {
    name: 'livreanalise-pdfjs-assets',
    configureServer(server) {
      server.middlewares.use('/pdfjs', (req, res, next) => {
        const rel = decodeURIComponent((req.url ?? '').split('?')[0]).replace(/^\/+/, '')
        const file = resolve(root, rel)
        const dir = rel.split('/')[0]
        if (!PDFJS_DIRS.includes(dir) || !file.startsWith(root + sep) || !existsSync(file)) {
          return next()
        }
        if (file.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm')
        createReadStream(file).pipe(res)
      })
    },
    generateBundle() {
      for (const dir of PDFJS_DIRS) {
        for (const name of readdirSync(join(root, dir))) {
          const file = join(root, dir, name)
          if (!statSync(file).isFile()) continue
          this.emitFile({ type: 'asset', fileName: `pdfjs/${dir}/${name}`, source: readFileSync(file) })
        }
      }
    }
  }
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: {
        '@shared': resolve('src/shared')
      }
    },
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/main/index.ts')
        }
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: {
        '@shared': resolve('src/shared')
      }
    },
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/preload/index.ts')
        }
      }
    }
  },
  renderer: {
    root: 'src/renderer',
    resolve: {
      alias: {
        '@': resolve('src/renderer/src'),
        '@shared': resolve('src/shared')
      }
    },
    plugins: [react(), pdfjsAssets()],
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/renderer/index.html')
        }
      }
    }
  }
})
