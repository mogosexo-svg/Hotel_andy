// GET /health (functions/health.ts) para UptimeRobot (RNF-08). 200 con {"ok":true} si la web, la base y las tareas
// automáticas van bien; 503 si no. Solo contadores: nunca datos del hotel ni de huéspedes.
import type { EnvCanales } from './canales-servidor.js';

const json = (status: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });

export async function saludServidor(env: EnvCanales, f: typeof fetch = fetch): Promise<Response> {
  if (!env.PUBLIC_SUPABASE_URL || !env.PUBLIC_SUPABASE_ANON_KEY) return json(503, { ok: false, web: true, base: false, motivo: 'falta_configuracion' });
  const control = new AbortController();
  const tiempo = setTimeout(() => control.abort(), 8000);
  try {
    const r = await f(`${env.PUBLIC_SUPABASE_URL}/rest/v1/rpc/salud`, {
      method: 'POST',
      headers: { apikey: env.PUBLIC_SUPABASE_ANON_KEY, authorization: `Bearer ${env.PUBLIC_SUPABASE_ANON_KEY}`, 'content-type': 'application/json' },
      body: '{}',
      signal: control.signal,
    });
    if (!r.ok) return json(503, { ok: false, web: true, base: false, motivo: `base_http_${r.status}` });
    const s = (await r.json()) as Record<string, unknown>;
    const cuenta = (k: string) => (typeof s[k] === 'number' ? s[k] : null);
    const ok = s.ok === true;
    return json(ok ? 200 : 503, {
      ok,
      web: true,
      base: true,
      cron_fallos_24h: cuenta('cron_fallos_24h'),
      calendarios_atrasados: cuenta('calendarios_atrasados'),
      avisos_atrasados: cuenta('avisos_atrasados'),
    });
  } catch {
    return json(503, { ok: false, web: true, base: false, motivo: 'base_sin_respuesta' });
  } finally {
    clearTimeout(tiempo);
  }
}
