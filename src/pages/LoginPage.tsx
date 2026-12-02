import { useState } from 'react'
import type { FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import InputAdornment from '@mui/material/InputAdornment'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import PersonIcon from '@mui/icons-material/PersonOutlineRounded'
import LockIcon from '@mui/icons-material/LockOutlined'
import VisibilityIcon from '@mui/icons-material/VisibilityOutlined'
import VisibilityOffIcon from '@mui/icons-material/VisibilityOffOutlined'
import BarcodeIcon from '@mui/icons-material/BarcodeReader'
import InventoryIcon from '@mui/icons-material/Inventory2Outlined'
import TrendingUpIcon from '@mui/icons-material/TrendingUpRounded'
import { useAuth } from '../auth/AuthContext'
import { getErrorMessage } from '../api/errors'
import { LogoVentSoft } from '../components/LogoVentSoft'

const BENEFICIOS = [
  { icono: BarcodeIcon, texto: 'Vendé rápido con el lector de códigos' },
  { icono: InventoryIcon, texto: 'Controlá el stock y lo que está por vencer' },
  { icono: TrendingUpIcon, texto: 'Mirá cuánto vendiste y cuánto ganaste' },
]

export function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [nombreUsuario, setNombreUsuario] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [mostrarContrasena, setMostrarContrasena] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const from = (location.state as { from?: Location })?.from?.pathname ?? '/'

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setLoading(true)
    try {
      // Un espacio de más al tipear (o al pegar) no debe impedir entrar.
      await login({ nombreUsuario: nombreUsuario.trim(), contrasena })
      navigate(from, { replace: true })
    } catch (err) {
      setError(getErrorMessage(err, 'Usuario o contraseña incorrectos.'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', bgcolor: 'background.default' }}>
      {/* Panel de marca (solo en pantallas anchas) */}
      <Box
        sx={{
          display: { xs: 'none', md: 'flex' },
          flex: '1 1 50%',
          flexDirection: 'column',
          justifyContent: 'space-between',
          p: 6,
          color: '#fff',
          background: 'linear-gradient(150deg, #0B1B3F 0%, #1E3A8A 65%, #1D4ED8 100%)',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {/* Círculos decorativos suaves */}
        <Box
          aria-hidden="true"
          sx={{
            position: 'absolute',
            width: 520,
            height: 520,
            borderRadius: '50%',
            right: -180,
            bottom: -200,
            background: 'radial-gradient(circle, rgba(59,130,246,0.35) 0%, rgba(59,130,246,0) 70%)',
          }}
        />
        <LogoVentSoft tamano={40} colorNombre="#fff" />

        <Box sx={{ position: 'relative', maxWidth: 460 }}>
          <Typography sx={{ fontWeight: 800, fontSize: '2.4rem', lineHeight: 1.15, letterSpacing: '-0.02em' }}>
            Las ventas, el stock y la caja de tu negocio, en un solo lugar.
          </Typography>
          <Stack spacing={2} sx={{ mt: 4 }}>
            {BENEFICIOS.map((b) => (
              <Stack key={b.texto} direction="row" spacing={1.75} sx={{ alignItems: 'center' }}>
                <Box
                  sx={{
                    width: 40,
                    height: 40,
                    borderRadius: '12px',
                    bgcolor: 'rgba(255,255,255,0.1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <b.icono sx={{ color: '#93C5FD' }} />
                </Box>
                <Typography sx={{ color: '#DBE4F5', fontSize: '1.05rem' }}>{b.texto}</Typography>
              </Stack>
            ))}
          </Stack>
        </Box>

        <Typography sx={{ color: '#93A3C4', fontSize: '0.85rem', position: 'relative' }}>
          © {new Date().getFullYear()} VentSoft
        </Typography>
      </Box>

      {/* Formulario */}
      <Box sx={{ flex: '1 1 50%', display: 'flex', alignItems: 'center', justifyContent: 'center', p: { xs: 2, sm: 4 } }}>
        <Box component="form" onSubmit={handleSubmit} sx={{ width: '100%', maxWidth: 380 }}>
          <Stack spacing={2.5}>
            <Box sx={{ display: { xs: 'block', md: 'none' }, mb: 1 }}>
              <LogoVentSoft tamano={40} />
            </Box>
            <Box>
              <Typography variant="h4" sx={{ fontSize: '1.9rem' }}>
                Bienvenido
              </Typography>
              <Typography color="text.secondary">Ingresá con tu usuario para empezar a trabajar.</Typography>
            </Box>

            {error && <Alert severity="error">{error}</Alert>}

            <TextField
              label="Usuario"
              autoFocus
              fullWidth
              value={nombreUsuario}
              onChange={(e) => setNombreUsuario(e.target.value)}
              autoComplete="username"
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <PersonIcon color="action" />
                    </InputAdornment>
                  ),
                },
              }}
            />
            <TextField
              label="Contraseña"
              type={mostrarContrasena ? 'text' : 'password'}
              fullWidth
              value={contrasena}
              onChange={(e) => setContrasena(e.target.value)}
              autoComplete="current-password"
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <LockIcon color="action" />
                    </InputAdornment>
                  ),
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        aria-label={mostrarContrasena ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                        onClick={() => setMostrarContrasena((v) => !v)}
                        edge="end"
                      >
                        {mostrarContrasena ? <VisibilityOffIcon /> : <VisibilityIcon />}
                      </IconButton>
                    </InputAdornment>
                  ),
                },
              }}
            />
            <Button type="submit" variant="contained" size="large" disabled={loading} sx={{ minHeight: 52, fontSize: '1.05rem' }}>
              {loading ? 'Ingresando…' : 'Ingresar'}
            </Button>
          </Stack>
        </Box>
      </Box>
    </Box>
  )
}
