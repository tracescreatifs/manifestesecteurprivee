import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

import { cheminImageFond, cheminImagePage, type DonneesPdf } from "./modele";

/*
  Mode PDF (prompt 10) : liens signés (une heure) des images d'une version, pour les aperçus de l'admin
  (session de l'admin, bucket privé imports). Les CEO passent par /s/[jeton]/page, qui contrôle leur jeton.
*/
export type LiensImagesPdf = { pages: string[][]; fond: string[] };

export function donneesPdf(version: { format?: string | null; pdf?: unknown } | null | undefined): DonneesPdf | null {
  if (!version || version.format !== "pdf" || !version.pdf || typeof version.pdf !== "object") return null;
  return version.pdf as DonneesPdf;
}

export async function liensImagesPdf(supabase: SupabaseClient<Database>, pdf: DonneesPdf): Promise<LiensImagesPdf> {
  const pages = Array.from({ length: pdf.nombrePages }, (_, i) => pdf.largeurs.map((l) => cheminImagePage(pdf.dossier, i + 1, l, pdf.image)));
  const fond = pdf.largeurs.map((l) => cheminImageFond(pdf.fond.dossier, l, pdf.fond.image));
  const { data } = await supabase.storage.from("imports").createSignedUrls([...pages.flat(), ...fond], 3600);
  const liens = new Map((data ?? []).map((d) => [d.path ?? "", d.signedUrl ?? ""]));
  return { pages: pages.map((p) => p.map((c) => liens.get(c) ?? "")), fond: fond.map((c) => liens.get(c) ?? "") };
}
