# Despliegue · pasos manuales

Lo que el código no puede hacer solo. Hazlo en este orden; cada paso dice dónde y cómo comprobarlo.
Ningún secreto se pega en el chat, en correos ni en el repo: solo en el panel del servicio que lo usa.

## 1. Vercel

La web corre en Vercel (proyecto `hotel_andy`, equipo YSA). Cada push a `main` despliega solo.
Las funciones del servidor están en `api/` y `vercel.json` reescribe `/health`, `/ical/<token>` y `/r/<lugar>` hacia ellas.
(La carpeta `functions/` es la versión equivalente para Cloudflare Pages, por si algún día se cambia.)

**Vercel → hotel_andy → Settings → Environment Variables** (Production y Preview).

| Nombre | Tipo | De dónde sale |
|---|---|---|
| `PUBLIC_SUPABASE_URL` | Plain | Supabase → Project Settings → API. Ya cargada |
| `PUBLIC_SUPABASE_ANON_KEY` | Plain | Clave *publishable* (`sb_publishable_…`). Ya cargada |
| `PUBLIC_TURNSTILE_SITE_KEY` | Plain | Cloudflare → Turnstile → el sitio → *Site key* |
| `SUPABASE_SERVICE_ROLE_KEY` | **Sensitive** | Clave *secret* (`sb_secret_…`). Solo aquí, nunca en el navegador |
| `TURNSTILE_SECRET_KEY` | **Sensitive** | Turnstile → *Secret key* |

Las `PUBLIC_*` se leen al construir: después de cambiarlas hay que volver a desplegar (Deployments → ⋯ → Redeploy).
Mientras falte `PUBLIC_TURNSTILE_SITE_KEY`, la web reserva directo con la clave pública (funciona igual, sin captcha).

En Turnstile, agrega como *hostnames* permitidos `hotelandy.vercel.app` y, cuando exista, `hotelandyatacames.org`.

Comprueba después de cada despliegue:

- `https://hotelandy.vercel.app/health` responde `{"ok":true,…}`.
- Hacer una pre-reserva de prueba desde la web funciona y aparece en el panel.

## 1b. Web de respaldo en Cloudflare Pages (automática)

La misma web, el mismo panel y las mismas funciones (`functions/`), en `https://hotel-andy-atacames.pages.dev`. Si Vercel se cae, se trabaja ahí sin cambiar nada más: los datos están en Supabase, así que el panel muestra lo mismo.

Lo hace GitHub Actions solo:

| Flujo | Cuándo | Qué hace |
|---|---|---|
| `.github/workflows/cloudflare.yml` | Cada push a `main` y cada 30 minutos | Construye y publica en Cloudflare. Cada 30 minutos solo publica si algo cambió (precios, fotos), comparando una huella con `/version.txt`. Crea el proyecto la primera vez y copia los secretos de las funciones. |
| `.github/workflows/vigilancia.yml` | Cada 5 minutos | Revisa las dos webs. Si la principal no responde 2 veces seguidas, abre un issue con la etiqueta `web-caida` (GitHub te manda un correo) con el enlace a la de respaldo. Cuando vuelve, lo cierra solo. |
| Bot de WhatsApp (n8n) | En cada mensaje con fotos | Si `WEB_URL` no responde, manda las fotos desde `WEB_URL_RESPALDO`. |

**Lo único que se hace una vez** (GitHub › Settings › Secrets and variables › Actions › *New repository secret*):

| Secreto | De dónde sale |
|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare › a la derecha de *Workers & Pages*, "Account ID". |
| `CLOUDFLARE_API_TOKEN` | Cloudflare › My Profile › API Tokens › *Create Token* › plantilla **Edit Cloudflare Workers**, y además el permiso *Account › Cloudflare Pages › Edit*. |
| `SUPABASE_SERVICE_ROLE_KEY` (opcional) | El mismo de Vercel. Sin él, el formulario de pre-reserva de la copia no funciona; el resto sí. |
| `TURNSTILE_SECRET_KEY` (opcional) | El mismo de Vercel, cuando se encienda Turnstile. |

Sin esos secretos el flujo no falla: avisa con una advertencia y no publica.

**Cambio automático del dominio** (cuando el dominio del hotel esté en Cloudflare): agrega el secreto `CLOUDFLARE_ZONE_ID` y la variable `DNS_NOMBRE` (por ejemplo `hotelandyatacames.org`), y en Cloudflare Pages agrega ese dominio al proyecto. Desde ahí la vigilancia apunta el dominio a la copia cuando Vercel se cae y lo regresa cuando vuelve. `DNS_PRINCIPAL` y `DNS_RESPALDO` ya traen `cname.vercel-dns.com` y `hotel-andy-atacames.pages.dev`.

## 2. Republicar la web al cambiar precios

1. Vercel → hotel_andy → Settings → Git → **Deploy Hooks** → crear uno (nombre `precios`, rama `main`).
2. Supabase → SQL Editor, con la URL que te dio Vercel:

```sql
insert into privado.ajustes (clave, valor)
values ('deploy_hook_url', to_jsonb('<URL del deploy hook>'::text))
on conflict (clave) do update set valor = excluded.valor;
```

Comprueba: cambia un precio en el panel y mira que en Vercel aparezca un despliegue nuevo en menos de 2 minutos.

## 3. Encender Turnstile obligatorio

Solo cuando el paso 1 esté completo, con las dos claves de Turnstile cargadas (la web ya manda las pre-reservas por `/api/prereserva`):

```sql
update privado.ajustes set valor = 'true'::jsonb where clave = 'turnstile_obligatorio';
```

Desde ahí, nadie puede crear pre-reservas llamando a Supabase directo sin pasar el captcha.
Si algo falla, vuelve a `'false'::jsonb` y la web sigue funcionando como antes.

## 4. Supabase: protección de contraseñas filtradas

**Authentication → Sign In / Providers → Email → Leaked password protection** → activar.
Rechaza contraseñas que aparecen en filtraciones conocidas (HaveIBeenPwned). El linter de Supabase lo marca como pendiente hasta que se active.

## 5. WhatsApp y n8n

Sigue `docs/WHATSAPP-META.md`: verificación del negocio en Meta, número, plantillas, credenciales de n8n y orden de importación de los flujos.
El token de Meta se pega solo en la credencial de n8n.

## 6. Respaldos y monitoreo

Sigue `docs/RESPALDOS-Y-MONITOREO.md`: bucket en Cloudflare R2, secretos de GitHub Actions (`SUPABASE_DB_URL`, `RESPALDO_CLAVE`, `R2_*`) y los dos monitores de UptimeRobot.
Guarda `RESPALDO_CLAVE` también en un gestor de contraseñas: sin ella los respaldos no se pueden abrir.

## 7. Calendarios de Booking y Airbnb

Panel → **Ajustes → Calendarios**:

1. Copia el enlace de *exportar* de cada cuarto y pégalo en Booking (Extranet → Tarifas y disponibilidad → Sincronizar calendarios) y en Airbnb (Calendario → Disponibilidad → Conectar calendarios).
2. Copia el enlace de *exportar* que te da Booking y Airbnb y pégalo en *Importar* del mismo cuarto.

El flujo `calendarios` de n8n sincroniza cada 15 minutos. Si un calendario no se lee en 2 horas, la dueña recibe el aviso `problema_calendario`.

## 8. Perfil de Airbnb (RF-51)

- [ ] Cuenta a nombre del hotel, verificada con la cédula de la dueña.
- [ ] Un anuncio por tipo de cuarto (7), con el mismo nombre que en la web.
- [ ] Mínimo 8 fotos por anuncio: cuarto, baño, vista, piscina, fachada. Las primeras 5 son las que se ven.
- [ ] Título con la palabra que buscan: "Atacames", "a pasos de la playa", "piscina".
- [ ] Descripción: qué incluye, horario de entrada y salida, mascotas sin cargo, cómo llegar.
- [ ] Precio igual o mayor que en la web (la web siempre más barata para reservar directo).
- [ ] Reglas de la casa iguales a las de Panel → Ajustes → Reglas del hotel.
- [ ] Calendario conectado por iCal (paso 7) antes de publicar.
- [ ] Reserva de prueba y cancelación, para ver que el cuarto se bloquea en el panel.

## 9. Usuarios del equipo

Cuando estén aprobados, cambia la usuaria de prueba de finanzas por la cuenta real de Aleida desde **Panel → Ajustes → Usuarios**, y borra la de prueba.
