import { useCallback, useEffect, useState } from 'react'

export type TipoDestello = 'ok' | 'error'

/**
 * Respuesta visual al escanear: el cuadro de escaneo se pinta de verde (agregado) o naranja
 * (error) un instante y se apaga solo. `n` cambia en cada marca, así la animación vuelve a
 * arrancar aunque se repita el mismo resultado.
 */
export function useDestelloEscaneo() {
  const [destello, setDestello] = useState<{ tipo: TipoDestello; n: number } | null>(null)

  useEffect(() => {
    if (!destello) return
    const id = setTimeout(() => setDestello(null), 900)
    return () => clearTimeout(id)
  }, [destello])

  const marcar = useCallback((tipo: TipoDestello) => {
    setDestello((prev) => ({ tipo, n: (prev?.n ?? 0) + 1 }))
  }, [])

  return { destello: destello?.tipo ?? null, marcar }
}
