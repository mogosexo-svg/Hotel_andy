import { describe, expect, it } from 'vitest';
import { paginasDe } from '../nav';
import { frasesResumen, tarjetasInicio } from './inicio';
import { esUltimoPaso, pasoAnterior, siguientePaso, textoPaso } from './pasos';

const ids = (rol: 'duena' | 'recepcion' | 'limpieza') => tarjetasInicio(paginasDe(rol).map((p) => p.id)).map((t) => t.id);

describe('tarjetasInicio', () => {
  it('la dueña y recepción ven 6 acciones como máximo, en el mismo orden', () => {
    const todas = ['vender', 'reserva', 'cobrar', 'caja', 'habitaciones', 'limpieza'];
    expect(ids('duena')).toEqual(todas);
    expect(ids('recepcion')).toEqual(todas);
  });
  it('limpieza solo ve lo suyo', () => {
    expect(ids('limpieza')).toEqual(['limpieza']);
  });
  it('finanzas no tiene tarjetas de operación', () => {
    expect(tarjetasInicio(paginasDe('finanzas').map((p) => p.id))).toEqual([]);
  });
});

describe('frasesResumen', () => {
  it('singular y plural en palabras simples', () => {
    const f = frasesResumen({ llegan: 1, salen: 0, ocupadas: 4, porLimpiar: 1 });
    expect(f.map((x) => `${x.antes}${x.n}${x.despues}`)).toEqual(['Hoy llega 1 huésped', 'Hoy salen 0 huéspedes', '4 habitaciones ocupadas', '1 por limpiar']);
    expect(frasesResumen({ llegan: 2, salen: 1, ocupadas: 1, porLimpiar: 0 }).map((x) => `${x.antes}${x.n}${x.despues}`)).toEqual([
      'Hoy llegan 2 huéspedes',
      'Hoy sale 1 huésped',
      '1 habitación ocupada',
      '0 por limpiar',
    ]);
  });
});

describe('pasos', () => {
  it('avanza y retrocede sin salirse de los bordes', () => {
    expect(siguientePaso(0, 3)).toBe(1);
    expect(siguientePaso(2, 3)).toBe(2);
    expect(pasoAnterior(1)).toBe(0);
    expect(pasoAnterior(0)).toBe(0);
  });
  it('sabe cuándo es el último y lo dice en palabras', () => {
    expect(esUltimoPaso(1, 3)).toBe(false);
    expect(esUltimoPaso(2, 3)).toBe(true);
    expect(textoPaso(0, 3)).toBe('Paso 1 de 3');
  });
});
