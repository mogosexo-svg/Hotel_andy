import { describe, expect, it } from 'vitest';
import { accionesFab } from './fab';
import { armarOcupadas, estadoSaldo, horaIngreso, type FilaEnCurso } from './ocupadas';

const fila = (p: Partial<FilaEnCurso>): FilaEnCurso => ({
  id: 'r', codigo: 'R-1', habitacion_id: 'h1', entrada: '2026-12-01', salida: '2026-12-03', personas: 2, check_in_en: null,
  total_centavos: 10000, huespedes: { nombre: 'Ana', telefono: '+593' }, pagos: [], consumos: [], ...p,
});
const cuartos = [
  { id: 'h1', numero: '101', piso: 1, tipo: 'Doble', estado: 'ocupado' },
  { id: 'h2', numero: '20', piso: 2, tipo: 'Doble', estado: 'ocupado' },
  { id: 'h3', numero: '3', piso: 1, tipo: 'Doble', estado: 'ocupado' },
];

describe('estadoSaldo', () => {
  it('falta, al día, sobrepago y sin total', () => {
    expect(estadoSaldo(2500, 10000)).toEqual({ tipo: 'falta', texto: 'Falta $25' });
    expect(estadoSaldo(0, 10000).tipo).toBe('aldia');
    expect(estadoSaldo(-500, 10000).texto).toBe('Al día');
    expect(estadoSaldo(0, null).tipo).toBe('sin_total');
  });
});

describe('armarOcupadas', () => {
  it('saldo = total + consumos pendientes - pagos, igual que cuenta_reserva', () => {
    const [o] = armarOcupadas(
      [fila({ pagos: [{ monto_centavos: 4000 }], consumos: [{ total_centavos: 750, medio: null, anulado_en: null }, { total_centavos: 999, medio: 'efectivo', anulado_en: null }] })],
      cuartos,
    );
    expect(o.pagado_centavos).toBe(4000);
    expect(o.saldo_centavos).toBe(6750);
    expect(o.numero).toBe('101');
  });
  it('ordena por salida y luego por número, y salta habitaciones desconocidas', () => {
    const l = armarOcupadas(
      [fila({ id: 'a', habitacion_id: 'h2', salida: '2026-12-02' }), fila({ id: 'b', habitacion_id: 'h1', salida: '2026-12-02' }), fila({ id: 'c', habitacion_id: 'h3', salida: '2026-12-01' }), fila({ id: 'd', habitacion_id: 'zz' })],
      cuartos,
    );
    expect(l.map((x) => x.reserva_id)).toEqual(['c', 'a', 'b']);
  });
  it('huésped sin ficha queda con nombre null', () => {
    expect(armarOcupadas([fila({ huespedes: null })], cuartos)[0].huesped).toBeNull();
  });
});

describe('horaIngreso', () => {
  it('usa la hora de Guayaquil y null si no hay check-in', () => {
    expect(horaIngreso('2026-12-01T19:35:00Z')).toBe('14:35');
    expect(horaIngreso(null)).toBeNull();
  });
});

describe('accionesFab', () => {
  const todas = ['inicio', 'cuartos', 'reservas', 'comprobantes', 'caja', 'limpieza', 'inventario', 'config'] as const;
  it('limpieza no ve el botón', () => expect(accionesFab('limpieza', ['limpieza'])).toEqual([]));
  it('recepción y dueña ven las cinco acciones', () => {
    expect(accionesFab('recepcion', [...todas]).map((a) => a.id)).toEqual(['venta', 'reserva', 'pago', 'checkin', 'caja']);
    expect(accionesFab('duena', [...todas])).toHaveLength(5);
  });
  it('si el rol no tiene la pantalla, la acción no aparece', () => {
    expect(accionesFab('recepcion', ['reservas']).map((a) => a.id)).toEqual(['reserva', 'pago', 'checkin']);
  });
});
