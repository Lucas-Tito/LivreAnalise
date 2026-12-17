import { type JSX, useEffect, useState } from 'react'
import { Loader2, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface Props {
  termo: string
  onTermo: (termo: string) => void
  placeholder: string
  rotuloDoBotao: string
  carregando: boolean
}

/** Campo da palavra buscada na árvore e nas associações; roda no Enter. */
export function CampoDeTermo({ termo, onTermo, placeholder, rotuloDoBotao, carregando }: Props): JSX.Element {
  const [texto, setTexto] = useState(termo)
  useEffect(() => setTexto(termo), [termo])

  return (
    <form
      className="flex items-center gap-2 border-b p-2"
      onSubmit={(e) => {
        e.preventDefault()
        onTermo(texto.trim())
      }}
    >
      <input
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder={placeholder}
        className="h-8 w-64 rounded-md border border-input bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      />
      <Button type="submit" size="sm" variant="secondary" disabled={!texto.trim() || carregando}>
        {carregando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
        {rotuloDoBotao}
      </Button>
    </form>
  )
}
