import { describe, expect, it } from 'vitest'
import { extractPdf } from '../src/main/services/pdfExtract'
import { minimalPdf } from './helpers/minimalPdf'

describe('extractPdf', () => {
  it('extrai o texto de todas as páginas na ordem', async () => {
    const pdf = minimalPdf([['Primeira linha', 'Segunda linha'], ['Outra pagina']])
    const out = await extractPdf(pdf)
    expect(out.pageCount).toBe(2)
    expect(out.hasText).toBe(true)
    expect(out.text).toBe('Primeira linha\nSegunda linha\n\nOutra pagina')
  })

  it('não altera o buffer de quem chamou', async () => {
    const pdf = minimalPdf([['texto']])
    const copia = pdf.slice()
    await extractPdf(pdf)
    expect(pdf).toEqual(copia)
  })

  it('PDF sem camada de texto: importa, mas avisa que não tem texto', async () => {
    const out = await extractPdf(minimalPdf([[], []]))
    expect(out.pageCount).toBe(2)
    expect(out.hasText).toBe(false)
  })

  it('arquivo que não é PDF falha', async () => {
    await expect(extractPdf(new TextEncoder().encode('não sou pdf'))).rejects.toThrow()
  })
})
