// Courses, subjects and narration tones. Shared by the server (validation and prompt) and the
// home page (imports /engine/catalog.js). Slugs are stored in lessons and used in URLs: never
// rename one, only add.

// Chilean school years with their usual ages, plus adults.
export const LEVELS = [
  ["1b", "1° básico", "6 a 7 años"],
  ["2b", "2° básico", "7 a 8 años"],
  ["3b", "3° básico", "8 a 9 años"],
  ["4b", "4° básico", "9 a 10 años"],
  ["5b", "5° básico", "10 a 11 años"],
  ["6b", "6° básico", "11 a 12 años"],
  ["7b", "7° básico", "12 a 13 años"],
  ["8b", "8° básico", "13 a 14 años"],
  ["1m", "I medio", "14 a 15 años"],
  ["2m", "II medio", "15 a 16 años"],
  ["3m", "III medio", "16 a 17 años"],
  ["4m", "IV medio", "17 a 18 años"],
  ["adulto", "Adulto", "adultos"],
].map(([slug, label, ages]) => ({ slug, label, ages }));

export const SUBJECTS = [
  ["general", "Curiosidad general", "🔭"],
  ["matematica", "Matemática", "➗"],
  ["lenguaje", "Lenguaje", "📖"],
  ["ciencias", "Ciencias Naturales", "🔬"],
  ["historia", "Historia y Geografía", "🗺️"],
  ["ingles", "Inglés", "🗣️"],
  ["artes", "Artes y Música", "🎨"],
  ["tecnologia", "Tecnología", "💻"],
].map(([slug, label, icon]) => ({ slug, label, icon }));

// Stored style values stay as they were (voices and music are keyed on them); only labels change.
export const TONES = [
  ["normal", "🎬 Documental", "Un narrador claro y entusiasta, como un buen documental."],
  ["nino", "🧸 Cuento", "Una historia tierna con personajes, ideal para los más chicos."],
  ["pirata", "🏴‍☠️ Pirata", "Un capitán con jerga de mar explica el tema entre olas y tesoros."],
  ["trailer", "🍿 Trailer épico", "Voz grave y frases dramáticas, como el avance de una película."],
].map(([slug, label, help]) => ({ slug, label, help }));

export const DEFAULT_LEVEL = "adulto";
export const DEFAULT_SUBJECT = "general";

const find = (list, slug) => list.find((x) => x.slug === slug);
export const level = (slug) => find(LEVELS, slug);
export const subject = (slug) => find(SUBJECTS, slug);
export const tone = (slug) => find(TONES, slug);

// Unknown or missing values fall back to the defaults, so the prompt only ever gets catalog text.
export const pickLevel = (slug) => (level(slug) ? slug : DEFAULT_LEVEL);
export const pickSubject = (slug) => (subject(slug) ? slug : DEFAULT_SUBJECT);

// One short label for badges: "3° básico · Matemática".
export function badge(levelSlug, subjectSlug) {
  const l = level(levelSlug), s = subject(subjectSlug);
  return [l && l.label, s && s.slug !== DEFAULT_SUBJECT && s.label].filter(Boolean).join(" · ");
}
