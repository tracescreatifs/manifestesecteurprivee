import "server-only";

import { nomDocument, type NomDocument } from "@/lib/nom-document";
import { donneesPdf } from "@/lib/pdf/serveur";
import { invitationDuJeton, JETON_VALIDE } from "@/lib/signature/serveur";
import { creerClientAdmin } from "@/lib/supabase/admin";
import type { Json, StatutManifeste } from "@/types/database";

import { carteDepuisLigne, codeDepuisErreur, etatCarte, modeleCarte, type Carte, type CodeCarte } from "./modele";
import { lireFond, produireCartesPdf } from "./pdf";

/*
  Carte d'engagement côté CEO (prompt 11) : lecture et écriture avec la clé secrète, après validation du jeton.
  Le navigateur ne reçoit que la carte de ce lien, jamais celle d'un autre CEO.
  Migration 0013 pas encore exécutée, ou base injoignable : la carte n'est simplement pas affichée.
*/

export type CarteCeo = {
  /* ouvert : remplir et modifier ; clos : lecture seule (signatures closes, date limite passée, ou publication) */
  etat: "ouvert" | "clos";
  entreprise: string;
  reference: string;
  /* Valeurs proposées pour une nouvelle carte (reprises de la signature) */
  representant: string;
  fonction: string;
  carte: Carte | null;
  enregistreeLe: string | null;
};

type Contexte = {
  invitationId: string;
  manifesteId: string;
  etat: "pas_ouvert" | "ouvert" | "clos";
  signature: { reference: string; prenom: string; nom: string; fonction: string; entreprise: string };
};

/* Invitation, signature active et ouverture d'un jeton ; null si le lien n'est pas valide, sans signature active ou refusé */
export async function contexteCarte(jeton: string): Promise<Contexte | null> {
  if (!JETON_VALIDE.test(jeton)) return null;
  const invitation = await invitationDuJeton(jeton).catch(() => null);
  if (!invitation || invitation.refusee) return null;
  const supabase = creerClientAdmin();
  const [{ data: manifeste }, { data: signature }] = await Promise.all([
    supabase.from("manifestes").select("statut, date_limite").eq("id", invitation.manifesteId).maybeSingle(),
    supabase
      .from("signatures")
      .select("reference, prenom, nom, fonction, entreprise_nom")
      .eq("invitation_id", invitation.id)
      .is("retiree_le", null)
      .maybeSingle(),
  ]);
  if (!manifeste || !signature) return null;
  const m = manifeste as { statut: StatutManifeste; date_limite: string };
  return {
    invitationId: invitation.id,
    manifesteId: invitation.manifesteId,
    etat: etatCarte(m.statut, m.date_limite, new Date()),
    signature: {
      reference: signature.reference,
      prenom: signature.prenom ?? "",
      nom: signature.nom ?? "",
      fonction: signature.fonction ?? "",
      entreprise: signature.entreprise_nom ?? "",
    },
  };
}

type LigneCarte = Record<string, unknown> & { modifie_le: string };

/* Carte enregistrée d'une invitation ; undefined si la table manque (migration 0013 non exécutée) */
async function lireLigne(invitationId: string): Promise<LigneCarte | null | undefined> {
  const { data, error } = await creerClientAdmin().from("cartes_engagement").select("*").eq("invitation_id", invitationId).maybeSingle();
  if (error) return undefined;
  return (data as LigneCarte | null) ?? null;
}

function versCarteCeo(c: Contexte, ligne: LigneCarte | null): CarteCeo {
  return {
    etat: c.etat === "ouvert" ? "ouvert" : "clos",
    entreprise: c.signature.entreprise,
    reference: c.signature.reference,
    representant: `${c.signature.prenom} ${c.signature.nom}`.trim(),
    fonction: c.signature.fonction,
    carte: ligne ? carteDepuisLigne(ligne) : null,
    enregistreeLe: ligne?.modifie_le ?? null,
  };
}

/* Carte « Votre carte d'engagement » : null sans signature active, avant le gel, ou sans la migration 0013 */
export async function lireCarteCeo(jeton: string): Promise<CarteCeo | null> {
  try {
    const contexte = await contexteCarte(jeton);
    if (!contexte || contexte.etat === "pas_ouvert") return null;
    const ligne = await lireLigne(contexte.invitationId);
    if (ligne === undefined) return null;
    /* Après la clôture, sans carte enregistrée : rien à montrer ni à remplir */
    if (contexte.etat === "clos" && !ligne) return null;
    return versCarteCeo(contexte, ligne);
  } catch {
    return null;
  }
}

/*
  Espace CEO : la carte (null sans signature active) et sa disponibilité (migration 0013 exécutée). La disponibilité
  permet de proposer la carte juste après la signature, avant même que la page ne soit relue.
*/
export async function lireCarteEspace(jeton: string): Promise<{ disponible: boolean; carte: CarteCeo | null }> {
  const carte = await lireCarteCeo(jeton);
  if (carte) return { disponible: true, carte };
  const { error } = await creerClientAdmin().from("cartes_engagement").select("id", { head: true }).limit(1);
  return { disponible: !error, carte: null };
}

/* Écriture par la fonction SQL enregistrer_carte_engagement (une transaction, journalisée, contrôles recommencés) */
export async function enregistrerCarteCeo(
  contexte: Contexte,
  carte: Carte,
  cle: string,
): Promise<{ ok: true; carte: CarteCeo } | { ok: false; code: CodeCarte }> {
  const { error } = await creerClientAdmin().rpc("enregistrer_carte_engagement", {
    p_invitation_id: contexte.invitationId,
    p_carte: carte as unknown as Json,
    p_modele: modeleCarte() as unknown as Json,
    p_cle: cle,
  });
  if (error) return { ok: false, code: codeDepuisErreur(error.message) };
  const ligne = await lireLigne(contexte.invitationId);
  if (!ligne) return { ok: false, code: "echec" };
  return { ok: true, carte: versCarteCeo(contexte, ligne) };
}

/* Document de la version courante (nom et fond des pages de signatures) */
export async function lireCadreDocument(manifesteId: string): Promise<{ nom: NomDocument; pdf: ReturnType<typeof donneesPdf> }> {
  const supabase = creerClientAdmin();
  const [{ data: manifeste }, { data: version }] = await Promise.all([
    supabase.from("manifestes").select("*").eq("id", manifesteId).maybeSingle(),
    supabase.from("manifeste_versions").select("*").eq("manifeste_id", manifesteId).order("numero", { ascending: false }).limit(1).maybeSingle(),
  ]);
  return { nom: nomDocument(manifeste), pdf: donneesPdf(version) };
}

/* PDF de la carte du CEO : null s'il n'y a pas de carte */
export async function pdfCarteCeo(jeton: string): Promise<{ octets: Uint8Array; nomFichier: string } | null> {
  const contexte = await contexteCarte(jeton);
  if (!contexte || contexte.etat === "pas_ouvert") return null;
  const ligne = await lireLigne(contexte.invitationId);
  if (!ligne) return null;
  const { nom, pdf } = await lireCadreDocument(contexte.manifesteId);
  const octets = await produireCartesPdf(
    [{ carte: carteDepuisLigne(ligne), entreprise: contexte.signature.entreprise, reference: contexte.signature.reference, enregistreeLe: ligne.modifie_le }],
    { pdf, fond: await lireFond(pdf), nom },
  );
  return { octets, nomFichier: `Carte-engagement-${contexte.signature.reference}.pdf` };
}
