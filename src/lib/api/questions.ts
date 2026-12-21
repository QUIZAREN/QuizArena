import { getSupabaseClient } from "@/lib/supabase/client";
import type { ImportedQuestionPayload } from "@/lib/domain/import-parser";
import type {
  QuestionChoiceRow,
  QuestionDifficulty,
  QuestionRow,
  QuestionSource,
} from "@/lib/supabase/database.types";

export interface QuestionWithChoices extends QuestionRow {
  choices: QuestionChoiceRow[];
}

export async function listTeacherQuestions(teacherId: string): Promise<QuestionWithChoices[]> {
  const supabase = getSupabaseClient();
  const { data: questions, error } = await supabase
    .from("questions")
    .select("*")
    .eq("teacher_id", teacherId)
    .order("created_at", { ascending: false });
  if (error) throw error;

  const list = questions ?? [];
  if (list.length === 0) return [];

  const { data: choices, error: cErr } = await supabase
    .from("question_choices")
    .select("*")
    .in(
      "question_id",
      list.map((q) => q.id),
    )
    .order("position", { ascending: true });
  if (cErr) throw cErr;

  return list.map((q) => ({
    ...q,
    choices: (choices ?? []).filter((c) => c.question_id === q.id),
  }));
}

export async function listLibraryQuestions(): Promise<QuestionWithChoices[]> {
  const supabase = getSupabaseClient();
  const { data: questions, error } = await supabase
    .from("questions")
    .select("*")
    .eq("is_library", true)
    .order("subject", { ascending: true });
  if (error) throw error;

  const list = questions ?? [];
  if (list.length === 0) return [];

  const { data: choices, error: cErr } = await supabase
    .from("question_choices")
    .select("*")
    .in(
      "question_id",
      list.map((q) => q.id),
    )
    .order("position", { ascending: true });
  if (cErr) throw cErr;

  return list.map((q) => ({
    ...q,
    choices: (choices ?? []).filter((c) => c.question_id === q.id),
  }));
}

export async function createQuestionWithChoices(input: {
  teacherId: string;
  prompt: string;
  subject: string;
  difficulty: QuestionDifficulty;
  points: number;
  source?: QuestionSource;
  explanation?: string | null;
  choices: { label: string; is_correct: boolean }[];
}): Promise<QuestionWithChoices> {
  const supabase = getSupabaseClient();
  const { data: question, error } = await supabase
    .from("questions")
    .insert({
      teacher_id: input.teacherId,
      prompt: input.prompt.trim(),
      subject: input.subject.trim(),
      difficulty: input.difficulty,
      points: Math.max(1, Math.floor(input.points)),
      source: input.source ?? "manuelle",
      explanation: input.explanation?.trim() || null,
    })
    .select("*")
    .single();
  if (error) throw error;

  const { data: choices, error: cErr } = await supabase
    .from("question_choices")
    .insert(
      input.choices.map((c, idx) => ({
        question_id: question.id,
        position: idx,
        label: c.label.trim(),
        is_correct: c.is_correct,
      })),
    )
    .select("*")
    .order("position", { ascending: true });
  if (cErr) throw cErr;

  return { ...question, choices: choices ?? [] };
}

export async function updateQuestionWithChoices(input: {
  questionId: string;
  prompt: string;
  subject: string;
  difficulty: QuestionDifficulty;
  points: number;
  explanation?: string | null;
  choices: { label: string; is_correct: boolean }[];
}): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("questions")
    .update({
      prompt: input.prompt.trim(),
      subject: input.subject.trim(),
      difficulty: input.difficulty,
      points: Math.max(1, Math.floor(input.points)),
      explanation: input.explanation?.trim() || null,
    })
    .eq("id", input.questionId);
  if (error) throw error;

  // Replace choices safely (first clear existing to respect unique correct index)
  const { error: delErr } = await supabase
    .from("question_choices")
    .delete()
    .eq("question_id", input.questionId);
  if (delErr) throw delErr;

  const { error: insErr } = await supabase.from("question_choices").insert(
    input.choices.map((c, idx) => ({
      question_id: input.questionId,
      position: idx,
      label: c.label.trim(),
      is_correct: c.is_correct,
    })),
  );
  if (insErr) throw insErr;
}

export async function deleteQuestion(questionId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("questions").delete().eq("id", questionId);
  if (error) throw error;
}

export async function importQuestionsBatch(questions: ImportedQuestionPayload[]): Promise<number> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("import_questions_batch", {
    p_questions: questions,
  });
  if (error) throw error;
  return data;
}
