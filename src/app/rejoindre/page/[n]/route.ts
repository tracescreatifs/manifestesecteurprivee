import { servirImagePdf } from "@/lib/pdf/images-ceo";
import { creerClientAdmin } from "@/lib/supabase/admin";

/*
  Image d'une page du document (mode PDF, prompt 10) pour la page du lien ouvert (/rejoindre), qui montre déjà le
  texte avant l'inscription : servie seulement tant que le lien ouvert est actif, et jamais avant le gel.
*/
export const dynamic = "force-dynamic";

export async function GET(requete: Request, { params }: { params: Promise<{ n: string }> }) {
  const { n } = await params;
  const { data: manifeste } = await creerClientAdmin()
    .from("manifestes")
    .select("id, lien_ouvert_actif")
    .order("cree_le", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (!manifeste?.lien_ouvert_actif) {
    return new Response("Image indisponible.", { status: 404, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  }
  return servirImagePdf(manifeste.id, n, new URL(requete.url).searchParams.get("l"));
}
