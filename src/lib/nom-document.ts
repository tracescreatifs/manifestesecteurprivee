/*
  Nom du document (prompt 10, D135) : configurable dans Réglages, onglet Manifeste (nom court, genre, titre complet,
  sous-titre). Jamais écrit en dur dans l'interface : chaque texte visible passe par ces fonctions, avec le bon accord
  (« la Déclaration d'Abu Dhabi », « de la Déclaration », « à la Déclaration », « cette Déclaration », « présentée »).
  Sans la migration 0012, le document garde son nom d'origine, « le Manifeste ».
*/

export type NomDocument = {
  /* Nom court : « Déclaration d'Abu Dhabi » */
  court: string;
  feminin: boolean;
  /* Titre complet : « Déclaration d'Abu Dhabi des CEO » */
  titre: string;
  sousTitre: string;
};

export const NOM_PAR_DEFAUT: NomDocument = {
  court: "Manifeste",
  feminin: false,
  titre: "Manifeste du secteur privé sénégalais de l'eau et de l'assainissement",
  sousTitre: "",
};

/* Lu sur la ligne du document (colonnes de 0012, titre et sous-titre existants) */
export function nomDocument(
  m: { nom_document?: string | null; nom_document_feminin?: boolean | null; titre?: string | null; sous_titre?: string | null } | null | undefined,
): NomDocument {
  const court = m?.nom_document?.trim();
  if (!court) return NOM_PAR_DEFAUT;
  return {
    court,
    feminin: Boolean(m?.nom_document_feminin),
    titre: m?.titre?.trim() || court,
    sousTitre: m?.sous_titre?.trim() ?? "",
  };
}

/* Élision devant une voyelle (le h n'est pas élidé d'office : « le Hackathon ») */
const elide = (n: NomDocument) => /^[aeiouyàâäéèêëîïôöûüÿœæ]/i.test(n.court);

/* « la Déclaration d'Abu Dhabi », « le Manifeste », « l'Appel » */
export function leNom(n: NomDocument): string {
  return elide(n) ? `l'${n.court}` : `${n.feminin ? "la" : "le"} ${n.court}`;
}

/* En début de phrase : « La Déclaration d'Abu Dhabi » */
export function LeNom(n: NomDocument): string {
  const s = leNom(n);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* « de la Déclaration », « du Manifeste », « de l'Appel » */
export function duNom(n: NomDocument): string {
  return elide(n) ? `de l'${n.court}` : n.feminin ? `de la ${n.court}` : `du ${n.court}`;
}

/* « à la Déclaration », « au Manifeste », « à l'Appel » */
export function auNom(n: NomDocument): string {
  return elide(n) ? `à l'${n.court}` : n.feminin ? `à la ${n.court}` : `au ${n.court}`;
}

/* « cette Déclaration », « ce Manifeste », « cet Appel » */
export function ceNom(n: NomDocument): string {
  return `${n.feminin ? "cette" : elide(n) ? "cet" : "ce"} ${n.court}`;
}

/* Pronom complément : « signez-la », « signez-le » */
export function pronom(n: NomDocument): "la" | "le" {
  return n.feminin ? "la" : "le";
}

/* Accord d'un participe ou d'un adjectif : « présentée », « présenté » */
export function accord(n: NomDocument, mot: string): string {
  return n.feminin ? `${mot}e` : mot;
}

/* Titre complet avec son article : « la Déclaration d'Abu Dhabi des CEO », « le Manifeste du secteur privé… » */
export function leTitre(n: NomDocument): string {
  return leNom({ ...n, court: n.titre });
}

/* Nom de fichier sûr : « Declaration-d-Abu-Dhabi-document-final.pdf » */
export function nomDeFichier(n: NomDocument, suffixe: string): string {
  const base = n.court
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${base || "document"}-${suffixe}`;
}
