import "server-only";

import { PDFDocument, type PDFImage } from "pdf-lib";

import { paginerAnnexe, type LigneAnnexeA4, type ReglagesAnnexe } from "@/lib/signature/annexe";
import { creerClientAdmin } from "@/lib/supabase/admin";

import { cheminDocument, cheminFond, dispositionSignatures, pagesDuDocument, type DonneesPdf, type PartiePdf } from "./modele";
import { dessinerNumero, dessinerPageSignatures, nouveauDocument } from "./pages-signatures-pdf";

/*
  Document assemblé (prompt 10, D138) côté serveur, avec pdf-lib : les pages du PDF officiel copiées telles quelles
  (aucune conversion), les pages de signatures produites à la place de la page de signatures du PDF, puis la
  numérotation continue si elle est activée. Trois parties : complet, texte seul (sans la page de signatures),
  annexe seule (numérotée à la suite des pages qui la précèdent).
*/

export class ErreurAssemblage extends Error {}

export type EntreeAssemblage = {
  document: Uint8Array;
  fond: Uint8Array;
  pdf: DonneesPdf;
  partie: PartiePdf;
  lignes: LigneAnnexeA4[];
  reglages: ReglagesAnnexe;
  phrase: string;
  titre: string;
  mention?: string | null;
  /* Photos JPEG des signatures manuscrites (sur place), par clé de ligne */
  photos?: Map<string, Uint8Array>;
};

export async function assemblerOctets(e: EntreeAssemblage): Promise<{ octets: Uint8Array; pages: number }> {
  let source: PDFDocument;
  let fond: PDFDocument;
  try {
    source = await PDFDocument.load(e.document);
    fond = await PDFDocument.load(e.fond);
  } catch {
    throw new ErreurAssemblage("Le PDF officiel ou la page de fond ne peut pas être lu (fichier protégé ou abîmé).");
  }
  if (source.getPageCount() !== e.pdf.nombrePages) throw new ErreurAssemblage("Le PDF officiel ne correspond plus à la version enregistrée.");

  const { doc, polices } = await nouveauDocument(e.titre);
  const pagesSignatures = paginerAnnexe(e.lignes, e.reglages);
  const entrees = pagesDuDocument(e.pdf, pagesSignatures.length, e.partie);

  const indicesPdf = entrees.flatMap((x) => (x.sorte === "pdf" ? [x.page - 1] : []));
  const copiees = indicesPdf.length ? await doc.copyPages(source, indicesPdf) : [];
  const [pageFond] = entrees.some((x) => x.sorte === "signatures") ? await doc.embedPdf(fond, [0]) : [];

  const images = new Map<string, PDFImage>();
  if (pageFond) {
    for (const [cle, octets] of e.photos ?? []) {
      try {
        images.set(cle, await doc.embedJpg(octets));
      } catch {
        /* Photo illisible : la cellule reste vide plutôt que de bloquer le document */
      }
    }
  }

  const disposition = dispositionSignatures(e.pdf, e.reglages.parPage, e.phrase);
  let k = 0;
  for (const entree of entrees) {
    if (entree.sorte === "pdf") {
      const page = doc.addPage(copiees[k++]);
      dessinerNumero(page, entree.numero, e.pdf, polices);
      continue;
    }
    const page = doc.addPage([e.pdf.fond.largeurMm * (72 / 25.4), e.pdf.fond.hauteurMm * (72 / 25.4)]);
    const i = entree.index;
    dessinerPageSignatures(page, { fond: pageFond, polices, images }, e.pdf, disposition, {
      lignes: pagesSignatures[i],
      premierNumero: i * e.reglages.parPage + 1,
      premiere: i === 0,
      phrase: e.phrase,
      parPage: e.reglages.parPage,
      mention: i === pagesSignatures.length - 1 ? e.mention : null,
    });
    dessinerNumero(page, entree.numero, e.pdf, polices);
  }
  return { octets: await doc.save(), pages: doc.getPageCount() };
}

/* Lecture des fichiers dans le stockage privé (clé secrète, côté serveur seulement) */
export async function lireFichiersPdf(pdf: DonneesPdf): Promise<{ document: Uint8Array; fond: Uint8Array }> {
  const stockage = creerClientAdmin().storage.from("imports");
  const [document, fond] = await Promise.all([
    stockage.download(cheminDocument(pdf.dossier)),
    stockage.download(cheminFond(pdf.fond.dossier)),
  ]);
  if (!document.data || !fond.data) throw new ErreurAssemblage("Le PDF officiel ou la page de fond est introuvable dans le stockage.");
  return {
    document: new Uint8Array(await document.data.arrayBuffer()),
    fond: new Uint8Array(await fond.data.arrayBuffer()),
  };
}

/* Photos des signatures manuscrites (bucket privé signatures), par clé de ligne */
export async function lirePhotos(chemins: Map<string, string>): Promise<Map<string, Uint8Array>> {
  const stockage = creerClientAdmin().storage.from("signatures");
  const photos = new Map<string, Uint8Array>();
  await Promise.all(
    [...chemins].map(async ([cle, chemin]) => {
      const { data } = await stockage.download(chemin);
      if (data) photos.set(cle, new Uint8Array(await data.arrayBuffer()));
    }),
  );
  return photos;
}
