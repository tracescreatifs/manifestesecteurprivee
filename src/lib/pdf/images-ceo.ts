import "server-only";

import { etatCampagne } from "@/lib/signature/regles";
import { creerClientAdmin } from "@/lib/supabase/admin";

import { cheminImageFond, cheminImagePage } from "./modele";
import { donneesPdf } from "./serveur";

/*
  Images des pages pour la lecture côté CEO (prompt 10). Le stockage reste privé : après le contrôle d'accès (jeton
  ou lien ouvert, fait par la route), le serveur redirige vers un lien signé de cinq minutes. Jamais avant le gel
  (le texte en rédaction n'est jamais envoyé), et seulement pour la version courante au format PDF.
*/

const PRIVE = { "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };

export async function servirImagePdf(manifesteId: string, page: string, largeurDemandee: string | null): Promise<Response> {
  const introuvable = () => new Response("Image indisponible.", { status: 404, headers: { ...PRIVE, "Cache-Control": "no-store" } });
  const supabase = creerClientAdmin();
  const [{ data: manifeste }, { data: version }] = await Promise.all([
    supabase.from("manifestes").select("statut, date_limite").eq("id", manifesteId).maybeSingle(),
    supabase.from("manifeste_versions").select("*").eq("manifeste_id", manifesteId).order("numero", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!manifeste || etatCampagne(manifeste.statut, manifeste.date_limite, new Date()) === "pas_ouvert") return introuvable();
  const pdf = donneesPdf(version);
  if (!pdf) return introuvable();

  const largeur = Number(largeurDemandee);
  if (!pdf.largeurs.includes(largeur)) return introuvable();
  let chemin: string;
  if (page === "fond") chemin = cheminImageFond(pdf.fond.dossier, largeur, pdf.fond.image);
  else {
    const n = /^\d{1,3}$/.test(page) ? Number(page) : 0;
    /* La page de signatures du PDF officiel n'est jamais montrée : elle est remplacée */
    if (n < 1 || n > pdf.nombrePages || n === pdf.pageSignatures) return introuvable();
    chemin = cheminImagePage(pdf.dossier, n, largeur, pdf.image);
  }
  const { data } = await supabase.storage.from("imports").createSignedUrl(chemin, 300);
  if (!data?.signedUrl) return introuvable();
  /* Redirection gardée quatre minutes par le navigateur (le lien signé en vaut cinq) : pas de rechargement au zoom */
  return new Response(null, { status: 302, headers: { ...PRIVE, Location: data.signedUrl, "Cache-Control": "private, max-age=240" } });
}
