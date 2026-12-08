import { NextResponse } from "next/server";

import { cartesDansLOrdre } from "@/lib/carte/admin";
import { LIBELLES_CARTE, LIBELLES_COURTS } from "@/lib/carte/modele";
import { dateHeureDakar, tableauCsv } from "@/lib/csv";
import { journaliser } from "@/lib/journal";
import { nomDeFichier, nomDocument } from "@/lib/nom-document";
import { exigerAdminActif } from "@/lib/session-admin";
import { creerClientServeur } from "@/lib/supabase/server";
import { lireManifeste } from "@/lib/texte/serveur";

/*
  Export CSV des cartes d'engagement (prompt 11), admins seulement, journalisé : une ligne par entreprise, une colonne
  par engagement (Oui ou vide), puis ses précisions. Ordre de l'annexe, puis les signatures en attente de validation.
*/
export const dynamic = "force-dynamic";

const oui = (b: boolean) => (b ? "Oui" : "");

export async function GET() {
  const acces = await exigerAdminActif();
  if (!acces.ok) return NextResponse.json({ ok: false, erreur: acces.erreur }, { status: 401 });

  const supabase = await creerClientServeur();
  const manifeste = await lireManifeste(supabase);
  if (!manifeste) return NextResponse.json({ ok: false, erreur: "Le document n'existe pas encore en base." }, { status: 409 });
  const { disponible, cartes } = await cartesDansLOrdre(supabase, manifeste.id);
  if (!disponible) return NextResponse.json({ ok: false, erreur: "Exécutez la migration 0013 pour les cartes d'engagement." }, { status: 409 });

  const L = LIBELLES_CARTE;
  const C = LIBELLES_COURTS;
  const entetes = [
    "Entreprise",
    "Référence de la signature",
    "Dans l'annexe",
    "Signataire",
    "Maillon",
    L.secteur,
    L.representant,
    L.representant_fonction,
    `1. ${C.financement}`,
    "Montant indicatif du financement (FCFA)",
    `2. ${C.capital}`,
    "Précision (capital)",
    `3. ${C.mutualisation}`,
    "Précision (mutualisation)",
    `4. ${C.emplois}`,
    "Emplois (nombre indicatif)",
    "Dont femmes",
    "Dont jeunes",
    `5. ${C.integrite}`,
    "État de la politique",
    `6. ${C.gestion_eau}`,
    L.eau_pertes,
    L.eau_reutilisation,
    L.eau_solaire,
    `7. ${C.partage}`,
    "Précision (solution ou expertise)",
    `8. ${C.capacites}`,
    `9. ${C.rse}`,
    "Montant indicatif RSE (FCFA)",
    `10. ${C.groupes}`,
    L.groupe_fonds_bleu,
    L.groupe_contenu_local,
    L.groupe_paiements,
    "Attentes en retour",
    "Enregistrée le (Dakar)",
    "Saisie",
    "Version du modèle",
  ];
  const lignes = cartes.map(({ carte: c, ...x }) => [
    x.entreprise,
    x.reference,
    x.dansAnnexe ? "Oui" : x.reference ? "En attente de validation" : "Signature retirée",
    x.signataire,
    x.maillon,
    c.secteur,
    c.representant,
    c.representant_fonction,
    oui(c.financement),
    c.financement_montant,
    oui(c.capital),
    c.capital_precision,
    oui(c.mutualisation),
    c.mutualisation_precision,
    oui(c.emplois),
    c.emplois_total,
    c.emplois_femmes,
    c.emplois_jeunes,
    oui(c.integrite),
    c.integrite_etat === "en_place" ? L.integrite_en_place : c.integrite_etat === "en_cours" ? L.integrite_en_cours : "",
    oui(c.gestion_eau),
    oui(c.eau_pertes),
    oui(c.eau_reutilisation),
    oui(c.eau_solaire),
    oui(c.partage),
    c.partage_precision,
    oui(c.capacites),
    oui(c.rse),
    c.rse_montant,
    oui(c.groupes),
    oui(c.groupe_fonds_bleu),
    oui(c.groupe_contenu_local),
    oui(c.groupe_paiements),
    c.attentes,
    dateHeureDakar(x.enregistreeLe),
    x.auteur === "admin" ? `Par un admin${x.saisiePar ? ` (${x.saisiePar})` : ""}` : "Par le CEO",
    x.modeleVersion,
  ]);

  await journaliser({
    acteurType: "admin",
    acteurId: acces.admin.user_id,
    action: "cartes_engagement_exportees",
    cibleType: "manifeste",
    cibleId: manifeste.id,
    details: { format: "csv", nombre: cartes.length },
  });

  const horodatage = dateHeureDakar(new Date().toISOString()).replace(" ", "-").replace(":", "h");
  return new NextResponse(tableauCsv(entetes, lignes), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${nomDeFichier(nomDocument(manifeste), `cartes-engagement-${horodatage}.csv`)}"`,
      "Cache-Control": "no-store",
    },
  });
}
