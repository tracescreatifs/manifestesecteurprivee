import { Check } from "lucide-react";

import { LIBELLES_CARTE, resumeCarte, type Carte } from "@/lib/carte/modele";

/*
  Résumé lisible d'une carte d'engagement enregistrée (prompt 11) : identité, phrase d'engagement de l'annexe 2,
  engagements cochés dans l'ordre de l'annexe 2 avec leur numéro et leurs précisions, puis les attentes. Utilisé par l'espace CEO et la fiche de l'admin.
*/
export function ResumeCarte({ carte, entreprise }: { carte: Carte; entreprise?: string }) {
  const lignes = resumeCarte(carte);
  return (
    <div className="grid gap-3 text-[14.5px]">
      <dl className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-3 gap-y-1">
        {entreprise ? (
          <>
            <dt className="text-texte-secondaire">{LIBELLES_CARTE.entreprise}</dt>
            <dd className="font-medium [overflow-wrap:anywhere]">{entreprise}</dd>
          </>
        ) : null}
        {carte.secteur ? (
          <>
            <dt className="text-texte-secondaire">Secteur</dt>
            <dd className="[overflow-wrap:anywhere]">{carte.secteur}</dd>
          </>
        ) : null}
        <dt className="text-texte-secondaire">Représentant</dt>
        <dd className="[overflow-wrap:anywhere]">
          {carte.representant}, {carte.representant_fonction}
        </dd>
      </dl>
      <p className="leading-snug">{LIBELLES_CARTE.engagement}</p>
      <ul className="grid gap-2">
        {lignes.map((l) => (
          <li key={l.cle} className="flex items-start gap-2.5">
            <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-[4px] bg-eau text-white [&_svg]:size-3.5">
              <Check aria-hidden="true" strokeWidth={2.25} />
            </span>
            <span className="grid gap-0.5">
              <span>
                <span className="text-texte-secondaire tabular-nums">{l.numero}. </span>
                {l.libelle}
              </span>
              {l.details.map((d) => (
                <span key={d} className="text-[13.5px] text-eau [overflow-wrap:anywhere]">
                  {d}
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
      {carte.attentes ? (
        <div className="grid gap-1 border-t border-filet pt-3">
          <span className="text-[13px] font-medium text-texte-secondaire">{LIBELLES_CARTE.attentes}</span>
          <p className="whitespace-pre-line [overflow-wrap:anywhere]">{carte.attentes}</p>
        </div>
      ) : null}
    </div>
  );
}
