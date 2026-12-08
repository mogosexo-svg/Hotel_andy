interface ImportMetaEnv {
  readonly PUBLIC_SUPABASE_URL: string;
  readonly PUBLIC_SUPABASE_ANON_KEY: string;
  /** Cloudflare Turnstile (pre-reserva). Vacía en local: la web reserva directo por la RPC. */
  readonly PUBLIC_TURNSTILE_SITE_KEY?: string;
  readonly GOOGLE_PLACES_API_KEY?: string;
  readonly GOOGLE_PLACE_ID?: string;
  readonly GOOGLE_PLACES_BASE?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
