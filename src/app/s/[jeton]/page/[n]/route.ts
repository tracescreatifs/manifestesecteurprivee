import { servirImagePdf } from "@/lib/pdf/images-ceo";
import { invitationDuJeton, JETON_VALIDE } from "@/lib/signature/serveur";

/*
  Image d'une page du document (mode PDF, prompt 10) pour la lecture du CEO : /s/[jeton]/page/4?l=900,
  ou /s/[jeton]/page/fond?l=900 pour la page de fond des signatures. Le jeton est revalidé à chaque demande.
*/
export const dynamic = "force-dynamic";

export async function GET(requete: Request, { params }: { params: Promise<{ jeton: string; n: string }> }) {
  const { jeton, n } = await params;
  const refus = () => new Response("Image indisponible.", { status: 404, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  if (!JETON_VALIDE.test(jeton)) return refus();
  const invitation = await invitationDuJeton(jeton).catch(() => null);
  if (!invitation) return refus();
  return servirImagePdf(invitation.manifesteId, n, new URL(requete.url).searchParams.get("l"));
}
