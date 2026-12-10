"use client";

import { useNomDocument } from "@/components/nom-document-contexte";

import { RotateCcw, Save } from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";

import { ApercuWhatsApp } from "@/components/apercu-whatsapp";
import { Button } from "@/components/ui/button";
import { Toast, useToast } from "@/components/ui/toast";
import { lienPersonnel, MODELE_RAPPEL_CARTE_ORIGINE, modeleOrigine, remplirModele } from "@/lib/ceo/message";

import { enregistrerModeleMessage, enregistrerModeleRappelCarte } from "./actions";

/* rappelCarte : null tant que la migration 0013 (carte d'engagement) n'est pas exécutée */
type Props = { modele: string; rappelCarte: string | null; dateLimite: string; siteUrl: string };

/* Onglet Messages : le modèle du message WhatsApp envoyé aux CEO, et celui du rappel de la carte d'engagement (prompt 11) */
export function OngletMessages({ modele, rappelCarte, dateLimite, siteUrl }: Props) {
  /* Modèle d'origine, avec le nom du document en cours (D135) */
  const origine = modeleOrigine(useNomDocument());
  const { message, afficher } = useToast();

  return (
    <div className="grid gap-4">
      <EditeurModele
        id="modele"
        titre="Message WhatsApp aux CEO"
        aide={
          <>
            Variables : <code>{"{prenom}"}</code> (prénom du CEO), <code>{"{nom}"}</code> (son nom de famille),{" "}
            <code>{"{lien}"}</code> (son lien personnel, obligatoire)
            et <code>{"{date_limite}"}</code> (date limite de signature, en heure de Dakar et d&apos;Abu Dhabi). Le message est
            signé par la Task Force du secteur privé sénégalais de l&apos;eau et de l&apos;assainissement. Une relance ajoute
            « Petit rappel. », en gras, sur la première ligne.
          </>
        }
        modele={modele}
        origine={origine}
        dateLimite={dateLimite}
        siteUrl={siteUrl}
        enregistrer={(texte) => enregistrerModeleMessage({ modele: texte })}
        onEnregistre={() => afficher("Message enregistré")}
      />
      {rappelCarte !== null ? (
        <EditeurModele
          id="modele-rappel-carte"
          titre="Rappel de la carte d'engagement"
          aide={
            <>
              Envoyé depuis la fiche d&apos;un CEO qui a signé sans remplir sa carte, avec « Rappeler la carte
              d&apos;engagement ». Variables : <code>{"{prenom}"}</code>, <code>{"{nom}"}</code>, <code>{"{lien}"}</code> (obligatoire) et{" "}
              <code>{"{date_limite}"}</code>.
            </>
          }
          modele={rappelCarte}
          origine={MODELE_RAPPEL_CARTE_ORIGINE}
          dateLimite={dateLimite}
          siteUrl={siteUrl}
          enregistrer={(texte) => enregistrerModeleRappelCarte({ modele: texte })}
          onEnregistre={() => afficher("Rappel enregistré")}
        />
      ) : null}
      <Toast message={message} />
    </div>
  );
}

type PropsEditeur = {
  id: string;
  titre: string;
  aide: ReactNode;
  modele: string;
  origine: string;
  dateLimite: string;
  siteUrl: string;
  enregistrer: (texte: string) => Promise<{ ok: true } | { ok: false; erreur: string }>;
  onEnregistre: () => void;
};

/* Un modèle et son rendu dans WhatsApp, avec un CEO fictif */
function EditeurModele({ id, titre, aide, modele, origine, dateLimite, siteUrl, enregistrer, onEnregistre }: PropsEditeur) {
  const [texte, setTexte] = useState(modele);
  const [erreur, setErreur] = useState<string>();
  const [enCours, demarrer] = useTransition();

  const apercu = remplirModele(texte, {
    prenom: "Aminata",
    nom: "Diop",
    lien: lienPersonnel(siteUrl, "exemple"),
    dateLimite,
  });

  const valider = () =>
    demarrer(async () => {
      const r = await enregistrer(texte);
      if (!r.ok) return setErreur(r.erreur);
      setErreur(undefined);
      onEnregistre();
    });

  return (
    <section className="grid gap-3 rounded-carte bg-surface shadow-douce p-6">
      <h3 className="font-titre text-xl font-normal">{titre}</h3>
      <p className="text-[13px] text-texte-secondaire">{aide}</p>
      {/* Le modèle et son rendu dans WhatsApp : côte à côte sur ordinateur, l'un sous l'autre sur téléphone */}
      <div className="grid gap-4 min-[1080px]:grid-cols-2">
        <div className="grid content-start gap-2">
          <label htmlFor={id} className="text-[13px] font-medium text-texte-secondaire">
            Modèle
          </label>
          <textarea
            id={id}
            value={texte}
            aria-describedby={`${id}-aide`}
            onChange={(e) => setTexte(e.target.value)}
            className="min-h-72 w-full rounded-controle border border-filet-fort bg-surface p-3 text-[14.5px] focus:border-eau focus:shadow-[0_0_0_3px_var(--color-eau-doux)] focus:outline-none"
          />
          <p id={`${id}-aide`} className="text-[13px] text-texte-secondaire">
            *texte* pour le gras, _texte_ pour l&apos;italique
          </p>
        </div>
        <div className="grid content-start gap-2">
          <p className="text-[13px] font-medium text-texte-secondaire">Aperçu dans WhatsApp, avec un CEO fictif</p>
          <ApercuWhatsApp message={apercu} etiquette="Exemple" />
        </div>
      </div>
      {erreur ? (
        <p role="alert" className="text-[13.5px] text-erreur">
          {erreur}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button variante="principal" onClick={valider} disabled={enCours}>
          <Save aria-hidden="true" strokeWidth={1.75} />
          Enregistrer
        </Button>
        <Button variante="discret" onClick={() => setTexte(origine)} disabled={texte === origine}>
          <RotateCcw aria-hidden="true" strokeWidth={1.75} />
          Revenir au modèle d&apos;origine
        </Button>
      </div>
    </section>
  );
}
