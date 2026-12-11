// Shape of a v2 lesson as Claude writes it (structured output). The API cannot enforce lengths
// or item counts, so engine/validate.js checks those and turns the reply into the stored lesson.
const str = { type: "string" };
const strings = { type: "array", items: str };

export const LESSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["refused", "title", "hook", "accent", "intro_svg", "scenes", "check", "final_say", "facts", "next"],
  properties: {
    refused: { type: "boolean" },
    title: str,
    hook: str,
    accent: str,
    intro_svg: str,
    scenes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["say", "svg", "sky", "deco"],
        properties: { say: str, svg: str, sky: strings, deco: str },
      },
    },
    // Check question: three options, `answer` is the index of the right one (0-2).
    check: {
      type: "object",
      additionalProperties: false,
      required: ["question", "options", "answer", "explain"],
      properties: { question: str, options: strings, answer: { type: "integer" }, explain: str },
    },
    final_say: str,
    facts: strings,
    next: strings,
  },
};

// Scenes before the final one: the fast mode is shorter and cheaper.
export const SCENES = { rapida: 3, completa: 5 };
