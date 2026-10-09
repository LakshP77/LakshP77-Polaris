export const TAILORING_MODEL = "gpt-5.6-luna";
export const TAILORING_API_ROUTE = "/api/tailoring/generate";
export const OLLAMA_API_URL = "http://127.0.0.1:11434/api/chat";
export const OLLAMA_MODEL = process.env.TAILORING_OLLAMA_MODEL?.trim() || "gemma3:4b";
export const OLLAMA_TIMEOUT_MS = 180_000;
export const OLLAMA_MAX_OUTPUT_TOKENS = 1800;
