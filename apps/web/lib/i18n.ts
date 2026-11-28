import { useSyncExternalStore } from "react";

/**
 * Interface language for the screens doctors use most. Strings are keyed by
 * their English text, so untranslated ones simply stay in English. Clinical
 * content is never translated here: records stay as they were written.
 */
export type UiLanguage = "en" | "hi";
const KEY = "clinicscribe:ui-language";
const listeners = new Set<() => void>();
let current: UiLanguage =
  typeof window !== "undefined" && window.localStorage.getItem(KEY) === "hi"
    ? "hi"
    : "en";

export function setUiLanguage(language: UiLanguage) {
  current = language;
  try {
    window.localStorage.setItem(KEY, language);
  } catch {
    // Storage unavailable: the choice lasts for this page only.
  }
  document.documentElement.lang = language;
  listeners.forEach((notify) => notify());
}

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => listeners.delete(notify);
};

/** The server always renders English; the browser switches after loading. */
export function useUiLanguage(): UiLanguage {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => "en",
  );
}

const hi: Record<string, string> = {
  // Navigation and workspace
  Patients: "मरीज़",
  "Service status": "सेवा स्थिति",
  "You review every note.": "हर नोट आप जाँचते हैं।",
  "You approve every record.": "हर रिकॉर्ड आप स्वीकृत करते हैं।",
  "New consultation": "नया परामर्श",
  Amendment: "संशोधन",
  "Export records": "रिकॉर्ड निर्यात करें",
  "Interface language": "इंटरफ़ेस की भाषा",
  // Directory and Today
  "Patient directory": "मरीज़ सूची",
  "Add patient": "मरीज़ जोड़ें",
  "Search by name, ID, symptom or medicine": "नाम, ID, लक्षण या दवा से खोजें",
  "In visit records": "विज़िट रिकॉर्ड में",
  Today: "आज",
  "Waiting for your approval": "आपकी स्वीकृति की प्रतीक्षा में",
  "Approved today": "आज स्वीकृत",
  "Nothing waiting.": "कुछ बाकी नहीं।",
  "None yet.": "अभी कोई नहीं।",
  // Starting a consultation
  "Hands-free conversation": "हैंड्स-फ़्री बातचीत",
  "Wispr Flow types both voices; speakers are identified for you":
    "Wispr Flow दोनों आवाज़ें लिखता है; बोलने वाले अपने-आप पहचाने जाते हैं",
  "Dictate your note": "अपना नोट बोलें",
  "Speak your own summary through Wispr Flow": "Wispr Flow से अपना सारांश बोलें",
  "Sample consultation": "नमूना परामर्श",
  "Explore a fictional conversation": "एक काल्पनिक बातचीत देखें",
  "Live microphone": "लाइव माइक्रोफ़ोन",
  "Paste a transcript": "ट्रांसक्रिप्ट चिपकाएँ",
  "From another app or a typed record": "किसी दूसरे ऐप या टाइप किए रिकॉर्ड से",
  Cancel: "रद्द करें",
  "Start hands-free capture": "हैंड्स-फ़्री शुरू करें",
  "Start dictating": "बोलना शुरू करें",
  "Start sample consultation": "नमूना परामर्श शुरू करें",
  "Start recording": "रिकॉर्डिंग शुरू करें",
  "Open consultation form": "परामर्श फ़ॉर्म खोलें",
  // Consultation form
  "Consultation form": "परामर्श फ़ॉर्म",
  "Prepare consultation form": "परामर्श फ़ॉर्म तैयार करें",
  "Preparing…": "तैयार हो रहा है…",
  "Save draft": "ड्राफ़्ट सहेजें",
  "Approve and submit": "स्वीकृत करें और जमा करें",
  "Main complaint": "मुख्य शिकायत",
  "Symptom history": "लक्षणों का इतिहास",
  "Relevant medical history": "पिछला चिकित्सा इतिहास",
  Allergies: "एलर्जी",
  Vitals: "वाइटल्स",
  "Examination findings": "जाँच के निष्कर्ष",
  "Doctor’s assessment": "डॉक्टर का आकलन",
  "Tests requested": "करवाई जाने वाली जाँचें",
  "Follow-up instructions": "फ़ॉलो-अप निर्देश",
};

/** Returns a translator for the current interface language. */
export function useT() {
  const language = useUiLanguage();
  return (english: string) =>
    language === "hi" ? (hi[english] ?? english) : english;
}
