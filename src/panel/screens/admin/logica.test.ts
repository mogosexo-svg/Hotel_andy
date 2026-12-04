import { describe, expect, it } from 'vitest';
import { desbloqueoVigente, diasDelRango, errorRango, fraseDiferencias, rangoPeriodo } from './logica';

describe('rangoPeriodo', () => {
  // 2026-12-04 es viernes
  it('hoy, semana (desde el lunes) y mes', () => {
    expect(rangoPeriodo('hoy', '2026-12-04')).toEqual({ desde: '2026-12-04', hasta: '2026-12-04' });
    expect(rangoPeriodo('semana', '2026-12-04')).toEqual({ desde: '2026-11-30', hasta: '2026-12-04' });
    expect(rangoPeriodo('mes', '2026-12-04')).toEqual({ desde: '2026-12-01', hasta: '2026-12-04' });
  });
  it('un lunes la semana es solo ese día; un domingo llega al lunes anterior', () => {
    expect(rangoPeriodo('semana', '2026-11-30').desde).toBe('2026-11-30');
    expect(rangoPeriodo('semana', '2026-12-06').desde).toBe('2026-11-30');
  });
  it('mes pasado, también en enero y en febrero bisiesto', () => {
    expect(rangoPeriodo('mes_pasado', '2026-12-04')).toEqual({ desde: '2026-11-01', hasta: '2026-11-30' });
    expect(rangoPeriodo('mes_pasado', '2027-01-15')).toEqual({ desde: '2026-12-01', hasta: '2026-12-31' });
    expect(rangoPeriodo('mes_pasado', '2028-03-02')).toEqual({ desde: '2028-02-01', hasta: '2028-02-29' });
  });
});

describe('errorRango', () => {
  it('valida orden y máximo de 366 días', () => {
    expect(errorRango('2026-12-01', '2026-12-04')).toBeNull();
    expect(errorRango('2026-12-04', '2026-12-01')).toMatch(/posterior/);
    expect(errorRango('', '2026-12-01')).toMatch(/Elige desde/);
    expect(diasDelRango('2026-01-01', '2026-12-31')).toBe(365);
    expect(errorRango('2026-01-01', '2027-01-02')).toMatch(/366/);
    expect(errorRango('2026-01-01', '2026-12-31')).toBeNull();
  });
});

describe('desbloqueoVigente', () => {
  const t = 1_000_000;
  it('vale 10 minutos y luego se bloquea', () => {
    expect(desbloqueoVigente(null, t)).toBe(false);
    expect(desbloqueoVigente(t, t + 9 * 60_000 + 59_000)).toBe(true);
    expect(desbloqueoVigente(t, t + 10 * 60_000)).toBe(false);
  });
});

describe('fraseDiferencias', () => {
  it('dice cuánto faltó y sobró', () => {
    expect(fraseDiferencias({ faltante_total: 350, sobrante_total: 0, cierres_con_diferencia: 1 }, 6)).toBe('En este período faltaron $3,50 en 1 cierre.');
    expect(fraseDiferencias({ faltante_total: 350, sobrante_total: 100, cierres_con_diferencia: 2 }, 6)).toBe('En este período faltaron $3,50 y sobraron $1,00 en 2 cierres.');
    expect(fraseDiferencias({ faltante_total: 0, sobrante_total: 0, cierres_con_diferencia: 0 }, 4)).toBe('Los 4 cierres de este período cuadraron.');
    expect(fraseDiferencias({ faltante_total: 0, sobrante_total: 0, cierres_con_diferencia: 0 }, 0)).toBe('No hay cierres de caja en este período.');
  });
});
