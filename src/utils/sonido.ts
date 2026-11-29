/**
 * Sonidos cortos generados por el navegador (sin archivos de audio).
 *
 * Criterio (decidido con el negocio): con lector físico el "pitido de leído" lo hace el propio
 * aparato, así que el sistema NO suena cuando un artículo se agrega bien. Suena solo:
 * - en errores (código inexistente, sin stock), con un tono grave distinto al del lector, para
 *   que el cajero se entere aunque el lector haya pitado igual;
 * - al escanear con la cámara del celular, que no tiene pitido propio.
 */
let contexto: AudioContext | null = null

function tono(frecuencia: number, duracion: number, demora = 0) {
  try {
    const Ctor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    contexto ??= new Ctor()
    const inicio = contexto.currentTime + demora
    const oscilador = contexto.createOscillator()
    const volumen = contexto.createGain()
    oscilador.type = 'sine'
    oscilador.frequency.value = frecuencia
    volumen.gain.setValueAtTime(0.0001, inicio)
    volumen.gain.exponentialRampToValueAtTime(0.25, inicio + 0.01)
    volumen.gain.exponentialRampToValueAtTime(0.0001, inicio + duracion)
    oscilador.connect(volumen)
    volumen.connect(contexto.destination)
    oscilador.start(inicio)
    oscilador.stop(inicio + duracion + 0.03)
  } catch {
    // Sin audio disponible (navegador viejo, permisos): el aviso visual alcanza.
  }
}

/** Pitido corto y agudo: "se agregó" (solo se usa con la cámara). */
export function sonidoAgregado() {
  tono(1320, 0.08)
}

/** Dos tonos graves: "no se agregó" (código inexistente, sin stock). */
export function sonidoError() {
  tono(220, 0.18)
  tono(180, 0.22, 0.2)
}
