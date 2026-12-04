/** Lógica pura de Gastos: categorías, proporciones, filtro, resultado con signo y validación del formulario. */
import type { GastoCategoria, GastoFila } from '../../data/gastos';
import type { IconoNombre } from '../../ui/Icon';
import { parseDinero } from '../insumos/logica';

/** Las 9 categorías fijas de la base (`privado.categorias_gasto()`), con su dibujo y una pista en palabras simples. */
export const CATEGORIAS_GASTO = [
  { clave: 'servicios', nombre: 'Luz, agua e internet', pista: 'Luz, agua, internet y teléfono', icono: 'luz' },
  { clave: 'sueldos', nombre: 'Sueldos', pista: 'Pagos al personal', icono: 'huespedes' },
  { clave: 'mantenimiento', nombre: 'Arreglos', pista: 'Mantenimiento y reparaciones', icono: 'mantenimiento' },
  { clave: 'limpieza_lavanderia', nombre: 'Limpieza y lavandería', pista: 'Lavar ropa de cama y limpiar', icono: 'lavanderia' },
  { clave: 'comisiones', nombre: 'Comisiones', pista: 'Booking, Airbnb y bancos', icono: 'transferencia' },
  { clave: 'impuestos', nombre: 'Impuestos', pista: 'Impuestos y permisos', icono: 'factura' },
  { clave: 'publicidad', nombre: 'Publicidad', pista: 'Anuncios y promoción', icono: 'chat' },
  { clave: 'compras_varias', nombre: 'Compras varias', pista: 'Cosas que no son insumos', icono: 'snacks' },
  { clave: 'otros', nombre: 'Otros', pista: 'Lo que no encaja en otra', icono: 'otros' },
] as const satisfies readonly { clave: string; nombre: string; pista: string; icono: IconoNombre }[];

export type ClaveGasto = (typeof CATEGORIAS_GASTO)[number]['clave'];

/** Dibujo de una categoría: la de gasto por su clave; la de insumos por el de su categoría de producto, o la caja. */
export function iconoCategoria(origen: 'gasto' | 'insumos', clave: string, iconosProducto: readonly string[]): IconoNombre {
  if (origen === 'gasto') return CATEGORIAS_GASTO.find((c) => c.clave === clave)?.icono ?? 'otros';
  return (iconosProducto.includes(clave) ? clave : 'inventario') as IconoNombre;
}

/** Identifica una categoría del resumen: una de gasto y una de insumos pueden llamarse igual ("otros"). */
export const claveFiltro = (c: Pick<GastoCategoria, 'origen' | 'categoria'>) => `${c.origen}:${c.categoria}`;

export interface CategoriaConParte extends GastoCategoria {
  clave: string;
  /** Su parte del total de gastos, de 0 a 100 con un decimal. */
  pct: number;
}

/** Cada categoría con su parte del total (de mayor a menor, como la manda el servidor). */
export function conProporcion(cats: GastoCategoria[], total: number): CategoriaConParte[] {
  return cats.map((c) => ({ ...c, clave: claveFiltro(c), pct: total > 0 ? Math.round((c.total / total) * 1000) / 10 : 0 }));
}

/**
 * Deja en la lista solo lo de la categoría elegida (`null` = todo).
 * shortcut: una factura de insumos trae sus categorías juntas en `etiqueta` ("Baño, Bebidas"), así que el filtro por una de ellas muestra la factura entera; mejorar si el servidor manda las líneas por categoría.
 */
export function filtrarLista(lista: GastoFila[], cats: GastoCategoria[], clave: string | null): GastoFila[] {
  if (!clave) return lista;
  const c = cats.find((x) => claveFiltro(x) === clave);
  if (!c) return lista;
  if (c.origen === 'gasto') return lista.filter((f) => f.origen === 'gasto' && f.categoria === c.categoria);
  return lista.filter((f) => f.origen === 'compra' && f.etiqueta.split(', ').includes(c.etiqueta));
}

/** Los gastos propios se pueden anular; las facturas de insumos solo se ven. */
export const sePuedeAnular = (f: Pick<GastoFila, 'origen'>) => f.origen === 'gasto';

export interface ResultadoVista {
  entro: number;
  gasto: number;
  /** Valor absoluto de lo que quedó (o de lo que se perdió). */
  monto: number;
  negativo: boolean;
  palabra: 'Quedó' | 'Perdiste';
}

/** "Entró X · Se gastó Y · Quedó Z"; si se gastó más de lo que entró, la palabra es "Perdiste" y el monto va sin signo. */
export function resultadoVista(r: { ingresos: number; gastos: number; neto: number }): ResultadoVista {
  const negativo = r.neto < 0;
  return { entro: r.ingresos, gasto: r.gastos, monto: Math.abs(r.neto), negativo, palabra: negativo ? 'Perdiste' : 'Quedó' };
}

export interface Trozo {
  clave: string;
  etiqueta: string;
  total: number;
  pct: number;
}

/** Para la dona: las `max` mayores y el resto junto en "Otras". */
export function trozosDona(cats: CategoriaConParte[], max = 6): Trozo[] {
  const t = (c: CategoriaConParte): Trozo => ({ clave: c.clave, etiqueta: c.etiqueta, total: c.total, pct: c.pct });
  if (cats.length <= max) return cats.map(t);
  const resto = cats.slice(max);
  const total = resto.reduce((s, c) => s + c.total, 0);
  const pct = Math.round(resto.reduce((s, c) => s + c.pct, 0) * 10) / 10;
  return [...cats.slice(0, max).map(t), { clave: 'resto', etiqueta: 'Otras', total, pct }];
}

export interface BorradorGasto {
  categoria: string;
  monto: string;
  fecha: string;
  concepto: string;
}
export type ErroresGasto = Partial<Record<keyof BorradorGasto, string>>;

/** Los mismos avisos que el servidor, antes de molestarlo. Devuelve el monto en centavos cuando está bien. */
export function validarGasto(b: BorradorGasto, hoy: string): { errores: ErroresGasto; monto: number | null } {
  const errores: ErroresGasto = {};
  if (!CATEGORIAS_GASTO.some((c) => c.clave === b.categoria)) errores.categoria = 'Elige en qué se gastó.';
  const monto = parseDinero(b.monto);
  if (monto == null) errores.monto = 'Escribe cuánto fue, por ejemplo 25 o 25,50.';
  else if (monto <= 0) errores.monto = 'El monto tiene que ser mayor que cero.';
  if (!b.fecha) errores.fecha = 'Elige la fecha del gasto.';
  else if (b.fecha > hoy) errores.fecha = 'La fecha tiene que ser de hoy o antes.';
  const c = b.concepto.trim();
  if (!c) errores.concepto = 'Escribe en qué se gastó, en pocas palabras.';
  else if (c.length > 120) errores.concepto = 'Escríbelo en 120 letras o menos.';
  return { errores, monto: errores.monto ? null : monto };
}

/** Qué campos revisa cada paso del registro: 0 = categoría, 1 = monto, fecha y concepto, 2 = nada (todo es opcional). */
export const CAMPOS_PASO: readonly (readonly (keyof BorradorGasto)[])[] = [['categoria'], ['monto', 'fecha', 'concepto'], []];

/** Primer error de los campos del paso, o null si se puede seguir. */
export function errorDelPaso(paso: number, errores: ErroresGasto): string | null {
  for (const k of CAMPOS_PASO[paso] ?? []) if (errores[k]) return errores[k] ?? null;
  return null;
}
