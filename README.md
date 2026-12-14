# Daniel Rigoli · Vocal Coach — Web + Plataforma de Curso Online (100% Cloudflare)

Sitio web profesional y plataforma propia de curso online alojados íntegramente en **Cloudflare** (Pages + Pages Functions en TypeScript + D1 + R2 + Cloudflare Stream), con cobros por **Mercado Pago (Checkout Pro)** y mails transaccionales con **Resend**.

---

## Estructura del proyecto

```
├── public/                 # Sitio estático (HTML, CSS, JS, imágenes WebP, _headers, robots.txt, sitemap.xml)
├── functions/              # Backend en Cloudflare Pages Functions (TypeScript)
│   ├── _middleware.ts      # Protección CSRF (Origin + X-CSRF-Token) y manejo seguro de errores
│   ├── lib/                # PBKDF2-SHA256, sesiones, rate limit, Turnstile, Mercado Pago, Stream JWT, Resend
│   └── api/                # Endpoints: auth, course, waitlist, checkout, webhooks, student, video-token, pdf, admin
├── migrations/             # Migraciones SQL para Cloudflare D1 (0001_init.sql y 0002_seed.sql)
├── scripts/                # Generador de SQL para crear el usuario admin de Daniel
├── tests/                  # Pruebas automatizadas de pagos, webhooks, tokens Stream, R2 y seguridad
├── wrangler.toml           # Configuración de bindings (D1 y R2) y variables públicas
└── .dev.vars.example       # Plantilla de secretos (copiar como .dev.vars para desarrollo local)
```

---

## Guía de puesta en marcha paso a paso (sin conocimientos técnicos avanzados)

> **Antes de empezar:** necesitás tener instalado [Node.js](https://nodejs.org/) (versión 20 o superior), una cuenta en **GitHub** y una cuenta gratuita/paga en **Cloudflare**. Luego ejecutá `npm install` y `npx wrangler login` en tu computadora.

### Paso 1 · Crear la base de datos D1 y correr las migraciones
1. Copiá `wrangler.example.toml` como `wrangler.toml` (este archivo solo se usa cuando ya creaste tu D1 y tu R2; mientras no estén creados, podés desplegar la web directamente desde Cloudflare Pages sin `wrangler.toml`).
2. En tu terminal, dentro de la carpeta del proyecto, ejecutá:
   ```bash
   npx wrangler d1 create daniel-rigoli-db
   ```
3. Copiá el `database_id` que aparece en pantalla y pegalo en `wrangler.toml` (reemplazando `00000000-0000-0000-0000-000000000000`).
4. Aplicá las tablas y los datos iniciales:
   ```bash
   npm run db:migrate:remote
   ```
   *(Para probar en tu computadora primero, corré `npm run db:migrate:local`.)*

### Paso 2 · Crear el bucket privado R2 (para los PDFs)
1. Ejecutá:
   ```bash
   npx wrangler r2 bucket create daniel-rigoli-materiales
   ```
2. **Importante:** NO habilites acceso público al bucket. Los PDFs se entregan únicamente a alumnos con sesión iniciada e inscripción activa a través de `/api/pdf/:lessonId`.

### Paso 3 · Activar Cloudflare Stream, subir videos y activar "Require Signed URLs"
1. Entrá al panel de Cloudflare → **Stream** y activá el servicio.
2. Subí cada video del curso. En la configuración de **cada video**, activá:
   - **Require Signed URLs** (obligatorio).
   - **Allowed Origins**: agregá tu dominio (por ejemplo `danielrigoli.com` y `www.danielrigoli.com`).
3. Creá una clave de firma (Signing Key) desde la API de Stream o el panel de Stream y guardá dos datos:
   - `STREAM_SIGNING_KEY_ID` (el `id` de la clave).
   - `STREAM_SIGNING_KEY_JWK` (el valor `jwk` en base64).
4. En `wrangler.toml`, pegá tu subdominio de cliente de Stream en `STREAM_CUSTOMER_SUBDOMAIN` (por ejemplo `customer-abc123xyz.cloudflarestream.com`).
5. Desde `/admin.html`, pegá el **Video ID** de cada clase cuando cargues las lecciones.

### Paso 4 · Crear la aplicación en Mercado Pago y configurar el webhook
1. Entrá a [Mercado Pago Developers](https://www.mercadopago.com.ar/developers/panel) y creá una aplicación nueva de tipo **Pagos online → Checkout Pro**.
2. Copiá tu **Access Token** (empezá usando el de **Pruebas / Sandbox** antes de pasar a producción) → ese valor va en `MP_ACCESS_TOKEN`.
3. En el menú izquierdo entrá a **Webhooks → Configurar notificaciones**:
   - **URL de producción / pruebas:** `https://TU-DOMINIO/api/webhooks/mercadopago`
   - **Eventos:** marcá **Pagos (`payment`)**.
   - Copiá la **Clave secreta** del webhook → ese valor va en `MP_WEBHOOK_SECRET`.

### Paso 5 · Crear cuenta en Resend y verificar tu dominio
1. Creá una cuenta en [Resend](https://resend.com/).
2. Andá a **Domains → Add Domain**, agregá tu dominio (ej. `danielrigoli.com`) y cargá los registros DNS (DKIM/SPF) en Cloudflare DNS.
3. En **API Keys → Create API Key**, creá una clave y guardala como `RESEND_API_KEY`.
4. En `wrangler.toml`, ajustá `RESEND_FROM_EMAIL` con una casilla de tu dominio verificado (ej. `Daniel Rigoli Vocal Coach <cursos@danielrigoli.com>`).

### Paso 6 · Crear el widget de Cloudflare Turnstile (anti-bots)
1. En el panel de Cloudflare → **Turnstile → Add widget**.
2. Agregá tu dominio (y `localhost` si querés probar en tu compu).
3. Copiá la **Site Key** y pegala en `wrangler.toml` (`TURNSTILE_SITE_KEY`).
4. Copiá la **Secret Key** y guardala como secreto `TURNSTILE_SECRET`.

### Paso 7 · Conectar GitHub y cargar todos los secretos en Cloudflare Pages
1. Subí este repositorio a GitHub.
2. En Cloudflare → **Workers & Pages → Create → Pages → Connect to Git** y elegí tu repo.
   - **Build command:** dejar vacío.
   - **Build output directory:** `public`.
3. En **Settings → Functions → Bindings**, conectá:
   - D1 Database: nombre de variable `DB` → `daniel-rigoli-db`.
   - R2 Bucket: nombre de variable `BUCKET` → `daniel-rigoli-materiales`.
4. En **Settings → Variables and Secrets**, agregá como **Secret** (encriptados):
   - `MP_ACCESS_TOKEN`
   - `MP_WEBHOOK_SECRET`
   - `STREAM_SIGNING_KEY_ID`
   - `STREAM_SIGNING_KEY_JWK`
   - `RESEND_API_KEY`
   - `TURNSTILE_SECRET`
   - `SESSION_SECRET` *(una frase aleatoria larga de al menos 32 caracteres)*

### Paso 8 · Crear el usuario administrador de Daniel
Ejecutá en tu computadora el script incluido (reemplazando por el mail y clave que elija Daniel):
```bash
npm run admin:hash -- "daniel@tudominio.com" "Daniel Rigoli" "UnaClaveMuySegura2026!"
```
El comando te imprime el comando exacto de `wrangler d1 execute` ya listo para copiar, pegar y ejecutar. Después Daniel entra a `/ingresar.html` y accede directo a `/admin.html`.

### Paso 9 · Probar todo en modo Sandbox de Mercado Pago antes de lanzar
1. Verificá que en `wrangler.toml` tengas `MP_SANDBOX = "true"` y en Cloudflare Pages uses las credenciales de prueba de Mercado Pago.
2. Entrá a `/admin.html`, cargá al menos 1 módulo, 1 clase con video de Stream y 1 PDF, fijá el precio y tildá **Curso publicado**.
3. En una ventana de incógnito, creá una cuenta de alumno en `/registro.html`, entrá a `/curso.html` y probá:
   - **Compra aprobada** (tarjeta de prueba aprobada de MP) → debe redirigir a `/pago-exitoso.html`, habilitar `/mi-curso.html` y mandar el mail de bienvenida.
   - **Compra rechazada** → debe llevar a `/pago-error.html` y mantener el curso bloqueado.
   - **Compra pendiente** → debe llevar a `/pago-pendiente.html` y mantener el curso bloqueado hasta acreditación.
4. Cuando todas las pruebas funcionen perfecto, cambiá `MP_ACCESS_TOKEN` y `MP_WEBHOOK_SECRET` por las credenciales de **Producción** de Mercado Pago y poné `MP_SANDBOX = "false"` en `wrangler.toml`.

---

## Seguridad extra y operación recomendada (Argentina)

### 1) Proteger `/admin.html` con Cloudflare Access (doble barrera)
Además del rol `admin` en la base de datos, podés poner una barrera previa con código al mail de Daniel:
1. En Cloudflare → **Zero Trust → Access → Applications → Add an application → Self-hosted**.
2. Protegé las rutas `TU-DOMINIO/admin.html` y `TU-DOMINIO/api/admin/*`.
3. En **Policies**, creá una regla **Allow** solo para el correo de Daniel (método **One-time PIN** por mail).
4. En `wrangler.toml`, poné `ADMIN_EMAIL = "el-mail-de-daniel@dominio.com"` y cambiá `CF_ACCESS_ENABLED = "true"`.

### 2) Activar verificación en dos pasos (2FA) en todas las cuentas
Antes de publicar en producción, activá **2FA (autenticación en dos factores con app autenticadora)** en:
- **Cloudflare**
- **Mercado Pago**
- **GitHub**
- **Resend**

### 3) Respaldo semanal de la base de datos D1
- **Automático (Time Travel de D1):** Cloudflare D1 guarda automáticamente puntos de restauración de los últimos 30 días. Si alguna vez necesitás volver atrás:
  ```bash
  npx wrangler d1 time-travel info daniel-rigoli-db
  ```
- **Exportación manual semanal:** una vez por semana corré este comando y guardá el archivo `.sql` en una carpeta segura (por ejemplo Google Drive privado):
  ```bash
  npx wrangler d1 export daniel-rigoli-db --remote --output=backup-daniel-rigoli.sql
  ```

### 4) Revisión legal antes de lanzar
- Completá los campos marcados con `[REEMPLAZAR]` en `public/privacidad.html`, `public/terminos.html` y `public/.well-known/security.txt` (CUIT, domicilio, mail de contacto y duración del acceso al curso).
- Revisá `public/terminos.html` y `public/privacidad.html` con un abogado antes de habilitar las ventas.

---

## Pruebas automatizadas incluidas

Podés correr la verificación de TypeScript y toda la suite de pruebas (compra aprobada, rechazada, pendiente, webhook duplicado/idempotencia, alumno sin inscripción intentando ver video o bajar PDF, token de video vencido, protección CSRF y rate limit de login) con:

```bash
npm run typecheck
npm test
```

## Reemplazar las fotos de la web pública

Todas las fotos están en `public/img/` en formato **WebP** con nombres claros:
- `hero.webp`, `hero-2.webp`, `hero-3.webp` — Carrusel del Hero
- `daniel.webp` — Foto de Daniel en **Sobre mí**
- `alumno-1.webp` a `alumno-6.webp` — Galería **Nuestros alumnos en escena**
- `show-1.webp`, `show-2.webp`, `show-3.webp` — **Shows y producciones**
- `testimonio-1.webp` a `testimonio-3.webp` — **Testimonios** (buscá `[REEMPLAZAR]` en `public/index.html`)
- `grupo.webp` — Fondo del llamado final
- `logo-blanco.png` y `logo-circular.png` — Logos oficiales
