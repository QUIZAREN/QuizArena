/** Converts Supabase/PostgreSQL errors into clear French user-facing messages. */
export function toFrenchErrorMessage(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error !== null && "message" in error
        ? String((error as { message: unknown }).message)
        : String(error);

  const lower = raw.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "Adresse e-mail ou mot de passe incorrect.";
  }
  if (lower.includes("user already registered")) {
    return "Un compte existe déjà avec cette adresse e-mail.";
  }
  if (lower.includes("email not confirmed")) {
    return "Confirmez votre adresse e-mail avant de vous connecter.";
  }
  if (lower.includes("forbidden")) {
    return "Vous n’avez pas l’autorisation d’effectuer cette action.";
  }
  if (lower.includes("maximum number of attempts")) {
    return "Vous avez atteint le nombre maximal de tentatives pour ce quiz.";
  }
  if (lower.includes("not open yet")) {
    return "Ce devoir n’est pas encore ouvert.";
  }
  if (lower.includes("deadline for this devoir has passed")) {
    return "La date limite de ce devoir est dépassée.";
  }
  if (lower.includes("waiting room opens 15 minutes")) {
    return "La salle d’attente du test ouvre 15 minutes avant l’heure prévue.";
  }
  if (lower.includes("already finished")) {
    return "Ce test est déjà terminé.";
  }
  if (lower.includes("add at least one question")) {
    return "Ajoutez au moins une question avant de publier ce quiz.";
  }
  if (lower.includes("marked correct choice")) {
    return "Chaque question doit avoir une bonne réponse sélectionnée avant la publication.";
  }
  if (lower.includes("at least one student or group")) {
    return "Sélectionnez au moins un élève ou un groupe avant de publier.";
  }
  if (lower.includes("revision assessments")) {
    return "Un quiz de révision est ouvert à tous les élèves et ne peut pas avoir de destinataires spécifiques.";
  }
  return raw || "Une erreur inattendue est survenue.";
}
