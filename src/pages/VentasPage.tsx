import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent, ReactNode } from 'react'
import { keyframes } from '@mui/material/styles'
import Collapse from '@mui/material/Collapse'
import AddIcon from '@mui/icons-material/Add'
import RemoveIcon from '@mui/icons-material/Remove'
import CartIcon from '@mui/icons-material/ShoppingCartOutlined'
import CheckIcon from '@mui/icons-material/CheckRounded'
import WarningIcon from '@mui/icons-material/WarningAmberRounded'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import ExpandLessIcon from '@mui/icons-material/ExpandLess'
import { sonidoAgregado, sonidoError } from '../utils/sonido'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Chip from '@mui/material/Chip'
import Divider from '@mui/material/Divider'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import InputAdornment from '@mui/material/InputAdornment'
import MenuItem from '@mui/material/MenuItem'
import Paper from '@mui/material/Paper'
import Snackbar from '@mui/material/Snackbar'
import Stack from '@mui/material/Stack'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableContainer from '@mui/material/TableContainer'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import DeleteIcon from '@mui/icons-material/DeleteOutlineOutlined'
import BarcodeIcon from '@mui/icons-material/BarcodeReader'
import CameraAltIcon from '@mui/icons-material/CameraAlt'
import { EntityAutocomplete } from '../components/EntityAutocomplete'
import { SelectorVariantes } from '../components/SelectorVariantes'
import { SelectorModo } from '../components/SelectorModo'
import { EscanerCamara } from '../components/EscanerCamara'
import { CampoNumero } from '../components/CampoNumero'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { ErrorDialog } from '../components/ErrorDialog'
import { etiquetaArticulo, obtenerUbicacion } from '../utils/articulo'
import { imprimirNotaVenta } from '../utils/notaVenta'
import type { FormatoImpresion } from '../utils/notaVenta'
import { articulosPorCodigo, fraccionDe, modoAlEscanear, precioUnidadSueltaDe } from '../utils/fraccion'
import type { ModoVentaCompra } from '../utils/fraccion'
import { useConfiguracionEmpresa } from '../hooks/useConfiguracionEmpresa'
import { buscarClientesTexto } from '../api/clientes'
import { articulosApi, buscarArticulos, getStockTodos } from '../api/articulos'
import { formasDePagoApi } from '../api/formasDePago'
import { promocionesApi } from '../api/promociones'
import { descuentoPromocion, etiquetaPromocion } from '../utils/promocion'
import { registrarVenta } from '../api/ventas'
import { useAuth } from '../auth/AuthContext'
import { getErrorMessage } from '../api/errors'
import type { Cliente } from '../types/cliente'
import type { Articulo } from '../types/articulo'
import type { RegistrarDetalleVenta } from '../types/venta'

interface LineaVenta {
  articulo: Articulo
  cantidad: number
  precioUnitario: number
  /** Solo relevante si articulo.fraccion > 1 (se vende por paquete); si no, es indistinto. */
  modo: ModoVentaCompra
}

function hoyISO(): string {
  return new Date().toISOString().slice(0, 10)
}

/** Convierte lo cargado en un renglón (paquetes o unidades sueltas, según su modo) a unidades
 * reales — es lo que efectivamente se descuenta del stock y se manda al backend. */
function aUnidades(linea: LineaVenta): number {
  return linea.modo === 'caja' ? linea.cantidad * fraccionDe(linea.articulo) : linea.cantidad
}

/** Precio por unidad real (no por paquete) — el backend siempre trabaja en unidades. */
function precioPorUnidadDe(linea: LineaVenta): number {
  return linea.modo === 'caja' ? linea.precioUnitario / fraccionDe(linea.articulo) : linea.precioUnitario
}

export function VentasPage() {
  const { usuario } = useAuth()
  const queryClient = useQueryClient()
  const {
    nombreNegocio,
    simboloMoneda,
    money,
    permiteVentaACredito,
    permiteCodigoCompartidoEntreArticulos,
    clientePorDefecto,
    // Tamaño de papel del comprobante: se configura en Administración → Datos del negocio.
    formatoTicket,
  } = useConfiguracionEmpresa()

  const [cliente, setCliente] = useState<Cliente | null>(null)
  const [fecha, setFecha] = useState(hoyISO())
  const [referencias, setReferencias] = useState('')
  const [nota, setNota] = useState('')
  const [pagado, setPagado] = useState('0')
  const [idFormaDePago, setIdFormaDePago] = useState<number | ''>('')
  // Recargo (%) por la forma de pago elegida (ej. Transferencia) — se sugiere solo desde el %
  // configurado en esa forma de pago, pero se puede ajustar acá para esta venta puntual.
  const [recargoPorcentaje, setRecargoPorcentaje] = useState(0)
  const [montoSaldoAFavor, setMontoSaldoAFavor] = useState('0')
  const [recibido, setRecibido] = useState('')
  const [contado, setContado] = useState(false)
  const [imprimirComprobante, setImprimirComprobante] = useState(true)
  // Arranca con el formato configurado en Datos del negocio (y se acomoda cuando la
  // configuración termina de cargar); se puede cambiar acá para una venta puntual.
  const [formatoImpresion, setFormatoImpresion] = useState<FormatoImpresion>(formatoTicket)
  useEffect(() => {
    setFormatoImpresion(formatoTicket)
  }, [formatoTicket])
  const [lineas, setLineas] = useState<LineaVenta[]>([])
  const [articuloParaAgregar, setArticuloParaAgregar] = useState<Articulo | null>(null)
  const [modoParaAgregar, setModoParaAgregar] = useState<ModoVentaCompra>('caja')
  const [codigoEscaneado, setCodigoEscaneado] = useState('')
  const [errorEscaneo, setErrorEscaneo] = useState<string | null>(null)
  // Cuando el código escaneado tiene más de un artículo (mismo código, distinta talla/color —
  // ver ConfiguracionEmpresa.PermiteCodigoCompartidoEntreArticulos), se elige cuál es acá en vez
  // de agregarlo directo.
  const [variantesParaElegir, setVariantesParaElegir] = useState<Articulo[] | null>(null)
  // Artículo escaneado que se vende suelto y por paquete con el MISMO código (sin "Código de
  // la caja"): se pregunta cuál con SelectorModo en vez de adivinar.
  const [modoParaElegir, setModoParaElegir] = useState<Articulo | null>(null)
  // Lector con la cámara del dispositivo (útil en celular, sin lector físico) — se abre a
  // demanda, no está siempre activo (evita pedir permiso de cámara sin necesitarla).
  const [escanerCamaraAbierto, setEscanerCamaraAbierto] = useState(false)
  const [errorMutacion, setErrorMutacion] = useState<string | null>(null)
  const [avisoExito, setAvisoExito] = useState<string | null>(null)
  const [confirmarCancelar, setConfirmarCancelar] = useState(false)
  const scanInputRef = useRef<HTMLInputElement>(null)
  // Respuesta visual al escanear: el cuadro se pinta de verde (agregado) o naranja (error) un
  // instante, y el renglón recién agregado/sumado se resalta. "n" cambia en cada escaneo para que
  // la animación arranque de nuevo aunque sea el mismo artículo.
  const [destelloEscaneo, setDestelloEscaneo] = useState<{ tipo: 'ok' | 'error'; n: number } | null>(null)
  const [avisoEscaneo, setAvisoEscaneo] = useState<string | null>(null)
  const [ultimaLinea, setUltimaLinea] = useState<{ idArticulo: number; modo: ModoVentaCompra; n: number } | null>(null)
  const [masDatosAbierto, setMasDatosAbierto] = useState(false)
  // De dónde vino el último código: con la cámara el sistema hace el pitido de "agregado" (el
  // lector físico ya pita solo) — ver utils/sonido.ts.
  const origenEscaneoRef = useRef<'lector' | 'camara'>('lector')

  // Solo para resolver código/descripción al agregar por escaneo; no es historial.
  const articulosQuery = useQuery({ queryKey: ['articulos'], queryFn: () => articulosApi.search() })

  const formasDePagoQuery = useQuery({ queryKey: ['formasDePago'], queryFn: () => formasDePagoApi.search() })
  const formaDePagoSeleccionada = (formasDePagoQuery.data ?? []).find((f) => f.id === idFormaDePago)

  // Promoción asociada a cada artículo (Artículos → Promoción): se aplica sola en el renglón
  // como descuento — ver utils/promocion.ts.
  const promocionesQuery = useQuery({ queryKey: ['promociones'], queryFn: () => promocionesApi.search() })
  const promocionPorId = useMemo(
    () => new Map((promocionesQuery.data ?? []).map((p) => [p.id, p])),
    [promocionesQuery.data],
  )
  function promocionDe(linea: LineaVenta) {
    return linea.articulo.idPromocion ? promocionPorId.get(linea.articulo.idPromocion) : undefined
  }
  function descuentoDe(linea: LineaVenta) {
    return descuentoPromocion(promocionDe(linea), aUnidades(linea), precioPorUnidadDe(linea))
  }
  function subtotalDe(linea: LineaVenta) {
    return linea.cantidad * linea.precioUnitario - descuentoDe(linea)
  }

  // Stock de todo el catálogo, para poder mostrar "sin stock" y bloquear el agregado antes de
  // llegar a registrar la venta (el backend igual lo vuelve a validar al confirmar).
  const stockQuery = useQuery({ queryKey: ['stock', 'todos'], queryFn: getStockTodos })
  const stockPorArticulo = useMemo(
    () => new Map((stockQuery.data ?? []).map((s) => [s.idArticulo, s.stockActual])),
    [stockQuery.data],
  )

  /** Igual que stockPorArticulo, pero restando lo que ya está en el carrito de ESTA venta (sin
   * confirmar todavía) — para que al volver a escanear/buscar un artículo durante la misma venta
   * se vea cuánto queda realmente disponible para seguir agregando, no el stock crudo del
   * servidor (que no sabe nada de este carrito hasta que la venta se registre de verdad). El
   * listado de Artículos/Stock actual sigue mostrando el stock crudo a propósito — ahí sí importa
   * el número real, por si otra persona lo está mirando en otra pantalla. */
  const stockLibrePorArticulo = useMemo(() => {
    const mapa = new Map(stockPorArticulo)
    for (const linea of lineas) {
      mapa.set(linea.articulo.id, (mapa.get(linea.articulo.id) ?? 0) - aUnidades(linea))
    }
    return mapa
  }, [stockPorArticulo, lineas])

  /** Stock que queda libre para un artículo (en unidades), descontando lo que ya está en esta
   * venta en CUALQUIER renglón suyo —por paquete o suelto, ambos salen del mismo stock— (no lo
   * que ya se vendió antes: eso ya está descontado en el número que manda el backend).
   * Mientras el stock todavía no cargó, no bloquea nada (evita un parpadeo de "sin stock"). */
  function stockLibreUnidades(articulo: Articulo) {
    if (!stockQuery.data) return Infinity
    const stockTotal = stockPorArticulo.get(articulo.id) ?? 0
    const enCarritoUnidades = lineas
      .filter((l) => l.articulo.id === articulo.id)
      .reduce((acc, l) => acc + aUnidades(l), 0)
    return stockTotal - enCarritoUnidades
  }

  /** Igual que stockLibreUnidades, pero excluyendo el propio renglón (para saber cuánto más
   * se le puede cargar a ESE renglón sin pasarse, considerando los demás renglones del mismo
   * artículo que ya estén en el carrito). */
  function stockLibreParaLinea(index: number): number {
    if (!stockQuery.data) return Infinity
    const linea = lineas[index]
    const stockTotal = stockPorArticulo.get(linea.articulo.id) ?? 0
    const unidadesEnOtrasLineas = lineas
      .filter((l, i) => i !== index && l.articulo.id === linea.articulo.id)
      .reduce((acc, l) => acc + aUnidades(l), 0)
    const libreUnidades = stockTotal - unidadesEnOtrasLineas
    return linea.modo === 'caja' ? Math.floor(libreUnidades / fraccionDe(linea.articulo)) : libreUnidades
  }

  /** ¿Hay stock para agregar al menos 1 más de este artículo, en el modo elegido? */
  function hayStockParaAgregar(articulo: Articulo, modo: ModoVentaCompra) {
    const libreUnidades = stockLibreUnidades(articulo)
    const necesarias = modo === 'caja' ? fraccionDe(articulo) : 1
    return libreUnidades >= necesarias
  }

  const total = lineas.reduce((acc, l) => acc + subtotalDe(l), 0)
  // Recargo aplicado sobre el total completo (no solo lo que se cobra ahora) — así la deuda
  // pendiente de una venta a crédito también queda con el recargo incluido.
  const totalConRecargo = total * (1 + recargoPorcentaje / 100)

  // Tope de saldo a favor aplicable: no más de lo que tiene el cliente, ni más de lo que
  // hace falta pagar (no tiene sentido "sobre-aplicar" crédito a una venta más chica).
  const saldoAFavorMax = Math.min(cliente?.saldoAFavor ?? 0, totalConRecargo)

  // Si cambia el cliente o el total baja, el monto a aplicar nunca puede quedar por
  // encima de lo disponible.
  useEffect(() => {
    setMontoSaldoAFavor((prev) => (Number(prev) > saldoAFavorMax ? String(saldoAFavorMax) : prev))
  }, [saldoAFavorMax])

  // "Recibido" solo tiene sentido si hay plata en efectivo circulando en esta venta ahora
  // mismo — no si es puro crédito (Pagado = 0). No lo atamos al checkbox "Contado" porque
  // una venta a crédito puede igual cobrar una parte en efectivo ahora.
  const mostrarRecibido = (Number(pagado) || 0) > 0
  // "Recibe / Vuelto" solo cuando se cobra en efectivo (o todavía no se eligió la forma de pago):
  // con tarjeta, QR o transferencia no hay vuelto que calcular.
  const mostrarCampoRecibido = mostrarRecibido && (!formaDePagoSeleccionada || formaDePagoSeleccionada.esEfectivo)

  // Vuelto = lo que entrega el cliente en efectivo menos lo que efectivamente se cobra
  // ahora (Pagado). Es solo una ayuda para el cajero: no se manda al backend, la venta
  // se registra igual con el monto de "Pagado".
  const vuelto = useMemo(() => {
    if (!recibido.trim()) return null
    const r = Number(recibido)
    if (Number.isNaN(r)) return null
    return r - (Number(pagado) || 0)
  }, [recibido, pagado])

  // Si deja de haber pago en efectivo, no queda un "recibido" viejo escondido esperando
  // a reaparecer con un valor que ya no tiene relación con la venta actual.
  useEffect(() => {
    if (!mostrarCampoRecibido && recibido) setRecibido('')
  }, [mostrarCampoRecibido, recibido])

  // El lector de código de barras funciona como un teclado: "escribe" el código
  // y manda Enter solo. Enfocamos este campo al entrar y después de cada venta
  // para poder seguir escaneando sin tocar el mouse.
  useEffect(() => {
    const id = setTimeout(() => scanInputRef.current?.focus(), 100)
    return () => clearTimeout(id)
  }, [])

  // Si el negocio no vende a crédito (Configuración → Datos del negocio), la venta siempre se
  // comporta como al contado, sin importar el estado del checkbox (que además queda bloqueado).
  const contadoEfectivo = !permiteVentaACredito || contado

  // "Contado" carga el pagado = lo que resta del total después del saldo a favor aplicado
  // (y lo mantiene al día si cambia el total o el saldo aplicado). Con el checkbox
  // destildado el monto se escribe a mano, pero igual lo topamos a que nunca quede
  // pagando de más si sacás un artículo y el total baja de lo tipeado.
  const restaPorPagar = Math.max(0, totalConRecargo - (Number(montoSaldoAFavor) || 0))
  useEffect(() => {
    if (contadoEfectivo) {
      setPagado(String(restaPorPagar))
    } else {
      setPagado((prev) => (Number(prev) > restaPorPagar ? String(restaPorPagar) : prev))
    }
  }, [contadoEfectivo, restaPorPagar])

  // Cliente por defecto (Configuración → Datos del negocio): se precarga UNA sola vez, apenas
  // termina de llegar la configuración (para no perder tiempo cargando un cliente ocasional en
  // temporada alta). A propósito NO reacciona cada vez que "cliente" queda en null: si dependiera
  // de eso, cada vez que el cajero lo borrara a mano para buscar a otra persona, se lo volvería a
  // pisar solo antes de poder elegir el nuevo. El re-preseleccionado después de cada venta lo hace
  // resetearVenta() directamente, no este efecto.
  const clienteDefectoCargadoRef = useRef(false)
  useEffect(() => {
    if (!clienteDefectoCargadoRef.current && clientePorDefecto) {
      clienteDefectoCargadoRef.current = true
      setCliente((actual) => actual ?? clientePorDefecto)
    }
  }, [clientePorDefecto])

  function resetearVenta() {
    // "Contado" e "Imprimir comprobante" quedan como estaban: si el negocio vende
    // siempre al contado o nunca imprime, no tiene que volver a tildarlo cada venta.
    setCliente(clientePorDefecto)
    setFecha(hoyISO())
    setReferencias('')
    setNota('')
    setPagado('0')
    setIdFormaDePago('')
    setRecargoPorcentaje(0)
    setMontoSaldoAFavor('0')
    setRecibido('')
    setLineas([])
    setArticuloParaAgregar(null)
    setModoParaAgregar('caja')
    setCodigoEscaneado('')
    setErrorEscaneo(null)
    setAvisoEscaneo(null)
    setUltimaLinea(null)
    setErrorMutacion(null)
    setTimeout(() => scanInputRef.current?.focus(), 100)
  }

  /** Vuelve a dejar el cursor en el cuadro de escaneo (después de tocar un botón con el mouse). */
  function enfocarEscaner() {
    setTimeout(() => scanInputRef.current?.focus(), 50)
  }

  /** Error al escanear: mensaje, cuadro en naranja y sonido (con lector o con cámara). */
  function avisarErrorEscaneo(mensaje: string) {
    setErrorEscaneo(mensaje)
    setAvisoEscaneo(null)
    setDestelloEscaneo((prev) => ({ tipo: 'error', n: (prev?.n ?? 0) + 1 }))
    sonidoError()
  }

  // El verde/naranja del cuadro de escaneo dura un instante y se apaga solo.
  useEffect(() => {
    if (!destelloEscaneo) return
    const id = setTimeout(() => setDestelloEscaneo(null), 900)
    return () => clearTimeout(id)
  }, [destelloEscaneo])

  /** "Cancelar venta": si no hay nada cargado todavía, resetea directo sin preguntar nada — no
   * hay nada que se pueda perder. Si ya hay artículos en el carrito, primero confirma (mismo
   * criterio que Devolución/Cambio al descartar un cambio cargado). */
  function cancelarVenta() {
    if (lineas.length === 0) {
      resetearVenta()
      return
    }
    setConfirmarCancelar(true)
  }

  function confirmarCancelarVenta() {
    resetearVenta()
    setConfirmarCancelar(false)
  }

  const registrarMutation = useMutation({
    mutationFn: () => {
      if (!cliente || !usuario) throw new Error('Falta seleccionar un cliente.')
      if (lineas.length === 0) throw new Error('Agregá al menos un artículo.')
      if (mostrarRecibido && !idFormaDePago) throw new Error('Elegí una forma de pago.')

      // El backend siempre trabaja en unidades: acá se convierte lo cargado (paquetes o
      // unidades sueltas, según el modo de cada renglón) antes de mandarlo.
      const detalles: RegistrarDetalleVenta[] = lineas.map((l) => ({
        idArticulo: l.articulo.id,
        cantidad: aUnidades(l),
        precioUnitario: precioPorUnidadDe(l),
        descuentoMonetario: descuentoDe(l) || undefined,
      }))

      return registrarVenta({
        fecha: new Date(fecha).toISOString(),
        referencias: referencias || undefined,
        nota: nota || undefined,
        idCliente: cliente.id,
        idUsuario: usuario.id,
        pagado: Number(pagado) || 0,
        idFormaDePago: idFormaDePago || undefined,
        recargoPorcentaje: recargoPorcentaje || undefined,
        montoSaldoAFavorAplicado: Number(montoSaldoAFavor) || 0,
        detalles,
      })
    },
    onSuccess: (venta) => {
      queryClient.invalidateQueries({ queryKey: ['ventas', 'byCliente', cliente?.id] })
      queryClient.invalidateQueries({ queryKey: ['reportes', 'stockBajo'] })
      // Sin esto, el stock que se usa para bloquear "Agregar" quedaba con la foto de
      // cuando se entró a la pantalla: después de vender la última unidad, el sistema
      // igual dejaba agregarla de nuevo al carrito (recién se enteraba del error al
      // confirmar, porque el backend sí revalida). Se refresca acá para que se entere al toque.
      queryClient.invalidateQueries({ queryKey: ['stock', 'todos'] })

      if (imprimirComprobante) {
        imprimirNotaVenta({
          nombreNegocio,
          permiteCredito: permiteVentaACredito,
          simboloMoneda,
          id: venta.id,
          // fechaRegistro tiene la hora real de cuando se guardó la venta; "fecha" es solo la
          // fecha "de negocio" (sin hora) que se puede elegir a mano en el formulario — para
          // el comprobante importa la hora real, no esa.
          fecha: venta.fechaRegistro ?? venta.fecha,
          cliente: cliente!.nombre,
          documentoCliente: cliente!.documentoIdentidad,
          vendedor: usuario!.nombre,
          referencia: referencias || undefined,
          nota: nota || undefined,
          items: lineas.map((l) => {
            const promo = descuentoDe(l) > 0 ? promocionDe(l) : undefined
            const descripcion =
              l.modo === 'caja' && fraccionDe(l.articulo) > 1
                ? `${l.articulo.descripcion ?? ''} (paquete x${fraccionDe(l.articulo)})`
                : l.articulo.descripcion
            return {
              codigo: l.articulo.codigo,
              descripcion: promo ? `${descripcion ?? ''} — Promo ${etiquetaPromocion(promo, money)}` : descripcion,
              cantidad: l.cantidad,
              precioUnitario: l.precioUnitario,
              subtotal: subtotalDe(l),
            }
          }),
          total: venta.total,
          pagado: venta.pagado,
          porPagar: venta.porPagar,
        }, formatoImpresion)
      }

      setAvisoExito(`Venta #${venta.id} registrada correctamente.`)
      resetearVenta()
    },
    onError: (err) => setErrorMutacion(getErrorMessage(err)),
  })

  // Misma condición que deshabilita el botón "Registrar venta" — se reutiliza para poder
  // completar la venta apretando Enter en el cuadro de escaneo (ver handleScanKeyDown), sin
  // tocar el mouse.
  const puedeRegistrar =
    !registrarMutation.isPending && !!cliente && lineas.length > 0 && !(mostrarRecibido && !idFormaDePago)

  /** Agrega el artículo a la venta; si ya había un renglón de ese artículo en el MISMO modo
   * (paquete o suelto), suma una unidad ahí en vez de duplicar el renglón. */
  function agregarOIncrementarLinea(articulo: Articulo, modo: ModoVentaCompra = 'caja') {
    const precioUnitario = modo === 'caja' ? articulo.precio : precioUnidadSueltaDe(articulo)
    const existente = lineas.find((l) => l.articulo.id === articulo.id && l.modo === modo)
    const nombre = articulo.descripcion ?? articulo.codigo
    setAvisoEscaneo(existente ? `Sumado: ${nombre} (x${existente.cantidad + 1})` : `Agregado: ${nombre}`)
    setUltimaLinea((prev) => ({ idArticulo: articulo.id, modo, n: (prev?.n ?? 0) + 1 }))
    setDestelloEscaneo((prev) => ({ tipo: 'ok', n: (prev?.n ?? 0) + 1 }))
    if (origenEscaneoRef.current === 'camara') sonidoAgregado()
    setLineas((prev) => {
      const index = prev.findIndex((l) => l.articulo.id === articulo.id && l.modo === modo)
      if (index === -1) return [...prev, { articulo, cantidad: 1, precioUnitario, modo }]
      const copia = [...prev]
      copia[index] = { ...copia[index], cantidad: copia[index].cantidad + 1 }
      return copia
    })
  }

  function agregarLinea() {
    if (!articuloParaAgregar || !hayStockParaAgregar(articuloParaAgregar, modoParaAgregar)) return
    origenEscaneoRef.current = 'lector'
    agregarOIncrementarLinea(articuloParaAgregar, modoParaAgregar)
    setArticuloParaAgregar(null)
    setModoParaAgregar('caja')
    enfocarEscaner()
  }

  /** Agrega el artículo escaneado/elegido a la venta, o muestra el error de siempre si no hay
   * stock — el mismo chequeo se use como se llegue a este artículo (match único o elegido del
   * selector de variantes). */
  function agregarSiHayStock(articulo: Articulo, codigoEscaneado: string) {
    // Suelto o caja según qué código se escaneó (ver modoAlEscanear). Si el mismo código sirve
    // para las dos formas, se pregunta con SelectorModo.
    const modo = modoAlEscanear(articulo, codigoEscaneado)
    if (modo === null) {
      setModoParaElegir(articulo)
      setErrorEscaneo(null)
      return
    }
    agregarEnModoSiHayStock(articulo, modo)
  }

  function agregarEnModoSiHayStock(articulo: Articulo, modo: ModoVentaCompra) {
    if (!hayStockParaAgregar(articulo, modo)) {
      avisarErrorEscaneo(
        modo === 'caja' && fraccionDe(articulo) > 1
          ? `"${articulo.descripcion ?? articulo.codigo}" no tiene una caja completa en stock.`
          : `"${articulo.codigo}" no tiene stock disponible.`,
      )
    } else {
      agregarOIncrementarLinea(articulo, modo)
      setErrorEscaneo(null)
    }
  }

  function elegirVariante(articulo: Articulo) {
    // Las variantes comparten el código de la unidad (no el de la caja).
    agregarSiHayStock(articulo, articulo.codigo)
    setVariantesParaElegir(null)
  }

  function elegirModo(modo: ModoVentaCompra) {
    if (!modoParaElegir) return
    agregarEnModoSiHayStock(modoParaElegir, modo)
    setModoParaElegir(null)
  }

  /** Busca el código (de un lector físico, del cuadro de texto, o de la cámara) y agrega el
   * artículo si hay una sola coincidencia, o abre el selector de variantes si hay varias. */
  function procesarCodigo(codigoCrudo: string, origen: 'lector' | 'camara' = 'lector') {
    const codigo = codigoCrudo.trim()
    if (!codigo) return

    origenEscaneoRef.current = origen
    setVariantesParaElegir(null)
    setModoParaElegir(null)
    const coincidencias = articulosPorCodigo(articulosQuery.data ?? [], codigo)
    if (coincidencias.length === 0) {
      avisarErrorEscaneo(`No se encontró ningún artículo con el código "${codigo}".`)
    } else if (coincidencias.length === 1) {
      agregarSiHayStock(coincidencias[0], codigo)
    } else {
      // Mismo código, varias variantes (talla/color) — se elige acá en vez de agregar directo.
      setVariantesParaElegir(coincidencias)
      setErrorEscaneo(null)
    }
  }

  /** Lo que pasa al "enviar" el cuadro de escaneo (Enter físico, tecla "Ir" del celular, o el
   * submit nativo del <form> que lo envuelve — ver por qué en manejarEnvioEscaneo). */
  function manejarEnvioEscaneo() {
    const codigo = codigoEscaneado.trim()
    // Enter con el cuadro vacío (ya escaneaste lo que hacía falta, volvés a apretar Enter sin
    // escanear nada más) y la venta ya se puede registrar: la registra directo, sin mouse.
    if (!codigo) {
      if (puedeRegistrar) registrarMutation.mutate()
      return
    }
    procesarCodigo(codigo)
    setCodigoEscaneado('')
  }

  function handleScanKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    // Selector de variantes abierto: 1-9 elige directo sin escribir nada en el cuadro (el foco
    // nunca se mueve, así se sigue escaneando sin tocar el mouse). Cualquier otra tecla que no
    // sea Enter/Escape se ignora mientras está abierto.
    if (variantesParaElegir) {
      if (e.key === 'Escape') {
        e.preventDefault()
        setVariantesParaElegir(null)
        return
      }
      if (/^[1-9]$/.test(e.key)) {
        e.preventDefault()
        const elegida = variantesParaElegir[Number(e.key) - 1]
        if (elegida) elegirVariante(elegida)
        return
      }
      if (e.key !== 'Enter') return
    }

    // "¿Suelto o por paquete?" abierto: 1 = suelto, 2 = paquete, Enter = suelto (lo más común
    // en un almacén), Escape = descartar. Nunca deja que Enter registre la venta acá.
    if (modoParaElegir) {
      if (e.key === 'Escape') {
        e.preventDefault()
        setModoParaElegir(null)
        return
      }
      if (e.key === '1' || e.key === '2' || e.key === 'Enter') {
        e.preventDefault()
        elegirModo(e.key === '2' ? 'caja' : 'unidad')
        return
      }
      // Empezó a escanear otro producto sin contestar: cuenta como Enter (suelto) y la tecla
      // sigue de largo al cuadro, así el código siguiente entra completo.
      if (e.key.length === 1) {
        elegirModo('unidad')
        return
      }
      return
    }

    if (e.key !== 'Enter') return
    e.preventDefault()
    manejarEnvioEscaneo()
  }

  function actualizarLinea(index: number, cambios: Partial<LineaVenta>) {
    setLineas((prev) => prev.map((l, i) => (i === index ? { ...l, ...cambios } : l)))
  }

  function quitarLinea(index: number) {
    setLineas((prev) => prev.filter((_, i) => i !== index))
  }

  // ---------------------------------------------------------------------------------------------
  // Vista: dos columnas — a la izquierda el escáner y el carrito, a la derecha el panel de cobro.
  // ---------------------------------------------------------------------------------------------

  const formasDePago = formasDePagoQuery.data ?? []
  // Las formas de pago se ocultan solo en una venta a crédito sin nada pagado ahora (no hay
  // nada que cobrar). Si se ocultan, no queda una forma elegida (ni su recargo) escondida.
  const mostrarFormasDePago = contadoEfectivo || mostrarRecibido
  useEffect(() => {
    if (!mostrarFormasDePago && idFormaDePago !== '') {
      setIdFormaDePago('')
      setRecargoPorcentaje(0)
    }
  }, [mostrarFormasDePago, idFormaDePago])

  // Botones rápidos de "Recibe": el monto justo y los redondeos hacia arriba con los que la gente
  // suele pagar. El "paso" del redondeo se adapta al tamaño del total, así sirve para cualquier
  // moneda sin configurar nada: total 508 → 510 / 550 / 600 (Bolivia); total 12.380 → 13.000 /
  // 15.000 / 20.000 (Argentina).
  const montosRapidos = useMemo(() => {
    const base = Number(pagado) || 0
    if (base <= 0) return []
    const escala = Math.pow(10, Math.max(0, Math.floor(Math.log10(base)) - 1))
    const montos = new Set<number>()
    for (const factor of [1, 5, 10, 50, 100]) {
      const paso = factor * escala
      const redondeado = Math.ceil(base / paso) * paso
      if (redondeado > base) montos.add(redondeado)
    }
    return [base, ...[...montos].sort((a, b) => a - b).slice(0, 3)]
  }, [pagado])

  // El botón principal dice qué falta mientras no se puede registrar (misma condición de siempre:
  // puedeRegistrar), y cuánto se cobra cuando ya está todo.
  const motivoNoRegistrar = !cliente
    ? 'Elegí el cliente'
    : lineas.length === 0
      ? 'Escaneá un producto'
      : mostrarRecibido && !idFormaDePago
        ? 'Elegí la forma de pago'
        : null
  const textoBotonRegistrar = registrarMutation.isPending
    ? 'Registrando…'
    : (motivoNoRegistrar ?? ((Number(pagado) || 0) > 0 ? `Cobrar ${money(Number(pagado))}` : 'Registrar venta'))

  const saldoAplicado = Number(montoSaldoAFavor) || 0
  const colorDestello =
    destelloEscaneo?.tipo === 'ok' ? '#16A34A' : destelloEscaneo?.tipo === 'error' ? '#EA580C' : null

  return (
    <Stack
      spacing={2}
      // Sin las flechitas de subir/bajar en los campos numéricos (Recibe, Cantidad, Precio):
      // estorban y la cantidad ya tiene sus botones − / +.
      sx={{
        '& input[type=number]': { MozAppearance: 'textfield' },
        '& input[type=number]::-webkit-outer-spin-button, & input[type=number]::-webkit-inner-spin-button': {
          WebkitAppearance: 'none',
          margin: 0,
        },
      }}
      // Enter completa la venta parado en CUALQUIER lugar de la pantalla, siempre que ya se
      // pueda registrar — no solo en los campos con su propio atajo (escaneo/recibido).
      // Se ignora si: 1) algún campo de más adentro ya lo manejó a su manera (Cliente/Artículo
      // usan Enter para confirmar la opción resaltada del buscador — ahí llega acá con
      // defaultPrevented ya en true, y no hay que pisarlo), o 2) es el campo Nota (multiline),
      // donde Enter tiene que seguir escribiendo un salto de línea.
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.defaultPrevented) return
        if ((e.target as HTMLElement).tagName === 'TEXTAREA') return
        if (!puedeRegistrar) return
        e.preventDefault()
        registrarMutation.mutate()
      }}
    >
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) 390px' },
          gap: 2.5,
          alignItems: 'start',
        }}
      >
        {/* ===================== Columna izquierda: escáner + carrito ===================== */}
        <Stack spacing={2} sx={{ minWidth: 0 }}>
          {/* El título va solo en esta columna: así el panel de cobro arranca bien arriba y
              entra completo en pantallas de notebook. */}
          <Typography variant="h5">Nueva venta</Typography>

          {errorMutacion && <Alert severity="error">{errorMutacion}</Alert>}

          <Paper variant="outlined" sx={{ ...tarjeta, p: 2 }}>
            <Box
              component="form"
              onSubmit={(e: FormEvent) => {
                // Algunos teclados de celular no mandan un Enter "de verdad" al JavaScript con la
                // tecla "Ir" — en cambio disparan el submit nativo del form que envuelve el campo.
                // Envolverlo en un <form> de verdad (en vez de depender solo de onKeyDown) hace que
                // esto funcione en todos los celulares, no solo los que sí mandan bien el Enter.
                e.preventDefault()
                if (!variantesParaElegir && !modoParaElegir) manejarEnvioEscaneo()
              }}
            >
              <TextField
                inputRef={scanInputRef}
                placeholder="Escaneá un producto o escribí el código…"
                fullWidth
                autoComplete="off"
                value={codigoEscaneado}
                onChange={(e) => setCodigoEscaneado(e.target.value)}
                onKeyDown={handleScanKeyDown}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    height: 64,
                    fontSize: '1.25rem',
                    fontWeight: 600,
                    borderRadius: '14px',
                    bgcolor:
                      destelloEscaneo?.tipo === 'ok' ? '#F0FDF4' : destelloEscaneo?.tipo === 'error' ? '#FFF7ED' : '#F8FAFF',
                    boxShadow: colorDestello ? `0 0 0 5px ${colorDestello}33` : 'none',
                    transition: 'background-color .15s, box-shadow .15s',
                    '& .MuiOutlinedInput-notchedOutline': {
                      borderWidth: 2,
                      borderColor: colorDestello ?? '#C9D6FF',
                    },
                    '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                      borderColor: colorDestello ?? 'primary.main',
                    },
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
                          title={escanerCamaraAbierto ? 'Cerrar cámara' : 'Escanear con la cámara'}
                          aria-label={escanerCamaraAbierto ? 'Cerrar cámara' : 'Escanear con la cámara'}
                          color={escanerCamaraAbierto ? 'primary' : 'default'}
                          onClick={() => setEscanerCamaraAbierto((v) => !v)}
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

            <Box sx={{ mt: 1.25, minHeight: 34, display: 'flex', alignItems: 'center' }}>
              {errorEscaneo ? (
                <Mensaje tipo="error">{errorEscaneo}</Mensaje>
              ) : avisoEscaneo ? (
                <Mensaje tipo="ok">{avisoEscaneo}</Mensaje>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  El lector agrega el artículo solo. Enter con el cuadro vacío cobra la venta.
                </Typography>
              )}
            </Box>

            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr auto' }, gap: 1.5, mt: 1.5 }}>
              <EntityAutocomplete
                label="…o buscar por código o descripción"
                size="small"
                queryKey="articulos-autocomplete-venta"
                searchFn={buscarArticulos}
                getLabel={(a: Articulo) => etiquetaArticulo(a, permiteCodigoCompartidoEntreArticulos)}
                getSecondaryLabel={(a: Articulo) => {
                  const ubicacion = obtenerUbicacion(a)
                  const stock = stockLibrePorArticulo.get(a.id) ?? 0
                  const textoStock = !stockQuery.data ? '' : ` · ${stock > 0 ? `Stock: ${stock}` : 'Sin stock'}`
                  return `Precio: ${money(a.precio)}${ubicacion ? ` · Ubicación: ${ubicacion}` : ''}${textoStock}`
                }}
                getId={(a: Articulo) => a.id}
                value={articuloParaAgregar}
                onChange={(a) => {
                  setArticuloParaAgregar(a)
                  setModoParaAgregar('caja')
                  setErrorEscaneo(null)
                }}
              />
              <Button
                variant="contained"
                color="success"
                startIcon={<AddIcon />}
                onClick={agregarLinea}
                disabled={!articuloParaAgregar || !hayStockParaAgregar(articuloParaAgregar, modoParaAgregar)}
                sx={{ height: 40 }}
              >
                Agregar
              </Button>
            </Box>
          </Paper>

          {/* Cámara embebida en la página (no pantalla completa) — el carrito de abajo sigue
              visible mientras se escanea. Modo continuo: no hay que volver a tocar nada entre un
              producto y el siguiente. Se pausa sola mientras el selector de variantes está abierto. */}
          {escanerCamaraAbierto && (
            <EscanerCamara
              onCodigo={(codigo) => procesarCodigo(codigo, 'camara')}
              pausado={!!variantesParaElegir || !!modoParaElegir}
              onCerrar={() => setEscanerCamaraAbierto(false)}
            />
          )}

          {/* Aparece cuando el código escaneado tiene varias variantes (mismo código, distinta
              talla/color). Apretar el número (o clickear) agrega esa variante — no es un Dialog a
              propósito, para no interrumpir el flujo de escaneo con un modal. */}
          {variantesParaElegir && (
            <SelectorVariantes
              variantes={variantesParaElegir}
              stockPorArticulo={stockLibrePorArticulo}
              onElegir={elegirVariante}
              onCerrar={() => setVariantesParaElegir(null)}
            />
          )}

          {modoParaElegir && (() => {
            const fraccion = fraccionDe(modoParaElegir)
            const libre = stockLibreUnidades(modoParaElegir)
            const conStock = Number.isFinite(libre)
            return (
              <SelectorModo
                articulo={modoParaElegir}
                opciones={[
                  {
                    modo: 'unidad',
                    etiqueta: `Unidad suelta — ${money(precioUnidadSueltaDe(modoParaElegir))}${conStock ? ` · quedan ${libre}` : ''}`,
                    deshabilitada: conStock && libre < 1,
                  },
                  {
                    modo: 'caja',
                    etiqueta: `Paquete x${fraccion} — ${money(modoParaElegir.precio)}${conStock ? ` · quedan ${Math.floor(libre / fraccion)}` : ''}`,
                    deshabilitada: conStock && libre < fraccion,
                  },
                ]}
                porDefecto="unidad"
                onElegir={elegirModo}
                onCerrar={() => setModoParaElegir(null)}
              />
            )
          })()}

          {/* Solo aparece para artículos que se venden por paquete (fracción > 1) — el resto de los
              negocios (ropa, ferretería, etc.) nunca ve este selector. */}
          {articuloParaAgregar && fraccionDe(articuloParaAgregar) > 1 && (() => {
            const fraccion = fraccionDe(articuloParaAgregar)
            const libreUnidades = stockQuery.data ? stockLibreUnidades(articuloParaAgregar) : null
            const cajasCompletas = libreUnidades === null ? null : Math.floor(libreUnidades / fraccion)
            return (
              <Box sx={{ maxWidth: 320 }}>
                <TextField
                  select
                  label="Vender por"
                  size="small"
                  fullWidth
                  value={modoParaAgregar}
                  onChange={(e) => setModoParaAgregar(e.target.value as ModoVentaCompra)}
                >
                  <MenuItem value="caja" disabled={cajasCompletas !== null && cajasCompletas <= 0}>
                    Paquete (x{fraccion} — {money(articuloParaAgregar.precio)})
                    {cajasCompletas !== null ? ` · quedan ${cajasCompletas}` : ''}
                  </MenuItem>
                  <MenuItem value="unidad" disabled={libreUnidades !== null && libreUnidades <= 0}>
                    Unidad suelta ({money(precioUnidadSueltaDe(articuloParaAgregar))})
                    {libreUnidades !== null ? ` · quedan ${libreUnidades} sueltas` : ''}
                  </MenuItem>
                </TextField>
              </Box>
            )
          })()}

          {articuloParaAgregar && !hayStockParaAgregar(articuloParaAgregar, modoParaAgregar) && (() => {
            const otroModo = modoParaAgregar === 'caja' ? 'unidad' : 'caja'
            const hayEnElOtroModo = fraccionDe(articuloParaAgregar) > 1 && hayStockParaAgregar(articuloParaAgregar, otroModo)
            // Si tampoco hay stock en el otro modo, no tiene sentido decir "no hay POR PAQUETE"
            // (suena a que suelto sí podría haber) — directamente no hay stock del artículo.
            return (
              <Alert severity="warning">
                "{articuloParaAgregar.codigo}" no tiene stock disponible
                {hayEnElOtroModo && ` ${modoParaAgregar === 'caja' ? 'por paquete' : 'suelto'} — probá vendiendo ${otroModo === 'caja' ? 'por paquete' : 'suelto'}`}
                .
              </Alert>
            )
          })()}

          {/* Carrito */}
          <Paper variant="outlined" sx={{ ...tarjeta, overflow: 'hidden' }}>
            <Stack
              direction="row"
              sx={{ px: 2.5, py: 1.75, alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}
            >
              <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
                <CartIcon color="primary" />
                <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                  Carrito
                </Typography>
                <Chip size="small" color="primary" label={lineas.length} sx={{ fontWeight: 700, minWidth: 28 }} />
              </Stack>
              {lineas.length > 0 && (
                <Typography variant="body2" color="text.secondary">
                  El último que escaneaste se resalta en verde
                </Typography>
              )}
            </Stack>

            <TableContainer sx={{ borderRadius: 0 }}>
              <Table size="small" sx={{ minWidth: 520 }}>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ pl: 2.5 }}>Artículo</TableCell>
                    <TableCell align="center">Cantidad</TableCell>
                    <TableCell align="right">Precio unit.</TableCell>
                    <TableCell align="right">Subtotal</TableCell>
                    <TableCell align="right" />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {lineas.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} align="center" sx={{ py: 6, borderBottom: 0 }}>
                        <Box
                          sx={{
                            width: 64,
                            height: 64,
                            mx: 'auto',
                            mb: 1.5,
                            borderRadius: '18px',
                            bgcolor: 'action.selected',
                            color: 'primary.main',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <BarcodeIcon sx={{ fontSize: 32 }} />
                        </Box>
                        <Typography sx={{ fontWeight: 700 }}>El carrito está vacío</Typography>
                        <Typography variant="body2" color="text.secondary">
                          Escaneá el primer producto para empezar la venta.
                        </Typography>
                      </TableCell>
                    </TableRow>
                  )}
                  {lineas.map((linea, index) => {
                    const quedaUnidades = (stockPorArticulo.get(linea.articulo.id) ?? 0) - lineas
                      .filter((l) => l.articulo.id === linea.articulo.id)
                      .reduce((acc, l) => acc + aUnidades(l), 0)
                    // stockLibreParaLinea ya excluye el propio uso actual de este renglón (lo trata
                    // como si estuviera en 0), así que YA es el tope absoluto para su cantidad.
                    const maxParaEsteRenglon = stockLibreParaLinea(index)
                    const tope = stockQuery.data ? maxParaEsteRenglon : Infinity
                    const ubicacion = obtenerUbicacion(linea.articulo)
                    const esUltima =
                      !!ultimaLinea && ultimaLinea.idArticulo === linea.articulo.id && ultimaLinea.modo === linea.modo
                    return (
                      <TableRow
                        key={index}
                        sx={
                          esUltima
                            ? { animation: `${ultimaLinea!.n % 2 === 0 ? destelloA : destelloB} 1.6s ease-out` }
                            : undefined
                        }
                      >
                        <TableCell sx={{ pl: 2.5 }}>
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>
                            {etiquetaArticulo(linea.articulo, permiteCodigoCompartidoEntreArticulos)}
                          </Typography>
                          <Stack direction="row" sx={{ mt: 0.5, gap: 0.75, alignItems: 'center', flexWrap: 'wrap' }}>
                            {ubicacion && <Chip size="small" label={ubicacion} sx={{ height: 22 }} />}
                            {fraccionDe(linea.articulo) > 1 && (
                              <Chip
                                size="small"
                                variant="outlined"
                                sx={{ height: 22 }}
                                label={linea.modo === 'caja' ? `Paquete (x${fraccionDe(linea.articulo)})` : 'Unidad suelta'}
                              />
                            )}
                            {stockQuery.data && (
                              <Typography
                                variant="caption"
                                color={quedaUnidades > 0 ? 'text.secondary' : 'warning.dark'}
                                sx={{ fontWeight: quedaUnidades > 0 ? 400 : 700 }}
                              >
                                Queda {quedaUnidades}
                                {linea.articulo.unidadMedida ? ` ${linea.articulo.unidadMedida}` : ''}
                              </Typography>
                            )}
                          </Stack>
                        </TableCell>
                        <TableCell align="center" sx={{ width: 150, px: 0.5 }}>
                          <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
                            <IconButton
                              size="small"
                              color="primary"
                              aria-label="Restar uno"
                              disabled={linea.cantidad <= 1}
                              onClick={() => {
                                actualizarLinea(index, { cantidad: linea.cantidad - 1 })
                                enfocarEscaner()
                              }}
                            >
                              <RemoveIcon fontSize="small" />
                            </IconButton>
                            <CampoNumero
                              size="small"
                              value={linea.cantidad}
                              valorVacio={1}
                              reflejarCorreccion
                              sx={{ width: 58 }}
                              helperText={stockQuery.data && linea.cantidad >= maxParaEsteRenglon ? `Máx. ${maxParaEsteRenglon}` : undefined}
                              onChange={(valor) => {
                                // Nunca por encima del stock del artículo (convertido a la unidad de
                                // este renglón: paquetes o sueltas).
                                actualizarLinea(index, { cantidad: Math.max(1, Math.min(valor, tope)) })
                              }}
                              slotProps={{
                                htmlInput: {
                                  min: 1,
                                  max: stockQuery.data ? maxParaEsteRenglon : undefined,
                                  style: { textAlign: 'center', fontWeight: 700 },
                                },
                              }}
                            />
                            <IconButton
                              size="small"
                              color="primary"
                              aria-label="Sumar uno"
                              disabled={linea.cantidad >= tope}
                              onClick={() => {
                                actualizarLinea(index, { cantidad: Math.min(linea.cantidad + 1, tope) })
                                enfocarEscaner()
                              }}
                            >
                              <AddIcon fontSize="small" />
                            </IconButton>
                          </Stack>
                        </TableCell>
                        <TableCell align="right" sx={{ width: 110, px: 0.5 }}>
                          <CampoNumero
                            size="small"
                            value={linea.precioUnitario}
                            onChange={(precioUnitario) => actualizarLinea(index, { precioUnitario })}
                            slotProps={{ htmlInput: { style: { textAlign: 'right' } } }}
                          />
                        </TableCell>
                        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                          <Typography variant="body2" sx={{ fontWeight: 700 }}>
                            {money(subtotalDe(linea))}
                          </Typography>
                          {descuentoDe(linea) > 0 && (
                            <Chip
                              size="small"
                              color="success"
                              variant="outlined"
                              sx={{ mt: 0.5 }}
                              label={`Promo ${etiquetaPromocion(promocionDe(linea)!, money)}`}
                              title={`Ahorro: ${money(descuentoDe(linea))}`}
                            />
                          )}
                        </TableCell>
                        <TableCell align="right" sx={{ width: 52 }}>
                          <IconButton
                            size="small"
                            aria-label="Quitar artículo"
                            onClick={() => {
                              quitarLinea(index)
                              enfocarEscaner()
                            }}
                            sx={{ color: 'text.secondary', '&:hover': { color: 'warning.dark', bgcolor: '#FFEDD5' } }}
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </TableContainer>

            {lineas.length > 0 && (
              <Stack
                direction="row"
                sx={{ px: 2.5, py: 1.5, justifyContent: 'space-between', bgcolor: '#FBFCFE', borderTop: 1, borderColor: 'divider' }}
              >
                <Typography variant="body2" color="text.secondary">
                  {lineas.length} {lineas.length === 1 ? 'artículo' : 'artículos'}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Subtotal <b style={{ color: '#0F172A' }}>{money(total)}</b>
                </Typography>
              </Stack>
            )}
          </Paper>
        </Stack>

        {/* ===================== Columna derecha: cobro ===================== */}
        {/* En pantallas anchas la columna queda fija al costado y ocupa el alto de la ventana:
            lo de arriba (cliente, pago, opciones) se desplaza si no entra, y la tarjeta del total
            con el botón de cobrar queda SIEMPRE a la vista abajo, por más largo que sea el carrito. */}
        <Stack
          spacing={2}
          sx={{ position: { lg: 'sticky' }, top: { lg: 88 }, maxHeight: { lg: 'calc(100vh - 108px)' } }}
        >
          <Stack
            spacing={2}
            sx={{ flex: '1 1 auto', minHeight: 0, overflowY: { lg: 'auto' }, mx: { lg: -0.5 }, px: { lg: 0.5 }, pb: { lg: 0.5 } }}
          >
          {/* Cliente */}
          <Paper variant="outlined" sx={{ ...tarjeta, p: 2 }}>
            <EntityAutocomplete
              label="Cliente (nombre o documento)"
              size="small"
              queryKey="clientes-autocomplete-ventas"
              searchFn={buscarClientesTexto}
              getLabel={(c: Cliente) => c.nombre}
              getSecondaryLabel={(c: Cliente) => c.documentoIdentidad}
              getId={(c: Cliente) => c.id}
              value={cliente}
              onChange={setCliente}
            />
            {cliente && cliente.saldoAFavor > 0 && (
              <Alert severity="info" sx={{ mt: 1.5, '& .MuiAlert-message': { width: '100%' } }}>
                Tiene {money(cliente.saldoAFavor)} de saldo a favor.
                <TextField
                  label="Aplicar a esta venta"
                  type="number"
                  size="small"
                  fullWidth
                  value={montoSaldoAFavor}
                  onChange={(e) => setMontoSaldoAFavor(e.target.value)}
                  slotProps={{ htmlInput: { min: 0, max: saldoAFavorMax } }}
                  sx={{ mt: 1 }}
                />
              </Alert>
            )}
          </Paper>

          {/* Forma de pago, recibido y vuelto */}
          <Paper variant="outlined" sx={{ ...tarjeta, p: 2 }}>
            {/* El checkbox "Contado" solo aparece si el negocio vende a crédito: si no vende, la
                venta siempre es al contado y no hay nada que elegir. */}
            {permiteVentaACredito && (
              <Box sx={{ mb: 1.5 }}>
                <FormControlLabel
                  control={
                    <Checkbox
                      size="small"
                      checked={contadoEfectivo}
                      onChange={(e) => {
                        const checked = e.target.checked
                        setContado(checked)
                        // Al destildar, vuelve a 0: si no es contado, es fiado/parcial y hay
                        // que tipear a mano cuánto paga, no dejar pegado el monto de contado.
                        if (!checked) setPagado('0')
                      }}
                    />
                  }
                  label="Contado (paga todo ahora)"
                />
                {!contadoEfectivo && (
                  <TextField
                    label="Pagado ahora"
                    type="number"
                    size="small"
                    fullWidth
                    value={pagado}
                    onChange={(e) => setPagado(e.target.value)}
                    helperText="0 = venta a crédito"
                    sx={{ mt: 1 }}
                  />
                )}
              </Box>
            )}

            {mostrarFormasDePago && (
              <>
                <Etiqueta>Forma de pago</Etiqueta>
                <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1 }}>
                  {formasDePago.map((f) => {
                    const elegida = f.id === idFormaDePago
                    return (
                      <Button
                        key={f.id}
                        variant="outlined"
                        onClick={() => {
                          setIdFormaDePago(f.id)
                          setRecargoPorcentaje(f.porcentajeRecargo ?? 0)
                          enfocarEscaner()
                        }}
                        sx={{
                          minHeight: 42,
                          flexDirection: 'column',
                          lineHeight: 1.2,
                          borderWidth: elegida ? 2 : 1,
                          borderColor: elegida ? 'primary.main' : 'divider',
                          bgcolor: elegida ? 'action.selected' : 'background.paper',
                          color: elegida ? 'primary.main' : 'text.primary',
                          fontSize: '0.95rem',
                        }}
                      >
                        {f.nombre}
                        {!!f.porcentajeRecargo && (
                          <Typography component="span" variant="caption" sx={{ color: 'warning.dark', fontWeight: 600 }}>
                            +{f.porcentajeRecargo}% recargo
                          </Typography>
                        )}
                      </Button>
                    )
                  })}
                </Box>
                {mostrarRecibido && !idFormaDePago && (
                  <Typography variant="body2" sx={{ mt: 1, color: 'warning.dark', fontWeight: 600 }}>
                    Elegí cómo se cobra
                  </Typography>
                )}
              </>
            )}

            {/* Solo con formas de pago que tienen % de recargo configurado (Configuración →
                Formas de pago) — se puede ajustar para esta venta puntual. */}
            {mostrarFormasDePago && !!formaDePagoSeleccionada?.porcentajeRecargo && (
              <CampoNumero
                label="% de recargo"
                size="small"
                fullWidth
                value={recargoPorcentaje}
                onChange={setRecargoPorcentaje}
                helperText={`Suma ${money(totalConRecargo - total)}`}
                sx={{ mt: 1.5 }}
              />
            )}

          </Paper>

          {/* Opciones: impresión y datos que se usan poco (fecha, referencia, nota) */}
          <Paper variant="outlined" sx={{ ...tarjeta, p: 2 }}>
            <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
              <FormControlLabel
                control={
                  <Checkbox
                    size="small"
                    checked={imprimirComprobante}
                    onChange={(e) => setImprimirComprobante(e.target.checked)}
                  />
                }
                label="Imprimir comprobante"
              />
              {imprimirComprobante && (
                <TextField
                  select
                  size="small"
                  label="Formato"
                  value={formatoImpresion}
                  onChange={(e) => setFormatoImpresion(e.target.value as FormatoImpresion)}
                  sx={{ width: 170 }}
                >
                  <MenuItem value="ticket58">Ticket 58 mm</MenuItem>
                  <MenuItem value="ticket80">Ticket 80 mm</MenuItem>
                  <MenuItem value="hoja">Hoja completa (A4/Carta)</MenuItem>
                </TextField>
              )}
            </Stack>
            <Divider sx={{ my: 1.25 }} />
            <Button
              size="small"
              onClick={() => setMasDatosAbierto((v) => !v)}
              endIcon={masDatosAbierto ? <ExpandLessIcon /> : <ExpandMoreIcon />}
              sx={{ px: 0.5 }}
            >
              Fecha, referencia y nota
              {!masDatosAbierto && (referencias || nota || fecha !== hoyISO()) ? ' (cargados)' : ''}
            </Button>
            <Collapse in={masDatosAbierto}>
              <Stack spacing={1.5} sx={{ mt: 1.5 }}>
                <Stack direction="row" spacing={1.5}>
                  <TextField
                    label="Fecha"
                    type="date"
                    size="small"
                    fullWidth
                    value={fecha}
                    onChange={(e) => setFecha(e.target.value)}
                    slotProps={{ inputLabel: { shrink: true } }}
                  />
                  <TextField
                    label="Referencia"
                    size="small"
                    fullWidth
                    value={referencias}
                    onChange={(e) => setReferencias(e.target.value)}
                  />
                </Stack>
                <TextField label="Nota" size="small" fullWidth multiline minRows={1} value={nota} onChange={(e) => setNota(e.target.value)} />
              </Stack>
            </Collapse>
          </Paper>
          </Stack>

          {/* Total + vuelto + botón principal: siempre a la vista */}
          <Paper
            sx={{
              ...tarjeta,
              p: 2.25,
              border: 0,
              flexShrink: 0,
              color: '#fff',
              background: 'linear-gradient(160deg, #0B1B3F 0%, #1E3A8A 100%)',
            }}
          >
            {/* El subtotal solo se muestra si difiere del total (hay recargo o saldo a favor). */}
            {(recargoPorcentaje > 0 || saldoAplicado > 0) && <FilaTotal etiqueta="Subtotal" valor={money(total)} />}
            {recargoPorcentaje > 0 && (
              <FilaTotal etiqueta={`Recargo ${recargoPorcentaje}%`} valor={`+ ${money(totalConRecargo - total)}`} color="#FDBA74" />
            )}
            {saldoAplicado > 0 && <FilaTotal etiqueta="Saldo a favor aplicado" valor={`− ${money(saldoAplicado)}`} />}
            <Stack direction="row" sx={{ alignItems: 'flex-end', justifyContent: 'space-between' }}>
              <Typography sx={{ fontWeight: 600, color: '#C7D2EA', pb: 0.5 }}>TOTAL</Typography>
              <Typography sx={{ fontWeight: 800, fontSize: { xs: '2rem', sm: '2.3rem' }, lineHeight: 1.1, letterSpacing: '-0.03em' }}>
                {money(totalConRecargo)}
              </Typography>
            </Stack>
            {/* "Recibe" y el vuelto viven acá (siempre a la vista) porque se usan en casi todas las
                ventas en efectivo. Solo aparecen cuando hay algo que cobrar en efectivo. */}
            {mostrarCampoRecibido && (
              <Box sx={{ mt: 1.5 }}>
                <Stack direction="row" sx={{ gap: 1, alignItems: 'stretch' }}>
                  <TextField
                    type="number"
                    value={recibido}
                    onChange={(e) => setRecibido(e.target.value)}
                    placeholder="0"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && puedeRegistrar) {
                        e.preventDefault()
                        registrarMutation.mutate()
                      }
                    }}
                    sx={{ flex: 1, minWidth: 0, '& .MuiOutlinedInput-root': { height: 52, borderRadius: '12px' } }}
                    slotProps={{
                      input: {
                        startAdornment: (
                          <InputAdornment position="start">
                            <Typography sx={{ fontWeight: 700, color: 'text.secondary' }}>Recibe {simboloMoneda}</Typography>
                          </InputAdornment>
                        ),
                      },
                      htmlInput: {
                        'aria-label': 'Recibe (con cuánto paga)',
                        style: { textAlign: 'right', fontWeight: 800, fontSize: '1.2rem' },
                      },
                    }}
                  />
                  <Stack
                    sx={{
                      width: 140,
                      flexShrink: 0,
                      px: 1.25,
                      borderRadius: '12px',
                      justifyContent: 'center',
                      alignItems: 'flex-end',
                      bgcolor:
                        vuelto === null
                          ? 'rgba(255,255,255,0.06)'
                          : vuelto >= 0
                            ? 'rgba(74, 222, 128, 0.16)'
                            : 'rgba(251, 146, 60, 0.18)',
                      color: vuelto === null ? '#C7D2EA' : vuelto >= 0 ? '#86EFAC' : '#FDBA74',
                    }}
                  >
                    <Typography variant="caption" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
                      {vuelto === null || vuelto >= 0 ? 'Vuelto' : 'Falta'}
                    </Typography>
                    <Typography sx={{ fontWeight: 800, fontSize: '1.2rem', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                      {vuelto === null ? '—' : money(Math.abs(vuelto))}
                    </Typography>
                  </Stack>
                </Stack>
                {montosRapidos.length > 0 && (
                  <Stack direction="row" sx={{ gap: 0.75, mt: 1 }}>
                    {montosRapidos.map((monto, i) => (
                      <Button
                        key={monto}
                        size="small"
                        variant="outlined"
                        onClick={() => {
                          setRecibido(String(monto))
                          enfocarEscaner()
                        }}
                        sx={{
                          flex: 1,
                          minWidth: 0,
                          px: 0.5,
                          color: '#fff',
                          borderColor: 'rgba(255,255,255,0.25)',
                          bgcolor: 'rgba(255,255,255,0.06)',
                          whiteSpace: 'nowrap',
                          '&:hover': { borderColor: 'rgba(255,255,255,0.5)', bgcolor: 'rgba(255,255,255,0.12)' },
                        }}
                      >
                        {/* Montos redondos: sin ",00" para que entren cómodos. */}
                        {i === 0 ? 'Justo' : money(monto).replace(/[.,]00$/, '')}
                      </Button>
                    ))}
                  </Stack>
                )}
              </Box>
            )}
            <Button
              fullWidth
              variant="contained"
              color="success"
              size="large"
              disabled={!puedeRegistrar}
              onClick={() => registrarMutation.mutate()}
              startIcon={puedeRegistrar ? <CheckIcon /> : undefined}
              sx={{
                mt: 1.5,
                minHeight: 58,
                fontSize: '1.15rem',
                fontWeight: 800,
                borderRadius: '14px',
                '&.Mui-disabled': { bgcolor: 'rgba(255,255,255,0.12)', color: 'rgba(255,255,255,0.7)' },
              }}
            >
              {textoBotonRegistrar}
            </Button>
            <Stack direction="row" sx={{ mt: 0.75, justifyContent: 'center' }}>
              <Button
                size="small"
                disabled={registrarMutation.isPending}
                onClick={cancelarVenta}
                sx={{ color: '#FDBA74', '&.Mui-disabled': { color: 'rgba(255,255,255,0.4)' } }}
              >
                Cancelar venta
              </Button>
            </Stack>
          </Paper>
        </Stack>
      </Box>

      <ConfirmDialog
        open={confirmarCancelar}
        titulo="Cancelar venta"
        mensaje={`Tenés ${lineas.length} artículo(s) cargado(s) en el carrito. Si cancelás, se pierden y no queda ningún registro. ¿Seguro?`}
        confirmarLabel="Sí, cancelar"
        cancelarLabel="Seguir cargando"
        onConfirmar={confirmarCancelarVenta}
        onCancelar={() => setConfirmarCancelar(false)}
      />

      <ErrorDialog mensaje={errorMutacion} onCerrar={() => setErrorMutacion(null)} />

      <Snackbar
        open={!!avisoExito}
        autoHideDuration={4000}
        onClose={() => setAvisoExito(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity="success" variant="filled" onClose={() => setAvisoExito(null)} sx={{ fontWeight: 600 }}>
          {avisoExito}
        </Alert>
      </Snackbar>
    </Stack>
  )
}

// Estilo común de las tarjetas blancas de la pantalla.
const tarjeta = {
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

function Etiqueta({ children }: { children: ReactNode }) {
  return (
    <Typography
      variant="overline"
      sx={{ display: 'block', color: 'text.secondary', fontWeight: 700, lineHeight: 1.6, mb: 1 }}
    >
      {children}
    </Typography>
  )
}

function Mensaje({ tipo, children }: { tipo: 'ok' | 'error'; children: ReactNode }) {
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

function FilaTotal({ etiqueta, valor, color = '#C7D2EA' }: { etiqueta: string; valor: string; color?: string }) {
  return (
    <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 0.5, color, fontSize: '0.9rem' }}>
      <span>{etiqueta}</span>
      <span>{valor}</span>
    </Stack>
  )
}
