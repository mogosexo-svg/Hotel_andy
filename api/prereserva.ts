// Vercel Function: POST /api/prereserva → pre-reserva con Turnstile (src/lib/prereserva-servidor.ts).
import { prereservaServidor } from '../src/lib/prereserva-servidor.js';
import { envPrereserva } from './_env.js';

const manejar = (req: Request) => prereservaServidor(req, envPrereserva());
export { manejar as GET, manejar as POST };
