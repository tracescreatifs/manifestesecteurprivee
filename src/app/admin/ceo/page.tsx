import type { Metadata } from "next";
import { MessageSquareText, ShieldCheck, Users } from "lucide-react";

import { Tabs } from "@/components/ui/tabs";
import { lireCartes } from "@/lib/carte/admin";
import { lireMaillons, lireListeCeo } from "@/lib/ceo/serveur";
import { formaterDateLimite, MODELE_RAPPEL_CARTE_ORIGINE } from "@/lib/ceo/message";
import { lireSiteUrl } from "@/lib/env";
import { donneesPdf } from "@/lib/pdf/serveur";
import { exigerSessionAdmin } from "@/lib/session-admin";
import { reglagesDuManifeste } from "@/lib/signature/annexe";
import { creerClientServeur } from "@/lib/supabase/server";
import { lireManifeste, lireVersionCourante } from "@/lib/texte/serveur";
import { lireCommentaires, lireVerification } from "@/lib/verification/serveur";

import { OngletCommentaires } from "./onglet-commentaires";
import { OngletVerifier } from "./onglet-verifier";
import { TableauCeo } from "./tableau-ceo";

export const metadata: Metadata = { title: "CEO" };

/* Rubrique CEO : « Liste et suivi », « À vérifier » (prompt 07) et « Commentaires » (prompt 07). ?fiche= ouvre la fiche d'un CEO (lien depuis une doléance), ?filtre= choisit le statut affiché (R1) */
export default async function PageCeo({
  searchParams,
}: {
  searchParams: Promise<{ onglet?: string; cas?: string; fiche?: string; filtre?: string; file?: string }>;
}) {
  await exigerSessionAdmin();
  const { onglet, cas, fiche, filtre, file } = await searchParams;
  const actif = onglet === "verifier" || onglet === "commentaires" ? onglet : "liste";
  const supabase = await creerClientServeur();
  const manifeste = await lireManifeste(supabase);

  if (!manifeste) {
    return (
      <p role="alert" className="text-erreur">
        Le document n&apos;existe pas encore en base : exécutez supabase/seed/0001_referentiels.sql.
      </p>
    );
  }

  const [{ lignes, recentes }, maillons, verification, commentaires, version, { count: annexe }, cartes] = await Promise.all([
    lireListeCeo(supabase, manifeste.id),
    lireMaillons(supabase),
    lireVerification(supabase, manifeste.id),
    lireCommentaires(supabase, manifeste.id),
    lireVersionCourante(supabase, manifeste.id),
    supabase
      .from("signatures")
      .select("id", { count: "exact", head: true })
      .eq("manifeste_id", manifeste.id)
      .eq("validee", true)
      .is("retiree_le", null),
    /* Cartes d'engagement (prompt 11) : indisponibles tant que la migration 0013 n'est pas exécutée */
    lireCartes(supabase, manifeste.id).catch(() => ({ disponible: false, parInvitation: {}, parSignature: {} })),
  ]);

  let siteUrl: string | null = null;
  try {
    siteUrl = lireSiteUrl();
  } catch {
    siteUrl = null;
  }

  const nouveaux = commentaires.filter((c) => c.statut === "nouveau").length;
  /*
    Mode PDF (prompt 10) : numéro, dans le document, des pages commentées. Les pages de signatures s'insèrent à la
    place de la page de signatures du PDF officiel ; leur nombre suit l'annexe actuelle (comme côté CEO).
  */
  const pdf = donneesPdf(version);
  const reglagesAnnexe = reglagesDuManifeste(manifeste);
  const pagesPdf = pdf
    ? {
        pageSignatures: pdf.pageSignatures,
        pagesSignatures: Math.max(1, Math.ceil(((annexe ?? 0) + reglagesAnnexe.lignesVides) / reglagesAnnexe.parPage)),
      }
    : null;
  const onglets = (
    <Tabs
      libelle="Rubrique CEO"
      actif={actif}
      onglets={[
        { cle: "liste", libelle: "Liste et suivi", href: "/admin/ceo", icone: Users },
        {
          cle: "verifier",
          libelle: "À vérifier",
          href: "/admin/ceo?onglet=verifier",
          icone: ShieldCheck,
          pastille: { nombre: verification.aTraiter.length, variante: "argile", titre: "Signatures à vérifier" },
        },
        {
          cle: "commentaires",
          libelle: "Commentaires",
          href: "/admin/ceo?onglet=commentaires",
          icone: MessageSquareText,
          pastille: { nombre: nouveaux, variante: "neutre", titre: "Nouveaux commentaires" },
        },
      ]}
    />
  );

  const contenu =
    actif === "verifier" ? (
      <OngletVerifier
        aTraiter={verification.aTraiter}
        traites={verification.traites}
        autoValidation={manifeste.auto_validation}
        statutManifeste={manifeste.statut}
        cible={typeof cas === "string" ? cas : null}
        siteUrl={siteUrl}
      />
    ) : actif === "commentaires" ? (
      <OngletCommentaires
        commentaires={commentaires}
        blocs={version?.blocs ?? []}
        statutManifeste={manifeste.statut}
        pagesPdf={pagesPdf}
      />
    ) : null;

  return (
    <TableauCeo
      key={`${fiche ?? ""}|${filtre ?? ""}|${file ?? ""}`}
      lignes={lignes}
      recentes={recentes}
      maillons={maillons.map((m) => m.libelle)}
      statutManifeste={manifeste.statut}
      siteUrl={siteUrl}
      modele={manifeste.modele_message_whatsapp}
      dateLimite={formaterDateLimite(manifeste.date_limite)}
      dateLimiteIso={manifeste.date_limite}
      lienOuvertActif={manifeste.lien_ouvert_actif}
      annexe={annexe ?? 0}
      ficheInitiale={actif === "liste" && typeof fiche === "string" ? fiche : null}
      fileInitiale={actif === "liste" && file === "relance"}
      filtreInitial={
        filtre === "a_envoyer" || filtre === "envoye" || filtre === "ouvert" || filtre === "signe" || filtre === "sans_carte"
          ? filtre
          : undefined
      }
      cartes={{
        disponible: cartes.disponible,
        parInvitation: cartes.parInvitation,
        /* Toutes les cartes, y compris celles des signataires sur place (rattachées à la signature), pour proposer les exports */
        nombre: Object.keys(cartes.parInvitation).length + Object.keys(cartes.parSignature).length,
      }}
      modeleRappel={manifeste.modele_rappel_carte || MODELE_RAPPEL_CARTE_ORIGINE}
      onglets={onglets}
      contenu={contenu}
    />
  );
}
