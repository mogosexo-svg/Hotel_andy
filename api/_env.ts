// Variables de entorno de Vercel para las funciones de api/. Los archivos que empiezan con _ no se publican como ruta.
// Sin @types/node: se declara solo lo que se usa.
declare const process: { env: Record<string, string | undefined> };

export const envCanales = () => ({
  PUBLIC_SUPABASE_URL: process.env.PUBLIC_SUPABASE_URL ?? '',
  PUBLIC_SUPABASE_ANON_KEY: process.env.PUBLIC_SUPABASE_ANON_KEY ?? '',
});

export const envPrereserva = () => ({
  PUBLIC_SUPABASE_URL: process.env.PUBLIC_SUPABASE_URL ?? '',
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
  TURNSTILE_SECRET_KEY: process.env.TURNSTILE_SECRET_KEY ?? '',
});
