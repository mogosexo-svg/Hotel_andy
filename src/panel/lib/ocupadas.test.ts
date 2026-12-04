import { describe, expect, it } from 'vitest';
import { accionesFab } from './fab';
import { estadoSaldo, horaIngreso, normalizarOcupadas, type Ocupada } from './ocupadas';

const fila = (p: Partial<Ocupada>): Ocupada => ({
  habitacion_id: 'h1', numero: '101', piso: 1, tipo: 'Doble', reserva_id: 'r', codigo: 'R-1', huesped: 'Ana', telefono: '+593', personas: 2,
  entrada: '2026-12-01', salida: '2026-12-03', check_in_en: null, total_centavos: 10000, pagado_centavos: 0, saldo_centavos: 10000, estado: 'en_curso', ...p,
});

describe('estadoSaldo', () => {
  it('falta, al día, sobrepago y sin total', () => {
    expect(estadoSaldo(2500, 10000)).toEqual({ tipo: 'falta', texto: 'Falta $25' });
    expect(estadoSaldo(0, 10000).tipo).toBe('aldia');
    expect(estadoSaldo(-500, 10000).texto).toBe('Al día');
    expect(estadoSaldo(0, null).tipo).toBe('sin_total');
  });
});

describe('normalizarOcupadas', () => {
  it('ordena por salida y luego por número, y deja fuera las llegadas de hoy', () => {
    const l = normalizarOcupadas([
      fila({ reserva_id: 'a', numero: '20', salida: '2026-12-02' }),
      fila({ reserva_id: 'b', numero: '101', salida: '2026-12-02' }),
      fila({ reserva_id: 'c', numero: '3', salida: '2026-12-01' }),
      fila({ reserva_id: 'd', estado: 'confirmada' }),
    ]);
    expect(l.map((x) => x.reserva_id)).toEqual(['c', 'a', 'b']);
  });
  it('huésped, teléfono, check-in y total ausentes quedan en null', () => {
    const sucio = fila({ huesped: undefined, telefono: undefined, check_in_en: undefined, total_centavos: undefined } as unknown as Partial<Ocupada>);
    expect(normalizarOcupadas([sucio])[0]).toMatchObject({ huesped: null, telefono: null, check_in_en: null, total_centavos: null });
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
