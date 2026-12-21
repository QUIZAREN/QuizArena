import type { QuestionDifficulty, QuestionSource } from "@/lib/supabase/database.types";

export interface ImportedQuestionPayload {
  prompt: string;
  subject: string;
  difficulty: QuestionDifficulty;
  points: number;
  source: QuestionSource;
  explanation?: string | undefined;
  choices: { label: string; is_correct: boolean }[];
}

export interface ImportParseResult {
  questions: ImportedQuestionPayload[];
  errors: string[];
}

function normalizeDifficulty(raw: string | undefined): QuestionDifficulty {
  const s = (raw ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
  if (s === "facile" || s === "easy") return "facile";
  if (s === "difficile" || s === "hard") return "difficile";
  return "moyen";
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseQuestionsCsv(content: string): ImportParseResult {
  const clean = content.replace(/^\uFEFF/, "").trim();
  if (!clean) {
    return { questions: [], errors: ["Le fichier CSV est vide."] };
  }

  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return {
      questions: [],
      errors: ["Le fichier CSV doit contenir un en-tête et au moins une ligne."],
    };
  }

  const headerLine = lines[0]!;
  const delimiter = headerLine.includes(";") ? ";" : ",";
  const headers = parseCsvLine(headerLine, delimiter).map((h) => h.toLowerCase().trim());

  const idx = (name: string) => headers.indexOf(name);
  const questionIdx = idx("question");
  const correctIdx = idx("bonne_reponse");
  const subjectIdx = idx("matiere");
  const diffIdx = idx("difficulte");
  const pointsIdx = idx("points");
  const explanationIdx = idx("explication");
  const choiceIndices = ["reponse_1", "reponse_2", "reponse_3", "reponse_4"].map(idx);

  if (questionIdx === -1 || correctIdx === -1 || subjectIdx === -1) {
    return {
      questions: [],
      errors: [
        "Colonnes obligatoires manquantes : question, reponse_1, reponse_2, bonne_reponse, matiere.",
      ],
    };
  }

  const questions: ImportedQuestionPayload[] = [];
  const errors: string[] = [];

  for (let rowNum = 1; rowNum < lines.length; rowNum++) {
    const cols = parseCsvLine(lines[rowNum]!, delimiter);
    const prompt = (cols[questionIdx] ?? "").trim();
    const subject = (cols[subjectIdx] ?? "").trim();
    const rawChoices = choiceIndices
      .map((ci) => (ci >= 0 ? (cols[ci] ?? "").trim() : ""))
      .filter((c) => c.length > 0);
    const correctOneBased = Number((cols[correctIdx] ?? "").trim());
    const pointsRaw = pointsIdx >= 0 ? Number((cols[pointsIdx] ?? "").trim()) : 1;
    const points = Number.isFinite(pointsRaw) && pointsRaw > 0 ? Math.floor(pointsRaw) : 1;
    const explanation =
      explanationIdx >= 0 ? (cols[explanationIdx] ?? "").trim() || undefined : undefined;

    if (!prompt) {
      errors.push(`Ligne ${rowNum + 1} : énoncé manquant.`);
      continue;
    }
    if (!subject) {
      errors.push(`Ligne ${rowNum + 1} : matière manquante.`);
      continue;
    }
    if (rawChoices.length < 2) {
      errors.push(`Ligne ${rowNum + 1} : au moins 2 réponses sont requises.`);
      continue;
    }
    if (
      !Number.isInteger(correctOneBased) ||
      correctOneBased < 1 ||
      correctOneBased > rawChoices.length
    ) {
      errors.push(
        `Ligne ${rowNum + 1} : bonne_reponse invalide (attendu entre 1 et ${rawChoices.length}).`,
      );
      continue;
    }

    questions.push({
      prompt,
      subject,
      difficulty: normalizeDifficulty(diffIdx >= 0 ? cols[diffIdx] : undefined),
      points,
      source: "import_csv",
      explanation,
      choices: rawChoices.map((label, i) => ({
        label,
        is_correct: i === correctOneBased - 1,
      })),
    });
  }

  return { questions, errors };
}

export function parseQuestionsJson(content: string): ImportParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return { questions: [], errors: ["Le fichier JSON est invalide."] };
  }

  if (!Array.isArray(parsed)) {
    return { questions: [], errors: ["Le JSON doit contenir un tableau de questions."] };
  }

  const questions: ImportedQuestionPayload[] = [];
  const errors: string[] = [];

  parsed.forEach((rawItem, index) => {
    const line = index + 1;
    if (!rawItem || typeof rawItem !== "object") {
      errors.push(`Entrée ${line} : objet invalide.`);
      return;
    }
    const item = rawItem as Record<string, unknown>;
    const prompt = String(item["question"] ?? item["prompt"] ?? "").trim();
    const subject = String(item["matiere"] ?? item["subject"] ?? "").trim();
    const difficulty = normalizeDifficulty(String(item["difficulte"] ?? item["difficulty"] ?? ""));
    const pointsRaw = Number(item["points"] ?? 1);
    const points = Number.isFinite(pointsRaw) && pointsRaw > 0 ? Math.floor(pointsRaw) : 1;
    const explanation =
      typeof item["explication"] === "string"
        ? item["explication"].trim() || undefined
        : typeof item["explanation"] === "string"
          ? item["explanation"].trim() || undefined
          : undefined;

    if (!prompt) {
      errors.push(`Entrée ${line} : énoncé manquant.`);
      return;
    }
    if (!subject) {
      errors.push(`Entrée ${line} : matière manquante.`);
      return;
    }

    let choices: { label: string; is_correct: boolean }[] = [];
    if (Array.isArray(item["choices"])) {
      choices = item["choices"]
        .map((c) => {
          if (!c || typeof c !== "object") return null;
          const co = c as Record<string, unknown>;
          const label = String(co["label"] ?? "").trim();
          if (!label) return null;
          return { label, is_correct: co["is_correct"] === true };
        })
        .filter((c): c is { label: string; is_correct: boolean } => c !== null);
    } else {
      const rawOptions = [
        item["reponse_1"],
        item["reponse_2"],
        item["reponse_3"],
        item["reponse_4"],
      ]
        .map((v) => String(v ?? "").trim())
        .filter((v) => v.length > 0);
      const correctOneBased = Number(item["bonne_reponse"]);
      if (
        rawOptions.length >= 2 &&
        Number.isInteger(correctOneBased) &&
        correctOneBased >= 1 &&
        correctOneBased <= rawOptions.length
      ) {
        choices = rawOptions.map((label, i) => ({
          label,
          is_correct: i === correctOneBased - 1,
        }));
      }
    }

    const correctCount = choices.filter((c) => c.is_correct).length;
    if (choices.length < 2) {
      errors.push(`Entrée ${line} : au moins 2 réponses sont requises.`);
      return;
    }
    if (correctCount !== 1) {
      errors.push(`Entrée ${line} : exactement une bonne réponse doit être indiquée.`);
      return;
    }

    questions.push({
      prompt,
      subject,
      difficulty,
      points,
      source: "import_json",
      explanation,
      choices,
    });
  });

  return { questions, errors };
}

export function parseQuestionsFile(filename: string, content: string): ImportParseResult {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".json")) return parseQuestionsJson(content);
  if (lower.endsWith(".csv")) return parseQuestionsCsv(content);
  return {
    questions: [],
    errors: ["Format non pris en charge. Utilisez un fichier .csv ou .json."],
  };
}
