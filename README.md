# 🐇 Madriguera

Escribe una tontera y en menos de un minuto tienes un mini documental animado, con voz y link propio para mandárselo a tus amigos.

**En vivo:** https://madriguera-sh.vercel.app

![Madriguera: pantalla de inicio](docs/home.png)

Modo proyector (QR + muro en vivo): https://madriguera-sh.vercel.app/proyector.html

## Capturas

![Modo proyector](docs/proyector.png)

![Lección animada](docs/leccion.png)

## Por qué es cool

- Cualquier tema absurdo ("la vida emocional de una palta") se vuelve una lección animada de 5 escenas, con subtítulos, narración y tres datos curiosos al final.
- Cuatro estilos de narración: documental, pirata, trailer de Hollywood o para un niño de 5.
- Cada lección tiene su link `/l/<id>` con vista previa (OG tags) para WhatsApp y X.
- Un muro en vivo donde toda la sala ve aparecer los temas que manda por QR.
- Madriguera de conejo: cada lección sugiere 3 temas todavía más absurdos para seguir cavando.

## Cómo usarlo

1. Escanea el QR o entra al link y escribe un tema absurdo.
2. Elige modo y estilo: ⚡ Rápida (Haiku, ~25 s, liviana, ideal para el celular) o 🎨 Completa (Opus, ~1 min, más rica y con voz real).
3. Mira tu lección, compártela o sigue la madriguera con uno de los 3 temas sugeridos.

## Cómo usa Supabase

- **Postgres + RLS:** tabla `lessons` (tema, estilo, modo, estado `pending` / `ready` / `error`, HTML, audio y temas siguientes). Cualquiera lee e inserta un tema `pending` sin HTML; nadie edita ni borra desde el cliente. Solo el servidor, con la service role, completa la lección.
- **Realtime:** el muro usa `postgres_changes` sobre `lessons`. Las tarjetas aparecen como "cavando…" y pasan a "lista" sin recargar.
- **Storage:** bucket público `voces` con un mp3 por escena para las lecciones del modo Completa.
- Migraciones en `supabase/migrations/`.

## Stack

- Funciones de Vercel (`api/generate.js`, `api/lesson.js`), sin build: HTML, CSS y JS a mano.
- Claude Haiku (modo Rápida) y Opus (modo Completa) escriben la lección como HTML autocontenido con escenas SVG animadas.
- ElevenLabs pone la voz real de cada estilo; el modo Rápida usa la voz del navegador.
- Supabase para datos, tiempo real y archivos.

---

Esto es lo que construí hoy en el Supabase Builder Day Santiago, 10-dic-2026.
