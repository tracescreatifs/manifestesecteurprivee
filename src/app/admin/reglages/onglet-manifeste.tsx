"use client";

import { Lock, Save } from "lucide-react";
import { useState, useTransition, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Toast, useToast } from "@/components/ui/toast";
import { formaterDateLimite } from "@/lib/ceo/message";
import { formaterTelephone } from "@/lib/ceo/normaliser";
import { auNom, duNom, LeNom, leNom, accord, type NomDocument } from "@/lib/nom-document";

import {
  enregistrerClotureDoleances,
  enregistrerConsentement,
  enregistrerGoogleDoc,
  enregistrerNomDocument,
  enregistrerReglagesSignature,
} from "./actions";

type Props = {
  googleDocUrl: string;
  dateLimite: string;
  autoValidation: boolean;
  whatsapp: string | null;
  texteConsentement: string;
  /* Une signature existe déjà : le texte de consentement ne change plus */
  consentementVerrouille: boolean;
  /* Clôture des doléances (0009) ; null tant que la migration n'est pas exécutée */
  clotureDoleances: string | null;
  /* Nom du document (0012) ; null tant que la migration n'est pas exécutée */
  nom: (NomDocument & { phrase: string; publie: boolean }) | null;
};

/* Valeur d'un champ datetime-local : l'heure de Dakar est l'heure UTC */
const versSaisieDate = (iso: string) => new Date(iso).toISOString().slice(0, 16);

/* Saisie en cours, relue comme le serveur la lira (heure de Dakar = UTC), en forme longue (D105) ; null si incomplète */
function apercuDate(saisie: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(saisie)) return null;
  const date = new Date(`${saisie}:00Z`);
  return Number.isNaN(date.getTime()) ? null : formaterDateLimite(date.toISOString());
}

const PANNEAU = "grid gap-3 rounded-carte bg-surface shadow-douce p-6";

/* Onglet Document : nom du document, signature (date limite, validation automatique, numéro de la Task Force), consentement, rédaction */
export function OngletManifeste(props: Props) {
  const { message, afficher } = useToast();
  const [enCours, demarrer] = useTransition();
  const [auto, setAuto] = useState(props.autoValidation);
  const [saisieDate, setSaisieDate] = useState(versSaisieDate(props.dateLimite));
  const apercu = apercuDate(saisieDate);
  const [saisieCloture, setSaisieCloture] = useState(props.clotureDoleances ? versSaisieDate(props.clotureDoleances) : "");
  const apercuCloture = apercuDate(saisieCloture);
  const [erreurs, setErreurs] = useState<{ signature?: string; consentement?: string; googleDoc?: string; doleances?: string; nom?: string }>(
    {},
  );
  const [saisieNom, setSaisieNom] = useState(props.nom?.court ?? "");
  const [feminin, setFeminin] = useState(props.nom?.feminin ?? false);
  const apercuNom: NomDocument = { court: saisieNom.trim() || "…", feminin, titre: "", sousTitre: "" };

  const enregistrerNom = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    demarrer(async () => {
      const r = await enregistrerNomDocument({
        nom: saisieNom,
        feminin,
        titre: String(form.get("titreComplet") ?? ""),
        sousTitre: String(form.get("sousTitre") ?? ""),
        phrase: String(form.get("phraseSignatures") ?? ""),
      });
      if (!r.ok) return setErreurs((x) => ({ ...x, nom: r.erreur }));
      setErreurs((x) => ({ ...x, nom: undefined }));
      afficher("Nom du document enregistré");
    });
  };

  const enregistrerSignature = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    demarrer(async () => {
      const r = await enregistrerReglagesSignature({
        dateLimite: String(form.get("dateLimite") ?? ""),
        autoValidation: auto,
        whatsapp: String(form.get("whatsapp") ?? ""),
      });
      if (!r.ok) return setErreurs((x) => ({ ...x, signature: r.erreur }));
      setErreurs((x) => ({ ...x, signature: undefined }));
      afficher("Réglages enregistrés");
    });
  };

  const enregistrerCloture = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    demarrer(async () => {
      const r = await enregistrerClotureDoleances({ cloture: saisieCloture });
      if (!r.ok) return setErreurs((x) => ({ ...x, doleances: r.erreur }));
      setErreurs((x) => ({ ...x, doleances: undefined }));
      afficher("Clôture des préoccupations enregistrée");
    });
  };

  const enregistrerTexte = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const texte = String(new FormData(e.currentTarget).get("consentement") ?? "");
    demarrer(async () => {
      const r = await enregistrerConsentement({ texte });
      if (!r.ok) return setErreurs((x) => ({ ...x, consentement: r.erreur }));
      setErreurs((x) => ({ ...x, consentement: undefined }));
      afficher("Texte de consentement enregistré");
    });
  };

  const enregistrerLien = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const url = String(new FormData(e.currentTarget).get("url") ?? "");
    demarrer(async () => {
      const r = await enregistrerGoogleDoc({ url });
      if (!r.ok) return setErreurs((x) => ({ ...x, googleDoc: r.erreur }));
      setErreurs((x) => ({ ...x, googleDoc: undefined }));
      afficher("Lien enregistré");
    });
  };

  return (
    <div className="grid gap-4">
      <section className={PANNEAU}>
        <h3 className="font-titre text-xl font-normal">Nom du document</h3>
        {props.nom === null ? (
          <p className="text-[14px] text-texte-secondaire">
            Ce réglage apparaît après l&apos;exécution de supabase/migrations/0012_document_pdf.sql.
          </p>
        ) : props.nom.publie ? (
          <>
            <dl className="grid gap-2 text-[14.5px]">
              <div>
                <dt className="text-[13px] text-texte-secondaire">Nom</dt>
                <dd>{props.nom.court}</dd>
              </div>
              <div>
                <dt className="text-[13px] text-texte-secondaire">Titre complet</dt>
                <dd>{props.nom.titre}</dd>
              </div>
            </dl>
            <p className="flex items-start gap-2 text-[13px] text-texte-secondaire [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0">
              <Lock aria-hidden="true" strokeWidth={1.75} />
              Le document est publié : son nom ne change plus.
            </p>
          </>
        ) : (
          <form onSubmit={enregistrerNom} className="grid gap-4" noValidate>
            <p className="text-[13px] text-texte-secondaire">
              Utilisé partout : marque, espace CEO, messages WhatsApp, accusé de signature, aperçu des liens, noms des fichiers.
            </p>
            <Field id="nom-document" libelle="Nom du document" aide="Nom court, sans article." className="max-w-[420px]">
              <Input id="nom-document" name="nomDocument" required maxLength={80} value={saisieNom} onChange={(e) => setSaisieNom(e.target.value)} />
            </Field>
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-[14.5px] font-medium">Article</legend>
              <div className="flex flex-wrap gap-x-6 gap-y-1">
                {[
                  { valeur: true, libelle: "la (féminin)" },
                  { valeur: false, libelle: "le (masculin)" },
                ].map((o) => (
                  <label key={String(o.valeur)} className="flex min-h-11 cursor-pointer items-center gap-2 text-[14.5px]">
                    <input type="radio" name="genre" checked={feminin === o.valeur} onChange={() => setFeminin(o.valeur)} className="size-4 accent-eau" />
                    {o.libelle}
                  </label>
                ))}
              </div>
              <p aria-live="polite" className="text-[13px] text-texte-secondaire">
                Aperçu : « Signer {leNom(apercuNom)} », « Retour {auNom(apercuNom)} », « L&apos;annexe {duNom(apercuNom)} »,
                « {LeNom(apercuNom)} {accord(apercuNom, "présenté")} à Abu Dhabi ».
              </p>
            </fieldset>
            <Field id="titre-complet" libelle="Titre complet" aide="En tête de l'espace CEO, de l'accueil et en pied de l'accusé.">
              <Input id="titre-complet" name="titreComplet" required maxLength={200} defaultValue={props.nom.titre} />
            </Field>
            <Field id="sous-titre" libelle="Sous-titre (facultatif)">
              <Input id="sous-titre" name="sousTitre" maxLength={300} defaultValue={props.nom.sousTitre} />
            </Field>
            <Field
              id="phrase-signatures"
              libelle="Phrase des pages de signatures (facultatif)"
              aide="Sous le titre « Les signataires », sur la première page de signatures."
            >
              <textarea
                id="phrase-signatures"
                name="phraseSignatures"
                defaultValue={props.nom.phrase}
                maxLength={300}
                className="min-h-[72px] w-full resize-y rounded-controle border border-filet-fort bg-surface p-3 text-[15px] outline-none focus:border-eau focus:shadow-[0_0_0_3px_var(--color-eau-doux)]"
              />
            </Field>
            {erreurs.nom ? (
              <p role="alert" className="text-[13px] text-erreur">
                {erreurs.nom}
              </p>
            ) : null}
            <div>
              <Button type="submit" variante="principal" disabled={enCours}>
                <Save aria-hidden="true" strokeWidth={1.75} />
                Enregistrer
              </Button>
            </div>
          </form>
        )}
      </section>

      <section className={PANNEAU}>
        <h3 className="font-titre text-xl font-normal">Signature</h3>
        <form onSubmit={enregistrerSignature} className="grid gap-4" noValidate>
          <Field
            id="date-limite"
            libelle="Date limite des signatures"
            aide="Heure de Dakar. Pour le 8 décembre à minuit, saisissez le 9 décembre à 00:00. Après cette date, le serveur refuse toute signature, même sans clôture."
            className="max-w-[560px]"
          >
            <div className="max-w-[320px]">
              <Input
                id="date-limite"
                name="dateLimite"
                type="datetime-local"
                required
                value={saisieDate}
                onChange={(e) => setSaisieDate(e.target.value)}
                aria-describedby="date-limite-apercu"
              />
            </div>
            {/* Mis à jour en direct : ce que verront les CEO, en heure de Dakar et d'Abu Dhabi */}
            <p id="date-limite-apercu" aria-live="polite" className="text-[14px] text-encre">
              {apercu ? `Soit le ${apercu}` : "Indiquez la date et l'heure limites."}
            </p>
          </Field>

          <div className="flex items-start gap-3">
            <button
              type="button"
              role="switch"
              aria-checked={auto}
              aria-labelledby="auto-libelle"
              aria-describedby="auto-aide"
              onClick={() => setAuto((v) => !v)}
              className="grid min-h-11 shrink-0 place-items-center"
            >
              <span
                className={
                  "relative block h-6 w-11 rounded-full transition-colors duration-150 ease-projet " + (auto ? "bg-eau" : "bg-filet-fort")
                }
              >
                <span
                  className={
                    "absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform duration-150 ease-projet " +
                    (auto ? "translate-x-5" : "")
                  }
                />
              </span>
            </button>
            <div className="grid gap-1 pt-2.5">
              <span id="auto-libelle" className="text-[14.5px] font-medium">
                Validation automatique
              </span>
              <span id="auto-aide" className="text-[13px] text-texte-secondaire">
                Valider automatiquement les signatures dont les informations sont identiques à la liste importée. Les autres passent
                dans « À vérifier ».
              </span>
            </div>
          </div>

          <Field
            id="whatsapp-task-force"
            libelle="Numéro WhatsApp de la Task Force (facultatif)"
            aide="Format international. Ouvert par le lien « Une question ? » de l'espace CEO, masqué s'il est vide."
            className="max-w-[420px]"
          >
            <Input
              id="whatsapp-task-force"
              name="whatsapp"
              type="tel"
              inputMode="tel"
              placeholder="+221 77 000 00 00"
              defaultValue={props.whatsapp ? formaterTelephone(props.whatsapp) : ""}
            />
          </Field>

          {erreurs.signature ? (
            <p role="alert" className="text-[13px] text-erreur">
              {erreurs.signature}
            </p>
          ) : null}
          <div>
            <Button type="submit" variante="principal" disabled={enCours}>
              <Save aria-hidden="true" strokeWidth={1.75} />
              Enregistrer
            </Button>
          </div>
        </form>
      </section>

      <section className={PANNEAU}>
        <h3 className="font-titre text-xl font-normal">Préoccupations</h3>
        {props.clotureDoleances === null ? (
          <p className="text-[14px] text-texte-secondaire">
            Ce réglage apparaît après l&apos;exécution de supabase/migrations/0009_doleances.sql.
          </p>
        ) : (
          <form onSubmit={enregistrerCloture} className="grid gap-4" noValidate>
            <Field
              id="cloture-doleances"
              libelle="Clôture des préoccupations"
              aide="Heure de Dakar. Indépendante de la clôture des signatures : après cette date, le serveur refuse toute nouvelle préoccupation. Pour le 8 janvier à minuit, saisissez le 9 janvier à 00:00."
              erreur={erreurs.doleances}
              className="max-w-[560px]"
            >
              <div className="max-w-[320px]">
                <Input
                  id="cloture-doleances"
                  name="clotureDoleances"
                  type="datetime-local"
                  required
                  value={saisieCloture}
                  onChange={(e) => setSaisieCloture(e.target.value)}
                  aria-describedby="cloture-doleances-apercu"
                />
              </div>
              <p id="cloture-doleances-apercu" aria-live="polite" className="text-[14px] text-encre">
                {apercuCloture ? `Soit le ${apercuCloture}` : "Indiquez la date et l'heure de clôture."}
              </p>
            </Field>
            <div>
              <Button type="submit" variante="principal" disabled={enCours}>
                <Save aria-hidden="true" strokeWidth={1.75} />
                Enregistrer
              </Button>
            </div>
          </form>
        )}
      </section>

      <section className={PANNEAU}>
        <h3 className="font-titre text-xl font-normal">Texte de consentement</h3>
        <p className="text-[13px] text-texte-secondaire">
          Affiché au CEO juste avant la signature. La case doit être cochée pour signer. Le texte accepté est conservé avec chaque
          signature.
        </p>
        {props.consentementVerrouille ? (
          <>
            <p className="rounded-controle border border-filet bg-sureleve px-4 py-3 text-[14.5px]">{props.texteConsentement}</p>
            <p className="flex items-start gap-2 text-[13px] text-texte-secondaire [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0">
              <Lock aria-hidden="true" strokeWidth={1.75} />
              Des CEO ont déjà signé avec ce texte : il ne peut plus changer, pour que tous les signataires aient accepté le même.
            </p>
          </>
        ) : (
          <form onSubmit={enregistrerTexte} className="grid gap-3" noValidate>
            <Field id="consentement" libelle="Texte de la case à cocher" erreur={erreurs.consentement}>
              <textarea
                id="consentement"
                name="consentement"
                defaultValue={props.texteConsentement}
                maxLength={600}
                className="min-h-[100px] w-full resize-y rounded-controle border border-filet-fort bg-surface p-3 text-[15px] outline-none focus:border-eau focus:shadow-[0_0_0_3px_var(--color-eau-doux)]"
              />
            </Field>
            <div>
              <Button type="submit" disabled={enCours}>
                <Save aria-hidden="true" strokeWidth={1.75} />
                Enregistrer
              </Button>
            </div>
          </form>
        )}
      </section>

      <section className={PANNEAU}>
        <h3 className="font-titre text-xl font-normal">Rédaction</h3>
        <form onSubmit={enregistrerLien} className="grid gap-3" noValidate>
          <Field
            id="google-doc"
            libelle="Lien du Google Doc de rédaction"
            aide="Affiché dans la rubrique Texte (« Ouvrir le Google Doc »). Laissez vide pour le retirer."
            erreur={erreurs.googleDoc}
          >
            <Input
              id="google-doc"
              name="url"
              type="url"
              inputMode="url"
              defaultValue={props.googleDocUrl}
              placeholder="https://docs.google.com/document/d/..."
            />
          </Field>
          <div>
            <Button type="submit" disabled={enCours}>
              <Save aria-hidden="true" strokeWidth={1.75} />
              Enregistrer
            </Button>
          </div>
        </form>
        <p className="text-[13px] text-texte-secondaire">
          En mode Word, le titre et le sous-titre de la page A4 viennent du document importé (styles Titre et Sous-titre).
        </p>
      </section>
      <Toast message={message} />
    </div>
  );
}
