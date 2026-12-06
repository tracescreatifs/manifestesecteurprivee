"use server";

import { z } from "zod";

import { CLE_VALIDE, MESSAGES_CARTE, validerCarte, type ChampCarte } from "@/lib/carte/modele";
import { contexteCarte, enregistrerCarteCeo, type CarteCeo } from "@/lib/carte/serveur";
import { JETON_VALIDE } from "@/lib/signature/serveur";

/*
  Carte d'engagement du CEO (prompt 11). L'action revalide le jeton, la signature active et l'ouverture, valide la
  carte (mêmes règles que le navigateur), puis écrit avec la clé secrète par la fonction SQL, qui recontrôle tout.
  Le CEO n'a aucun accès direct aux tables. Le jeton n'apparaît jamais dans le journal ni dans les messages.
*/

const schemaJeton = z.string().regex(JETON_VALIDE);
const schemaCle = z.string().regex(CLE_VALIDE);

export type ResultatCarte =
  | { ok: true; carte: CarteCeo }
  | { ok: false; erreur: string; champs?: Partial<Record<ChampCarte, string>> };

export async function enregistrerMaCarte(entree: { jeton: string; cle: string; saisie: unknown }): Promise<ResultatCarte> {
  if (!schemaJeton.safeParse(entree.jeton).success) return { ok: false, erreur: MESSAGES_CARTE.lien_invalide };
  if (!schemaCle.safeParse(entree.cle).success) return { ok: false, erreur: MESSAGES_CARTE.cle_invalide };
  const contexte = await contexteCarte(entree.jeton);
  if (!contexte) return { ok: false, erreur: MESSAGES_CARTE.non_signataire };
  if (contexte.etat === "pas_ouvert") return { ok: false, erreur: MESSAGES_CARTE.pas_ouvert };
  if (contexte.etat === "clos") return { ok: false, erreur: MESSAGES_CARTE.cartes_closes };

  const v = validerCarte(entree.saisie);
  if (!v.ok) return { ok: false, erreur: "Vérifiez votre carte : les points à corriger sont signalés.", champs: v.champs };

  const r = await enregistrerCarteCeo(contexte, v.carte, entree.cle);
  return r.ok ? { ok: true, carte: r.carte } : { ok: false, erreur: MESSAGES_CARTE[r.code] };
}
