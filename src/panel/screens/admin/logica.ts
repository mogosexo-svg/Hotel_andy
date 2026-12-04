import { dinero } from '../../lib/format';

export type Periodo = 'hoy' | 'semana' | 'mes' | 'mes_pasado' | 'fechas';

export const PERIODOS: { id: Periodo; texto: string }[] = [
  { id: 'hoy', texto: 'Hoy' },
  { id: 'semana', texto: 'Esta semana' },
  { id: 'mes', texto: 'Este mes' },
  { id: 'mes_pasado', texto: 'Mes pasado' },
  { id: 'fechas', texto: 'Elegir fechas' },
];

export const MAX_DIAS = 366;
/** Minutos sin tocar nada tras los que Administración vuelve a pedir la contraseña. */
export const MINUTOS_DESBLOQUEO = 10;

const aFecha = (s: string) => new Date(s + 'T12:00:00Z');
const aTexto = (d: Date) => d.toISOString().slice(0, 10);
export function sumarDias(fecha: string, n: number): string {
  const d = aFecha(fecha);
  d.setUTCDate(d.getUTCDate() + n);
  return aTexto(d);
}

/** Rango [desde, hasta] inclusivo de un período, dado "hoy" en America/Guayaquil (YYYY-MM-DD). La semana empieza el lunes. */
export function rangoPeriodo(p: Exclude<Periodo, 'fechas'>, hoy: string): { desde: string; hasta: string } {
  if (p === 'hoy') return { desde: hoy, hasta: hoy };
  if (p === 'semana') return { desde: sumarDias(hoy, -((aFecha(hoy).getUTCDay() + 6) % 7)), hasta: hoy };
  const primero = hoy.slice(0, 8) + '01';
  if (p === 'mes') return { desde: primero, hasta: hoy };
  return { desde: sumarDias(primero, -1).slice(0, 8) + '01', hasta: sumarDias(primero, -1) };
}

/** Días entre dos fechas, contando ambas. */
export const diasDelRango = (desde: string, hasta: string) => Math.round((aFecha(hasta).getTime() - aFecha(desde).getTime()) / 864e5) + 1;

/** Mensaje de por qué no se puede pedir ese rango, o null si está bien (el servidor lo vuelve a validar). */
export function errorRango(desde: string, hasta: string): string | null {
  if (!desde || !hasta) return 'Elige desde y hasta qué fecha.';
  if (hasta < desde) return 'La fecha final tiene que ser igual o posterior a la inicial.';
  if (diasDelRango(desde, hasta) > MAX_DIAS) return 'Elige un período de 366 días o menos.';
  return null;
}

/** El desbloqueo vale mientras no pasen los minutos de inactividad desde la última vez que se tocó algo. */
export const desbloqueoVigente = (ultimo: number | null, ahora: number, minutos = MINUTOS_DESBLOQUEO) => ultimo != null && ahora - ultimo < minutos * 60_000;

/** "En este período faltaron $X en N cierres" (y lo que sobró), o que todo cuadró. */
export function fraseDiferencias(d: { faltante_total: number; sobrante_total: number; cierres_con_diferencia: number }, cierres: number): string {
  if (cierres === 0) return 'No hay cierres de caja en este período.';
  if (d.cierres_con_diferencia === 0) return cierres === 1 ? 'El cierre de este período cuadró.' : `Los ${cierres} cierres de este período cuadraron.`;
  const partes: string[] = [];
  if (d.faltante_total > 0) partes.push(`faltaron ${dinero(d.faltante_total, true)}`);
  if (d.sobrante_total > 0) partes.push(`sobraron ${dinero(d.sobrante_total, true)}`);
  return `En este período ${partes.join(' y ')} en ${d.cierres_con_diferencia} ${d.cierres_con_diferencia === 1 ? 'cierre' : 'cierres'}.`;
}
