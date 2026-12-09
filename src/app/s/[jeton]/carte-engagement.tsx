"use client";

import { ClipboardCheck, FileDown, Pencil, Save } from "lucide-react";
import { useRef, useState } from "react";

import { FormulaireCarte } from "@/components/carte/formulaire-carte";
import { ChronoSignatures } from "@/components/chrono-signatures";
import { ResumeCarte } from "@/components/carte/resume-carte";
import { Button, classesBouton } from "@/components/ui/button";
import { formaterDateLimite } from "@/lib/ceo/message";
import { formaterDateHeure } from "@/lib/dates";
import { PHRASE_CARTE, saisieDepuisCarte, saisieVide, validerCarte, type ChampCarte, type SaisieCarte } from "@/lib/carte/modele";
import type { CarteCeo } from "@/lib/carte/serveur";

import { enregistrerMaCarte } from "./actions-carte";
import { Feuille } from "./commun";

/*
  Carte « Votre carte d'engagement » (prompt 11) : facultative, après la signature, jamais exigée pour signer.
  Une carte par entreprise signataire ; modifiable jusqu'à la clôture des signatures, puis en lecture seule.
  Lue par la Task Force seule ; jamais publiée individuellement ni montrée aux autres CEO.
*/

/* Clé anti-doublon : tirée au premier envoi, gardée pour chaque nouvel essai, renouvelée après un enregistrement réussi */
function nouvelleCle(): string {
  const octets = new Uint8Array(16);
  crypto.getRandomValues(octets);
  return Array.from(octets, (o) => o.toString(16).padStart(2, "0")).join("");
}

const CONNEXION = "La connexion a échoué. Vérifiez votre connexion Internet, puis réessayez.";

export function CarteEngagement({
  jeton,
  donnees,
  dateLimite,
  serveur,
  formulaire,
  onFormulaire,
  onAnnonce,
}: {
  jeton: string;
  donnees: CarteCeo;
  dateLimite: string;
  /* Heure du serveur au rendu (chrono de clôture, D152) */
  serveur?: string;
  /* Fenêtre du formulaire, ouverte aussi depuis l'écran de remerciement de la signature */
  formulaire: boolean;
  onFormulaire: (ouvert: boolean) => void;
  onAnnonce: (message: string) => void;
}) {
  const [etat, setEtat] = useState<CarteCeo>(donnees);
  const [saisie, setSaisie] = useState<SaisieCarte>(() => depart(donnees));
  const [erreurs, setErreurs] = useState<Partial<Record<ChampCarte, string>>>({});
  const [erreur, setErreur] = useState<string>();
  const [envoi, setEnvoi] = useState(false);
  const cle = useRef<string | null>(null);
  const envoiEnCours = useRef(false);
  const ouvert = etat.etat === "ouvert";
  const carte = etat.carte;

  /* Nouvelles données du serveur (rafraîchissement après la signature, carte enregistrée ailleurs) */
  const [source, setSource] = useState(donnees);
  if (source !== donnees) {
    setSource(donnees);
    setEtat(donnees);
    if (!formulaire) setSaisie(depart(donnees));
  }

  const changer = <C extends keyof SaisieCarte>(champ: C, valeur: SaisieCarte[C]) => {
    setSaisie((s) => ({ ...s, [champ]: valeur }));
    setErreurs((e) => {
      const suite = { ...e, [champ]: undefined, engagements: undefined };
      if (champ.startsWith("eau_")) suite.gestion_eau = undefined;
      if (champ.startsWith("groupe_")) suite.groupes = undefined;
      return suite;
    });
    setErreur(undefined);
  };

  const ouvrir = () => {
    setSaisie(depart(etat));
    setErreurs({});
    setErreur(undefined);
    onFormulaire(true);
  };

  const enregistrer = async () => {
    /* Double clic : le second est ignoré, même avant que l'état du bouton ne soit redessiné */
    if (envoiEnCours.current) return;
    const locale = validerCarte(saisie);
    if (!locale.ok) {
      setErreurs(locale.champs);
      return setErreur("Vérifiez votre carte : les points à corriger sont signalés.");
    }
    if (!cle.current) cle.current = nouvelleCle();
    envoiEnCours.current = true;
    setEnvoi(true);
    try {
      const r = await enregistrerMaCarte({ jeton, cle: cle.current, saisie });
      if (!r.ok) {
        if (r.champs) setErreurs(r.champs);
        return setErreur(r.erreur);
      }
      cle.current = null;
      setEtat(r.carte);
      onFormulaire(false);
      onAnnonce(carte ? "Carte d'engagement modifiée" : "Carte d'engagement enregistrée");
    } catch {
      setErreur(CONNEXION);
    } finally {
      envoiEnCours.current = false;
      setEnvoi(false);
    }
  };

  const telecharger = (
    <a className={classesBouton("secondaire")} href={`/s/${jeton}/carte/pdf`} download={`Carte-engagement-${etat.reference}.pdf`}>
      <FileDown aria-hidden="true" strokeWidth={1.75} />
      Télécharger ma carte (PDF)
    </a>
  );

  return (
    <section
      id="carte-engagement"
      aria-labelledby="titre-carte-engagement"
      className={`grid gap-3 rounded-carte bg-surface p-5 shadow-douce ${!carte && ouvert ? "ring-1 ring-eau/25" : ""}`}
    >
      <h2
        id="titre-carte-engagement"
        className="flex items-center gap-2 font-titre text-[19px] font-normal [&_svg]:size-[18px] [&_svg]:text-texte-secondaire"
      >
        <ClipboardCheck aria-hidden="true" strokeWidth={1.75} />
        Votre carte d&apos;engagement
      </h2>
      {/* Chrono discret tant que la carte est modifiable (D152) ; à zéro, la page est relue (état clos) */}
      {ouvert && serveur ? <ChronoSignatures limite={dateLimite} serveur={serveur} variante="carte" recharger annoncer /> : null}

      {carte ? (
        <>
          {ouvert ? (
            <p className="text-[13.5px] text-texte-secondaire">
              {etat.enregistreeLe ? `Enregistrée le ${formaterDateHeure(etat.enregistreeLe)}. ` : ""}
              Modifiable jusqu&apos;à la clôture des signatures, le {formaterDateLimite(dateLimite)}.
            </p>
          ) : (
            <p className="rounded-controle bg-sureleve px-3 py-2.5 text-[14px]">
              Votre carte d&apos;engagement a été enregistrée le {etat.enregistreeLe ? formaterDateHeure(etat.enregistreeLe) : ""}.
            </p>
          )}
          <ResumeCarte carte={carte} entreprise={etat.entreprise} />
          {ouvert ? (
            <Button onClick={ouvrir}>
              <Pencil aria-hidden="true" strokeWidth={1.75} />
              Modifier ma carte
            </Button>
          ) : null}
          {telecharger}
          <p className="text-[12.5px] text-texte-secondaire">Lue uniquement par la Task Force. Elle n&apos;est jamais publiée ni montrée aux autres signataires.</p>
        </>
      ) : (
        <>
          <p className="text-[14.5px] text-texte-secondaire">{PHRASE_CARTE}</p>
          <p className="text-[13.5px] text-texte-secondaire">
            Facultative, quelques minutes. Modifiable jusqu&apos;à la clôture des signatures, le {formaterDateLimite(dateLimite)}.
          </p>
          <Button variante="principal" onClick={ouvrir}>
            <ClipboardCheck aria-hidden="true" strokeWidth={1.75} />
            Remplir ma carte d&apos;engagement
          </Button>
        </>
      )}

      <Feuille
        ouverte={formulaire && ouvert}
        titre="Votre carte d'engagement"
        onFermer={() => onFormulaire(false)}
        pied={
          <>
            {erreur ? (
              <p role="alert" className="text-[13.5px] text-erreur">
                {erreur}
              </p>
            ) : null}
            <div className="grid grid-cols-2 gap-2">
              <Button onClick={() => onFormulaire(false)}>Annuler</Button>
              <Button variante="principal" onClick={enregistrer} disabled={envoi} aria-busy={envoi}>
                <Save aria-hidden="true" strokeWidth={1.75} />
                {envoi ? "Enregistrement" : "Enregistrer"}
              </Button>
            </div>
          </>
        }
      >
        <p className="text-[14px] text-texte-secondaire">{PHRASE_CARTE} Lue uniquement par la Task Force.</p>
        <FormulaireCarte id="carte-ceo" entreprise={etat.entreprise} saisie={saisie} erreurs={erreurs} onChange={changer} />
      </Feuille>
    </section>
  );
}

function depart(d: CarteCeo): SaisieCarte {
  return d.carte ? saisieDepuisCarte(d.carte) : saisieVide(d.representant, d.fonction);
}
