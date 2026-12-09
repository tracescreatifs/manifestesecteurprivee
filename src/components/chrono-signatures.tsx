"use client";

import { Hourglass } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { formaterDateLimiteComplete } from "@/lib/ceo/message";
import {
  ANNONCES,
  delaiProchaineSeconde,
  ecartHorloge,
  formaterCarte,
  formaterCourt,
  formaterLong,
  palier,
  resteMs,
} from "@/lib/chrono";

/*
  Chrono de clôture des signatures (prompt 13, D152) : un seul composant, réutilisé partout.
  - La date limite vient de la base (props), l'heure du serveur est transmise au chargement : l'écart avec l'horloge
    du téléphone est corrigé.
  - Le premier rendu utilise l'heure du serveur, identique côté serveur et navigateur : aucun saut à l'hydratation.
  - Mise à jour à chaque changement de seconde, chiffres tabulaires (aucun décalage de mise en page), aucune animation.
  - Lecteurs d'écran : la valeur n'est jamais annoncée chaque seconde ; une zone polie annonce seulement les paliers
    (moins d'une heure, moins de 15 minutes, clôture), une seule fois par page (`annoncer`).
  - À zéro : « Les signatures sont closes », puis, si `recharger`, la page est relue sur le serveur (état clos).
  Couleur : eau profonde ; sous une heure, argile (texte en argile foncée sous 24 px pour le contraste AA).
*/

type Variante = "principale" | "barre" | "carte" | "accueil" | "admin";

/* « Il reste 18 h 32 min 05 s pour signer » : la durée et « pour signer » ne se coupent jamais */
function Phrase({ reste }: { reste: number }) {
  if (reste <= 0) return <>{formaterLong(reste)}</>;
  return (
    <>
      Il reste <span className="whitespace-nowrap">{formaterCourt(reste)}</span> <span className="whitespace-nowrap">pour signer</span>
    </>
  );
}

type Props = {
  /* Date limite (ISO), lue en base */
  limite: string;
  /* Heure du serveur au rendu de la page (ISO) */
  serveur: string;
  variante: Variante;
  /* Relire la page sur le serveur à zéro (un seul chrono par page) */
  recharger?: boolean;
  /* Annoncer les paliers aux lecteurs d'écran (un seul chrono par page) */
  annoncer?: boolean;
  className?: string;
};

/* Argile foncée, déjà utilisée pour le texte sur fond argile doux (contraste AA) */
const ARGILE_TEXTE = "text-[#8a4724]";

function useReste(limite: string, serveur: string, recharger: boolean): number {
  const router = useRouter();
  /* Premier rendu : l'heure du serveur, sans écart (identique au rendu serveur) */
  const [reste, setReste] = useState(() => resteMs(limite, Date.parse(serveur), 0));

  useEffect(() => {
    const ecart = ecartHorloge(serveur, Date.now());
    let minuteur: ReturnType<typeof setTimeout> | undefined;
    const tic = () => {
      clearTimeout(minuteur);
      const r = resteMs(limite, Date.now(), ecart);
      setReste(r);
      if (r > 0) minuteur = setTimeout(tic, delaiProchaineSeconde(r));
    };
    minuteur = setTimeout(tic, 0);
    /* Retour sur l'onglet (minuteurs ralentis en arrière-plan) : recalcul immédiat */
    const auRetour = () => {
      if (document.visibilityState === "visible") tic();
    };
    document.addEventListener("visibilitychange", auRetour);
    return () => {
      clearTimeout(minuteur);
      document.removeEventListener("visibilitychange", auRetour);
    };
  }, [limite, serveur]);

  const clos = reste <= 0;
  useEffect(() => {
    if (!clos || !recharger) return;
    /* Petite marge : le serveur constate la clôture avant de rendre l'état clos */
    const t = setTimeout(() => router.refresh(), 1500);
    return () => clearTimeout(t);
  }, [clos, recharger, router]);

  return reste;
}

export function ChronoSignatures({ limite, serveur, variante, recharger = false, annoncer = false, className = "" }: Props) {
  const reste = useReste(limite, serveur, recharger);
  const p = palier(reste);
  const [palierDepart] = useState(() => palier(resteMs(limite, Date.parse(serveur), 0)));
  const urgent = p !== "normal";
  const annonce = annoncer && p !== palierDepart ? ANNONCES[p] : "";
  const zoneAnnonce = annoncer ? (
    <span className="sr-only" aria-live="polite" aria-atomic="true">
      {annonce}
    </span>
  ) : null;
  const icone = (
    <Hourglass aria-hidden="true" strokeWidth={1.75} className={"shrink-0 " + (urgent ? "text-argile" : "text-eau")} />
  );

  if (variante === "barre") {
    return (
      <p className={"flex items-center justify-center gap-1.5 text-[15px] leading-tight font-medium tabular-nums [&_svg]:size-4 " + (urgent ? ARGILE_TEXTE : "text-eau") + " " + className}>
        {icone}
        {p === "clos" ? (
          ANNONCES.clos
        ) : (
          <span>
            <span className="sr-only">Il reste </span>
            {formaterCourt(reste)}
            <span className="sr-only"> pour signer</span>
          </span>
        )}
        {zoneAnnonce}
      </p>
    );
  }

  if (variante === "carte") {
    return (
      <p className={"flex items-start gap-2 text-[13.5px] leading-snug tabular-nums [&_svg]:mt-px [&_svg]:size-4 " + (urgent ? ARGILE_TEXTE : "text-texte-secondaire") + " " + className}>
        {icone}
        <span>{formaterCarte(reste)}</span>
        {zoneAnnonce}
      </p>
    );
  }

  const date = formaterDateLimiteComplete(limite);

  if (variante === "accueil") {
    return (
      <div className={"grid gap-0.5 " + className}>
        <p className={"text-[16px] font-medium tabular-nums sm:text-[17px] " + (urgent ? ARGILE_TEXTE : "text-eau")}>
          <Phrase reste={reste} />
        </p>
        {p === "clos" ? null : (
          <p className="text-[13.5px] text-texte-secondaire [text-wrap:balance]">
            Jusqu&apos;au {date.dakar} <span className="whitespace-nowrap">({date.abuDhabi})</span>
          </p>
        )}
        {zoneAnnonce}
      </div>
    );
  }

  if (variante === "admin") {
    return (
      <div className={"grid gap-1.5 " + className}>
        {p === "clos" ? (
          <p className="font-titre text-[26px] leading-tight font-light">Signatures closes</p>
        ) : (
          <>
            <p className={"font-titre text-[30px] leading-none font-light tabular-nums min-[420px]:text-[34px] " + (urgent ? "text-argile" : "text-eau")}>
              {formaterCourt(reste)}
            </p>
            <p className="text-[14.5px] text-texte-secondaire">avant la clôture des signatures</p>
          </>
        )}
        {zoneAnnonce}
      </div>
    );
  }

  /* Principale : en haut de l'écran d'accueil du CEO et de /rejoindre */
  return (
    <div
      className={
        "grid gap-1 rounded-controle border px-4 py-3 " +
        (urgent ? "border-argile/40 bg-argile-doux" : "border-eau/15 bg-eau-doux") +
        " " +
        className
      }
    >
      <p className={"flex items-start gap-2 text-[16px] leading-snug font-medium tabular-nums min-[760px]:text-[17px] [&_svg]:mt-0.5 [&_svg]:size-[18px] " + (urgent ? ARGILE_TEXTE : "text-eau")}>
        {icone}
        <span>
          <Phrase reste={reste} />
        </span>
      </p>
      {p === "clos" ? null : (
        <p className="pl-[26px] text-[13.5px] leading-snug text-texte-secondaire">
          <span className="block [text-wrap:balance]">Jusqu&apos;au {date.dakar}</span>
          <span className="block">({date.abuDhabi})</span>
        </p>
      )}
      {zoneAnnonce}
    </div>
  );
}
