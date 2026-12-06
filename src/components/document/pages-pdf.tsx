"use client";

import { FileText, Maximize2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { SignatureSvg } from "@/components/document/signature";
import {
  COLONNES_SIGNATURES,
  dispositionSignatures,
  FILET_DOC,
  GRIS_DOC,
  INTERLIGNE,
  pagesDuDocument,
  placementNumero,
  PT_EN_MM,
  TAILLES,
  tailleCellule,
  TEXTE_DOC,
  texteNumero,
  type EntreePage,
  type PartiePdf,
  type VuePdf,
} from "@/lib/pdf/modele";
import type { LigneAnnexeA4 } from "@/lib/signature/annexe";

/*
  Mode PDF (prompt 10) à l'écran : pages du PDF officiel en images (chargées à la demande, deux largeurs),
  et pages de signatures dessinées sur l'image de la page de fond avec la même géométrie que le PDF assemblé
  (lib/pdf/modele.ts). Unités relatives à la largeur de la page (cqw) : le rendu est le même à toute taille.
  Partagé par l'aperçu de l'admin (rubriques Texte et Document A4) et la lecture du CEO.
*/

type Sources = {
  /* Adresse de l'image d'une page du PDF, à la largeur demandée */
  page: (n: number, largeur: number) => string;
  /* Adresse de l'image de la page de fond */
  fond: (largeur: number) => string;
};

export type SignaturesEcran = {
  pages: (LigneAnnexeA4 | null)[][];
  parPage: number;
  phrase: string;
  /* Annexe réduite (D134), dernière page */
  mention?: string | null;
};

const TAILLES_IMAGE = "(min-width: 760px) 700px, 100vw";

/* Conversion millimètres et points en unités de la largeur de la page */
const enCqw = (mm: number, largeurMm: number) => `${(mm * 100) / largeurMm}cqw`;

function Numero({ pdf, numero, largeurMm }: { pdf: VuePdf; numero: number; largeurMm: number }) {
  const texte = texteNumero(numero, pdf.numerotation);
  if (!texte || !pdf.numerotation) return null;
  const n = pdf.numerotation;
  const { x, ancre } = placementNumero(n, largeurMm, pdf.zone.margeMm);
  const taille = n.taille * PT_EN_MM;
  const style: CSSProperties = {
    position: "absolute",
    bottom: enCqw(n.basMm - taille * 0.22, largeurMm),
    fontFamily: "var(--font-doc-sans)",
    fontSize: enCqw(taille, largeurMm),
    lineHeight: 1,
    color: n.couleur,
    whiteSpace: "nowrap",
    ...(ancre === "start" ? { left: enCqw(x, largeurMm) } : ancre === "end" ? { right: enCqw(largeurMm - x, largeurMm) } : { left: "50%", transform: "translateX(-50%)" }),
  };
  return (
    <span aria-hidden="true" style={style}>
      {texte}
    </span>
  );
}

/* Feuille : fond blanc, ombre douce, coins presque droits, proportions de la page */
function Feuille({ largeurMm, hauteurMm, etiquette, children }: { largeurMm: number; hauteurMm: number; etiquette: string; children: ReactNode }) {
  return (
    <div className="a4-wrap">
      <div className="pdf-feuille" role="region" aria-label={etiquette} style={{ aspectRatio: `${largeurMm} / ${hauteurMm}` }}>
        {children}
      </div>
    </div>
  );
}

export function PageImagePdf({
  pdf,
  entree,
  sources,
  prioritaire,
}: {
  pdf: VuePdf;
  entree: Extract<EntreePage, { sorte: "pdf" }>;
  sources: Sources;
  prioritaire?: boolean;
}) {
  const [petite, grande] = pdf.largeurs;
  return (
    <Feuille largeurMm={pdf.largeurMm} hauteurMm={pdf.hauteurMm} etiquette={`Page ${entree.numero}`}>
      {/* Image privée servie par une route qui contrôle l'accès : pas d'optimisation next/image (lien de courte durée) */}
      {/* eslint-disable-next-line @next/next/no-img-element -- lien signé privé, deux largeurs fournies */}
      <img
        src={sources.page(entree.page, petite)}
        srcSet={`${sources.page(entree.page, petite)} ${petite}w, ${sources.page(entree.page, grande)} ${grande}w`}
        sizes={TAILLES_IMAGE}
        alt={`Page ${entree.numero} du document. Son texte est disponible dans la version texte.`}
        loading={prioritaire ? "eager" : "lazy"}
        decoding="async"
        width={petite}
        height={Math.round((petite * pdf.hauteurMm) / pdf.largeurMm)}
        className="absolute inset-0 size-full"
      />
      <Numero pdf={pdf} numero={entree.numero} largeurMm={pdf.largeurMm} />
    </Feuille>
  );
}

export function PageSignaturesPdf({
  pdf,
  sources,
  signatures,
  index,
  numero,
}: {
  pdf: VuePdf;
  sources: Sources;
  signatures: SignaturesEcran;
  index: number;
  numero: number;
}) {
  const L = pdf.fond.largeurMm;
  const d = dispositionSignatures(pdf, signatures.parPage, signatures.phrase);
  const c = (mm: number) => enCqw(mm, L);
  const pt = (v: number) => c(v * PT_EN_MM);
  const lignes = signatures.pages[index] ?? [];
  const premiere = index === 0;
  const haut = premiere ? d.hautPremiere : d.hautSuivantes;
  const tailles = tailleCellule(d);
  const mention = index === signatures.pages.length - 1 ? signatures.mention : null;
  const avecMention = Boolean(mention) && lignes.length < signatures.parPage;
  const premierNumero = index * signatures.parPage + 1;
  const [petite, grande] = pdf.largeurs;
  const pad = c(1.6);
  const bordure = (v: number, couleur: string) => `${pt(v)} solid ${couleur}`;

  return (
    <Feuille largeurMm={L} hauteurMm={pdf.fond.hauteurMm} etiquette={`Page ${numero}, signataires`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- image privée de la page de fond, servie par une route contrôlée */}
      <img
        src={sources.fond(petite)}
        srcSet={`${sources.fond(petite)} ${petite}w, ${sources.fond(grande)} ${grande}w`}
        sizes={TAILLES_IMAGE}
        alt=""
        loading="lazy"
        decoding="async"
        className="absolute inset-0 size-full"
      />
      <div className="absolute inset-0" style={{ fontFamily: "var(--font-doc-sans)", color: TEXTE_DOC }}>
        {premiere ? (
          <>
            <h2
              className="absolute m-0 font-normal"
              style={{
                left: c(d.x),
                top: c(d.titre.y),
                fontFamily: pdf.titreSerif ? "var(--font-doc-serif)" : "var(--font-doc-sans)",
                fontWeight: pdf.titreSerif ? 400 : 700,
                fontSize: pt(d.titre.taille),
                lineHeight: INTERLIGNE,
                color: pdf.couleurs.principale,
                transform: "translateY(-12%)",
              }}
            >
              Les signataires
            </h2>
            {d.phrase && signatures.phrase.trim() ? (
              <p
                className="absolute m-0 overflow-hidden italic"
                style={{
                  left: c(d.x),
                  top: c(d.phrase.y),
                  width: c(d.largeur),
                  maxHeight: c(d.phrase.lignes * d.phrase.taille * PT_EN_MM * INTERLIGNE),
                  fontSize: pt(d.phrase.taille),
                  lineHeight: INTERLIGNE,
                  color: GRIS_DOC,
                }}
              >
                {signatures.phrase.trim()}
              </p>
            ) : null}
            <div className="absolute" style={{ left: c(d.x), top: c(d.filet.y), width: c(d.filet.largeur), borderTop: bordure(1.1, pdf.couleurs.accent) }} />
          </>
        ) : null}

        {/* Tableau : en-tête, puis les lignes présentes (signatures et lignes vides) */}
        <div className="absolute" role="table" aria-label="Signataires" style={{ left: c(d.x), top: c(haut), width: c(d.largeur) }}>
          <div
            role="row"
            className="grid"
            style={{
              gridTemplateColumns: d.colonnes.map((col) => c(col.largeur)).join(" "),
              height: c(d.hauteurEntete),
              borderTop: bordure(0.9, pdf.couleurs.principale),
              borderBottom: bordure(0.6, pdf.couleurs.principale),
            }}
          >
            {COLONNES_SIGNATURES.map((libelle, i) => (
              <div
                key={libelle}
                role="columnheader"
                className="flex min-w-0 items-end overflow-hidden font-bold uppercase"
                style={{
                  padding: `0 ${pad} ${c(1)}`,
                  fontSize: pt(TAILLES.entete),
                  lineHeight: INTERLIGNE,
                  letterSpacing: "0.1em",
                  color: GRIS_DOC,
                  borderLeft: i === 0 ? bordure(0.5, FILET_DOC) : undefined,
                  borderRight: bordure(0.5, FILET_DOC),
                }}
              >
                {libelle}
              </div>
            ))}
          </div>
          {lignes.map((l, k) => (
            <div
              key={l?.cle ?? `vide-${k}`}
              role="row"
              className="grid"
              style={{
                gridTemplateColumns: d.colonnes.map((col) => c(col.largeur)).join(" "),
                height: c(d.hauteurLigne),
                borderBottom: bordure(0.5, FILET_DOC),
              }}
            >
              {[0, 1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  role="cell"
                  className="flex min-w-0 flex-col justify-center overflow-hidden"
                  style={{
                    padding: i === 4 ? `${c(0.8)} ${c(1)}` : `0 ${pad}`,
                    fontSize: pt(tailles.cellule),
                    lineHeight: INTERLIGNE,
                    borderLeft: i === 0 ? bordure(0.5, FILET_DOC) : undefined,
                    borderRight: bordure(0.5, FILET_DOC),
                    color: i === 0 ? GRIS_DOC : undefined,
                  }}
                >
                  {i === 0 ? premierNumero + k : null}
                  {i === 1 && l ? <span className="line-clamp-3 [overflow-wrap:anywhere]">{l.entreprise}</span> : null}
                  {i === 2 && l ? <span className="line-clamp-3 [overflow-wrap:anywhere]">{l.maillon}</span> : null}
                  {i === 3 && l ? (
                    <>
                      <strong className="line-clamp-2 font-bold [overflow-wrap:anywhere]">
                        {l.prenom} {l.nom}
                      </strong>
                      <span className="line-clamp-2 [overflow-wrap:anywhere]" style={{ fontSize: pt(tailles.fonction), color: GRIS_DOC }}>
                        {l.fonction}
                      </span>
                    </>
                  ) : null}
                  {i === 4 && l ? (
                    l.masquee ? (
                      <span className="w-full text-center italic" style={{ color: GRIS_DOC }}>
                        Signé
                      </span>
                    ) : l.trace ? (
                      <SignatureSvg trace={l.trace} className="h-full" libelle={`Signature de ${l.prenom} ${l.nom}`} />
                    ) : l.image ? (
                      // eslint-disable-next-line @next/next/no-img-element -- lien signé privé, rendu identique au PDF
                      <img src={l.image} alt={`Signature de ${l.prenom} ${l.nom}`} className="mx-auto block max-h-full max-w-full object-contain mix-blend-multiply" />
                    ) : null
                  ) : null}
                </div>
              ))}
            </div>
          ))}
          {avecMention ? (
            <div
              role="row"
              className="grid place-items-center italic"
              style={{ height: c(d.hauteurLigne), borderBottom: bordure(0.5, FILET_DOC), fontSize: pt(TAILLES.mention), color: GRIS_DOC }}
            >
              <span role="cell">{mention}</span>
            </div>
          ) : null}
        </div>
      </div>
      <Numero pdf={pdf} numero={numero} largeurMm={L} />
    </Feuille>
  );
}

/* Zoom : « Ajusté » (largeur de l'écran, 700 px au plus), ou de 50 % à 300 % par paliers de 25 % */
const ZOOM_MIN = 50;
const ZOOM_MAX = 300;
const ZOOM_PAS = 25;
const LARGEUR_100 = 700;

export function VisionneusePdf({
  pdf,
  sources,
  signatures,
  partie = "complet",
  libelle,
  sousPage,
}: {
  pdf: VuePdf;
  sources: Sources;
  signatures: SignaturesEcran;
  partie?: PartiePdf;
  libelle?: string;
  /* Contenu sous chaque page (version texte, commentaire) */
  sousPage?: (entree: EntreePage) => ReactNode;
}) {
  const [zoom, setZoom] = useState<number | null>(null);
  const [pleinEcran, setPleinEcran] = useState(false);
  const pile = useRef<HTMLDivElement>(null);
  const [ajuste, setAjuste] = useState(100);
  const zoomEffectif = zoom ?? ajuste;
  const entrees = pagesDuDocument(pdf, signatures.pages.length, partie);
  const total = entrees.length;

  useLayoutEffect(() => {
    const page = pile.current?.querySelector<HTMLElement>(".a4-wrap");
    if (!page) return;
    const mesurer = () => {
      const largeur = page.getBoundingClientRect().width;
      if (largeur) setAjuste(Math.round((largeur / LARGEUR_100) * 100));
    };
    mesurer();
    const observateur = new ResizeObserver(mesurer);
    observateur.observe(page);
    return () => observateur.disconnect();
  }, [zoom, pleinEcran]);

  /* Plein écran : la lecture occupe tout l'écran (téléphone compris), Échap ou « Fermer » pour revenir */
  useEffect(() => {
    if (!pleinEcran) return;
    const avant = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const touche = (e: KeyboardEvent) => e.key === "Escape" && setPleinEcran(false);
    window.addEventListener("keydown", touche);
    return () => {
      document.body.style.overflow = avant;
      window.removeEventListener("keydown", touche);
    };
  }, [pleinEcran]);

  const barre = (
    <div className="flex flex-wrap items-center justify-between gap-2 text-[13.5px] text-texte-secondaire">
      <p className="flex min-w-0 items-start gap-1.5">
        <FileText aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
        <span>
          {libelle ? `${libelle} : ` : ""}
          <strong className="font-semibold text-encre">
            {total} page{total > 1 ? "s" : ""}
          </strong>
          {partie === "complet" && signatures.pages.length
            ? `, dont ${signatures.pages.length} page${signatures.pages.length > 1 ? "s" : ""} de signatures (${
                signatures.pages.length > 1 ? `pages ${pdf.pageSignatures} à ${pdf.pageSignatures + signatures.pages.length - 1}` : `page ${pdf.pageSignatures}`
              })`
            : ""}
          .
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Zoom" className="inline-flex items-stretch overflow-hidden rounded-controle border border-filet-fort">
          <button
            type="button"
            aria-pressed={zoom === null}
            onClick={() => setZoom(null)}
            className={"min-h-11 border-r border-filet px-3 text-[13px] " + (zoom === null ? "bg-encre text-white" : "bg-surface text-texte-secondaire hover:text-encre")}
          >
            Ajusté
          </button>
          <button
            type="button"
            aria-label="Réduire"
            onClick={() => setZoom(Math.max(ZOOM_MIN, Math.ceil(zoomEffectif / ZOOM_PAS) * ZOOM_PAS - ZOOM_PAS))}
            disabled={zoomEffectif <= ZOOM_MIN}
            className="min-h-11 min-w-11 border-r border-filet bg-surface text-[17px] text-texte-secondaire hover:text-encre disabled:opacity-40"
          >
            −
          </button>
          <span aria-live="polite" className="grid min-w-16 place-items-center border-r border-filet bg-surface px-2 text-[13px] tabular-nums">
            {zoomEffectif} %
          </span>
          <button
            type="button"
            aria-label="Agrandir"
            onClick={() => setZoom(Math.min(ZOOM_MAX, Math.floor(zoomEffectif / ZOOM_PAS) * ZOOM_PAS + ZOOM_PAS))}
            disabled={zoomEffectif >= ZOOM_MAX}
            className="min-h-11 min-w-11 bg-surface text-[17px] text-texte-secondaire hover:text-encre disabled:opacity-40"
          >
            +
          </button>
        </div>
        <button
          type="button"
          onClick={() => setPleinEcran((v) => !v)}
          aria-pressed={pleinEcran}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-controle border border-filet-fort bg-surface px-3 text-[13.5px] text-encre hover:border-eau [&_svg]:size-4"
        >
          {pleinEcran ? <X aria-hidden="true" strokeWidth={1.75} /> : <Maximize2 aria-hidden="true" strokeWidth={1.75} />}
          {pleinEcran ? "Fermer" : "Plein écran"}
        </button>
      </div>
    </div>
  );

  return (
    <div
      className={pleinEcran ? "fixed inset-0 z-50 grid content-start gap-3 overflow-y-auto bg-[#E9E5DC] p-3 min-[760px]:p-6" : "grid min-w-0 gap-2"}
      role={pleinEcran ? "dialog" : undefined}
      aria-modal={pleinEcran ? true : undefined}
      aria-label={pleinEcran ? "Lecture en plein écran" : undefined}
    >
      <div className={pleinEcran ? "barre-fixe sticky top-0 z-10 -mx-3 -mt-3 px-3 py-2 min-[760px]:-mx-6 min-[760px]:-mt-6 min-[760px]:px-6" : ""}>{barre}</div>
      <div
        ref={pile}
        className="a4-stack"
        data-zoom={zoom === null ? undefined : ""}
        style={zoom === null ? undefined : ({ "--largeur-page": `${(LARGEUR_100 * zoom) / 100}px` } as CSSProperties)}
      >
        {entrees.map((entree, i) => (
          <div key={entree.sorte === "pdf" ? `p${entree.page}` : `s${entree.index}`} className="grid gap-2">
            {entree.sorte === "pdf" ? (
              <PageImagePdf pdf={pdf} entree={entree} sources={sources} prioritaire={i === 0} />
            ) : (
              <PageSignaturesPdf pdf={pdf} sources={sources} signatures={signatures} index={entree.index} numero={entree.numero} />
            )}
            {sousPage ? <div className="mx-auto w-full max-w-[700px]">{sousPage(entree)}</div> : null}
          </div>
        ))}
      </div>
    </div>
  );
}
