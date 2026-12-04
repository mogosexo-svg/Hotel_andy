/** Cuánto dura la cuenta de un número al aparecer (= --d-5). */
export const DURACION_CONTADOR = 500;

/** Sale rápido y se asienta despacio (ease-out de cuarto grado). `p` entre 0 y 1. */
export const suavizar = (p: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, p)), 4);

/** Valor que se ve a los `ms` milisegundos de empezar a contar de `desde` a `hasta`. */
export function valorContador(desde: number, hasta: number, ms: number, duracion = DURACION_CONTADOR): number {
  if (duracion <= 0) return hasta;
  return desde + (hasta - desde) * suavizar(ms / duracion);
}

/** Entero con punto de miles, como se escribe en Ecuador: 1250 → "1.250". */
export function formatoEntero(n: number): string {
  const r = Math.round(n);
  return `${r < 0 ? '-' : ''}${String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}
