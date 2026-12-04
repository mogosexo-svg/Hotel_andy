import type { IconoNombre } from '../ui/Icon';
import type { Pagina } from '../nav';
import { opera, type Rol } from './estados';

export type AccionFab = 'venta' | 'reserva' | 'pago' | 'checkin' | 'caja';

export const ACCIONES_FAB: { id: AccionFab; texto: string; icono: IconoNombre; pagina: Pagina }[] = [
  { id: 'venta', texto: 'Registrar venta', icono: 'dinero', pagina: 'inventario' },
  { id: 'reserva', texto: 'Nueva reserva', icono: 'calendario', pagina: 'reservas' },
  { id: 'pago', texto: 'Registrar pago', icono: 'factura', pagina: 'reservas' },
  { id: 'checkin', texto: 'Check-in / Hacer ingreso', icono: 'ocupado', pagina: 'reservas' },
  { id: 'caja', texto: 'Cerrar caja', icono: 'caja', pagina: 'caja' },
];

/** Qué ofrece el "+" a cada rol: limpieza no vende, no cobra ni reserva, así que no lo ve. */
export function accionesFab(rol: Rol, paginasPermitidas: Pagina[]) {
  if (!opera(rol)) return [];
  return ACCIONES_FAB.filter((a) => paginasPermitidas.includes(a.pagina));
}
