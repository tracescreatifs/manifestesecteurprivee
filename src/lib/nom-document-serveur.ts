import "server-only";

import { cache } from "react";

import { creerClientAdmin } from "@/lib/supabase/admin";

import type { StatutManifeste } from "@/types/database";

import { nomDocument, NOM_PAR_DEFAUT, type NomDocument } from "./nom-document";

/*
  Nom du document pour les pages publiques (connexion, accueil, métadonnées, aperçu de partage) : lu avec la clé
  secrète, une fois par requête. Ce n'est pas une donnée personnelle. Sans configuration ni base (build sans variables),
  ou en cas d'erreur, le nom par défaut est utilisé : rien ne plante.
*/
export const lireNomDocumentPublic = cache(async (): Promise<NomDocument> => {
  try {
    const { data } = await creerClientAdmin()
      .from("manifestes")
      .select("*")
      .order("cree_le", { ascending: true })
      .limit(1)
      .maybeSingle();
    return nomDocument(data);
  } catch {
    return NOM_PAR_DEFAUT;
  }
});

/*
  Chrono de l'accueil public (prompt 13, D152) : statut et date limite du document, lus avec la clé secrète, une fois
  par requête. Ce ne sont pas des données personnelles. null sans configuration, sans base ou en cas d'erreur : l'accueil
  s'affiche alors sans chrono.
*/
export const lireClotureSignaturesPublique = cache(
  async (): Promise<{ statut: StatutManifeste; dateLimite: string } | null> => {
    try {
      const { data } = await creerClientAdmin()
        .from("manifestes")
        .select("statut, date_limite")
        .order("cree_le", { ascending: true })
        .limit(1)
        .maybeSingle();
      return data ? { statut: data.statut, dateLimite: data.date_limite } : null;
    } catch {
      return null;
    }
  },
);
