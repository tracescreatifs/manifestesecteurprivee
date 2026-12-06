import { describe, expect, it } from "vitest";

import {
  carteDepuisLigne,
  codeDepuisErreur,
  etatCarte,
  formaterFcfa,
  lireNombre,
  modeleCarte,
  regrouperChiffres,
  resumeCarte,
  saisieDepuisCarte,
  saisieVide,
  validerCarte,
  type SaisieCarte,
} from "./modele";

const base = (): SaisieCarte => saisieVide("Awa Diop", "Directrice générale");

describe("nombres", () => {
  it("lit les séparateurs de milliers et refuse les décimales", () => {
    expect(lireNombre("25 000 000")).toBe(25_000_000);
    expect(lireNombre("25 000")).toBe(25_000);
    expect(lireNombre("25.000.000")).toBe(25_000_000);
    expect(lireNombre("")).toBeNull();
    expect(lireNombre("12,5 millions")).toBe("invalide");
    expect(lireNombre("-5")).toBe("invalide");
  });
  it("regroupe pendant la frappe et formate en FCFA avec des espaces simples", () => {
    expect(regrouperChiffres("0025000000")).toBe("25 000 000");
    expect(regrouperChiffres("abc")).toBe("");
    expect(formaterFcfa(1500000)).toBe("1 500 000 FCFA");
  });
});

describe("validerCarte", () => {
  it("exige au moins un engagement, le représentant et sa fonction", () => {
    const r = validerCarte({ ...base(), representant: " ", representant_fonction: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.champs.engagements).toBe("Cochez au moins un engagement.");
      expect(r.champs.representant).toBeDefined();
      expect(r.champs.representant_fonction).toBeDefined();
    }
  });

  it("efface les précisions des engagements non cochés et lit les montants", () => {
    const r = validerCarte({
      ...base(),
      financement: true,
      financement_montant: "250 000 000",
      capital: false,
      capital_precision: "ignorée",
      gestion_eau: false,
      eau_pertes: true,
      attentes: "  Des partenariats  ",
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.carte.financement_montant).toBe(250_000_000);
      expect(r.carte.capital_precision).toBeNull();
      expect(r.carte.eau_pertes).toBe(false);
      expect(r.carte.attentes).toBe("Des partenariats");
    }
  });

  it("refuse plus de femmes ou de jeunes que d'emplois, et un montant invalide", () => {
    const r = validerCarte({
      ...base(),
      emplois: true,
      emplois_total: "10",
      emplois_femmes: "11",
      emplois_jeunes: "12",
      rse: true,
      rse_montant: "12,5",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.champs.emplois_femmes).toMatch(/femmes/);
      expect(r.champs.emplois_jeunes).toMatch(/jeunes/);
      expect(r.champs.rse_montant).toMatch(/montant/);
    }
  });

  it("exige un état pour l'intégrité et un choix pour l'eau et les groupes", () => {
    const r = validerCarte({ ...base(), integrite: true, gestion_eau: true, groupes: true });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.champs.integrite_etat).toBeDefined();
      expect(r.champs.gestion_eau).toBeDefined();
      expect(r.champs.groupes).toBeDefined();
    }
  });

  it("limite les attentes à 600 caractères", () => {
    const r = validerCarte({ ...base(), capacites: true, attentes: "a".repeat(601) });
    expect(r.ok).toBe(false);
  });

  it("refuse une saisie mal formée sans planter", () => {
    expect(validerCarte(null).ok).toBe(false);
    expect(validerCarte({ ...base(), financement: "oui" }).ok).toBe(false);
  });
});

describe("résumé et aller-retour", () => {
  it("liste les engagements cochés dans l'ordre de l'annexe, avec leur numéro et leurs précisions", () => {
    const r = validerCarte({
      ...base(),
      groupes: true,
      groupe_fonds_bleu: true,
      groupe_paiements: true,
      emplois: true,
      emplois_total: "40",
      emplois_femmes: "10",
      integrite: true,
      integrite_etat: "en_cours",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const resume = resumeCarte(r.carte);
    expect(resume.map((l) => l.numero)).toEqual([4, 5, 10]);
    expect(resume[0].details).toEqual(["40 emplois, dont 10 femmes"]);
    expect(resume[1].details).toEqual(["En cours d'adoption"]);
    expect(resume[2].details).toEqual(["Fonds Bleu, Paiements"]);
  });

  it("relit une ligne de la base (montant bigint en texte) et la remet dans le formulaire", () => {
    const carte = carteDepuisLigne({
      representant: "Awa Diop",
      representant_fonction: "DG",
      rse: true,
      rse_montant: "5000000",
      secteur: null,
    });
    expect(carte.rse_montant).toBe(5_000_000);
    expect(carte.financement).toBe(false);
    expect(saisieDepuisCarte(carte).rse_montant).toBe("5 000 000");
  });

  it("historise la version et les libellés", () => {
    const m = modeleCarte();
    expect(m.version).toMatch(/annexe-2/);
    expect(m.libelles.rse).toMatch(/O'lèle/);
  });
});

describe("ouverture et erreurs", () => {
  it("ferme la carte à la date limite, à la clôture et à la publication", () => {
    const avant = new Date("2026-12-09T12:00:00Z");
    const apres = new Date("2026-12-10T00:00:00Z");
    expect(etatCarte("gele", "2026-12-09T23:59:00Z", avant)).toBe("ouvert");
    expect(etatCarte("gele", "2026-12-09T23:59:00Z", apres)).toBe("clos");
    expect(etatCarte("clos", "2026-12-20T23:59:00Z", avant)).toBe("clos");
    expect(etatCarte("publie", "2026-12-20T23:59:00Z", avant)).toBe("clos");
    expect(etatCarte("redaction", "2026-12-20T23:59:00Z", avant)).toBe("pas_ouvert");
  });
  it("traduit les erreurs SQL, et la migration absente", () => {
    expect(codeDepuisErreur("cartes_closes")).toBe("cartes_closes");
    expect(codeDepuisErreur("Could not find the function public.enregistrer_carte_engagement in the schema cache")).toBe("indisponible");
    expect(codeDepuisErreur("autre chose")).toBe("echec");
  });
});
