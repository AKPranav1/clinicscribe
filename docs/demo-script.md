# ClinicScribe demonstration

1. Start `npm run dev` and open http://127.0.0.1:3000.
2. Enter the fictional-data workspace and open Meera Krishnan.
3. Select **New consultation**, choose a sample language, and check the consent box.
4. Start the sample. Explain that it is a prepared transcript, not live recognition.
5. Select **Prepare consultation form**. Show the complaint, symptom history, historical medication, unknown dose, and follow-up.
6. Open a **Source** link to show the exact original-language passage behind an entry.
7. Edit the follow-up and select **Save draft**. The server resets review of changed content.
8. Confirm each field, including unknown information. Check the medication context and missing dose before confirming it.
9. Acknowledge unknowns and the final review. **Approve and submit** becomes available.
10. Submit, refresh, and show the approved visit in patient history. Earlier visits remain unchanged.

## Hands-free with Wispr Flow (requires `EXTRACTION_PROVIDER=openai`)

1. Open **Service status** and show "OpenAI configured" for AI form extraction.
2. Select **New consultation**. **Hands-free conversation** is preselected. Tick consent and select **Start hands-free capture**.
3. Turn on Wispr Flow hands-free mode with the conversation box focused, and hold a short fictional consultation. Both voices are typed into the box.
4. Select **Prepare consultation form** (about 15 seconds). The box becomes labelled turns; model-identified speakers carry a **Suggested** badge.
5. Point out the prescription flag "Speaker identified by AI from the words alone". Confirm speakers in bulk or fix one, then confirm the medication.
6. Open **Source** links to show each value quoting the conversation. Fields that were not discussed stay empty.
7. Select **Correct a field by voice**, dictate "follow-up in ten days, not seven", select **Preview change**, then **Apply correction**.
8. Review, confirm and approve as in the sample flow.

9. On the approved visit, **Patient handout** defaults to the patient's language. Select **Write handout**, show the plain-language note with medicine names and doses copied exactly, then **Print handout**.

**Dictate your note** is the alternative for doctors who summarise after the patient leaves: the text counts as the doctor's own words, so prescriptions are attributed without a speaker check.

Additional demonstrations: create another fictional patient; save a draft and return to it; use the correction dialog to preview a replacement; demonstrate the unsaved-edits warning; open Service status to distinguish sample support from configured live services.

Live Sarvam speech and Gemini/Ollama demonstrations require their corresponding setup. Never describe the prepared sample output as an AI accuracy benchmark or evidence of time savings.
