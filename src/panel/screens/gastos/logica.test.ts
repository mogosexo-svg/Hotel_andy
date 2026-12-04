import { describe, expect, it } from 'vitest';
import type { GastoCategoria, GastoFila } from '../../data/gastos';
import { paginaDeHash, paginaInicial, paginasDe } from '../../nav';
import { accionesFab } from '../../lib/fab';
import {
  CATEGORIAS_GASTO,
  claveFiltro,
  conProporcion,
  errorDelPaso,
  filtrarLista,
  iconoCategoria,
  resultadoVista,
  sePuedeAnular,
  trozosDona,
  validarGasto,
} from './logica';

const cats: GastoCategoria[] = [
  { origen: 'insumos', categoria: 'bebidas', etiqueta: 'Bebidas', total: 5000, n: 2 },
  { origen: 'gasto', categoria: 'servicios', etiqueta: 'Luz, agua, internet y teléfono', total: 3000, n: 3 },
  { origen: 'gasto', categoria: 'otros', etiqueta: 'Otros', total: 1500, n: 1 },
  { origen: 'insumos', categoria: 'otros', etiqueta: 'Otros', total: 500, n: 1 },
];
const fila = (id: string, origen: GastoFila['origen'], categoria: string, etiqueta: string): GastoFila => ({ id, origen, fecha: '2026-12-01', categoria, etiqueta, concepto: 'x', proveedor: null, monto: 100, medio: null });
const lista = [fila('1', 'gasto', 'servicios', 'Luz'), fila('2', 'compra', 'insumos', 'Baño y amenidades, Bebidas'), fila('3', 'gasto', 'otros', 'Otros'), fila('4', 'compra', 'insumos', 'Otros')];

describe('conProporcion', () => {
  it('da la parte de cada categoría con un decimal y una clave única por origen', () => {
    const r = conProporcion(cats, 10000);
    expect(r.map((c) => c.pct)).toEqual([50, 30, 15, 5]);
    expect(new Set(r.map((c) => c.clave)).size).toBe(4);
  });
  it('sin gastos no divide entre cero', () => expect(conProporcion([], 0)).toEqual([]));
});

describe('filtrarLista', () => {
  it('sin filtro deja todo', () => expect(filtrarLista(lista, cats, null)).toHaveLength(4));
  it('una categoría de gasto solo trae gastos propios (no las compras con el mismo nombre)', () => {
    expect(filtrarLista(lista, cats, claveFiltro(cats[2])).map((f) => f.id)).toEqual(['3']);
    expect(filtrarLista(lista, cats, claveFiltro(cats[1])).map((f) => f.id)).toEqual(['1']);
  });
  it('una categoría de insumos trae las facturas que la nombran', () => {
    expect(filtrarLista(lista, cats, claveFiltro(cats[0])).map((f) => f.id)).toEqual(['2']);
    expect(filtrarLista(lista, cats, claveFiltro(cats[3])).map((f) => f.id)).toEqual(['4']);
  });
  it('una clave que ya no existe no esconde nada', () => expect(filtrarLista(lista, cats, 'gasto:nada')).toHaveLength(4));
});

describe('resultadoVista', () => {
  it('quedó positivo', () => expect(resultadoVista({ ingresos: 10000, gastos: 4000, neto: 6000 })).toMatchObject({ palabra: 'Quedó', monto: 6000, negativo: false }));
  it('perdiste: negativo, con la palabra y el monto sin signo', () => expect(resultadoVista({ ingresos: 1000, gastos: 4000, neto: -3000 })).toMatchObject({ palabra: 'Perdiste', monto: 3000, negativo: true }));
  it('cero no es pérdida', () => expect(resultadoVista({ ingresos: 0, gastos: 0, neto: 0 }).negativo).toBe(false));
});

describe('trozosDona', () => {
  it('junta lo que pasa del máximo en "Otras" sin perder el total', () => {
    const muchas = Array.from({ length: 9 }, (_, i): GastoCategoria => ({ origen: 'gasto', categoria: 'c' + i, etiqueta: 'C' + i, total: 100, n: 1 }));
    const t = trozosDona(conProporcion(muchas, 900), 6);
    expect(t).toHaveLength(7);
    expect(t[6]).toMatchObject({ etiqueta: 'Otras', total: 300 });
    expect(t.reduce((s, x) => s + x.total, 0)).toBe(900);
  });
  it('con pocas no agrupa', () => expect(trozosDona(conProporcion(cats, 10000))).toHaveLength(4));
});

describe('validarGasto', () => {
  const ok = { categoria: 'servicios', monto: '25,50', fecha: '2026-12-04', concepto: 'Luz de noviembre' };
  it('acepta un gasto completo y devuelve centavos', () => expect(validarGasto(ok, '2026-12-04')).toEqual({ errores: {}, monto: 2550 }));
  it('pide categoría, monto y concepto', () => {
    const { errores, monto } = validarGasto({ categoria: '', monto: '', fecha: '2026-12-04', concepto: '  ' }, '2026-12-04');
    expect(Object.keys(errores).sort()).toEqual(['categoria', 'concepto', 'monto']);
    expect(monto).toBeNull();
  });
  it('rechaza monto en cero o con letras', () => {
    expect(validarGasto({ ...ok, monto: '0' }, '2026-12-04').errores.monto).toMatch(/mayor que cero/);
    expect(validarGasto({ ...ok, monto: 'abc' }, '2026-12-04').errores.monto).toBeDefined();
  });
  it('no deja fecha futura; hoy sí', () => {
    expect(validarGasto({ ...ok, fecha: '2026-12-05' }, '2026-12-04').errores.fecha).toMatch(/hoy o antes/);
    expect(validarGasto({ ...ok, fecha: '2026-12-04' }, '2026-12-04').errores.fecha).toBeUndefined();
  });
  it('concepto de más de 120 letras', () => expect(validarGasto({ ...ok, concepto: 'a'.repeat(121) }, '2026-12-04').errores.concepto).toBeDefined());
  it('cada paso revisa solo lo suyo; el 3 siempre deja seguir', () => {
    const { errores } = validarGasto({ categoria: 'servicios', monto: '', fecha: '2026-12-04', concepto: '' }, '2026-12-04');
    expect(errorDelPaso(0, errores)).toBeNull();
    expect(errorDelPaso(1, errores)).toMatch(/cuánto/);
    expect(errorDelPaso(2, errores)).toBeNull();
  });
});

describe('categorías', () => {
  it('son las 9 de la base, con su dibujo; las de insumos usan el de su categoría', () => {
    expect(CATEGORIAS_GASTO.map((c) => c.clave)).toEqual(['servicios', 'sueldos', 'mantenimiento', 'limpieza_lavanderia', 'comisiones', 'impuestos', 'publicidad', 'compras_varias', 'otros']);
    expect(iconoCategoria('gasto', 'servicios', [])).toBe('luz');
    expect(iconoCategoria('insumos', 'bebidas', ['bebidas'])).toBe('bebidas');
    expect(iconoCategoria('insumos', 'raro', ['bebidas'])).toBe('inventario');
  });
  it('solo los gastos propios se anulan', () => {
    expect(sePuedeAnular({ origen: 'gasto' })).toBe(true);
    expect(sePuedeAnular({ origen: 'compra' })).toBe(false);
  });
});

describe('páginas de finanzas', () => {
  const ids = (rol: Parameters<typeof paginasDe>[0]) => paginasDe(rol).map((p) => p.id);
  it('solo Administración y Gastos, y entra a Administración', () => {
    expect(ids('finanzas')).toEqual(['admin', 'gastos']);
    expect(paginaInicial('finanzas')).toBe('admin');
  });
  it('una dirección que no le toca la lleva a Administración', () => {
    for (const h of ['#/inicio', '#/reservas', '#/caja', '#/config', '', '#/nada']) expect(paginaDeHash(h, 'finanzas')).toBe('admin');
    expect(paginaDeHash('#/gastos', 'finanzas')).toBe('gastos');
  });
  it('la dueña ve Gastos; recepción y limpieza no ven dinero', () => {
    expect(ids('duena')).toContain('gastos');
    for (const rol of ['recepcion', 'limpieza'] as const) expect(ids(rol)).not.toContain('gastos');
    expect(ids('recepcion')).not.toContain('admin');
  });
  it('finanzas no tiene el botón "+"', () => expect(accionesFab('finanzas', ['admin', 'gastos'])).toEqual([]));
});
