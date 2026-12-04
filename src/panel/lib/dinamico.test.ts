import { describe, expect, it } from 'vitest';
import { DURACION_CONTADOR, formatoEntero, suavizar, valorContador } from './contador';
import { CLAVE_RECORRIDO, PASOS_RECORRIDO, debeMostrarRecorrido, ladoGlobo, marcarRecorridoVisto, pasosRecorrido } from './recorrido';

describe('recorrido: pasos', () => {
  it('tiene entre 4 y 5 pasos, uno por objetivo, con texto corto', () => {
    expect(PASOS_RECORRIDO.length).toBeGreaterThanOrEqual(4);
    expect(PASOS_RECORRIDO.length).toBeLessThanOrEqual(5);
    expect(new Set(PASOS_RECORRIDO.map((p) => p.objetivo)).size).toBe(PASOS_RECORRIDO.length);
    PASOS_RECORRIDO.forEach((p) => expect(p.texto.length).toBeLessThan(100));
  });
  it('se salta lo que no está en pantalla y conserva el orden', () => {
    expect(pasosRecorrido(['habitaciones', 'dia', 'hotel']).map((p) => p.objetivo)).toEqual(['dia', 'habitaciones', 'hotel']);
    expect(pasosRecorrido([])).toEqual([]);
  });
  it('el globo va del lado contrario al foco', () => {
    expect(ladoGlobo(100, 800)).toBe('abajo');
    expect(ladoGlobo(700, 800)).toBe('arriba');
  });
});

describe('recorrido: si mostrarlo', () => {
  it('la primera vez sí; después de verlo, no', () => {
    const m = new Map<string, string>();
    expect(debeMostrarRecorrido((k) => m.get(k) ?? null)).toBe(true);
    marcarRecorridoVisto((k, v) => m.set(k, v));
    expect(m.get(CLAVE_RECORRIDO)).toBe('visto');
    expect(debeMostrarRecorrido((k) => m.get(k) ?? null)).toBe(false);
  });
  it('si el navegador no deja leer ni escribir, no se rompe ni insiste', () => {
    const falla = () => {
      throw new Error('bloqueado');
    };
    expect(debeMostrarRecorrido(falla)).toBe(false);
    expect(() => marcarRecorridoVisto(falla)).not.toThrow();
  });
});

describe('contador animado', () => {
  it('empieza en el origen, termina exacto y nunca se pasa', () => {
    expect(valorContador(0, 12, 0)).toBe(0);
    expect(valorContador(0, 12, DURACION_CONTADOR)).toBe(12);
    expect(valorContador(0, 12, DURACION_CONTADOR * 3)).toBe(12);
    const medio = valorContador(0, 12, DURACION_CONTADOR / 2);
    expect(medio).toBeGreaterThan(6); // ease-out: a mitad de tiempo ya va más de la mitad
    expect(medio).toBeLessThan(12);
  });
  it('también baja y acepta duración 0', () => {
    expect(valorContador(10, 4, DURACION_CONTADOR)).toBe(4);
    expect(valorContador(10, 4, 0, 0)).toBe(4);
  });
  it('suavizar queda entre 0 y 1', () => {
    expect(suavizar(-1)).toBe(0);
    expect(suavizar(2)).toBe(1);
  });
  it('formato de números con punto de miles', () => {
    expect(formatoEntero(0)).toBe('0');
    expect(formatoEntero(7.6)).toBe('8');
    expect(formatoEntero(1250)).toBe('1.250');
    expect(formatoEntero(1234567)).toBe('1.234.567');
    expect(formatoEntero(-1500)).toBe('-1.500');
  });
});
