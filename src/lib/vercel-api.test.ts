// Las funciones de api/ (Vercel) leen process.env y los parámetros que vercel.json pone en la query.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as ical } from '../../api/ical';
import { GET as nfc } from '../../api/nfc';
import { GET as salud } from '../../api/health';
import { POST as prereserva } from '../../api/prereserva';

const TOKEN = 'a'.repeat(64);
const env = globalThis as unknown as { process: { env: Record<string, string | undefined> } };

describe('funciones de Vercel', () => {
  let llamadas: string[];
  beforeEach(() => {
    llamadas = [];
    env.process.env.PUBLIC_SUPABASE_URL = 'https://x.supabase.co';
    env.process.env.PUBLIC_SUPABASE_ANON_KEY = 'pub';
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      llamadas.push(`${url} ${String(init?.body ?? '')}`);
      if (url.endsWith('/ical_exportar')) return Response.json({ cuarto: '101', canal: 'booking', eventos: [] });
      if (url.endsWith('/registrar_toque_nfc')) return Response.json('https://hotelandyatacames.org/wifi');
      if (url.endsWith('/salud')) return Response.json({ ok: true, cron_fallos_24h: 0, calendarios_atrasados: 0, avisos_atrasados: 0 });
      return new Response('{}', { status: 500 });
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete env.process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  it('ical toma el token de la query', async () => {
    const r = await ical(new Request(`https://h.app/api/ical?token=${TOKEN}.ics`));
    expect(r.status).toBe(200);
    expect(await r.text()).toContain('BEGIN:VCALENDAR');
    expect(llamadas[0]).toContain(TOKEN);
  });

  it('nfc redirige al destino de la placa', async () => {
    const r = await nfc(new Request('https://h.app/api/nfc?lugar=wifi'));
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toBe('https://hotelandyatacames.org/wifi');
  });

  it('nfc sin lugar lleva a la portada', async () => {
    const r = await nfc(new Request('https://h.app/api/nfc'));
    expect(r.headers.get('location')).toBe('https://h.app/');
  });

  it('health responde ok', async () => {
    const r = await salud();
    expect(r.status).toBe(200);
  });

  it('prereserva sin clave secreta no llama a nadie', async () => {
    const r = await prereserva(new Request('https://h.app/api/prereserva', { method: 'POST', body: '{}' }));
    expect(r.status).toBe(502);
    expect(llamadas).toHaveLength(0);
  });
});
