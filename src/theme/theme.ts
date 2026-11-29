import { createTheme } from '@mui/material/styles'

// Paleta de VentSoft: azul como color de marca, verde para confirmar, naranja para avisos.
// Los grises van levemente azulados (no grises "puros") para que todo combine con el azul.
const AZUL = '#1D4ED8'
const TEXTO = '#0F172A'
const TEXTO_SECUNDARIO = '#5B6478'
const BORDE = '#E3E8F2'
const BORDE_CAMPO = '#CFD7E6'

export const theme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: AZUL, dark: '#1E3A8A', light: '#3B82F6', contrastText: '#fff' },
    secondary: { main: '#15803D' },
    success: { main: '#16A34A', dark: '#15803D', contrastText: '#fff' },
    warning: { main: '#EA580C', dark: '#C2410C', contrastText: '#fff' },
    error: { main: '#DC2626' },
    info: { main: '#0284C7' },
    background: { default: '#F3F6FB', paper: '#FFFFFF' },
    text: { primary: TEXTO, secondary: TEXTO_SECUNDARIO },
    divider: BORDE,
    // Lo "seleccionado" (opción activa del menú, fila elegida) se marca con un azul suave
    // en vez del gris de fábrica.
    action: { selected: 'rgba(29, 78, 216, 0.10)', hover: 'rgba(29, 78, 216, 0.05)' },
  },
  shape: { borderRadius: 10 },
  typography: {
    fontFamily: ['"Inter Variable"', 'Inter', 'system-ui', 'sans-serif'].join(','),
    h4: { fontWeight: 700, letterSpacing: '-0.02em' },
    h5: { fontWeight: 700, letterSpacing: '-0.015em' },
    h6: { fontWeight: 700, letterSpacing: '-0.01em' },
    subtitle1: { fontWeight: 600 },
    button: { textTransform: 'none', fontWeight: 600, letterSpacing: 0 },
  },
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: { borderRadius: 10 },
        sizeLarge: { padding: '10px 22px', fontSize: '1rem' },
      },
      variants: [
        {
          props: { variant: 'contained', color: 'primary' },
          style: { boxShadow: '0 4px 12px rgba(29, 78, 216, 0.25)' },
        },
        {
          props: { variant: 'contained', color: 'success' },
          style: { boxShadow: '0 4px 12px rgba(22, 163, 74, 0.28)' },
        },
      ],
    },
    MuiPaper: {
      styleOverrides: {
        root: { backgroundImage: 'none' },
        outlined: { borderColor: BORDE },
        elevation1: { boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04), 0 6px 20px rgba(15, 23, 42, 0.05)' },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 14,
          border: `1px solid ${BORDE}`,
          boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04), 0 6px 20px rgba(15, 23, 42, 0.05)',
        },
      },
    },
    MuiTableContainer: {
      styleOverrides: { root: { borderRadius: 12 } },
    },
    MuiTableCell: {
      styleOverrides: {
        root: { borderColor: '#EEF1F7' },
        head: {
          backgroundColor: '#F8FAFD',
          color: TEXTO_SECUNDARIO,
          fontWeight: 600,
          fontSize: '0.75rem',
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          backgroundColor: '#fff',
          '& .MuiOutlinedInput-notchedOutline': { borderColor: BORDE_CAMPO },
          '&:hover:not(.Mui-disabled):not(.Mui-error) .MuiOutlinedInput-notchedOutline': { borderColor: '#94A3B8' },
          '&.Mui-disabled': { backgroundColor: '#F6F8FB' },
        },
      },
    },
    MuiDialog: {
      styleOverrides: { paper: { borderRadius: 16 } },
    },
    MuiDialogTitle: {
      styleOverrides: { root: { fontWeight: 700 } },
    },
    MuiAlert: {
      styleOverrides: { root: { borderRadius: 10 } },
    },
    MuiChip: {
      styleOverrides: { root: { fontWeight: 500 } },
    },
    MuiMenu: {
      styleOverrides: {
        paper: { borderRadius: 12, border: `1px solid ${BORDE}`, boxShadow: '0 12px 32px rgba(15, 23, 42, 0.12)' },
      },
    },
    MuiAutocomplete: {
      styleOverrides: {
        paper: { borderRadius: 12, border: `1px solid ${BORDE}`, boxShadow: '0 12px 32px rgba(15, 23, 42, 0.12)' },
      },
    },
    MuiTooltip: {
      styleOverrides: { tooltip: { borderRadius: 8, fontSize: '0.8rem' } },
    },
    MuiSnackbarContent: {
      styleOverrides: { root: { borderRadius: 12, fontWeight: 500 } },
    },
  },
})
