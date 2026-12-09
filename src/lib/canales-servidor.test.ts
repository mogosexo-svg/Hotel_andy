import { describe, expect, it, vi } from 'vitest';
import { generarIcs, icalServidor, nfcServidor, type EnvCanales } from './canales-servidor';

const env: EnvCanales = { PUBLIC_SUPABASE_URL: 'https://x.supabase.co', PUBLIC_SUPABASE_ANON_KEY: 'pub' };
const TOKEN = 'a'.repeat(64);
const responde = (cuerpo: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(cuerpo), { status })) as unknown as typeof fetch;

describe('generarIcs', () => {
  it('eventos de día completo con CRLF, sin datos del huésped', () => {
    const ics = generarIcs('204', [{ uid: 'r1', inicio: '2026-12-24', fin: '2026-12-26', resumen: 'Ocupado' }], new Date('2026-12-08T12:00:00Z'));
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('DTSTART;VALUE=DATE:20261224\r\n');
    expect(ics).toContain('DTEND;VALUE=DATE:20261226\r\n');
    expect(ics).toContain('UID:r1@hotelandyatacames.org');
    expect(ics).toContain('DTSTAMP:20261208T120000Z');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });
  it('escapa texto y pliega líneas largas a 75 octetos', () => {
    const ics = generarIcs('1', [{ uid: 'x', inicio: '2026-12-24', fin: '2026-12-25', resumen: 'Á, b; c\n' + 'ñ'.repeat(60) }]);
    expect(ics).toContain(String.raw`SUMMARY:Á\, b\; c\n`);
    for (const l of ics.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
  });
  it('ignora fechas mal formadas', () => {
    expect(generarIcs('1', [{ uid: 'x', inicio: 'mañana', fin: '2026-12-25', resumen: 'x' }])).not.toContain('VEVENT');
  });
});

describe('icalServidor', () => {
  const req = (m = 'GET') => new Request('https://hotelandyatacames.org/ical/x.ics', { method: m });
  it('devuelve el calendario con el token válido', async () => {
    const f = responde({ cuarto: '204', eventos: [{ uid: 'r1', inicio: '2026-12-24', fin: '2026-12-26', resumen: 'Ocupado' }] });
    const r = await icalServidor(req(), env, `${TOKEN}.ics`, f);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toContain('text/calendar');
    expect(await r.text()).toContain('DTSTART;VALUE=DATE:20261224');
    expect(JSON.parse((f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0][1].body as string)).toEqual({ p_token: TOKEN });
  });
  it('token mal formado: 404 sin llamar a la base', async () => {
    const f = responde(null);
    expect((await icalServidor(req(), env, 'abc', f)).status).toBe(404);
    expect(f).not.toHaveBeenCalled();
  });
  it('token desconocido: 404', async () => {
    expect((await icalServidor(req(), env, TOKEN, responde(null))).status).toBe(404);
  });
  it('falla la base: 502', async () => {
    expect((await icalServidor(req(), env, TOKEN, responde({}, 500))).status).toBe(502);
  });
  it('solo GET o HEAD', async () => {
    expect((await icalServidor(req('POST'), env, TOKEN, responde(null))).status).toBe(405);
  });
});

describe('nfcServidor', () => {
  const req = new Request('https://hotelandyatacames.org/r/piscina');
  it('redirige al destino de la placa', async () => {
    const r = await nfcServidor(req, env, 'Piscina', responde('https://g.page/r/abc/review'));
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toBe('https://g.page/r/abc/review');
  });
  it('placa desconocida, lugar raro o base caída: a la web del hotel', async () => {
    for (const [lugar, f] of [
      ['no-existe', responde(null)],
      ['../admin', responde('https://malo')],
      ['piscina', responde({}, 500)],
      ['piscina', responde('javascript:alert(1)')],
    ] as const) {
      const r = await nfcServidor(req, env, lugar, f);
      expect(r.headers.get('location')).toBe('https://hotelandyatacames.org/');
    }
  });
});
