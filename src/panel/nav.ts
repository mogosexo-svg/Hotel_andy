import type { Rol } from './lib/estados';
import type { IconoNombre } from './ui/Icon';

export type Pagina = 'inicio' | 'cuartos' | 'reservas' | 'comprobantes' | 'whatsapp' | 'caja' | 'limpieza' | 'inventario' | 'admin' | 'gastos' | 'config';

/** Orden = lo que más se usa primero: en el celular las 4 primeras van en la barra y el resto en "Más". */
export const PAGINAS: { id: Pagina; texto: string; icono: IconoNombre; roles: Rol[] }[] = [
  { id: 'inicio', texto: 'Inicio', icono: 'inicio', roles: ['duena', 'recepcion'] },
  { id: 'cuartos', texto: 'Habitaciones', icono: 'cuartos', roles: ['duena', 'recepcion'] },
  { id: 'reservas', texto: 'Reservas', icono: 'calendario', roles: ['duena', 'recepcion'] },
  { id: 'caja', texto: 'Caja', icono: 'caja', roles: ['duena', 'recepcion'] },
  { id: 'comprobantes', texto: 'Pagos', icono: 'factura', roles: ['duena', 'recepcion'] },
  { id: 'whatsapp', texto: 'WhatsApp', icono: 'chat', roles: ['duena', 'recepcion'] },
  { id: 'inventario', texto: 'Insumos', icono: 'inventario', roles: ['duena', 'recepcion'] },
  { id: 'limpieza', texto: 'Limpieza', icono: 'limpiando', roles: ['duena', 'recepcion', 'limpieza'] },
  { id: 'admin', texto: 'Administración', icono: 'tendencia', roles: ['duena', 'finanzas'] },
  { id: 'gastos', texto: 'Gastos', icono: 'dinero', roles: ['duena', 'finanzas'] },
  { id: 'config', texto: 'Ajustes', icono: 'ajustes', roles: ['duena'] },
];

export const paginasDe = (rol: Rol) => PAGINAS.filter((p) => p.roles.includes(rol));

/** Pantalla inicial: lo que cada rol necesita primero. */
export const paginaInicial = (rol: Rol): Pagina => (rol === 'limpieza' ? 'limpieza' : rol === 'recepcion' ? 'cuartos' : rol === 'finanzas' ? 'admin' : 'inicio');

export function paginaDeHash(hash: string, rol: Rol): Pagina {
  const id = hash.replace(/^#\/?/, '') as Pagina;
  return paginasDe(rol).some((p) => p.id === id) ? id : paginaInicial(rol);
}
