/*
  Mode PDF (prompt 10) : validation des données produites dans le navigateur de l'admin (analyse du PDF, page de fond)
  et des réglages envoyés à la création de la version. Le serveur relit aussi le PDF lui-même (pdf-lib) :
  le nombre de pages et leur format ne sont jamais crus sur parole.
*/

import { z } from "zod";

import { LARGEURS_IMAGES, PAGES_MAX, RE_COULEUR } from "./modele";

const couleur = z.string().regex(RE_COULEUR, "Couleur invalide.");
const mm = (min: number, max: number) => z.number().finite().min(min).max(max);

/* analyse.json, écrit par le navigateur à côté du PDF déposé */
export const schemaAnalyse = z.object({
  fichier: z.string().trim().min(1).max(200),
  nombrePages: z.number().int().min(2).max(PAGES_MAX),
  largeurMm: mm(50, 1000),
  hauteurMm: mm(50, 1000),
  largeurs: z.array(z.number().int()).refine((l) => l.length === LARGEURS_IMAGES.length && l.every((x, i) => x === LARGEURS_IMAGES[i])),
  image: z.enum(["webp", "jpg"]),
  textes: z.array(z.string().max(20000)).max(PAGES_MAX),
  numerosDetectes: z.array(z.number().int().min(1).max(PAGES_MAX)).max(PAGES_MAX),
  numeroDetecte: z
    .object({ position: z.enum(["gauche", "centre", "droite"]), basMm: mm(0, 100), taille: mm(4, 30) })
    .nullable(),
  polices: z.array(z.string().max(120)).max(40),
  titreSerif: z.boolean(),
  pageSignaturesProposee: z.number().int().min(1).max(PAGES_MAX).nullable(),
});
export type AnalysePdf = z.infer<typeof schemaAnalyse>;

/* fond.json, écrit par le navigateur à côté de la page de fond */
export const schemaFond = z.object({
  fichier: z.string().trim().min(1).max(200),
  largeurMm: mm(50, 1000),
  hauteurMm: mm(50, 1000),
  image: z.enum(["webp", "jpg"]),
  zone: z.object({ hautMm: mm(0, 400), basMm: mm(0, 400), margeMm: mm(0, 100) }),
  couleurs: z.object({ principale: couleur, accent: couleur }),
});
export type AnalyseFond = z.infer<typeof schemaFond>;

/* Réglages choisis sur l'écran « Vérifier le dépôt » */
export const schemaReglagesPdf = z.object({
  dossier: z.string(),
  fond: z.string(),
  pageSignatures: z.number().int().min(1).max(PAGES_MAX),
  zone: z.object({
    hautMm: mm(0, 400),
    basMm: mm(0, 400),
    margeMm: mm(0, 100),
  }),
  couleurs: z.object({ principale: couleur, accent: couleur }),
  titreSerif: z.boolean(),
  numerotation: z
    .object({
      position: z.enum(["gauche", "centre", "droite"]),
      basMm: mm(2, 60),
      taille: mm(5, 24),
      couleur,
      style: z.enum(["n", "page-n"]),
      debut: z.number().int().min(1).max(PAGES_MAX),
    })
    .nullable(),
  correctionMineure: z.boolean(),
});
export type ReglagesPdf = z.infer<typeof schemaReglagesPdf>;
