/**
 * OpenRouter client via LangChain.js ChatOpenAI.
 * OpenRouter is OpenAI-compatible, so we use ChatOpenAI with custom baseURL.
 */

import { ChatOpenAI } from "@langchain/openai";

import "dotenv/config";

/**
 * Get timeout from environment variable (in milliseconds).
 * Defaults to 30 seconds if not set.
 */
function getTimeoutMs(): number {
  const timeoutStr = process.env["LLM_TIMEOUT_MS"];
  if (timeoutStr) {
    const parsed = parseInt(timeoutStr, 10);
    if (!Number.isNaN(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return 30_000; // 30 seconds default
}

/**
 * LLM client configured for OpenRouter.
 * Temperature 0 for deterministic extraction.
 * Model must support structured outputs / tool calling.
 * Includes timeout to prevent hanging on unsupported models.
 */
export const llm = new ChatOpenAI({
  model: process.env["OPENROUTER_MODEL"] ?? "openai/gpt-4o-mini",
  temperature: 0,
  maxRetries: 2,
  timeout: getTimeoutMs(), // Prevent hanging on model calls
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
  timeout?: number;
}): ChatOpenAI {
  return new ChatOpenAI({
    model:
      options?.model ?? process.env["OPENROUTER_MODEL"] ?? "openai/gpt-4o-mini",
    temperature: options?.temperature ?? 0,
    maxRetries: 2,
    timeout: options?.timeout ?? getTimeoutMs(),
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
