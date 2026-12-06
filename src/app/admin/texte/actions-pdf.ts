"use server";

import { revalidatePath } from "next/cache";
import { PDFDocument } from "pdf-lib";

import { estPdf } from "@/lib/document/regles";
import { journaliser } from "@/lib/journal";
import {
  cheminAnalyse,
  cheminDocument,
  cheminFond,
  cheminFondJson,
  RE_DOSSIER,
  type DonneesPdf,
} from "@/lib/pdf/modele";
import { schemaAnalyse, schemaFond, schemaReglagesPdf, type ReglagesPdf } from "@/lib/pdf/schema";
import { exigerAdminActif, type ResultatAction } from "@/lib/session-admin";
import { creerClientServeur } from "@/lib/supabase/server";
import { BUCKET_IMPORTS, lireManifeste, lireVersionCourante } from "@/lib/texte/serveur";
import type { Json } from "@/types/database";

/*
  Mode PDF (prompt 10) : création d'une version à partir du PDF officiel déposé dans le stockage privé par le
  navigateur de l'admin (imports/pdf/<identifiant>/). Le serveur relit tout : le PDF (type réel, pdf-lib, nombre de
  pages), la page de fond (une page), l'analyse produite par le navigateur (zod) et la présence de chaque image.
  Après le gel, seule une correction mineure est possible, et elle n'annule aucune signature (règle 5).
*/

type Client = Awaited<ReturnType<typeof creerClientServeur>>;

async function lireJson(supabase: Client, chemin: string): Promise<unknown> {
  const { data } = await supabase.storage.from(BUCKET_IMPORTS).download(chemin);
  if (!data) return null;
  try {
    return JSON.parse(await data.text());
  } catch {
    return null;
  }
}

async function lirePdf(supabase: Client, chemin: string): Promise<PDFDocument | "absent" | "illisible"> {
  const { data } = await supabase.storage.from(BUCKET_IMPORTS).download(chemin);
  if (!data) return "absent";
  const octets = new Uint8Array(await data.arrayBuffer());
  if (!estPdf(octets)) return "illisible";
  try {
    return await PDFDocument.load(octets);
  } catch {
    return "illisible";
  }
}

/* Noms des fichiers d'un dossier du stockage */
async function fichiers(supabase: Client, dossier: string): Promise<Set<string>> {
  const { data } = await supabase.storage.from(BUCKET_IMPORTS).list(dossier, { limit: 1000 });
  return new Set((data ?? []).map((f) => f.name));
}

const RESUME_VIDE = { identique: false, modifies: 0, ajoutes: 0, supprimes: 0, sections: [], titreModifie: false, sousTitreModifie: false };

export async function creerVersionPdf(saisie: ReglagesPdf): Promise<ResultatAction<{ numero: number }>> {
  const acces = await exigerAdminActif();
  if (!acces.ok) return acces;

  const donnees = schemaReglagesPdf.safeParse(saisie);
  if (!donnees.success) return { ok: false, erreur: donnees.error.issues[0]?.message ?? "Réglages invalides." };
  const r = donnees.data;
  if (!RE_DOSSIER.test(r.dossier) || !RE_DOSSIER.test(r.fond)) return { ok: false, erreur: "Dépôt introuvable. Déposez à nouveau le PDF." };

  const supabase = await creerClientServeur();
  const manifeste = await lireManifeste(supabase);
  if (!manifeste) return { ok: false, erreur: "Le document n'existe pas encore en base." };
  if (manifeste.statut !== "redaction" && manifeste.statut !== "gele") {
    return { ok: false, erreur: "Les signatures sont closes : le texte ne peut plus être modifié." };
  }
  const gele = manifeste.statut === "gele";
  if (gele && !r.correctionMineure) {
    return { ok: false, erreur: "Le texte est gelé : cochez la case qui confirme qu'il s'agit d'une correction mineure." };
  }

  /* Analyse du navigateur, puis le PDF lui-même */
  const analyse = schemaAnalyse.safeParse(await lireJson(supabase, cheminAnalyse(r.dossier)));
  if (!analyse.success) return { ok: false, erreur: "Le dépôt est incomplet. Déposez à nouveau le PDF." };
  const a = analyse.data;
  const document = await lirePdf(supabase, cheminDocument(r.dossier));
  if (document === "absent") return { ok: false, erreur: "Le PDF déposé est introuvable. Déposez-le à nouveau." };
  if (document === "illisible") return { ok: false, erreur: "Ce fichier n'est pas un PDF lisible (fichier protégé par un mot de passe ou abîmé)." };
  if (document.getPageCount() !== a.nombrePages) return { ok: false, erreur: "Le PDF ne correspond pas à son analyse. Déposez-le à nouveau." };
  if (r.pageSignatures > a.nombrePages) return { ok: false, erreur: "Choisissez la page de signatures parmi les pages du PDF." };

  const pages = await fichiers(supabase, `${r.dossier}/pages`);
  for (let n = 1; n <= a.nombrePages; n++) {
    for (const l of a.largeurs) {
      if (!pages.has(`${n}-${l}.${a.image}`)) return { ok: false, erreur: `L'image de la page ${n} manque. Déposez à nouveau le PDF.` };
    }
  }

  /* Page de fond des signatures : un PDF d'une page, avec ses images */
  const fond = schemaFond.safeParse(await lireJson(supabase, cheminFondJson(r.fond)));
  if (!fond.success) return { ok: false, erreur: "Déposez la page de fond des signatures." };
  const pdfFond = await lirePdf(supabase, cheminFond(r.fond));
  if (pdfFond === "absent" || pdfFond === "illisible") return { ok: false, erreur: "La page de fond n'est pas un PDF lisible. Déposez-la à nouveau." };
  if (pdfFond.getPageCount() !== 1) return { ok: false, erreur: "La page de fond doit être un PDF d'une seule page." };
  const imagesFond = await fichiers(supabase, r.fond);
  if (!a.largeurs.every((l) => imagesFond.has(`fond-${l}.${fond.data.image}`))) {
    return { ok: false, erreur: "Les images de la page de fond manquent. Déposez-la à nouveau." };
  }
  if (r.zone.hautMm + r.zone.basMm > fond.data.hauteurMm - 60) {
    return { ok: false, erreur: "La zone du tableau est trop petite : réduisez la marge haute ou la marge basse." };
  }
  if (r.numerotation && r.numerotation.debut > a.nombrePages) {
    return { ok: false, erreur: "La numérotation doit commencer sur une page du document." };
  }

  const pdf: DonneesPdf = {
    dossier: r.dossier,
    fichier: a.fichier,
    nombrePages: a.nombrePages,
    largeurMm: a.largeurMm,
    hauteurMm: a.hauteurMm,
    pageSignatures: r.pageSignatures,
    largeurs: a.largeurs,
    image: a.image,
    textes: Array.from({ length: a.nombrePages }, (_, i) => a.textes[i] ?? ""),
    numerosDetectes: a.numerosDetectes,
    polices: a.polices,
    fond: { dossier: r.fond, largeurMm: fond.data.largeurMm, hauteurMm: fond.data.hauteurMm, image: fond.data.image },
    zone: r.zone,
    couleurs: r.couleurs,
    titreSerif: r.titreSerif,
    numerotation: r.numerotation,
  };

  const courante = await lireVersionCourante(supabase, manifeste.id);
  if (courante?.format === "pdf" && JSON.stringify(courante.pdf) === JSON.stringify(pdf)) {
    return { ok: false, erreur: `Aucune modification par rapport à la version ${courante.numero}.` };
  }
  const numero = (courante?.numero ?? 0) + 1;
  const texte = gele
    ? `Correction mineure : PDF officiel de ${a.nombrePages} pages`
    : `PDF officiel de ${a.nombrePages} pages, page de signatures ${r.pageSignatures}`;

  const { data: version, error } = await supabase
    .from("manifeste_versions")
    .insert({
      manifeste_id: manifeste.id,
      numero,
      type: gele ? "correction_mineure" : "redaction",
      titre: manifeste.titre,
      sous_titre: manifeste.sous_titre,
      blocs: [],
      resume: { ...RESUME_VIDE, texte } as unknown as Json,
      fichier_source_path: cheminDocument(r.dossier),
      format: "pdf",
      pdf: pdf as unknown as Json,
      cree_par: acces.admin.user_id,
    })
    .select("id")
    .single();
  if (error || !version) {
    return {
      ok: false,
      erreur:
        error?.code === "23505"
          ? "Une autre version vient d'être créée. Rechargez la page, puis recommencez."
          : /format|pdf/.test(error?.message ?? "")
            ? "Exécutez d'abord supabase/migrations/0012_document_pdf.sql."
            : "La version n'a pas pu être créée. Réessayez.",
    };
  }

  await journaliser({
    acteurType: "admin",
    acteurId: acces.admin.user_id,
    action: gele ? "correction_mineure_pdf_deposee" : "pdf_officiel_depose",
    cibleType: "version",
    cibleId: version.id,
    details: { numero, fichier: a.fichier, pages: a.nombrePages, page_signatures: r.pageSignatures, resume: texte },
  });
  revalidatePath("/", "layout");
  return { ok: true, numero };
}

/* Abandon d'un dépôt : ses fichiers sont supprimés, sauf s'ils servent déjà à une version */
export async function annulerDepotPdf(saisie: { dossier: string; fond: string | null }): Promise<ResultatAction> {
  const acces = await exigerAdminActif();
  if (!acces.ok) return acces;
  const supabase = await creerClientServeur();
  const manifeste = await lireManifeste(supabase);
  if (!manifeste) return { ok: true };

  const { data: versions } = await supabase.from("manifeste_versions").select("*").eq("manifeste_id", manifeste.id);
  const utilises = new Set<string>();
  for (const v of versions ?? []) {
    const p = (v as { pdf?: { dossier?: string; fond?: { dossier?: string } } | null }).pdf;
    if (p?.dossier) utilises.add(p.dossier);
    if (p?.fond?.dossier) utilises.add(p.fond.dossier);
  }

  const aSupprimer: string[] = [];
  for (const dossier of [saisie.dossier, saisie.fond]) {
    if (!dossier || !RE_DOSSIER.test(dossier) || utilises.has(dossier)) continue;
    for (const nom of await fichiers(supabase, dossier)) if (nom.includes(".")) aSupprimer.push(`${dossier}/${nom}`);
    for (const nom of await fichiers(supabase, `${dossier}/pages`)) aSupprimer.push(`${dossier}/pages/${nom}`);
  }
  if (aSupprimer.length) await supabase.storage.from(BUCKET_IMPORTS).remove(aSupprimer);
  return { ok: true };
}
