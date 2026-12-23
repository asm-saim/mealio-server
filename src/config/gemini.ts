import { GoogleGenAI } from "@google/genai";
import { ApiError } from "../utils/apiError.js";
import { env } from "./env.js";

let client: GoogleGenAI | undefined;

export function getGemini(): GoogleGenAI {
  if (!env.GEMINI_API_KEY) {
    throw new ApiError(503, "The assistant isn't available right now. Please try again later.");
  }
  client ??= new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  return client;
}
