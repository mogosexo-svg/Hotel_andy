/** Lógica pura de "Quién está" y la lista de habitaciones ocupadas. La carga vive en data/ocupadas.ts. */
import { dinero } from './format';
import { saldoReserva } from '../screens/reservas/logica';

/** Misma forma que devolverá la RPC `habitaciones_ocupadas`. */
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

export interface FilaEnCurso {
  id: string;
  codigo: string;
  habitacion_id: string;
  entrada: string;
  salida: string;
  personas: number;
  check_in_en: string | null;
  total_centavos: number | null;
  huespedes: { nombre: string; telefono: string | null } | null;
  pagos: { monto_centavos: number }[];
  consumos: { total_centavos: number | null; medio: string | null; anulado_en: string | null }[];
}

export interface CuartoMin {
  id: string;
  numero: string;
  piso: number;
  tipo: string;
  estado: string;
}

/** Reservas en curso + habitaciones → lista de ocupadas; la que sale antes va primero. Ignora reservas sin habitación activa. */
export function armarOcupadas(filas: FilaEnCurso[], cuartos: CuartoMin[]): Ocupada[] {
  const porId = new Map(cuartos.map((c) => [c.id, c]));
  return filas
    .flatMap((r) => {
      const c = porId.get(r.habitacion_id);
      if (!c) return [];
      return [
        {
          habitacion_id: c.id,
          numero: c.numero,
          piso: c.piso,
          tipo: c.tipo,
          reserva_id: r.id,
          codigo: r.codigo,
          huesped: r.huespedes?.nombre ?? null,
          telefono: r.huespedes?.telefono ?? null,
          personas: r.personas,
          entrada: r.entrada,
          salida: r.salida,
          check_in_en: r.check_in_en,
          total_centavos: r.total_centavos,
          pagado_centavos: r.pagos.reduce((a, p) => a + p.monto_centavos, 0),
          saldo_centavos: saldoReserva(r.total_centavos, r.pagos, r.consumos),
          estado: c.estado,
        },
      ];
    })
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
