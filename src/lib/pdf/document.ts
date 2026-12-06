import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { estTrace } from "@/lib/ceo/serveur";
import { nomDeFichier, nomDocument } from "@/lib/nom-document";
import { reglagesDuManifeste, type LigneAnnexeA4 } from "@/lib/signature/annexe";
import { creerClientAdmin } from "@/lib/supabase/admin";
import { lireManifeste, lireVersionCourante } from "@/lib/texte/serveur";
import type { Database } from "@/types/database";

import { assemblerOctets, ErreurAssemblage, lireFichiersPdf, lirePhotos } from "./assembler";
import type { PartiePdf } from "./modele";
import { donneesPdf } from "./serveur";

/*
  Document assemblé à partir de l'état en base (prompt 10) : version courante au format PDF, annexe complète
  (signatures validées et non retirées, D75 : toutes visibles côté admin), réglages de l'annexe (D69) et phrase
  des pages de signatures. Lu avec la session de l'admin (RLS) ; fichiers et photos lus avec la clé secrète.
*/

type Client = SupabaseClient<Database>;

const SUFFIXES: Record<PartiePdf, string> = { complet: "document-complet.pdf", texte: "texte-seul.pdf", annexe: "annexe-seule.pdf" };

export async function produireDocumentPdf(
  supabase: Client,
  partie: PartiePdf,
): Promise<{ ok: true; octets: Uint8Array; nomFichier: string } | { ok: false; erreur: string }> {
  const manifeste = await lireManifeste(supabase);
  if (!manifeste) return { ok: false, erreur: "Le document n'existe pas encore en base." };
  const version = await lireVersionCourante(supabase, manifeste.id);
  const pdf = donneesPdf(version);
  if (!pdf) return { ok: false, erreur: "La version courante n'est pas un PDF officiel." };

  const { data: signatures } = await supabase
    .from("signatures")
    .select("id, reference, prenom, nom, fonction, entreprise_nom, maillon_libelle, trace, image_path, signe_le")
    .eq("manifeste_id", manifeste.id)
    .eq("validee", true)
    .is("retiree_le", null)
    .order("signe_le", { ascending: true });
  const lues = signatures ?? [];
  const lignes: LigneAnnexeA4[] = lues.map((s) => ({
    cle: s.id,
    prenom: s.prenom ?? "",
    nom: s.nom ?? "",
    fonction: s.fonction ?? "",
    entreprise: s.entreprise_nom ?? "",
    maillon: s.maillon_libelle ?? "",
    trace: estTrace(s.trace) ? s.trace : null,
    signeLe: s.signe_le,
  }));
  const chemins = new Map(lues.flatMap((s) => (s.image_path && !estTrace(s.trace) ? [[s.id, s.image_path] as [string, string]] : [])));

  const nom = nomDocument(manifeste);
  try {
    const [fichiers, photos] = await Promise.all([lireFichiersPdf(pdf), lirePhotos(chemins)]);
    const { octets } = await assemblerOctets({
      ...fichiers,
      pdf,
      partie,
      lignes,
      reglages: reglagesDuManifeste(manifeste),
      phrase: (manifeste as unknown as { phrase_signatures?: string }).phrase_signatures ?? "",
      titre: nom.titre,
      photos,
    });
    return { ok: true, octets, nomFichier: nomDeFichier(nom, SUFFIXES[partie]) };
  } catch (e) {
    return { ok: false, erreur: e instanceof ErreurAssemblage ? e.message : "Le document n'a pas pu être assemblé. Réessayez." };
  }
}

/* Range un PDF produit dans le bucket privé exports (clé secrète) et renvoie un lien signé d'une minute */
export async function rangerEtLier(chemin: string, octets: Uint8Array, nomFichier: string): Promise<string | null> {
  const stockage = creerClientAdmin().storage.from("exports");
  const { error } = await stockage.upload(chemin, octets, { contentType: "application/pdf", upsert: true });
  if (error) return null;
  const { data } = await stockage.createSignedUrl(chemin, 60, { download: nomFichier });
  return data?.signedUrl ?? null;
}
