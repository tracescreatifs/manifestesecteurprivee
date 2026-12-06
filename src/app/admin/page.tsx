import type { Metadata } from "next";

import { AFaireMaintenant } from "@/components/admin/a-faire";
import { ActualisationAuto } from "@/components/admin/actualisation-auto";
import { ligneEtat, signaturesCloses } from "@/lib/admin/calculs";
import { lireCadreAdmin, lireTableauDeBord } from "@/lib/admin/tableau-de-bord";
import { lireStatistiquesCartes } from "@/lib/carte/admin";
import { exigerSessionAdmin } from "@/lib/session-admin";
import { creerClientServeur } from "@/lib/supabase/server";

import {
  CarteActions,
  CarteAvantGel,
  CarteCartesEngagement,
  CarteCloture,
  CarteDoleances,
  CarteParcours,
  CarteSignatures,
  CarteTaux,
} from "./cartes-tableau";

export const metadata: Metadata = { title: "Tableau de bord" };

/*
  Tableau de bord (R1), page d'arrivée de l'espace admin : vue d'ensemble de la campagne, valeurs réelles lues
  en base à chaque requête, relues toutes les 30 secondes tant que l'onglet est visible (comme D117).
  Avant le gel : un état propre, jamais de chiffre de signature inventé.
*/
export default async function TableauDeBordAdmin() {
  await exigerSessionAdmin();
  const supabase = await creerClientServeur();
  const d = await lireTableauDeBord(supabase);

  if (!d) {
    return (
      <p role="alert" className="text-erreur">
        Le document n&apos;existe pas encore en base : exécutez supabase/seed/0001_referentiels.sql.
      </p>
    );
  }

  const avantGel = d.statut === "redaction";
  const [cadre, statistiquesCartes] = await Promise.all([
    lireCadreAdmin(supabase, d.manifesteId),
    /* Cartes d'engagement (prompt 11) : seulement après le gel, null sans la migration 0013 */
    avantGel ? Promise.resolve(null) : lireStatistiquesCartes(supabase, d.manifesteId).catch(() => null),
  ]);
  const maintenant = new Date();

  return (
    <div className="grid gap-6">
      <div className="grid gap-4">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <h1 className="font-titre text-[34px] leading-tight font-light tracking-[-0.01em] min-[820px]:text-[40px]">Vue d&apos;ensemble</h1>
            <p className="mt-1 text-texte-secondaire">{ligneEtat(d)}</p>
          </div>
          <ActualisationAuto lueLe={d.lueLe} />
        </div>
        {/* « À faire maintenant » : une ligne, sous la ligne d'état, sur ordinateur comme sur téléphone (R2) */}
        <AFaireMaintenant donnees={cadre} relanceOuverte={d.statut === "gele" && !signaturesCloses(d.statut, d.dateLimite, maintenant)} />
      </div>

      <div className="@container">
        <div className="grid gap-4 @[560px]:grid-cols-2 @[860px]:grid-cols-3">
          {avantGel ? <CarteAvantGel invites={d.parcours.total} /> : <CarteSignatures d={d} />}
          <CarteCloture d={d} maintenant={maintenant} />
          {avantGel ? null : (
            <>
              <CarteParcours d={d} />
              <CarteTaux d={d} />
            </>
          )}
          <CarteDoleances d={d} />
          {avantGel ? null : <CarteCartesEngagement s={statistiquesCartes} />}
          <CarteActions d={d} maintenant={maintenant} />
        </div>
      </div>
    </div>
  );
}
