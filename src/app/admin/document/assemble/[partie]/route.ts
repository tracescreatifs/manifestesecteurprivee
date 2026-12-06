import { NextResponse } from "next/server";

import { produireDocumentPdf, rangerEtLier } from "@/lib/pdf/document";
import type { PartiePdf } from "@/lib/pdf/modele";
import { exigerAdminActif } from "@/lib/session-admin";
import { creerClientServeur } from "@/lib/supabase/server";
import { lireManifeste } from "@/lib/texte/serveur";

/*
  « Exporter en PDF » en mode PDF (prompt 10) : le document est assemblé sur le serveur (pdf-lib), sans fenêtre
  d'impression. Complet, texte seul ou annexe seule. Le fichier peut dépasser la limite d'une réponse Vercel (4,5 Mo) :
  il est rangé dans le bucket privé exports (apercus/), puis téléchargé par un lien signé d'une minute.
*/
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const PRIVE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
const PARTIES: Record<string, PartiePdf> = { complet: "complet", texte: "texte", annexe: "annexe" };

const erreur = (texte: string, status: number) =>
  new NextResponse(texte, { status, headers: { ...PRIVE, "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(_requete: Request, { params }: { params: Promise<{ partie: string }> }) {
  const acces = await exigerAdminActif();
  if (!acces.ok) return erreur(acces.erreur, 401);
  const partie = PARTIES[(await params).partie];
  if (!partie) return erreur("Partie inconnue.", 404);

  const supabase = await creerClientServeur();
  const manifeste = await lireManifeste(supabase);
  /* Exports à partir du gel (D117) : en rédaction, le texte n'est pas encore celui que l'on signe */
  if (!manifeste || manifeste.statut === "redaction") return erreur("L'export en PDF est disponible à partir du gel du texte.", 409);

  const r = await produireDocumentPdf(supabase, partie);
  if (!r.ok) return erreur(r.erreur, 500);
  const lien = await rangerEtLier(`apercus/${partie}.pdf`, r.octets, r.nomFichier);
  if (!lien) return erreur("Le PDF n'a pas pu être enregistré. Réessayez.", 500);
  return NextResponse.redirect(lien, { status: 303, headers: PRIVE });
}
