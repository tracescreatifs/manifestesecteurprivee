/*
  Mode PDF (prompt 10) : analyse du PDF officiel dans le navigateur de l'admin, avec pdf.js (pdfjs-dist, D137).
  Chargé seulement sur l'écran de dépôt de la rubrique Texte (import dynamique) : jamais côté CEO.
  Chaque page devient une image en deux largeurs (WebP, ou JPEG si le navigateur ne sait pas produire de WebP),
  et son texte est extrait (« Version texte » de la lecture). Les numéros déjà imprimés en pied de page sont repérés.
  Pour la page de fond des signatures : zone libre entre l'en-tête et le pied, et couleurs dominantes.
*/

import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { TextItem } from "pdfjs-dist/types/src/display/api";

import type { AnalyseFond, AnalysePdf } from "./schema";
import { COULEURS_PAR_DEFAUT, LARGEURS_IMAGES, PAGES_MAX, ZONE_PAR_DEFAUT, type PositionNumero } from "./modele";

const PT_EN_MM = 25.4 / 72;

async function pdfjs() {
  const lib = await import("pdfjs-dist");
  if (!lib.GlobalWorkerOptions.workerSrc) {
    lib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  }
  return lib;
}

export async function ouvrirPdf(octets: ArrayBuffer): Promise<PDFDocumentProxy> {
  const lib = await pdfjs();
  return lib.getDocument({ data: new Uint8Array(octets), isEvalSupported: false, disableFontFace: false }).promise;
}

/* Format d'image accepté par le navigateur : WebP si possible */
let formatImage: Promise<"webp" | "jpg"> | null = null;
export function formatDesImages(): Promise<"webp" | "jpg"> {
  formatImage ??= new Promise((resolve) => {
    const c = document.createElement("canvas");
    c.width = c.height = 2;
    c.toBlob((b) => resolve(b?.type === "image/webp" ? "webp" : "jpg"), "image/webp", 0.8);
  });
  return formatImage;
}

async function rendre(page: PDFPageProxy, largeur: number, format: "webp" | "jpg"): Promise<{ blob: Blob; canvas: HTMLCanvasElement }> {
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: largeur / base.width });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Le navigateur ne permet pas de dessiner les pages.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport, background: "#ffffff" }).promise;
  const type = format === "webp" ? "image/webp" : "image/jpeg";
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, type, format === "webp" ? 0.86 : 0.88));
  if (!blob) throw new Error("La page n'a pas pu être convertie en image.");
  return { blob, canvas };
}

const estTexte = (i: unknown): i is TextItem => typeof (i as TextItem).str === "string";

/* Texte d'une page, avec ses retours à la ligne, et numéro éventuel en pied de page */
async function lireTexte(page: PDFPageProxy, numeroAttendu: number) {
  const contenu = await page.getTextContent();
  const { width, height } = page.getViewport({ scale: 1 });
  let texte = "";
  let numero: { position: PositionNumero; basMm: number; taille: number } | null = null;
  let serif = 0;
  let sans = 0;
  for (const item of contenu.items) {
    if (!estTexte(item)) continue;
    texte += item.str + (item.hasEOL ? "\n" : "");
    const famille = contenu.styles[item.fontName]?.fontFamily ?? "";
    if (item.str.trim()) {
      if (/serif/i.test(famille) && !/sans/i.test(famille)) serif += item.str.length;
      else sans += item.str.length;
    }
    const [, , , , x, y] = item.transform;
    const valeur = item.str.trim();
    /* Un nombre seul (ou « Page n »), dans le dernier sixième de la page : un numéro imprimé */
    const m = /^(?:page\s+)?(\d{1,3})$/i.exec(valeur);
    if (m && y < height / 6 && Math.abs(Number(m[1]) - numeroAttendu) <= 2) {
      const centre = (x + item.width / 2) / width;
      numero = {
        position: centre < 0.36 ? "gauche" : centre > 0.64 ? "droite" : "centre",
        basMm: Math.round(y * PT_EN_MM * 10) / 10,
        taille: Math.round(Math.max(4, Math.min(30, item.height || Math.abs(item.transform[3]))) * 10) / 10,
      };
    }
  }
  texte = texte
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { texte, numero, serif, sans };
}

/* Noms des polices du PDF, lus après le rendu (« ABCDEF+Georgia-Bold » devient « Georgia-Bold ») */
async function nomsDesPolices(page: PDFPageProxy): Promise<string[]> {
  const noms = new Set<string>();
  try {
    const ops = await page.getOperatorList();
    const lib = await pdfjs();
    ops.fnArray.forEach((fn, i) => {
      if (fn !== lib.OPS.setFont) return;
      const id = ops.argsArray[i]?.[0];
      try {
        const police = page.commonObjs.get(id) as { name?: string } | undefined;
        if (police?.name) noms.add(police.name.replace(/^[A-Z]{6}\+/, ""));
      } catch {
        /* Police pas encore chargée : ignorée */
      }
    });
  } catch {
    /* Information facultative */
  }
  return [...noms];
}

export type PageProduite = { page: number; largeur: number; blob: Blob };

/*
  Analyse complète du PDF officiel : images des pages (deux largeurs), textes, numéros imprimés, polices.
  surProgression : (pages faites, total) pour la barre d'avancement.
*/
export async function analyserPdf(
  fichier: File,
  surPage: (p: PageProduite) => Promise<void>,
  surProgression: (fait: number, total: number) => void,
): Promise<AnalysePdf> {
  const doc = await ouvrirPdf(await fichier.arrayBuffer());
  try {
    if (doc.numPages < 2) throw new Error("Le PDF n'a qu'une page : déposez le document complet.");
    if (doc.numPages > PAGES_MAX) throw new Error(`Le PDF a plus de ${PAGES_MAX} pages.`);
    const format = await formatDesImages();
    const premiere = await doc.getPage(1);
    const { width, height } = premiere.getViewport({ scale: 1 });
    const textes: string[] = [];
    const numerosDetectes: number[] = [];
    let numeroDetecte: AnalysePdf["numeroDetecte"] = null;
    let serif = 0;
    let sans = 0;
    const polices = new Set<string>();
    let pageSignaturesProposee: number | null = null;

    for (let n = 1; n <= doc.numPages; n++) {
      const page = n === 1 ? premiere : await doc.getPage(n);
      for (const largeur of LARGEURS_IMAGES) {
        const { blob } = await rendre(page, largeur, format);
        await surPage({ page: n, largeur, blob });
      }
      const lu = await lireTexte(page, n);
      textes.push(lu.texte);
      serif += lu.serif;
      sans += lu.sans;
      if (lu.numero) {
        numerosDetectes.push(n);
        numeroDetecte ??= lu.numero;
      }
      if (n <= 3) (await nomsDesPolices(page)).forEach((p) => polices.add(p));
      /* Page de signatures proposée : la première page qui parle de signataires */
      if (pageSignaturesProposee === null && /signataires|signatures/i.test(lu.texte)) pageSignaturesProposee = n;
      page.cleanup();
      surProgression(n, doc.numPages);
    }

    return {
      fichier: fichier.name.slice(0, 200),
      nombrePages: doc.numPages,
      largeurMm: Math.round(width * PT_EN_MM * 10) / 10,
      hauteurMm: Math.round(height * PT_EN_MM * 10) / 10,
      largeurs: [...LARGEURS_IMAGES],
      image: format,
      textes,
      numerosDetectes,
      numeroDetecte,
      polices: [...polices].slice(0, 40),
      titreSerif: serif >= sans,
      pageSignaturesProposee,
    };
  } finally {
    await doc.destroy();
  }
}

/* ----- Page de fond des signatures ----- */

const hex = (r: number, g: number, b: number) => "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();

/*
  Zone libre : la plus grande bande horizontale vide entre le premier et le dernier dixième de la page,
  avec une respiration de 6 mm. Couleurs : les deux teintes saturées les plus présentes (en-tête, filets).
*/
function analyserImageFond(canvas: HTMLCanvasElement, largeurMm: number, hauteurMm: number): Pick<AnalyseFond, "zone" | "couleurs"> {
  const petite = document.createElement("canvas");
  const l = 240;
  const h = Math.round((canvas.height / canvas.width) * l);
  petite.width = l;
  petite.height = h;
  const ctx = petite.getContext("2d");
  if (!ctx) return { zone: ZONE_PAR_DEFAUT, couleurs: COULEURS_PAR_DEFAUT };
  ctx.drawImage(canvas, 0, 0, l, h);
  const { data } = ctx.getImageData(0, 0, l, h);

  const encre: boolean[] = [];
  const teintes = new Map<string, { n: number; r: number; g: number; b: number }>();
  for (let y = 0; y < h; y++) {
    let compte = 0;
    for (let x = 0; x < l; x++) {
      const i = (y * l + x) * 4;
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      if (r < 235 || g < 235 || b < 235) compte++;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      /* Teinte saturée, ni trop claire ni trop sombre */
      if (max - min > 40 && max > 60 && min < 220) {
        const cle = `${r >> 4},${g >> 4},${b >> 4}`;
        const t = teintes.get(cle) ?? { n: 0, r: 0, g: 0, b: 0 };
        t.n++;
        t.r += r;
        t.g += g;
        t.b += b;
        teintes.set(cle, t);
      }
    }
    encre.push(compte > 1);
  }

  /* Plus longue bande vide ; si elle couvre moins de 30 % de la page, zone par défaut (15 % à 88 %) */
  let plusLongue = { debut: 0, fin: 0 };
  let debut = -1;
  const premiere = Math.round(h * 0.05);
  const derniere = Math.round(h * 0.97);
  for (let y = premiere; y <= derniere; y++) {
    const vide = y < derniere && !encre[y];
    if (vide && debut < 0) debut = y;
    if (!vide && debut >= 0) {
      if (y - debut > plusLongue.fin - plusLongue.debut) plusLongue = { debut, fin: y };
      debut = -1;
    }
  }
  const meilleur = plusLongue.fin - plusLongue.debut > h * 0.3 ? plusLongue : { debut: Math.round(h * 0.15), fin: Math.round(h * 0.88) };
  const mmParPixel = hauteurMm / h;
  const zone = {
    hautMm: Math.round(meilleur.debut * mmParPixel + 6),
    basMm: Math.round(hauteurMm - meilleur.fin * mmParPixel + 6),
    margeMm: Math.round(Math.min(25, Math.max(12, largeurMm * 0.095))),
  };

  const classees = [...teintes.values()].sort((a, b) => b.n - a.n);
  const moyenne = (t: { n: number; r: number; g: number; b: number }) => hex(Math.round(t.r / t.n), Math.round(t.g / t.n), Math.round(t.b / t.n));
  const principale = classees[0] ? moyenne(classees[0]) : COULEURS_PAR_DEFAUT.principale;
  /* Accent : la teinte suivante, assez différente de la principale */
  const distincte = classees.slice(1).find((t) => {
    const [r, g, b] = [t.r / t.n, t.g / t.n, t.b / t.n];
    const p = classees[0];
    return Math.abs(r - p.r / p.n) + Math.abs(g - p.g / p.n) + Math.abs(b - p.b / p.n) > 90;
  });
  const accent = distincte ? moyenne(distincte) : COULEURS_PAR_DEFAUT.accent;
  return { zone, couleurs: { principale, accent } };
}

export async function analyserFond(
  fichier: File,
  surImage: (p: { largeur: number; blob: Blob }) => Promise<void>,
): Promise<AnalyseFond> {
  const doc = await ouvrirPdf(await fichier.arrayBuffer());
  try {
    if (doc.numPages !== 1) throw new Error("La page de fond doit être un PDF d'une seule page.");
    const format = await formatDesImages();
    const page = await doc.getPage(1);
    const { width, height } = page.getViewport({ scale: 1 });
    const largeurMm = Math.round(width * PT_EN_MM * 10) / 10;
    const hauteurMm = Math.round(height * PT_EN_MM * 10) / 10;
    let mesure: HTMLCanvasElement | null = null;
    for (const largeur of LARGEURS_IMAGES) {
      const { blob, canvas } = await rendre(page, largeur, format);
      mesure ??= canvas;
      await surImage({ largeur, blob });
    }
    const { zone, couleurs } = mesure ? analyserImageFond(mesure, largeurMm, hauteurMm) : { zone: ZONE_PAR_DEFAUT, couleurs: COULEURS_PAR_DEFAUT };
    return { fichier: fichier.name.slice(0, 200), largeurMm, hauteurMm, image: format, zone, couleurs };
  } finally {
    await doc.destroy();
  }
}
