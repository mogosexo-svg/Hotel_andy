import { describe, expect, it } from 'vitest';
import { agruparPorMedio, comparar, textoSiguiente, type FilaReporte, armarConteo, armarSalidas, desdeTexto, enlaceWhatsApp, estadoDiferencia, quienCerro, totalVentas, tituloTurno, trozosMensaje } from './logica';

describe('estadoDiferencia', () => {
  it('cero cuadra', () => expect(estadoDiferencia(0)).toMatchObject({ estado: 'cuadra', texto: 'Cuadra' }));
  it('negativo: faltan', () => expect(estadoDiferencia(-200)).toMatchObject({ estado: 'faltan', texto: 'Faltan $2' }));
  it('positivo: sobran', () => expect(estadoDiferencia(150)).toMatchObject({ estado: 'sobran', texto: 'Sobran $1,50' }));
});

describe('enlaceWhatsApp', () => {
  it('codifica el mensaje y no fija número', () => {
    expect(enlaceWhatsApp('*Cierre* $5,50\nok')).toBe(`https://wa.me/?text=${encodeURIComponent('*Cierre* $5,50\nok')}`);
  });
});

describe('textos', () => {
  it('título del turno', () => expect(tituloTurno('tarde', '15:00')).toBe('Cierre de la tarde · 15:00'));
  it('desde hoy a medianoche de Guayaquil', () => {
    const ahora = new Date('2026-11-23T20:00:00Z');
    expect(desdeTexto('2026-11-23T05:00:00Z', ahora)).toBe('desde las 00:00 de hoy');
    expect(desdeTexto('2026-11-23T03:05:00Z', ahora)).toBe('desde las 22:05 de ayer');
  });
  it('negrita de WhatsApp', () => expect(trozosMensaje('a *b* c')).toEqual([{ t: 'a ', b: false }, { t: 'b', b: true }, { t: ' c', b: false }]));
  it('quién cerró', () => {
    expect(quienCerro('Caja: ok\nCerró: Ana Mero\nNota: x')).toBe('Ana Mero');
    expect(quienCerro('sin dato')).toBeNull();
  });
});

describe('salidas del turno', () => {
  const prods = [
    { id: 'agua', seVende: true, venta: 100 },
    { id: 'cerveza', seVende: true, venta: 250 },
    { id: 'jabon', seVende: false, venta: null },
    { id: 'sinprecio', seVende: true, venta: null },
  ];
  const cant = { agua: 3, cerveza: 0, jabon: 2, sinprecio: 1, fantasma: 5 };
  it('arma solo cantidad > 0; ventas con medio, usos sin medio', () => {
    expect(armarSalidas(cant, prods, 'transferencia')).toEqual([
      { producto_id: 'agua', cantidad: 3, medio: 'transferencia' },
      { producto_id: 'jabon', cantidad: 2 },
      { producto_id: 'sinprecio', cantidad: 1 },
    ]);
  });
  it('sin cantidades no arma nada', () => expect(armarSalidas({}, prods, 'efectivo')).toEqual([]));
  it('total en vivo solo cuenta lo que se vende', () => {
    expect(totalVentas(cant, prods)).toBe(300);
    expect(totalVentas({ cerveza: 1.5 }, prods)).toBe(375);
    expect(totalVentas({}, prods)).toBe(0);
  });
});

describe('inventario', () => {
  const prods = [
    { id: 'jabon', nombre: 'Jabón', stock: 10 },
    { id: 'cloro', nombre: 'Cloro', stock: null },
    { id: 'papel', nombre: 'Papel', stock: 4 },
  ];
  it('guarda solo lo contado que cambió', () =>
    expect(armarConteo({ jabon: 7, cloro: 3, papel: 4 }, prods)).toEqual([
      { id: 'jabon', nombre: 'Jabón', cantidad: 7 },
      { id: 'cloro', nombre: 'Cloro', cantidad: 3 },
    ]));
  it('contar cero vale; negativo no', () => expect(armarConteo({ jabon: 0, papel: -1 }, prods)).toEqual([{ id: 'jabon', nombre: 'Jabón', cantidad: 0 }]));
});

describe('reporte de ventas', () => {
  const f = (medio: 'efectivo' | 'transferencia' | 'tarjeta', valor: number, iva: number): FilaReporte => ({ hora: '10:00', reserva_id: null, habitacion: null, personas: null, cliente: 'Consumidor final', concepto: 'Agua', cantidad: 1, valor, iva, total: valor + iva, saldo: null, medio });
  it('agrupa por medio con subtotales, siempre efectivo, transferencia y tarjeta', () => {
    const g = agruparPorMedio([f('transferencia', 1000, 0), f('tarjeta', 200, 0), f('tarjeta', 50, 0), f('efectivo', 87, 13), f('efectivo', 500, 0)]);
    expect(g.map((x) => x.medio)).toEqual(['efectivo', 'transferencia', 'tarjeta']);
    expect(g[0]).toMatchObject({ valor: 587, iva: 13, total: 600 });
    expect(g[1].total).toBe(1000);
    expect(g[2]).toMatchObject({ total: 250, valor: 250, iva: 0 });
    expect(agruparPorMedio([])[0]).toMatchObject({ filas: [], total: 0 });
  });
  it('compara con el turno anterior', () => {
    expect(comparar(11200, 10000)?.texto).toBe('+12 % que el mismo turno anterior');
    expect(comparar(9200, 10000)).toMatchObject({ pct: -8, sentido: 'baja', texto: '−8 % que el mismo turno anterior' });
    expect(comparar(10000, 10000)?.sentido).toBe('igual');
  });
  it('sin anterior (null o 0) no compara', () => {
    expect(comparar(5000, null)).toBeNull();
    expect(comparar(5000, 0)).toBeNull();
  });
  it('a qué cierre irá lo que entra', () => {
    const s = { fecha: '2026-11-24', turno: 'tarde', hora: '15:00' };
    expect(textoSiguiente(s, '2026-11-23')).toBe('Esto entra en el cierre de la tarde de mañana (15:00)');
    expect(textoSiguiente({ ...s, fecha: '2026-11-23', turno: 'noche', hora: '22:00' }, '2026-11-23')).toBe('Esto entra en el cierre de la noche de hoy (22:00)');
    expect(textoSiguiente({ ...s, fecha: '2026-12-03' }, '2026-11-23')).toBe('Esto entra en el cierre de la tarde del 3 dic (15:00)');
  });
});
