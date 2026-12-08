// Cloudflare Pages Function: POST /api/prereserva → Turnstile + crear_prereserva (ver src/lib/prereserva-servidor.ts).
// Variables en Cloudflare Pages (Production): PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (secreto), TURNSTILE_SECRET_KEY (secreto).
import { prereservaServidor, type EnvPrereserva } from '../../src/lib/prereserva-servidor';

export const onRequest = (ctx: { request: Request; env: EnvPrereserva }) => prereservaServidor(ctx.request, ctx.env);
