import { createApp } from "./app";
const mode = process.env.APP_MODE ?? "demo";
const extractionProvider = process.env.EXTRACTION_PROVIDER ?? "none";
if (!["none", "ollama", "gemini"].includes(extractionProvider))
  throw new Error("EXTRACTION_PROVIDER must be none, ollama, or gemini");
const speechProvider = process.env.SPEECH_PROVIDER ?? "none";
if (!["none", "sarvam"].includes(speechProvider))
  throw new Error("SPEECH_PROVIDER must be none or sarvam");
if (mode !== "demo" && mode !== "clinic")
  throw new Error("APP_MODE must be demo or clinic");
const app = await createApp({
  mode,
  dataFile: process.env.DATA_FILE ?? "data/clinicscribe.json",
  webOrigin: process.env.WEB_ORIGIN ?? "http://127.0.0.1:3000",
  sarvamKey:
    speechProvider === "sarvam" ? process.env.SARVAM_API_KEY : undefined,
  geminiKey: process.env.GEMINI_API_KEY,
  geminiModel: process.env.GEMINI_MODEL,
  supabaseUrl: process.env.SUPABASE_URL,
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY,
  extractionProvider: extractionProvider as "none" | "ollama" | "gemini",
  ollamaUrl: process.env.OLLAMA_BASE_URL,
  ollamaModel: process.env.OLLAMA_MODEL,
});
await app.listen({
  host: process.env.HOST ?? "127.0.0.1",
  port: Number(process.env.API_PORT ?? 4000),
});
console.log(`ClinicScribe API listening (${mode} mode)`);
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    void app.close().then(() => process.exit(0));
  });
