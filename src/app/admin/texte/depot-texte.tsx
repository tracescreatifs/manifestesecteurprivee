"use client";

import { useState } from "react";

import { ZoneDepot } from "./zone-depot";
import { ZoneDepotPdf } from "./zone-depot-pdf";

/*
  Dépôt d'une version (prompt 10) : le PDF officiel (pages fixes reprises telles quelles, pages de signatures
  produites par la plateforme) ou le fichier Word du Google Doc (mise en page A4 par la plateforme).
  Le format proposé d'abord : le PDF en rédaction, le format de la version gelée ensuite (correction mineure).
*/
export function DepotTexte({ titre, format }: { titre: string; format: "word" | "pdf" }) {
  const [choix, setChoix] = useState(format);
  return (
    <div className="grid gap-2">
      <div role="group" aria-label="Format du dépôt" className="inline-grid w-fit grid-cols-2 overflow-hidden rounded-controle border border-filet-fort bg-surface">
        {(
          [
            ["pdf", "PDF officiel"],
            ["word", "Fichier Word"],
          ] as const
        ).map(([cle, libelle]) => (
          <button
            key={cle}
            type="button"
            aria-pressed={choix === cle}
            onClick={() => setChoix(cle)}
            className={"min-h-11 px-3 text-[14px] font-medium " + (choix === cle ? "bg-eau text-white" : "text-texte-secondaire hover:text-encre")}
          >
            {libelle}
          </button>
        ))}
      </div>
      {choix === "pdf" ? <ZoneDepotPdf titre={titre} /> : <ZoneDepot titre={titre} />}
    </div>
  );
}
