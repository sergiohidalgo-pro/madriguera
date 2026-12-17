# 🐇 Madriguera

Elige un tema y un curso: en menos de un minuto tienes una micro-lección animada, con voz, un ejemplo resuelto, una pregunta para comprobar y link propio para compartir.

Nació en el Supabase Builder Day Santiago (10-dic-2026) como un generador de lecciones sobre temas absurdos. Desde v0.4 es una **plataforma educativa abierta**: lecciones por curso y asignatura, camino a ser exportables a video y publicables en redes, con un motor open source que cualquiera puede correr con sus propias cuentas.

**En vivo:** https://madriguera-sh.vercel.app · modo sala de clases: https://madriguera-sh.vercel.app/proyector.html (opcional `?l=3b&a=matematica` para mostrar solo un curso y una asignatura)

![Madriguera: pantalla de inicio](docs/home.png)

## Capturas

![Modo proyector](docs/proyector.png)

![Lección animada](docs/leccion.png)

## Qué hace hoy

- Eliges curso (1° básico a IV medio, o adulto) y asignatura; el contenido se ajusta a ese nivel en Chile.
- Cada lección es una clase corta: por qué importa, la idea central, un ejemplo resuelto, una pregunta de comprobación con tiempo para pensar y un resumen de ideas clave.
- Cuatro tonos de narración: documental, cuento, pirata o trailer épico.
- Dos velocidades: ⚡ Rápida (Haiku, ~25 s, liviana para el celular) y 🎨 Completa (Opus, ~1 min, más rica).
- Cada lección tiene su link `/l/<id>` con vista previa para WhatsApp y X.
- Una biblioteca filtrable por curso y asignatura que se actualiza en vivo, y cada lección sugiere 3 temas para seguir aprendiendo.
- Cuota diaria por visitante y un presupuesto de gasto diario, para que la versión pública no se coma la cuenta.

## Hoja de ruta

| Versión | Qué trae |
|---|---|
| v0.2 | Publicable: cuota y presupuesto diario, licencia MIT |
| v0.3 | Motor v2: la lección como datos y un reproductor con el audio como reloj |
| v0.4 | Educativa: curso o edad, asignatura y estructura pedagógica |
| v0.5 | Exportar a MP4 vertical para redes |
| v0.6 | Motor abierto: CLI y API, corre en tu equipo con tus cuentas |
| v0.7 | Cuentas y niveles: gratis, con tu propia cuenta o pagado |
| v0.8 | Rutinas: videos diarios de lo que necesitas reforzar |
| v0.9 | Publicación programada en Instagram, TikTok y YouTube Shorts |
| v1.0 | Motores de video de punta y packs de créditos |

## Cómo funciona

- **Vercel:** HTML estático y funciones en `api/`, sin build.
  - `api/lessons.js` revisa la cuota y crea la lección.
  - `api/generate.js` le pide la lección a Claude, genera las voces y registra el costo real.
  - `api/lesson.js` sirve la página `/l/<id>`.
  - `api/ping.js` corre una vez al día para que Supabase no pause el proyecto.
- **Claude:** Haiku (modo Rápida) y Opus (modo Completa) escriben la lección como HTML autocontenido con escenas SVG animadas.
- **ElevenLabs:** voz real por estilo y música de fondo. Sin clave, la lección usa la voz del navegador.
- **Supabase:**
  - **Postgres + RLS:** tabla `lessons` legible por cualquiera, que solo el servidor escribe.
  - **Registro privado:** `generation_log` guarda tokens, caracteres de voz y costo por lección, y la IP solo como hash con sal. Sin permisos para el cliente.
  - **Realtime:** la biblioteca y el modo sala de clases escuchan `postgres_changes` sobre `lessons`.
  - **Storage:** bucket público `voces` con un mp3 por escena y la música por estilo.
  - Migraciones en `supabase/migrations/`.

## Correrlo en tu equipo

1. Crea un proyecto en Supabase y aplica las migraciones: `supabase link --project-ref <ref>` y `supabase db push`.
2. Crea un proyecto en Vercel apuntando a este repo y define estas variables:

| Variable | Para qué |
|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Proyecto de Supabase |
| `ANTHROPIC_API_KEY` | Clave de la API de Claude |
| `ELEVENLABS_API_KEY` | Opcional: voces reales |
| `LESSON_MODEL` | Opcional: modelo del modo Completa (por defecto `claude-opus-5-5`) |
| `IP_SALT` | Texto aleatorio largo para el hash de las IP |
| `DAILY_BUDGET_USD` | Tope de gasto en 24 h, Claude y voz juntos (por defecto 2) |
| `QUOTA_IP_RAPIDA`, `QUOTA_IP_COMPLETA` | Lecciones por IP en 24 h (por defecto 5 y 1) |
| `OWNER_API_TOKEN` | Opcional: token de la API de dueño (16 caracteres o más); sin él la API responde 401 |
| `OWNER_DAILY_BUDGET_USD` | Tope de gasto en 24 h de la API de dueño, aparte del de los visitantes (por defecto 1) |

3. En local: `vercel env pull .env.local` y `vercel dev`.
4. Pruebas: `npm test`.

## Exportar una lección a video

Convierte una lección v2 en un MP4 vertical de 1080×1920 a 30 cuadros por segundo, con la voz y la música. Necesita Node 22 o más nuevo, Google Chrome (o `CHROME_PATH`) y ffmpeg.

```
npm run export -- <id-de-la-lección> -o leccion.mp4
```

El id es el de la URL `/l/<id>`; también acepta un archivo JSON con `{ data, audio, style }`. El exportador usa el mismo reproductor que el navegador y lo posiciona cuadro a cuadro, así que el video se ve igual que la lección en pantalla. En un iMac, una lección de 51 s tarda unos 2 minutos.

## Motor abierto: tu guion, tu equipo, tus cuentas

`madriguera` genera el video completo en tu computador, sin pasar por el sitio. Mismos requisitos que el exportador.

```
npm run madriguera -- write "La tabla del 6" --level 3b --subject matematica -o guion.json
npm run madriguera -- render guion.json -o leccion.mp4
```

- **`write`** le pide el guion a Claude. Con `ANTHROPIC_API_KEY` usa la API; sin ella usa Claude Code (`claude -p`) con la suscripción de quien tenga la sesión abierta. `--mode rapida` (Haiku, por defecto) o `completa` (Opus).
- **`render`** acepta el guion de `write` o uno escrito por ti o por tu propio prompt, con la forma de [`examples/guion.json`](examples/guion.json): título, escenas (`say`, `svg`, `sky`, `deco`), pregunta de comprobación, cierre y datos. Así puedes llevar a video, por ejemplo, el resumen de tu día.
- **Voz** (`--voice`):
  - `auto` (por defecto): usa la del guion si trae audio; si no, ElevenLabs si hay `ELEVENLABS_API_KEY`, y si no, la voz de macOS.
  - `elevenlabs`: con tu clave, las mismas voces del sitio.
  - `say` o `say:<Nombre>`: voz de macOS, sin costo. Prefiere español de Chile, luego latinoamericano. **Solo para uso personal:** la licencia de macOS no permite publicar ni usar comercialmente grabaciones de sus voces, así que no subas esos videos a redes.
  - `none`: solo subtítulos.
- `--no-outro` quita el cierre de Madriguera; `--music none` quita la música (si no, se descarga la del sitio según el tono).

### API de dueño

Para tareas programadas (por ejemplo, una lección diaria): `POST /api/v1/lessons` con `Authorization: Bearer $OWNER_API_TOKEN`. Responde cuando la lección está lista, con `{ id, url, status, listed }`.

```
curl -s https://<tu-sitio>/api/v1/lessons -H "Authorization: Bearer $OWNER_API_TOKEN" \
  -H "Content-Type: application/json" -d '{"topic": "La tabla del 7", "level": "3b", "subject": "matematica"}'
curl -s https://<tu-sitio>/api/v1/lessons -H "Authorization: Bearer $OWNER_API_TOKEN" \
  -H "Content-Type: application/json" -d "{\"script\": $(cat guion.json)}"
```

- Con `topic`, Claude escribe la lección como en el sitio (`mode` `completa` por defecto, o `rapida`).
- Con `script`, la lección sale de tu guion (la forma de `examples/guion.json`, o una lección guardada por `write`): no se llama a Claude, solo se generan las voces. Los dibujos se limpian igual que los de Claude y el audio que traiga el guion se descarta. Como en el sitio, se usan hasta 6 escenas (4 en `rapida`) y cada frase se corta en 220 caracteres.
- Las lecciones quedan **fuera del muro** salvo que envíes `"listed": true`; se abren con su link y no se indexan.
- Tiene su propio tope diario (`OWNER_DAILY_BUDGET_USD`) y no gasta el de los visitantes.

## Licencia

MIT. Ver [LICENSE](LICENSE).
