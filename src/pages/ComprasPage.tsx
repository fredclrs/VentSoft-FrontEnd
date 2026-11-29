import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import Collapse from '@mui/material/Collapse'
import Switch from '@mui/material/Switch'
import AddIcon from '@mui/icons-material/Add'
import RemoveIcon from '@mui/icons-material/Remove'
import CheckIcon from '@mui/icons-material/CheckRounded'
import WarningIcon from '@mui/icons-material/WarningAmberRounded'
import InventoryIcon from '@mui/icons-material/Inventory2Outlined'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import ExpandLessIcon from '@mui/icons-material/ExpandLess'
import { sonidoAgregado, sonidoError } from '../utils/sonido'
import { CampoEscaneo, Etiqueta, FilaTotal, Mensaje, BarraTotalCelular } from '../components/PuntoDeVenta'
import { useDestelloEscaneo } from '../hooks/useDestelloEscaneo'
import { resaltadoRenglon, sinFlechitasNumericas, tablaCarritoSx, tarjeta } from '../theme/puntoDeVenta'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Chip from '@mui/material/Chip'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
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
import { EntityAutocomplete } from '../components/EntityAutocomplete'
import { SelectorVariantes } from '../components/SelectorVariantes'
import { SelectorModo } from '../components/SelectorModo'
import { EscanerCamara } from '../components/EscanerCamara'
import { ErrorDialog } from '../components/ErrorDialog'
import { CampoNumero } from '../components/CampoNumero'
import { etiquetaArticulo, obtenerUbicacion } from '../utils/articulo'
import { articulosPorCodigo, fraccionDe, costoUnidadSueltaDe, modoAlEscanear } from '../utils/fraccion'
import type { ModoVentaCompra } from '../utils/fraccion'
import { buscarProveedoresTexto } from '../api/proveedores'
import { actualizarPrecioArticulo, articulosApi, buscarArticulos, getStockTodos } from '../api/articulos'
import { familiasApi } from '../api/familias'
import { registrarCompra } from '../api/compras'
import { leerFactura } from '../api/ia'
import { caracteristicasApi } from '../api/caracteristicas'
import { CapturarFoto } from '../components/CapturarFoto'
import { useAuth } from '../auth/AuthContext'
import { getErrorMessage } from '../api/errors'
import { useConfiguracionEmpresa } from '../hooks/useConfiguracionEmpresa'
import type { Proveedor } from '../types/proveedor'
import type { Articulo, ArticuloCaracteristica } from '../types/articulo'
import type { AvisoSinMargen, PrecioSugerido, RegistrarDetalleCompra } from '../types/compra'
import type { LineaFactura } from '../types/ia'

/** Un renglón de la factura leída por IA, con lo que hace falta para revisarlo/confirmarlo en
 * pantalla: si está tildado para agregar, y (solo si es nuevo) los datos que hacen falta
 * completar para poder darlo de alta como Artículo. caracteristicasEditadas arranca con lo que
 * la IA leyó (ya resuelto contra el catálogo del negocio cuando fue posible) pero la persona
 * puede agregar/corregir/quitar filas igual que en el alta manual ("+ Variante"). */
interface LineaFacturaEditable extends LineaFactura {
  seleccionada: boolean
  codigoNuevo: string
  idFamiliaNuevo: number
  caracteristicasEditadas: ArticuloCaracteristica[]
}

interface LineaCompra {
  articulo: Articulo
  cantidad: number
  costoUnitario: number
  lote: string
  fechaVencimiento: string
  /** Solo relevante si articulo.fraccion > 1 (se compra por paquete); si no, es indistinto. */
  modo: ModoVentaCompra
}

function hoyISO(): string {
  return new Date().toISOString().slice(0, 10)
}

/** Convierte lo cargado en un renglón (paquetes o unidades sueltas, según su modo) a unidades
 * reales — es lo que efectivamente suma al stock y se manda al backend. */
function aUnidades(linea: LineaCompra): number {
  return linea.modo === 'caja' ? linea.cantidad * fraccionDe(linea.articulo) : linea.cantidad
}

/** Aviso del renglón si el vencimiento ya pasó o está cerca (30 días o menos). */
function avisoVencimiento(fecha: string): { texto: string; vencido: boolean } | null {
  if (!fecha) return null
  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)
  const vence = new Date(`${fecha}T00:00:00`)
  if (Number.isNaN(vence.getTime())) return null
  const dias = Math.round((vence.getTime() - hoy.getTime()) / 86_400_000)
  if (dias < 0) return { texto: 'Ya está vencido', vencido: true }
  if (dias === 0) return { texto: 'Vence hoy', vencido: false }
  if (dias <= 30) return { texto: `Vence en ${dias} ${dias === 1 ? 'día' : 'días'}`, vencido: false }
  return null
}

/** Costo por unidad real (no por paquete) — el backend siempre trabaja en unidades. */
function costoPorUnidadDe(linea: LineaCompra): number {
  return linea.modo === 'caja' ? linea.costoUnitario / fraccionDe(linea.articulo) : linea.costoUnitario
}

export function ComprasPage() {
  const { usuario } = useAuth()
  const { money, proveedorPorDefecto, permiteCompraACredito, permiteCodigoCompartidoEntreArticulos, tieneClaveApiIA } =
    useConfiguracionEmpresa()
  const queryClient = useQueryClient()

  const [proveedor, setProveedor] = useState<Proveedor | null>(null)
  const [fecha, setFecha] = useState(hoyISO())
  const [referencias, setReferencias] = useState('')
  const [nota, setNota] = useState('')
  const [pagado, setPagado] = useState('0')
  // Arranca SIEMPRE en contado y vuelve a contado después de cada compra: para dejar deuda con
  // el proveedor hay que destildarlo a propósito.
  const [contado, setContado] = useState(true)
  const [lineas, setLineas] = useState<LineaCompra[]>([])
  const [articuloParaAgregar, setArticuloParaAgregar] = useState<Articulo | null>(null)
  const [modoParaAgregar, setModoParaAgregar] = useState<ModoVentaCompra>('caja')
  const [codigoEscaneado, setCodigoEscaneado] = useState('')
  const [errorEscaneo, setErrorEscaneo] = useState<string | null>(null)
  // Cuando el código escaneado tiene más de un artículo (mismo código, distinta talla/color —
  // ver ConfiguracionEmpresa.PermiteCodigoCompartidoEntreArticulos), se elige cuál es acá en vez
  // de agregarlo directo.
  const [variantesParaElegir, setVariantesParaElegir] = useState<Articulo[] | null>(null)
  // Artículo escaneado que se compra suelto o por paquete con el MISMO código: se pregunta.
  const [modoParaElegir, setModoParaElegir] = useState<Articulo | null>(null)
  // Lector con la cámara del dispositivo (útil en celular, sin lector físico).
  const [escanerCamaraAbierto, setEscanerCamaraAbierto] = useState(false)
  const [errorMutacion, setErrorMutacion] = useState<string | null>(null)
  const [preciosSugeridos, setPreciosSugeridos] = useState<PrecioSugerido[] | null>(null)
  // Por defecto todos marcados para aplicar — el cajero desmarca los que no quiere.
  const [preciosAceptados, setPreciosAceptados] = useState<Record<number, boolean>>({})
  // El precio sugerido se puede redondear antes de confirmar (ej. 27500 -> 28000) — arranca
  // igual al calculado, pero es editable; vacío = todavía no lo tocaron, usa el sugerido.
  const [preciosEditados, setPreciosEditados] = useState<Record<number, number>>({})
  const [errorPrecios, setErrorPrecios] = useState<string | null>(null)
  const [avisosSinMargen, setAvisosSinMargen] = useState<AvisoSinMargen[] | null>(null)
  const [avisoExito, setAvisoExito] = useState<string | null>(null)
  // Factura leída con IA — mientras no es null, se muestra el diálogo de revisión (ver
  // leerFacturaMutation/confirmarFacturaMutation más abajo). Ver ConfiguracionEmpresa.tieneClaveApiIA
  // para por qué el botón que dispara esto puede no estar visible.
  const [lineasFactura, setLineasFactura] = useState<LineaFacturaEditable[] | null>(null)
  const scanInputRef = useRef<HTMLInputElement>(null)
  // Panel de la derecha: la barra fija del celular lleva hasta acá si falta algo.
  const panelCobroRef = useRef<HTMLDivElement>(null)
  // Respuesta visual al escanear (igual que en Ventas): cuadro verde/naranja un instante,
  // mensaje debajo y el renglón recién agregado resaltado.
  const { destello: destelloEscaneo, marcar: marcarDestello } = useDestelloEscaneo()
  const [avisoEscaneo, setAvisoEscaneo] = useState<string | null>(null)
  const [ultimaLinea, setUltimaLinea] = useState<{ idArticulo: number; modo: ModoVentaCompra; n: number } | null>(null)
  const [masDatosAbierto, setMasDatosAbierto] = useState(false)
  // Lote y vencimiento: muchos rubros (ropa, ferretería) no los usan, así que las columnas se
  // muestran solo si el negocio las prende (se recuerda en este navegador) o si alguna línea ya
  // tiene lote/vencimiento cargado.
  const [lotesActivados, setLotesActivados] = useState<boolean>(() => {
    try {
      return localStorage.getItem('compras.mostrarLotes') === '1'
    } catch {
      return false
    }
  })
  // Con la cámara el sistema hace el pitido de "agregado" (el lector físico ya pita solo).
  const origenEscaneoRef = useRef<'lector' | 'camara'>('lector')

  // Solo para resolver código/descripción al agregar por escaneo; no es historial.
  const articulosQuery = useQuery({ queryKey: ['articulos'], queryFn: () => articulosApi.search() })

  /** Nombre del artículo para los avisos de precio después de guardar (que del backend solo
   * traen el id y el código): "código — descripción (variante)", así se sabe qué producto es. */
  function nombreArticulo(idArticulo: number, codigo: string): string {
    const a = (articulosQuery.data ?? []).find((x) => x.id === idArticulo)
    return a ? etiquetaArticulo(a, permiteCodigoCompartidoEntreArticulos) : codigo
  }
  // Solo hace falta si la IA encuentra productos nuevos en la factura (para elegirles Familia).
  const familiasQuery = useQuery({ queryKey: ['familias'], queryFn: () => familiasApi.search() })
  // Catálogo de atributos del negocio (talla/color en indumentaria, u otros según el rubro) —
  // para completar/corregir las Caracteristicas que la IA leyó de la factura.
  const caracteristicasQuery = useQuery({ queryKey: ['caracteristicas'], queryFn: () => caracteristicasApi.search() })
  // Solo para mostrar el stock actual en el selector de variantes (ver más abajo) — a diferencia
  // de Ventas, acá no bloquea nada (comprar no depende del stock).
  const stockQuery = useQuery({ queryKey: ['stock', 'todos'], queryFn: getStockTodos })
  const stockPorArticulo = useMemo(
    () => new Map((stockQuery.data ?? []).map((s) => [s.idArticulo, s.stockActual])),
    [stockQuery.data],
  )

  const total = useMemo(() => lineas.reduce((acc, l) => acc + l.cantidad * l.costoUnitario, 0), [lineas])


  // El lector de código de barras funciona como un teclado: "escribe" el código
  // y manda Enter solo. Enfocamos este campo al entrar y después de cada compra
  // para poder seguir escaneando sin tocar el mouse.
  useEffect(() => {
    const id = setTimeout(() => scanInputRef.current?.focus(), 100)
    return () => clearTimeout(id)
  }, [])

  // Si el negocio no compra a crédito (Configuración → Datos del negocio), la compra siempre se
  // comporta como al contado, sin importar el estado del checkbox (que además queda bloqueado).
  const contadoEfectivo = !permiteCompraACredito || contado

  // "Contado" carga el pagado = total solo (y lo mantiene al día si cambia el total).
  // Con el checkbox destildado el monto se escribe a mano, pero igual lo topamos a
  // que nunca quede pagando de más si sacás un artículo y el total baja de lo tipeado.
  useEffect(() => {
    if (contadoEfectivo) {
      setPagado(String(total))
    } else {
      setPagado((prev) => (Number(prev) > total ? String(total) : prev))
    }
  }, [contadoEfectivo, total])

  // Proveedor por defecto (Configuración → Datos del negocio): se precarga UNA sola vez, apenas
  // termina de llegar la configuración. A propósito NO reacciona cada vez que "proveedor" queda
  // en null: si dependiera de eso, cada vez que se lo borrara a mano para buscar a otro, se lo
  // volvería a pisar solo antes de poder elegir el nuevo. El re-preseleccionado después de cada
  // compra lo hace resetearCompra() directamente, no este efecto.
  const proveedorDefectoCargadoRef = useRef(false)
  useEffect(() => {
    if (!proveedorDefectoCargadoRef.current && proveedorPorDefecto) {
      proveedorDefectoCargadoRef.current = true
      setProveedor((actual) => actual ?? proveedorPorDefecto)
    }
  }, [proveedorPorDefecto])

  function resetearCompra() {
    // "Contado" vuelve SIEMPRE a tildado: si una compra quedó a crédito, la siguiente no puede
    // quedar a crédito sin querer.
    setContado(true)
    setProveedor(proveedorPorDefecto)
    setFecha(hoyISO())
    setReferencias('')
    setNota('')
    setPagado('0')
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
    marcarDestello('error')
    sonidoError()
  }

  const registrarMutation = useMutation({
    mutationFn: () => {
      if (!proveedor || !usuario) throw new Error('Falta seleccionar un proveedor.')
      if (
        !(!permiteCompraACredito || contado) &&
        proveedorPorDefecto &&
        proveedor.id === proveedorPorDefecto.id
      )
        throw new Error('Elegí el proveedor al que le quedás debiendo.')
      if (lineas.length === 0) throw new Error('Agregá al menos un artículo.')

      // El backend siempre trabaja en unidades: acá se convierte lo cargado (paquetes o
      // unidades sueltas, según el modo de cada renglón) antes de mandarlo.
      const detalles: RegistrarDetalleCompra[] = lineas.map((l) => ({
        idArticulo: l.articulo.id,
        cantidad: aUnidades(l),
        costoUnitario: costoPorUnidadDe(l),
        lote: l.lote || undefined,
        fechaVencimiento: l.fechaVencimiento ? new Date(l.fechaVencimiento).toISOString() : undefined,
      }))

      return registrarCompra({
        fecha: new Date(fecha).toISOString(),
        referencias: referencias || undefined,
        nota: nota || undefined,
        idProveedor: proveedor.id,
        idUsuario: usuario.id,
        pagado: Number(pagado) || 0,
        detalles,
      })
    },
    onSuccess: (compra) => {
      queryClient.invalidateQueries({ queryKey: ['compras', 'byProveedor', proveedor?.id] })
      queryClient.invalidateQueries({ queryKey: ['reportes', 'stockBajo'] })
      queryClient.invalidateQueries({ queryKey: ['articulos'] })
      // Sin esto, si después de esta compra se va a Ventas sin recargar la página, el
      // stock que se usa ahí para bloquear "Agregar" seguía siendo el de antes de comprar
      // (podía mostrar "Sin stock" en un artículo que esta misma compra acaba de reponer).
      queryClient.invalidateQueries({ queryKey: ['stock', 'todos'] })

      setAvisoExito(`Compra #${compra.id} registrada correctamente.`)
      if (compra.preciosSugeridos.length > 0) {
        setPreciosSugeridos(compra.preciosSugeridos)
        setPreciosAceptados(Object.fromEntries(compra.preciosSugeridos.map((p) => [p.idArticulo, true])))
        setPreciosEditados({})
      }
      if (compra.avisosSinMargen.length > 0) {
        setAvisosSinMargen(compra.avisosSinMargen)
      }
      resetearCompra()
    },
    onError: (err) => setErrorMutacion(getErrorMessage(err)),
  })

  const aplicarPreciosMutation = useMutation({
    mutationFn: async () => {
      const aceptados = (preciosSugeridos ?? []).filter((p) => preciosAceptados[p.idArticulo])
      await Promise.all(
        aceptados.map((p) => actualizarPrecioArticulo(p.idArticulo, preciosEditados[p.idArticulo] ?? p.precioSugerido)),
      )
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['articulos'] })
      setPreciosSugeridos(null)
      setPreciosAceptados({})
      setPreciosEditados({})
    },
    onError: (err) => setErrorPrecios(getErrorMessage(err)),
  })

  const leerFacturaMutation = useMutation({
    mutationFn: leerFactura,
    onSuccess: (lineas) => {
      setLineasFactura(
        lineas.map((l) => ({
          ...l,
          seleccionada: true,
          // Si es variante nueva de un grupo ya existente, el Código/Familia ya se conocen —
          // se precargan (y quedan fijos en la pantalla) en vez de pedírselos a la persona.
          codigoNuevo: l.codigoGrupo ?? '',
          idFamiliaNuevo: l.idFamiliaGrupo ?? 0,
          caracteristicasEditadas: l.caracteristicas.map((c) => ({
            id: 0,
            idCaracteristica: c.idCaracteristica || caracteristicasQuery.data?.[0]?.id || 0,
            nombreCaracteristica: c.nombreCaracteristica,
            valor: c.valor,
          })),
        })),
      )
    },
    onError: (err) => setErrorMutacion(getErrorMessage(err)),
  })

  /** El "Tamaño" que exige la base se arma solo uniendo los valores de las características de
   * la línea (ej. "40 · Azul") — mismo criterio que tamanoDeFila en el alta manual. */
  function tamanoDeLineaFactura(linea: LineaFacturaEditable): string {
    return linea.caracteristicasEditadas
      .map((c) => c.valor.trim())
      .filter(Boolean)
      .join(' · ')
  }

  function agregarCaracteristicaLineaFactura(index: number) {
    const primera = caracteristicasQuery.data?.[0]
    if (!primera) return
    actualizarLineaFactura(index, {
      caracteristicasEditadas: [
        ...(lineasFactura?.[index]?.caracteristicasEditadas ?? []),
        { id: 0, idCaracteristica: primera.id, nombreCaracteristica: primera.nombreCaracteristica, valor: '' },
      ],
    })
  }

  function actualizarCaracteristicaLineaFactura(
    index: number,
    indexCaract: number,
    cambios: Partial<ArticuloCaracteristica>,
  ) {
    setLineasFactura((prev) =>
      prev
        ? prev.map((l, i) => {
            if (i !== index) return l
            const copia = [...l.caracteristicasEditadas]
            copia[indexCaract] = { ...copia[indexCaract], ...cambios }
            return { ...l, caracteristicasEditadas: copia }
          })
        : prev,
    )
  }

  function quitarCaracteristicaLineaFactura(index: number, indexCaract: number) {
    setLineasFactura((prev) =>
      prev
        ? prev.map((l, i) =>
            i === index
              ? { ...l, caracteristicasEditadas: l.caracteristicasEditadas.filter((_, j) => j !== indexCaract) }
              : l,
          )
        : prev,
    )
  }

  /** Da de alta los productos nuevos/variantes nuevas que vinieron marcados en la factura (uno
   * por uno, para poder usar el Id que devuelve cada alta) y agrega TODAS las líneas tildadas
   * (nuevas + existentes) al carrito de esta compra — no toca registrarCompra ni el resto del
   * flujo, la IA solo termina llenando "lineas" igual que ya hace el escaneo/búsqueda manual. */
  const confirmarFacturaMutation = useMutation({
    mutationFn: async () => {
      const seleccionadas = (lineasFactura ?? []).filter((l) => l.seleccionada)
      for (const linea of seleccionadas) {
        if (linea.esNuevo || linea.esVarianteNueva) {
          const nuevoArticulo = await articulosApi.create({
            codigo: linea.codigoNuevo,
            descripcion: linea.descripcion,
            tamano: tamanoDeLineaFactura(linea),
            unidadMedida: '',
            fraccion: 1,
            precio: linea.costoUnitario,
            costo: linea.costoUnitario,
            precioUnidadSuelta: undefined,
            margenGanancia: undefined,
            stockMinimo: undefined,
            stockIdeal: undefined,
            imagen: '',
            idFamilia: linea.idFamiliaNuevo,
            idPromocion: undefined,
            caracteristicas: linea.caracteristicasEditadas
              .filter((c) => c.valor.trim())
              .map((c) => ({ ...c, valor: c.valor.trim() })),
          })
          agregarLineaDesdeIA(nuevoArticulo, linea.cantidad, linea.costoUnitario)
        } else {
          const articuloExistente = articulosQuery.data?.find((a) => a.id === linea.idArticuloExistente)
          if (articuloExistente) agregarLineaDesdeIA(articuloExistente, linea.cantidad, linea.costoUnitario)
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['articulos'] })
      setLineasFactura(null)
    },
    onError: (err) => setErrorMutacion(getErrorMessage(err)),
  })

  /**
   * Agrega el artículo a la compra. Si ya había un renglón de ese artículo SIN lote cargado
   * todavía y en el MISMO modo (paquete o suelto), suma una unidad ahí en vez de duplicar
   * (conveniente para escanear varias unidades seguidas de la misma partida). Pero si ese
   * renglón ya tiene un lote puesto, se crea uno nuevo aparte — así una misma compra puede
   * traer el mismo artículo en lotes distintos (con su propio vencimiento cada uno), típico
   * en farmacia.
   */
  function agregarOIncrementarLinea(articulo: Articulo, modo: ModoVentaCompra = 'caja') {
    const costoUnitario = modo === 'caja' ? articulo.costo : costoUnidadSueltaDe(articulo)
    const existente = lineas.find((l) => l.articulo.id === articulo.id && !l.lote && l.modo === modo)
    const nombre = articulo.descripcion ?? articulo.codigo
    setAvisoEscaneo(existente ? `Sumado: ${nombre} (x${existente.cantidad + 1})` : `Agregado: ${nombre}`)
    setUltimaLinea((prev) => ({ idArticulo: articulo.id, modo, n: (prev?.n ?? 0) + 1 }))
    marcarDestello('ok')
    if (origenEscaneoRef.current === 'camara') sonidoAgregado()
    setLineas((prev) => {
      const index = prev.findIndex((l) => l.articulo.id === articulo.id && !l.lote && l.modo === modo)
      if (index === -1) {
        return [...prev, { articulo, cantidad: 1, costoUnitario, lote: '', fechaVencimiento: '', modo }]
      }
      const copia = [...prev]
      copia[index] = { ...copia[index], cantidad: copia[index].cantidad + 1 }
      return copia
    })
  }

  function actualizarLineaFactura(index: number, cambios: Partial<LineaFacturaEditable>) {
    setLineasFactura((prev) => (prev ? prev.map((l, i) => (i === index ? { ...l, ...cambios } : l)) : prev))
  }

  const lineasFacturaListasParaConfirmar =
    (lineasFactura ?? []).some((l) => l.seleccionada) &&
    (lineasFactura ?? [])
      .filter((l) => l.seleccionada && l.esNuevo)
      .every((l) => l.codigoNuevo.trim() && l.idFamiliaNuevo > 0 && tamanoDeLineaFactura(l)) &&
    (lineasFactura ?? [])
      .filter((l) => l.seleccionada && l.esVarianteNueva)
      .every((l) => tamanoDeLineaFactura(l))

  function agregarLinea() {
    if (!articuloParaAgregar) return
    origenEscaneoRef.current = 'lector'
    agregarOIncrementarLinea(articuloParaAgregar, modoParaAgregar)
    setArticuloParaAgregar(null)
    setModoParaAgregar('caja')
    enfocarEscaner()
  }

  /** Igual que agregarOIncrementarLinea, pero con cantidad/costo puntuales en vez de sumar de a
   * 1 — para cuando la IA (factura leída por foto) ya trae la cantidad y el costo de la línea. */
  function agregarLineaDesdeIA(articulo: Articulo, cantidad: number, costoUnitario: number) {
    setLineas((prev) => {
      const index = prev.findIndex((l) => l.articulo.id === articulo.id && !l.lote && l.modo === 'caja')
      if (index === -1) {
        return [...prev, { articulo, cantidad, costoUnitario, lote: '', fechaVencimiento: '', modo: 'caja' }]
      }
      const copia = [...prev]
      copia[index] = { ...copia[index], cantidad: copia[index].cantidad + cantidad }
      return copia
    })
  }

  function elegirVariante(articulo: Articulo, codigoEscaneado: string = articulo.codigo) {
    // Suelto o caja según qué código se escaneó (ver modoAlEscanear); si el mismo código sirve
    // para las dos formas, se pregunta con SelectorModo. Las variantes del selector comparten
    // el código de la unidad.
    const modo = modoAlEscanear(articulo, codigoEscaneado)
    if (modo === null) setModoParaElegir(articulo)
    else agregarOIncrementarLinea(articulo, modo)
    setErrorEscaneo(null)
    setVariantesParaElegir(null)
  }

  function elegirModo(modo: ModoVentaCompra) {
    if (!modoParaElegir) return
    agregarOIncrementarLinea(modoParaElegir, modo)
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
      elegirVariante(coincidencias[0], codigo)
    } else {
      // Mismo código, varias variantes (talla/color) — se elige acá en vez de agregar directo.
      setVariantesParaElegir(coincidencias)
      setErrorEscaneo(null)
    }
  }

  /** Lo que pasa al "enviar" el cuadro de escaneo (Enter físico, tecla "Ir" del celular, o el
   * submit nativo del <form> que lo envuelve — ver por qué en el form de más abajo). */
  function manejarEnvioEscaneo() {
    procesarCodigo(codigoEscaneado)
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

    // "¿Suelto o por paquete?" abierto: 1 = suelto, 2 = paquete, Enter = paquete (al proveedor
    // normalmente se le compra por paquete), Escape = descartar.
    if (modoParaElegir) {
      if (e.key === 'Escape') {
        e.preventDefault()
        setModoParaElegir(null)
        return
      }
      if (e.key === '1' || e.key === '2' || e.key === 'Enter') {
        e.preventDefault()
        elegirModo(e.key === '1' ? 'unidad' : 'caja')
        return
      }
      // Empezó a escanear otro producto sin contestar: cuenta como Enter (paquete) y la tecla
      // sigue de largo al cuadro, así el código siguiente entra completo.
      if (e.key.length === 1) {
        elegirModo('caja')
        return
      }
      return
    }

    if (e.key !== 'Enter') return
    e.preventDefault()
    manejarEnvioEscaneo()
  }

  function actualizarLinea(index: number, cambios: Partial<LineaCompra>) {
    setLineas((prev) => prev.map((l, i) => (i === index ? { ...l, ...cambios } : l)))
  }

  function quitarLinea(index: number) {
    setLineas((prev) => prev.filter((_, i) => i !== index))
  }

  // ---------------------------------------------------------------------------------------------
  // Vista: dos columnas — a la izquierda el escáner y la lista, a la derecha proveedor y total.
  // ---------------------------------------------------------------------------------------------

  const hayLotesCargados = lineas.some((l) => l.lote || l.fechaVencimiento)
  const mostrarLotes = lotesActivados || hayLotesCargados

  function alternarLotes(activar: boolean) {
    setLotesActivados(activar)
    try {
      localStorage.setItem('compras.mostrarLotes', activar ? '1' : '0')
    } catch {
      // Sin almacenamiento disponible: solo dura mientras la pantalla esté abierta.
    }
  }

  // Una deuda tiene que quedar a nombre de un proveedor real: no se puede dejar a crédito con el
  // proveedor por defecto (el genérico, ej. "Proveedor varios").
  const esCompraACredito = !contadoEfectivo
  const debeAlProveedorGenerico =
    esCompraACredito && !!proveedor && !!proveedorPorDefecto && proveedor.id === proveedorPorDefecto.id
  const puedeRegistrar = !registrarMutation.isPending && !!proveedor && lineas.length > 0 && !debeAlProveedorGenerico
  const textoBotonRegistrar = registrarMutation.isPending
    ? 'Registrando…'
    : !proveedor
      ? 'Elegí el proveedor'
      : debeAlProveedorGenerico
        ? 'Elegí el proveedor al que le debés'
        : lineas.length === 0
          ? 'Escaneá un producto'
          : esCompraACredito
            ? 'Registrar compra a crédito'
            : 'Registrar compra'
  const pagadoAhora = Number(pagado) || 0

  return (
    <Stack spacing={2} sx={{ ...sinFlechitasNumericas, pb: { xs: 11, lg: 0 } }}>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) 360px' },
          gap: 2.5,
          alignItems: 'start',
        }}
      >
        {/* ===================== Columna izquierda: escáner + lista ===================== */}
        <Stack spacing={2} sx={{ minWidth: 0 }}>
          <Typography variant="h5">Nueva compra</Typography>

          {errorMutacion && <Alert severity="error">{errorMutacion}</Alert>}

          <Paper variant="outlined" sx={{ ...tarjeta, p: 2 }}>
            <CampoEscaneo
              inputRef={scanInputRef}
              value={codigoEscaneado}
              onChange={setCodigoEscaneado}
              onKeyDown={handleScanKeyDown}
              onEnviar={() => {
                if (!variantesParaElegir && !modoParaElegir) manejarEnvioEscaneo()
              }}
              destello={destelloEscaneo}
              camaraAbierta={escanerCamaraAbierto}
              onAlternarCamara={() => setEscanerCamaraAbierto((v) => !v)}
              placeholder="Escaneá la mercadería que llegó…"
            />

            <Box sx={{ mt: 1.25, minHeight: 34, display: 'flex', alignItems: 'center' }}>
              {errorEscaneo ? (
                <Mensaje tipo="error">{errorEscaneo}</Mensaje>
              ) : avisoEscaneo ? (
                <Mensaje tipo="ok">{avisoEscaneo}</Mensaje>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  El lector agrega el artículo solo. Si escaneás el mismo varias veces, suma la cantidad.
                </Typography>
              )}
            </Box>

            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr auto' }, gap: 1.5, mt: 1.5 }}>
              <EntityAutocomplete
                label="…o buscar por código o descripción"
                size="small"
                queryKey="articulos-autocomplete-compra"
                searchFn={buscarArticulos}
                getLabel={(a: Articulo) => etiquetaArticulo(a, permiteCodigoCompartidoEntreArticulos)}
                getSecondaryLabel={(a: Articulo) => {
                  const ubicacion = obtenerUbicacion(a)
                  return `Costo: ${money(a.costo)}${ubicacion ? ` · Ubicación: ${ubicacion}` : ''}`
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
                disabled={!articuloParaAgregar}
                sx={{ height: 40 }}
              >
                Agregar
              </Button>
            </Box>

            {tieneClaveApiIA && (
              <Box sx={{ mt: 1.5 }}>
                <CapturarFoto
                  label={leerFacturaMutation.isPending ? 'Leyendo factura…' : 'Leer factura con foto'}
                  disabled={leerFacturaMutation.isPending}
                  onFoto={(imagen) => leerFacturaMutation.mutate(imagen)}
                />
              </Box>
            )}
          </Paper>

          {/* Cámara embebida en la página (no pantalla completa) — la lista de la compra sigue
              visible mientras se escanea. Se pausa sola mientras el selector de variantes está
              abierto. */}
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
              stockPorArticulo={stockPorArticulo}
              onElegir={elegirVariante}
              onCerrar={() => setVariantesParaElegir(null)}
            />
          )}

          {modoParaElegir && (
            <SelectorModo
              articulo={modoParaElegir}
              opciones={[
                { modo: 'unidad', etiqueta: `Unidad suelta — ${money(costoUnidadSueltaDe(modoParaElegir))}` },
                { modo: 'caja', etiqueta: `Paquete x${fraccionDe(modoParaElegir)} — ${money(modoParaElegir.costo)}` },
              ]}
              porDefecto="caja"
              onElegir={elegirModo}
              onCerrar={() => setModoParaElegir(null)}
            />
          )}

          {/* Solo aparece para artículos que se compran por paquete (fracción > 1) — el resto de
              los negocios (ropa, ferretería, etc.) nunca ve este selector. */}
          {articuloParaAgregar && fraccionDe(articuloParaAgregar) > 1 && (
            <Box sx={{ maxWidth: 280 }}>
              <TextField
                select
                label="Comprar por"
                size="small"
                fullWidth
                value={modoParaAgregar}
                onChange={(e) => setModoParaAgregar(e.target.value as ModoVentaCompra)}
              >
                <MenuItem value="caja">Paquete (x{fraccionDe(articuloParaAgregar)} — {money(articuloParaAgregar.costo)})</MenuItem>
                <MenuItem value="unidad">Unidad suelta ({money(costoUnidadSueltaDe(articuloParaAgregar))})</MenuItem>
              </TextField>
            </Box>
          )}

          {/* Lista de la compra */}
          <Paper variant="outlined" sx={{ ...tarjeta, overflow: 'hidden' }}>
            <Stack
              direction="row"
              sx={{ px: 2.5, py: 1.25, alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}
            >
              <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
                <InventoryIcon color="primary" />
                <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                  Mercadería
                </Typography>
                <Chip size="small" color="primary" label={lineas.length} sx={{ fontWeight: 700, minWidth: 28 }} />
              </Stack>
              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={mostrarLotes}
                    disabled={hayLotesCargados}
                    onChange={(e) => alternarLotes(e.target.checked)}
                  />
                }
                label="Lote y vencimiento"
                sx={{ mr: 0, '& .MuiFormControlLabel-label': { fontSize: '0.875rem' } }}
              />
            </Stack>

            <TableContainer sx={{ borderRadius: 0 }}>
              <Table size="small" sx={tablaCarritoSx(mostrarLotes ? 720 : 520, mostrarLotes)}>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ pl: 2.5 }}>Artículo</TableCell>
                    <TableCell align="center">Cantidad</TableCell>
                    <TableCell align="right">Costo unit.</TableCell>
                    {mostrarLotes && <TableCell>Lote / vencimiento</TableCell>}
                    <TableCell align="right">Subtotal</TableCell>
                    <TableCell align="right" />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {lineas.length === 0 && (
                    <TableRow>
                      <TableCell className="c-vacio" colSpan={mostrarLotes ? 6 : 5} align="center" sx={{ py: 6, borderBottom: 0 }}>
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
                          <InventoryIcon sx={{ fontSize: 32 }} />
                        </Box>
                        <Typography sx={{ fontWeight: 700 }}>Todavía no cargaste mercadería</Typography>
                        <Typography variant="body2" color="text.secondary">
                          Escaneá los productos que llegaron{tieneClaveApiIA ? ' o leé la factura con una foto' : ''}.
                        </Typography>
                      </TableCell>
                    </TableRow>
                  )}
                  {lineas.map((linea, index) => {
                    // Costo que tenía el artículo antes de esta compra (en la unidad del renglón):
                    // si el de la factura es distinto, se avisa en el renglón (naranja si subió).
                    const costoAnterior = linea.modo === 'caja' ? linea.articulo.costo : costoUnidadSueltaDe(linea.articulo)
                    const cambioCosto = Math.abs(linea.costoUnitario - costoAnterior) >= 0.005 && costoAnterior > 0
                    const vencimiento = avisoVencimiento(linea.fechaVencimiento)
                    const esUltima =
                      !!ultimaLinea &&
                      ultimaLinea.idArticulo === linea.articulo.id &&
                      ultimaLinea.modo === linea.modo &&
                      !linea.lote
                    return (
                      <TableRow key={index} sx={esUltima ? resaltadoRenglon(ultimaLinea!.n) : undefined}>
                        <TableCell className="c-art" sx={{ pl: 2.5 }}>
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>
                            {etiquetaArticulo(linea.articulo, permiteCodigoCompartidoEntreArticulos)}
                          </Typography>
                          {fraccionDe(linea.articulo) > 1 && (
                            <Chip
                              size="small"
                              variant="outlined"
                              sx={{ height: 22, mt: 0.5 }}
                              label={linea.modo === 'caja' ? `Paquete (x${fraccionDe(linea.articulo)})` : 'Unidad suelta'}
                            />
                          )}
                        </TableCell>
                        <TableCell className="c-cant" align="center" sx={{ width: 150, px: 0.5 }}>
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
                              onChange={(cantidad) => actualizarLinea(index, { cantidad })}
                              sx={{ width: 58 }}
                              slotProps={{ htmlInput: { min: 1, style: { textAlign: 'center', fontWeight: 700 } } }}
                            />
                            <IconButton
                              size="small"
                              color="primary"
                              aria-label="Sumar uno"
                              onClick={() => {
                                actualizarLinea(index, { cantidad: linea.cantidad + 1 })
                                enfocarEscaner()
                              }}
                            >
                              <AddIcon fontSize="small" />
                            </IconButton>
                          </Stack>
                        </TableCell>
                        <TableCell className="c-precio" align="right" sx={{ width: 120, px: 0.5 }}>
                          <CampoNumero
                            size="small"
                            value={linea.costoUnitario}
                            onChange={(costoUnitario) => actualizarLinea(index, { costoUnitario })}
                            slotProps={{ htmlInput: { style: { textAlign: 'right' } } }}
                          />
                          {cambioCosto && (
                            <Typography
                              variant="caption"
                              sx={{
                                display: 'block',
                                mt: 0.25,
                                fontWeight: 600,
                                color: linea.costoUnitario > costoAnterior ? 'warning.dark' : 'success.dark',
                              }}
                            >
                              {linea.costoUnitario > costoAnterior ? '▲' : '▼'} antes {money(costoAnterior)}
                            </Typography>
                          )}
                        </TableCell>
                        {mostrarLotes && (
                          <TableCell className="c-lote" sx={{ width: 250 }}>
                            <Stack direction="row" spacing={1}>
                              <TextField
                                size="small"
                                placeholder="Lote"
                                value={linea.lote}
                                onChange={(e) => actualizarLinea(index, { lote: e.target.value })}
                                sx={{ width: 95 }}
                                slotProps={{ htmlInput: { 'aria-label': 'Lote' } }}
                              />
                              <TextField
                                size="small"
                                type="date"
                                value={linea.fechaVencimiento}
                                onChange={(e) => actualizarLinea(index, { fechaVencimiento: e.target.value })}
                                sx={{ width: 145 }}
                                slotProps={{ htmlInput: { 'aria-label': 'Fecha de vencimiento' } }}
                              />
                            </Stack>
                            {vencimiento && (
                              <Typography
                                variant="caption"
                                sx={{ display: 'block', mt: 0.25, fontWeight: 700, color: vencimiento.vencido ? 'error.main' : 'warning.dark' }}
                              >
                                {vencimiento.texto}
                              </Typography>
                            )}
                          </TableCell>
                        )}
                        <TableCell className="c-sub" align="right" sx={{ whiteSpace: 'nowrap' }}>
                          <Typography variant="body2" sx={{ fontWeight: 700 }}>
                            {money(linea.cantidad * linea.costoUnitario)}
                          </Typography>
                        </TableCell>
                        <TableCell className="c-del" align="right" sx={{ width: 52 }}>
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
                  Total <b style={{ color: '#0F172A' }}>{money(total)}</b>
                </Typography>
              </Stack>
            )}
          </Paper>
        </Stack>

        {/* ===================== Columna derecha: proveedor + total ===================== */}
        {/* En pantallas anchas queda fija al costado: el total y el botón siempre a la vista. */}
        <Stack
          spacing={2}
          ref={panelCobroRef}
          sx={{ position: { lg: 'sticky' }, top: { lg: 88 }, maxHeight: { lg: 'calc(100vh - 108px)' } }}
        >
          <Stack
            spacing={2}
            sx={{ flex: '1 1 auto', minHeight: 0, overflowY: { lg: 'auto' }, mx: { lg: -0.5 }, px: { lg: 0.5 }, pb: { lg: 0.5 } }}
          >
            <Paper variant="outlined" sx={{ ...tarjeta, p: 2 }}>
              <Stack spacing={1.5}>
                <EntityAutocomplete
                  label="Proveedor (nombre o NIT)"
                  size="small"
                  queryKey="proveedores-autocomplete-compras"
                  searchFn={buscarProveedoresTexto}
                  getLabel={(p: Proveedor) => p.nombre}
                  getSecondaryLabel={(p: Proveedor) => p.nit ?? undefined}
                  getId={(p: Proveedor) => p.id}
                  value={proveedor}
                  onChange={setProveedor}
                />
                <TextField
                  label="N° comprobante proveedor"
                  size="small"
                  fullWidth
                  placeholder="Ej: Factura 00123"
                  value={referencias}
                  onChange={(e) => setReferencias(e.target.value)}
                />
              </Stack>
            </Paper>

            {/* "Contado" / "Pagado ahora" solo si el negocio compra a crédito: si no, la compra
                siempre se paga completa y no hay nada que elegir. */}
            {permiteCompraACredito && (
              <Paper variant="outlined" sx={{ ...tarjeta, p: 2 }}>
                <Etiqueta>Pago al proveedor</Etiqueta>
                <FormControlLabel
                  control={
                    <Checkbox
                      size="small"
                      checked={contadoEfectivo}
                      onChange={(e) => {
                        const checked = e.target.checked
                        setContado(checked)
                        if (!checked) setPagado('0')
                      }}
                    />
                  }
                  label="Contado (pago todo ahora)"
                />
                {!contadoEfectivo && (
                  <TextField
                    label="Pagado ahora"
                    type="number"
                    size="small"
                    fullWidth
                    value={pagado}
                    onChange={(e) => setPagado(e.target.value)}
                    helperText="0 = compra a crédito"
                    sx={{ mt: 1 }}
                  />
                )}
              </Paper>
            )}

            <Paper variant="outlined" sx={{ ...tarjeta, p: 2 }}>
              <Button
                size="small"
                onClick={() => setMasDatosAbierto((v) => !v)}
                endIcon={masDatosAbierto ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                sx={{ px: 0.5 }}
              >
                Fecha y nota
                {!masDatosAbierto && (nota || fecha !== hoyISO()) ? ' (cargados)' : ''}
              </Button>
              <Collapse in={masDatosAbierto}>
                <Stack spacing={1.5} sx={{ mt: 1.5 }}>
                  <TextField
                    label="Fecha"
                    type="date"
                    size="small"
                    fullWidth
                    value={fecha}
                    onChange={(e) => setFecha(e.target.value)}
                    slotProps={{ inputLabel: { shrink: true } }}
                  />
                  <TextField label="Nota" size="small" fullWidth multiline minRows={1} value={nota} onChange={(e) => setNota(e.target.value)} />
                </Stack>
              </Collapse>
            </Paper>
          </Stack>

          {/* Total + botón principal: siempre a la vista (azul, para no confundirse con el verde
              de cobrar en Ventas). */}
          <Paper
            variant="outlined"
            sx={{
              ...tarjeta,
              p: 2.25,
              flexShrink: 0,
              // Compra a crédito: la tarjeta pasa a naranja, imposible confundirla con una normal.
              bgcolor: esCompraACredito ? '#FFF7ED' : '#EEF3FF',
              borderColor: esCompraACredito ? '#FDBA74' : '#C9D6FF',
              borderWidth: esCompraACredito ? 2 : 1,
            }}
          >
            {esCompraACredito && (
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1, color: 'warning.dark' }}>
                <WarningIcon fontSize="small" />
                <Typography sx={{ fontWeight: 800, letterSpacing: '0.06em', fontSize: '0.85rem' }}>COMPRA A CRÉDITO</Typography>
              </Stack>
            )}
            {esCompraACredito && debeAlProveedorGenerico && (
              <Alert severity="warning" sx={{ mb: 1 }}>
                Para dejar deuda, elegí arriba el proveedor real.
              </Alert>
            )}
            <Stack direction="row" sx={{ alignItems: 'flex-end', justifyContent: 'space-between' }}>
              <Typography sx={{ fontWeight: 600, color: 'text.secondary', pb: 0.5 }}>TOTAL</Typography>
              <Typography
                sx={{ fontWeight: 800, fontSize: { xs: '2rem', sm: '2.3rem' }, lineHeight: 1.1, letterSpacing: '-0.03em', color: 'primary.dark' }}
              >
                {money(total)}
              </Typography>
            </Stack>
            {esCompraACredito && (
              <Box sx={{ mt: 1, pt: 1, borderTop: '1px solid #FED7AA' }}>
                <FilaTotal etiqueta="Paga ahora" valor={money(pagadoAhora)} color="#3A4560" />
                <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'baseline', color: 'warning.dark' }}>
                  <Typography sx={{ fontWeight: 700 }}>Queda debiendo al proveedor</Typography>
                  <Typography sx={{ fontWeight: 800, fontSize: '1.3rem' }}>{money(Math.max(0, total - pagadoAhora))}</Typography>
                </Stack>
              </Box>
            )}
            <Button
              fullWidth
              variant="contained"
              color={esCompraACredito ? 'warning' : 'primary'}
              size="large"
              disabled={!puedeRegistrar}
              onClick={() => registrarMutation.mutate()}
              startIcon={puedeRegistrar ? <CheckIcon /> : undefined}
              sx={{ mt: 1.5, minHeight: 58, fontSize: '1.15rem', fontWeight: 800, borderRadius: '14px' }}
            >
              {textoBotonRegistrar}
            </Button>
          </Paper>
        </Stack>
      </Box>

      {/* Celular/tablet: total y registrar siempre a la vista abajo. */}
      <BarraTotalCelular
        total={money(total)}
        textoBoton={textoBotonRegistrar}
        habilitado={puedeRegistrar}
        variante={esCompraACredito ? 'credito' : 'compra'}
        onClick={() => {
          if (puedeRegistrar) registrarMutation.mutate()
          else panelCobroRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }}
      />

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

      <Dialog
        open={!!preciosSugeridos}
        onClose={() => {
          setPreciosSugeridos(null)
          setPreciosAceptados({})
          setPreciosEditados({})
        }}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Precios sugeridos por margen de ganancia</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 1 }}>
            La compra ya se guardó — esto es aparte, para decidir si también actualizás el precio
            de venta. Estos artículos tienen un margen configurado y su costo cambió, así que este
            sería el nuevo precio según ese margen. Desmarcá los que no quieras actualizar, o
            ajustá el número si preferís redondearlo a un precio cerrado.
          </DialogContentText>
          {errorPrecios && <Alert severity="error">{errorPrecios}</Alert>}
          <Stack spacing={1}>
            {(preciosSugeridos ?? []).map((p) => (
              <Stack key={p.idArticulo} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                <Checkbox
                  size="small"
                  checked={preciosAceptados[p.idArticulo] ?? true}
                  onChange={(e) =>
                    setPreciosAceptados((prev) => ({ ...prev, [p.idArticulo]: e.target.checked }))
                  }
                />
                <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {nombreArticulo(p.idArticulo, p.codigo)}
                  </Typography>
                  {p.costoAnterior != null && p.costoNuevo != null && (
                    <Typography variant="caption" color="text.secondary">
                      Costo: {money(p.costoAnterior)} → {money(p.costoNuevo)}
                    </Typography>
                  )}
                </Box>
                <Typography variant="caption" color="text.secondary">
                  {money(p.precioActual)} →
                </Typography>
                <CampoNumero
                  size="small"
                  value={preciosEditados[p.idArticulo] ?? p.precioSugerido}
                  disabled={!(preciosAceptados[p.idArticulo] ?? true)}
                  onChange={(valor) => setPreciosEditados((prev) => ({ ...prev, [p.idArticulo]: valor }))}
                  sx={{ width: 110 }}
                  slotProps={{ htmlInput: { style: { textAlign: 'right' } } }}
                />
              </Stack>
            ))}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              setPreciosSugeridos(null)
              setPreciosAceptados({})
              setPreciosEditados({})
            }}
          >
            Mantener precios actuales
          </Button>
          <Button
            variant="contained"
            disabled={aplicarPreciosMutation.isPending}
            onClick={() => aplicarPreciosMutation.mutate()}
          >
            {aplicarPreciosMutation.isPending ? 'Aplicando…' : 'Confirmar'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!avisosSinMargen} onClose={() => setAvisosSinMargen(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Revisá el precio de venta</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 1 }}>
            Estos artículos no tienen un margen de ganancia configurado y su costo subió — el
            sistema no puede recalcular el precio de venta solo, revisalo a mano.
          </DialogContentText>
          <Stack spacing={1}>
            {(avisosSinMargen ?? []).map((a) => (
              <Stack key={a.idArticulo} spacing={0}>
                <Typography variant="body2">
                  <strong>{nombreArticulo(a.idArticulo, a.codigo)}</strong> — Precio de venta actual: {money(a.precioActual)}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Costo: {money(a.costoAnterior)} → {money(a.costoNuevo)}
                </Typography>
              </Stack>
            ))}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="contained" onClick={() => setAvisosSinMargen(null)}>
            Entendido
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!lineasFactura} onClose={() => setLineasFactura(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Revisá la factura leída</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Typography variant="body2" color="text.secondary">
              Corregí lo que haga falta antes de confirmar — nada se agrega a la compra todavía.
              Los productos nuevos necesitan Código, Familia y al menos un atributo (talla,
              color, u otro según el rubro) para poder darlos de alta.
            </Typography>
            {(lineasFactura ?? []).map((linea, index) => (
              <Paper key={index} variant="outlined" sx={{ p: 1.5 }}>
                <Stack spacing={1}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                    <Checkbox
                      size="small"
                      checked={linea.seleccionada}
                      onChange={(e) => actualizarLineaFactura(index, { seleccionada: e.target.checked })}
                    />
                    <TextField
                      size="small"
                      fullWidth
                      label="Descripción"
                      value={linea.descripcion}
                      onChange={(e) => actualizarLineaFactura(index, { descripcion: e.target.value })}
                    />
                    <Chip
                      size="small"
                      color={linea.esNuevo ? 'warning' : linea.esVarianteNueva ? 'info' : 'success'}
                      label={
                        linea.esNuevo
                          ? 'Nuevo'
                          : linea.esVarianteNueva
                            ? `Variante nueva de ${linea.codigoGrupo}`
                            : `Ya existe: ${linea.codigoExistente}`
                      }
                    />
                  </Stack>
                  <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
                    <CampoNumero
                      size="small"
                      label="Cantidad"
                      valorVacio={1}
                      value={linea.cantidad}
                      onChange={(cantidad) => actualizarLineaFactura(index, { cantidad })}
                    />
                    <CampoNumero
                      size="small"
                      label="Costo unitario"
                      value={linea.costoUnitario}
                      onChange={(costoUnitario) => actualizarLineaFactura(index, { costoUnitario })}
                    />
                  </Box>
                  {(linea.esNuevo || linea.esVarianteNueva) && (
                    <Stack spacing={1}>
                      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1 }}>
                        <TextField
                          size="small"
                          label="Código"
                          required={linea.esNuevo}
                          disabled={linea.esVarianteNueva}
                          value={linea.codigoNuevo}
                          onChange={(e) => actualizarLineaFactura(index, { codigoNuevo: e.target.value })}
                        />
                        {linea.esNuevo ? (
                          <TextField
                            select
                            size="small"
                            label="Familia"
                            required
                            value={linea.idFamiliaNuevo || ''}
                            onChange={(e) => actualizarLineaFactura(index, { idFamiliaNuevo: Number(e.target.value) })}
                          >
                            {(familiasQuery.data ?? []).map((f) => (
                              <MenuItem key={f.id} value={f.id}>
                                {f.nombreFamilia}
                              </MenuItem>
                            ))}
                          </TextField>
                        ) : (
                          <TextField
                            size="small"
                            label="Familia"
                            disabled
                            value={familiasQuery.data?.find((f) => f.id === linea.idFamiliaNuevo)?.nombreFamilia ?? ''}
                          />
                        )}
                      </Box>
                      {/* Atributos de la variante (talla, color, u otros según el rubro del
                          negocio) — la IA ya sugirió filas si los leyó/interpretó, acá se pueden
                          corregir/agregar/quitar igual que en el alta manual ("+ Variante"). */}
                      <Stack spacing={0.5}>
                        {linea.caracteristicasEditadas.map((c, indexCaract) => (
                          <Stack key={indexCaract} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                            <TextField
                              select
                              size="small"
                              label="Atributo"
                              sx={{ minWidth: 130 }}
                              value={c.idCaracteristica || ''}
                              onChange={(e) => {
                                const idCaracteristica = Number(e.target.value)
                                const nombre = caracteristicasQuery.data?.find((x) => x.id === idCaracteristica)
                                  ?.nombreCaracteristica
                                actualizarCaracteristicaLineaFactura(index, indexCaract, {
                                  idCaracteristica,
                                  nombreCaracteristica: nombre,
                                })
                              }}
                            >
                              {(caracteristicasQuery.data ?? []).map((carac) => (
                                <MenuItem key={carac.id} value={carac.id}>
                                  {carac.nombreCaracteristica}
                                </MenuItem>
                              ))}
                            </TextField>
                            <TextField
                              size="small"
                              label="Valor"
                              fullWidth
                              value={c.valor}
                              onChange={(e) => actualizarCaracteristicaLineaFactura(index, indexCaract, { valor: e.target.value })}
                            />
                            <IconButton size="small" color="error" onClick={() => quitarCaracteristicaLineaFactura(index, indexCaract)}>
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          </Stack>
                        ))}
                        <Button
                          size="small"
                          disabled={!caracteristicasQuery.data?.length}
                          onClick={() => agregarCaracteristicaLineaFactura(index)}
                        >
                          + Atributo
                        </Button>
                        {!caracteristicasQuery.isLoading && (caracteristicasQuery.data?.length ?? 0) === 0 && (
                          <Typography variant="caption" color="text.secondary">
                            Este negocio todavía no tiene atributos cargados (Talla, Color, etc.) —
                            se puede crear el producto igual, sin ningún atributo.
                          </Typography>
                        )}
                      </Stack>
                    </Stack>
                  )}
                </Stack>
              </Paper>
            ))}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setLineasFactura(null)}>Cancelar</Button>
          <Button
            variant="contained"
            disabled={confirmarFacturaMutation.isPending || !lineasFacturaListasParaConfirmar}
            onClick={() => confirmarFacturaMutation.mutate()}
          >
            {confirmarFacturaMutation.isPending ? 'Agregando…' : 'Confirmar y agregar a la compra'}
          </Button>
        </DialogActions>
      </Dialog>

      <ErrorDialog mensaje={errorMutacion} onCerrar={() => setErrorMutacion(null)} />
    </Stack>
  )
}
