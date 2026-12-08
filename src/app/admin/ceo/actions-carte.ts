"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { CLE_VALIDE, codeDepuisErreur, MESSAGES_CARTE, modeleCarte, validerCarte, type ChampCarte } from "@/lib/carte/modele";
import { exigerAdminActif } from "@/lib/session-admin";
import { creerClientServeur } from "@/lib/supabase/server";
import type { Json } from "@/types/database";

/*
  Saisie d'une carte d'engagement par un admin (prompt 11) : signataire sur place, ou carte remise sur papier.
  zod, admin actif, mêmes règles que le formulaire du CEO, puis la fonction SQL saisir_carte_engagement, appelée avec
  la session de l'admin, qui recontrôle tout (signature active, publication) et journalise la saisie (jamais le contenu).
*/

const schema = z
  .object({
    invitationId: z.string().uuid().nullable(),
    signatureId: z.string().uuid().nullable(),
    cle: z.string().regex(CLE_VALIDE),
    saisie: z.unknown(),
  })
  .refine((e) => (e.invitationId === null) !== (e.signatureId === null));

export type ResultatSaisieCarte = { ok: true } | { ok: false; erreur: string; champs?: Partial<Record<ChampCarte, string>> };

export async function saisirCarte(entree: unknown): Promise<ResultatSaisieCarte> {
  const acces = await exigerAdminActif();
  if (!acces.ok) return { ok: false, erreur: acces.erreur };
  const e = schema.safeParse(entree);
  if (!e.success) return { ok: false, erreur: "Demande invalide. Rechargez la page." };
  const v = validerCarte(e.data.saisie);
  if (!v.ok) return { ok: false, erreur: "Vérifiez la carte : les points à corriger sont signalés.", champs: v.champs };

  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("saisir_carte_engagement", {
    p_invitation_id: e.data.invitationId,
    p_signature_id: e.data.signatureId,
    p_carte: v.carte as unknown as Json,
    p_modele: modeleCarte() as unknown as Json,
    p_cle: e.data.cle,
  });
  if (error) return { ok: false, erreur: MESSAGES_CARTE[codeDepuisErreur(error.message)] };
  revalidatePath("/admin", "layout");
  return { ok: true };
}
