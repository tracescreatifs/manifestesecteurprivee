import { NextResponse } from "next/server";

import { cartesDansLOrdre } from "@/lib/carte/admin";
import { lireFond, produireCartesPdf } from "@/lib/carte/pdf";
import { journaliser } from "@/lib/journal";
import { nomDeFichier, nomDocument } from "@/lib/nom-document";
import { donneesPdf } from "@/lib/pdf/serveur";
import { exigerAdminActif } from "@/lib/session-admin";
import { creerClientServeur } from "@/lib/supabase/server";
import { lireManifeste, lireVersionCourante } from "@/lib/texte/serveur";

/*
  Cartes d'engagement en PDF (prompt 11), pour les admins : une carte (?invitation= ou ?signature=), ou toutes les cartes
  dans un seul PDF, une page par entreprise, dans l'ordre de l'annexe (remise du 10 décembre). L'export de toutes les
  cartes est journalisé. Lecture avec la session de l'admin (RLS) ; page de fond lue avec la clé secrète.
*/
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRIVE = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };

export async function GET(requete: Request) {
  const acces = await exigerAdminActif();
  if (!acces.ok) return NextResponse.json({ ok: false, erreur: acces.erreur }, { status: 401 });

  const params = new URL(requete.url).searchParams;
  const invitation = params.get("invitation");
  const signature = params.get("signature");
  if ((invitation && !UUID.test(invitation)) || (signature && !UUID.test(signature))) {
    return NextResponse.json({ ok: false, erreur: "Demande invalide." }, { status: 400 });
  }

  const supabase = await creerClientServeur();
  const manifeste = await lireManifeste(supabase);
  if (!manifeste) return NextResponse.json({ ok: false, erreur: "Le document n'existe pas encore en base." }, { status: 409 });
  const [{ disponible, cartes }, version] = await Promise.all([cartesDansLOrdre(supabase, manifeste.id), lireVersionCourante(supabase, manifeste.id)]);
  if (!disponible) return NextResponse.json({ ok: false, erreur: "Exécutez la migration 0013 pour les cartes d'engagement." }, { status: 409 });

  const une = invitation || signature;
  const choisies = invitation
    ? cartes.filter((c) => c.invitationId === invitation)
    : signature
      ? cartes.filter((c) => c.signatureId === signature)
      : cartes.filter((c) => c.dansAnnexe);
  if (!choisies.length) return new NextResponse(une ? "Aucune carte d'engagement pour ce signataire." : "Aucune carte d'engagement remplie pour l'instant.", { status: 404, headers: { ...PRIVE, "Content-Type": "text/plain; charset=utf-8" } });

  const pdf = donneesPdf(version);
  const nom = nomDocument(manifeste);
  const octets = await produireCartesPdf(
    choisies.map((c) => ({ carte: c.carte, entreprise: c.entreprise, reference: c.reference || null, enregistreeLe: c.enregistreeLe })),
    { pdf, fond: await lireFond(pdf), nom },
  );

  if (!une) {
    await journaliser({
      acteurType: "admin",
      acteurId: acces.admin.user_id,
      action: "cartes_engagement_exportees",
      cibleType: "manifeste",
      cibleId: manifeste.id,
      details: { format: "pdf", nombre: choisies.length },
    });
  }
  const fichier = une ? `Carte-engagement-${choisies[0].reference || "signataire"}.pdf` : nomDeFichier(nom, "cartes-engagement.pdf");
  return new NextResponse(Buffer.from(octets), {
    headers: {
      ...PRIVE,
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fichier}"`,
      "Content-Length": String(octets.byteLength),
    },
  });
}

