# Respaldos y monitoreo · Hotel Andy

> RNF-07 (respaldos) y RNF-08 (monitoreo). Todo es gratis: GitHub Actions, Cloudflare R2 (10 GB) y UptimeRobot.
> Las alertas llegan a **nosotros** (Soluciones Informáticas Mogolicous), nunca al hotel.

## Qué corre solo

| Qué | Dónde | Cuándo |
|---|---|---|
| Tests (tipos, vitest, pgTAP, flujos de n8n al día) | `.github/workflows/tests.yml` | Cada push y pull request |
| Respaldo cifrado de la base → R2, se guardan 30 días | `.github/workflows/respaldo.yml` | Todos los días, 03:17 en Guayaquil |
| Prueba de restauración del último respaldo | `.github/workflows/restauracion.yml` | El día 1 de cada mes |
| Ping para que Supabase gratis no pause el proyecto | El mismo respaldo diario (se conecta a la base) | Todos los días |
| `/health` | `functions/health.ts` → RPC `salud()` | Lo consulta UptimeRobot cada 5 min |

## 1 · Respaldos (una vez, ~15 min)

1. **Bucket en Cloudflare R2**: Cloudflare › R2 › *Create bucket* › `hotel-andy-respaldos` (ubicación automática).
   - *Settings › Object lifecycle rules*: borrar objetos de `diario/` después de 35 días. El workflow ya borra los de más de 30; esta regla es la red de seguridad.
2. **Token de R2**: R2 › *Manage API tokens* › *Create API token*, permiso **Object Read & Write**, solo para ese bucket. Copia el *Access Key ID*, el *Secret Access Key* y el *Account ID*.
3. **Cadena de conexión de Supabase**: Project › *Connect* › **Session pooler** (GitHub no llega por IPv6 a la conexión directa). Es la URI con la contraseña de la base.
4. **Clave del respaldo**: genera una con `openssl rand -base64 32` y guárdala en el gestor de contraseñas. **Sin esta clave los respaldos no se pueden abrir.**
5. **Secretos en GitHub**: repo › Settings › Secrets and variables › Actions › *New repository secret*.

   | Secreto | Valor |
   |---|---|
   | `SUPABASE_DB_URL` | La URI del paso 3 |
   | `RESPALDO_CLAVE` | La clave del paso 4 |
   | `R2_ACCOUNT_ID` | Account ID de Cloudflare |
   | `R2_ACCESS_KEY_ID` | Del paso 2 |
   | `R2_SECRET_ACCESS_KEY` | Del paso 2 |

   Opcional: variable `R2_BUCKET` si el bucket tiene otro nombre.
6. **Probar**: Actions › *Respaldo diario* › *Run workflow*. Después, Actions › *Prueba de restauración* › *Run workflow*. Las dos tienen que salir en verde.

**Qué se respalda**: los esquemas `public` (todo el hotel), `privado` (reglas y ajustes internos) y `auth` (usuarios del panel).
**Qué no se respalda**: las fotos de Storage (comprobantes, daños, facturas). Si llegan a importar, se agrega un paso con `rclone` en el mismo workflow.

### Restaurar de verdad (si algo se rompe)
1. Baja el respaldo de R2 (`diario/hotel-andy-<fecha>.dump.gpg`).
2. Descífralo: `gpg -o respaldo.dump -d hotel-andy-<fecha>.dump.gpg` (pide la clave).
3. Restaura en un proyecto de Supabase **nuevo** (nunca encima del de producción sin pensarlo dos veces). Primero las migraciones (`supabase/migrations`), después solo los datos: `pg_restore --data-only --no-owner -d "<URI>" respaldo.dump`.
4. Revisa en el panel: cuartos, reservas de la semana, caja del día y usuarios.

## 2 · Monitoreo con UptimeRobot (una vez, ~5 min)

Crea una cuenta gratis en uptimerobot.com con el correo de la empresa (no el del hotel) y dos monitores:

| Monitor | Tipo | URL | Cada | Alerta si |
|---|---|---|---|---|
| Web del hotel | HTTP(s) | `https://hotelandyatacames.org/` | 5 min | No responde 200 |
| Salud del sistema | Keyword | `https://hotelandyatacames.org/health` | 5 min | No aparece `"ok":true` |

`/health` responde **503** con el detalle cuando algo se atrasa:

| Campo | Qué significa si no es 0 | Qué revisar |
|---|---|---|
| `base: false` | Supabase no responde | status.supabase.com; si el proyecto se pausó, reactivarlo |
| `cron_fallos_24h` | Falló una tarea de `pg_cron` (liberar pre-reservas, cierres de caja, publicar web…) | `select * from cron.job_run_details where status = 'failed' order by start_time desc` |
| `calendarios_atrasados` | n8n no leyó un calendario de Booking/Airbnb en 1 hora | Que n8n esté arriba y el flujo **Calendarios** activo; el error está en Ajustes › Calendarios |
| `avisos_atrasados` | Un aviso de WhatsApp lleva más de 15 min sin salir | Que n8n esté arriba, el flujo **WhatsApp · avisos al equipo** activo y el token de Meta vigente |

`/health` solo devuelve contadores. Nunca muestra datos del hotel ni de huéspedes.

## 3 · Revisión mensual (5 min, el día 2)
- [ ] La *Prueba de restauración* del día 1 salió en verde.
- [ ] En R2 hay unos 30 respaldos y ninguno más viejo.
- [ ] UptimeRobot: disponibilidad del mes ≥ 99,9 %.
- [ ] Supabase › Advisors › Security: sin avisos nuevos.
