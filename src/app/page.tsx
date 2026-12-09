import { Apparition } from "@/components/apparition";
import { ChronoSignatures } from "@/components/chrono-signatures";
import { DrapeauOndulant } from "@/components/drapeau";
import { chronoVisible } from "@/lib/chrono";
import { lireClotureSignaturesPublique, lireNomDocumentPublic } from "@/lib/nom-document-serveur";

/*
  Accueil : drapeau du Sénégal (R2, prompt 11.1), titre complet du document en cours (D135), sous-titre s'il existe,
  et chrono de clôture des signatures sous la ligne de la conférence, seulement quand le document est gelé et que la
  date limite n'est pas passée (D152)
*/
export const dynamic = "force-dynamic";

export default async function Accueil() {
  const [nom, cloture] = await Promise.all([lireNomDocumentPublic(), lireClotureSignaturesPublique()]);
  const maintenant = new Date();
  return (
    <main
      data-ambiance="ceo"
      className="flex min-h-dvh items-center justify-center px-4 py-12 sm:px-8"
    >
      <Apparition className="w-full max-w-2xl text-center">
        <DrapeauOndulant className="mx-auto mb-6" />
        <h1 className="font-titre text-[28px] leading-tight font-normal tracking-[-0.01em] text-balance text-encre sm:text-[40px]">
          {nom.titre.replace(/\s*\n\s*/g, " ")}
        </h1>
        {nom.sousTitre ? <p className="mt-3 font-titre text-[18px] text-encre sm:text-[21px]">{nom.sousTitre}</p> : null}
        <p className="mt-4 text-[15px] text-texte-secondaire sm:text-base">
          Conférence des Nations Unies sur l&apos;eau · Abu&nbsp;Dhabi, décembre 2026
        </p>
        {cloture && chronoVisible(cloture.statut, cloture.dateLimite, maintenant) ? (
          <ChronoSignatures limite={cloture.dateLimite} serveur={maintenant.toISOString()} variante="accueil" annoncer className="mt-4" />
        ) : null}
        <div aria-hidden="true" className="mx-auto mt-8 h-0 w-24 border-t-2 border-doc-or" />
        <p className="mt-8 text-base text-encre">
          Cette plateforme est réservée aux dirigeants qui ont reçu un lien personnel.
        </p>
      </Apparition>
    </main>
  );
}
