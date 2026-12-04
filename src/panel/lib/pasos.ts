/** Avance de un flujo paso a paso (Nueva reserva, Registrar pago, Cerrar caja). Índices desde 0. */
export const siguientePaso = (paso: number, total: number) => Math.min(paso + 1, total - 1);
export const pasoAnterior = (paso: number) => Math.max(paso - 1, 0);
export const esUltimoPaso = (paso: number, total: number) => paso >= total - 1;
/** "Paso 1 de 3" */
export const textoPaso = (paso: number, total: number) => `Paso ${paso + 1} de ${total}`;
