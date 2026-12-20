import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, Panel, SelectField, Stepper, TextField } from "@/components/qa/kit";
import { matieres, niveaux } from "@/data/sample";
import { cn } from "@/lib/utils";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/nouveau-quiz")({
  head: () =>
    seo("Nouveau quiz", "Créez un quiz en trois étapes : détails, type et calendrier, notation."),
  component: NouveauQuiz,
});

const steps = ["Détails", "Type et calendrier", "Notation"];
type AssessmentType = "Révision" | "Devoir" | "Test";
type RecipientType = "student" | "group";
type TemporaryRecipientOption = {
  id: string;
  name: string;
  type: RecipientType;
};

const types: { name: AssessmentType; text: string }[] = [
  { name: "Révision", text: "Pour s’exercer librement, sans limite stricte de temps." },
  { name: "Devoir", text: "Disponible pendant une période, avec une durée par tentative." },
  { name: "Test", text: "Épreuve planifiée selon un calendrier commun aux élèves autorisés." },
];

const TEMPORARY_RECIPIENT_OPTIONS: TemporaryRecipientOption[] = [
  { id: "demo-student-1", name: "Élève de démonstration 1", type: "student" },
  { id: "demo-student-2", name: "Élève de démonstration 2", type: "student" },
  { id: "demo-group-1", name: "Groupe de démonstration 1", type: "group" },
];

function getLocalDateTime(date: string, time: string): number | null {
  if (!date || !time) return null;
  const timestamp = new Date(`${date}T${time}`).getTime();
  return Number.isNaN(timestamp) ? null : timestamp;
}

function NouveauQuiz() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [titre, setTitre] = useState("Les fractions et les décimaux");
  const [matiere, setMatiere] = useState("Mathématiques");
  const [classe, setClasse] = useState("5e");
  const [type, setType] = useState<AssessmentType>("Devoir");
  const [devoirStartDate, setDevoirStartDate] = useState("");
  const [devoirStartTime, setDevoirStartTime] = useState("");
  const [devoirDeadlineDate, setDevoirDeadlineDate] = useState("");
  const [devoirDeadlineTime, setDevoirDeadlineTime] = useState("");
  const [devoirDurationMinutes, setDevoirDurationMinutes] = useState("20");
  const [testDate, setTestDate] = useState("");
  const [testTime, setTestTime] = useState("");
  const [selectedRecipients, setSelectedRecipients] = useState<Record<"Devoir" | "Test", string[]>>(
    {
      Devoir: [],
      Test: [],
    },
  );
  const [validationError, setValidationError] = useState<string | null>(null);
  const [correction, setCorrection] = useState(true);
  const [melanger, setMelanger] = useState(false);

  const validateSelectedType = () => {
    setValidationError(null);

    if (type === "Révision") return true;

    if (type === "Devoir") {
      const start = getLocalDateTime(devoirStartDate, devoirStartTime);
      const deadline = getLocalDateTime(devoirDeadlineDate, devoirDeadlineTime);
      const duration = Number(devoirDurationMinutes);

      if (start === null) {
        setValidationError("Renseignez la date et l’heure de début de disponibilité.");
      } else if (deadline === null) {
        setValidationError("Renseignez la date et l’heure de la date limite de remise.");
      } else if (start >= deadline) {
        setValidationError("Le début de disponibilité doit précéder la date limite.");
      } else if (!Number.isFinite(duration) || duration <= 0) {
        setValidationError("La durée individuelle doit être un nombre positif de minutes.");
      } else if (selectedRecipients.Devoir.length === 0) {
        setValidationError("Sélectionnez au moins un élève ou un groupe pour ce devoir.");
      } else {
        return true;
      }

      return false;
    }

    const scheduledStart = getLocalDateTime(testDate, testTime);
    if (scheduledStart === null) {
      setValidationError("Renseignez la date et l’heure prévues pour le test.");
      return false;
    }
    if (selectedRecipients.Test.length === 0) {
      setValidationError("Sélectionnez au moins un élève ou un groupe pour ce test.");
      return false;
    }

    return true;
  };

  const toggleRecipient = (
    recipientType: "Devoir" | "Test",
    recipientId: string,
    checked: boolean,
  ) => {
    setSelectedRecipients((current) => {
      const currentIds = current[recipientType];
      const nextIds = checked
        ? currentIds.includes(recipientId)
          ? currentIds
          : [...currentIds, recipientId]
        : currentIds.filter((id) => id !== recipientId);
      return { ...current, [recipientType]: nextIds };
    });
    setValidationError(null);
  };

  const finish = (message: string, validateConfiguration = false) => {
    if (validateConfiguration && !validateSelectedType()) return;
    toast.success(message);
    void navigate({ to: "/enseignant/quiz" });
  };

  const recipientType = type === "Devoir" || type === "Test" ? type : null;
  const recipientIds = recipientType ? selectedRecipients[recipientType] : [];
  const selectedRecipientOptions = TEMPORARY_RECIPIENT_OPTIONS.filter((recipient) =>
    recipientIds.includes(recipient.id),
  );
  const studentOptions = TEMPORARY_RECIPIENT_OPTIONS.filter(
    (recipient) => recipient.type === "student",
  );
  const groupOptions = TEMPORARY_RECIPIENT_OPTIONS.filter(
    (recipient) => recipient.type === "group",
  );

  return (
    <>
      <PageHeader title="Nouveau quiz" subtitle="Trois étapes pour préparer votre quiz." />
      <Panel className="max-w-[760px]">
        <Stepper steps={steps} current={step} />

        {step === 0 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <TextField
                id="titre"
                label="Titre du quiz"
                value={titre}
                onChange={(e) => setTitre(e.target.value)}
              />
            </div>
            <SelectField
              id="matiere"
              label="Matière"
              value={matiere}
              onValueChange={setMatiere}
              options={matieres}
            />
            <SelectField
              id="classe"
              label="Classe"
              value={classe}
              onValueChange={setClasse}
              options={niveaux}
            />
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                rows={3}
                className="rounded-[9px] bg-card text-[15px] shadow-none"
                defaultValue="Additionner, comparer et convertir des fractions simples en nombres décimaux."
              />
            </div>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="space-y-5">
            <div role="radiogroup" aria-label="Type de quiz" className="grid gap-3 sm:grid-cols-3">
              {types.map((t) => (
                <button
                  key={t.name}
                  type="button"
                  role="radio"
                  aria-checked={type === t.name}
                  onClick={() => {
                    setType(t.name);
                    setValidationError(null);
                  }}
                  className={cn(
                    "cursor-pointer rounded-[9px] border p-4 text-left transition-colors focus-visible:ring-3 focus-visible:ring-ring/35 focus-visible:outline-hidden",
                    type === t.name ? "border-primary bg-primary-soft" : "bg-card hover:bg-muted",
                  )}
                >
                  <span className="block font-medium">{t.name}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{t.text}</span>
                </button>
              ))}
            </div>
            {type === "Révision" ? (
              <p className="rounded-[9px] bg-primary-soft px-4 py-3 text-sm text-primary-text">
                Disponible pour tous les élèves inscrits, sans durée stricte ni restriction de
                destinataires.
              </p>
            ) : null}

            {type === "Devoir" ? (
              <div>
                <h2 className="text-sm font-semibold">Période et durée du devoir</h2>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <TextField
                    id="devoir-date-debut"
                    label="Date de début de disponibilité"
                    type="date"
                    value={devoirStartDate}
                    onChange={(event) => {
                      setDevoirStartDate(event.target.value);
                      setValidationError(null);
                    }}
                  />
                  <TextField
                    id="devoir-heure-debut"
                    label="Heure de début"
                    type="time"
                    value={devoirStartTime}
                    onChange={(event) => {
                      setDevoirStartTime(event.target.value);
                      setValidationError(null);
                    }}
                  />
                  <TextField
                    id="devoir-date-limite"
                    label="Date limite de remise"
                    type="date"
                    value={devoirDeadlineDate}
                    onChange={(event) => {
                      setDevoirDeadlineDate(event.target.value);
                      setValidationError(null);
                    }}
                  />
                  <TextField
                    id="devoir-heure-limite"
                    label="Heure limite de remise"
                    type="time"
                    value={devoirDeadlineTime}
                    onChange={(event) => {
                      setDevoirDeadlineTime(event.target.value);
                      setValidationError(null);
                    }}
                  />
                  <TextField
                    id="devoir-duree"
                    label="Durée individuelle (minutes)"
                    type="number"
                    min={1}
                    step={1}
                    value={devoirDurationMinutes}
                    onChange={(event) => {
                      setDevoirDurationMinutes(event.target.value);
                      setValidationError(null);
                    }}
                  />
                </div>
              </div>
            ) : null}

            {type === "Test" ? (
              <div className="space-y-4">
                <div>
                  <h2 className="text-sm font-semibold">Horaire du test</h2>
                  <div className="mt-3 grid gap-4 sm:grid-cols-2">
                    <TextField
                      id="test-date"
                      label="Date de l’examen"
                      type="date"
                      value={testDate}
                      onChange={(event) => {
                        setTestDate(event.target.value);
                        setValidationError(null);
                      }}
                    />
                    <TextField
                      id="test-heure"
                      label="Heure de début"
                      type="time"
                      value={testTime}
                      onChange={(event) => {
                        setTestTime(event.target.value);
                        setValidationError(null);
                      }}
                    />
                  </div>
                </div>
                <div className="rounded-[9px] border bg-muted p-4">
                  <h3 className="text-sm font-semibold">Paramètres fixes du test</h3>
                  <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-3">
                    <div>
                      <dt className="text-muted-foreground">Accès anticipé</dt>
                      <dd className="font-medium">15 minutes</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Compte à rebours initial</dt>
                      <dd className="font-medium">3 secondes</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Temps par question</dt>
                      <dd className="font-medium">25 secondes</dd>
                    </div>
                  </dl>
                  <p className="mt-3 text-sm text-muted-foreground">
                    Tous les élèves autorisés suivent le même calendrier synchronisé.
                  </p>
                </div>
              </div>
            ) : null}

            {recipientType ? (
              <section
                className="space-y-3 rounded-[9px] border p-4"
                aria-labelledby="recipients-title"
              >
                <div>
                  <h2 id="recipients-title" className="text-sm font-semibold">
                    Élèves et groupes autorisés
                  </h2>
                  <p id="recipient-data-notice" className="mt-1 text-sm text-warning-text">
                    Données de démonstration temporaires : aucun compte ou groupe réel n’est
                    connecté. Cette sélection ne vérifie pas les identités et ne contrôle pas
                    réellement l’accès.
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <fieldset className="space-y-2">
                    <legend className="text-sm font-medium">Élèves individuels (démo)</legend>
                    {studentOptions.map((recipient) => {
                      const id = `recipient-${recipient.id}`;
                      return (
                        <div key={recipient.id} className="flex items-center gap-2">
                          <Checkbox
                            id={id}
                            checked={recipientIds.includes(recipient.id)}
                            aria-describedby="recipient-data-notice"
                            onCheckedChange={(checked) =>
                              toggleRecipient(recipientType, recipient.id, checked === true)
                            }
                          />
                          <Label htmlFor={id} className="cursor-pointer font-normal">
                            {recipient.name}
                          </Label>
                        </div>
                      );
                    })}
                  </fieldset>
                  <fieldset className="space-y-2">
                    <legend className="text-sm font-medium">Classes ou groupes (démo)</legend>
                    {groupOptions.map((recipient) => {
                      const id = `recipient-${recipient.id}`;
                      return (
                        <div key={recipient.id} className="flex items-center gap-2">
                          <Checkbox
                            id={id}
                            checked={recipientIds.includes(recipient.id)}
                            aria-describedby="recipient-data-notice"
                            onCheckedChange={(checked) =>
                              toggleRecipient(recipientType, recipient.id, checked === true)
                            }
                          />
                          <Label htmlFor={id} className="cursor-pointer font-normal">
                            {recipient.name}
                          </Label>
                        </div>
                      );
                    })}
                  </fieldset>
                </div>
                <div>
                  <h3 className="text-sm font-medium">Sélection actuelle</h3>
                  {selectedRecipientOptions.length > 0 ? (
                    <ul className="mt-2 space-y-2">
                      {selectedRecipientOptions.map((recipient) => (
                        <li
                          key={recipient.id}
                          className="flex items-center justify-between gap-3 rounded-[9px] bg-muted px-3 py-2 text-sm"
                        >
                          <span>
                            {recipient.name} ·{" "}
                            {recipient.type === "student" ? "Élève démo" : "Groupe démo"}
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() => toggleRecipient(recipientType, recipient.id, false)}
                          >
                            Retirer
                          </Button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1 text-sm text-muted-foreground">
                      Aucun destinataire sélectionné.
                    </p>
                  )}
                </div>
              </section>
            ) : null}

            {validationError ? (
              <p
                role="alert"
                className="rounded-[9px] bg-danger-soft px-3 py-2 text-sm text-danger-text"
              >
                {validationError}
              </p>
            ) : null}
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <TextField
                id="points"
                label="Points par question"
                type="number"
                min={1}
                defaultValue={2}
              />
              <TextField
                id="seuil"
                label="Note de passage (%)"
                type="number"
                min={0}
                max={100}
                defaultValue={50}
              />
              <TextField
                id="tentatives"
                label="Tentatives autorisées"
                type="number"
                min={1}
                defaultValue={2}
              />
            </div>
            <div className="divide-y rounded-[9px] border">
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <Label htmlFor="correction">Afficher la correction après la remise</Label>
                <Switch id="correction" checked={correction} onCheckedChange={setCorrection} />
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <Label htmlFor="melanger">Mélanger l’ordre des questions</Label>
                <Switch id="melanger" checked={melanger} onCheckedChange={setMelanger} />
              </div>
            </div>
          </div>
        ) : null}

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t pt-5">
          <Button variant="outline" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
            Précédent
          </Button>
          {step < 2 ? (
            <Button onClick={() => setStep((s) => s + 1)}>Suivant</Button>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => finish("Quiz enregistré en brouillon")}>
                Enregistrer en brouillon
              </Button>
              <Button onClick={() => finish("Quiz publié", true)}>Publier</Button>
            </div>
          )}
        </div>
      </Panel>
    </>
  );
}
