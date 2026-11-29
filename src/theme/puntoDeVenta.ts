import { keyframes } from '@mui/material/styles'
import type { Theme } from '@mui/material/styles'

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

/**
 * `sx` de la tabla del carrito (Ventas/Compras). En pantalla ancha es una tabla normal; en el
 * celular cada renglón pasa a ser una tarjetita sin encabezado: arriba el artículo y el botón de
 * quitar, abajo cantidad · precio · subtotal (y lote/vencimiento si corresponde) — así no hay que
 * deslizar la tabla de costado. Las celdas se identifican por clase: c-art, c-cant, c-precio,
 * c-lote, c-sub, c-del y c-vacio (el mensaje de carrito vacío).
 */
export function tablaCarritoSx(minWidth: number, conLote = false) {
  return (theme: Theme) => ({
    minWidth,
    [theme.breakpoints.down('sm')]: {
      minWidth: 0,
      '& thead': { display: 'none' },
      '& tbody': { display: 'block' },
      '& tbody tr': {
        display: 'grid',
        gridTemplateColumns: 'auto minmax(0, 1fr) auto',
        gridTemplateAreas: conLote
          ? '"art art del" "cant precio sub" "lote lote lote"'
          : '"art art del" "cant precio sub"',
        alignItems: 'center',
        columnGap: '8px',
        rowGap: '8px',
        padding: '12px 16px',
        borderBottom: '1px solid #EEF1F7',
      },
      '& tbody td': { display: 'block', border: 0, padding: 0, width: 'auto' },
      '& td.c-art': { gridArea: 'art' },
      '& td.c-del': { gridArea: 'del', textAlign: 'right' },
      '& td.c-cant': { gridArea: 'cant' },
      '& td.c-precio': { gridArea: 'precio', textAlign: 'left' },
      '& td.c-precio .MuiTextField-root': { width: '100%', maxWidth: 120 },
      '& td.c-sub': { gridArea: 'sub', textAlign: 'right' },
      '& td.c-lote': { gridArea: 'lote' },
      '& td.c-vacio': { gridColumn: '1 / -1', padding: '40px 0' },
    },
  })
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
