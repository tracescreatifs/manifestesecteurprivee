"use client";

import { ChevronDown, MessageSquare } from "lucide-react";
import { useMemo } from "react";

import { VisionneusePdf, type SignaturesEcran } from "@/components/document/pages-pdf";
import type { VuePdf } from "@/lib/pdf/modele";

/*
  Lecture du document en mode PDF côté CEO (prompt 10) : les pages du PDF officiel en images, chargées au fil de la
  lecture, et les pages de signatures à la place de sa page de signatures. Zoom au doigt (le navigateur) et par
  boutons, plein écran. Sous chaque page : sa « Version texte » (accessibilité) et « Commenter cette page ».
  Les images passent par /s/[jeton]/page (jeton revalidé) ou, avant l'inscription, par /rejoindre/page.
*/
export function LecteurPdf({
  jeton,
  pdf,
  signatures,
  peutCommenter,
  onCommenter,
}: {
  jeton: string | null;
  pdf: VuePdf;
  signatures: SignaturesEcran;
  peutCommenter: boolean;
  /* Page du PDF officiel, et son numéro dans le document */
  onCommenter: (page: number, numero: number) => void;
}) {
  const sources = useMemo(() => {
    const base = jeton ? `/s/${jeton}/page` : "/rejoindre/page";
    return {
      page: (n: number, largeur: number) => `${base}/${n}?l=${largeur}`,
      fond: (largeur: number) => `${base}/fond?l=${largeur}`,
    };
  }, [jeton]);

  return (
    <VisionneusePdf
      pdf={pdf}
      sources={sources}
      signatures={signatures}
      sousPage={(entree) =>
        entree.sorte === "pdf" ? (
          <div className="grid gap-1 px-1">
            <details className="group rounded-controle text-[14px]">
              <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-texte-secondaire hover:text-encre [&::-webkit-details-marker]:hidden [&_svg]:size-4">
                <ChevronDown aria-hidden="true" strokeWidth={1.75} className="transition-transform duration-150 ease-projet group-open:rotate-180" />
                Version texte de la page {entree.numero}
              </summary>
              <div className="mt-1 rounded-controle bg-surface p-4 font-[family-name:var(--font-doc-serif)] text-[15.5px] leading-[1.6] whitespace-pre-line text-encre shadow-douce [overflow-wrap:anywhere]">
                {pdf.textes[entree.page - 1]?.trim() || "Cette page ne contient pas de texte."}
              </div>
            </details>
            {peutCommenter ? (
              <button
                type="button"
                onClick={() => onCommenter(entree.page, entree.numero)}
                className="inline-flex min-h-11 w-fit items-center gap-1.5 text-[14px] font-medium text-eau [&_svg]:size-[18px]"
              >
                <MessageSquare aria-hidden="true" strokeWidth={1.75} />
                Commenter la page {entree.numero}
              </button>
            ) : null}
          </div>
        ) : null
      }
    />
  );
}
