import type { FormEvent, KeyboardEvent, ReactNode, Ref } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import InputAdornment from '@mui/material/InputAdornment'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import BarcodeIcon from '@mui/icons-material/BarcodeReader'
import CameraAltIcon from '@mui/icons-material/CameraAlt'
import CheckIcon from '@mui/icons-material/CheckRounded'
import WarningIcon from '@mui/icons-material/WarningAmberRounded'
import type { TipoDestello } from '../hooks/useDestelloEscaneo'

/** Piezas visuales compartidas por las pantallas de carga con escáner (Ventas, Compras). */

interface CampoEscaneoProps {
  inputRef: Ref<HTMLInputElement>
  value: string
  onChange: (valor: string) => void
  onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void
  /** Enter / tecla "Ir" del celular (submit del form que envuelve el campo). */
  onEnviar: () => void
  destello: TipoDestello | null
  camaraAbierta: boolean
  onAlternarCamara: () => void
  placeholder?: string
}

/** Cuadro grande de escaneo: se pinta de verde o naranja un instante según el resultado. */
export function CampoEscaneo({
  inputRef,
  value,
  onChange,
  onKeyDown,
  onEnviar,
  destello,
  camaraAbierta,
  onAlternarCamara,
  placeholder = 'Escaneá un producto o escribí el código…',
}: CampoEscaneoProps) {
  const color = destello === 'ok' ? '#16A34A' : destello === 'error' ? '#EA580C' : null
  return (
    <Box
      component="form"
      onSubmit={(e: FormEvent) => {
        // Algunos teclados de celular no mandan un Enter "de verdad" al JavaScript con la tecla
        // "Ir" — en cambio disparan el submit nativo del form que envuelve el campo. Envolverlo
        // en un <form> de verdad hace que funcione en todos los celulares.
        e.preventDefault()
        onEnviar()
      }}
    >
      <TextField
        inputRef={inputRef}
        placeholder={placeholder}
        fullWidth
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        sx={{
          '& .MuiOutlinedInput-root': {
            height: 64,
            fontSize: '1.25rem',
            fontWeight: 600,
            borderRadius: '14px',
            bgcolor: destello === 'ok' ? '#F0FDF4' : destello === 'error' ? '#FFF7ED' : '#F8FAFF',
            boxShadow: color ? `0 0 0 5px ${color}33` : 'none',
            transition: 'background-color .15s, box-shadow .15s',
            '& .MuiOutlinedInput-notchedOutline': { borderWidth: 2, borderColor: color ?? '#C9D6FF' },
            '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: color ?? 'primary.main' },
          },
          '& input::placeholder': { fontWeight: 500, fontSize: '1.1rem' },
        }}
        slotProps={{
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <BarcodeIcon color="primary" sx={{ fontSize: 30 }} />
              </InputAdornment>
            ),
            endAdornment: (
              <InputAdornment position="end">
                <IconButton
                  title={camaraAbierta ? 'Cerrar cámara' : 'Escanear con la cámara'}
                  aria-label={camaraAbierta ? 'Cerrar cámara' : 'Escanear con la cámara'}
                  color={camaraAbierta ? 'primary' : 'default'}
                  onClick={onAlternarCamara}
                  sx={{ border: 1, borderColor: 'divider', borderRadius: '12px', width: 46, height: 46 }}
                >
                  <CameraAltIcon />
                </IconButton>
              </InputAdornment>
            ),
          },
          htmlInput: { enterKeyHint: 'go', 'aria-label': 'Escanear código de barras' },
        }}
      />
    </Box>
  )
}

/** Mensaje corto debajo del escáner: verde (agregado) o naranja (error). */
export function Mensaje({ tipo, children }: { tipo: 'ok' | 'error'; children: ReactNode }) {
  return (
    <Stack
      direction="row"
      role="status"
      sx={{
        alignItems: 'center',
        gap: 1,
        px: 1.5,
        py: 0.75,
        borderRadius: '10px',
        fontWeight: 600,
        fontSize: '0.9rem',
        bgcolor: tipo === 'ok' ? '#DCFCE7' : '#FFEDD5',
        color: tipo === 'ok' ? '#166534' : '#9A3412',
      }}
    >
      {tipo === 'ok' ? <CheckIcon fontSize="small" /> : <WarningIcon fontSize="small" />}
      {children}
    </Stack>
  )
}

/**
 * Barra fija abajo de la pantalla, SOLO en celular/tablet (en pantallas anchas el total ya está
 * fijo a la derecha): total + botón principal siempre a mano sin bajar hasta el final. Si todavía
 * no se puede registrar, el botón muestra qué falta y al tocarlo lleva al panel de cobro.
 */
export function BarraTotalCelular({
  total,
  textoBoton,
  habilitado,
  onClick,
  variante,
}: {
  total: string
  textoBoton: string
  habilitado: boolean
  onClick: () => void
  variante: 'venta' | 'credito' | 'compra'
}) {
  const fondo = variante === 'venta' ? '#0B1B3F' : variante === 'credito' ? '#7C2D12' : '#FFFFFF'
  const oscuro = variante !== 'compra'
  return (
    <Box
      sx={{
        position: 'fixed',
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: (t) => t.zIndex.appBar,
        display: { xs: 'flex', lg: 'none' },
        alignItems: 'center',
        gap: 1.5,
        px: 2,
        pt: 1.25,
        pb: 'calc(10px + env(safe-area-inset-bottom))',
        bgcolor: fondo,
        color: oscuro ? '#fff' : 'text.primary',
        borderTop: oscuro ? 0 : 1,
        borderColor: 'divider',
        boxShadow: '0 -6px 20px rgba(15, 23, 42, 0.15)',
      }}
    >
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.06em', opacity: 0.75 }}>TOTAL</Typography>
        <Typography sx={{ fontWeight: 800, fontSize: '1.35rem', lineHeight: 1.1, whiteSpace: 'nowrap' }}>{total}</Typography>
      </Box>
      <Button
        variant="contained"
        color={variante === 'venta' ? 'success' : variante === 'credito' ? 'warning' : 'primary'}
        onClick={onClick}
        startIcon={habilitado ? <CheckIcon /> : undefined}
        sx={{
          flex: 1,
          minHeight: 50,
          fontWeight: 800,
          fontSize: '1rem',
          borderRadius: '12px',
          ...(habilitado
            ? {}
            : {
                bgcolor: oscuro ? 'rgba(255,255,255,0.14)' : '#E3E8F2',
                color: oscuro ? 'rgba(255,255,255,0.85)' : 'text.secondary',
                boxShadow: 'none',
                '&:hover': { bgcolor: oscuro ? 'rgba(255,255,255,0.2)' : '#D7DEEB' },
              }),
        }}
      >
        {textoBoton}
      </Button>
    </Box>
  )
}

/** Título chico en mayúsculas de una sección (ej. "FORMA DE PAGO"). */
export function Etiqueta({ children }: { children: ReactNode }) {
  return (
    <Typography
      variant="overline"
      sx={{ display: 'block', color: 'text.secondary', fontWeight: 700, lineHeight: 1.6, mb: 1 }}
    >
      {children}
    </Typography>
  )
}

/** Fila "etiqueta ......... valor" de la tarjeta del total. */
export function FilaTotal({ etiqueta, valor, color = '#C7D2EA' }: { etiqueta: string; valor: string; color?: string }) {
  return (
    <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 0.5, color, fontSize: '0.9rem' }}>
      <span>{etiqueta}</span>
      <span>{valor}</span>
    </Stack>
  )
}
