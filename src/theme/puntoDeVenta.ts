import { keyframes } from '@mui/material/styles'

/**
 * Estilos compartidos por las pantallas de carga con escáner (Ventas, Compras): tarjetas blancas,
 * resaltado del renglón recién agregado y campos numéricos sin flechitas.
 */

/** Tarjeta blanca con esquinas redondeadas y sombra suave. Usar en `sx` de un Paper outlined. */
export const tarjeta = {
  borderRadius: '16px',
  boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04), 0 6px 20px rgba(15, 23, 42, 0.05)',
}

// Resaltado verde del renglón recién agregado. Son dos animaciones iguales con distinto nombre:
// alternarlas hace que vuelva a arrancar aunque se escanee el mismo artículo varias veces seguidas.
const destelloA = keyframes`
  from { background-color: rgba(22, 163, 74, 0.22); }
  to { background-color: transparent; }
`
const destelloB = keyframes`
  from { background-color: rgba(22, 163, 74, 0.22); }
  to { background-color: transparent; }
`

/** `sx` para el renglón recién agregado; `n` es el contador que cambia en cada escaneo. */
export function resaltadoRenglon(n: number) {
  return { animation: `${n % 2 === 0 ? destelloA : destelloB} 1.6s ease-out` }
}

/** Sin las flechitas de subir/bajar en los campos numéricos de adentro (estorban; las cantidades
 * tienen sus propios botones − / +). Usar en el `sx` del contenedor de la pantalla. */
export const sinFlechitasNumericas = {
  '& input[type=number]': { MozAppearance: 'textfield' },
  '& input[type=number]::-webkit-outer-spin-button, & input[type=number]::-webkit-inner-spin-button': {
    WebkitAppearance: 'none',
    margin: 0,
  },
}
