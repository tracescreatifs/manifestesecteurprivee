import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { estTrace } from "@/lib/ceo/serveur";
import { reglagesDuManifeste, trierAnnexe, type LigneAnnexeA4 } from "@/lib/signature/annexe";
import type { Database } from "@/types/database";

import { carteDepuisLigne, ENGAGEMENTS, type Carte, type CleEngagement } from "./modele";

/*
  Cartes d'engagement côté admin (prompt 11) : lues avec la session de l'admin (RLS : admins actifs seulement).
  Sans la migration 0013, la table manque : disponible vaut faux et l'interface n'affiche rien de la carte.
*/

type Client = SupabaseClient<Database>;

export type CarteAdmin = {
  id: string;
  invitationId: string | null;
  signatureId: string | null;
  carte: Carte;
  entreprise: string;
  enregistreeLe: string;
  creeLe: string;
  /* Dernier enregistrement : par le CEO (son lien) ou saisi par un admin */
  auteur: "ceo" | "admin";
  saisiePar: string | null;
  modeleVersion: string;
};

export type CartesAdmin = {
  disponible: boolean;
  parInvitation: Record<string, CarteAdmin>;
  parSignature: Record<string, CarteAdmin>;
};

type LigneTable = Database["public"]["Tables"]["cartes_engagement"]["Row"];

export async function lireCartes(supabase: Client, manifesteId: string): Promise<CartesAdmin> {
  const [{ data, error }, { data: admins }] = await Promise.all([
    supabase.from("cartes_engagement").select("*").eq("manifeste_id", manifesteId),
    supabase.from("admins").select("user_id, prenom, nom"),
  ]);
  if (error) return { disponible: false, parInvitation: {}, parSignature: {} };
  const noms = new Map((admins ?? []).map((a) => [a.user_id, `${a.prenom} ${a.nom}`.trim()]));
  const parInvitation: Record<string, CarteAdmin> = {};
  const parSignature: Record<string, CarteAdmin> = {};
  for (const l of (data ?? []) as LigneTable[]) {
    const c: CarteAdmin = {
      id: l.id,
      invitationId: l.invitation_id,
      signatureId: l.signature_id,
      carte: carteDepuisLigne(l as unknown as Record<string, unknown>),
      entreprise: l.entreprise_nom,
      enregistreeLe: l.modifie_le,
      creeLe: l.cree_le,
      auteur: l.auteur_type,
      saisiePar: l.saisie_par ? (noms.get(l.saisie_par) ?? "Admin supprimé") : null,
      modeleVersion: l.modele_version,
    };
    if (l.invitation_id) parInvitation[l.invitation_id] = c;
    if (l.signature_id) parSignature[l.signature_id] = c;
  }
  return { disponible: true, parInvitation, parSignature };
}

/*
  Cartes des signataires de l'annexe (signatures validées et non retirées), dans l'ordre de l'annexe (réglage D69),
  avec la référence de la signature. Sert au PDF de toutes les cartes et à l'export CSV.
*/
export type CarteDansAnnexe = CarteAdmin & { reference: string; signataire: string; maillon: string; signeLe: string; dansAnnexe: boolean };

export async function cartesDansLOrdre(supabase: Client, manifesteId: string): Promise<{ disponible: boolean; cartes: CarteDansAnnexe[] }> {
  const [cartes, { data: signatures }, { data: manifeste }] = await Promise.all([
    lireCartes(supabase, manifesteId),
    supabase
      .from("signatures")
      .select("id, invitation_id, reference, prenom, nom, fonction, entreprise_nom, maillon_libelle, trace, signe_le, validee")
      .eq("manifeste_id", manifesteId)
      .is("retiree_le", null),
    supabase.from("manifestes").select("*").eq("id", manifesteId).maybeSingle(),
  ]);
  if (!cartes.disponible) return { disponible: false, cartes: [] };
  type Rangee = LigneAnnexeA4 & { carte: CarteAdmin; reference: string; dansAnnexe: boolean };
  const rangees: Rangee[] = [];
  const vues = new Set<string>();
  for (const s of signatures ?? []) {
    const carte = (s.invitation_id ? cartes.parInvitation[s.invitation_id] : undefined) ?? cartes.parSignature[s.id];
    if (!carte) continue;
    vues.add(carte.id);
    rangees.push({
      cle: s.id,
      prenom: s.prenom ?? "",
      nom: s.nom ?? "",
      fonction: s.fonction ?? "",
      entreprise: s.entreprise_nom ?? carte.entreprise,
      maillon: s.maillon_libelle ?? "",
      trace: estTrace(s.trace) ? s.trace : null,
      signeLe: s.signe_le,
      carte,
      reference: s.reference,
      dansAnnexe: s.validee,
    });
  }
  const ordre = reglagesDuManifeste(manifeste ?? {}).ordre;
  const triees = trierAnnexe(rangees, ordre);
  /* Les signatures en attente de validation viennent après l'annexe ; les cartes dont la signature a été retirée, en dernier */
  const versCarte = (r: Rangee): CarteDansAnnexe => ({
    ...r.carte,
    reference: r.reference,
    signataire: `${r.prenom} ${r.nom}`.trim(),
    maillon: r.maillon,
    signeLe: r.signeLe,
    dansAnnexe: r.dansAnnexe,
  });
  const orphelines: CarteDansAnnexe[] = [...Object.values(cartes.parInvitation), ...Object.values(cartes.parSignature)]
    .filter((c) => !vues.has(c.id))
    .map((c) => ({ ...c, reference: "", signataire: c.carte.representant, maillon: "", signeLe: "", dansAnnexe: false }));
  return {
    disponible: true,
    cartes: [...triees.filter((r) => r.dansAnnexe).map(versCarte), ...triees.filter((r) => !r.dansAnnexe).map(versCarte), ...orphelines],
  };
}

/* Tableau de bord : cartes remplies, engagements les plus cochés, totaux indicatifs (signataires de l'annexe seulement) */
export type StatistiquesCartes = {
  remplies: number;
  signataires: number;
  engagements: { cle: CleEngagement; nombre: number }[];
  financement: number;
  rse: number;
  emplois: number;
  femmes: number;
  jeunes: number;
};

export function statistiquesCartes(cartes: Carte[], signataires: number): StatistiquesCartes {
  const somme = (f: (c: Carte) => number | null) => cartes.reduce((s, c) => s + (f(c) ?? 0), 0);
  return {
    remplies: cartes.length,
    signataires,
    engagements: ENGAGEMENTS.map((cle) => ({ cle, nombre: cartes.filter((c) => c[cle]).length }))
      .filter((e) => e.nombre > 0)
      .sort((a, b) => b.nombre - a.nombre),
    financement: somme((c) => c.financement_montant),
    rse: somme((c) => c.rse_montant),
    emplois: somme((c) => c.emplois_total),
    femmes: somme((c) => c.emplois_femmes),
    jeunes: somme((c) => c.emplois_jeunes),
  };
}

export async function lireStatistiquesCartes(supabase: Client, manifesteId: string): Promise<StatistiquesCartes | null> {
  const { disponible, cartes } = await cartesDansLOrdre(supabase, manifesteId);
  if (!disponible) return null;
  const { count } = await supabase
    .from("signatures")
    .select("id", { count: "exact", head: true })
    .eq("manifeste_id", manifesteId)
    .eq("validee", true)
    .is("retiree_le", null);
  return statistiquesCartes(
    cartes.filter((c) => c.dansAnnexe).map((c) => c.carte),
    count ?? 0,
  );
}
