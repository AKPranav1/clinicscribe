import { expect, it } from "vitest";
import { feedbackText } from "../apps/web/lib/feedback";
it("uses the selected language for spoken updates", () => {
  expect(feedbackText("ready", "hi-IN")).toContain("तैयार");
  expect(feedbackText("saved", "en-IN")).toBe(
    "Consultation submitted successfully.",
  );
});
it("does not silently substitute English for an unavailable spoken translation", () => {
  expect(feedbackText("ready", "sat-IN")).toBe(null);
});
