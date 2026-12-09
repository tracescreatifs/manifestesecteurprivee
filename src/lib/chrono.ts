/*
  Chrono de clôture des signatures (prompt 13, D152). Règles pures, partagées par le serveur et le navigateur,
  testées avec vitest. La date limite vient toujours de la base (manifestes.date_limite) : jamais codée en dur.

  Heure fiable : le serveur transmet son heure au chargement de la page ; l'écart avec l'horloge du téléphone est
  calculé une fois, puis ajouté à chaque lecture de l'horloge locale. Un téléphone mal réglé affiche donc la durée
  réelle restante.
*/

import type { StatutManifeste } from "@/types/database";

const SECONDE = 1000;
const MINUTE = 60 * SECONDE;
const HEURE = 60 * MINUTE;
const JOUR = 24 * HEURE;

/* Seuil de l'admin : le chrono remplace « N jours restants » sous 48 heures */
export const SEUIL_ADMIN_MS = 48 * HEURE;

/* Écart à ajouter à l'horloge locale pour obtenir l'heure du serveur (en millisecondes) */
export function ecartHorloge(serveurIso: string, maintenantLocalMs: number): number {
  const serveur = Date.parse(serveurIso);
  return Number.isFinite(serveur) ? serveur - maintenantLocalMs : 0;
}

/* Durée restante avant la date limite, en millisecondes, jamais négative */
export function resteMs(limiteIso: string, maintenantLocalMs: number, ecart: number): number {
  const limite = Date.parse(limiteIso);
  if (!Number.isFinite(limite)) return 0;
  return Math.max(0, limite - (maintenantLocalMs + ecart));
}

/* Le chrono s'affiche seulement quand le document est gelé et que la date limite n'est pas passée */
export function chronoVisible(statut: StatutManifeste, limiteIso: string, maintenant: Date): boolean {
  return statut === "gele" && resteMs(limiteIso, maintenant.getTime(), 0) > 0;
}

/* Admin : en plus, seulement sous 48 heures (au-delà, « N jours restants » reste affiché) */
export function chronoVisibleAdmin(statut: StatutManifeste, limiteIso: string, maintenant: Date): boolean {
  return chronoVisible(statut, limiteIso, maintenant) && resteMs(limiteIso, maintenant.getTime(), 0) < SEUIL_ADMIN_MS;
}

/*
  Paliers annoncés aux lecteurs d'écran (et couleur) : « normal » au-delà d'une heure, « heure » sous une heure,
  « quart » sous 15 minutes, « clos » à zéro. La valeur n'est jamais annoncée chaque seconde.
*/
export type Palier = "normal" | "heure" | "quart" | "clos";

export function palier(ms: number): Palier {
  if (ms <= 0) return "clos";
  if (ms <= 15 * MINUTE) return "quart";
  if (ms <= HEURE) return "heure";
  return "normal";
}

export const ANNONCES: Record<Palier, string> = {
  normal: "",
  heure: "Il reste moins d'une heure pour signer",
  quart: "Il reste moins de 15 minutes pour signer",
  clos: "Les signatures sont closes",
};

/* Secondes affichées : arrondies au-dessus, pour que « 0 s » ne s'affiche jamais avant la clôture */
function decomposer(ms: number) {
  const total = Math.ceil(Math.max(0, ms) / SECONDE);
  const jours = Math.floor(total / 86400);
  const heures = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secondes = total % 60;
  return { total, jours, heures, minutes, secondes };
}

const deux = (n: number) => String(n).padStart(2, "0");

/*
  Forme courte : « 18 h 32 min 05 s », « 42 min 10 s », « 45 s » ; au-delà de 48 heures, « 3 jours 04 h 12 min 05 s ».
  Les heures restent en un seul nombre jusqu'à 48 heures (« 30 h 12 min 05 s »), plus lisible la veille de la clôture.
*/
export function formaterCourt(ms: number): string {
  const d = decomposer(ms);
  if (d.total <= 0) return "0 s";
  const heuresTotales = d.jours * 24 + d.heures;
  if (ms >= SEUIL_ADMIN_MS) return `${d.jours} jours ${deux(d.heures)} h ${deux(d.minutes)} min ${deux(d.secondes)} s`;
  if (heuresTotales > 0) return `${heuresTotales} h ${deux(d.minutes)} min ${deux(d.secondes)} s`;
  if (d.minutes > 0) return `${d.minutes} min ${deux(d.secondes)} s`;
  return `${d.secondes} s`;
}

/* Forme longue : « Il reste 18 h 32 min 05 s pour signer » ; à zéro, « Les signatures sont closes » */
export function formaterLong(ms: number): string {
  return ms <= 0 ? ANNONCES.clos : `Il reste ${formaterCourt(ms)} pour signer`;
}

/*
  Carte d'engagement, sans les secondes : « 18 h 32 min », « 42 min », « moins d'une minute » ;
  au-delà de 48 heures, « 3 jours 04 h 12 min ».
*/
export function formaterSansSecondes(ms: number): string {
  if (ms < MINUTE) return "moins d'une minute";
  const minutesTotales = Math.floor(ms / MINUTE);
  const jours = Math.floor(ms / JOUR);
  const heures = Math.floor((minutesTotales % 1440) / 60);
  const minutes = minutesTotales % 60;
  if (ms >= SEUIL_ADMIN_MS) return `${jours} jours ${deux(heures)} h ${deux(minutes)} min`;
  const heuresTotales = Math.floor(minutesTotales / 60);
  return heuresTotales > 0 ? `${heuresTotales} h ${deux(minutes)} min` : `${minutes} min`;
}

export function formaterCarte(ms: number): string {
  return ms <= 0 ? ANNONCES.clos : `Votre carte d'engagement reste modifiable encore ${formaterSansSecondes(ms)}`;
}

/* Délai jusqu'au prochain changement de seconde affichée (heure du serveur), entre 50 ms et 1 s */
export function delaiProchaineSeconde(ms: number): number {
  const reste = ms % SECONDE;
  return Math.min(SECONDE, Math.max(50, reste === 0 ? SECONDE : reste));
}
