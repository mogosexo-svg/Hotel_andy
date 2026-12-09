// Cloudflare Pages Function: GET /ical/<token>.ics → calendario de un cuarto para Booking o Airbnb (src/lib/canales-servidor.ts).
// Variables en Cloudflare Pages: PUBLIC_SUPABASE_URL y PUBLIC_SUPABASE_ANON_KEY (las mismas de la web).
import { icalServidor, type EnvCanales } from '../../src/lib/canales-servidor';

export const onRequest = (ctx: { request: Request; env: EnvCanales; params: { token: string } }) => icalServidor(ctx.request, ctx.env, ctx.params.token);
