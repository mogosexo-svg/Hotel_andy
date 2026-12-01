import { describe, expect, it } from 'vitest';
import type { Catalogo } from './catalogo';
import { preguntas } from './faq';
import { puntos, resumenCuarto } from './practico';

const base = (reglas: Catalogo['hotel']['reglas']): Catalogo => ({
  hotel: {
    nombre: 'H', ciudad: 'C', provincia: 'P', telefono: '+593 9', dominio: 'x', check_in: '14:00:00', check_out: '12:00:00',
    booking: { calificacion: 8.4, resenas: 10 }, reglas,
  },
  tipos: [],
});
const nuevas = { tv: { pulgadas: 32, cable: true }, minibar: true, pagos_en_hotel: ['efectivo', 'transferencia', 'tarjeta'] };
const reglas = { wifi: true, anticipo: { porcentaje: 50, medio: 'transferencia' }, prereserva_horas: 24 };

describe('TV, minibar y pagos en el hotel', () => {
  it('salen cuando el dato viene', () => {
    const c = base({ ...reglas, ...nuevas });
    expect(puntos(c)).toContainEqual(['tv', 'TV 32" con cable', 'En todas las habitaciones']);
    expect(puntos(c)).toContainEqual(['nevera', 'Minibar', 'En todas las habitaciones']);
    expect(puntos(c)).toContainEqual(['tarjeta', 'Pagos en el hotel', 'Efectivo, transferencia o tarjeta']);
    expect(resumenCuarto(c).map((x) => x[1])).toContain('TV 32" con cable en todas las habitaciones');
    const q = preguntas(c);
    expect(q.find((x) => x.q.includes('incluyen'))?.a).toContain('TV de 32" con cable y minibar');
    expect(q.find((x) => x.q.includes('paga'))?.a).toMatch(/anticipo del 50 % por transferencia\. En el hotel también se acepta tarjeta de crédito\./);
  });
  it('sin el dato todo queda como antes', () => {
    const c = base(reglas);
    expect(JSON.stringify([puntos(c), resumenCuarto(c)])).not.toMatch(/TV|Minibar|Pagos en el hotel/);
    expect(preguntas(c).find((x) => x.q.includes('paga'))?.a).toBe('La pre-reserva guarda la habitación 24 horas. Se confirma con un anticipo del 50 % por transferencia.');
  });
});
