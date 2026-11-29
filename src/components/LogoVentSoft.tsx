import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'

/** Marca de VentSoft: una "V" en un cuadrado azul con esquinas redondeadas, y el nombre al lado. */
export function LogoVentSoft({
  tamano = 34,
  conNombre = true,
  colorNombre = 'text.primary',
}: {
  tamano?: number
  conNombre?: boolean
  colorNombre?: string
}) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
      <Box
        aria-hidden="true"
        sx={{
          width: tamano,
          height: tamano,
          flexShrink: 0,
          borderRadius: `${Math.round(tamano * 0.3)}px`,
          background: 'linear-gradient(135deg, #3B82F6 0%, #1D4ED8 100%)',
          boxShadow: '0 4px 12px rgba(29, 78, 216, 0.35)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#fff',
        }}
      >
        <svg width={tamano * 0.58} height={tamano * 0.58} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 6l8 13 8-13" />
        </svg>
      </Box>
      {conNombre && (
        <Typography
          component="span"
          sx={{ fontWeight: 800, fontSize: tamano * 0.6, letterSpacing: '-0.02em', color: colorNombre, lineHeight: 1 }}
        >
          VentSoft
        </Typography>
      )}
    </Box>
  )
}
