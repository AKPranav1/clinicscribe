import Fastify, { type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import websocket from "@fastify/websocket";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  draftPatchSchema,
  isRawCapture,
  languages,
  languageSchema,
  type DoctorContext,
} from "@clinicscribe/contracts";
import {
  fixtureLanguages,
  sampleSegments,
} from "../../../packages/contracts/src/fixtures";
import { FileRepository, SupabaseRepository } from "./repository";
import { ClinicService } from "./services/clinic";
import { DomainError, ProviderError } from "./errors";
import {
  ABSOLUTE_TIMEOUT_MS,
  expired,
  FileSessionStore,
  MemorySessionStore,
  needsTouch,
  type SessionStore,
  type StoredSession,
} from "./sessions";
import {
  EXTRACTION_PROMPT_VERSION,
  extractFixture,
  extractWithGemini,
} from "./providers/extraction";
import { connectSpeech } from "./providers/speech";
import { extractWithOllama } from "./providers/ollama";
import { extractWithOpenAI } from "./providers/openai";
import { suggestSpeakers } from "./providers/speakers";
import { interpretCorrection } from "./providers/corrections";
import { writeHandout } from "./providers/handout";
import { visitToFhir } from "./fhir";
import { FileAuditLog, SupabaseAuditLog, type AuditLog } from "./audit";
import { dirname, join } from "node:path";

export type AppOptions = {
  mode: "demo" | "clinic";
  dataFile: string;
  webOrigin: string;
  sarvamKey?: string;
  geminiKey?: string;
  geminiModel?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  extractionProvider?: "none" | "gemini" | "ollama" | "openai";
  /** A backup provider the doctor may choose after a failed attempt. */
  extractionFallback?: "none" | "gemini" | "ollama" | "openai";
  openaiKey?: string;
  openaiModel?: string;
  ollamaUrl?: string;
  ollamaModel?: string;
  /** Keep sign-ins across restarts in this file (memory only if unset). */
  sessionFile?: string;
  /** Proxies in front of the API (see TRUST_PROXY). */
  trustProxy?: boolean | string | ((address: string, hop: number) => boolean);
  /** Demo mode: restore the fictional starting records every N hours. */
  demoResetHours?: number;
  /** Requests per visitor per minute (default 180). */
  rateLimitPerMinute?: number;
};
export async function createApp(options: AppOptions) {
  if (
    options.mode === "clinic" &&
    (!options.supabaseUrl || !options.supabaseAnonKey)
  )
    throw new Error("Clinic mode requires Supabase configuration");
  const app = Fastify({
    logger: false,
    bodyLimit: 1500000,
    trustProxy: options.trustProxy ?? false,
  });
  const extractionProvider =
    options.extractionProvider ?? (options.geminiKey ? "gemini" : "none");
  const extractionReady =
    extractionProvider === "ollama" ||
    (extractionProvider === "gemini" && Boolean(options.geminiKey)) ||
    (extractionProvider === "openai" && Boolean(options.openaiKey));
  const openaiModel = options.openaiModel ?? "gpt-6-luna";
  type Provider = "gemini" | "ollama" | "openai";
  const ready = (p: string): p is Provider =>
    p === "ollama" ||
    (p === "gemini" && Boolean(options.geminiKey)) ||
    (p === "openai" && Boolean(options.openaiKey));
  const fallbackProvider =
    options.extractionFallback &&
    options.extractionFallback !== extractionProvider &&
    ready(options.extractionFallback)
      ? options.extractionFallback
      : null;
  const modelLabel = (p: Provider) =>
    p === "ollama"
      ? `ollama:${options.ollamaModel ?? "qwen3:8b"}`
      : p === "openai"
        ? `openai:${openaiModel}`
        : `gemini:${options.geminiModel ?? "gemini-2.5-flash"}`;
  await app.register(cors, {
    origin: options.webOrigin,
    credentials: true,
    methods: ["GET", "HEAD", "POST", "PATCH", "OPTIONS"],
  });
  await app.register(rateLimit, {
    max: options.rateLimitPerMinute ?? 180,
    timeWindow: "1 minute",
  });
  await app.register(websocket, { options: { maxPayload: 20000 } });
  const repository =
    options.mode === "clinic"
      ? new SupabaseRepository(options.supabaseUrl!, options.supabaseAnonKey!)
      : new FileRepository(options.dataFile);
  const service = new ClinicService(repository);
  const audit: AuditLog =
    options.mode === "clinic"
      ? new SupabaseAuditLog(options.supabaseUrl!, options.supabaseAnonKey!)
      : new FileAuditLog(join(dirname(options.dataFile), "audit.jsonl"));
  if (
    options.mode === "demo" &&
    options.demoResetHours &&
    repository instanceof FileRepository
  ) {
    // Shared public demos: everyone starts from the same fictional records.
    const demo = repository;
    await demo.reset();
    const timer = setInterval(
      () => void demo.reset().catch(() => {}),
      options.demoResetHours * 3600000,
    );
    timer.unref();
    app.addHook("onClose", async () => clearInterval(timer));
  }
  const sessions: SessionStore = options.sessionFile
      ? new FileSessionStore(options.sessionFile)
      : new MemorySessionStore(),
    tickets = new Map<
      string,
      { draftId: string; ctx: DoctorContext; expires: number }
    >(),
    refreshing = new Map<string, Promise<StoredSession>>();
  const cookieName = "clinicscribe_session";
  const cookieOf = (req: FastifyRequest) =>
    req.headers.cookie
      ?.split(";")
      .map((v) => v.trim())
      .find((v) => v.startsWith(`${cookieName}=`))
      ?.slice(cookieName.length + 1);
  /** Exchanges the Supabase refresh token before the access token expires. */
  const refreshToken = (id: string, session: StoredSession) => {
    const inFlight = refreshing.get(id);
    if (inFlight) return inFlight;
    const work = (async () => {
      const client = createClient(
        options.supabaseUrl!,
        options.supabaseAnonKey!,
        { auth: { persistSession: false, autoRefreshToken: false } },
      );
      const { data, error } = await client.auth.refreshSession({
        refresh_token: session.refreshToken!,
      });
      if (error || !data.session) {
        await sessions.delete(id);
        throw new DomainError(
          "Your session expired. Please sign in again.",
          401,
        );
      }
      const next: StoredSession = {
        ...session,
        ctx: { ...session.ctx, token: data.session.access_token },
        refreshToken: data.session.refresh_token,
        tokenExpiresAt: (data.session.expires_at ?? 0) * 1000,
      };
      await sessions.set(id, next);
      return next;
    })().finally(() => refreshing.delete(id));
    refreshing.set(id, work);
    return work;
  };
  const auth = async (req: FastifyRequest): Promise<DoctorContext> => {
    const id = cookieOf(req),
      now = Date.now();
    let session = id ? await sessions.get(id) : undefined;
    if (!id || !session || expired(session, now)) {
      if (id && session) await sessions.delete(id);
      throw new DomainError("Please sign in to continue", 401);
    }
    if (
      session.refreshToken &&
      session.tokenExpiresAt !== undefined &&
      session.tokenExpiresAt - now < 5 * 60 * 1000
    )
      session = await refreshToken(id, session);
    // Sliding expiry: activity keeps the doctor signed in, up to the cap.
    if (needsTouch(session, now))
      await sessions.set(id, { ...session, lastSeen: now });
    return session.ctx;
  };
  const issueSession = async (
    ctx: DoctorContext,
    supabase?: { refreshToken: string; expiresAt?: number },
  ) => {
    const id = randomUUID(),
      now = Date.now();
    await sessions.set(id, {
      ctx,
      createdAt: now,
      lastSeen: now,
      refreshToken: supabase?.refreshToken,
      tokenExpiresAt:
        supabase?.expiresAt !== undefined
          ? supabase.expiresAt * 1000
          : undefined,
    });
    return `${cookieName}=${id}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${ABSOLUTE_TIMEOUT_MS / 1000}${options.webOrigin.startsWith("https:") ? "; Secure" : ""}`;
  };
  const sweep = setInterval(() => {
    void sessions.sweep(Date.now()).catch(() => {});
    for (const [key, value] of tickets)
      if (value.expires < Date.now()) tickets.delete(key);
  }, 60000);
  sweep.unref();
  app.addHook("onClose", async () => clearInterval(sweep));
  app.addHook("onRequest", async (req, reply) => {
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      req.headers.origin &&
      req.headers.origin !== options.webOrigin
    )
      return reply.code(403).send({ message: "Origin not allowed" });
    reply
      .header("Cache-Control", "no-store")
      .header("X-Content-Type-Options", "nosniff");
  });
  app.setErrorHandler((error, _req, reply) => {
    if (error instanceof z.ZodError)
      return reply.code(400).send({
        message:
          "Invalid request. Check required fields and supported languages.",
      });
    if (error instanceof DomainError)
      return reply
        .code(error.status)
        .send({ message: error.message, ...error.details });
    const status = (error as { statusCode?: number }).statusCode;
    return reply
      .code(status && status >= 400 && status < 500 ? status : 500)
      .send({
        message:
          status === 429
            ? "Too many requests. Try again shortly."
            : "Unable to complete this request. Your existing record has not been overwritten.",
      });
  });
  app.get("/health", async () => ({ ok: true }));
  app.get("/capabilities", async () => ({
    mode: options.mode,
    speech: Boolean(options.sarvamKey),
    extraction: extractionReady,
    fallback: fallbackProvider,
    corrections: Boolean(options.openaiKey),
    handouts: Boolean(options.openaiKey),
    extractionProvider,
    languages,
    testedLanguages: [],
    limits: { maxMinutes: 15 },
    auth:
      options.mode === "clinic"
        ? { url: options.supabaseUrl, anonKey: options.supabaseAnonKey }
        : null,
  }));
  app.get("/auth/me", async (req) => {
    const ctx = await auth(req);
    return { doctorId: ctx.doctorId, clinicId: ctx.clinicId, mode: ctx.mode };
  });
  app.post(
    "/auth/demo",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (_req, reply) => {
      if (options.mode !== "demo")
        throw new DomainError("Demo access is disabled", 403);
      const ctx: DoctorContext = {
        doctorId: "doctor-demo",
        clinicId: "clinic-demo",
        mode: "demo",
      };
      reply.header("set-cookie", await issueSession(ctx));
      return ctx;
    },
  );
  app.post(
    "/auth/login",
    { config: { rateLimit: { max: 8, timeWindow: "1 minute" } } },
    async (req, reply) => {
      if (options.mode !== "clinic")
        throw new DomainError("Use the fictional-data demo entrance", 400);
      const input = z
        .object({ email: z.email(), password: z.string().min(1).max(200) })
        .parse(req.body);
      const client = createClient(
        options.supabaseUrl!,
        options.supabaseAnonKey!,
        { auth: { persistSession: false, autoRefreshToken: false } },
      );
      const { data, error } = await client.auth.signInWithPassword(input);
      if (error || !data.session)
        throw new DomainError("Email or password was not accepted", 401);
      const { data: member, error: memberError } = await client
        .from("clinic_members")
        .select("clinic_id")
        .eq("user_id", data.user.id)
        .single();
      if (memberError || !member)
        throw new DomainError("This account is not assigned to a clinic", 403);
      const ctx: DoctorContext = {
        doctorId: data.user.id,
        clinicId: member.clinic_id,
        mode: "clinic",
        token: data.session.access_token,
      };
      reply.header(
        "set-cookie",
        await issueSession(ctx, {
          refreshToken: data.session.refresh_token,
          expiresAt: data.session.expires_at,
        }),
      );
      return { doctorId: ctx.doctorId, clinicId: ctx.clinicId, mode: ctx.mode };
    },
  );
  app.post("/auth/logout", async (req, reply) => {
    const token = cookieOf(req);
    if (token) await sessions.delete(token);
    reply.header(
      "set-cookie",
      `${cookieName}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`,
    );
    return { ok: true };
  });
  app.get("/patients", async (req) =>
    service.patients(
      await auth(req),
      z.object({ q: z.string().max(100).optional() }).parse(req.query).q,
    ),
  );
  app.post("/patients", async (req) =>
    service.addPatient(
      await auth(req),
      z
        .object({
          name: z.string().trim().min(2).max(100),
          age: z.number().int().min(0).max(125),
          sex: z.enum(["Female", "Male", "Other", "Not specified"]),
          language: languageSchema,
        })
        .strict()
        .parse(req.body),
    ),
  );
  app.get("/today", async (req) =>
    service.today(
      await auth(req),
      z.object({ since: z.iso.datetime({ offset: true }) }).parse(req.query)
        .since,
    ),
  );
  app.get("/search", async (req) =>
    service.searchVisits(
      await auth(req),
      z.object({ q: z.string().max(100) }).parse(req.query).q,
    ),
  );
  app.get("/patients/:id", async (req) =>
    service.patient(await auth(req), (req.params as { id: string }).id),
  );
  app.get("/patients/:id/visits", async (req) => {
    const ctx = await auth(req),
      id = (req.params as { id: string }).id,
      visits = await service.visits(ctx, id);
    if (visits.length)
      await audit.record(ctx, "view-visit", `patient:${id}`, id);
    return visits;
  });
  app.get("/patients/:id/export", async (req, reply) => {
    const ctx = await auth(req),
      id = (req.params as { id: string }).id,
      patient = await service.patient(ctx, id),
      visits = await service.visits(ctx, id);
    await audit.record(ctx, "export-patient", id, id);
    reply.header(
      "Content-Disposition",
      `attachment; filename="patient-${id.slice(-8)}-records.json"`,
    );
    return {
      exportedAt: new Date().toISOString(),
      patient,
      visits,
      fhir: visits.map((v) => visitToFhir(v, patient)),
    };
  });
  app.get("/audit", async (req) =>
    audit.list(
      await auth(req),
      z
        .object({ limit: z.coerce.number().int().min(1).max(200).default(50) })
        .parse(req.query).limit,
    ),
  );
  app.get("/patients/:id/drafts", async (req) =>
    service.drafts(await auth(req), (req.params as { id: string }).id),
  );
  app.get("/drafts/:id", async (req) => {
    const ctx = await auth(req),
      draft = await service.draft(ctx, (req.params as { id: string }).id);
    await audit.record(ctx, "view-draft", draft.id, draft.patientId);
    return draft;
  });
  app.get("/visits/:id", async (req) => {
    const ctx = await auth(req),
      visit = await service.visit(ctx, (req.params as { id: string }).id);
    await audit.record(ctx, "view-visit", visit.id, visit.patientId);
    return visit;
  });
  app.get("/visits/:id/fhir", async (req, reply) => {
    const ctx = await auth(req),
      visit = await service.visit(ctx, (req.params as { id: string }).id),
      patient = await service.patient(ctx, visit.patientId);
    await audit.record(ctx, "export-fhir", visit.id, visit.patientId);
    reply
      .header("Content-Type", "application/fhir+json; charset=utf-8")
      .header(
        "Content-Disposition",
        `attachment; filename="visit-${visit.id.slice(0, 8)}.fhir.json"`,
      );
    return visitToFhir(visit, patient);
  });
  app.post(
    "/visits/:id/handout",
    { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (req) => {
      const ctx = await auth(req),
        { language } = z
          .object({ language: languageSchema })
          .strict()
          .parse(req.body),
        visit = await service.visit(ctx, (req.params as { id: string }).id);
      if (!openaiConfig)
        throw new DomainError(
          "Patient handouts need OpenAI configured. Print the record instead.",
          503,
        );
      const handout = await writeHandout(visit, language, openaiConfig);
      await audit.record(ctx, "handout", visit.id, visit.patientId);
      return handout;
    },
  );
  app.post("/visits/:id/amend", async (req) => {
    const ctx = await auth(req),
      id = (req.params as { id: string }).id,
      reason = z
        .object({ reason: z.string().trim().min(5).max(1000) })
        .strict()
        .parse(req.body).reason,
      draft = await service.amend(ctx, id, reason);
    await audit.record(ctx, "amend", id, draft.patientId);
    return draft;
  });
  app.post("/consultations", async (req) =>
    service.start(
      await auth(req),
      z
        .object({
          patientId: z.string(),
          consent: z.boolean(),
          language: languageSchema,
          noteLanguage: languageSchema.refine((v) => v !== "auto"),
          sourceMode: z.enum([
            "sample",
            "live",
            "manual",
            "conversation",
            "dictation",
          ]),
        })
        .strict()
        .parse(req.body),
    ),
  );
  app.patch("/drafts/:id", async (req) => {
    const input = z
      .object({
        revision: z.number().int().positive(),
        patch: draftPatchSchema,
      })
      .strict()
      .parse(req.body);
    return service.save(
      await auth(req),
      (req.params as { id: string }).id,
      input.revision,
      input.patch,
    );
  });
  app.post("/consultations/:id/sample", async (req) => {
    const ctx = await auth(req),
      id = (req.params as { id: string }).id,
      input = z
        .object({
          revision: z.number().int().positive(),
          language: languageSchema,
        })
        .parse(req.body),
      draft = await service.draft(ctx, id);
    if (draft.sourceMode !== "sample" || draft.amendsVisitId)
      throw new DomainError(
        "Samples can only be loaded into new sample consultations",
      );
    if (!fixtureLanguages.includes(input.language))
      throw new DomainError(
        `No sample conversation exists for this language. Samples cover: ${fixtureLanguages.join(", ")}.`,
      );
    return service.save(ctx, id, input.revision, {
      transcript: sampleSegments(input.language),
    });
  });
  const openaiConfig = options.openaiKey
    ? { key: options.openaiKey, model: openaiModel }
    : undefined;
  /** Replaces raw hands-free text with turns and suggested speakers. */
  const splitCapture = async (
    ctx: DoctorContext,
    draft: Awaited<ReturnType<typeof service.draft>>,
  ) => {
    const raw = draft.transcript[0];
    const turns = await suggestSpeakers(
      [{ text: raw.text, atMs: 0 }],
      openaiConfig,
    );
    return service.save(ctx, draft.id, draft.revision, {
      transcript: turns.map((t, i) => ({
        id: `${draft.id}-t${i}`,
        sequence: i,
        startMs: t.startMs,
        endMs: t.startMs,
        text: t.text,
        languageCode: raw.languageCode,
        speakerId: null,
        speakerRole: t.speakerRole,
        // A spoken label ("Doctor: …") was said deliberately; only model
        // guesses need the doctor's confirmation.
        speakerSource: t.basis === "model" ? "suggested" : "confirmed",
        final: true,
      })),
    });
  };
  app.post(
    "/consultations/:id/extract",
    { config: { rateLimit: { max: 12, timeWindow: "1 minute" } } },
    async (req) => {
      const ctx = await auth(req),
        id = (req.params as { id: string }).id,
        { revision, useFallback } = z
          .object({
            revision: z.number().int().positive(),
            // Only after the doctor chooses the backup for this attempt.
            useFallback: z.boolean().optional(),
          })
          .parse(req.body),
        current = await service.draft(ctx, id);
      if (useFallback && !fallbackProvider)
        throw new DomainError("No backup model is configured", 400);
      const provider: Provider = useFallback
        ? fallbackProvider!
        : (extractionProvider as Provider);
      if (current.revision !== revision)
        throw new DomainError("Record changed. Save and try again.", 409);
      if (current.amendsVisitId)
        throw new DomainError(
          "An amendment starts from the approved record. Edit the fields directly.",
          409,
        );
      if (
        current.medications.length > 0 ||
        Object.values(current.fields).some((f) => f.origin === "doctor")
      )
        throw new DomainError(
          "This draft contains doctor edits. Keep your edits or start a new draft; regeneration will not overwrite them.",
          409,
        );
      if (!current.transcript.some((s) => s.final && s.text.trim()))
        throw new DomainError("Capture or enter a transcript first");
      if (!extractionReady && current.sourceMode !== "sample")
        throw new DomainError(
          "AI extraction is not configured. You can still fill the form manually.",
          503,
        );
      // Hands-free text arrives as one block. Split it into turns with
      // suggested speakers first; the doctor sees and can correct them.
      const draft = isRawCapture(current)
        ? await splitCapture(ctx, current)
        : current;
      const segments = draft.transcript.filter((s) => s.final && s.text.trim());
      const note = await (async () =>
        draft.sourceMode === "sample"
          ? extractFixture(segments)
          : provider === "ollama"
            ? await extractWithOllama(segments, draft.noteLanguage, {
                baseUrl: options.ollamaUrl ?? "http://127.0.0.1:11434",
                model: options.ollamaModel ?? "qwen3:8b",
              })
            : provider === "openai"
              ? await extractWithOpenAI(segments, draft.noteLanguage, {
                  key: options.openaiKey!,
                  model: openaiModel,
                })
              : await extractWithGemini(
                  segments,
                  draft.noteLanguage,
                  options.geminiKey!,
                  options.geminiModel ?? "gemini-2.5-flash",
                ))().catch((error: unknown) => {
        if (error instanceof DomainError) throw error;
        throw new ProviderError(
          "The AI service failed unexpectedly. Your draft is unchanged; try again or fill the form manually.",
        );
      });
      return service.save(
        ctx,
        id,
        draft.revision,
        {
          fields: note.fields,
          medications: note.medications,
          reviewComplete: false,
          unknownsAcknowledged: false,
        },
        true,
        draft.sourceMode === "sample"
          ? "sample-fixture-v1"
          : `${modelLabel(provider)}${useFallback ? " (backup)" : ""} · prompt ${EXTRACTION_PROMPT_VERSION}${
              current !== draft ? " · speakers suggested" : ""
            }`,
      );
    },
  );
  app.post("/drafts/:id/corrections", async (req) => {
    const ctx = await auth(req),
      id = (req.params as { id: string }).id,
      input = z
        .object({
          revision: z.number().int().positive(),
          field: z.string(),
          value: z.string().max(10000),
        })
        .parse(req.body),
      draft = await service.draft(ctx, id);
    if (draft.revision !== input.revision)
      throw new DomainError(
        "Record changed. Reload before applying a correction.",
        409,
      );
    if (!(input.field in draft.fields))
      throw new DomainError("Choose a consultation field");
    return {
      field: input.field,
      before: draft.fields[input.field as keyof typeof draft.fields].value,
      after: input.value,
      revision: draft.revision,
    };
  });
  app.post(
    "/drafts/:id/interpret-correction",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (req) => {
      const ctx = await auth(req),
        id = (req.params as { id: string }).id,
        input = z
          .object({
            revision: z.number().int().positive(),
            instruction: z.string().trim().min(3).max(2000),
          })
          .strict()
          .parse(req.body),
        draft = await service.draft(ctx, id);
      if (draft.status !== "draft")
        throw new DomainError("Approved records change only by amendment", 409);
      if (draft.revision !== input.revision)
        throw new DomainError(
          "Record changed. Reload before applying a correction.",
          409,
        );
      if (!openaiConfig)
        throw new DomainError(
          "Spoken corrections need OpenAI configured. Choose the field and enter its new value instead.",
          503,
        );
      return interpretCorrection(input.instruction, draft, openaiConfig);
    },
  );
  app.post("/drafts/:id/submit", async (req) => {
    const input = z
      .object({
        revision: z.number().int().positive(),
        idempotencyKey: z.string().min(1).max(100),
      })
      .parse(req.body);
    const ctx = await auth(req),
      visit = await service.approve(
        ctx,
        (req.params as { id: string }).id,
        input.revision,
        input.idempotencyKey,
      );
    await audit.record(ctx, "approve", visit.id, visit.patientId);
    return visit;
  });
  app.post("/consultations/:id/ticket", async (req) => {
    const ctx = await auth(req),
      id = (req.params as { id: string }).id,
      draft = await service.draft(ctx, id);
    const { purpose } = z
      .object({ purpose: z.enum(["consultation", "correction"]).optional() })
      .parse(req.body ?? {});
    if (
      draft.status !== "draft" ||
      (draft.sourceMode !== "live" && purpose !== "correction")
    )
      throw new DomainError("This consultation cannot record audio");
    if (!options.sarvamKey)
      throw new DomainError(
        "Live transcription needs the speech service configured",
        503,
      );
    const ticket = randomUUID();
    tickets.set(ticket, { draftId: id, ctx, expires: Date.now() + 30000 });
    return { ticket };
  });
  app.get("/consultations/:id/stream", { websocket: true }, (socket, req) => {
    const { ticket } = req.query as { ticket?: string };
    const claim = ticket ? tickets.get(ticket) : undefined;
    if (ticket) tickets.delete(ticket);
    if (
      req.headers.origin !== options.webOrigin ||
      !claim ||
      claim.expires < Date.now() ||
      claim.draftId !== (req.params as { id: string }).id
    ) {
      socket.close(1008, "Invalid recording ticket");
      return;
    }
    void service
      .draft(claim.ctx, claim.draftId)
      .then((draft) =>
        connectSpeech(socket, {
          key: options.sarvamKey!,
          language: draft.language,
        }),
      )
      .catch(() => socket.close(1011, "Recording unavailable"));
  });
  return app;
}
