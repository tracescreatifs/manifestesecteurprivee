import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import fontkit from "@pdf-lib/fontkit";
import { LineCapStyle, PDFDocument, rgb, type PDFEmbeddedPage, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";

import { traceSure } from "@/components/document/signature";
import type { LigneAnnexeA4 } from "@/lib/signature/annexe";

import {
  COLONNES_SIGNATURES,
  couleurEnRvb,
  FILET_DOC,
  GRIS_DOC,
  INTERLIGNE,
  placementNumero,
  PT_EN_MM,
  TAILLES,
  tailleCellule,
  TEXTE_DOC,
  texteNumero,
  type DispositionSignatures,
  type DonneesPdf,
} from "./modele";

/*
  Pages de signatures en PDF (prompt 10) : chaque page reprend la page de fond (en-tête et pied du document officiel,
  intégrée telle quelle en vectoriel) et y place le tableau des signataires, avec la géométrie de modele.ts.
  Tracés en vectoriel ({vb, d[]}), signatures manuscrites prises en photo sur place en image JPEG.
  Polices : Gelasio (équivalent libre de Georgia) et Carlito (équivalent libre de Calibri, mêmes chasses).
*/

const POLICES = join(process.cwd(), "src/assets/polices");
const MM = 1 / PT_EN_MM;

export type Polices = { serif: PDFFont; sans: PDFFont; gras: PDFFont; italique: PDFFont };

export async function integrerPolices(doc: PDFDocument): Promise<Polices> {
  doc.registerFontkit(fontkit);
  const [serif, sans, gras, italique] = await Promise.all(
    ["Gelasio-Regular", "Carlito-Regular", "Carlito-Bold", "Carlito-Italic"].map(async (nom) =>
      doc.embedFont(await readFile(join(POLICES, `${nom}-latin.ttf`)), { subset: true }),
    ),
  );
  return { serif, sans, gras, italique };
}

const couleur = (hex: string): RGB => rgb(...couleurEnRvb(hex));
const TEXTE = couleur(TEXTE_DOC);
const GRIS = couleur(GRIS_DOC);
const FILET = couleur(FILET_DOC);
const ENCRE = rgb(0x14 / 255, 0x21 / 255, 0x2b / 255);

/* Les caractères absents des polices sont remplacés : un nom rare ne fait jamais échouer le document */
export function lisible(texte: string, police: PDFFont): string {
  const jeu = new Set(police.getCharacterSet());
  return Array.from(texte.normalize("NFC"))
    .map((c) => (jeu.has(c.codePointAt(0) ?? 0) ? c : c.normalize("NFD").replace(/[̀-ͯ]/g, "") || "?"))
    .join("");
}

/* Lignes qui tiennent dans la largeur ; au-delà de maxLignes, la dernière se termine par « … » */
export function couper(texte: string, police: PDFFont, taille: number, largeur: number, maxLignes: number): string[] {
  const mots = lisible(texte, police).split(/\s+/).filter(Boolean);
  const sortie: string[] = [];
  let courante = "";
  const large = (t: string) => police.widthOfTextAtSize(t, taille) > largeur;
  for (const mot of mots) {
    const essai = courante ? `${courante} ${mot}` : mot;
    if (!large(essai)) courante = essai;
    else if (!courante) {
      /* Mot plus long que la colonne : coupé à la lettre */
      let morceau = "";
      for (const c of mot) {
        if (large(morceau + c) && morceau) {
          sortie.push(morceau);
          morceau = c;
        } else morceau += c;
      }
      courante = morceau;
    } else {
      sortie.push(courante);
      courante = mot;
    }
  }
  if (courante) sortie.push(courante);
  if (sortie.length <= maxLignes) return sortie;
  const gardees = sortie.slice(0, Math.max(1, maxLignes));
  let derniere = gardees[gardees.length - 1];
  while (derniere && large(`${derniere}…`)) derniere = derniere.slice(0, -1);
  gardees[gardees.length - 1] = `${derniere.trimEnd()}…`;
  return gardees;
}

/* Texte espacé lettre par lettre (en-têtes de colonnes, comme à l'écran) */
function texteEspace(page: PDFPage, texte: string, x: number, y: number, taille: number, police: PDFFont, c: RGB, espacement: number) {
  let curseur = x;
  for (const lettre of lisible(texte, police)) {
    page.drawText(lettre, { x: curseur, y, size: taille, font: police, color: c });
    curseur += police.widthOfTextAtSize(lettre, taille) + espacement;
  }
}

/* En-têtes de colonnes : coupure aux espaces, en tenant compte de l'espacement des lettres */
function couperEspace(texte: string, police: PDFFont, taille: number, largeur: number, espacement: number): string[] {
  const mesure = (t: string) => police.widthOfTextAtSize(t, taille) + espacement * Math.max(0, t.length - 1);
  const sortie: string[] = [];
  let courante = "";
  for (const mot of texte.split(" ")) {
    const essai = courante ? `${courante} ${mot}` : mot;
    if (mesure(essai) <= largeur || !courante) courante = essai;
    else {
      sortie.push(courante);
      courante = mot;
    }
  }
  if (courante) sortie.push(courante);
  return sortie;
}

export type RessourcesSignatures = {
  fond: PDFEmbeddedPage;
  polices: Polices;
  /* Photos des signatures manuscrites (sur place), par clé de ligne */
  images: Map<string, PDFImage>;
};

/*
  Dessine une page de signatures sur une page déjà créée au format de la page de fond.
  premiere : titre « Les signataires » et phrase ; premierNumero : numéro de la première ligne ;
  mention : annexe réduite (D134), sur une ligne libre de la dernière page.
*/
export function dessinerPageSignatures(
  page: PDFPage,
  r: RessourcesSignatures,
  pdf: DonneesPdf,
  d: DispositionSignatures,
  options: {
    lignes: (LigneAnnexeA4 | null)[];
    premierNumero: number;
    premiere: boolean;
    phrase: string;
    parPage: number;
    mention?: string | null;
  },
) {
  const { height: H } = page.getSize();
  const Y = (mm: number) => H - mm * MM;
  const X = (mm: number) => mm * MM;
  const { polices } = r;
  const principale = couleur(pdf.couleurs.principale);
  const accent = couleur(pdf.couleurs.accent);
  page.drawPage(r.fond, { x: 0, y: 0, width: page.getWidth(), height: H });

  if (options.premiere) {
    const policeTitre = pdf.titreSerif ? polices.serif : polices.gras;
    const t = d.titre.taille;
    page.drawText(lisible("Les signataires", policeTitre), {
      x: X(d.x),
      y: Y(d.titre.y) - policeTitre.heightAtSize(t, { descender: false }),
      size: t,
      font: policeTitre,
      color: principale,
    });
    if (d.phrase && options.phrase.trim()) {
      const p = d.phrase;
      const lignesPhrase = couper(options.phrase.trim(), polices.italique, p.taille, X(d.largeur), p.lignes);
      lignesPhrase.forEach((l, i) => {
        page.drawText(l, {
          x: X(d.x),
          y: Y(p.y) - polices.italique.heightAtSize(p.taille, { descender: false }) - i * p.taille * INTERLIGNE,
          size: p.taille,
          font: polices.italique,
          color: GRIS,
        });
      });
    }
    page.drawLine({ start: { x: X(d.x), y: Y(d.filet.y) }, end: { x: X(d.x + d.filet.largeur), y: Y(d.filet.y) }, thickness: 1.1, color: accent });
  }

  const haut = options.premiere ? d.hautPremiere : d.hautSuivantes;
  const droite = d.x + d.largeur;
  const tailles = tailleCellule(d);
  const pad = 1.6;

  /* En-tête du tableau : filet de la couleur principale au-dessus, libellés en petites capitales espacées */
  page.drawLine({ start: { x: X(d.x), y: Y(haut) }, end: { x: X(droite), y: Y(haut) }, thickness: 0.9, color: principale });
  COLONNES_SIGNATURES.forEach((libelle, i) => {
    const c = d.colonnes[i];
    const taille = TAILLES.entete;
    const lignesLibelle = couperEspace(libelle.toUpperCase(), polices.gras, taille, X(c.largeur - 2 * pad), taille * 0.1);
    lignesLibelle.forEach((l, k) => {
      const yBase = Y(haut + d.hauteurEntete) + pad * MM * 0.6 + (lignesLibelle.length - 1 - k) * taille * INTERLIGNE;
      texteEspace(page, l, X(c.x + pad), yBase, taille, polices.gras, GRIS, taille * 0.1);
    });
  });
  const hautLignes = haut + d.hauteurEntete;
  page.drawLine({ start: { x: X(d.x), y: Y(hautLignes) }, end: { x: X(droite), y: Y(hautLignes) }, thickness: 0.6, color: principale });

  const avecMention = Boolean(options.mention) && options.lignes.length < options.parPage;
  const nombreLignes = options.lignes.length + (avecMention ? 1 : 0);
  const bas = hautLignes + nombreLignes * d.hauteurLigne;

  /* Filets : sous chaque ligne, et entre les colonnes (sur les lignes réellement présentes) */
  for (let k = 1; k <= nombreLignes; k++) {
    const y = Y(hautLignes + k * d.hauteurLigne);
    page.drawLine({ start: { x: X(d.x), y }, end: { x: X(droite), y }, thickness: 0.5, color: FILET });
  }
  if (options.lignes.length) {
    const basColonnes = hautLignes + options.lignes.length * d.hauteurLigne;
    [d.x, ...d.colonnes.map((c) => c.x + c.largeur)].forEach((x) => {
      page.drawLine({ start: { x: X(x), y: Y(haut) }, end: { x: X(x), y: Y(basColonnes) }, thickness: 0.5, color: FILET });
    });
  }

  const ligneTexte = (taille: number) => taille * INTERLIGNE;
  /* Bloc de lignes centré verticalement dans la cellule */
  const blocCentre = (yHautMm: number, lignes: { texte: string; police: PDFFont; taille: number; c: RGB }[], xMm: number) => {
    const hauteur = lignes.reduce((s, l) => s + ligneTexte(l.taille), 0);
    let curseur = Y(yHautMm) - (d.hauteurLigne * MM - hauteur) / 2;
    for (const l of lignes) {
      curseur -= ligneTexte(l.taille);
      page.drawText(l.texte, { x: X(xMm), y: curseur + l.taille * 0.26, size: l.taille, font: l.police, color: l.c });
    }
  };
  const maxLignes = (taille: number, reserve = 0) => Math.max(1, Math.floor((d.hauteurLigne * MM - pad * MM - reserve) / ligneTexte(taille)));

  options.lignes.forEach((l, k) => {
    const y = hautLignes + k * d.hauteurLigne;
    const [cNo, cEnt, cMai, cNom, cSig] = d.colonnes;
    const t = tailles.cellule;
    blocCentre(y, [{ texte: String(options.premierNumero + k), police: polices.sans, taille: t, c: GRIS }], cNo.x + pad);
    if (!l) return;
    blocCentre(
      y,
      couper(l.entreprise, polices.sans, t, X(cEnt.largeur - 2 * pad), maxLignes(t)).map((texte) => ({ texte, police: polices.sans, taille: t, c: TEXTE })),
      cEnt.x + pad,
    );
    blocCentre(
      y,
      couper(l.maillon, polices.sans, t, X(cMai.largeur - 2 * pad), maxLignes(t)).map((texte) => ({ texte, police: polices.sans, taille: t, c: TEXTE })),
      cMai.x + pad,
    );
    const nomComplet = couper(`${l.prenom} ${l.nom}`.trim(), polices.gras, t, X(cNom.largeur - 2 * pad), 2);
    const fonction = couper(l.fonction, polices.sans, tailles.fonction, X(cNom.largeur - 2 * pad), Math.max(1, maxLignes(tailles.fonction, nomComplet.length * ligneTexte(t))));
    blocCentre(
      y,
      [
        ...nomComplet.map((texte) => ({ texte, police: polices.gras, taille: t, c: TEXTE })),
        ...fonction.map((texte) => ({ texte, police: polices.sans, taille: tailles.fonction, c: GRIS })),
      ],
      cNom.x + pad,
    );

    /* Signature : tracé vectoriel, photo prise sur place, ou « Signé » quand elle n'est pas montrée (D75) */
    const boite = { x: cSig.x + 1, y: y + 0.8, l: cSig.largeur - 2, h: d.hauteurLigne - 1.6 };
    if (l.masquee) {
      const taille = t;
      const texte = "Signé";
      const largeur = polices.italique.widthOfTextAtSize(texte, taille);
      page.drawText(texte, {
        x: X(boite.x + boite.l / 2) - largeur / 2,
        y: Y(boite.y + boite.h / 2) - taille * 0.3,
        size: taille,
        font: polices.italique,
        color: GRIS,
      });
      return;
    }
    const trace = l.trace ? traceSure(l.trace) : null;
    if (trace) {
      const [minX, minY, w, h] = trace.vb.split(" ").map(Number);
      const echelle = Math.min(X(boite.l) / w, (boite.h * MM) / h);
      const x0 = X(boite.x) + (X(boite.l) - w * echelle) / 2 - minX * echelle;
      const y0 = Y(boite.y) - (boite.h * MM - h * echelle) / 2 + minY * echelle;
      for (const chemin of trace.d) {
        page.drawSvgPath(chemin, { x: x0, y: y0, scale: echelle, borderColor: ENCRE, borderWidth: 3.2 * echelle, borderLineCap: LineCapStyle.Round });
      }
      return;
    }
    const image = r.images.get(l.cle);
    if (image) {
      const echelle = Math.min(X(boite.l) / image.width, (boite.h * MM) / image.height);
      const w = image.width * echelle;
      const h = image.height * echelle;
      page.drawImage(image, { x: X(boite.x) + (X(boite.l) - w) / 2, y: Y(boite.y) - (boite.h * MM + h) / 2, width: w, height: h });
    }
  });

  if (avecMention && options.mention) {
    const y = hautLignes + options.lignes.length * d.hauteurLigne;
    const taille = TAILLES.mention;
    const texte = lisible(options.mention, polices.italique);
    const largeur = polices.italique.widthOfTextAtSize(texte, taille);
    page.drawText(texte, {
      x: X(d.x + d.largeur / 2) - largeur / 2,
      y: Y(y + d.hauteurLigne / 2) - taille * 0.3,
      size: taille,
      font: polices.italique,
      color: GRIS,
    });
  }
  return bas;
}

/* Numéro de page, à la position et dans le style du pied de page du document */
export function dessinerNumero(page: PDFPage, numero: number, pdf: DonneesPdf, polices: Polices) {
  const texte = texteNumero(numero, pdf.numerotation);
  if (!texte || !pdf.numerotation) return;
  const n = pdf.numerotation;
  const largeurMm = page.getWidth() * PT_EN_MM;
  const { x, ancre } = placementNumero(n, largeurMm, pdf.zone.margeMm);
  const largeurTexte = polices.sans.widthOfTextAtSize(texte, n.taille);
  const xPt = x * MM - (ancre === "middle" ? largeurTexte / 2 : ancre === "end" ? largeurTexte : 0);
  page.drawText(texte, { x: xPt, y: n.basMm * MM, size: n.taille, font: polices.sans, color: couleur(n.couleur) });
}

/* Document vide prêt à recevoir les pages (polices intégrées) */
export async function nouveauDocument(titre: string): Promise<{ doc: PDFDocument; polices: Polices }> {
  const doc = await PDFDocument.create();
  const polices = await integrerPolices(doc);
  doc.setTitle(titre);
  doc.setLanguage("fr-FR");
  doc.setProducer("Plateforme de signature");
  doc.setCreator("Plateforme de signature");
  return { doc, polices };
}
