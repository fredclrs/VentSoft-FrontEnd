import type { FormEvent, KeyboardEvent, ReactNode, Ref } from 'react'
import Box from '@mui/material/Box'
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
