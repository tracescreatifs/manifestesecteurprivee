"use client";

import { AlertTriangle, CheckCircle2, FilePlus2, FileUp, Info, Upload, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";

import { PageImagePdf, PageSignaturesPdf } from "@/components/document/pages-pdf";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  cheminFond,
  cheminFondJson,
  cheminImageFond,
  COULEURS_PAR_DEFAUT,
  GRIS_DOC,
  pagesDuDocument,
  TAILLE_MAX_FOND,
  ZONE_PAR_DEFAUT,
  type CouleursDocument,
  type Numerotation,
  type VuePdf,
  type ZoneFond,
} from "@/lib/pdf/modele";
import type { AnalysePdf } from "@/lib/pdf/schema";
import { creerClientNavigateur } from "@/lib/supabase/client";

import { annulerDepotPdf, creerVersionPdf } from "../actions-pdf";

export type FondPrecedent = {
  version: number;
  dossier: string;
  largeurMm: number;
  hauteurMm: number;
  images: string[];
  zone: ZoneFond;
  couleurs: CouleursDocument;
  titreSerif: boolean;
  numerotation: Numerotation | null;
  pageSignatures: number;
  nombrePages: number;
};

type Fond = { dossier: string; largeurMm: number; hauteurMm: number; images: string[] };

const PANNEAU = "grid gap-3 rounded-carte bg-surface shadow-douce p-5";
const SELECT =
  "min-h-11 w-full rounded-controle border border-filet-fort bg-surface px-3 text-[15px] focus:border-eau focus:shadow-[0_0_0_3px_var(--color-eau-doux)] focus:outline-none";

const listePages = (pages: number[]) =>
  pages.length > 6 ? `${pages.slice(0, 6).join(", ")} et ${pages.length - 6} autres` : pages.join(", ");

export function VerifierPdf({
  dossier,
  analyse,
  images,
  fondPrecedent,
  gele,
  numeroSuivant,
  parPage,
  phrase,
}: {
  dossier: string;
  analyse: AnalysePdf;
  /* Liens signés des images de chaque page, dans l'ordre des largeurs */
  images: string[][];
  fondPrecedent: FondPrecedent | null;
  gele: boolean;
  numeroSuivant: number;
  parPage: number;
  phrase: string;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string>();
  const [pageSignatures, setPageSignatures] = useState(
    fondPrecedent && fondPrecedent.nombrePages === analyse.nombrePages
      ? fondPrecedent.pageSignatures
      : (analyse.pageSignaturesProposee ?? analyse.nombrePages),
  );
  const [fond, setFond] = useState<Fond | null>(
    fondPrecedent
      ? { dossier: fondPrecedent.dossier, largeurMm: fondPrecedent.largeurMm, hauteurMm: fondPrecedent.hauteurMm, images: fondPrecedent.images }
      : null,
  );
  const [envoiFond, setEnvoiFond] = useState(false);
  const [erreurFond, setErreurFond] = useState<string>();
  const [zone, setZone] = useState<ZoneFond>(fondPrecedent?.zone ?? ZONE_PAR_DEFAUT);
  const [couleurs, setCouleurs] = useState<CouleursDocument>(fondPrecedent?.couleurs ?? COULEURS_PAR_DEFAUT);
  const [titreSerif, setTitreSerif] = useState(fondPrecedent?.titreSerif ?? analyse.titreSerif);
  const detecte = analyse.numeroDetecte;
  const [numeroter, setNumeroter] = useState(fondPrecedent ? fondPrecedent.numerotation !== null : detecte !== null);
  const [numerotation, setNumerotation] = useState<Numerotation>(
    fondPrecedent?.numerotation ?? {
      position: detecte?.position ?? "centre",
      basMm: detecte ? Math.max(2, Math.min(60, detecte.basMm)) : 10,
      taille: detecte ? Math.max(5, Math.min(24, detecte.taille)) : 9,
      couleur: GRIS_DOC,
      style: "n",
      debut: analyse.numerosDetectes[0] ?? 2,
    },
  );
  const [correction, setCorrection] = useState(false);
  /* Adresses locales des images de la page de fond déposée ici, libérées en quittant l'écran */
  const [locales, setLocales] = useState<string[]>([]);
  useEffect(() => () => locales.forEach((u) => URL.revokeObjectURL(u)), [locales]);

  const vue: VuePdf | null = useMemo(
    () =>
      fond
        ? {
            nombrePages: analyse.nombrePages,
            largeurMm: analyse.largeurMm,
            hauteurMm: analyse.hauteurMm,
            pageSignatures,
            largeurs: analyse.largeurs,
            image: analyse.image,
            textes: analyse.textes,
            numerosDetectes: analyse.numerosDetectes,
            fond: { largeurMm: fond.largeurMm, hauteurMm: fond.hauteurMm },
            zone,
            couleurs,
            titreSerif,
            numerotation: numeroter ? numerotation : null,
          }
        : null,
    [analyse, fond, pageSignatures, zone, couleurs, titreSerif, numeroter, numerotation],
  );
  const sources = useMemo(
    () => ({
      page: (n: number, largeur: number) => images[n - 1]?.[analyse.largeurs.indexOf(largeur)] ?? "",
      fond: (largeur: number) => fond?.images[analyse.largeurs.indexOf(largeur)] ?? "",
    }),
    [images, fond, analyse.largeurs],
  );

  const deposerFond = async (fichier: File | undefined) => {
    if (!fichier || envoiFond) return;
    setErreurFond(undefined);
    if (!/\.pdf$/i.test(fichier.name)) return setErreurFond("Choisissez la page de fond au format PDF.");
    if (fichier.size > TAILLE_MAX_FOND) return setErreurFond("La page de fond dépasse 5 Mo.");
    setEnvoiFond(true);
    const id = `pdf/${crypto.randomUUID()}`;
    try {
      const stockage = creerClientNavigateur().storage.from("imports");
      const envoi = await stockage.upload(cheminFond(id), new Blob([fichier], { type: "application/pdf" }), { contentType: "application/pdf", upsert: false });
      if (envoi.error) throw new Error("La page de fond n'a pas pu être envoyée. Réessayez.");
      const { analyserFond } = await import("@/lib/pdf/navigateur");
      const urls: string[] = [];
      const resultat = await analyserFond(fichier, async ({ largeur, blob }) => {
        const ext = blob.type === "image/webp" ? "webp" : "jpg";
        const r = await stockage.upload(cheminImageFond(id, largeur, ext), blob, { contentType: blob.type, upsert: true });
        if (r.error) throw new Error("L'image de la page de fond n'a pas pu être envoyée. Réessayez.");
        urls.push(URL.createObjectURL(blob));
      });
      const r = await stockage.upload(cheminFondJson(id), new Blob([JSON.stringify(resultat)], { type: "application/json" }), {
        contentType: "application/json",
        upsert: true,
      });
      if (r.error) throw new Error("L'analyse de la page de fond n'a pas pu être enregistrée. Réessayez.");
      setLocales((l) => [...l, ...urls]);
      setFond({ dossier: id, largeurMm: resultat.largeurMm, hauteurMm: resultat.hauteurMm, images: urls });
      setZone(resultat.zone);
      setCouleurs(resultat.couleurs);
    } catch (e) {
      setErreurFond(e instanceof Error && e.message ? e.message : "Le dépôt a échoué. Réessayez.");
    } finally {
      setEnvoiFond(false);
    }
  };

  const creer = () =>
    demarrer(async () => {
      setErreur(undefined);
      if (!fond) return setErreur("Déposez la page de fond des signatures.");
      const r = await creerVersionPdf({
        dossier,
        fond: fond.dossier,
        pageSignatures,
        zone,
        couleurs,
        titreSerif,
        numerotation: numeroter ? numerotation : null,
        correctionMineure: correction,
      });
      if (!r.ok) return setErreur(r.erreur);
      router.push("/admin/texte");
      router.refresh();
    });

  const abandonner = () =>
    demarrer(async () => {
      await annulerDepotPdf({ dossier, fond: fond && fond.dossier !== fondPrecedent?.dossier ? fond.dossier : null });
      router.push("/admin/texte");
    });

  /* Aperçus : la première page de signatures (vide), et une page de texte avec son numéro */
  const pageNumerotee = useMemo(() => {
    if (!vue) return null;
    const entrees = pagesDuDocument(vue, 1);
    return entrees.find((e) => e.sorte === "pdf" && e.numero >= (numeroter ? numerotation.debut : 2)) ?? entrees[0];
  }, [vue, numeroter, numerotation.debut]);
  const changementStructure = gele && fondPrecedent && (fondPrecedent.nombrePages !== analyse.nombrePages || fondPrecedent.pageSignatures !== pageSignatures);
  const zoneTropPetite = fond ? zone.hautMm + zone.basMm > fond.hauteurMm - 60 : false;

  const champMm = (id: string, libelle: string, valeur: number, changer: (v: number) => void, min: number, max: number, pas = 1) => (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-[13px] font-medium text-texte-secondaire">
        {libelle}
      </label>
      <Input id={id} type="number" inputMode="decimal" min={min} max={max} step={pas} value={valeur} onChange={(e) => changer(Math.max(min, Math.min(max, Number(e.target.value) || 0)))} />
    </div>
  );

  return (
    <div className="grid gap-5">
      <div>
        <h2 className="font-titre text-[30px] leading-tight font-light tracking-[-0.01em]">Vérifier le dépôt</h2>
        <p className="mt-1 max-w-[70ch] text-texte-secondaire [overflow-wrap:anywhere]">
          {analyse.fichier} : <strong className="font-semibold text-encre">{analyse.nombrePages} pages</strong>
          {` (${Math.round(analyse.largeurMm)} × ${Math.round(analyse.hauteurMm)} mm)`}. Choisissez la page de signatures, déposez la page de fond,
          puis créez la version {numeroSuivant}.
        </p>
      </div>

      {analyse.numerosDetectes.length ? (
        <div role="note" className="flex items-start gap-2.5 rounded-controle bg-argile-doux px-4 py-3 text-[14px] text-[#6d3818]">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-[18px] shrink-0" strokeWidth={1.75} />
          <p>
            Des numéros de page sont déjà imprimés en pied de page (pages {listePages(analyse.numerosDetectes)}). Le nombre de pages de signatures
            varie avec le nombre de signataires : après la page de signatures, ces numéros fixes deviennent faux. Retirez-les du PDF officiel, puis
            cochez « Numéroter les pages » : la plateforme numérote alors tout le document, dans le même style.
          </p>
        </div>
      ) : null}

      {gele ? (
        <div role="note" className="grid gap-2 rounded-controle bg-argile-doux px-4 py-3 text-[14px] text-[#6d3818]">
          <p className="flex items-start gap-2.5">
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-[18px] shrink-0" strokeWidth={1.75} />
            Le texte est gelé : ce dépôt sera une correction mineure. Seules les fautes de frappe sont admises. Les signatures déjà recueillies restent
            valables.
          </p>
          {changementStructure ? (
            <p className="pl-7">
              Attention : le nombre de pages ou la page de signatures diffère de la version {fondPrecedent?.version}. Une correction mineure ne change
              normalement pas la mise en page.
            </p>
          ) : null}
          <label className="flex min-h-11 items-start gap-2.5 pl-7">
            <input type="checkbox" checked={correction} onChange={(e) => setCorrection(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-eau" />
            <span>Il s&apos;agit d&apos;une correction mineure (fautes de frappe), qui ne change pas le sens du texte</span>
          </label>
        </div>
      ) : null}

      <div className="grid items-start gap-5 min-[1180px]:grid-cols-[360px_minmax(0,1fr)]">
        <div className="grid gap-4 min-[1180px]:sticky min-[1180px]:top-24">
          <section className={PANNEAU} aria-labelledby="titre-page-signatures">
            <h3 id="titre-page-signatures" className="font-titre text-xl font-normal">
              Page de signatures
            </h3>
            <div className="grid gap-1.5">
              <label htmlFor="page-signatures" className="text-[13px] font-medium text-texte-secondaire">
                Page du PDF à remplacer par les pages de signatures
              </label>
              <select id="page-signatures" className={SELECT} value={pageSignatures} onChange={(e) => setPageSignatures(Number(e.target.value))}>
                {Array.from({ length: analyse.nombrePages }, (_, i) => (
                  <option key={i + 1} value={i + 1}>
                    Page {i + 1}
                  </option>
                ))}
              </select>
              <p className="text-[13px] text-texte-secondaire">Vous pouvez aussi la choisir dans les miniatures.</p>
            </div>
          </section>

          <section className={PANNEAU} aria-labelledby="titre-fond">
            <h3 id="titre-fond" className="font-titre text-xl font-normal">
              Page de fond des signatures
            </h3>
            <p className="text-[13px] text-texte-secondaire">
              Un PDF d&apos;une seule page, avec l&apos;en-tête et le pied de page du document seulement. Le tableau des signataires se place entre
              les deux.
            </p>
            {fond ? (
              <p className="flex items-center gap-2 text-[14px] [&_svg]:size-4 [&_svg]:text-succes">
                <CheckCircle2 aria-hidden="true" strokeWidth={1.75} />
                {fondPrecedent && fond.dossier === fondPrecedent.dossier ? `Page de fond de la version ${fondPrecedent.version}` : "Page de fond déposée"}
              </p>
            ) : null}
            <label
              className={
                "relative inline-flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-controle border border-filet-fort bg-surface px-4 text-[15px] font-medium focus-within:border-eau focus-within:shadow-[0_0_0_3px_var(--color-eau-doux)] [&_svg]:size-[18px] " +
                (envoiFond ? "pointer-events-none opacity-60" : "")
              }
            >
              {fond ? <FileUp aria-hidden="true" strokeWidth={1.75} /> : <Upload aria-hidden="true" strokeWidth={1.75} />}
              {envoiFond ? "Préparation de la page" : fond ? "Déposer une autre page de fond" : "Choisir la page de fond"}
              <input
                type="file"
                accept=".pdf,application/pdf"
                className="absolute inset-0 cursor-pointer opacity-0"
                disabled={envoiFond}
                onChange={(e) => {
                  void deposerFond(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            {erreurFond ? (
              <p role="alert" className="text-[13.5px] text-erreur">
                {erreurFond}
              </p>
            ) : null}
            {fond ? (
              <>
                <fieldset className="grid gap-2">
                  <legend className="mb-1 text-[13px] font-medium text-texte-secondaire">Zone du tableau (millimètres)</legend>
                  <div className="grid grid-cols-3 gap-2">
                    {champMm("zone-haut", "En haut", zone.hautMm, (v) => setZone((z) => ({ ...z, hautMm: v })), 0, 200)}
                    {champMm("zone-bas", "En bas", zone.basMm, (v) => setZone((z) => ({ ...z, basMm: v })), 0, 200)}
                    {champMm("zone-marge", "Côtés", zone.margeMm, (v) => setZone((z) => ({ ...z, margeMm: v })), 0, 60)}
                  </div>
                  {zoneTropPetite ? (
                    <p role="alert" className="text-[13px] text-erreur">
                      La zone du tableau est trop petite : réduisez la marge haute ou la marge basse.
                    </p>
                  ) : (
                    <p className="text-[13px] text-texte-secondaire">Repérées sur la page de fond : ajustez si l&apos;aperçu le demande.</p>
                  )}
                </fieldset>
                <fieldset className="grid gap-2">
                  <legend className="mb-1 text-[13px] font-medium text-texte-secondaire">Couleurs du document</legend>
                  <div className="flex flex-wrap gap-4">
                    {(
                      [
                        ["principale", "Titre et tableau"],
                        ["accent", "Filet"],
                      ] as const
                    ).map(([cle, libelle]) => (
                      <label key={cle} className="flex min-h-11 items-center gap-2 text-[14px]">
                        <input
                          type="color"
                          value={couleurs[cle]}
                          onChange={(e) => setCouleurs((c) => ({ ...c, [cle]: e.target.value.toUpperCase() }))}
                          className="size-11 cursor-pointer rounded-controle border border-filet-fort bg-surface p-1"
                        />
                        {libelle}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div className="grid gap-1.5">
                  <label htmlFor="titre-police" className="text-[13px] font-medium text-texte-secondaire">
                    Police du titre « Les signataires »
                  </label>
                  <select id="titre-police" className={SELECT} value={titreSerif ? "serif" : "sans"} onChange={(e) => setTitreSerif(e.target.value === "serif")}>
                    <option value="serif">Avec empattements (comme Georgia)</option>
                    <option value="sans">Sans empattements (comme Calibri)</option>
                  </select>
                  {analyse.polices.length ? (
                    <p className="text-[13px] text-texte-secondaire [overflow-wrap:anywhere]">Polices du PDF : {analyse.polices.slice(0, 6).join(", ")}.</p>
                  ) : null}
                </div>
              </>
            ) : null}
          </section>

          <section className={PANNEAU} aria-labelledby="titre-numerotation">
            <h3 id="titre-numerotation" className="font-titre text-xl font-normal">
              Numérotation
            </h3>
            <label className="flex min-h-11 items-start gap-2.5 text-[14.5px]">
              <input type="checkbox" checked={numeroter} onChange={(e) => setNumeroter(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-eau" />
              <span>Numéroter les pages (numérotation continue, pages de signatures comprises)</span>
            </label>
            {numeroter ? (
              <div className="grid grid-cols-2 gap-2">
                <div className="grid gap-1.5">
                  <label htmlFor="num-position" className="text-[13px] font-medium text-texte-secondaire">
                    Position
                  </label>
                  <select
                    id="num-position"
                    className={SELECT}
                    value={numerotation.position}
                    onChange={(e) => setNumerotation((n) => ({ ...n, position: e.target.value as Numerotation["position"] }))}
                  >
                    <option value="gauche">À gauche</option>
                    <option value="centre">Au centre</option>
                    <option value="droite">À droite</option>
                  </select>
                </div>
                <div className="grid gap-1.5">
                  <label htmlFor="num-style" className="text-[13px] font-medium text-texte-secondaire">
                    Style
                  </label>
                  <select
                    id="num-style"
                    className={SELECT}
                    value={numerotation.style}
                    onChange={(e) => setNumerotation((n) => ({ ...n, style: e.target.value as Numerotation["style"] }))}
                  >
                    <option value="n">4</option>
                    <option value="page-n">Page 4</option>
                  </select>
                </div>
                {champMm("num-bas", "Hauteur (mm)", numerotation.basMm, (v) => setNumerotation((n) => ({ ...n, basMm: v })), 2, 60, 0.5)}
                {champMm("num-taille", "Taille (points)", numerotation.taille, (v) => setNumerotation((n) => ({ ...n, taille: v })), 5, 24, 0.5)}
                {champMm("num-debut", "À partir de la page", numerotation.debut, (v) => setNumerotation((n) => ({ ...n, debut: Math.round(v) })), 1, analyse.nombrePages)}
                <label className="flex min-h-11 items-center gap-2 self-end text-[14px]">
                  <input
                    type="color"
                    value={numerotation.couleur}
                    onChange={(e) => setNumerotation((n) => ({ ...n, couleur: e.target.value.toUpperCase() }))}
                    className="size-11 cursor-pointer rounded-controle border border-filet-fort bg-surface p-1"
                  />
                  Couleur
                </label>
              </div>
            ) : null}
          </section>

          {erreur ? (
            <p role="alert" className="rounded-controle bg-erreur-doux px-4 py-3 text-[14px] text-[#7a2a1d]">
              {erreur}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button variante="principal" onClick={creer} disabled={enCours || !fond || zoneTropPetite || (gele && !correction)}>
              <FilePlus2 aria-hidden="true" strokeWidth={1.75} />
              Créer la version {numeroSuivant}
            </Button>
            <Button variante="discret" onClick={abandonner} disabled={enCours}>
              <X aria-hidden="true" strokeWidth={1.75} />
              Abandonner
            </Button>
          </div>
        </div>

        <div className="grid min-w-0 gap-5">
          <section className="grid gap-3" aria-labelledby="titre-apercu">
            <h3 id="titre-apercu" className="font-titre text-xl font-normal">
              Aperçu
            </h3>
            {vue ? (
              <div className="grid gap-5 min-[900px]:grid-cols-2">
                <div className="grid content-start gap-2">
                  <p className="text-[13px] text-texte-secondaire">Première page de signatures (page {pageSignatures}), lignes vides</p>
                  <PageSignaturesPdf
                    pdf={vue}
                    sources={sources}
                    signatures={{ pages: [Array<null>(parPage).fill(null)], parPage, phrase }}
                    index={0}
                    numero={pageSignatures}
                  />
                </div>
                {pageNumerotee && pageNumerotee.sorte === "pdf" ? (
                  <div className="grid content-start gap-2">
                    <p className="text-[13px] text-texte-secondaire">Page {pageNumerotee.numero}{numeroter ? ", avec son numéro" : ""}</p>
                    <PageImagePdf pdf={vue} entree={pageNumerotee} sources={sources} prioritaire />
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="flex items-start gap-2 rounded-controle bg-sureleve px-4 py-3 text-[14px] [&_svg]:mt-0.5 [&_svg]:size-[18px] [&_svg]:shrink-0">
                <Info aria-hidden="true" strokeWidth={1.75} />
                Déposez la page de fond pour voir l&apos;aperçu des pages de signatures.
              </p>
            )}
          </section>

          <section className="grid gap-3" aria-labelledby="titre-miniatures">
            <h3 id="titre-miniatures" className="font-titre text-xl font-normal">
              Les {analyse.nombrePages} pages du PDF
            </h3>
            <ol className="grid grid-cols-2 gap-3 min-[560px]:grid-cols-3 min-[900px]:grid-cols-4">
              {images.map((liens, i) => {
                const n = i + 1;
                const choisie = n === pageSignatures;
                return (
                  <li key={n}>
                    <button
                      type="button"
                      aria-pressed={choisie}
                      aria-label={`Page ${n}${choisie ? ", page de signatures remplacée" : ""} : choisir comme page de signatures`}
                      onClick={() => setPageSignatures(n)}
                      className={
                        "grid w-full gap-1.5 rounded-controle p-1.5 text-left text-[13px] outline-offset-2 " +
                        (choisie ? "bg-argile-doux ring-2 ring-argile" : "hover:bg-sureleve")
                      }
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- lien signé privé (une heure) */}
                      <img
                        src={liens[0]}
                        alt=""
                        loading="lazy"
                        className={"block w-full rounded-[2px] bg-white shadow-douce " + (choisie ? "opacity-60" : "")}
                        style={{ aspectRatio: `${analyse.largeurMm} / ${analyse.hauteurMm}` }}
                      />
                      <span className="flex flex-wrap items-center gap-x-1.5">
                        <span className="font-medium">Page {n}</span>
                        {choisie ? <span className="text-[#8a4724]">remplacée par les signatures</span> : null}
                        {analyse.numerosDetectes.includes(n) ? <span className="text-texte-secondaire">numéro imprimé</span> : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
