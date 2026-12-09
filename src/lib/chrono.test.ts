import { describe, expect, it } from "vitest";

import { formaterDateLimiteComplete } from "./ceo/message";
import {
  ANNONCES,
  chronoVisible,
  chronoVisibleAdmin,
  delaiProchaineSeconde,
  ecartHorloge,
  formaterCarte,
  formaterCourt,
  formaterLong,
  palier,
  resteMs,
} from "./chrono";

/* Date limite de test : 10 décembre 2026 à 12 h 30, heure de Dakar (UTC+0) */
const LIMITE = "2026-12-10T12:30:00Z";
const S = 1000;
const MIN = 60 * S;
const H = 60 * MIN;
const duree = (h: number, m: number, s: number) => h * H + m * MIN + s * S;

describe("chrono de clôture : durée restante (D152)", () => {
  it("calcule la durée restante à l'heure du serveur, jamais négative", () => {
    const serveur = Date.parse(LIMITE) - duree(18, 32, 5);
    expect(resteMs(LIMITE, serveur, 0)).toBe(duree(18, 32, 5));
    expect(resteMs(LIMITE, Date.parse(LIMITE), 0)).toBe(0);
    expect(resteMs(LIMITE, Date.parse(LIMITE) + 5 * MIN, 0)).toBe(0);
    expect(resteMs("pas une date", serveur, 0)).toBe(0);
  });

  it("corrige l'écart entre l'horloge du téléphone et celle du serveur", () => {
    const serveurIso = new Date(Date.parse(LIMITE) - duree(18, 32, 5)).toISOString();
    /* Téléphone en avance de 2 heures, puis en retard de 7 minutes : la durée affichée reste la vraie */
    for (const decalage of [2 * H, -7 * MIN]) {
      const telephone = Date.parse(serveurIso) + decalage;
      const ecart = ecartHorloge(serveurIso, telephone);
      expect(ecart).toBe(-decalage);
      expect(resteMs(LIMITE, telephone, ecart)).toBe(duree(18, 32, 5));
      /* Dix secondes plus tard, sur le téléphone */
      expect(resteMs(LIMITE, telephone + 10 * S, ecart)).toBe(duree(18, 31, 55));
    }
    /* Heure du serveur illisible : aucun écart appliqué */
    expect(ecartHorloge("", 1234)).toBe(0);
  });

  it("paliers : moins d'une heure, moins de 15 minutes, clôture", () => {
    expect(palier(duree(18, 32, 5))).toBe("normal");
    expect(palier(H + 1)).toBe("normal");
    expect(palier(H)).toBe("heure");
    expect(palier(duree(0, 42, 10))).toBe("heure");
    expect(palier(15 * MIN + 1)).toBe("heure");
    expect(palier(15 * MIN)).toBe("quart");
    expect(palier(1)).toBe("quart");
    expect(palier(0)).toBe("clos");
    expect(ANNONCES.normal).toBe("");
    expect(ANNONCES.heure).toBe("Il reste moins d'une heure pour signer");
    expect(ANNONCES.quart).toBe("Il reste moins de 15 minutes pour signer");
    expect(ANNONCES.clos).toBe("Les signatures sont closes");
  });

  it("prochain changement de seconde : jamais plus d'une seconde, jamais 0", () => {
    expect(delaiProchaineSeconde(duree(1, 0, 5) + 250)).toBe(250);
    expect(delaiProchaineSeconde(duree(1, 0, 5))).toBe(1000);
    expect(delaiProchaineSeconde(duree(1, 0, 5) + 10)).toBe(50);
  });
});

describe("chrono de clôture : formatage en français (D152)", () => {
  it("forme longue et forme courte, chiffres sur deux positions", () => {
    expect(formaterLong(duree(18, 32, 5))).toBe("Il reste 18 h 32 min 05 s pour signer");
    expect(formaterCourt(duree(18, 32, 5))).toBe("18 h 32 min 05 s");
    expect(formaterLong(duree(1, 0, 0))).toBe("Il reste 1 h 00 min 00 s pour signer");
    expect(formaterLong(duree(0, 42, 10))).toBe("Il reste 42 min 10 s pour signer");
    expect(formaterCourt(duree(0, 42, 10))).toBe("42 min 10 s");
    expect(formaterLong(duree(0, 0, 45))).toBe("Il reste 45 s pour signer");
    /* La veille : les heures restent en un seul nombre jusqu'à 48 heures */
    expect(formaterCourt(duree(30, 4, 9))).toBe("30 h 04 min 09 s");
    expect(formaterCourt(duree(75, 12, 5))).toBe("3 jours 03 h 12 min 05 s");
  });

  it("secondes arrondies au-dessus : « 0 s » ne s'affiche jamais avant la clôture", () => {
    expect(formaterCourt(999)).toBe("1 s");
    expect(formaterCourt(duree(0, 59, 59) + 1)).toBe("1 h 00 min 00 s");
    expect(formaterLong(0)).toBe("Les signatures sont closes");
  });

  it("carte d'engagement : sans les secondes", () => {
    expect(formaterCarte(duree(18, 32, 5))).toBe("Votre carte d'engagement reste modifiable encore 18 h 32 min");
    expect(formaterCarte(duree(0, 42, 59))).toBe("Votre carte d'engagement reste modifiable encore 42 min");
    expect(formaterCarte(30 * S)).toBe("Votre carte d'engagement reste modifiable encore moins d'une minute");
    expect(formaterCarte(0)).toBe("Les signatures sont closes");
  });

  it("aucun point d'exclamation, aucun tiret long ni demi-cadratin", () => {
    const textes = [
      ...Object.values(ANNONCES),
      ...[duree(18, 32, 5), duree(0, 42, 10), 45 * S, 0, duree(75, 0, 0)].flatMap((ms) => [formaterLong(ms), formaterCourt(ms), formaterCarte(ms)]),
    ];
    for (const t of textes) expect(t, t).not.toMatch(/[!–—]/);
  });

  it("la date limite est affichée à Dakar et à Abu Dhabi", () => {
    expect(formaterDateLimiteComplete(LIMITE)).toEqual({
      longue: "10 décembre à 12 h 30, heure de Dakar (16 h 30 à Abu Dhabi)",
      dakar: "10 décembre à 12 h 30, heure de Dakar",
      abuDhabi: "16 h 30 à Abu Dhabi",
    });
  });
});

describe("chrono de clôture : où il s'affiche (D152)", () => {
  const avant = new Date(Date.parse(LIMITE) - duree(18, 32, 5));
  const apres = new Date(Date.parse(LIMITE) + S);

  it("seulement quand le document est gelé et que la date limite n'est pas passée", () => {
    expect(chronoVisible("gele", LIMITE, avant)).toBe(true);
    expect(chronoVisible("gele", LIMITE, new Date(LIMITE))).toBe(false);
    expect(chronoVisible("gele", LIMITE, apres)).toBe(false);
    for (const statut of ["redaction", "clos", "publie"] as const) {
      expect(chronoVisible(statut, LIMITE, avant), statut).toBe(false);
    }
  });

  it("admin : seulement sous 48 heures (au-delà, « N jours restants » reste affiché)", () => {
    expect(chronoVisibleAdmin("gele", LIMITE, avant)).toBe(true);
    expect(chronoVisibleAdmin("gele", LIMITE, new Date(Date.parse(LIMITE) - 48 * H + S))).toBe(true);
    expect(chronoVisibleAdmin("gele", LIMITE, new Date(Date.parse(LIMITE) - 48 * H))).toBe(false);
    expect(chronoVisibleAdmin("gele", LIMITE, new Date(Date.parse(LIMITE) - 5 * 24 * H))).toBe(false);
    expect(chronoVisibleAdmin("gele", LIMITE, apres)).toBe(false);
    for (const statut of ["redaction", "clos", "publie"] as const) {
      expect(chronoVisibleAdmin(statut, LIMITE, avant), statut).toBe(false);
    }
  });
});
