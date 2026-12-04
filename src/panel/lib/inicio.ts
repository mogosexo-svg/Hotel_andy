import type { FotoClave } from '../fotos';
import type { Pagina } from '../nav';
import type { IconoNombre } from '../ui/Icon';

export type TarjetaId = 'vender' | 'reserva' | 'cobrar' | 'caja' | 'habitaciones' | 'limpieza' | 'insumos';

/** Lo que se puede hacer desde Inicio: una foto real, un dibujo y una palabra. El orden es el de la cuadrícula. */
export const TARJETAS_INICIO: { id: TarjetaId; texto: string; icono: IconoNombre; foto: FotoClave; pagina: Pagina }[] = [
  { id: 'vender', texto: 'Vender', icono: 'dinero', foto: 'vender', pagina: 'inventario' },
  { id: 'reserva', texto: 'Nueva reserva', icono: 'calendario', foto: 'reserva', pagina: 'reservas' },
  { id: 'cobrar', texto: 'Por cobrar', icono: 'factura', foto: 'cobrar', pagina: 'reservas' },
  { id: 'caja', texto: 'Cerrar caja', icono: 'caja', foto: 'caja', pagina: 'caja' },
  { id: 'habitaciones', texto: 'Habitaciones', icono: 'cuartos', foto: 'habitaciones', pagina: 'cuartos' },
  { id: 'limpieza', texto: 'Limpieza', icono: 'limpiando', foto: 'limpieza', pagina: 'limpieza' },
  { id: 'insumos', texto: 'Insumos', icono: 'inventario', foto: 'insumos', pagina: 'inventario' },
];

/** Inicio muestra a lo mucho 6 tarjetas (2 columnas × 3 en el celular). Insumos queda en la barra, el "+" y los avisos. */
export const MAX_TARJETAS = 6;

/** Cada rol ve solo las tarjetas de las pantallas que tiene permitidas (limpieza: solo Limpieza). */
export const tarjetasInicio = (paginasPermitidas: Pagina[]) => TARJETAS_INICIO.filter((t) => paginasPermitidas.includes(t.pagina)).slice(0, MAX_TARJETAS);

export interface DatosResumen {
  llegan: number;
  salen: number;
  ocupadas: number;
  porLimpiar: number;
}
/** Una frase con su número resaltado: `antes` + **n** + `despues`. */
export interface Frase {
  id: string;
  antes: string;
  n: number;
  despues: string;
}

/** El resumen de arriba de Inicio en frases que se entienden sin pensar. */
export function frasesResumen(d: DatosResumen): Frase[] {
  return [
    d.llegan === 1 ? { id: 'llegan', antes: 'Hoy llega ', n: 1, despues: ' huésped' } : { id: 'llegan', antes: 'Hoy llegan ', n: d.llegan, despues: ' huéspedes' },
    d.salen === 1 ? { id: 'salen', antes: 'Hoy sale ', n: 1, despues: ' huésped' } : { id: 'salen', antes: 'Hoy salen ', n: d.salen, despues: ' huéspedes' },
    { id: 'ocupadas', antes: '', n: d.ocupadas, despues: d.ocupadas === 1 ? ' habitación ocupada' : ' habitaciones ocupadas' },
    { id: 'limpiar', antes: '', n: d.porLimpiar, despues: ' por limpiar' },
  ];
}
