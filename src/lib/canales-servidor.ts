// Canales públicos que corren en Cloudflare Pages Functions (RF-09, RF-50):
//   GET /ical/<token>.ics → calendario de un cuarto para Booking o Airbnb (functions/ical/[token].ts)
//   GET /r/<lugar>        → destino de la placa NFC, contando el toque (functions/r/[lugar].ts)
// Usan solo la clave publicable: las RPC (ical_exportar, registrar_toque_nfc) deciden qué se ve.

export interface EnvCanales {
  PUBLIC_SUPABASE_URL: string;
  PUBLIC_SUPABASE_ANON_KEY: string;
}

export interface Evento {
  uid: string;
  inicio: string; // AAAA-MM-DD
  fin: string; // AAAA-MM-DD, día de salida (no se cuenta)
  resumen: string;
}

const DOMINIO = 'hotelandyatacames.org';

/** Escapa texto según RFC 5545 (§ 3.3.11). */
const escaparTexto = (t: string) => t.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Corta líneas de más de 75 octetos (RFC 5545 § 3.1), sin partir caracteres. */
function plegar(linea: string): string {
  const enc = new TextEncoder();
  if (enc.encode(linea).length <= 75) return linea;
  const partes: string[] = [];
  let actual = '';
  for (const ch of linea) {
    const limite = partes.length === 0 ? 75 : 74; // las continuaciones empiezan con un espacio
    if (enc.encode(actual + ch).length > limite) {
      partes.push(actual);
      actual = ch;
    } else actual += ch;
  }
  partes.push(actual);
  return partes.join('\r\n ');
}

const fechaIcs = (f: string) => f.replace(/-/g, '');
const sello = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Calendario iCal de un cuarto: eventos de día completo, sin datos del huésped. */
export function generarIcs(cuarto: string, eventos: Evento[], ahora = new Date()): string {
  const lineas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Hotel Andy//Reservas//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escaparTexto(`Hotel Andy · Cuarto ${cuarto}`)}`,
  ];
  for (const e of eventos) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.inicio) || !/^\d{4}-\d{2}-\d{2}$/.test(e.fin)) continue;
    lineas.push(
      'BEGIN:VEVENT',
      `UID:${escaparTexto(e.uid)}@${DOMINIO}`,
      `DTSTAMP:${sello(ahora)}`,
      `DTSTART;VALUE=DATE:${fechaIcs(e.inicio)}`,
      `DTEND;VALUE=DATE:${fechaIcs(e.fin)}`,
      `SUMMARY:${escaparTexto(e.resumen)}`,
      'TRANSP:OPAQUE',
      'END:VEVENT',
    );
  }
  lineas.push('END:VCALENDAR');
  return lineas.map(plegar).join('\r\n') + '\r\n';
}

const rpc = (env: EnvCanales, nombre: string, cuerpo: unknown, f: typeof fetch) =>
  f(`${env.PUBLIC_SUPABASE_URL}/rest/v1/rpc/${nombre}`, {
    method: 'POST',
    headers: { apikey: env.PUBLIC_SUPABASE_ANON_KEY, authorization: `Bearer ${env.PUBLIC_SUPABASE_ANON_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify(cuerpo),
  });

const texto = (status: number, cuerpo: string, extra: Record<string, string> = {}) =>
  new Response(cuerpo, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...extra } });

/** GET /ical/<token>.ics. 404 si el token no existe (no se distingue de uno mal escrito). */
export async function icalServidor(req: Request, env: EnvCanales, token: string, f: typeof fetch = fetch): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') return texto(405, 'Método no permitido');
  const t = token.replace(/\.ics$/i, '');
  if (!/^[0-9a-f]{64}$/.test(t)) return texto(404, 'No encontrado');
  if (!env.PUBLIC_SUPABASE_URL || !env.PUBLIC_SUPABASE_ANON_KEY) return texto(502, 'Falta configuración');
  const r = await rpc(env, 'ical_exportar', { p_token: t }, f).catch(() => null);
  if (!r || !r.ok) return texto(502, 'No pudimos armar el calendario. Intenta en unos minutos.');
  const datos = (await r.json()) as { cuarto: string; eventos: Evento[] } | null;
  if (!datos) return texto(404, 'No encontrado');
  return new Response(req.method === 'HEAD' ? null : generarIcs(datos.cuarto, datos.eventos ?? []), {
    status: 200,
    headers: {
      'content-type': 'text/calendar; charset=utf-8',
      'content-disposition': `inline; filename="hotel-andy-${datos.cuarto.replace(/[^\w-]/g, '')}.ics"`,
      // Booking y Airbnb leen cada pocas horas; 5 minutos de caché alcanzan y protegen la base.
      'cache-control': 'public, max-age=300',
      'x-robots-tag': 'noindex',
    },
  });
}

/** GET /r/<lugar>: redirige al destino de la placa. Si algo falla, lleva a la web del hotel (el huésped nunca ve un error). */
export async function nfcServidor(req: Request, env: EnvCanales, lugar: string, f: typeof fetch = fetch): Promise<Response> {
  const casa = new URL('/', req.url).toString();
  const ir = (url: string) => new Response(null, { status: 302, headers: { location: url, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
  const l = lugar.toLowerCase();
  if (!/^[a-z0-9-]{1,40}$/.test(l) || !env.PUBLIC_SUPABASE_URL || !env.PUBLIC_SUPABASE_ANON_KEY) return ir(casa);
  const r = await rpc(env, 'registrar_toque_nfc', { p_lugar: l }, f).catch(() => null);
  if (!r || !r.ok) return ir(casa);
  const url = (await r.json().catch(() => null)) as unknown;
  return ir(typeof url === 'string' && url.startsWith('https://') ? url : casa);
}
