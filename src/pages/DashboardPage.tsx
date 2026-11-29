import { useMemo } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import Avatar from '@mui/material/Avatar'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Chip from '@mui/material/Chip'
import Paper from '@mui/material/Paper'
import Skeleton from '@mui/material/Skeleton'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import PointOfSaleIcon from '@mui/icons-material/PointOfSale'
import ShoppingCartIcon from '@mui/icons-material/ShoppingCartOutlined'
import SyncAltIcon from '@mui/icons-material/SyncAlt'
import TodayIcon from '@mui/icons-material/Today'
import WarningIcon from '@mui/icons-material/WarningAmberRounded'
import EventBusyIcon from '@mui/icons-material/EventBusyOutlined'
import ReceiptIcon from '@mui/icons-material/ReceiptLongOutlined'
import ArrowForwardIcon from '@mui/icons-material/ArrowForwardRounded'
import CheckCircleIcon from '@mui/icons-material/CheckCircleOutlineRounded'
import { filtrarModulosPorPermiso, navModules } from '../layout/navItems'
import { useAuth } from '../auth/AuthContext'
import { useConfiguracionEmpresa } from '../hooks/useConfiguracionEmpresa'
import { getStockBajo } from '../api/articulos'
import { getVentasDelDia } from '../api/ventas'
import { getLotesPorVencer } from '../api/compras'
import { buscarClientes } from '../api/clientes'
import { formasDePagoApi } from '../api/formasDePago'
import { tarjeta } from '../theme/puntoDeVenta'
import {
  PERMISO_COMPRAS,
  PERMISO_CUENTAS_POR_COBRAR,
  PERMISO_CUENTAS_POR_PAGAR,
  PERMISO_INVENTARIO,
  PERMISO_VENTAS,
  PERMISO_VENTAS_DEL_DIA,
} from '../types/permisos'
import type { Venta } from '../types/venta'

/** Fecha local (no UTC) en formato yyyy-mm-dd, como la espera /Venta/delDia. */
function fechaISO(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function saludo(hora: number): string {
  if (hora < 12) return 'Buen día'
  if (hora < 20) return 'Buenas tardes'
  return 'Buenas noches'
}

/** Minutos desde la medianoche en que se registró la venta (null si no tiene hora). */
function minutosDelDia(venta: Venta): number | null {
  if (!venta.fechaRegistro) return null
  const d = new Date(venta.fechaRegistro)
  return Number.isNaN(d.getTime()) ? null : d.getHours() * 60 + d.getMinutes()
}

export function DashboardPage() {
  const { usuario, tienePermiso } = useAuth()
  const { money, permiteVentaACredito, permiteCompraACredito } = useConfiguracionEmpresa()
  const navigate = useNavigate()

  const ahora = new Date()
  const hoy = fechaISO(ahora)
  const ayerDate = new Date(ahora)
  ayerDate.setDate(ayerDate.getDate() - 1)
  const ayer = fechaISO(ayerDate)

  // Las cifras de ventas solo las ve quien tiene permiso de "Ventas del día" (el dueño o el
  // encargado) — un cajero no tiene por qué ver cuánto factura el negocio.
  const veVentas = tienePermiso(PERMISO_VENTAS_DEL_DIA)

  const ventasHoyQuery = useQuery({
    queryKey: ['ventas', 'delDia', hoy],
    queryFn: () => getVentasDelDia(hoy),
    enabled: veVentas,
  })
  const ventasAyerQuery = useQuery({
    queryKey: ['ventas', 'delDia', ayer],
    queryFn: () => getVentasDelDia(ayer),
    enabled: veVentas,
  })
  const clientesQuery = useQuery({ queryKey: ['clientes-todos'], queryFn: () => buscarClientes(), enabled: veVentas })
  const formasDePagoQuery = useQuery({ queryKey: ['formasDePago'], queryFn: () => formasDePagoApi.search(), enabled: veVentas })
  const stockBajoQuery = useQuery({ queryKey: ['reportes', 'stockBajo'], queryFn: getStockBajo })
  const lotesQuery = useQuery({ queryKey: ['reportes', 'lotesPorVencer', 30], queryFn: () => getLotesPorVencer(30) })

  const resumenVentas = useMemo(() => {
    const hoyActivas = (ventasHoyQuery.data ?? []).filter((v) => v.estado !== 'AN')
    const total = hoyActivas.reduce((acc, v) => acc + v.total, 0)
    const cantidad = hoyActivas.length
    // Comparación justa: ayer HASTA LA MISMA HORA que ahora (si no, a la mañana siempre parecería
    // que hoy se vende menos que "todo ayer").
    const minutosAhora = ahora.getHours() * 60 + ahora.getMinutes()
    const ayerHastaAhora = (ventasAyerQuery.data ?? [])
      .filter((v) => v.estado !== 'AN')
      .filter((v) => {
        const m = minutosDelDia(v)
        return m === null || m <= minutosAhora
      })
      .reduce((acc, v) => acc + v.total, 0)
    const variacion = ayerHastaAhora > 0 ? ((total - ayerHastaAhora) / ayerHastaAhora) * 100 : null
    const ultimas = [...hoyActivas].sort((a, b) => b.id - a.id).slice(0, 5)
    return { total, cantidad, promedio: cantidad > 0 ? total / cantidad : 0, variacion, ultimas }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ventasHoyQuery.data, ventasAyerQuery.data])

  const nombreCliente = useMemo(
    () => new Map((clientesQuery.data ?? []).map((c) => [c.id, c.nombre])),
    [clientesQuery.data],
  )
  const nombreFormaDePago = useMemo(
    () => new Map((formasDePagoQuery.data ?? []).map((f) => [f.id, f.nombre])),
    [formasDePagoQuery.data],
  )

  const stockBajo = useMemo(
    () => [...(stockBajoQuery.data ?? [])].sort((a, b) => a.stockActual - b.stockActual),
    [stockBajoQuery.data],
  )
  const lotes = useMemo(
    () =>
      [...(lotesQuery.data ?? [])]
        .filter((l) => l.fechaVencimiento)
        .sort((a, b) => new Date(a.fechaVencimiento!).getTime() - new Date(b.fechaVencimiento!).getTime()),
    [lotesQuery.data],
  )

  const accesos = [
    { label: 'Nueva venta', path: '/ventas', icon: PointOfSaleIcon, color: '#16A34A', permiso: PERMISO_VENTAS },
    { label: 'Nueva compra', path: '/compras', icon: ShoppingCartIcon, color: '#1D4ED8', permiso: PERMISO_COMPRAS },
    { label: 'Ajuste de stock', path: '/ajuste-stock', icon: SyncAltIcon, color: '#7C3AED', permiso: PERMISO_INVENTARIO },
    { label: 'Ventas del día', path: '/reportes/ventas-del-dia', icon: TodayIcon, color: '#0284C7', permiso: PERMISO_VENTAS_DEL_DIA },
  ].filter((a) => tienePermiso(a.permiso))

  const modulosVisibles = filtrarModulosPorPermiso(navModules, tienePermiso, {
    permiteVentaACredito,
    permiteCompraACredito,
  })

  const fechaLarga = ahora.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <Stack spacing={3}>
      {/* Saludo */}
      <Box>
        <Typography variant="h4" sx={{ fontSize: { xs: '1.6rem', sm: '2rem' } }}>
          {saludo(ahora.getHours())}, {usuario?.nombre?.split(' ')[0] ?? 'usuario'}
        </Typography>
        <Typography color="text.secondary" sx={{ '&::first-letter': { textTransform: 'uppercase' } }}>
          {fechaLarga}
        </Typography>
      </Box>

      {/* Ventas de hoy + accesos rápidos */}
      <Box
        sx={{
          display: 'grid',
          gap: 2.5,
          gridTemplateColumns: { xs: '1fr', md: veVentas ? 'minmax(0, 1.6fr) minmax(0, 1fr)' : '1fr' },
        }}
      >
        {veVentas && (
          <Paper
            sx={{
              ...tarjeta,
              p: { xs: 2.5, sm: 3 },
              border: 0,
              color: '#fff',
              background: 'linear-gradient(140deg, #0B1B3F 0%, #1E3A8A 70%, #1D4ED8 100%)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 2,
            }}
          >
            <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              <Typography sx={{ fontWeight: 700, letterSpacing: '0.08em', fontSize: '0.8rem', color: '#C7D2EA' }}>
                VENTAS DE HOY
              </Typography>
              {resumenVentas.variacion !== null && (
                <Chip
                  size="small"
                  label={`${resumenVentas.variacion >= 0 ? '▲' : '▼'} ${Math.abs(resumenVentas.variacion).toFixed(0)}% vs ayer a esta hora`}
                  sx={{
                    fontWeight: 700,
                    bgcolor: resumenVentas.variacion >= 0 ? 'rgba(74, 222, 128, 0.18)' : 'rgba(251, 146, 60, 0.2)',
                    color: resumenVentas.variacion >= 0 ? '#86EFAC' : '#FDBA74',
                  }}
                />
              )}
            </Stack>

            {ventasHoyQuery.isLoading ? (
              <Skeleton variant="text" sx={{ bgcolor: 'rgba(255,255,255,0.12)', fontSize: '3rem', width: '60%' }} />
            ) : (
              <Typography sx={{ fontWeight: 800, fontSize: { xs: '2.4rem', sm: '3.2rem' }, lineHeight: 1, letterSpacing: '-0.03em' }}>
                {money(resumenVentas.total)}
              </Typography>
            )}

            <Stack direction="row" sx={{ gap: { xs: 2, sm: 4 }, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <DatoChico etiqueta="Ventas" valor={String(resumenVentas.cantidad)} />
              <DatoChico etiqueta="Ticket promedio" valor={money(resumenVentas.promedio)} />
              <Box sx={{ flexGrow: 1 }} />
              <Button
                endIcon={<ArrowForwardIcon />}
                onClick={() => navigate('/reportes/ventas-del-dia')}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.1)', '&:hover': { bgcolor: 'rgba(255,255,255,0.18)' } }}
              >
                Ver cierre del día
              </Button>
            </Stack>
          </Paper>
        )}

        {accesos.length > 0 && (
          <Box
            sx={{
              display: 'grid',
              gap: 1.5,
              gridTemplateColumns: {
                xs: 'repeat(2, minmax(0, 1fr))',
                sm: veVentas ? 'repeat(2, minmax(0, 1fr))' : `repeat(${Math.min(accesos.length, 4)}, minmax(0, 1fr))`,
              },
            }}
          >
            {accesos.map((a) => (
              <ButtonBase
                key={a.path}
                onClick={() => navigate(a.path)}
                sx={{
                  ...tarjeta,
                  bgcolor: 'background.paper',
                  border: 1,
                  borderColor: 'divider',
                  p: 2,
                  minHeight: 110,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  textAlign: 'left',
                  transition: 'transform .15s, box-shadow .15s, border-color .15s',
                  '&:hover': {
                    transform: 'translateY(-2px)',
                    borderColor: a.color,
                    boxShadow: '0 10px 24px rgba(15, 23, 42, 0.10)',
                  },
                }}
              >
                <Avatar variant="rounded" sx={{ bgcolor: `${a.color}1a`, color: a.color, width: 44, height: 44, borderRadius: '12px' }}>
                  <a.icon />
                </Avatar>
                <Typography sx={{ fontWeight: 700, fontSize: '1rem', mt: 1.5 }}>{a.label}</Typography>
              </ButtonBase>
            ))}
          </Box>
        )}
      </Box>

      {/* Últimas ventas + avisos */}
      <Box
        sx={{
          display: 'grid',
          gap: 2.5,
          gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))', xl: veVentas ? 'repeat(3, minmax(0, 1fr))' : 'repeat(2, minmax(0, 1fr))' },
        }}
      >
        {veVentas && (
          <Panel
            titulo="Últimas ventas"
            icono={<ReceiptIcon />}
            color="#1D4ED8"
            onVerTodo={() => navigate('/reportes/ventas-del-dia')}
          >
            {ventasHoyQuery.isLoading ? (
              <Cargando />
            ) : resumenVentas.ultimas.length === 0 ? (
              <Vacio texto="Todavía no hay ventas hoy." />
            ) : (
              resumenVentas.ultimas.map((v) => {
                const hora = v.fechaRegistro
                  ? new Date(v.fechaRegistro).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })
                  : '—'
                const forma = v.idFormaDePago ? nombreFormaDePago.get(v.idFormaDePago) : undefined
                return (
                  <Fila
                    key={v.id}
                    izquierda={
                      <>
                        <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                          {nombreCliente.get(v.idCliente) ?? `Venta #${v.id}`}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {hora}
                          {forma ? ` · ${forma}` : ''}
                          {v.porPagar > 0 ? ' · a crédito' : ''}
                        </Typography>
                      </>
                    }
                    derecha={<Typography sx={{ fontWeight: 700 }}>{money(v.total)}</Typography>}
                  />
                )
              })
            )}
          </Panel>
        )}

        <Panel
          titulo="Poco stock"
          icono={<WarningIcon />}
          color="#EA580C"
          contador={stockBajo.length}
          onVerTodo={() => navigate('/reportes/stock-bajo')}
        >
          {stockBajoQuery.isLoading ? (
            <Cargando />
          ) : stockBajo.length === 0 ? (
            <Vacio texto="Todo el stock está por encima del mínimo." ok />
          ) : (
            stockBajo.slice(0, 5).map((a) => (
              <Fila
                key={a.idArticulo}
                izquierda={
                  <>
                    <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                      {a.descripcion || a.codigo}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {a.codigo}
                      {a.stockMinimo != null ? ` · mínimo ${a.stockMinimo}` : ''}
                    </Typography>
                  </>
                }
                derecha={
                  <Chip
                    size="small"
                    label={a.stockActual <= 0 ? 'Sin stock' : `Quedan ${a.stockActual}`}
                    sx={{
                      fontWeight: 700,
                      bgcolor: a.stockActual <= 0 ? '#FEE2E2' : '#FFEDD5',
                      color: a.stockActual <= 0 ? '#B91C1C' : '#9A3412',
                    }}
                  />
                }
              />
            ))
          )}
        </Panel>

        {/* Solo si hay algo por vencer: los negocios que no usan vencimientos no ven este panel. */}
        {lotes.length > 0 && (
          <Panel
            titulo="Por vencer (30 días)"
            icono={<EventBusyIcon />}
            color="#DC2626"
            contador={lotes.length}
            onVerTodo={() => navigate('/reportes/lotes-por-vencer')}
          >
            {lotes.slice(0, 5).map((l) => {
              const vence = new Date(l.fechaVencimiento!)
              const venceDia = new Date(vence.getFullYear(), vence.getMonth(), vence.getDate())
              const hoyDia = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate())
              const dias = Math.round((venceDia.getTime() - hoyDia.getTime()) / 86_400_000)
              return (
                <Fila
                  key={l.idDetalleCompra}
                  izquierda={
                    <>
                      <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                        {l.descripcionArticulo || l.codigoArticulo}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {l.lote ? `Lote ${l.lote} · ` : ''}
                        {l.cantidad} u. · vence {vence.toLocaleDateString('es')}
                      </Typography>
                    </>
                  }
                  derecha={
                    <Chip
                      size="small"
                      label={dias < 0 ? 'Vencido' : dias === 0 ? 'Hoy' : `${dias} d`}
                      sx={{
                        fontWeight: 700,
                        bgcolor: dias <= 7 ? '#FEE2E2' : '#FFEDD5',
                        color: dias <= 7 ? '#B91C1C' : '#9A3412',
                      }}
                    />
                  }
                />
              )
            })}
          </Panel>
        )}
      </Box>

      {/* Atajos a cuentas (solo si el negocio trabaja a crédito y el usuario tiene permiso) */}
      {((tienePermiso(PERMISO_CUENTAS_POR_COBRAR) && permiteVentaACredito) ||
        (tienePermiso(PERMISO_CUENTAS_POR_PAGAR) && permiteCompraACredito)) && (
        <Stack direction="row" sx={{ gap: 1.5, flexWrap: 'wrap' }}>
          {tienePermiso(PERMISO_CUENTAS_POR_COBRAR) && permiteVentaACredito && (
            <Button variant="outlined" endIcon={<ArrowForwardIcon />} onClick={() => navigate('/reportes/cuentas-por-cobrar')}>
              Cuentas por cobrar
            </Button>
          )}
          {tienePermiso(PERMISO_CUENTAS_POR_PAGAR) && permiteCompraACredito && (
            <Button variant="outlined" endIcon={<ArrowForwardIcon />} onClick={() => navigate('/reportes/cuentas-por-pagar')}>
              Cuentas por pagar
            </Button>
          )}
        </Stack>
      )}

      {/* Todos los módulos, más compactos */}
      <Box>
        <Typography variant="overline" sx={{ display: 'block', color: 'text.secondary', fontWeight: 700, mb: 1 }}>
          Todos los módulos
        </Typography>
        <Box
          sx={{
            display: 'grid',
            gap: 2,
            gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' },
          }}
        >
          {modulosVisibles.map((module) => (
            <Paper key={module.id} variant="outlined" sx={{ ...tarjeta, p: 2 }}>
              <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', mb: 1.25 }}>
                <Avatar
                  variant="rounded"
                  sx={{ bgcolor: `${module.color}1a`, color: module.color, width: 34, height: 34, borderRadius: '10px' }}
                >
                  <module.icon fontSize="small" />
                </Avatar>
                <Typography sx={{ fontWeight: 700 }}>{module.title}</Typography>
              </Stack>
              <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
                {module.items.map((item) => (
                  <Chip key={item.path} label={item.label} size="small" clickable onClick={() => navigate(item.path)} />
                ))}
              </Stack>
            </Paper>
          ))}
        </Box>
      </Box>
    </Stack>
  )
}

function DatoChico({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <Box>
      <Typography sx={{ fontSize: '0.8rem', color: '#C7D2EA' }}>{etiqueta}</Typography>
      <Typography sx={{ fontWeight: 700, fontSize: '1.15rem' }}>{valor}</Typography>
    </Box>
  )
}

function Panel({
  titulo,
  icono,
  color,
  contador,
  onVerTodo,
  children,
}: {
  titulo: string
  icono: ReactNode
  color: string
  contador?: number
  onVerTodo: () => void
  children: ReactNode
}) {
  return (
    <Paper variant="outlined" sx={{ ...tarjeta, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      <Stack direction="row" sx={{ px: 2, py: 1.5, alignItems: 'center', gap: 1.25, borderBottom: 1, borderColor: 'divider' }}>
        <Avatar variant="rounded" sx={{ bgcolor: `${color}1a`, color, width: 32, height: 32, borderRadius: '10px' }}>
          {icono}
        </Avatar>
        <Typography sx={{ fontWeight: 700, flexGrow: 1 }}>{titulo}</Typography>
        {!!contador && <Chip size="small" label={contador} sx={{ fontWeight: 700, bgcolor: `${color}1a`, color }} />}
      </Stack>
      <Box sx={{ flexGrow: 1 }}>{children}</Box>
      <Button onClick={onVerTodo} endIcon={<ArrowForwardIcon />} sx={{ borderRadius: 0, borderTop: 1, borderColor: 'divider', py: 1 }}>
        Ver todo
      </Button>
    </Paper>
  )
}

function Fila({ izquierda, derecha }: { izquierda: ReactNode; derecha: ReactNode }) {
  return (
    <Stack
      direction="row"
      sx={{
        px: 2,
        py: 1.1,
        alignItems: 'center',
        gap: 1.5,
        '& + &': { borderTop: 1, borderColor: '#EEF1F7' },
      }}
    >
      <Box sx={{ minWidth: 0, flexGrow: 1 }}>{izquierda}</Box>
      <Box sx={{ flexShrink: 0 }}>{derecha}</Box>
    </Stack>
  )
}

function Cargando() {
  return (
    <Stack sx={{ p: 2 }} spacing={1}>
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} variant="rounded" height={36} />
      ))}
    </Stack>
  )
}

function Vacio({ texto, ok = false }: { texto: string; ok?: boolean }) {
  return (
    <Stack sx={{ p: 3, alignItems: 'center', textAlign: 'center', color: 'text.secondary' }} spacing={1}>
      {ok && <CheckCircleIcon sx={{ color: 'success.main', fontSize: 32 }} />}
      <Typography variant="body2">{texto}</Typography>
    </Stack>
  )
}
