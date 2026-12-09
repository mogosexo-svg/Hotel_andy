// Cloudflare Pages Function: GET /r/<lugar> → destino de la placa NFC, contando el toque (src/lib/canales-servidor.ts).
import { nfcServidor, type EnvCanales } from '../../src/lib/canales-servidor';

export const onRequest = (ctx: { request: Request; env: EnvCanales; params: { lugar: string } }) => nfcServidor(ctx.request, ctx.env, ctx.params.lugar);
