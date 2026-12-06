import { writeFile } from "node:fs/promises";

import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";

import type { LigneAnnexeA4 } from "@/lib/signature/annexe";

import { assemblerOctets } from "./assembler";
import { pagesDuDocument, texteNumero, type DonneesPdf } from "./modele";

/*
  Document de test généré ici (jamais un document réel) : 11 pages A4 avec un pied de page,
  la page 8 annonçant les signataires, et une page de fond (en-tête et pied seulement).
*/
const A4 = [595.28, 841.89] as const;

async function pdfDeTest(): Promise<{ document: Uint8Array; fond: Uint8Array }> {
  const doc = await PDFDocument.create();
  const police = await doc.embedFont(StandardFonts.Helvetica);
  for (let n = 1; n <= 11; n++) {
    const page = doc.addPage([...A4]);
    page.drawRectangle({ x: 0, y: A4[1] - 70, width: A4[0], height: 70, color: rgb(0.05, 0.3, 0.25) });
    page.drawText(n === 8 ? "Page de test 8 : signataires" : `Page de test ${n}`, { x: 60, y: 600, size: 22, font: police });
    page.drawText("Pied de page de test", { x: 60, y: 30, size: 9, font: police });
  }
  const fond = await PDFDocument.create();
  const pf = fond.addPage([...A4]);
  pf.drawRectangle({ x: 0, y: A4[1] - 70, width: A4[0], height: 70, color: rgb(0.05, 0.3, 0.25) });
  pf.drawText("Pied de page de test", { x: 60, y: 30, size: 9, font: await fond.embedFont(StandardFonts.Helvetica) });
  return { document: await doc.save(), fond: await fond.save() };
}

const PDF: DonneesPdf = {
  dossier: "pdf/00000000-0000-4000-8000-000000000001",
  fichier: "test.pdf",
  nombrePages: 11,
  largeurMm: 210,
  hauteurMm: 297,
  pageSignatures: 8,
  largeurs: [900, 1800],
  image: "webp",
  textes: [],
  numerosDetectes: [],
  polices: [],
  fond: { dossier: "pdf/00000000-0000-4000-8000-000000000002", largeurMm: 210, hauteurMm: 297, image: "webp" },
  zone: { hautMm: 40, basMm: 28, margeMm: 20 },
  couleurs: { principale: "#0E4B3A", accent: "#C2A14D" },
  titreSerif: true,
  numerotation: { position: "centre", basMm: 10, taille: 9, couleur: "#6A736E", style: "n", debut: 2 },
};

const ligne = (k: number): LigneAnnexeA4 => ({
  cle: `l${k}`,
  prenom: "Prénom",
  nom: `Test ${String(k).padStart(2, "0")}`,
  fonction: "Fonction de test",
  entreprise: `Entreprise de test ${String(k).padStart(2, "0")}`,
  maillon: "Production",
  trace: { vb: "0 0 600 250", d: ["M10 100 Q60 20 120 110 T260 90 L400 120"] },
  signeLe: `2026-11-${String(10 + (k % 18)).padStart(2, "0")}T10:00:00Z`,
});

describe("ordre des pages du document assemblé", () => {
  it("remplace la page de signatures et numérote en continu", () => {
    const complet = pagesDuDocument(PDF, 3);
    expect(complet).toHaveLength(13);
    expect(complet.map((e) => (e.sorte === "pdf" ? `p${e.page}` : `s${e.index}`))).toEqual([
      "p1", "p2", "p3", "p4", "p5", "p6", "p7", "s0", "s1", "s2", "p9", "p10", "p11",
    ]);
    expect(complet.map((e) => e.numero)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(pagesDuDocument(PDF, 3, "texte").map((e) => e.numero)).toEqual([1, 2, 3, 4, 5, 6, 7, 11, 12, 13]);
    expect(pagesDuDocument(PDF, 3, "annexe").map((e) => e.numero)).toEqual([8, 9, 10]);
    expect(texteNumero(1, PDF.numerotation)).toBeNull();
    expect(texteNumero(12, { ...PDF.numerotation!, style: "page-n" })).toBe("Page 12");
  });

  it("assemble le document complet, le texte seul et l'annexe seule", async () => {
    const { document, fond } = await pdfDeTest();
    const lignes = Array.from({ length: 23 }, (_, k) => ligne(k + 1));
    const commun = { document, fond, pdf: PDF, lignes, reglages: { ordre: "entreprise", parPage: 10, lignesVides: 5 } as const, phrase: "Signé à Abu Dhabi, le 10 décembre 2026, et à distance depuis le Sénégal.", titre: "Document de test" };
    const complet = await assemblerOctets({ ...commun, partie: "complet" });
    /* 23 signatures et 5 lignes vides, 10 par page : 3 pages de signatures */
    expect(complet.pages).toBe(13);
    const texte = await assemblerOctets({ ...commun, partie: "texte" });
    expect(texte.pages).toBe(10);
    const annexe = await assemblerOctets({ ...commun, partie: "annexe" });
    expect(annexe.pages).toBe(3);
    if (process.env.ASSEMBLAGE_SORTIE) {
      await writeFile(`${process.env.ASSEMBLAGE_SORTIE}/complet.pdf`, complet.octets);
      await writeFile(`${process.env.ASSEMBLAGE_SORTIE}/texte.pdf`, texte.octets);
      await writeFile(`${process.env.ASSEMBLAGE_SORTIE}/annexe.pdf`, annexe.octets);
      await writeFile(`${process.env.ASSEMBLAGE_SORTIE}/source.pdf`, document);
      await writeFile(`${process.env.ASSEMBLAGE_SORTIE}/fond.pdf`, fond);
    }
  });

  it("refuse un PDF qui ne correspond plus à la version", async () => {
    const { document, fond } = await pdfDeTest();
    await expect(
      assemblerOctets({ document, fond, pdf: { ...PDF, nombrePages: 12 }, partie: "complet", lignes: [], reglages: { ordre: "entreprise", parPage: 10, lignesVides: 0 }, phrase: "", titre: "t" }),
    ).rejects.toThrow("ne correspond plus");
  });
});
