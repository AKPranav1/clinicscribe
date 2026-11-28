import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { languageSchema, type DoctorContext } from "@clinicscribe/contracts";
import type { ClinicService } from "../services/clinic";
import type { AuditLog } from "../audit";
import type { OpenAIConfig } from "../providers/openai";
import { writeHandout } from "../providers/handout";
import { visitToFhir } from "../fhir";
import { DomainError } from "../errors";

/**
 * Reading across records: the day's summary, search, exports (FHIR and per
 * patient), patient handouts and the access log.
 */
export function registerRecordRoutes(
  app: FastifyInstance,
  {
    auth,
    service,
    audit,
    openaiConfig,
  }: {
    auth: (req: FastifyRequest) => Promise<DoctorContext>;
    service: ClinicService;
    audit: AuditLog;
    openaiConfig?: OpenAIConfig;
  },
) {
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
}
