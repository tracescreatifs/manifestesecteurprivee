"use client";

import { useMemo, type ReactNode } from "react";

import type { EntreePage, PartiePdf, VuePdf } from "@/lib/pdf/modele";

import { VisionneusePdf, type SignaturesEcran } from "./pages-pdf";

/*
  Aperçu du document en mode PDF côté admin (rubriques Texte et Document A4) : les images arrivent par des liens
  signés préparés par le serveur (lib/pdf/serveur.ts), dans l'ordre des largeurs.
*/
export function ApercuPdf({
  pdf,
  liens,
  signatures,
  partie,
  libelle,
  sousPage,
}: {
  pdf: VuePdf;
  liens: { pages: string[][]; fond: string[] };
  signatures: SignaturesEcran;
  partie?: PartiePdf;
  libelle?: string;
  sousPage?: (entree: EntreePage) => ReactNode;
}) {
  const sources = useMemo(
    () => ({
      page: (n: number, largeur: number) => liens.pages[n - 1]?.[pdf.largeurs.indexOf(largeur)] ?? "",
      fond: (largeur: number) => liens.fond[pdf.largeurs.indexOf(largeur)] ?? "",
    }),
    [liens, pdf.largeurs],
  );
  return <VisionneusePdf pdf={pdf} sources={sources} signatures={signatures} partie={partie} libelle={libelle} sousPage={sousPage} />;
}
