/*
  Carte d'engagement (prompt 11, annexe 2 de la Déclaration d'Abu Dhabi). Module pur, partagé par le navigateur
  (formulaire du CEO et de l'admin), le serveur (validation, enregistrement) et les exports (PDF, CSV).
  Les clés de la carte sont les noms des colonnes de public.cartes_engagement (migration 0013) : la carte validée
  part telle quelle vers les fonctions SQL, qui recontrôlent tout (contraintes en base).
  Les libellés présentés sont historisés avec chaque carte (version du modèle et textes exacts), comme les consentements.
  zod/mini : version allégée pour le téléphone du CEO.
*/

import * as z from "zod/mini";

import { etatCampagne } from "@/lib/signature/regles";
import type { EtatIntegrite, StatutManifeste } from "@/types/database";

/* Version du modèle : à changer dès qu'un libellé change (les cartes déjà enregistrées gardent leurs libellés) */
export const MODELE_CARTE_VERSION = "annexe-2-v1";

export const SECTEUR_MAX = 120;
export const REPRESENTANT_MAX = 160;
export const FONCTION_MAX = 120;
export const PRECISION_MAX = 200;
export const PARTAGE_MAX = 400;
export const ATTENTES_MAX = 600;
/* Bornes de saisie (contrôlées aussi en base) */
export const MONTANT_MAX = 1_000_000_000_000_000;
export const EMPLOIS_MAX = 10_000_000;

/* Clé anti-doublon : 16 à 64 caractères, comme la signature et les doléances */
export const CLE_VALIDE = /^[A-Za-z0-9-]{16,64}$/;

/* ----- Libellés de l'annexe 2, dans l'ordre ----- */

export const LIBELLES_CARTE = {
  titre: "Carte d'engagement",
  engagement: "Je m'engage, à titre volontaire, à contribuer au programme collectif sous les formes suivantes :",
  indicatif: "Les montants et les nombres sont indicatifs.",
  entreprise: "Entreprise",
  secteur: "Secteur d'activité",
  representant: "Représentant légal",
  representant_fonction: "Fonction",
  financement: "Investissement ou mobilisation de financement",
  financement_montant: "Montant indicatif (FCFA)",
  capital: "Participation au capital de SEN'EAU ou d'une société de projet PPP (Autoroutes de l'eau, assainissement, etc.)",
  capital_precision: "Précision",
  mutualisation: "Mutualisation : groupement, consortium ou société de projet commune (références, moyens, finances)",
  mutualisation_precision: "Précision",
  emplois: "Création d'emplois locaux",
  emplois_total: "Nombre indicatif",
  emplois_femmes: "Dont femmes",
  emplois_jeunes: "Dont jeunes",
  integrite: "Politique d'intégrité et de conformité en place ou en cours d'adoption",
  integrite_en_place: "En place",
  integrite_en_cours: "En cours d'adoption",
  gestion_eau: "Objectifs de gestion responsable de l'eau",
  eau_pertes: "Réduction des pertes",
  eau_reutilisation: "Réutilisation",
  eau_solaire: "Énergie solaire",
  partage: "Solution, référence ou expertise à partager",
  partage_precision: "Laquelle",
  capacites: "Programme de renforcement des capacités avec le Ministère (benchmarking international inclus)",
  rse: "Contribution RSE au guichet social du Fonds O'lèle",
  rse_montant: "Montant indicatif (FCFA)",
  groupes: "Participation aux groupes de travail",
  groupe_fonds_bleu: "Fonds Bleu",
  groupe_contenu_local: "Contenu local",
  groupe_paiements: "Paiements",
  attentes: "Ce que j'attends en retour (contacts, partenariats, financements)",
} as const;

/* Phrase d'accompagnement, dans l'espace CEO et après la signature */
export const PHRASE_CARTE = "Une carte par entreprise. Elle précise les formes de soutien au programme collectif.";

/* Ce qui est historisé avec chaque carte */
export function modeleCarte(): { version: string; libelles: Record<string, string> } {
  return { version: MODELE_CARTE_VERSION, libelles: { ...LIBELLES_CARTE } };
}

/* Les dix engagements, dans l'ordre de l'annexe 2 */
export const ENGAGEMENTS = [
  "financement",
  "capital",
  "mutualisation",
  "emplois",
  "integrite",
  "gestion_eau",
  "partage",
  "capacites",
  "rse",
  "groupes",
] as const;
export type CleEngagement = (typeof ENGAGEMENTS)[number];

/* Libellés courts (tableau de bord, colonnes du CSV) */
export const LIBELLES_COURTS: Record<CleEngagement, string> = {
  financement: "Financement",
  capital: "Capital SEN'EAU ou PPP",
  mutualisation: "Mutualisation",
  emplois: "Emplois locaux",
  integrite: "Intégrité et conformité",
  gestion_eau: "Gestion responsable de l'eau",
  partage: "Solution ou expertise à partager",
  capacites: "Renforcement des capacités",
  rse: "Contribution RSE Fonds O'lèle",
  groupes: "Groupes de travail",
};

/* ----- La carte ----- */

export type Carte = {
  secteur: string | null;
  representant: string;
  representant_fonction: string;
  financement: boolean;
  financement_montant: number | null;
  capital: boolean;
  capital_precision: string | null;
  mutualisation: boolean;
  mutualisation_precision: string | null;
  emplois: boolean;
  emplois_total: number | null;
  emplois_femmes: number | null;
  emplois_jeunes: number | null;
  integrite: boolean;
  integrite_etat: EtatIntegrite | null;
  gestion_eau: boolean;
  eau_pertes: boolean;
  eau_reutilisation: boolean;
  eau_solaire: boolean;
  partage: boolean;
  partage_precision: string | null;
  capacites: boolean;
  rse: boolean;
  rse_montant: number | null;
  groupes: boolean;
  groupe_fonds_bleu: boolean;
  groupe_contenu_local: boolean;
  groupe_paiements: boolean;
  attentes: string | null;
};

/* Saisie du formulaire : les nombres restent du texte (séparateurs de milliers) jusqu'à la validation */
export type SaisieCarte = {
  [K in keyof Carte]: Carte[K] extends boolean ? boolean : K extends "integrite_etat" ? "" | EtatIntegrite : string;
};
export type ChampCarte = keyof SaisieCarte | "engagements";

export const CHAMPS_NOMBRES = ["financement_montant", "emplois_total", "emplois_femmes", "emplois_jeunes", "rse_montant"] as const;
const CHAMPS_BOOLEENS = [
  "financement",
  "capital",
  "mutualisation",
  "emplois",
  "integrite",
  "gestion_eau",
  "eau_pertes",
  "eau_reutilisation",
  "eau_solaire",
  "partage",
  "capacites",
  "rse",
  "groupes",
  "groupe_fonds_bleu",
  "groupe_contenu_local",
  "groupe_paiements",
] as const;

export function saisieVide(representant: string, fonction: string): SaisieCarte {
  return {
    secteur: "",
    representant,
    representant_fonction: fonction,
    financement: false,
    financement_montant: "",
    capital: false,
    capital_precision: "",
    mutualisation: false,
    mutualisation_precision: "",
    emplois: false,
    emplois_total: "",
    emplois_femmes: "",
    emplois_jeunes: "",
    integrite: false,
    integrite_etat: "",
    gestion_eau: false,
    eau_pertes: false,
    eau_reutilisation: false,
    eau_solaire: false,
    partage: false,
    partage_precision: "",
    capacites: false,
    rse: false,
    rse_montant: "",
    groupes: false,
    groupe_fonds_bleu: false,
    groupe_contenu_local: false,
    groupe_paiements: false,
    attentes: "",
  };
}

/* Une carte enregistrée, remise dans le formulaire (bouton « Modifier ») */
export function saisieDepuisCarte(c: Carte): SaisieCarte {
  const nombre = (n: number | null) => (n === null ? "" : formaterNombre(n));
  return {
    ...c,
    secteur: c.secteur ?? "",
    capital_precision: c.capital_precision ?? "",
    mutualisation_precision: c.mutualisation_precision ?? "",
    partage_precision: c.partage_precision ?? "",
    attentes: c.attentes ?? "",
    integrite_etat: c.integrite_etat ?? "",
    financement_montant: nombre(c.financement_montant),
    emplois_total: nombre(c.emplois_total),
    emplois_femmes: nombre(c.emplois_femmes),
    emplois_jeunes: nombre(c.emplois_jeunes),
    rse_montant: nombre(c.rse_montant),
  };
}

/* Une ligne de la table (colonnes de la carte) : les montants bigint peuvent arriver en texte */
export function carteDepuisLigne(l: Record<string, unknown>): Carte {
  const texte = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
  const nombre = (v: unknown) => {
    const n = typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : NaN;
    return Number.isFinite(n) ? n : null;
  };
  const etat = l.integrite_etat === "en_place" || l.integrite_etat === "en_cours" ? l.integrite_etat : null;
  const carte = {
    secteur: texte(l.secteur),
    representant: String(l.representant ?? ""),
    representant_fonction: String(l.representant_fonction ?? ""),
    capital_precision: texte(l.capital_precision),
    mutualisation_precision: texte(l.mutualisation_precision),
    partage_precision: texte(l.partage_precision),
    attentes: texte(l.attentes),
    integrite_etat: etat,
    financement_montant: nombre(l.financement_montant),
    emplois_total: nombre(l.emplois_total),
    emplois_femmes: nombre(l.emplois_femmes),
    emplois_jeunes: nombre(l.emplois_jeunes),
    rse_montant: nombre(l.rse_montant),
  } as Carte;
  for (const b of CHAMPS_BOOLEENS) carte[b] = l[b] === true;
  return carte;
}

/* ----- Nombres : séparateurs de milliers (espaces simples, lisibles aussi dans le PDF) ----- */

export function formaterNombre(n: number): string {
  return String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

export function formaterFcfa(n: number): string {
  return `${formaterNombre(n)} FCFA`;
}

/* Le texte saisi : chiffres et espaces (y compris insécables) ou points de milliers ; une virgule (décimale) est refusée ; null si vide */
export function lireNombre(texte: string): number | null | "invalide" {
  const brut = texte.replace(/[\s\u00A0\u202F.']/g, "");
  if (!brut) return null;
  if (!/^\d+$/.test(brut)) return "invalide";
  const n = Number(brut);
  return Number.isSafeInteger(n) ? n : "invalide";
}

/* Remise en forme pendant la frappe : « 25000000 » devient « 25 000 000 » */
export function regrouperChiffres(texte: string): string {
  const chiffres = texte.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 16);
  return chiffres ? formaterNombre(Number(chiffres)) : "";
}

/* ----- Validation : mêmes messages dans le navigateur et sur le serveur ----- */

const forme = z.object({
  secteur: z.string(),
  representant: z.string(),
  representant_fonction: z.string(),
  financement: z.boolean(),
  financement_montant: z.string(),
  capital: z.boolean(),
  capital_precision: z.string(),
  mutualisation: z.boolean(),
  mutualisation_precision: z.string(),
  emplois: z.boolean(),
  emplois_total: z.string(),
  emplois_femmes: z.string(),
  emplois_jeunes: z.string(),
  integrite: z.boolean(),
  integrite_etat: z.enum(["", "en_place", "en_cours"]),
  gestion_eau: z.boolean(),
  eau_pertes: z.boolean(),
  eau_reutilisation: z.boolean(),
  eau_solaire: z.boolean(),
  partage: z.boolean(),
  partage_precision: z.string(),
  capacites: z.boolean(),
  rse: z.boolean(),
  rse_montant: z.string(),
  groupes: z.boolean(),
  groupe_fonds_bleu: z.boolean(),
  groupe_contenu_local: z.boolean(),
  groupe_paiements: z.boolean(),
  attentes: z.string(),
});

export type ResultatValidation =
  | { ok: true; carte: Carte }
  | { ok: false; champs: Partial<Record<ChampCarte, string>> };

export function validerCarte(saisie: unknown): ResultatValidation {
  const lu = forme.safeParse(saisie);
  if (!lu.success) return { ok: false, champs: { engagements: "La carte est incomplète. Rechargez la page, puis réessayez." } };
  const s = lu.data;
  const champs: Partial<Record<ChampCarte, string>> = {};
  const net = (t: string) => t.trim().replace(/\s+/g, " ");
  const long = (t: string) => t.trim();

  const secteur = net(s.secteur);
  if (secteur.length > SECTEUR_MAX) champs.secteur = `Secteur d'activité : ${SECTEUR_MAX} caractères au plus.`;
  const representant = net(s.representant);
  if (!representant) champs.representant = "Indiquez le nom du représentant légal.";
  else if (representant.length > REPRESENTANT_MAX) champs.representant = `Représentant légal : ${REPRESENTANT_MAX} caractères au plus.`;
  const fonction = net(s.representant_fonction);
  if (!fonction) champs.representant_fonction = "Indiquez la fonction du représentant légal.";
  else if (fonction.length > FONCTION_MAX) champs.representant_fonction = `Fonction : ${FONCTION_MAX} caractères au plus.`;

  const montant = (cle: "financement_montant" | "rse_montant", actif: boolean): number | null => {
    if (!actif) return null;
    const n = lireNombre(s[cle]);
    if (n === "invalide" || (n !== null && (n < 1 || n > MONTANT_MAX))) {
      champs[cle] = "Indiquez un montant en chiffres, sans décimale (par exemple 50 000 000), ou laissez vide.";
      return null;
    }
    return n;
  };
  const effectif = (cle: "emplois_total" | "emplois_femmes" | "emplois_jeunes"): number | null => {
    if (!s.emplois) return null;
    const n = lireNombre(s[cle]);
    if (n === "invalide" || (n !== null && n > EMPLOIS_MAX)) {
      champs[cle] = "Indiquez un nombre entier, ou laissez vide.";
      return null;
    }
    return n;
  };
  const precision = (cle: "capital_precision" | "mutualisation_precision" | "partage_precision", actif: boolean, max: number) => {
    if (!actif) return null;
    const t = long(s[cle]);
    if (t.length > max) champs[cle] = `Précision : ${max} caractères au plus.`;
    return t || null;
  };

  const financement_montant = montant("financement_montant", s.financement);
  const rse_montant = montant("rse_montant", s.rse);
  const emplois_total = effectif("emplois_total");
  const emplois_femmes = effectif("emplois_femmes");
  const emplois_jeunes = effectif("emplois_jeunes");
  if (emplois_total !== null && emplois_femmes !== null && emplois_femmes > emplois_total) {
    champs.emplois_femmes = "Le nombre de femmes ne peut pas dépasser le nombre total d'emplois.";
  }
  if (emplois_total !== null && emplois_jeunes !== null && emplois_jeunes > emplois_total) {
    champs.emplois_jeunes = "Le nombre de jeunes ne peut pas dépasser le nombre total d'emplois.";
  }
  if (s.integrite && !s.integrite_etat) champs.integrite_etat = "Choisissez « En place » ou « En cours d'adoption ».";
  if (s.gestion_eau && !s.eau_pertes && !s.eau_reutilisation && !s.eau_solaire) {
    champs.gestion_eau = "Cochez au moins un objectif, ou décochez cet engagement.";
  }
  if (s.groupes && !s.groupe_fonds_bleu && !s.groupe_contenu_local && !s.groupe_paiements) {
    champs.groupes = "Cochez au moins un groupe de travail, ou décochez cet engagement.";
  }
  const attentes = long(s.attentes);
  if (attentes.length > ATTENTES_MAX) champs.attentes = `Vos attentes : ${ATTENTES_MAX} caractères au plus.`;
  if (!ENGAGEMENTS.some((e) => s[e])) champs.engagements = "Cochez au moins un engagement.";

  if (Object.keys(champs).length) return { ok: false, champs };
  return {
    ok: true,
    carte: {
      secteur: secteur || null,
      representant,
      representant_fonction: fonction,
      financement: s.financement,
      financement_montant,
      capital: s.capital,
      capital_precision: precision("capital_precision", s.capital, PRECISION_MAX),
      mutualisation: s.mutualisation,
      mutualisation_precision: precision("mutualisation_precision", s.mutualisation, PRECISION_MAX),
      emplois: s.emplois,
      emplois_total,
      emplois_femmes,
      emplois_jeunes,
      integrite: s.integrite,
      integrite_etat: s.integrite && s.integrite_etat ? s.integrite_etat : null,
      gestion_eau: s.gestion_eau,
      eau_pertes: s.gestion_eau && s.eau_pertes,
      eau_reutilisation: s.gestion_eau && s.eau_reutilisation,
      eau_solaire: s.gestion_eau && s.eau_solaire,
      partage: s.partage,
      partage_precision: precision("partage_precision", s.partage, PARTAGE_MAX),
      capacites: s.capacites,
      rse: s.rse,
      rse_montant,
      groupes: s.groupes,
      groupe_fonds_bleu: s.groupes && s.groupe_fonds_bleu,
      groupe_contenu_local: s.groupes && s.groupe_contenu_local,
      groupe_paiements: s.groupes && s.groupe_paiements,
      attentes: attentes || null,
    },
  };
}

/* ----- Lecture : engagements cochés et leurs précisions (résumé, PDF, fiche de l'admin) ----- */

export type LigneResume = { cle: CleEngagement; numero: number; libelle: string; details: string[] };

/* Choix cochés d'un engagement à plusieurs choix, sur une ligne */
function choisis(choix: [boolean, string][]): string[] {
  const t = choix.filter(([coche]) => coche).map(([, libelle]) => libelle);
  return t.length ? [t.join(", ")] : [];
}

export function detailsEngagement(c: Carte, e: CleEngagement): string[] {
  const L = LIBELLES_CARTE;
  switch (e) {
    case "financement":
      return c.financement_montant !== null ? [`Montant indicatif : ${formaterFcfa(c.financement_montant)}`] : [];
    case "capital":
      return c.capital_precision ? [c.capital_precision] : [];
    case "mutualisation":
      return c.mutualisation_precision ? [c.mutualisation_precision] : [];
    case "emplois": {
      const parties: string[] = [];
      if (c.emplois_total !== null) parties.push(`${formaterNombre(c.emplois_total)} emploi${c.emplois_total > 1 ? "s" : ""}`);
      const dont: string[] = [];
      if (c.emplois_femmes !== null) dont.push(`${formaterNombre(c.emplois_femmes)} femme${c.emplois_femmes > 1 ? "s" : ""}`);
      if (c.emplois_jeunes !== null) dont.push(`${formaterNombre(c.emplois_jeunes)} jeune${c.emplois_jeunes > 1 ? "s" : ""}`);
      if (dont.length) parties.push(`dont ${dont.join(" et ")}`);
      return parties.length ? [parties.join(", ")] : [];
    }
    case "integrite":
      return c.integrite_etat ? [c.integrite_etat === "en_place" ? L.integrite_en_place : L.integrite_en_cours] : [];
    case "gestion_eau":
      return choisis([
        [c.eau_pertes, L.eau_pertes],
        [c.eau_reutilisation, L.eau_reutilisation],
        [c.eau_solaire, L.eau_solaire],
      ]);
    case "partage":
      return c.partage_precision ? [c.partage_precision] : [];
    case "capacites":
      return [];
    case "rse":
      return c.rse_montant !== null ? [`Montant indicatif : ${formaterFcfa(c.rse_montant)}`] : [];
    case "groupes":
      return choisis([
        [c.groupe_fonds_bleu, L.groupe_fonds_bleu],
        [c.groupe_contenu_local, L.groupe_contenu_local],
        [c.groupe_paiements, L.groupe_paiements],
      ]);
  }
}

/* Engagements cochés, dans l'ordre de l'annexe, avec leur numéro dans l'annexe */
export function resumeCarte(c: Carte): LigneResume[] {
  return ENGAGEMENTS.map((e, i) => ({ cle: e, numero: i + 1, libelle: LIBELLES_CARTE[e], details: detailsEngagement(c, e) })).filter(
    (l) => c[l.cle],
  );
}

/* ----- Ouverture : le CEO remplit et modifie sa carte tant que les signatures sont ouvertes ----- */

export type EtatCarte = "pas_ouvert" | "ouvert" | "clos";

export function etatCarte(statut: StatutManifeste, dateLimiteIso: string, maintenant: Date): EtatCarte {
  const e = etatCampagne(statut, dateLimiteIso, maintenant);
  return e === "publie" ? "clos" : e;
}

/* Un admin saisit une carte du gel jusqu'à la publication */
export function adminPeutSaisir(statut: StatutManifeste): boolean {
  return statut === "gele" || statut === "clos";
}

/* ----- Erreurs des fonctions SQL ----- */

export type CodeCarte =
  | "cle_invalide"
  | "lien_invalide"
  | "non_autorise"
  | "non_signataire"
  | "pas_ouvert"
  | "cartes_closes"
  | "document_publie"
  | "acces_refuse"
  | "introuvable"
  | "carte_invalide"
  | "indisponible"
  | "echec";

export const CODES_CARTE: CodeCarte[] = [
  "cle_invalide",
  "lien_invalide",
  "non_autorise",
  "non_signataire",
  "pas_ouvert",
  "cartes_closes",
  "document_publie",
  "acces_refuse",
  "introuvable",
  "carte_invalide",
];

export const MESSAGES_CARTE: Record<CodeCarte, string> = {
  cle_invalide: "L'envoi n'a pas pu être vérifié. Rechargez la page, puis réessayez.",
  lien_invalide: "Ce lien n'est pas valide.",
  non_autorise: "Ce lien ne permet plus de remplir une carte d'engagement.",
  non_signataire: "La carte d'engagement se remplit après la signature.",
  pas_ouvert: "Le document n'est pas encore ouvert à la signature.",
  cartes_closes: "Les signatures sont closes : la carte d'engagement ne peut plus être modifiée.",
  document_publie: "Le document est publié : les cartes d'engagement ne peuvent plus être modifiées.",
  acces_refuse: "Votre accès admin n'est plus actif.",
  introuvable: "Ce signataire n'existe plus. Rechargez la page.",
  carte_invalide: "Vérifiez la carte : une valeur n'est pas acceptée.",
  indisponible: "La carte d'engagement n'est pas encore disponible. Réessayez plus tard.",
  echec: "La carte n'a pas pu être enregistrée. Vérifiez votre connexion, puis réessayez.",
};

export function codeDepuisErreur(message: string | undefined): CodeCarte {
  const m = message ?? "";
  if (/cartes_engagement|enregistrer_carte_engagement|saisir_carte_engagement/.test(m) && /does not exist|could not find|schema cache/i.test(m)) {
    return "indisponible";
  }
  return CODES_CARTE.find((c) => m.includes(c)) ?? "echec";
}
