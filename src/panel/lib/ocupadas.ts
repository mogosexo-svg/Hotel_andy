/** Lógica pura de "Quién está" y la lista de habitaciones ocupadas. La carga vive en data/ocupadas.ts. */
import { dinero } from './format';

/** Misma forma que devuelve la RPC `habitaciones_ocupadas`. */
export interface Ocupada {
  habitacion_id: string;
  numero: string;
  piso: number;
  tipo: string;
  reserva_id: string;
  codigo: string;
  huesped: string | null;
  telefono: string | null;
  personas: number;
  entrada: string;
  salida: string;
  check_in_en: string | null;
  total_centavos: number | null;
  pagado_centavos: number;
  saldo_centavos: number;
  estado: string;
}

/** Filas de la RPC → lista de ocupadas: solo las en curso (la RPC trae también llegadas de hoy), la que sale antes va primero. */
export function normalizarOcupadas(filas: Ocupada[]): Ocupada[] {
  return filas
    .filter((f) => f.estado === 'en_curso')
    .map((f) => ({ ...f, huesped: f.huesped ?? null, telefono: f.telefono ?? null, check_in_en: f.check_in_en ?? null, total_centavos: f.total_centavos ?? null }))
    .sort((a, b) => a.salida.localeCompare(b.salida) || a.numero.localeCompare(b.numero, 'es', { numeric: true }));
}

export type SaldoVista = { tipo: 'aldia' | 'falta' | 'sin_total'; texto: string };

/** "Al día" (verde) o "Falta $X" (rojo). Sin total definido no se puede decir ninguna de las dos. */
export function estadoSaldo(saldo: number, total: number | null): SaldoVista {
  if (total == null) return { tipo: 'sin_total', texto: 'Total por definir' };
  return saldo > 0 ? { tipo: 'falta', texto: `Falta ${dinero(saldo)}` } : { tipo: 'aldia', texto: 'Al día' };
}

/** Hora real de ingreso en Guayaquil ("14:35"), o null si aún no hizo check-in. */
export function horaIngreso(iso: string | null): string | null {
  if (!iso) return null;
  return new Intl.DateTimeFormat('es-EC', { timeZone: 'America/Guayaquil', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
}
