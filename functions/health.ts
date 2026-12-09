// Cloudflare Pages Function: GET /health → estado para UptimeRobot (src/lib/salud-servidor.ts).
import { saludServidor } from '../src/lib/salud-servidor';
import type { EnvCanales } from '../src/lib/canales-servidor';

export const onRequest = (ctx: { env: EnvCanales }) => saludServidor(ctx.env);
