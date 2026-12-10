# 🐇 Madriguera

Escribe una tontera y en 30 segundos tienes un mini documental animado para mandarle a tus amigos.

**En vivo:** https://madriguera-sh.vercel.app

## Por qué es cool

- Cualquier tema absurdo ("la vida emocional de una palta") se convierte en una lección animada de 5 escenas, con voz narrada y datos curiosos al final.
- Cuatro estilos de narración: documental, pirata, trailer de Hollywood o para un niño de 5.
- Cada lección tiene su propio link para compartir (con vista previa en WhatsApp y X), y un muro en vivo donde ves aparecer los temas de toda la sala, con QR para sumarse desde el celular.

## Cómo usa Supabase

- **Postgres:** una tabla `lessons` (tema, estilo, estado `pending` / `ready` / `error` y el HTML de la lección). Migración en `supabase/migrations/`.
- **RLS:** cualquiera puede leer las lecciones e insertar un tema nuevo (solo con estado `pending` y sin HTML). Nadie puede editar ni borrar desde el cliente; solo el servidor, con la service role, completa la lección.
- **Realtime:** el muro en vivo usa `postgres_changes` sobre `lessons`; las tarjetas aparecen como "cavando…" y pasan a "lista" sin recargar.
- **Claude** genera el HTML de la lección en una función de Vercel (`api/generate.js`) y lo guarda en Supabase.

## Cómo funciona

1. Escribes un tema y eliges un estilo; el navegador inserta la fila en `lessons` con estado `pending`.
2. El muro en vivo la muestra al instante vía Supabase Realtime, y se llama a la función `/api/generate`.
3. La función le pide a Claude un documento HTML animado y autocontenido (5 escenas, narración con `speechSynthesis`) y lo guarda en la fila con estado `ready`.
4. La lección se abre en `/l/:id`, lista para compartir con un botón.

---

Hecho en vivo en el Supabase Builder Day Santiago, 10-dic-2026.
