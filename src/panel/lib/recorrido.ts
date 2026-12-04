/** Recorrido de la primera vez por Inicio: qué se ilumina y qué se dice en cada paso. */
export type ObjetivoRecorrido = 'dia' | 'vender' | 'reserva' | 'habitaciones' | 'hotel';

export interface PasoRecorrido {
  objetivo: ObjetivoRecorrido;
  texto: string;
}

export const PASOS_RECORRIDO: PasoRecorrido[] = [
  { objetivo: 'dia', texto: 'Aquí ves el día: quién llega, quién sale y cuántas habitaciones están ocupadas.' },
  { objetivo: 'vender', texto: 'Aquí vendes una cerveza o un agua.' },
  { objetivo: 'reserva', texto: 'Aquí anotas una reserva nueva, paso a paso.' },
  { objetivo: 'habitaciones', texto: 'Aquí ves cada habitación: si está libre, ocupada o por limpiar.' },
  { objetivo: 'hotel', texto: 'Aquí ves todos los números del hotel. Para regresar, toca "Volver al inicio" arriba.' },
];

/** Solo los pasos cuyo objetivo está en la pantalla (recepción no tiene las mismas tarjetas que la dueña). */
export const pasosRecorrido = (enPantalla: readonly string[]) => PASOS_RECORRIDO.filter((p) => enPantalla.includes(p.objetivo));

export const CLAVE_RECORRIDO = 'hotel-andy.recorrido-inicio.v1';

/** Se muestra si nunca se vio. Si el navegador no deja leer (modo privado, bloqueado), no se insiste. */
export function debeMostrarRecorrido(leer: (clave: string) => string | null): boolean {
  try {
    return leer(CLAVE_RECORRIDO) !== 'visto';
  } catch {
    return false;
  }
}

export function marcarRecorridoVisto(escribir: (clave: string, valor: string) => void): void {
  try {
    escribir(CLAVE_RECORRIDO, 'visto');
  } catch {
    // Sin almacenamiento: la próxima vez se vuelve a mostrar, no pasa nada más.
  }
}

/** El globo va del lado contrario al foco para no taparlo. */
export const ladoGlobo = (centroY: number, altoVentana: number): 'arriba' | 'abajo' => (centroY > altoVentana / 2 ? 'arriba' : 'abajo');
