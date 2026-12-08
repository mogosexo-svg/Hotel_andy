import { describe, expect, it, vi } from 'vitest';
import { prereservaServidor } from './prereserva-servidor';

const env = { PUBLIC_SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'srv', TURNSTILE_SECRET_KEY: 'sec' };
const pedir = (body: unknown) =>
  new Request('https://h.org/api/prereserva', { method: 'POST', body: JSON.stringify(body), headers: { 'CF-Connecting-IP': '1.2.3.4' } });
const resp = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe('prereservaServidor', () => {
  it('sin token no llama a nadie', async () => {
    const f = vi.fn();
    const r = await prereservaServidor(pedir({ p_nombre: 'Ana' }), env, f);
    expect(r.status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });

  it('token rechazado por Cloudflare: no reserva', async () => {
    const f = vi.fn().mockResolvedValueOnce(resp(200, { success: false }));
    const r = await prereservaServidor(pedir({ token: 't' }), env, f);
    expect(r.status).toBe(400);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('token válido: reserva con service_role y solo los campos de la web', async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(resp(200, { success: true }))
      .mockResolvedValueOnce(resp(200, { codigo: 'A1B2' }));
    const r = await prereservaServidor(pedir({ token: 't', p_nombre: 'Ana', p_fuente: 'whatsapp', p_hotel: 'otro' }), env, f);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ codigo: 'A1B2' });
    const [url, init] = f.mock.calls[1];
    expect(url).toBe('https://x.supabase.co/rest/v1/rpc/crear_prereserva');
    expect(init.headers.authorization).toBe('Bearer srv');
    expect(JSON.parse(init.body)).toEqual({ p_nombre: 'Ana' });
    const verif = f.mock.calls[0][1].body as FormData;
    expect(verif.get('remoteip')).toBe('1.2.3.4');
  });

  it('error de negocio de la base pasa tal cual', async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(resp(200, { success: true }))
      .mockResolvedValueOnce(resp(400, { code: 'P0001', message: 'Ya no quedan cuartos de ese tipo para esas fechas' }));
    const r = await prereservaServidor(pedir({ token: 't' }), env, f);
    expect(r.status).toBe(400);
    expect((await r.json()).message).toBe('Ya no quedan cuartos de ese tipo para esas fechas');
  });

  it('otro error de la base no filtra detalles', async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(resp(200, { success: true }))
      .mockResolvedValueOnce(resp(500, { code: 'XX000', message: 'detalle interno' }));
    const r = await prereservaServidor(pedir({ token: 't' }), env, f);
    expect(r.status).toBe(502);
    expect(JSON.stringify(await r.json())).not.toContain('interno');
  });
});
