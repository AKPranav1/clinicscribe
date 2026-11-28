import { dirname, join } from "node:path";
import { createApp } from "./app";
const mode = process.env.APP_MODE ?? "demo";
const extractionProvider = process.env.EXTRACTION_PROVIDER ?? "none";
if (!["none", "ollama", "gemini", "openai"].includes(extractionProvider))
  throw new Error(
    "EXTRACTION_PROVIDER must be none, ollama, gemini, or openai",
  );
const extractionFallback = process.env.EXTRACTION_FALLBACK ?? "none";
if (!["none", "ollama", "gemini", "openai"].includes(extractionFallback))
  throw new Error(
    "EXTRACTION_FALLBACK must be none, ollama, gemini, or openai",
  );
const speechProvider = process.env.SPEECH_PROVIDER ?? "none";
if (!["none", "sarvam"].includes(speechProvider))
  throw new Error("SPEECH_PROVIDER must be none or sarvam");
if (mode !== "demo" && mode !== "clinic")
  throw new Error("APP_MODE must be demo or clinic");
const dataFile = process.env.DATA_FILE ?? "data/clinicscribe.json";
/**
 * TRUST_PROXY: how many proxies sit in front of the API (Next.js counts as
 * one), so rate limits apply per visitor, not per proxy. "true" trusts all.
 */
const trustProxy = (() => {
  const v = process.env.TRUST_PROXY?.trim();
  if (!v || v === "false") return false;
  if (v === "true") return true;
  if (/^\d+$/.test(v)) {
    // Trust the nearest N hops; anything further was set by the client.
    const hops = Number(v);
    return (_address: string, hop: number) => hop < hops;
  }
  return v;
})();
const resetHours = Number(process.env.DEMO_RESET_HOURS ?? 0);
if (!Number.isFinite(resetHours) || resetHours < 0)
  throw new Error("DEMO_RESET_HOURS must be a positive number of hours");
const app = await createApp({
  mode,
  dataFile,
  // Demo sign-ins survive restarts by default. Clinic sessions hold Supabase
  // refresh tokens, so they persist only when SESSION_FILE is set explicitly.
  sessionFile:
    process.env.SESSION_FILE ||
    (mode === "demo" ? join(dirname(dataFile), "sessions.json") : undefined),
  webOrigin: process.env.WEB_ORIGIN ?? "http://127.0.0.1:3000",
  sarvamKey:
    speechProvider === "sarvam" ? process.env.SARVAM_API_KEY : undefined,
  geminiKey: process.env.GEMINI_API_KEY,
  geminiModel: process.env.GEMINI_MODEL,
  supabaseUrl: process.env.SUPABASE_URL,
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY,
  openaiKey: process.env.OPENAI_API_KEY,
  extractionFallback: extractionFallback as
    "none" | "ollama" | "gemini" | "openai",
  openaiModel: process.env.OPENAI_MODEL,
  extractionProvider: extractionProvider as
    "none" | "ollama" | "gemini" | "openai",
  ollamaUrl: process.env.OLLAMA_BASE_URL,
  ollamaModel: process.env.OLLAMA_MODEL,
  trustProxy,
  demoResetHours: resetHours,
  rateLimitPerMinute: process.env.RATE_LIMIT_PER_MINUTE
    ? Number(process.env.RATE_LIMIT_PER_MINUTE)
    : undefined,
});
await app.listen({
  host: process.env.API_HOST ?? process.env.HOST ?? "127.0.0.1",
  port: Number(process.env.API_PORT ?? 4000),
});
console.log(`ClinicScribe API listening (${mode} mode)`);
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    void app.close().then(() => process.exit(0));
  });
