import { describe, expect, it } from "vitest";

import { accord, auNom, ceNom, duNom, LeNom, leNom, nomDocument, NOM_PAR_DEFAUT, pronom } from "./nom-document";

const declaration = nomDocument({
  nom_document: "Déclaration d'Abu Dhabi",
  nom_document_feminin: true,
  titre: "Déclaration d'Abu Dhabi des CEO",
  sous_titre: "Des dirigeants du secteur privé sénégalais de l'eau et de l'assainissement s'engagent",
});
const manifeste = nomDocument({ nom_document: "Manifeste", nom_document_feminin: false });
const appel = nomDocument({ nom_document: "Appel de Dakar", nom_document_feminin: false });

describe("nom du document configurable (D135)", () => {
  it("sans la migration 0012 : le Manifeste", () => {
    expect(nomDocument(null)).toEqual(NOM_PAR_DEFAUT);
    expect(nomDocument({ titre: "x" })).toEqual(NOM_PAR_DEFAUT);
  });

  it("accords au féminin", () => {
    expect(leNom(declaration)).toBe("la Déclaration d'Abu Dhabi");
    expect(LeNom(declaration)).toBe("La Déclaration d'Abu Dhabi");
    expect(duNom(declaration)).toBe("de la Déclaration d'Abu Dhabi");
    expect(auNom(declaration)).toBe("à la Déclaration d'Abu Dhabi");
    expect(ceNom(declaration)).toBe("cette Déclaration d'Abu Dhabi");
    expect(pronom(declaration)).toBe("la");
    expect(accord(declaration, "présenté")).toBe("présentée");
    expect(declaration.titre).toBe("Déclaration d'Abu Dhabi des CEO");
  });

  it("accords au masculin, et élision devant une voyelle", () => {
    expect(leNom(manifeste)).toBe("le Manifeste");
    expect(duNom(manifeste)).toBe("du Manifeste");
    expect(auNom(manifeste)).toBe("au Manifeste");
    expect(accord(manifeste, "présenté")).toBe("présenté");
    expect(leNom(appel)).toBe("l'Appel de Dakar");
    expect(duNom(appel)).toBe("de l'Appel de Dakar");
    expect(ceNom(appel)).toBe("cet Appel de Dakar");
  });
});
