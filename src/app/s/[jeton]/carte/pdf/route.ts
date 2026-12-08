import { pdfCarteCeo } from "@/lib/carte/serveur";
import { JETON_VALIDE } from "@/lib/signature/serveur";

/*
  Carte d'engagement en PDF (prompt 11), téléchargée depuis le lien du CEO : le jeton est revalidé, puis la page est
  produite à partir de la carte enregistrée (date imprimée : celle de l'enregistrement). Aucun accès sans signature active.
*/

export const dynamic = "force-dynamic";

const ENTETES_PRIVES = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
};

export async function GET(_requete: Request, { params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params;
  const introuvable = () =>
    new Response("Aucune carte d'engagement pour ce lien.", { status: 404, headers: { ...ENTETES_PRIVES, "Content-Type": "text/plain; charset=utf-8" } });
  if (!JETON_VALIDE.test(jeton)) return introuvable();

  const fichier = await pdfCarteCeo(jeton).catch(() => null);
  if (!fichier) return introuvable();
  return new Response(Buffer.from(fichier.octets), {
    headers: {
      ...ENTETES_PRIVES,
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fichier.nomFichier}"`,
      "Content-Length": String(fichier.octets.byteLength),
    },
  });
}
