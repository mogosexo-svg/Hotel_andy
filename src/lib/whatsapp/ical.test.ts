// Lector de iCal que usa el flujo "Calendarios" de n8n (n8n/logica/ical.cjs) y su ida y vuelta con el exportador.
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { generarIcs } from '../canales-servidor';

const { leerIcal, fechaDe } = createRequire(import.meta.url)('../../../n8n/logica/ical.cjs');

const BOOKING = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Booking.com//Calendar//EN',
  'BEGIN:VEVENT',
  'UID:abc123@booking.com',
  'DTSTART;VALUE=DATE:20261224',
  'DTEND;VALUE=DATE:20261227',
  'SUMMARY:CLOSED - Not available',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:cancelada@booking.com',
  'STATUS:CANCELLED',
  'DTSTART;VALUE=DATE:20261230',
  'DTEND;VALUE=DATE:20261231',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

const AIRBNB = [
  'BEGIN:VCALENDAR',
  'BEGIN:VEVENT',
  'DTEND;VALUE=DATE:20270105',
  'DTSTART;VALUE=DATE:20270102',
  'UID:1418fb94e984-2b6d6f6b0f3e-a\r\n 1b2c3@airbnb.com',
  'SUMMARY:Reserved',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART:20270110T190000Z',
  'DTEND:20270112T150000Z',
  'UID:con-hora@airbnb.com',
  'SUMMARY:Airbnb (Not available)',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;VALUE=DATE:20270120',
  'UID:sin-fin@airbnb.com',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;VALUE=DATE:20270230',
  'UID:fecha-imposible',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

describe('leerIcal', () => {
  it('Booking: eventos de día completo; ignora los cancelados', () => {
    expect(leerIcal(BOOKING)).toEqual([{ uid: 'abc123@booking.com', inicio: '2026-12-24', fin: '2026-12-27', resumen: 'CLOSED - Not available' }]);
  });
  it('Airbnb: UID plegado, horas en UTC a fecha de Ecuador, sin DTEND = una noche, fechas imposibles fuera', () => {
    expect(leerIcal(AIRBNB)).toEqual([
      { uid: '1418fb94e984-2b6d6f6b0f3e-a1b2c3@airbnb.com', inicio: '2027-01-02', fin: '2027-01-05', resumen: 'Reserved' },
      { uid: 'con-hora@airbnb.com', inicio: '2027-01-10', fin: '2027-01-12', resumen: 'Airbnb (Not available)' },
      { uid: 'sin-fin@airbnb.com', inicio: '2027-01-20', fin: '2027-01-21', resumen: '' },
    ]);
  });
  it('19:00 UTC del 10 sigue siendo el 10 en Ecuador; 02:00 UTC del 11 es el 10', () => {
    expect(fechaDe('20270110T190000Z')).toBe('2027-01-10');
    expect(fechaDe('20270111T020000Z')).toBe('2027-01-10');
    expect(fechaDe('20270111T020000')).toBe('2027-01-11');
  });
  it('rechaza lo que no es un calendario (p. ej. una página de error)', () => {
    expect(() => leerIcal('<html>Login</html>')).toThrow('no es un calendario');
    expect(() => leerIcal('BEGIN:VCALENDAR' + 'x'.repeat(3 * 1024 * 1024))).toThrow('demasiado grande');
  });
  it('lee lo que exporta el propio hotel (ida y vuelta)', () => {
    const ics = generarIcs('204', [{ uid: 'r1', inicio: '2026-12-24', fin: '2026-12-26', resumen: 'Ocupado, sí' }]);
    expect(leerIcal(ics)).toEqual([{ uid: 'r1@hotelandyatacames.org', inicio: '2026-12-24', fin: '2026-12-26', resumen: 'Ocupado, sí' }]);
  });
});
