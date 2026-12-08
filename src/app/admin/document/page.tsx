import type { Metadata } from "next";

import { lireCartes, type CartesAdmin } from "@/lib/carte/admin";
import { lireMaillons } from "@/lib/ceo/serveur";
import { lireDocument } from "@/lib/document/serveur";
import { vuePdf } from "@/lib/pdf/modele";
import { liensImagesPdf } from "@/lib/pdf/serveur";
import { exigerSessionAdmin } from "@/lib/session-admin";
import { creerClientServeur } from "@/lib/supabase/server";

import { EspaceDocument } from "./espace-document";

export const metadata: Metadata = { title: "Document A4" };

/* Rubrique Document A4 (prompt 08) : aperçu complet, réglages de l'annexe, impressions, signataires sur place */
export default async function PageDocument() {
  await exigerSessionAdmin();
  const supabase = await creerClientServeur();
  const [donnees, maillons] = await Promise.all([lireDocument(supabase), lireMaillons(supabase)]);
  /* Cartes d'engagement des signataires sur place (prompt 11) : null sans la migration 0013 */
  const cartes = donnees?.manifesteId
    ? await lireCartes(supabase, donnees.manifesteId).catch((): CartesAdmin => ({ disponible: false, parInvitation: {}, parSignature: {} }))
    : null;
  const cartesSurPlace =
    cartes?.disponible
      ? Object.fromEntries(Object.entries(cartes.parSignature).map(([id, c]) => [id, { carte: c.carte, entreprise: c.entreprise }]))
      : null;
  /* Mode PDF (prompt 10) : images des pages par des liens signés d'une heure */
  const affichagePdf = donnees?.pdf ? { vue: vuePdf(donnees.pdf), liens: await liensImagesPdf(supabase, donnees.pdf) } : null;

  return (
    <>
      <div className="mb-4">
        <h2 className="font-titre text-[30px] leading-tight font-light tracking-[-0.01em]">Document A4</h2>
        <p className="mt-1 max-w-[70ch] text-texte-secondaire">
          {affichagePdf
            ? "Exactement le document final : les pages du PDF officiel, avec les pages de signatures à la place de sa page de signatures. Toutes les signatures sont visibles ici."
            : "Exactement ce qui sera imprimé : le texte, puis l'annexe des signataires à partir de la page qui suit la dernière page de texte. Toutes les signatures sont visibles ici."}
        </p>
      </div>
      {donnees ? (
        <EspaceDocument
          donnees={donnees}
          maillons={maillons.map((m) => m.libelle)}
          affichagePdf={affichagePdf}
          cartesSurPlace={cartesSurPlace}
        />
      ) : (
        <p role="alert" className="text-erreur">
          Le document n&apos;existe pas encore en base : exécutez supabase/seed/0001_referentiels.sql.
        </p>
      )}
    </>
  );
}
