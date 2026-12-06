import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";

import type { DonneesPdf } from "@/lib/pdf/modele";

import { validerCarte, saisieVide } from "./modele";
import { produireCartesPdf } from "./pdf";

/* Données de test générées ici (jamais réelles) : une page de fond A4 et deux cartes */
const A4 = [595.28, 841.89] as const;

async function fondDeTest(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([...A4]);
  page.drawRectangle({ x: 0, y: A4[1] - 90, width: A4[0], height: 90, color: rgb(0.05, 0.3, 0.25) });
  page.drawText("Pied de page de test", { x: 60, y: 30, size: 9, font: await doc.embedFont(StandardFonts.Helvetica) });
  return doc.save();
}

const PDF = {
  fond: { dossier: "pdf/00000000-0000-4000-8000-000000000002", largeurMm: 210, hauteurMm: 297, image: "webp" },
  zone: { hautMm: 40, basMm: 25, margeMm: 20 },
  couleurs: { principale: "#0E4B3A", accent: "#C2A14D" },
  titreSerif: true,
} as unknown as DonneesPdf;

const NOM = { court: "Déclaration d'Abu Dhabi", feminin: true, titre: "Déclaration d'Abu Dhabi des CEO", sousTitre: "" };

function carteDeTest(longue: boolean) {
  const r = validerCarte({
    ...saisieVide("Prénom Test", "Directeur de test"),
    secteur: "Forage de test",
    financement: true,
    financement_montant: "250000000",
    capital: true,
    capital_precision: longue ? "Précision de test ".repeat(11) : "Autoroutes de l'eau",
    emplois: true,
    emplois_total: "40",
    emplois_femmes: "10",
    emplois_jeunes: "20",
    integrite: true,
    integrite_etat: "en_place",
    gestion_eau: true,
    eau_pertes: true,
    eau_solaire: true,
    partage: true,
    partage_precision: longue ? "Expertise de test ".repeat(22) : "Forage solaire",
    rse: true,
    rse_montant: "5000000",
    groupes: true,
    groupe_fonds_bleu: true,
    attentes: longue ? "Attente de test ".repeat(37) : "Des partenariats de test",
  });
  if (!r.ok) throw new Error(JSON.stringify(r.champs));
  return r.carte;
}

describe("produireCartesPdf", () => {
  it("produit une page par carte, sur la page de fond, même avec des précisions longues", async () => {
    const octets = await produireCartesPdf(
      [
        { carte: carteDeTest(false), entreprise: "Entreprise de test", reference: "MSP-2026-0001", enregistreeLe: "2026-12-08T10:30:00Z" },
        { carte: carteDeTest(true), entreprise: "Autre entreprise de test", reference: null, enregistreeLe: "2026-12-08T11:00:00Z" },
      ],
      { pdf: PDF, fond: await fondDeTest(), nom: NOM },
    );
    const doc = await PDFDocument.load(octets);
    expect(doc.getPageCount()).toBe(2);
    if (process.env.SORTIE_CARTE) await import("node:fs/promises").then((fs) => fs.writeFile(process.env.SORTIE_CARTE as string, octets));
  });

  it("produit une page blanche avec le filet du document sans PDF officiel (mode Word)", async () => {
    const octets = await produireCartesPdf(
      [{ carte: carteDeTest(false), entreprise: "Entreprise de test", reference: "MSP-2026-0002", enregistreeLe: "2026-12-08T10:30:00Z" }],
      { pdf: null, fond: null, nom: NOM },
    );
    expect((await PDFDocument.load(octets)).getPageCount()).toBe(1);
  });
});
