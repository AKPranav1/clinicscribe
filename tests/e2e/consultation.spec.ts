import { test, expect } from "@playwright/test";

test("doctor can autofill, edit, review, submit, and reopen the exact saved record", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Enter demo workspace" }).click();
  await page
    .getByRole("button", { name: "Open Meera Krishnan", exact: true })
    .click();
  await page
    .getByRole("button", { name: "New consultation", exact: true })
    .click();
  await page
    .getByLabel("The patient has agreed to recording and processing.")
    .check();
  await page.getByRole("button", { name: "Start sample consultation" }).click();
  await page.getByRole("button", { name: "Prepare consultation form" }).click();
  await expect(page.getByLabel("Main complaint", { exact: true })).toHaveValue(
    "Headache for three days",
  );
  await page
    .getByLabel("Follow-up instructions", { exact: true })
    .fill("Return next Friday for review.");
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved");
  for (const label of [
    "Main complaint",
    "Symptom history",
    "Relevant medical history",
    "Allergies",
    "Vitals",
    "Examination findings",
    "Doctor’s assessment",
    "Tests requested",
    "Follow-up instructions",
  ]) {
    await page
      .getByRole("button", { name: `Confirm ${label}`, exact: true })
      .click();
  }
  await page
    .getByLabel("I have checked this medication, including missing details.")
    .check();
  await page
    .getByLabel("I acknowledge information marked as not mentioned.")
    .check();
  await page
    .getByLabel("I have reviewed this consultation and its source transcript.")
    .check();
  await page
    .getByRole("button", { name: "Approve and submit", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Consultation submitted successfully",
  );
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Approved consultation" }),
  ).toBeVisible();
  await expect(
    page.getByText("Return next Friday for review.", { exact: true }),
  ).toBeVisible();
});

test("sample label and approval gate remain visible until review is complete", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Enter demo workspace" }).click();
  await page
    .getByRole("button", { name: "Open Arjun Desai", exact: true })
    .click();
  await page
    .getByRole("button", { name: "New consultation", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Start sample consultation" }),
  ).toBeDisabled();
  await page
    .getByLabel("The patient has agreed to recording and processing.")
    .check();
  await page.getByRole("button", { name: "Start sample consultation" }).click();
  await expect(
    page.getByText("Sample consultation", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Approve and submit", exact: true }),
  ).toBeDisabled();
});

test("warns before leaving unsaved consultation edits", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Enter demo workspace" }).click();
  await page
    .getByRole("button", { name: "Open Lakshmi Rao", exact: true })
    .click();
  await page
    .getByRole("button", { name: "New consultation", exact: true })
    .click();
  await page
    .getByLabel("The patient has agreed to recording and processing.")
    .check();
  await page.getByRole("button", { name: "Start sample consultation" }).click();
  await page
    .getByLabel("Follow-up instructions", { exact: true })
    .fill("Unsaved doctor correction");
  let warned = false;
  page.on("dialog", async (dialog) => {
    warned = true;
    await dialog.dismiss();
  });
  await page
    .getByRole("button", { name: "Patients", exact: true })
    .first()
    .click();
  await expect(
    page.getByLabel("Follow-up instructions", { exact: true }),
  ).toHaveValue("Unsaved doctor correction");
  expect(warned).toBe(true);
});

test("reopens the current saved draft after viewing a previous visit", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Enter demo workspace" }).click();
  await page
    .getByRole("button", { name: "Open Meera Krishnan", exact: true })
    .click();
  await page
    .getByRole("button", { name: "New consultation", exact: true })
    .click();
  await page
    .getByLabel("The patient has agreed to recording and processing.")
    .check();
  await page.getByRole("button", { name: "Start sample consultation" }).click();
  await expect(page).toHaveURL(/draft=/);
  const draftId = new URL(page.url()).searchParams.get("draft")!;
  await page
    .getByLabel("Follow-up instructions", { exact: true })
    .fill("Saved revision must survive navigation");
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved");
  await page
    .getByRole("button", {
      name: /20 Nov 2026 Follow-up consultation Approved/,
    })
    .click();
  await page.getByTestId(`history-draft-${draftId}`).click();
  await expect(
    page.getByLabel("Follow-up instructions", { exact: true }),
  ).toHaveValue("Saved revision must survive navigation");
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved");
});

test("a failed save preserves edits and does not announce success", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Enter demo workspace" }).click();
  await page.getByRole("button", { name: /Rahul Banerjee/ }).click();
  await page
    .getByRole("button", { name: "New consultation", exact: true })
    .click();
  await page
    .getByLabel("The patient has agreed to recording and processing.")
    .check();
  await page.getByRole("button", { name: "Start sample consultation" }).click();
  await page
    .getByLabel("Follow-up instructions", { exact: true })
    .fill("Keep this correction after failure");
  await page.route("**/drafts/*", async (route) => {
    if (route.request().method() === "PATCH")
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ message: "Storage temporarily unavailable" }),
      });
    else await route.continue();
  });
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByRole("status")).toContainText(
    "Storage temporarily unavailable",
  );
  await expect(
    page.getByLabel("Follow-up instructions", { exact: true }),
  ).toHaveValue("Keep this correction after failure");
});

test("directory and consultation fit phone, tablet, and desktop widths", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Enter demo workspace" }).click();
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
  await page
    .getByRole("button", { name: "Open Fatima Shaikh", exact: true })
    .click();
  await page
    .getByRole("button", { name: "New consultation", exact: true })
    .click();
  await page
    .getByLabel("The patient has agreed to recording and processing.")
    .check();
  await page.getByRole("button", { name: "Start sample consultation" }).click();
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await expect(
      page.getByLabel("Main complaint", { exact: true }),
    ).toBeVisible();
  }
});

test("keyboard review approves an edited field without bouncing, then amends the record", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Enter demo workspace" }).click();
  await page
    .getByRole("button", { name: "Open Arjun Desai", exact: true })
    .click();
  await page
    .getByRole("button", { name: "New consultation", exact: true })
    .click();
  await page
    .getByLabel("The patient has agreed to recording and processing.")
    .check();
  await page.getByRole("button", { name: "Start sample consultation" }).click();
  await page.getByRole("button", { name: "Prepare consultation form" }).click();
  await expect(page.getByLabel("Main complaint", { exact: true })).toHaveValue(
    "Headache for three days",
  );
  await page
    .getByLabel("Follow-up instructions", { exact: true })
    .fill("Return in five days.");
  await page.getByLabel("Main complaint", { exact: true }).focus();
  for (let i = 0; i < 9; i++) await page.keyboard.press("Control+Enter");
  await expect(page.getByText(/^Confirm:/)).toHaveCount(0);
  await page
    .getByLabel("I have checked this medication, including missing details.")
    .check();
  await page
    .getByLabel("I acknowledge information marked as not mentioned.")
    .check();
  await page
    .getByLabel("I have reviewed this consultation and its source transcript.")
    .check();
  await page
    .getByRole("button", { name: "Approve and submit", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Consultation submitted successfully",
  );
  await expect(page.getByText("Return in five days.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Print or save as PDF" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Amend this record" }).click();
  await page
    .getByLabel("Reason for the amendment")
    .fill("Patient called to report a penicillin allergy.");
  await page.getByRole("button", { name: "Start amendment" }).click();
  await expect(page.getByText(/Amending an approved record/)).toBeVisible();
  await expect(page.getByText(/Previous visits/)).toBeVisible();
  await page.getByLabel("Allergies", { exact: true }).fill("Penicillin (rash)");
  await page.getByLabel("Main complaint", { exact: true }).focus();
  for (let i = 0; i < 9; i++) await page.keyboard.press("Control+Enter");
  await page
    .getByLabel("I have checked this medication, including missing details.")
    .check();
  await page
    .getByLabel("I acknowledge information marked as not mentioned.")
    .check();
  await page
    .getByLabel("I have reviewed this consultation and its source transcript.")
    .check();
  await page
    .getByRole("button", { name: "Approve and submit", exact: true })
    .click();
  await expect(page.getByText(/^Amendment of the record from/)).toBeVisible();
  await expect(page.getByText("Penicillin (rash)")).toBeVisible();
  await page.getByRole("button", { name: "View the original" }).click();
  await expect(page.getByText(/This record was amended on/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Amend this record" }),
  ).toHaveCount(0);
});

test("autosaves draft edits so they survive a reload", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Enter demo workspace" }).click();
  await page
    .getByRole("button", { name: "Open Fatima Shaikh", exact: true })
    .click();
  await page
    .getByRole("button", { name: "New consultation", exact: true })
    .click();
  await page
    .getByLabel("The patient has agreed to recording and processing.")
    .check();
  await page.getByRole("button", { name: "Start sample consultation" }).click();
  await page
    .getByLabel("Tests requested", { exact: true })
    .fill("Complete blood count");
  await expect(page.getByText("Draft saved", { exact: true })).toBeVisible({
    timeout: 10000,
  });
  await page.reload();
  await expect(page.getByLabel("Tests requested", { exact: true })).toHaveValue(
    "Complete blood count",
  );
});

test("hands-free and dictation modes give Wispr Flow one box to type into", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Enter demo workspace" }).click();
  for (const [option, start, label, status] of [
    [
      /Hands-free conversation/,
      "Start hands-free capture",
      "Conversation (both voices)",
      "Hands-free capture",
    ],
    [
      /Dictate your note/,
      "Start dictating",
      "Your dictated note",
      "Doctor dictation",
    ],
  ] as const) {
    await page
      .getByRole("button", { name: "Open Arjun Desai", exact: true })
      .click();
    await page
      .getByRole("button", { name: "New consultation", exact: true })
      .click();
    await page.getByRole("button", { name: option }).click();
    await page
      .getByLabel("The patient has agreed to recording and processing.")
      .check();
    await expect(
      page.getByText("ClinicScribe records no audio."),
    ).toBeVisible();
    await page.getByRole("button", { name: start }).click();
    const box = page.getByLabel(label, { exact: true });
    await expect(box).toBeFocused();
    await box.fill("Since when do you have fever? Two days doctor.");
    await expect(page.getByText(status, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("Draft saved");
    await page.reload();
    await expect(page.getByLabel(label, { exact: true })).toHaveValue(
      "Since when do you have fever? Two days doctor.",
    );
    await page.goto("/");
  }
});

test("writes and shows a patient handout for an approved visit", async ({
  page,
}) => {
  // The browser tests run without AI; stand in for the API's answers.
  await page.route("**/capabilities", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), handouts: true },
    });
  });
  await page.route("**/visits/visit-demo-1/handout", (route) =>
    route.fulfill({
      json: {
        language: "hi-IN",
        summary: "यह आगे की मुलाकात थी।",
        medicines: [
          {
            name: "Paracetamol",
            dose: "650 mg",
            instructions: "दिन में तीन बार।",
          },
        ],
        tests: null,
        followUp: "तय समीक्षा के लिए वापस आएँ।",
        allergies: null,
      },
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Enter demo workspace" }).click();
  await page
    .getByRole("button", { name: "Open Meera Krishnan", exact: true })
    .click();
  await page
    .getByRole("button", {
      name: /20 Nov 2026 Follow-up consultation Approved/,
    })
    .click();
  await page.getByRole("combobox", { name: /^Language/ }).selectOption("hi-IN");
  await page.getByRole("button", { name: "Write handout" }).click();
  await expect(page.getByText("यह आगे की मुलाकात थी।")).toBeVisible();
  await expect(page.getByText("Paracetamol 650 mg")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Print handout" }),
  ).toBeVisible();
});

test("warns when a prescribed medicine matches a recorded allergy", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Enter demo workspace" }).click();
  await page
    .getByRole("button", { name: "Open Meera Krishnan", exact: true })
    .click();
  await page
    .getByRole("button", { name: "New consultation", exact: true })
    .click();
  await page.getByRole("button", { name: /Sample consultation/ }).click();
  await page
    .getByLabel("The patient has agreed to recording and processing.")
    .check();
  await page.getByRole("button", { name: "Start sample consultation" }).click();
  await page.getByRole("button", { name: "Prepare consultation form" }).click();
  await page
    .getByLabel("Allergies", { exact: true })
    .fill("Paracetamol (Crocin) causes swelling");
  // Patient-reported medicines are history, so no warning yet.
  await expect(page.locator(".allergy-warning")).toHaveCount(0);
  await page
    .getByLabel("Medication 1 context")
    .selectOption("doctor-prescribed");
  await expect(page.locator(".allergy-warning")).toContainText(
    "Allergy recorded",
  );
});

test("finds a visit by what its record says", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Enter demo workspace" }).click();
  await page.getByLabel("Search patients").fill("scheduled review");
  await page.getByRole("button", { name: /Follow-up instructions/ }).click();
  await expect(
    page.getByRole("heading", { name: "Approved consultation" }),
  ).toBeVisible();
  await expect(
    page.getByText("Return for the scheduled review."),
  ).toBeVisible();
  const exportLink = page.getByRole("link", { name: "Export FHIR (JSON)" });
  const href = await exportLink.getAttribute("href");
  const response = await page.request.get(
    new URL(href!, page.url()).toString(),
  );
  expect(response.ok()).toBe(true);
  expect((await response.json()).resourceType).toBe("Bundle");
});

test("today lists drafts waiting for approval and opens them", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Enter demo workspace" }).click();
  await page
    .getByRole("button", { name: "Open Fatima Shaikh", exact: true })
    .click();
  await page
    .getByRole("button", { name: "New consultation", exact: true })
    .click();
  await page.getByRole("button", { name: /Sample consultation/ }).click();
  await page
    .getByLabel("The patient has agreed to recording and processing.")
    .check();
  await page.getByRole("button", { name: "Start sample consultation" }).click();
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Patients" })
    .click();
  const waiting = page.getByRole("region", { name: "Today" });
  await expect(waiting).toContainText("Waiting for your approval");
  await waiting
    .getByRole("button", { name: /Fatima Shaikh/ })
    .first()
    .click();
  await expect(
    page.getByRole("button", { name: "Save draft", exact: true }),
  ).toBeVisible();
});

test("keeps edits while offline and saves them on reconnect", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Enter demo workspace" }).click();
  await page
    .getByRole("button", { name: "Open Rahul Banerjee", exact: true })
    .click();
  await page
    .getByRole("button", { name: "New consultation", exact: true })
    .click();
  await page.getByRole("button", { name: /Sample consultation/ }).click();
  await page
    .getByLabel("The patient has agreed to recording and processing.")
    .check();
  await page.getByRole("button", { name: "Start sample consultation" }).click();
  await expect(page.getByText("Draft saved", { exact: true })).toBeVisible();
  await context.setOffline(true);
  await page
    .getByLabel("Follow-up instructions", { exact: true })
    .fill("Written while the clinic internet was down.");
  await expect(page.getByText(/^Offline\. Edits are kept/)).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText("Draft saved", { exact: true })).toBeVisible({
    timeout: 15000,
  });
  await page.reload();
  await expect(
    page.getByLabel("Follow-up instructions", { exact: true }),
  ).toHaveValue("Written while the clinic internet was down.");
});

test("records opened visits in the access log", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Enter demo workspace" }).click();
  await page
    .getByRole("button", { name: "Open Meera Krishnan", exact: true })
    .click();
  await expect(
    page.getByRole("link", { name: "Export records" }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Service status" })
    .click();
  await expect(page.getByRole("heading", { name: "Access log" })).toBeVisible();
  await expect(page.locator(".access-log li").first()).toContainText(
    "Opened record",
  );
});

test("replaces a field through the correction dialog with a preview", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Enter demo workspace" }).click();
  await page
    .getByRole("button", { name: "Open Lakshmi Rao", exact: true })
    .click();
  await page
    .getByRole("button", { name: "New consultation", exact: true })
    .click();
  await page.getByRole("button", { name: /Sample consultation/ }).click();
  await page
    .getByLabel("The patient has agreed to recording and processing.")
    .check();
  await page.getByRole("button", { name: "Start sample consultation" }).click();
  await page.getByRole("button", { name: "Prepare consultation form" }).click();
  await page.getByRole("button", { name: "Correct a field by voice" }).click();
  const dialog = page.getByRole("dialog", { name: "Correct a field by voice" });
  await dialog.getByLabel("Field").selectOption("followUp");
  await dialog
    .getByLabel("Replacement text")
    .fill("Return in ten days for review.");
  await dialog.getByRole("button", { name: "Preview correction" }).click();
  await expect(
    dialog.getByText("Return for review in seven days."),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Apply correction" }).click();
  await expect(
    page.getByLabel("Follow-up instructions", { exact: true }),
  ).toHaveValue("Return in ten days for review.");
});

test("switches the interface to Hindi and keeps the choice", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Enter demo workspace" }).click();
  await page.getByRole("button", { name: "हिन्दी" }).click();
  await expect(page.getByRole("heading", { name: /मरीज़ सूची/ })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  await page.reload();
  await expect(page.getByRole("heading", { name: /मरीज़ सूची/ })).toBeVisible();
  await page
    .getByRole("button", { name: "Open Meera Krishnan", exact: true })
    .click();
  await page.getByRole("button", { name: "नया परामर्श" }).click();
  await page.getByRole("button", { name: /एक काल्पनिक बातचीत देखें/ }).click();
  await page
    .getByLabel("The patient has agreed to recording and processing.")
    .check();
  await page.getByRole("button", { name: "नमूना परामर्श शुरू करें" }).click();
  await expect(page.getByText("मुख्य शिकायत")).toBeVisible();
  await expect(page.getByRole("button", { name: "ड्राफ़्ट सहेजें" })).toBeVisible();
  await page.getByRole("button", { name: "English" }).click();
  await expect(
    page.getByRole("button", { name: "Save draft", exact: true }),
  ).toBeVisible();
});
