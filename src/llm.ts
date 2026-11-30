/**
 * OpenRouter client via LangChain.js ChatOpenAI.
 * OpenRouter is OpenAI-compatible, so we use ChatOpenAI with custom baseURL.
 */

import { ChatOpenAI } from "@langchain/openai";

import "dotenv/config";

/**
 * LLM client configured for OpenRouter.
 * Temperature 0 for deterministic extraction.
 * Model must support structured outputs / tool calling.
 */
export const llm = new ChatOpenAI({
  model: process.env["OPENROUTER_MODEL"] ?? "openai/gpt-4o-mini",
  temperature: 0,
  maxRetries: 2,
  apiKey: process.env["OPENROUTER_API_KEY"],
  configuration: {
    baseURL: "https://openrouter.ai/api/v1",
    defaultHeaders: {
      "HTTP-Referer": "http://localhost:3000",
      "X-Title": "ats-scorer",
    },
  },
  modelKwargs: { seed: 42 }, // best-effort reproducibility
});

/**
 * Create a new LLM instance with custom configuration.
 * Useful for testing or different model requirements.
 */
export function createLLM(options?: {
  model?: string;
  temperature?: number;
  apiKey?: string;
}): ChatOpenAI {
  return new ChatOpenAI({
    model:
      options?.model ?? process.env["OPENROUTER_MODEL"] ?? "openai/gpt-4o-mini",
    temperature: options?.temperature ?? 0,
    maxRetries: 2,
    apiKey: options?.apiKey ?? process.env["OPENROUTER_API_KEY"],
    configuration: {
      baseURL: "https://openrouter.ai/api/v1",
      defaultHeaders: {
        "HTTP-Referer": "http://localhost:3000",
        "X-Title": "ats-scorer",
      },
    },
    modelKwargs: { seed: 42 },
  });
}
