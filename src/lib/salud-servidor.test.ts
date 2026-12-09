import { describe, expect, it, vi } from 'vitest';
import { saludServidor } from './salud-servidor';

const env = { PUBLIC_SUPABASE_URL: 'https://x.supabase.co', PUBLIC_SUPABASE_ANON_KEY: 'pub' };
const f = (cuerpo: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(cuerpo), { status })) as unknown as typeof fetch;

describe('saludServidor', () => {
  it('200 con ok cuando todo va bien', async () => {
    const r = await saludServidor(env, f({ ok: true, cron_fallos_24h: 0, calendarios_atrasados: 0, avisos_atrasados: 0 }));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, web: true, base: true, cron_fallos_24h: 0, calendarios_atrasados: 0, avisos_atrasados: 0 });
  });
  it('503 si una tarea automática se atrasa', async () => {
    const r = await saludServidor(env, f({ ok: false, cron_fallos_24h: 0, calendarios_atrasados: 2, avisos_atrasados: 0 }));
    expect(r.status).toBe(503);
    expect((await r.json()).calendarios_atrasados).toBe(2);
  });
  it('503 si la base no responde o falla', async () => {
    expect((await saludServidor(env, f({}, 500))).status).toBe(503);
    const caida = vi.fn(async () => {
      throw new Error('red');
    }) as unknown as typeof fetch;
    expect(await (await saludServidor(env, caida)).json()).toMatchObject({ ok: false, base: false, motivo: 'base_sin_respuesta' });
  });
  it('no deja pasar campos extra de la base', async () => {
    const r = await saludServidor(env, f({ ok: true, cron_fallos_24h: 0, calendarios_atrasados: 0, avisos_atrasados: 0, secreto: 'x' }));
    expect(await r.text()).not.toContain('secreto');
  });
});
