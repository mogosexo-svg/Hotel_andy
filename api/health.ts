// Vercel Function: GET /health (reescrito a /api/health en vercel.json) → estado para UptimeRobot.
import { saludServidor } from '../src/lib/salud-servidor.js';
import { envCanales } from './_env.js';

export const GET = () => saludServidor(envCanales());
