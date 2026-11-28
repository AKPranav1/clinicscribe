/**
 * Reads spoken or written medicine frequencies and durations into the
 * notation Indian prescriptions use (1-0-1, BD, TDS, SOS). Rules only:
 * an unrecognised phrase returns null and the doctor's text stands.
 */
export type Frequency = {
  /** Morning-afternoon-night pattern, for example "1-0-1". */
  pattern: string | null;
  /** Conventional abbreviation, for example "BD". */
  code: string;
  label: string;
};

const numberWords: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  fourteen: 14,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  ek: 1,
  do: 2,
  teen: 3,
  char: 4,
  chaar: 4,
  paanch: 5,
  panch: 5,
  chhe: 6,
  saat: 7,
  aath: 8,
  nau: 9,
  das: 10,
  pandrah: 15,
  bees: 20,
  tees: 30,
  एक: 1,
  दो: 2,
  तीन: 3,
  चार: 4,
  पांच: 5,
  पाँच: 5,
  छह: 6,
  सात: 7,
  आठ: 8,
  नौ: 9,
  दस: 10,
  पंद्रह: 15,
  बीस: 20,
  तीस: 30,
};

const frequencies: [RegExp, Frequency][] = [
  [
    /\b(sos|prn|as needed|when needed|if needed|zarurat|zaroorat)\b|ज़रूरत|जरूरत/i,
    { pattern: null, code: "SOS", label: "only when needed" },
  ],
  [
    /\b(qid|qds|four times|4 times|char baar|chaar baar)\b|चार बार/i,
    { pattern: "1-1-1-1", code: "QID", label: "four times a day" },
  ],
  [
    /\b(tds|tid|thrice|three times|3 times|teen baar)\b|तीन बार/i,
    { pattern: "1-1-1", code: "TDS", label: "three times a day" },
  ],
  [
    /\b(bd|bid|twice|two times|2 times|do baar)\b|दो बार|सुबह.*शाम|सुबह.*रात/i,
    { pattern: "1-0-1", code: "BD", label: "twice a day" },
  ],
  [
    /\b(hs|at night|at bedtime|before sleep|raat ko|sone se pehle)\b|रात को|सोने से पहले/i,
    { pattern: "0-0-1", code: "HS", label: "at night" },
  ],
  [
    /\b(od|once|one time|1 time|daily|every day|ek baar|roz)\b|एक बार|रोज़|रोज/i,
    { pattern: "1-0-0", code: "OD", label: "once a day" },
  ],
];

export function readFrequency(text: string | null): Frequency | null {
  const t = text?.trim();
  if (!t) return null;
  const pattern = t.match(/^\s*([01½])\s*-\s*([01½])\s*-\s*([01½])\s*$/);
  if (pattern) {
    const p = pattern.slice(1, 4).join("-");
    const count = pattern.slice(1, 4).filter((x) => x !== "0").length;
    const code = ["", "OD", "BD", "TDS"][count] ?? "";
    return {
      pattern: p,
      code,
      label: ["", "once a day", "twice a day", "three times a day"][count] ?? p,
    };
  }
  for (const [re, f] of frequencies) if (re.test(t)) return f;
  return null;
}

/** "teen din", "for five days", "2 weeks", "दस दिन" → "3 days" etc. */
export function readDuration(text: string | null): string | null {
  const t = text?.trim().toLowerCase();
  if (!t) return null;
  const m = t.match(
    /(\d+|[a-z]+|[ऀ-ॿ]+)\s*(day|days|din|दिन|week|weeks|hafta|hafte|हफ़्ते|हफ्ते|सप्ताह|month|months|mahina|mahine|महीने|महीना)/u,
  );
  if (!m) return null;
  const n = /^\d+$/.test(m[1]) ? Number(m[1]) : numberWords[m[1]];
  if (!n) return null;
  const unit = /day|din|दिन/u.test(m[2])
    ? "day"
    : /week|haft|हफ़्त|हफ्त|सप्ताह/u.test(m[2])
      ? "week"
      : "month";
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}
