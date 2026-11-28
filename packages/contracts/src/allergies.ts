/**
 * Allergy checks for medicines in a draft. Deterministic word lists, not AI:
 * a match warns the doctor, it never blocks approval, and no match does not
 * mean a medicine is safe. Latin-script names only; brand names common in
 * India are included.
 */
type DrugClass = { name: string; members: string[] };

const classes: DrugClass[] = [
  {
    name: "penicillin",
    members: [
      "penicillin",
      "amoxicillin",
      "amoxycillin",
      "ampicillin",
      "cloxacillin",
      "flucloxacillin",
      "dicloxacillin",
      "piperacillin",
      "benzathine",
      "amoxiclav",
      "co-amoxiclav",
      "augmentin",
      "moxikind",
      "mox",
      "clavam",
      "novamox",
      "megapen",
    ],
  },
  {
    name: "cephalosporin",
    members: [
      "cephalexin",
      "cefalexin",
      "cefadroxil",
      "cefuroxime",
      "cefixime",
      "cefpodoxime",
      "ceftriaxone",
      "cefotaxime",
      "ceftazidime",
      "cefepime",
      "cefdinir",
      "taxim",
      "zifi",
      "monocef",
      "ceftum",
    ],
  },
  {
    name: "sulfonamide",
    members: [
      "sulfa",
      "sulpha",
      "sulfonamide",
      "sulphonamide",
      "sulfamethoxazole",
      "cotrimoxazole",
      "co-trimoxazole",
      "trimethoprim-sulfamethoxazole",
      "septran",
      "bactrim",
      "sulfasalazine",
    ],
  },
  {
    name: "NSAID",
    members: [
      "nsaid",
      "aspirin",
      "ibuprofen",
      "diclofenac",
      "naproxen",
      "aceclofenac",
      "mefenamic",
      "ketorolac",
      "nimesulide",
      "etoricoxib",
      "piroxicam",
      "indomethacin",
      "ecosprin",
      "disprin",
      "brufen",
      "combiflam",
      "voveran",
      "zerodol",
      "meftal",
      "nise",
    ],
  },
  {
    name: "macrolide",
    members: [
      "macrolide",
      "azithromycin",
      "erythromycin",
      "clarithromycin",
      "roxithromycin",
      "azithral",
      "azee",
      "zithromax",
    ],
  },
  {
    name: "fluoroquinolone",
    members: [
      "quinolone",
      "fluoroquinolone",
      "ciprofloxacin",
      "levofloxacin",
      "ofloxacin",
      "norfloxacin",
      "moxifloxacin",
      "cifran",
      "ciplox",
      "levoflox",
      "zenflox",
      "norflox",
    ],
  },
  {
    name: "tetracycline",
    members: ["tetracycline", "doxycycline", "minocycline", "doxy"],
  },
  {
    name: "paracetamol",
    members: [
      "paracetamol",
      "acetaminophen",
      "crocin",
      "dolo",
      "calpol",
      "pacimol",
    ],
  },
  {
    name: "opioid",
    members: ["opioid", "codeine", "tramadol", "morphine", "tapentadol"],
  },
];

/** Classes known to cross-react, worth a softer warning. */
const crossReactions: [string, string][] = [["penicillin", "cephalosporin"]];

export type AllergyWarning = {
  medicationId: string;
  medicine: string;
  /** The recorded allergy text that matched. */
  allergy: string;
  kind: "same-medicine" | "same-class" | "cross-reaction";
  drugClass?: string;
};

const words = (text: string): string[] =>
  text.toLowerCase().match(/[a-z][a-z-]*/g) ?? [];
const classesOf = (text: string) =>
  classes.filter((c) => words(text).some((w) => c.members.includes(w)));
/** Statements that record no allergy at all. */
const noAllergy = /\b(no|nil|none|denies|nkda|not known)\b/i;

/**
 * Compares medicines against recorded allergy statements (this visit's and
 * earlier visits'). Returns one warning per medicine at most, strongest
 * first.
 */
export function allergyWarnings(
  allergies: string[],
  medications: { id: string; name: { value: string | null } }[],
): AllergyWarning[] {
  const statements = allergies
    .map((a) => a.trim())
    .filter((a) => a && !(noAllergy.test(a) && classesOf(a).length === 0));
  const out: AllergyWarning[] = [];
  for (const m of medications) {
    const medicine = m.name.value?.trim();
    if (!medicine) continue;
    const medWords = words(medicine);
    const medClasses = classesOf(medicine);
    let best: AllergyWarning | undefined;
    for (const allergy of statements) {
      const allergyWords = words(allergy);
      if (medWords.some((w) => w.length > 3 && allergyWords.includes(w))) {
        best = { medicationId: m.id, medicine, allergy, kind: "same-medicine" };
        break;
      }
      const allergyClasses = classesOf(allergy);
      const shared = medClasses.find((c) => allergyClasses.includes(c));
      if (shared) {
        best = {
          medicationId: m.id,
          medicine,
          allergy,
          kind: "same-class",
          drugClass: shared.name,
        };
        continue;
      }
      const cross = crossReactions.find(
        ([a, b]) =>
          (allergyClasses.some((c) => c.name === a) &&
            medClasses.some((c) => c.name === b)) ||
          (allergyClasses.some((c) => c.name === b) &&
            medClasses.some((c) => c.name === a)),
      );
      if (cross && !best)
        best = {
          medicationId: m.id,
          medicine,
          allergy,
          kind: "cross-reaction",
          drugClass: medClasses[0]?.name,
        };
    }
    if (best) out.push(best);
  }
  return out;
}

export function describeAllergyWarning(w: AllergyWarning): string {
  return w.kind === "same-medicine"
    ? `Allergy recorded: “${w.allergy}”. Check before prescribing ${w.medicine}.`
    : w.kind === "same-class"
      ? `${w.medicine} is a ${w.drugClass}. Allergy recorded: “${w.allergy}”.`
      : `${w.medicine} (${w.drugClass}) can cross-react with the recorded allergy “${w.allergy}”.`;
}
