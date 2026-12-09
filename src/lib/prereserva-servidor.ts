// Pre-reserva desde la web pasando por Cloudflare Turnstile (RNF-05). La usan api/prereserva.ts (Vercel) y functions/api/prereserva.ts (Cloudflare).
// Verifica el token con Cloudflare y recién entonces llama a crear_prereserva con la clave service_role,
// que nunca sale del servidor. Con `turnstile_obligatorio` activo en la base, la clave anon ya no puede reservar directo.

export interface EnvPrereserva {
  PUBLIC_SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  TURNSTILE_SECRET_KEY: string;
}

const CAMPOS = ['p_tipo_id', 'p_entrada', 'p_salida', 'p_personas', 'p_nombre', 'p_telefono', 'p_consentimiento', 'p_mascota'] as const;
const VERIFICAR = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

const json = (status: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

/** Respuestas: 200 con la pre-reserva; 400 con `{code: 'P0001', message}` (error que se muestra tal cual); 502 si algo falla atrás. */
export async function prereservaServidor(req: Request, env: EnvPrereserva, f: typeof fetch = fetch): Promise<Response> {
  if (req.method !== 'POST') return json(405, { message: 'Método no permitido' });
  if (!env.PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || !env.TURNSTILE_SECRET_KEY) return json(502, { message: 'Falta configuración' });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return json(400, { code: 'P0001', message: 'No pudimos leer tu reserva. Intenta de nuevo.' });
  }
  const token = typeof body.token === 'string' ? body.token : '';
  if (!token || token.length > 2048) return json(400, { code: 'P0001', message: 'Confirma que no eres un robot para guardar tu habitación.' });

  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET_KEY);
  form.append('response', token);
  // Cloudflare manda CF-Connecting-IP; Vercel, x-real-ip.
  const ip = req.headers.get('CF-Connecting-IP') ?? req.headers.get('x-real-ip');
  if (ip) form.append('remoteip', ip);
  let ok = false;
  try {
    const v = (await (await f(VERIFICAR, { method: 'POST', body: form })).json()) as { success?: boolean };
    ok = v.success === true;
  } catch {
    return json(502, { message: 'No pudimos verificar la reserva' });
  }
  if (!ok) return json(400, { code: 'P0001', message: 'No pudimos confirmar que no eres un robot. Recarga la página e intenta de nuevo.' });

  // Solo los campos de la web: p_fuente y p_hotel no se aceptan desde afuera.
  const args: Record<string, unknown> = {};
  for (const k of CAMPOS) if (k in body) args[k] = body[k];

  let r: Response;
  try {
    r = await f(`${env.PUBLIC_SUPABASE_URL}/rest/v1/rpc/crear_prereserva`, {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(args),
    });
  } catch {
    return json(502, { message: 'La base no respondió' });
  }
  const j = (await r.json().catch(() => null)) as { code?: string; message?: string } | null;
  if (r.ok) return json(200, j);
  if (j?.code === 'P0001' && j.message) return json(400, { code: 'P0001', message: j.message });
  return json(502, { message: 'La base respondió con un error' });
}
