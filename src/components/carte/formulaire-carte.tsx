"use client";

import type { ReactNode } from "react";

import {
  ATTENTES_MAX,
  ENGAGEMENTS,
  FONCTION_MAX,
  LIBELLES_CARTE,
  PARTAGE_MAX,
  PRECISION_MAX,
  regrouperChiffres,
  REPRESENTANT_MAX,
  SECTEUR_MAX,
  type ChampCarte,
  type CleEngagement,
  type SaisieCarte,
} from "@/lib/carte/modele";

/*
  Formulaire de la carte d'engagement (prompt 11), partagé par l'espace CEO (fenêtre) et l'administration (saisie
  d'une carte remise sur papier). Libellés de l'annexe 2, dans l'ordre ; les précisions et montants n'apparaissent
  que quand la case est cochée. Montants avec séparateurs de milliers et clavier numérique sur téléphone.
  L'entreprise n'est pas modifiable ici : c'est celle de la signature.
  En saisie par un admin, les formules de l'interface passent à la troisième personne ; la phrase d'engagement de
  l'annexe 2 reste à la première personne, comme sur la carte papier (prompt 11.2).
*/

const CHAMP =
  "min-h-11 w-full rounded-controle border bg-surface px-3 py-2.5 text-[16px] text-encre outline-none focus:border-eau focus:shadow-[0_0_0_3px_var(--color-eau-doux)]";
const ETIQUETTE = "text-[13.5px] font-medium text-texte-secondaire";

export function FormulaireCarte({
  id,
  entreprise,
  saisie,
  erreurs,
  onChange,
  mode = "ceo",
}: {
  /* Préfixe des identifiants (deux formulaires ne se mélangent jamais) */
  id: string;
  entreprise: string;
  saisie: SaisieCarte;
  erreurs: Partial<Record<ChampCarte, string>>;
  onChange: <C extends keyof SaisieCarte>(champ: C, valeur: SaisieCarte[C]) => void;
  /* « ceo » : le CEO remplit sa carte ; « admin » : un admin recopie une carte remise sur papier */
  mode?: "ceo" | "admin";
}) {
  const idChamp = (c: ChampCarte) => `${id}-${c}`;
  const idErreur = (c: ChampCarte) => `${id}-erreur-${c}`;
  const classes = (c: ChampCarte) => `${CHAMP} ${erreurs[c] ? "border-erreur" : "border-filet-fort"}`;
  const erreur = (c: ChampCarte) =>
    erreurs[c] ? (
      <span id={idErreur(c)} className="text-[13px] text-erreur">
        {erreurs[c]}
      </span>
    ) : null;
  const decrit = (c: ChampCarte, ...autres: (string | undefined)[]) =>
    [erreurs[c] ? idErreur(c) : undefined, ...autres].filter(Boolean).join(" ") || undefined;

  const texte = (c: "secteur" | "representant" | "representant_fonction" | "capital_precision" | "mutualisation_precision", libelle: string, max: number, options?: { autoComplete?: string; facultatif?: boolean }) => (
    <div className="grid gap-1.5">
      <label htmlFor={idChamp(c)} className={ETIQUETTE}>
        {libelle}
        {options?.facultatif ? " (facultatif)" : ""}
      </label>
      <input
        id={idChamp(c)}
        value={saisie[c]}
        maxLength={max}
        autoComplete={options?.autoComplete ?? "off"}
        onChange={(e) => onChange(c, e.target.value)}
        aria-invalid={Boolean(erreurs[c])}
        aria-describedby={decrit(c)}
        className={classes(c)}
      />
      {erreur(c)}
    </div>
  );

  const nombre = (c: "financement_montant" | "rse_montant" | "emplois_total" | "emplois_femmes" | "emplois_jeunes", libelle: string, fcfa: boolean) => (
    <div className="grid content-start gap-1.5">
      <label htmlFor={idChamp(c)} className={ETIQUETTE}>
        {libelle}
      </label>
      <div className="relative">
        <input
          id={idChamp(c)}
          value={saisie[c]}
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="next"
          onChange={(e) => onChange(c, regrouperChiffres(e.target.value))}
          aria-invalid={Boolean(erreurs[c])}
          aria-describedby={decrit(c)}
          className={`${classes(c)} tabular-nums ${fcfa ? "pr-16" : ""}`}
        />
        {fcfa ? (
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[14px] text-texte-secondaire">
            FCFA
          </span>
        ) : null}
      </div>
      {erreur(c)}
    </div>
  );

  const choix = (c: "eau_pertes" | "eau_reutilisation" | "eau_solaire" | "groupe_fonds_bleu" | "groupe_contenu_local" | "groupe_paiements") => (
    <label key={c} className="flex min-h-11 items-center gap-2.5 text-[15px]">
      <input type="checkbox" checked={saisie[c]} onChange={(e) => onChange(c, e.target.checked)} className="size-5 shrink-0 accent-eau" />
      <span>{LIBELLES_CARTE[c]}</span>
    </label>
  );

  /* Précisions de chaque engagement coché */
  const details: Partial<Record<CleEngagement, ReactNode>> = {
    financement: nombre("financement_montant", `${LIBELLES_CARTE.financement_montant}, facultatif`, true),
    capital: texte("capital_precision", LIBELLES_CARTE.capital_precision, PRECISION_MAX, { facultatif: true }),
    mutualisation: texte("mutualisation_precision", LIBELLES_CARTE.mutualisation_precision, PRECISION_MAX, { facultatif: true }),
    emplois: (
      <div className="grid gap-3 min-[480px]:grid-cols-3">
        {nombre("emplois_total", LIBELLES_CARTE.emplois_total, false)}
        {nombre("emplois_femmes", LIBELLES_CARTE.emplois_femmes, false)}
        {nombre("emplois_jeunes", LIBELLES_CARTE.emplois_jeunes, false)}
        <p className="text-[12.5px] text-texte-secondaire min-[480px]:col-span-3">Facultatif. Des nombres indicatifs suffisent.</p>
      </div>
    ),
    integrite: (
      <fieldset className="grid gap-1" aria-describedby={decrit("integrite_etat")}>
        <legend className="sr-only">{LIBELLES_CARTE.integrite}</legend>
        {(["en_place", "en_cours"] as const).map((v) => (
          <label key={v} className="flex min-h-11 items-center gap-2.5 text-[15px]">
            <input
              type="radio"
              name={idChamp("integrite_etat")}
              checked={saisie.integrite_etat === v}
              onChange={() => onChange("integrite_etat", v)}
              className="size-5 shrink-0 accent-eau"
            />
            <span>{v === "en_place" ? LIBELLES_CARTE.integrite_en_place : LIBELLES_CARTE.integrite_en_cours}</span>
          </label>
        ))}
        {erreur("integrite_etat")}
      </fieldset>
    ),
    gestion_eau: (
      <fieldset className="grid gap-0.5">
        <legend className="sr-only">{LIBELLES_CARTE.gestion_eau}</legend>
        {choix("eau_pertes")}
        {choix("eau_reutilisation")}
        {choix("eau_solaire")}
      </fieldset>
    ),
    partage: (
      <div className="grid gap-1.5">
        <label htmlFor={idChamp("partage_precision")} className={ETIQUETTE}>
          {LIBELLES_CARTE.partage_precision} (facultatif)
        </label>
        <textarea
          id={idChamp("partage_precision")}
          value={saisie.partage_precision}
          maxLength={PARTAGE_MAX}
          onChange={(e) => onChange("partage_precision", e.target.value)}
          aria-invalid={Boolean(erreurs.partage_precision)}
          aria-describedby={decrit("partage_precision")}
          className={`${classes("partage_precision")} min-h-[80px] resize-y`}
        />
        {erreur("partage_precision")}
      </div>
    ),
    rse: nombre("rse_montant", `${LIBELLES_CARTE.rse_montant}, facultatif`, true),
    groupes: (
      <fieldset className="grid gap-0.5">
        <legend className="sr-only">{LIBELLES_CARTE.groupes}</legend>
        {choix("groupe_fonds_bleu")}
        {choix("groupe_contenu_local")}
        {choix("groupe_paiements")}
      </fieldset>
    ),
  };

  return (
    <div className="grid gap-4">
      <dl className="grid gap-0.5 rounded-controle bg-sureleve px-3 py-2.5">
        <dt className="text-[12.5px] text-texte-secondaire">{LIBELLES_CARTE.entreprise}</dt>
        <dd className="text-[15px] font-medium [overflow-wrap:anywhere]">{entreprise}</dd>
      </dl>
      {texte("secteur", LIBELLES_CARTE.secteur, SECTEUR_MAX, { facultatif: true })}
      <div className="grid gap-4 min-[480px]:grid-cols-2">
        {texte("representant", LIBELLES_CARTE.representant, REPRESENTANT_MAX, { autoComplete: "name" })}
        {texte("representant_fonction", LIBELLES_CARTE.representant_fonction, FONCTION_MAX, { autoComplete: "organization-title" })}
      </div>

      <fieldset className="grid gap-2" aria-describedby={decrit("engagements", `${id}-phrase-engagement`, `${id}-aide-engagements`)}>
        <legend className="mb-1 font-titre text-[17px] font-normal">{mode === "admin" ? "Engagements de l'entreprise" : "Vos engagements"}</legend>
        {/* Phrase de l'annexe 2, à la première personne : c'est le texte de la carte */}
        <p id={`${id}-phrase-engagement`} className="text-[15px] leading-snug text-encre">
          {LIBELLES_CARTE.engagement}
        </p>
        <p id={`${id}-aide-engagements`} className="text-[13px] text-texte-secondaire">
          {LIBELLES_CARTE.indicatif}
        </p>
        {erreur("engagements")}
        <ol className="grid gap-1">
          {ENGAGEMENTS.map((e, i) => {
            const erreurEngagement = e === "gestion_eau" || e === "groupes" ? erreurs[e] : undefined;
            return (
              <li key={e} className="grid gap-2 border-t border-filet py-2 first:border-t-0">
                <label className="flex min-h-11 items-start gap-3 text-[15px] leading-snug">
                  <input
                    type="checkbox"
                    checked={saisie[e]}
                    onChange={(ev) => onChange(e, ev.target.checked)}
                    aria-describedby={erreurEngagement ? idErreur(e) : undefined}
                    className="mt-0.5 size-5 shrink-0 accent-eau"
                  />
                  <span>
                    <span className="text-texte-secondaire tabular-nums">{i + 1}. </span>
                    {LIBELLES_CARTE[e]}
                  </span>
                </label>
                {saisie[e] && details[e] ? <div className="grid gap-2 border-l-2 border-eau-doux pl-4 min-[480px]:ml-8">{details[e]}</div> : null}
                {erreurEngagement ? (
                  <span id={idErreur(e)} className="text-[13px] text-erreur min-[480px]:ml-8">
                    {erreurEngagement}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
      </fieldset>

      <div className="grid gap-1.5">
        <label htmlFor={idChamp("attentes")} className={ETIQUETTE}>
          {LIBELLES_CARTE.attentes}, facultatif
        </label>
        <textarea
          id={idChamp("attentes")}
          value={saisie.attentes}
          maxLength={ATTENTES_MAX}
          onChange={(e) => onChange("attentes", e.target.value)}
          aria-invalid={Boolean(erreurs.attentes)}
          aria-describedby={decrit("attentes", `${id}-compte-attentes`)}
          className={`${classes("attentes")} min-h-[96px] resize-y`}
        />
        <div className="flex justify-between gap-3">
          {erreur("attentes")}
          <span id={`${id}-compte-attentes`} className="ml-auto shrink-0 text-[13px] text-texte-secondaire tabular-nums">
            {saisie.attentes.length} / {ATTENTES_MAX}
          </span>
        </div>
      </div>
    </div>
  );
}
