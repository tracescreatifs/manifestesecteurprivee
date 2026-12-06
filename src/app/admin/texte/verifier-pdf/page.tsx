import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { classesBouton } from "@/components/ui/button";
import { cheminAnalyse, cheminImageFond, cheminImagePage, type DonneesPdf } from "@/lib/pdf/modele";
import { schemaAnalyse } from "@/lib/pdf/schema";
import { exigerSessionAdmin } from "@/lib/session-admin";
import { reglagesDuManifeste } from "@/lib/signature/annexe";
import { creerClientServeur } from "@/lib/supabase/server";
import { BUCKET_IMPORTS, lireManifeste, lireVersionCourante } from "@/lib/texte/serveur";

import { VerifierPdf, type FondPrecedent } from "./verifier-pdf";

export const metadata: Metadata = { title: "Vérifier le dépôt" };

const RE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/*
  « Vérifier le dépôt » (prompt 10) : miniatures des pages, page de signatures à remplacer, page de fond,
  numérotation, aperçu en direct d'une page de signatures. Images servies par des liens signés d'une heure
  (session de l'admin, bucket privé imports).
*/
export default async function PageVerifierPdf({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await exigerSessionAdmin();
  const { d } = await searchParams;
  if (typeof d !== "string" || !RE_ID.test(d)) redirect("/admin/texte");
  const dossier = `pdf/${d}`;

  const supabase = await creerClientServeur();
  const manifeste = await lireManifeste(supabase);
  if (!manifeste) redirect("/admin/texte");

  const stockage = supabase.storage.from(BUCKET_IMPORTS);
  const { data: fichierAnalyse } = await stockage.download(cheminAnalyse(dossier));
  let analyse = null;
  try {
    analyse = fichierAnalyse ? schemaAnalyse.safeParse(JSON.parse(await fichierAnalyse.text())) : null;
  } catch {
    analyse = null;
  }
  if (!analyse?.success || (manifeste.statut !== "redaction" && manifeste.statut !== "gele")) {
    return (
      <div className="grid max-w-[640px] gap-3">
        <h2 className="font-titre text-[30px] leading-tight font-light tracking-[-0.01em]">Vérifier le dépôt</h2>
        <p role="alert" className="text-erreur">
          {analyse?.success ? "Les signatures sont closes : le texte ne peut plus être modifié." : "Ce dépôt est introuvable ou incomplet. Déposez à nouveau le PDF."}
        </p>
        <Link href="/admin/texte" className={classesBouton("secondaire", "w-fit")}>
          Retour au texte
        </Link>
      </div>
    );
  }
  const a = analyse.data;

  const chemins = Array.from({ length: a.nombrePages }, (_, i) => a.largeurs.map((l) => cheminImagePage(dossier, i + 1, l, a.image))).flat();
  const courante = await lireVersionCourante(supabase, manifeste.id);
  const precedentPdf = courante?.format === "pdf" ? (courante.pdf as unknown as DonneesPdf) : null;
  const cheminsFond = precedentPdf ? a.largeurs.map((l) => cheminImageFond(precedentPdf.fond.dossier, l, precedentPdf.fond.image)) : [];
  const { data: signes } = await stockage.createSignedUrls([...chemins, ...cheminsFond], 3600);
  const liens = new Map((signes ?? []).map((s) => [s.path ?? "", s.signedUrl ?? ""]));
  const images = Array.from({ length: a.nombrePages }, (_, i) => a.largeurs.map((l) => liens.get(cheminImagePage(dossier, i + 1, l, a.image)) ?? ""));

  const fondPrecedent: FondPrecedent | null =
    precedentPdf && courante
      ? {
          version: courante.numero,
          dossier: precedentPdf.fond.dossier,
          largeurMm: precedentPdf.fond.largeurMm,
          hauteurMm: precedentPdf.fond.hauteurMm,
          images: cheminsFond.map((c) => liens.get(c) ?? ""),
          zone: precedentPdf.zone,
          couleurs: precedentPdf.couleurs,
          titreSerif: precedentPdf.titreSerif,
          numerotation: precedentPdf.numerotation,
          pageSignatures: precedentPdf.pageSignatures,
          nombrePages: precedentPdf.nombrePages,
        }
      : null;

  const complet = manifeste as unknown as { phrase_signatures?: string };
  return (
    <VerifierPdf
      dossier={dossier}
      analyse={a}
      images={images}
      fondPrecedent={fondPrecedent}
      gele={manifeste.statut === "gele"}
      numeroSuivant={(courante?.numero ?? 0) + 1}
      parPage={reglagesDuManifeste(manifeste).parPage}
      phrase={complet.phrase_signatures ?? ""}
    />
  );
}
