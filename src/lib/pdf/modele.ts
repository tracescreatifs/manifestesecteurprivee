/*
  Mode PDF (prompt 10, D136 à D141) : le document officiel est déposé en PDF, ses pages fixes sont reprises telles
  quelles, et seules les pages de signatures sont produites par la plateforme, dans la charte du document, à la place
  de la page de signatures du PDF. Module pur, partagé par le navigateur (aperçu admin, lecture CEO) et le serveur
  (document assemblé avec pdf-lib) : la même géométrie, en millimètres, donne le même rendu à l'écran et dans le PDF.
*/

export type PositionNumero = "gauche" | "centre" | "droite";
export type StyleNumero = "n" | "page-n";

export type Numerotation = {
  position: PositionNumero;
  /* Distance entre le bas de la page et la ligne de base du numéro */
  basMm: number;
  /* Taille en points */
  taille: number;
  couleur: string;
  style: StyleNumero;
  /* Première page numérotée (la couverture ne l'est souvent pas) */
  debut: number;
};

/* Zone libre de la page de fond, entre l'en-tête et le pied de page */
export type ZoneFond = { hautMm: number; basMm: number; margeMm: number };

export type CouleursDocument = { principale: string; accent: string };

/* Données d'une version au format PDF (colonne manifeste_versions.pdf, migration 0012) */
export type DonneesPdf = {
  /* Dossier du dépôt dans le bucket privé imports : « pdf/<identifiant> » */
  dossier: string;
  /* Nom du fichier déposé, pour l'historique */
  fichier: string;
  nombrePages: number;
  largeurMm: number;
  hauteurMm: number;
  /* Page de signatures du PDF officiel, remplacée par les pages produites par la plateforme */
  pageSignatures: number;
  /* Largeurs des images des pages, en pixels (deux tailles) */
  largeurs: number[];
  /* Format des images : WebP, ou JPEG si le navigateur de l'admin ne sait pas produire de WebP */
  image: "webp" | "jpg";
  /* Texte de chaque page (« Version texte » de la lecture, accessibilité) */
  textes: string[];
  /* Pages dont le pied de page porte déjà un numéro imprimé */
  numerosDetectes: number[];
  /* Polices relevées dans le PDF, pour information */
  polices: string[];
  /* Page de fond des signatures : PDF d'une page (en-tête et pied seulement), déposé à part */
  fond: { dossier: string; largeurMm: number; hauteurMm: number; image: "webp" | "jpg" };
  zone: ZoneFond;
  couleurs: CouleursDocument;
  /* Titre « Les signataires » avec empattements (comme Georgia) ou sans (comme Calibri) */
  titreSerif: boolean;
  numerotation: Numerotation | null;
};

/* Largeurs des images produites dans le navigateur de l'admin : téléphone, puis écran large et zoom */
export const LARGEURS_IMAGES = [900, 1800] as const;
export const TAILLE_MAX_PDF = 25 * 1024 * 1024;
export const TAILLE_MAX_FOND = 5 * 1024 * 1024;
export const PAGES_MAX = 200;

export const COULEURS_PAR_DEFAUT: CouleursDocument = { principale: "#0E4B3A", accent: "#C2A14D" };
export const ZONE_PAR_DEFAUT: ZoneFond = { hautMm: 45, basMm: 32, margeMm: 20 };
export const TEXTE_DOC = "#1E2622";
export const GRIS_DOC = "#6A736E";
export const FILET_DOC = "#D9D3C2";

/* Chemins dans le bucket imports */
export const cheminDocument = (dossier: string) => `${dossier}/document.pdf`;
export const cheminAnalyse = (dossier: string) => `${dossier}/analyse.json`;
export const cheminImagePage = (dossier: string, page: number, largeur: number, image: "webp" | "jpg") =>
  `${dossier}/pages/${page}-${largeur}.${image}`;
export const cheminFond = (dossier: string) => `${dossier}/fond.pdf`;
export const cheminFondJson = (dossier: string) => `${dossier}/fond.json`;
export const cheminImageFond = (dossier: string, largeur: number, image: "webp" | "jpg") => `${dossier}/fond-${largeur}.${image}`;
export const RE_DOSSIER = /^pdf\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/* ----- Ordre des pages du document assemblé ----- */

export type PartiePdf = "complet" | "texte" | "annexe";

export type EntreePage =
  | { sorte: "pdf"; page: number; numero: number }
  | { sorte: "signatures"; index: number; numero: number };

/*
  Document complet : pages du PDF avant la page de signatures, pages de signatures, pages du PDF après.
  « numero » est toujours le numéro dans le document complet : le texte seul et l'annexe seule gardent la
  numérotation du document complet (l'annexe seule s'insère derrière les pages qui la précèdent).
*/
export function pagesDuDocument(
  pdf: Pick<DonneesPdf, "nombrePages" | "pageSignatures">,
  pagesSignatures: number,
  partie: PartiePdf = "complet",
): EntreePage[] {
  const p = pdf.pageSignatures;
  const entrees: EntreePage[] = [];
  for (let n = 1; n < p; n++) entrees.push({ sorte: "pdf", page: n, numero: n });
  for (let i = 0; i < pagesSignatures; i++) entrees.push({ sorte: "signatures", index: i, numero: p + i });
  for (let n = p + 1; n <= pdf.nombrePages; n++) entrees.push({ sorte: "pdf", page: n, numero: n - 1 + pagesSignatures });
  if (partie === "texte") return entrees.filter((e) => e.sorte === "pdf");
  if (partie === "annexe") return entrees.filter((e) => e.sorte === "signatures");
  return entrees;
}

/* Texte du numéro de page, ou null si la page n'est pas numérotée */
export function texteNumero(numero: number, numerotation: Numerotation | null): string | null {
  if (!numerotation || numero < numerotation.debut) return null;
  return numerotation.style === "page-n" ? `Page ${numero}` : String(numero);
}

/* ----- Géométrie des pages de signatures (millimètres, origine en haut à gauche) ----- */

export const PT_EN_MM = 25.4 / 72;

/* Colonnes : N°, Entreprise, Maillon de la chaîne, Nom et fonction du signataire, Signature (la plus large) */
export const COLONNES_SIGNATURES = ["N°", "Entreprise", "Maillon de la chaîne", "Nom et fonction du signataire", "Signature"] as const;
const PARTS_COLONNES = [0.06, 0.22, 0.15, 0.25, 0.32];

/* Tailles en points */
export const TAILLES = { titre: 20, phrase: 10, entete: 6.5, cellule: 8.5, fonction: 7.5, mention: 8.5 };
export const INTERLIGNE = 1.22;

const HAUTEUR_ENTETE_MM = 8;
const ECART_TITRE_MM = 3;
const ECART_TABLEAU_MM = 7;
/* Caractères par ligne de la phrase, estimés pour Carlito 10 pt sur la largeur utile (même calcul partout) */
const CARACTERES_PAR_MM = 0.56;

export type Colonne = { x: number; largeur: number };

export type DispositionSignatures = {
  largeurMm: number;
  hauteurMm: number;
  x: number;
  largeur: number;
  colonnes: Colonne[];
  hauteurEntete: number;
  hauteurLigne: number;
  /* Première page : titre et phrase */
  titre: { y: number; taille: number };
  phrase: { y: number; taille: number; lignes: number } | null;
  filet: { y: number; largeur: number };
  /* Haut du tableau : première page, puis pages suivantes */
  hautPremiere: number;
  hautSuivantes: number;
};

/* Nombre de lignes réservées à la phrase (estimation identique à l'écran et dans le PDF, trois au plus) */
export function lignesPhrase(phrase: string, largeurMm: number): number {
  const t = phrase.trim();
  if (!t) return 0;
  return Math.min(3, Math.max(1, Math.ceil(t.length / (largeurMm * CARACTERES_PAR_MM))));
}

export function dispositionSignatures(
  pdf: { fond: { largeurMm: number; hauteurMm: number }; zone: ZoneFond },
  parPage: number,
  phrase: string,
): DispositionSignatures {
  const { largeurMm, hauteurMm } = pdf.fond;
  const { hautMm, basMm, margeMm } = pdf.zone;
  const x = margeMm;
  const largeur = largeurMm - 2 * margeMm;
  let cumul = x;
  const colonnes = PARTS_COLONNES.map((part) => {
    const c = { x: cumul, largeur: largeur * part };
    cumul += c.largeur;
    return c;
  });

  const tailleTitre = TAILLES.titre * PT_EN_MM;
  const yTitre = hautMm;
  let y = yTitre + tailleTitre * INTERLIGNE + ECART_TITRE_MM;
  const nbLignes = lignesPhrase(phrase, largeur);
  const phraseBloc = nbLignes ? { y, taille: TAILLES.phrase, lignes: nbLignes } : null;
  if (nbLignes) y += nbLignes * TAILLES.phrase * PT_EN_MM * INTERLIGNE + ECART_TITRE_MM;
  const filet = { y, largeur: Math.min(30, largeur) };
  const hautPremiere = y + ECART_TABLEAU_MM;

  /* Même hauteur de ligne sur toutes les pages : celle que permet la première page */
  const disponible = hauteurMm - basMm - hautPremiere - HAUTEUR_ENTETE_MM;
  const hauteurLigne = Math.max(6, disponible / Math.max(1, parPage));

  return {
    largeurMm,
    hauteurMm,
    x,
    largeur,
    colonnes,
    hauteurEntete: HAUTEUR_ENTETE_MM,
    hauteurLigne,
    titre: { y: yTitre, taille: TAILLES.titre },
    phrase: phraseBloc,
    filet,
    hautPremiere,
    hautSuivantes: hautMm,
  };
}

/* Taille du texte des cellules : plus petite quand les lignes sont serrées (15 par page) */
export function tailleCellule(d: DispositionSignatures): { cellule: number; fonction: number } {
  const facteur = Math.min(1, d.hauteurLigne / 14);
  return { cellule: Math.max(6.5, TAILLES.cellule * Math.max(0.8, facteur)), fonction: Math.max(6, TAILLES.fonction * Math.max(0.8, facteur)) };
}

/* Position horizontale d'un numéro de page (millimètres depuis la gauche, et ancrage du texte) */
export function placementNumero(n: Numerotation, largeurMm: number, margeMm: number): { x: number; ancre: "start" | "middle" | "end" } {
  if (n.position === "gauche") return { x: margeMm, ancre: "start" };
  if (n.position === "droite") return { x: largeurMm - margeMm, ancre: "end" };
  return { x: largeurMm / 2, ancre: "middle" };
}

/* Couleur hexadécimale « #RRGGBB » valide */
export const RE_COULEUR = /^#[0-9A-Fa-f]{6}$/;

export function couleurEnRvb(hex: string): [number, number, number] {
  const v = RE_COULEUR.test(hex) ? hex.slice(1) : "000000";
  return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255) as [number, number, number];
}

/*
  Ce que le navigateur reçoit pour afficher le document (lecture CEO, aperçus admin) : jamais les chemins du stockage
  ni le nom du fichier déposé. Les images passent par des routes qui contrôlent l'accès.
*/
export type VuePdf = Omit<DonneesPdf, "dossier" | "fichier" | "polices" | "fond"> & {
  fond: { largeurMm: number; hauteurMm: number };
};

export function vuePdf(pdf: DonneesPdf): VuePdf {
  return {
    nombrePages: pdf.nombrePages,
    largeurMm: pdf.largeurMm,
    hauteurMm: pdf.hauteurMm,
    pageSignatures: pdf.pageSignatures,
    largeurs: pdf.largeurs,
    image: pdf.image,
    textes: pdf.textes,
    numerosDetectes: pdf.numerosDetectes,
    fond: { largeurMm: pdf.fond.largeurMm, hauteurMm: pdf.fond.hauteurMm },
    zone: pdf.zone,
    couleurs: pdf.couleurs,
    titreSerif: pdf.titreSerif,
    numerotation: pdf.numerotation,
  };
}
