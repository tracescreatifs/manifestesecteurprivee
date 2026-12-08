"use client";

import { Save } from "lucide-react";
import { useRef, useState } from "react";

import { FormulaireCarte } from "@/components/carte/formulaire-carte";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { saisieDepuisCarte, saisieVide, validerCarte, type Carte, type ChampCarte, type SaisieCarte } from "@/lib/carte/modele";

import { saisirCarte } from "./actions-carte";

/*
  Saisie d'une carte d'engagement par un admin (prompt 11) : signataire sur place, ou carte remise sur papier.
  Même formulaire que le CEO ; la carte est enregistrée comme « saisie par un admin » (journal).
*/

export type CibleCarte = {
  invitationId: string | null;
  signatureId: string | null;
  entreprise: string;
  representant: string;
  fonction: string;
  carte: Carte | null;
};

function nouvelleCle(): string {
  const octets = new Uint8Array(16);
  crypto.getRandomValues(octets);
  return Array.from(octets, (o) => o.toString(16).padStart(2, "0")).join("");
}

export function SaisieCarte({
  cible,
  onFermer,
  onEnregistre,
}: {
  cible: CibleCarte | null;
  onFermer: () => void;
  onEnregistre: (message: string) => void;
}) {
  const depart = (c: CibleCarte | null) => (c?.carte ? saisieDepuisCarte(c.carte) : saisieVide(c?.representant ?? "", c?.fonction ?? ""));
  const [pour, setPour] = useState(cible);
  const [saisie, setSaisie] = useState<SaisieCarte>(() => depart(cible));
  const [erreurs, setErreurs] = useState<Partial<Record<ChampCarte, string>>>({});
  const [erreur, setErreur] = useState<string>();
  const [envoi, setEnvoi] = useState(false);
  /* Clé anti-doublon : gardée pour chaque nouvel essai, renouvelée pour chaque nouvelle carte ouverte */
  const [cle, setCle] = useState<string | null>(null);
  const enCours = useRef(false);

  /* Nouvelle carte ouverte : le formulaire repart de ses valeurs */
  if (pour !== cible) {
    setPour(cible);
    setSaisie(depart(cible));
    setErreurs({});
    setErreur(undefined);
    setCle(null);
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

  const enregistrer = async () => {
    if (!cible || enCours.current) return;
    const locale = validerCarte(saisie);
    if (!locale.ok) {
      setErreurs(locale.champs);
      return setErreur("Vérifiez la carte : les points à corriger sont signalés.");
    }
    const cleEnvoi = cle ?? nouvelleCle();
    setCle(cleEnvoi);
    enCours.current = true;
    setEnvoi(true);
    try {
      const r = await saisirCarte({ invitationId: cible.invitationId, signatureId: cible.signatureId, cle: cleEnvoi, saisie });
      if (!r.ok) {
        if (r.champs) setErreurs(r.champs);
        return setErreur(r.erreur);
      }
      setCle(null);
      onEnregistre(cible.carte ? "Carte d'engagement modifiée" : "Carte d'engagement saisie");
      onFermer();
    } catch {
      setErreur("La connexion a échoué. Réessayez.");
    } finally {
      enCours.current = false;
      setEnvoi(false);
    }
  };

  return (
    <Modal
      ouvert={cible !== null}
      titre={cible?.carte ? "Modifier la carte d'engagement" : "Saisir la carte d'engagement"}
      onFermer={onFermer}
      large
      pied={
        <>
          {erreur ? (
            <p role="alert" className="mr-auto self-center text-[13.5px] text-erreur">
              {erreur}
            </p>
          ) : null}
          <Button variante="discret" onClick={onFermer}>
            Annuler
          </Button>
          <Button variante="principal" onClick={enregistrer} disabled={envoi} aria-busy={envoi}>
            <Save aria-hidden="true" strokeWidth={1.75} />
            {envoi ? "Enregistrement" : "Enregistrer la carte"}
          </Button>
        </>
      }
    >
      {cible ? (
        <>
          <p className="text-[14px] text-texte-secondaire">
            Recopiez la carte remise sur papier. Elle est enregistrée comme saisie par un admin, rattachée à la signature de cette
            entreprise.
          </p>
          <FormulaireCarte id="carte-admin" mode="admin" entreprise={cible.entreprise} saisie={saisie} erreurs={erreurs} onChange={changer} />
        </>
      ) : null}
    </Modal>
  );
}
