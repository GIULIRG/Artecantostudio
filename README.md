# Daniel Rigoli · Vocal Coach

Sitio web estático (HTML, CSS y JS puros, sin frameworks pesados) pensado primero para celular, listo para subir a GitHub y publicar en Cloudflare Pages.

## Estructura de carpetas

```
.
├── index.html          # Página completa (12 secciones + SEO + Open Graph + JSON-LD)
├── css/
│   └── styles.css      # Estilos mobile-first, paleta oficial y animaciones
├── js/
│   └── main.js         # Carrusel Hero, menú móvil, tarjetas flip, acordeón FAQ y lightbox
└── img/                # Logos oficiales y fotos listas para reemplazar
```

## Imágenes en `/img`

Podés reemplazar cualquier foto simplemente sobrescribiendo el archivo con el mismo nombre:

- `hero.jpg`, `hero-2.jpg`, `hero-3.jpg` — Carrusel principal del Hero
- `daniel.jpg` — Foto de Daniel Rigoli en **Sobre mí**
- `clase-1.jpg` a `clase-6.jpg` — Galería mosaico **Nuestros alumnos en escena** (Pellegrini Concert)
- `show-pellegrini.jpg`, `show-desconcierto.jpg`, `show-broadway.jpg` — Tarjetas de **Shows y producciones**
- `testimonio-1.jpg`, `testimonio-2.jpg`, `testimonio-3.jpg` — Fotos de los alumnos en **Testimonios** (buscá `[REEMPLAZAR]` en `index.html`)
- `grupo.jpg` — Fondo del llamado final (**¿Listo para subirte al escenario?**)
- `logo-blanco.png`, `logo-oscuro.png`, `favicon.png`, `og-banner.png` — Identidad visual oficial

## Publicación en Cloudflare Pages

- **Opción 1 (GitHub -> Cloudflare Pages):** subí el repositorio y dejá el comando de build vacío con directorio raíz `/` (o usá `npm run build` con directorio de salida `dist`).
- **Opción 2 (Wrangler CLI):** iniciá sesión con `npx wrangler login` y ejecutá `npm run deploy`.
