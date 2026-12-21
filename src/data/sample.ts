export const matieres = [
  "Mathématiques",
  "Français",
  "Histoire",
  "Géographie",
  "SVT",
  "Physique-Chimie",
  "Anglais",
];
export const niveaux = ["6e", "5e", "4e", "3e", "Seconde", "Première", "Terminale"];

export type Quiz = {
  id: number;
  titre: string;
  matiere: string;
  type: string;
  statut: "Publié" | "Brouillon" | "Archivé";
  questions: number;
};

export const quizList: Quiz[] = [
  {
    id: 1,
    titre: "Les fractions et les décimaux",
    matiere: "Mathématiques",
    type: "Planifié",
    statut: "Publié",
    questions: 10,
  },
  {
    id: 2,
    titre: "La Révolution française",
    matiere: "Histoire",
    type: "Permanent",
    statut: "Publié",
    questions: 15,
  },
  {
    id: 3,
    titre: "La photosynthèse",
    matiere: "SVT",
    type: "Planifié",
    statut: "Brouillon",
    questions: 8,
  },
  {
    id: 4,
    titre: "Les accords du participe passé",
    matiere: "Français",
    type: "Entraînement",
    statut: "Publié",
    questions: 12,
  },
  {
    id: 5,
    titre: "Present perfect ou prétérit ?",
    matiere: "Anglais",
    type: "Permanent",
    statut: "Brouillon",
    questions: 14,
  },
  {
    id: 6,
    titre: "Les états de la matière",
    matiere: "Physique-Chimie",
    type: "Planifié",
    statut: "Archivé",
    questions: 9,
  },
  {
    id: 7,
    titre: "Le théorème de Pythagore",
    matiere: "Mathématiques",
    type: "Planifié",
    statut: "Publié",
    questions: 10,
  },
  {
    id: 8,
    titre: "Les climats de la Terre",
    matiere: "Géographie",
    type: "Permanent",
    statut: "Archivé",
    questions: 11,
  },
];

export const banque = [
  {
    question: "Quelle fraction est égale à 0,5 ?",
    reponse: "1/2",
    matiere: "Mathématiques",
    difficulte: "Facile",
    source: "Manuelle",
  },
  {
    question: "En quelle année a eu lieu la prise de la Bastille ?",
    reponse: "1789",
    matiere: "Histoire",
    difficulte: "Facile",
    source: "Bibliothèque",
  },
  {
    question: "Quel gaz les plantes absorbent-elles pendant la photosynthèse ?",
    reponse: "Le dioxyde de carbone",
    matiere: "SVT",
    difficulte: "Moyen",
    source: "PDF",
  },
  {
    question: "Accordez : « Les lettres que j’ai (écrire) »",
    reponse: "écrites",
    matiere: "Français",
    difficulte: "Difficile",
    source: "Manuelle",
  },
  {
    question: "Dans un triangle rectangle de côtés 3 et 4, quelle est l’hypoténuse ?",
    reponse: "5",
    matiere: "Mathématiques",
    difficulte: "Moyen",
    source: "Import CSV",
  },
  {
    question: "Quelle est la capitale du Canada ?",
    reponse: "Ottawa",
    matiere: "Géographie",
    difficulte: "Facile",
    source: "Bibliothèque",
  },
  {
    question: "À quelle température l’eau bout-elle au niveau de la mer ?",
    reponse: "100 °C",
    matiere: "Physique-Chimie",
    difficulte: "Facile",
    source: "Import CSV",
  },
  {
    question: "Complétez : « She ___ in Lyon since 2019. »",
    reponse: "has lived",
    matiere: "Anglais",
    difficulte: "Moyen",
    source: "Manuelle",
  },
  {
    question: "Qui a rédigé la Déclaration des droits de l’homme et du citoyen ?",
    reponse: "L’Assemblée nationale constituante",
    matiere: "Histoire",
    difficulte: "Difficile",
    source: "PDF",
  },
  {
    question: "Simplifiez la fraction 12/18.",
    reponse: "2/3",
    matiere: "Mathématiques",
    difficulte: "Facile",
    source: "Manuelle",
  },
];

export const resultats = [
  {
    eleve: "Chloé Lambert",
    quiz: "Les fractions et les décimaux",
    score: 90,
    temps: "14 min 20 s",
    quand: "Il y a 12 min",
  },
  {
    eleve: "Lucas Martin",
    quiz: "Les fractions et les décimaux",
    score: 72,
    temps: "17 min 05 s",
    quand: "Il y a 25 min",
  },
  {
    eleve: "Inès Benali",
    quiz: "La Révolution française",
    score: 85,
    temps: "21 min 40 s",
    quand: "Il y a 1 h",
  },
  {
    eleve: "Hugo Petit",
    quiz: "Les fractions et les décimaux",
    score: 45,
    temps: "19 min 50 s",
    quand: "Il y a 2 h",
  },
  {
    eleve: "Léa Dubois",
    quiz: "Le théorème de Pythagore",
    score: 68,
    temps: "16 min 10 s",
    quand: "Hier",
  },
  {
    eleve: "Nathan Roux",
    quiz: "La Révolution française",
    score: 94,
    temps: "18 min 30 s",
    quand: "Hier",
  },
  {
    eleve: "Jade Moreau",
    quiz: "Les accords du participe passé",
    score: 58,
    temps: "12 min 45 s",
    quand: "Hier",
  },
  {
    eleve: "Adam Garnier",
    quiz: "Le théorème de Pythagore",
    score: 38,
    temps: "20 min 00 s",
    quand: "Mardi",
  },
  {
    eleve: "Manon Fournier",
    quiz: "Les accords du participe passé",
    score: 81,
    temps: "11 min 15 s",
    quand: "Mardi",
  },
  {
    eleve: "Tom Girard",
    quiz: "Les fractions et les décimaux",
    score: 76,
    temps: "15 min 35 s",
    quand: "Lundi",
  },
];

export const classement = [
  { rang: 1, nom: "Nathan Roux", points: 2890, moyenne: 92 },
  { rang: 2, nom: "Inès Benali", points: 2610, moyenne: 88 },
  { rang: 3, nom: "Chloé Lambert", points: 2450, moyenne: 86 },
  { rang: 4, nom: "Manon Fournier", points: 2180, moyenne: 81 },
  { rang: 5, nom: "Tom Girard", points: 1940, moyenne: 76 },
  { rang: 6, nom: "Lucas Martin", points: 1820, moyenne: 73 },
];

export const succes = [
  {
    titre: "Série de 7 jours",
    description: "Un quiz terminé chaque jour pendant une semaine.",
    detail: "Obtenu par 9 élèves",
  },
  {
    titre: "Sans faute",
    description: "100 % de bonnes réponses à un quiz.",
    detail: "Obtenu par 4 élèves",
  },
  {
    titre: "Éclair",
    description: "Un quiz terminé en moins de 10 minutes.",
    detail: "Obtenu par 12 élèves",
  },
];

export const defis = [
  { titre: "Répondre à 20 questions aujourd’hui", fait: 14, total: 20 },
  { titre: "Terminer un quiz de mathématiques", fait: 1, total: 1 },
  { titre: "Réviser 3 questions manquées", fait: 1, total: 3 },
];

export const quizEleve = [
  {
    titre: "Les fractions et les décimaux",
    matiere: "Mathématiques",
    statut: "Ouvert",
    details: "10 questions · 20 min · 2 tentatives",
    echeance: "Ouvert en permanence",
  },
  {
    titre: "La Révolution française",
    matiere: "Histoire",
    statut: "Bientôt",
    details: "15 questions · 25 min · 1 tentative",
    echeance: "Commence lundi à 9 h",
  },
  {
    titre: "Les accords du participe passé",
    matiere: "Français",
    statut: "Ouvert",
    details: "12 questions · 15 min · 3 tentatives",
    echeance: "Ouvert en permanence",
  },
  {
    titre: "Le théorème de Pythagore",
    matiere: "Mathématiques",
    statut: "Bientôt",
    details: "10 questions · 20 min · 1 tentative",
    echeance: "Commence mercredi à 14 h",
  },
  {
    titre: "La photosynthèse",
    matiere: "SVT",
    statut: "Ouvert",
    details: "8 questions · 12 min · 2 tentatives",
    echeance: "Ouvert en permanence",
  },
  {
    titre: "Present perfect ou prétérit ?",
    matiere: "Anglais",
    statut: "Ouvert",
    details: "14 questions · 18 min · 2 tentatives",
    echeance: "Ouvert en permanence",
  },
];

export const historiqueEleve = [
  { quiz: "Le théorème de Pythagore", date: "12 décembre", score: 90, temps: "16 min" },
  { quiz: "Les accords du participe passé", date: "8 décembre", score: 83, temps: "12 min" },
  { quiz: "La photosynthèse", date: "3 décembre", score: 88, temps: "10 min" },
  { quiz: "Les climats de la Terre", date: "27 novembre", score: 79, temps: "19 min" },
  { quiz: "Les états de la matière", date: "20 novembre", score: 91, temps: "14 min" },
];

export const quizEnCours = {
  titre: "Les fractions et les décimaux",
  dureeSecondes: 20 * 60,
  questions: [
    {
      texte: "Quelle fraction est égale à 0,5 ?",
      choix: ["1/4", "1/2", "2/3", "5/100"],
      correcte: 1,
    },
    { texte: "Combien font 1/4 + 1/2 ?", choix: ["2/6", "3/4", "1/8", "2/4"], correcte: 1 },
    {
      texte: "Quelle est l’écriture décimale de 3/4 ?",
      choix: ["0,34", "0,75", "1,33", "0,43"],
      correcte: 1,
    },
    {
      texte: "Quelle fraction est la plus grande ?",
      choix: ["2/5", "1/3", "3/7", "1/2"],
      correcte: 3,
    },
    {
      texte: "Quelle est la forme simplifiée de 12/18 ?",
      choix: ["2/3", "3/4", "6/8", "4/9"],
      correcte: 0,
    },
    { texte: "Combien font 2/3 × 3/5 ?", choix: ["6/8", "5/8", "2/5", "1/5"], correcte: 2 },
    { texte: "Quel nombre est égal à 7/10 ?", choix: ["0,07", "7,10", "0,7", "1,7"], correcte: 2 },
    { texte: "Combien font 5/6 − 1/3 ?", choix: ["4/3", "1/2", "2/3", "1/6"], correcte: 1 },
    {
      texte: "Quelle fraction représente 25 % ?",
      choix: ["1/4", "1/5", "2/5", "1/25"],
      correcte: 0,
    },
    { texte: "Combien font 3/4 ÷ 1/2 ?", choix: ["3/8", "3/2", "2/3", "1/4"], correcte: 1 },
  ],
};
