// Vercel Function: GET /health (reescrito a /api/health en vercel.json) → estado para UptimeRobot.
import { saludServidor } from '../src/lib/salud-servidor';
import { envCanales } from './_env';

export const GET = () => saludServidor(envCanales());
