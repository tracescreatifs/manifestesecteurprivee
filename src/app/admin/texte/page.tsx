import { CircleSlash, ExternalLink } from "lucide-react";
import type { Metadata } from "next";

import { ApercuPdf } from "@/components/document/apercu-pdf";
import { DocumentA4 } from "@/components/document/document-a4";
import { classesBouton } from "@/components/ui/button";
import { formaterDateHeure } from "@/lib/dates";
import { vuePdf } from "@/lib/pdf/modele";
import { donneesPdf, liensImagesPdf } from "@/lib/pdf/serveur";
import { exigerSessionAdmin } from "@/lib/session-admin";
import { reglagesDuManifeste } from "@/lib/signature/annexe";
import { creerClientServeur } from "@/lib/supabase/server";
import { lienDejaEnvoye, lireManifeste, lireVersions } from "@/lib/texte/serveur";

import { BandeauGel } from "./bandeau-gel";
import { DepotTexte } from "./depot-texte";
import { ListeVersions, type ResumeVersion } from "./liste-versions";

export const metadata: Metadata = { title: "Texte" };

export default async function PageTexte() {
  await exigerSessionAdmin();
  const supabase = await creerClientServeur();
  const manifeste = await lireManifeste(supabase);

  if (!manifeste) {
    return (
      <p role="alert" className="text-erreur">
        Le document n&apos;existe pas encore en base : exécutez supabase/seed/0001_referentiels.sql.
      </p>
    );
  }

  const [versions, { data: admins }] = await Promise.all([
    lireVersions(supabase, manifeste.id),
    supabase.from("admins").select("user_id, prenom, nom"),
  ]);
  const noms = new Map((admins ?? []).map((a) => [a.user_id, `${a.prenom} ${a.nom}`]));
  const statut = manifeste.statut;
  const courante = versions[0] ?? null;
  const gelee = versions.find((v) => v.id === manifeste.version_gelee_id) ?? null;
  const peutImporter = statut === "redaction" || statut === "gele";
  const peutRevenir = statut === "gele" && !(await lienDejaEnvoye(supabase, manifeste.id));

  /* Mode PDF (prompt 10) : aperçu des pages du PDF officiel, la page de signatures remplacée par des lignes vides */
  const pdf = donneesPdf(courante);
  const liens = pdf ? await liensImagesPdf(supabase, pdf) : null;
  const parPage = reglagesDuManifeste(manifeste).parPage;
  const phrase = (manifeste as unknown as { phrase_signatures?: string }).phrase_signatures ?? "";
  /* Le document passe au PDF officiel (prompt 10) : en rédaction, le PDF est proposé d'abord ; après le gel, le format de la version gelée */
  const format = statut === "redaction" || courante?.format !== "word" ? "pdf" : "word";
  const libelleVersion = courante
    ? `Version ${courante.numero}, du ${formaterDateHeure(courante.cree_le)}, par ${(courante.cree_par && noms.get(courante.cree_par)) || "un admin"}`
    : "";

  const lignes: ResumeVersion[] = versions.map((v) => ({
    numero: v.numero,
    correctionMineure: v.type === "correction_mineure",
    signature: v.id === manifeste.version_gelee_id,
    pdf: v.format === "pdf",
    resume: v.resume?.texte ?? "",
    fichier: v.fichier_source_path ? (v.fichier_source_path.split("/").pop() ?? null) : null,
    date: formaterDateHeure(v.cree_le),
    auteur: (v.cree_par && noms.get(v.cree_par)) || "un admin",
  }));

  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-titre text-[30px] leading-tight font-light tracking-[-0.01em]">Texte</h2>
          <p className="mt-1 max-w-[64ch] text-texte-secondaire">
            Déposez le PDF officiel : ses pages sont reprises telles quelles, seules les pages de signatures sont produites par la
            plateforme, dans sa charte. Le mode Word reste possible : la plateforme applique alors la mise en page A4 au fichier
            téléchargé depuis le Google Doc.
          </p>
        </div>
        {manifeste.google_doc_url ? (
          <a
            href={manifeste.google_doc_url}
            target="_blank"
            rel="noopener noreferrer"
            className={classesBouton("secondaire")}
          >
            <ExternalLink aria-hidden="true" strokeWidth={1.75} />
            Ouvrir le Google Doc
          </a>
        ) : null}
      </div>

      {statut === "gele" && manifeste.gele_le ? (
        <BandeauGel geleLe={formaterDateHeure(manifeste.gele_le)} numero={gelee?.numero ?? null} peutRevenir={peutRevenir} />
      ) : null}
      {statut === "clos" || statut === "publie" ? (
        <div className="mb-4 flex items-start gap-3 rounded-controle bg-sureleve px-4 py-3 text-[14.5px]">
          <CircleSlash aria-hidden="true" className="mt-0.5 size-[18px] shrink-0" strokeWidth={1.75} />
          <p>{statut === "publie" ? "Document publié." : "Signatures closes."} Le texte ne peut plus être modifié.</p>
        </div>
      ) : null}

      {courante ? (
        <div className="grid items-start gap-6 min-[1080px]:grid-cols-[minmax(0,1fr)_340px]">
          {pdf && liens ? (
            <ApercuPdf
              pdf={vuePdf(pdf)}
              liens={liens}
              signatures={{ pages: [Array<null>(parPage).fill(null)], parPage, phrase }}
              libelle={libelleVersion}
            />
          ) : (
            <DocumentA4
              titre={courante.titre}
              sousTitre={courante.sous_titre ?? ""}
              blocs={courante.blocs}
              brouillon={statut === "redaction"}
              libelle={libelleVersion}
            />
          )}
          <div className="grid gap-4 min-[1080px]:sticky min-[1080px]:top-24">
            {peutImporter ? (
              <DepotTexte format={format} titre={statut === "redaction" ? "Déposer une nouvelle version" : "Déposer une correction mineure"} />
            ) : null}
            <ListeVersions versions={lignes} peutRestaurer={statut === "redaction"} />
          </div>
        </div>
      ) : (
        <div className="grid max-w-[640px] gap-4">
          <div className="grid gap-2 rounded-carte bg-surface shadow-douce p-6">
            <h3 className="font-titre text-xl font-normal">Aucune version pour l&apos;instant</h3>
            <ol className="grid list-decimal gap-1 pl-5 text-texte-secondaire">
              <li>Déposez le PDF officiel ci-dessous. Ses pages sont préparées dans votre navigateur (une minute environ).</li>
              <li>
                Sur l&apos;écran « Vérifier le dépôt », choisissez la page de signatures, déposez la page de fond, puis créez la version 1.
              </li>
              <li>Mode Word : dans le Google Doc, menu Fichier, puis Télécharger, puis Microsoft Word (.docx), et choisissez « Fichier Word ».</li>
            </ol>
          </div>
          {peutImporter ? <DepotTexte format="pdf" titre="Déposer la première version" /> : null}
        </div>
      )}
    </>
  );
}
