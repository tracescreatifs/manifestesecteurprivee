import "server-only";

import { PDFDocument, rgb, type PDFEmbeddedPage, type PDFFont, type PDFPage, type RGB } from "pdf-lib";

import { formaterDateHeureLongue } from "@/lib/dates";
import { duNom, type NomDocument } from "@/lib/nom-document";
import { cheminFond, COULEURS_PAR_DEFAUT, couleurEnRvb, FILET_DOC, GRIS_DOC, INTERLIGNE, PT_EN_MM, TEXTE_DOC, ZONE_PAR_DEFAUT, type DonneesPdf } from "@/lib/pdf/modele";
import { couper, lisible, nouveauDocument, type Polices } from "@/lib/pdf/pages-signatures-pdf";
import { creerClientAdmin } from "@/lib/supabase/admin";

import { detailsEngagement, ENGAGEMENTS, LIBELLES_CARTE, type Carte } from "./modele";

/*
  Carte d'engagement en PDF (prompt 11) : une page A4 par entreprise, sur la page de fond des signatures
  (en-tête et pied du document officiel, prompt 10), avec les couleurs et les polices des pages de signatures.
  Sans PDF officiel (mode Word), la page est blanche avec le filet du document. Produite à la demande à partir de la
  carte enregistrée : la date imprimée est celle de l'enregistrement, jamais celle du téléchargement.
*/

export type CartePourPdf = {
  carte: Carte;
  entreprise: string;
  /* Référence de la signature (MSP-2026-0001), ou null si la signature n'est plus active */
  reference: string | null;
  enregistreeLe: string;
};

const MM = 1 / PT_EN_MM;
const A4 = { largeurMm: 210, hauteurMm: 297 };
const couleur = (hex: string): RGB => rgb(...couleurEnRvb(hex));
const TEXTE = couleur(TEXTE_DOC);
const GRIS = couleur(GRIS_DOC);
const FILET = couleur(FILET_DOC);

/* Page de fond de la version au format PDF (bucket privé imports, clé secrète) ; null en mode Word ou si absente */
export async function lireFond(pdf: DonneesPdf | null): Promise<Uint8Array | null> {
  if (!pdf) return null;
  const { data } = await creerClientAdmin().storage.from("imports").download(cheminFond(pdf.fond.dossier));
  return data ? new Uint8Array(await data.arrayBuffer()) : null;
}

type Contexte = {
  page: PDFPage;
  polices: Polices;
  principale: RGB;
  accent: RGB;
  titreSerif: boolean;
  x: number;
  largeur: number;
  haut: number;
  bas: number;
};

/*
  Mise en page à une échelle donnée : renvoie la hauteur utilisée et si un texte serait coupé ; dessine seulement si dessiner vaut vrai.
  La page se mesure d'abord, puis l'échelle se réduit (jusqu'à 70 %) si des précisions longues ne tiennent pas.
*/
function mettreEnPage(c: Contexte, e: CartePourPdf, nom: NomDocument, echelle: number, dessiner: boolean): { hauteur: number; tronque: boolean } {
  const { page, polices } = c;
  const t = (n: number) => n * echelle;
  let y = c.haut;
  let tronque = false;
  const ecrire = (texte: string, police: PDFFont, taille: number, couleurTexte: RGB, x: number, largeur: number, maxLignes = 20) => {
    const lignes = couper(texte, police, taille, largeur, maxLignes);
    /* Texte coupé par « … » : l'échelle se réduit avant d'en arriver là */
    if (lignes.length === maxLignes && couper(texte, police, taille, largeur, maxLignes + 1).length > maxLignes) tronque = true;
    for (const l of lignes) {
      y -= taille * INTERLIGNE;
      if (dessiner) page.drawText(l, { x, y: y + taille * 0.24, size: taille, font: police, color: couleurTexte });
    }
    return lignes.length;
  };

  /* Titre, document de rattachement, filet doré */
  const policeTitre = c.titreSerif ? polices.serif : polices.gras;
  ecrire(LIBELLES_CARTE.titre, policeTitre, t(20), c.principale, c.x, c.largeur, 1);
  y -= t(2);
  ecrire(`Annexe 2 ${duNom(nom)}`, polices.italique, t(10), GRIS, c.x, c.largeur, 2);
  y -= t(6);
  if (dessiner) page.drawLine({ start: { x: c.x, y }, end: { x: c.x + c.largeur, y }, thickness: 1.1, color: c.accent });
  y -= t(10);

  /* Identité : libellé à gauche, valeur à droite */
  const colLibelle = 42 * MM;
  const identite: [string, string][] = [
    [LIBELLES_CARTE.entreprise, e.entreprise],
    [LIBELLES_CARTE.secteur, e.carte.secteur ?? "Non renseigné"],
    [LIBELLES_CARTE.representant, e.carte.representant],
    [LIBELLES_CARTE.representant_fonction, e.carte.representant_fonction],
  ];
  for (const [libelle, valeur] of identite) {
    const yAvant = y;
    ecrire(libelle, polices.sans, t(9), GRIS, c.x, colLibelle - 4, 2);
    const yLibelle = y;
    y = yAvant;
    ecrire(valeur, libelle === LIBELLES_CARTE.entreprise ? polices.gras : polices.sans, t(10), TEXTE, c.x + colLibelle, c.largeur - colLibelle, 3);
    y = Math.min(y, yLibelle) - t(2.5);
  }
  y -= t(6);
  if (dessiner) page.drawLine({ start: { x: c.x, y }, end: { x: c.x + c.largeur, y }, thickness: 0.6, color: c.principale });
  y -= t(6);

  /* Phrase d'engagement de l'annexe 2, puis les dix engagements : case cochée ou vide, numéro, libellé, puis les précisions sous les cases cochées */
  ecrire(LIBELLES_CARTE.engagement, polices.sans, t(10), TEXTE, c.x, c.largeur, 3);
  y -= t(5);
  const retrait = 19 * MM;
  ENGAGEMENTS.forEach((cle, i) => {
    const coche = e.carte[cle];
    const taille = t(9.5);
    const yCase = y - taille * INTERLIGNE + taille * 0.1;
    const cote = taille * 0.95;
    if (dessiner) {
      page.drawRectangle({
        x: c.x,
        y: yCase,
        width: cote,
        height: cote,
        borderColor: coche ? c.principale : GRIS,
        borderWidth: 0.8,
        color: coche ? c.principale : undefined,
      });
      if (coche) {
        page.drawLine({ start: { x: c.x + cote * 0.22, y: yCase + cote * 0.52 }, end: { x: c.x + cote * 0.42, y: yCase + cote * 0.3 }, thickness: 1.1, color: rgb(1, 1, 1) });
        page.drawLine({ start: { x: c.x + cote * 0.42, y: yCase + cote * 0.3 }, end: { x: c.x + cote * 0.8, y: yCase + cote * 0.74 }, thickness: 1.1, color: rgb(1, 1, 1) });
      }
      page.drawText(lisible(`${i + 1}.`, polices.sans), { x: c.x + cote + 2.4 * MM, y: y - taille * INTERLIGNE + taille * 0.24, size: taille, font: polices.sans, color: GRIS });
    }
    ecrire(LIBELLES_CARTE[cle], coche ? polices.gras : polices.sans, taille, coche ? TEXTE : GRIS, c.x + retrait * 0.62, c.largeur - retrait * 0.62, 3);
    if (coche) {
      for (const d of detailsEngagement(e.carte, cle)) ecrire(d, polices.sans, t(9), c.principale, c.x + retrait * 0.62, c.largeur - retrait * 0.62, 8);
    }
    y -= t(3.2);
  });

  /* Attentes */
  y -= t(4);
  if (dessiner) page.drawLine({ start: { x: c.x, y }, end: { x: c.x + c.largeur, y }, thickness: 0.5, color: FILET });
  y -= t(6);
  ecrire(LIBELLES_CARTE.attentes, polices.gras, t(9.5), TEXTE, c.x, c.largeur, 2);
  y -= t(1.5);
  ecrire(e.carte.attentes ?? "Non renseigné", e.carte.attentes ? polices.sans : polices.italique, t(9.5), e.carte.attentes ? TEXTE : GRIS, c.x, c.largeur, 10);

  /* Date, rattachement à la signature, mention indicative */
  y -= t(10);
  ecrire(`Enregistrée le ${formaterDateHeureLongue(e.enregistreeLe)} (heure de Dakar).`, polices.sans, t(9), TEXTE, c.x, c.largeur, 2);
  ecrire(
    e.reference ? `Carte rattachée à la signature ${e.reference} ${duNom(nom)}.` : `Carte rattachée à une signature ${duNom(nom)} qui n'est plus active.`,
    polices.italique,
    t(9),
    GRIS,
    c.x,
    c.largeur,
    2,
  );
  ecrire("Montants et nombres indicatifs, déclarés par l'entreprise.", polices.italique, t(9), GRIS, c.x, c.largeur, 2);
  return { hauteur: c.haut - y, tronque };
}

/* Échelle retenue pour une carte : 1, réduite par pas de 5 % (jusqu'à 70 %) tant que le texte déborde ou serait coupé */
function choisirEchelle(c: Contexte, e: CartePourPdf, nom: NomDocument): { echelle: number; tient: boolean } {
  const disponible = c.haut - c.bas;
  let echelle = 1;
  for (;;) {
    const m = mettreEnPage(c, e, nom, echelle, false);
    const tient = m.hauteur <= disponible && !m.tronque;
    if (tient || echelle <= 0.7 + 1e-9) return { echelle, tient };
    echelle -= 0.05;
  }
}

function contexteCarte(page: PDFPage, polices: Polices, fond: PDFEmbeddedPage | null, pdf: DonneesPdf | null): Contexte {
  const { width: L, height: H } = page.getSize();
  const zone = pdf?.zone ?? ZONE_PAR_DEFAUT;
  const couleurs = pdf?.couleurs ?? COULEURS_PAR_DEFAUT;
  const principale = couleur(couleurs.principale);
  const accent = couleur(couleurs.accent);
  return {
    page,
    polices,
    principale,
    accent,
    titreSerif: pdf?.titreSerif ?? true,
    x: zone.margeMm * MM,
    largeur: L - 2 * zone.margeMm * MM,
    haut: H - (fond ? zone.hautMm : 26) * MM,
    bas: (fond ? zone.basMm : 20) * MM,
  };
}

function dessinerCarte(
  page: PDFPage,
  polices: Polices,
  fond: PDFEmbeddedPage | null,
  pdf: DonneesPdf | null,
  nom: NomDocument,
  e: CartePourPdf,
) {
  const { width: L, height: H } = page.getSize();
  if (fond) page.drawPage(fond, { x: 0, y: 0, width: L, height: H });
  const c = contexteCarte(page, polices, fond, pdf);
  if (!fond) {
    /* Mode Word : filet doré en tête de page, comme le document */
    page.drawLine({ start: { x: c.x, y: H - 18 * MM }, end: { x: L - c.x, y: H - 18 * MM }, thickness: 1.1, color: c.accent });
  }
  mettreEnPage(c, e, nom, choisirEchelle(c, e, nom).echelle, true);
}

/* Mesure sans dessiner : échelle retenue pour chaque carte et si elle tient entière sur sa page (tests, prompt 11.2) */
export async function mesurerCartes(
  cartes: CartePourPdf[],
  options: { pdf: DonneesPdf | null; avecFond: boolean; nom: NomDocument },
): Promise<{ echelle: number; tient: boolean }[]> {
  const { doc, polices } = await nouveauDocument("Mesure");
  const avecFond = options.avecFond && options.pdf !== null;
  const largeur = (avecFond && options.pdf ? options.pdf.fond.largeurMm : A4.largeurMm) * MM;
  const hauteur = (avecFond && options.pdf ? options.pdf.fond.hauteurMm : A4.hauteurMm) * MM;
  const page = doc.addPage([largeur, hauteur]);
  /* Seule la présence du fond compte pour la zone de texte : un objet vide en tient lieu */
  const fond = avecFond ? ({} as PDFEmbeddedPage) : null;
  const c = contexteCarte(page, polices, fond, avecFond ? options.pdf : null);
  return cartes.map((e) => choisirEchelle(c, e, options.nom));
}

/* Un PDF : une page par carte, dans l'ordre donné (ordre de l'annexe pour l'export de toutes les cartes) */
export async function produireCartesPdf(cartes: CartePourPdf[], options: { pdf: DonneesPdf | null; fond: Uint8Array | null; nom: NomDocument }): Promise<Uint8Array> {
  const titre = cartes.length === 1 ? `${LIBELLES_CARTE.titre} : ${cartes[0].entreprise}` : `${LIBELLES_CARTE.titre}s`;
  const { doc, polices } = await nouveauDocument(titre);
  let fond: PDFEmbeddedPage | null = null;
  if (options.fond && options.pdf) {
    try {
      const source = await PDFDocument.load(options.fond);
      [fond] = await doc.embedPages([source.getPage(0)]);
    } catch {
      fond = null;
    }
  }
  const largeur = (fond && options.pdf ? options.pdf.fond.largeurMm : A4.largeurMm) * MM;
  const hauteur = (fond && options.pdf ? options.pdf.fond.hauteurMm : A4.hauteurMm) * MM;
  for (const e of cartes) {
    const page = doc.addPage([largeur, hauteur]);
    dessinerCarte(page, polices, fond, fond ? options.pdf : null, options.nom, e);
  }
  return doc.save();
}
