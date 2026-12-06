import type { ReactNode } from "react";

import { DrapeauOndulant } from "@/components/drapeau";
import { lireNomDocumentPublic } from "@/lib/nom-document-serveur";

/*
  Cadre commun des écrans de connexion (R2) : fond de page #ECECEA, carte flottante #F7F7F6 (rayon 28, ombre de panneau),
  grand drapeau du Sénégal qui ondule, le nom du document en Fraunces 300 (D135) et le nom complet du secteur sur deux lignes.
*/
export async function CarteAuth({ surtitre, titre, children }: { surtitre?: string; titre: string; children: ReactNode }) {
  const nom = await lireNomDocumentPublic();
  return (
    <main data-ambiance="admin" className="grid min-h-dvh place-items-center bg-page-admin px-4 py-10 sm:py-16">
      <div className="grid w-full max-w-[440px] gap-6 rounded-panneau bg-fond-admin p-6 shadow-panneau sm:p-8">
        <div className="grid justify-items-center gap-3 text-center">
          <DrapeauOndulant />
          <p className="font-titre text-[36px] leading-tight font-light tracking-[-0.01em]">{nom.court}</p>
          <p className="text-[14px] leading-snug text-texte-secondaire">
            <span className="block">Secteur privé sénégalais</span>
            <span className="block">de l&apos;eau et de l&apos;assainissement</span>
          </p>
        </div>
        <div className="grid gap-4 border-t border-filet pt-6">
          {surtitre ? <p className="text-[13px] font-medium text-texte-secondaire">{surtitre}</p> : null}
          <h1 className="font-titre text-[26px] leading-tight font-light tracking-[-0.01em]">{titre}</h1>
          {children}
        </div>
        <p className="text-center text-[13px] text-texte-secondaire">Espace réservé à la Task Force</p>
      </div>
    </main>
  );
}

/* Encadré : dans son propre fichier (prompt 10), car le formulaire client l'importe et CarteAuth lit la base */
export { Encadre } from "./encadre";
