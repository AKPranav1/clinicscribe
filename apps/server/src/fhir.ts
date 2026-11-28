import { createHash } from "node:crypto";
import {
  fieldKeys,
  fieldLabels,
  type Patient,
  type Visit,
} from "@clinicscribe/contracts";

/**
 * An approved visit as a FHIR R4 document Bundle, shaped like ABDM's OP
 * consultation record: Composition, Patient, Encounter, and medication
 * resources. Clinical content is plain text: no SNOMED or other codes are
 * invented. It has not been validated against ABDM profiles.
 */
/** A stable UUID (name-based, SHA-1) so references are valid urn:uuid URIs. */
export function stableUuid(name: string) {
  const h = createHash("sha1").update(`clinicscribe:${name}`).digest("hex");
  const variant = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
export function visitToFhir(visit: Visit, patient: Patient) {
  const ref = (type: string, id: string) => ({
    reference: `urn:uuid:${stableUuid(`${type}-${id}`)}`,
  });
  const patientRes = {
    resourceType: "Patient",
    id: `patient-${patient.id}`,
    name: [{ text: patient.name }],
    gender:
      patient.sex === "Female"
        ? "female"
        : patient.sex === "Male"
          ? "male"
          : patient.sex === "Other"
            ? "other"
            : "unknown",
    communication: [{ language: { text: patient.language } }],
  };
  const encounter = {
    resourceType: "Encounter",
    id: `encounter-${visit.id}`,
    status: "finished",
    class: {
      system: "http://terminology.hl7.org/CodeSystem/v3-ActCode",
      code: "AMB",
      display: "ambulatory",
    },
    subject: ref("patient", patient.id),
    period: { end: visit.approvedAt },
  };
  const medications = visit.medications
    .filter((m) => m.name.value)
    .map((m) => {
      const dosage = [
        m.dose.value,
        m.unit.value,
        m.route.value,
        m.frequency.value,
        m.duration.value,
      ]
        .filter(Boolean)
        .join(" ");
      return m.category === "doctor-prescribed"
        ? {
            resourceType: "MedicationRequest",
            id: `medreq-${m.id}`,
            status: "active",
            intent: "order",
            medicationCodeableConcept: { text: m.name.value },
            subject: ref("patient", patient.id),
            encounter: ref("encounter", visit.id),
            authoredOn: visit.approvedAt,
            dosageInstruction: dosage ? [{ text: dosage }] : [],
          }
        : {
            resourceType: "MedicationStatement",
            id: `medstmt-${m.id}`,
            status: m.category === "historical" ? "active" : "unknown",
            medicationCodeableConcept: { text: m.name.value },
            subject: ref("patient", patient.id),
            dosage: dosage ? [{ text: dosage }] : [],
            note:
              m.category === "unclear"
                ? [{ text: "Prescription context not established" }]
                : [],
          };
    });
  const allergy = visit.fields.allergies.value
    ? [
        {
          resourceType: "AllergyIntolerance",
          id: `allergy-${visit.id}`,
          clinicalStatus: {
            coding: [
              {
                system:
                  "http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical",
                code: "active",
              },
            ],
          },
          code: { text: visit.fields.allergies.value },
          patient: ref("patient", patient.id),
        },
      ]
    : [];
  const composition = {
    resourceType: "Composition",
    id: `composition-${visit.id}`,
    status: "final",
    type: { text: "OP consultation record" },
    subject: ref("patient", patient.id),
    encounter: ref("encounter", visit.id),
    date: visit.approvedAt,
    author: [{ display: "Treating doctor (approved in ClinicScribe)" }],
    title: "Consultation record",
    section: [
      ...fieldKeys
        .filter((k) => visit.fields[k].value)
        .map((k) => ({
          title: fieldLabels[k],
          text: {
            status: "generated",
            div: `<div xmlns="http://www.w3.org/1999/xhtml">${escape(visit.fields[k].value!)}</div>`,
          },
        })),
      ...(medications.length
        ? [
            {
              title: "Medications",
              entry: medications.map((m) => ({
                reference: `urn:uuid:${stableUuid(m.id)}`,
              })),
            },
          ]
        : []),
    ],
  };
  const resources = [
    composition,
    patientRes,
    encounter,
    ...allergy,
    ...medications,
  ];
  return {
    resourceType: "Bundle",
    id: `visit-${visit.id}`,
    type: "document",
    timestamp: visit.approvedAt,
    identifier: { system: "urn:clinicscribe:visit", value: visit.id },
    entry: resources.map((r) => ({
      fullUrl: `urn:uuid:${stableUuid(r.id)}`,
      resource: r,
    })),
  };
}

const escape = (text: string) =>
  text.replace(/[&<>"]/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : "&quot;",
  );
