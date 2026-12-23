import { env } from "../../config/env.js";
import { getGemini } from "../../config/gemini.js";
import { ApiError } from "../../utils/apiError.js";
import { type CatalogItem, getCatalog } from "./ai.catalog.js";
import { buildFigures, extractNeeds } from "./ai.needs.js";
import { buildSystemPrompt } from "./ai.prompt.js";
import type { ChatInput } from "./ai.schema.js";

const TIMEOUT_MS = 28_000;
const SAFE_LINKS = new Set(["/packages", "/contact", "/register", "/login"]);
const FALLBACK =
  "Sorry, I couldn't put together an answer for that. Could you rephrase it, or tell me your event type, guest count and budget?";

type Content = { role: "user" | "model"; parts: { text: string }[] };

// Gemini expects the conversation to start with the user and alternate roles
function toContents(messages: ChatInput["messages"]): Content[] {
  const out: Content[] = [];
  for (const m of messages) {
    const role = m.role === "user" ? "user" : "model";
    const last = out.at(-1);
    if (last && last.role === role) last.parts[0].text += `\n${m.content}`;
    else out.push({ role, parts: [{ text: m.content }] });
  }
  while (out.length && out[0].role === "model") out.shift();
  return out;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("AI_TIMEOUT")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function mapGeminiError(error: unknown): ApiError {
  const e = error as { status?: number; message?: string };
  if (e?.message === "AI_TIMEOUT") {
    return new ApiError(504, "The assistant took too long to answer. Please try again.");
  }
  console.error("Gemini error:", e?.status, e?.message?.slice(0, 300)); // never log the conversation
  if (e?.status === 429) {
    return new ApiError(429, "The assistant is very busy right now. Please try again in a minute.");
  }
  return new ApiError(502, "The assistant is temporarily unavailable. Please try again in a moment.");
}

// Removes links to packages that don't exist, and collects the real packages the answer points to
function finalize(text: string, catalog: CatalogItem[]) {
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const referenced: string[] = [];

  const reply = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label: string, href: string) => {
    const pkg = /^\/packages\/([a-f0-9]{24})$/i.exec(href);
    if (pkg) {
      const id = pkg[1].toLowerCase();
      if (!byId.has(id)) return label;
      if (!referenced.includes(id)) referenced.push(id);
      return match;
    }
    return SAFE_LINKS.has(href) ? match : label;
  });

  // Cards always carry the price from the database, whatever the text says
  const suggestions = referenced.slice(0, 3).map((id) => {
    const p = byId.get(id)!;
    return {
      id: p.id,
      name: p.name,
      image: p.image,
      pricePerPerson: p.pricePerPerson,
      minGuests: p.minGuests,
      category: p.category,
    };
  });

  return { reply: reply.trim(), suggestions };
}

export async function chat(messages: ChatInput["messages"]) {
  const catalog = await getCatalog();
  const system = buildSystemPrompt(catalog, buildFigures(catalog, extractNeeds(messages)));
  const contents = toContents(messages);

  let text: string | undefined;
  try {
    const response = await withTimeout(
      getGemini().models.generateContent({
        model: env.GEMINI_MODEL,
        contents,
        // No temperature/top_p: newer Gemini models ignore or reject them
        config: { systemInstruction: system, maxOutputTokens: 2048 },
      }),
      TIMEOUT_MS
    );
    text = response.text?.trim();
  } catch (error) {
    throw error instanceof ApiError ? error : mapGeminiError(error);
  }

  if (!text) return { reply: FALLBACK, suggestions: [] };
  return finalize(text, catalog);
}
