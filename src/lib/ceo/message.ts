/* Messages WhatsApp envoyés aux CEO, au nom de la Task Force */

import { formaterAvecPremier } from "@/lib/dates";
import { accord, NOM_PAR_DEFAUT, type NomDocument } from "@/lib/nom-document";

/*
  Mise en forme WhatsApp : *texte* en gras, _texte_ en italique (D101).
  Nom du document en gras, signature de la Task Force en italique sur sa propre ligne,
  lien jamais mis en forme, paragraphes séparés par une ligne vide.
*/

/*
  Titre complet du document en gras, avec son article (prompt 10, D135) :
  « la *Déclaration d'Abu Dhabi des CEO* », « du *Manifeste du secteur privé…* ». Jamais écrit en dur.
*/
export function documentGras(n: NomDocument, forme: "le" | "du" | "Le" = "le"): string {
  const elision = /^[aeiouyàâäéèêëîïôöûüÿœæ]/i.test(n.titre);
  const titre = `*${neutraliserMiseEnForme(n.titre)}*`;
  const article =
    forme === "du"
      ? elision
        ? "de l'"
        : n.feminin
          ? "de la "
          : "du "
      : elision
        ? "l'"
        : n.feminin
          ? "la "
          : "le ";
  const texte = `${article}${titre}`;
  return forme === "Le" ? texte.charAt(0).toUpperCase() + texte.slice(1) : texte;
}
/* Signature de la Task Force, en italique sur sa propre ligne */
export const SIGNATURE_TASK_FORCE = "_La Task Force du secteur privé sénégalais de l'eau et de l'assainissement_";

/*
  Modèle d'origine (prompt 06.1, texte du seed 0002 avec le nom d'origine). Depuis le prompt 13.2 (D153), il salue par
  le prénom et le nom : « Bonjour {prenom} {nom}, ». Le modèle enregistré en base n'est pas modifié.
*/
export const MODELE_ORIGINE =
  "Bonjour {prenom} {nom},\n\nSuite au déjeuner du 22 octobre, voici le *Manifeste du secteur privé sénégalais de l'eau et de l'assainissement*, qui sera présenté à Abu Dhabi.\n\nVous pouvez le lire, le commenter et le signer en deux minutes, depuis votre téléphone ou votre ordinateur, avec ce lien personnel :\n{lien}\n\n*Merci de signer avant le {date_limite}* pour figurer dans l'exemplaire imprimé pour Abu Dhabi.\n\nUne question ? Répondez simplement à ce message.\n\n_La Task Force du secteur privé sénégalais de l'eau et de l'assainissement_";

/* Modèle d'origine avec le nom du document en cours (bouton « Revenir au modèle d'origine » des Réglages) */
export function modeleOrigine(n: NomDocument = NOM_PAR_DEFAUT): string {
  return MODELE_ORIGINE.replace(
    "voici le *Manifeste du secteur privé sénégalais de l'eau et de l'assainissement*, qui sera présenté",
    `voici ${documentGras(n)}, qui sera ${accord(n, "présenté")}`,
  );
}

/*
  Rappel de la carte d'engagement (prompt 11), identique à la valeur par défaut de manifestes.modele_rappel_carte
  (migration 0013), sauf la salutation par le prénom et le nom depuis le prompt 13.2 (D153). Sert aussi de repli tant que
  la migration n'est pas exécutée, et au bouton « Revenir au modèle d'origine ».
*/
export const MODELE_RAPPEL_CARTE_ORIGINE =
  "Bonjour {prenom} {nom},\n\nMerci d'avoir signé la *Déclaration d'Abu Dhabi*.\n\nPour la compléter, il vous reste à remplir votre carte d'engagement : elle précise les formes de soutien de votre entreprise au programme collectif. C'est rapide, avec votre lien personnel :\n{lien}\n\nJe reste à votre disposition sur ce numéro pour toute question.\n\n_Khadija Sall_\n_Coordinatrice de la Task Force du secteur privé sénégalais de l'eau et de l'assainissement_";

/* Texte ajouté en tête d'une relance, sur sa propre ligne */
export const PREFIXE_RELANCE = "*Petit rappel.*\n";

/*
  Une donnée insérée dans un message (prénom, entreprise, toute saisie) ne doit jamais casser la mise en forme :
  les caractères de mise en forme de WhatsApp y sont remplacés par un équivalent visuel inerte
  (* par ∗, _ par ˍ, ~ par ∼, ` par ˋ). Le lien n'est jamais passé par cette fonction.
*/
export function neutraliserMiseEnForme(donnee: string): string {
  return donnee.replace(/\*/g, "\u2217").replace(/_/g, "\u02CD").replace(/~/g, "\u223C").replace(/`/g, "\u02CB");
}

/*
  Date limite des signatures, en heure de Dakar et en heure d'Abu Dhabi (D105). Source unique de tout affichage.
  Règles : 00 h 00 s'écrit « à minuit » et se rattache au jour précédent ; heure pleine « à 4 h », sinon « à 23 h 59 » ;
  si les deux heures tombent le même jour, le jour n'est pas répété.
*/
const DAKAR = "Africa/Dakar";
const ABU_DHABI = "Asia/Dubai";

type Moment = { jour: string; heure: string };

function moment(date: Date, fuseau: string): Moment {
  const parties = new Intl.DateTimeFormat("fr-FR", { timeZone: fuseau, hour: "numeric", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const h = Number(parties.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parties.find((p) => p.type === "minute")?.value ?? 0);
  const minuit = h === 0 && m === 0;
  /* Minuit appartient au jour qui se termine : on lit le jour une minute plus tôt */
  const jour = formaterAvecPremier(
    new Intl.DateTimeFormat("fr-FR", { timeZone: fuseau, day: "numeric", month: "long" }),
    minuit ? new Date(date.getTime() - 60_000) : date,
  );
  const heure = minuit ? "minuit" : m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
  return { jour, heure };
}

export type DateLimiteFormatee = {
  /* « 8 décembre à minuit, heure de Dakar (9 décembre à 4 h à Abu Dhabi) » */
  longue: string;
  /* Forme courte : « 8 décembre à minuit, heure de Dakar » … */
  dakar: string;
  /* … et, à part, « 9 décembre à 4 h à Abu Dhabi » (ou « 22 h à Abu Dhabi » le même jour) */
  abuDhabi: string;
};

export function formaterDateLimiteComplete(iso: string): DateLimiteFormatee {
  const date = new Date(iso);
  const d = moment(date, DAKAR);
  const a = moment(date, ABU_DHABI);
  const dakar = `${d.jour} à ${d.heure}, heure de Dakar`;
  const abuDhabi = a.jour === d.jour ? `${a.heure} à Abu Dhabi` : `${a.jour} à ${a.heure} à Abu Dhabi`;
  return { longue: `${dakar} (${abuDhabi})`, dakar, abuDhabi };
}

/* Forme longue, pour les messages et les phrases */
export function formaterDateLimite(iso: string): string {
  return formaterDateLimiteComplete(iso).longue;
}

export function lienPersonnel(siteUrl: string, jeton: string): string {
  return `${siteUrl}/s/${jeton}`;
}

export function lienOuvert(siteUrl: string): string {
  return `${siteUrl}/rejoindre`;
}

/* Marque provisoire d'un {prenom} ou d'un {nom} vide, retirée avec les espaces qui l'entourent */
const VIDE = "\u0000";

/*
  Un {prenom} ou un {nom} vide ne laisse ni double espace, ni espace avant une virgule ou un point, ni espace en début
  de ligne : « Bonjour {prenom} {nom}, » donne « Bonjour Babacar, » sans nom, « Bonjour, » sans prénom ni nom (D153).
*/
function retirerVides(texte: string): string {
  return texte.replace(/[ \t]*\u0000(?:[ \t]*\u0000)*[ \t]*/g, (morceau: string, position: number, tout: string) => {
    const avant = tout[position - 1];
    const apres = tout[position + morceau.length];
    if (position === 0 || avant === "\n") return "";
    if (apres === undefined || apres === "\n" || /[,.)]/.test(apres)) return "";
    return /^[ \t]|[ \t]$/.test(morceau) ? " " : "";
  });
}

export function remplirModele(
  modele: string,
  valeurs: { prenom: string; nom: string; lien: string; dateLimite: string },
  relance = false,
): string {
  /* Prénom et nom tels qu'enregistrés, chacun pour sa variable ; une valeur vide est retirée proprement */
  const donnee = (v: string) => {
    const propre = v.replace(/\u0000/g, "").trim();
    return propre ? neutraliserMiseEnForme(propre) : VIDE;
  };
  /* Remplacement par fonction : un « $ » dans une donnée n'est jamais interprété */
  const texte = retirerVides(
    modele.replace(/\{prenom\}/g, () => donnee(valeurs.prenom)).replace(/\{nom\}/g, () => donnee(valeurs.nom)),
  )
    .replace(/\{lien\}/g, () => valeurs.lien)
    .replace(/\{date_limite\}/g, () => neutraliserMiseEnForme(valeurs.dateLimite));
  return relance ? `${PREFIXE_RELANCE}${texte}` : texte;
}

/* Partage du lien ouvert par un admin (rubrique CEO, « Lien ouvert »), au nom de la Task Force (D106) */
export function messageLienOuvert(lien: string, dateLimite: string, n: NomDocument = NOM_PAR_DEFAUT): string {
  return `Vous dirigez une entreprise sénégalaise de l'eau et de l'assainissement ? Lisez et signez ${documentGras(n)}, qui sera ${accord(n, "présenté")} à Abu Dhabi.\n\n${lien}\n\n*Merci de signer avant le ${neutraliserMiseEnForme(dateLimite)}.*\n\n${SIGNATURE_TASK_FORCE}`;
}

/* Le CEO s'envoie son lien personnel sur WhatsApp */
export function messageMonLien(lien: string, n: NomDocument = NOM_PAR_DEFAUT): string {
  return `Mon lien personnel pour ${documentGras(n)} :\n${lien}`;
}

/* Le CEO invite un confrère avec son lien de parrainage */
export function messageInvitationConfrere(lien: string, n: NomDocument = NOM_PAR_DEFAUT): string {
  const le = n.feminin ? "la" : "le";
  return `Je viens de signer ${documentGras(n)}, qui sera ${accord(n, "présenté")} à Abu Dhabi.\n\nVous pouvez ${le} lire et ${le} signer ici :\n${lien}`;
}

/* Lien d'invitation ou de réinitialisation envoyé à un admin (Réglages, Admins) */
export function messageLienAdmin(type: "invite" | "reinitialisation", prenom: string, lien: string, n: NomDocument = NOM_PAR_DEFAUT): string {
  const nom = neutraliserMiseEnForme(prenom);
  const plateforme = `la plateforme ${documentGras(n, "du")}`;
  return type === "invite"
    ? `Bonjour ${nom},\n\nVous êtes invité comme admin de ${plateforme}. Ouvrez ce lien pour choisir votre mot de passe :\n${lien}\n\nCe lien ne fonctionne qu'une seule fois.`
    : `Bonjour ${nom},\n\nVoici votre lien pour choisir un nouveau mot de passe sur ${plateforme} :\n${lien}\n\nCe lien ne fonctionne qu'une seule fois.`;
}

/* Lien wa.me : numéro sans le +, message prérempli */
export function lienWhatsApp(telephoneE164: string | null, message: string): string {
  const numero = (telephoneE164 ?? "").replace(/\D/g, "");
  return `https://wa.me/${numero}?text=${encodeURIComponent(message)}`;
}

/* Partage sans destinataire (l'admin choisit le contact ou le groupe dans WhatsApp) */
export function lienPartageWhatsApp(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
