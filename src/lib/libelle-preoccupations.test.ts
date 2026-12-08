import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

/*
  « Doléance » devient « Préoccupation » dans tout le texte visible (prompt 12, D151).
  Ce test parcourt toutes les chaînes et tous les textes JSX de src/ avec l'analyseur TypeScript (les commentaires
  sont ignorés) et échoue si le mot « doléance » y apparaît, sous toutes ses formes (avec ou sans accent, majuscule
  ou non). Seuls restent permis les noms techniques, qui ne s'affichent jamais : tables, colonnes, fonctions SQL,
  codes d'action du journal (lettres minuscules, chiffres et _), chemins d'import et adresses (« /admin/doleances »,
  « @/lib/doleances/… »), qui ne changent pas pour que les liens déjà partagés fonctionnent.
*/

const RACINE = join(process.cwd(), "src");
const MOT = /dol[ée]ance/i;

/* Nom technique jamais affiché : identifiant SQL ou code, identifiant HTML, liste de colonnes Supabase, chemin
   d'import ou adresse (sans nom de fichier téléchargé) */
function estTechnique(texte: string): boolean {
  const t = texte.trim();
  if (/^[a-z][A-Za-z0-9_-]*$/.test(t)) return true;
  if (/^[a-z0-9_:(), ]+$/.test(t) && /[,(]/.test(t)) return true;
  if (/^(@\/|\.{1,2}\/|\/)[a-z0-9_\-/[\].?=&]*$/.test(t) && !/\.(csv|pdf|xlsx|zip)\b/.test(t)) return true;
  return false;
}

/* Les noms de fichiers SQL cités dans un message (« 0009_doleances.sql ») ne changent pas : on les retire avant la recherche */
function sansFichiersSql(texte: string): string {
  return texte.replace(/[\w./-]*\.sql\b/g, "");
}

function fichiers(dossier: string): string[] {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = join(dossier, e.name);
    if (e.isDirectory()) return fichiers(chemin);
    return /\.(ts|tsx)$/.test(e.name) && !/\.test\.ts$/.test(e.name) && !e.name.endsWith(".d.ts") ? [chemin] : [];
  });
}

/* Chaînes et textes JSX d'un fichier (les commentaires n'en font pas partie) */
function textes(chemin: string): { texte: string; ligne: number }[] {
  const source = ts.createSourceFile(chemin, readFileSync(chemin, "utf8"), ts.ScriptTarget.Latest, true, chemin.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const sortie: { texte: string; ligne: number }[] = [];
  const visiter = (n: ts.Node) => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n) || ts.isJsxText(n)) {
      const texte = ts.isJsxText(n) ? n.text.trim() : n.text;
      if (texte) sortie.push({ texte, ligne: source.getLineAndCharacterOfPosition(n.getStart()).line + 1 });
    }
    ts.forEachChild(n, visiter);
  };
  visiter(source);
  return sortie;
}

/* Les occurrences visibles du mot dans src/ : « fichier:ligne : texte » */
export function occurrencesVisibles(): string[] {
  return fichiers(RACINE).flatMap((f) =>
    textes(f)
      .filter((t) => MOT.test(sansFichiersSql(t.texte)) && !estTechnique(t.texte))
      .map((t) => `${relative(process.cwd(), f)}:${t.ligne} : ${t.texte}`),
  );
}

describe("libellé « préoccupation » (D151)", () => {
  it("le mot « doléance » n'apparaît dans aucun texte visible de src/", () => {
    expect(occurrencesVisibles()).toEqual([]);
  });

  it("reconnaît une chaîne visible, mais laisse passer les noms techniques", () => {
    for (const visible of ["Doléances", "Vos doléances", "DOLEANCE", "Doleance", "doleances.csv", "/admin/doleances/export.csv", "une doleance", 'attachment; filename="doleances-', "Exécutez supabase/seed/0003_themes_doleances.sql pour les doléances"]) {
      expect(MOT.test(sansFichiersSql(visible)) && !estTechnique(visible), visible).toBe(true);
    }
    for (const technique of ["doleances", "doleance_themes", "deposer_doleance", "carte-doleances", "clotureDoleances", "doleance-erreur-", "id, doleances_cloture", "id, theme_propose, theme:doleance_themes(libelle)", "/admin/doleances", "@/lib/doleances/regles", "./actions-doleances", "/admin/doleances?theme=1"]) {
      expect(estTechnique(technique), technique).toBe(true);
    }
    expect(MOT.test(sansFichiersSql("Exécutez supabase/migrations/0009_doleances.sql dans Supabase"))).toBe(false);
  });
});
