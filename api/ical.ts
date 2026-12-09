// Vercel Function: GET /ical/<token> (reescrito a /api/ical?token=… en vercel.json) → calendario del cuarto para Booking o Airbnb.
import { icalServidor } from '../src/lib/canales-servidor.js';
import { envCanales } from './_env.js';

const manejar = (req: Request) => icalServidor(req, envCanales(), new URL(req.url).searchParams.get('token') ?? '');
export { manejar as GET, manejar as HEAD };
