// Vercel Function: GET /r/<lugar> (reescrito a /api/nfc?lugar=… en vercel.json) → destino de la placa NFC, contando el toque.
import { nfcServidor } from '../src/lib/canales-servidor';
import { envCanales } from './_env';

export const GET = (req: Request) => nfcServidor(req, envCanales(), new URL(req.url).searchParams.get('lugar') ?? '');
