"use client";

import { FileUp, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type DragEvent } from "react";

import { cheminAnalyse, cheminDocument, cheminImagePage, TAILLE_MAX_PDF } from "@/lib/pdf/modele";
import { creerClientNavigateur } from "@/lib/supabase/client";

/*
  Dépôt du PDF officiel (prompt 10). Le fichier part directement du navigateur vers le stockage privé (bucket
  imports, réservé aux admins par la RLS), sans passer par une fonction Vercel (limitée à 4,5 Mo par envoi).
  pdf.js n'est chargé qu'ici, au moment du dépôt : chaque page devient une image en deux largeurs, son texte est
  extrait, puis l'écran « Vérifier le dépôt » s'ouvre. Le serveur relit tout avant de créer la version.
*/

const debutPdf = async (f: File) => {
  const t = new Uint8Array(await f.slice(0, 5).arrayBuffer());
  return t[0] === 0x25 && t[1] === 0x50 && t[2] === 0x44 && t[3] === 0x46 && t[4] === 0x2d;
};

export function ZoneDepotPdf({ titre }: { titre: string }) {
  const router = useRouter();
  const champ = useRef<HTMLInputElement>(null);
  const [survol, setSurvol] = useState(false);
  const [etape, setEtape] = useState<string | null>(null);
  const [avancement, setAvancement] = useState<{ fait: number; total: number } | null>(null);
  const [erreur, setErreur] = useState<string>();

  const deposer = async (fichier: File | undefined) => {
    if (!fichier || etape) return;
    setErreur(undefined);
    if (!/\.pdf$/i.test(fichier.name)) return setErreur("Choisissez le document officiel au format PDF.");
    if (fichier.size > TAILLE_MAX_PDF) return setErreur("Le PDF dépasse 25 Mo. Enregistrez-le en qualité standard, puis réessayez.");
    if (!(await debutPdf(fichier))) return setErreur("Ce fichier n'est pas un PDF.");

    const id = crypto.randomUUID();
    const dossier = `pdf/${id}`;
    try {
      const stockage = creerClientNavigateur().storage.from("imports");
      setEtape("Envoi du PDF");
      const envoi = await stockage.upload(cheminDocument(dossier), new Blob([fichier], { type: "application/pdf" }), { contentType: "application/pdf", upsert: false });
      if (envoi.error) throw new Error("Le PDF n'a pas pu être envoyé. Réessayez.");

      setEtape("Préparation des pages");
      const { analyserPdf } = await import("@/lib/pdf/navigateur");
      const analyse = await analyserPdf(
        fichier,
        async ({ page, largeur, blob }) => {
          const ext = blob.type === "image/webp" ? "webp" : "jpg";
          const r = await stockage.upload(cheminImagePage(dossier, page, largeur, ext), blob, { contentType: blob.type, upsert: true });
          if (r.error) throw new Error(`L'image de la page ${page} n'a pas pu être envoyée. Réessayez.`);
        },
        (fait, total) => setAvancement({ fait, total }),
      );
      const json = new Blob([JSON.stringify(analyse)], { type: "application/json" });
      const r = await stockage.upload(cheminAnalyse(dossier), json, { contentType: "application/json", upsert: true });
      if (r.error) throw new Error("L'analyse du PDF n'a pas pu être enregistrée. Réessayez.");
      router.push(`/admin/texte/verifier-pdf?d=${id}`);
    } catch (e) {
      setErreur(e instanceof Error && e.message ? e.message : "Le dépôt a échoué. Vérifiez la connexion, puis réessayez.");
      setEtape(null);
      setAvancement(null);
    } finally {
      if (champ.current) champ.current.value = "";
    }
  };

  const surDepot = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setSurvol(false);
    void deposer(e.dataTransfer.files[0]);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setSurvol(true);
      }}
      onDragLeave={() => setSurvol(false)}
      onDrop={surDepot}
      className={
        "grid justify-items-center gap-2.5 rounded-xl border-[1.5px] border-dashed p-5 text-center transition-colors duration-150 ease-projet " +
        (survol ? "border-eau bg-eau-doux" : "border-filet-fort bg-[#FAFAF9]")
      }
    >
      <FileUp aria-hidden="true" className="size-[26px] text-eau" strokeWidth={1.75} />
      <strong className="font-semibold">{titre}</strong>
      <span className="text-[13px] text-texte-secondaire">Le document officiel au format PDF, 25 Mo au plus.</span>
      <label
        className={
          "relative inline-flex min-h-11 cursor-pointer items-center gap-2 overflow-hidden rounded-controle border border-eau bg-eau px-4 text-[15px] font-medium text-white hover:bg-[#163f4b] " +
          "focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-eau " +
          (etape ? "pointer-events-none opacity-60" : "")
        }
      >
        <Upload aria-hidden="true" className="size-[18px]" strokeWidth={1.75} />
        {etape ?? "Choisir le PDF"}
        <input
          ref={champ}
          type="file"
          accept=".pdf,application/pdf"
          className="absolute inset-0 cursor-pointer opacity-0"
          onChange={(e) => void deposer(e.target.files?.[0])}
          disabled={etape !== null}
        />
      </label>
      {avancement ? (
        <div className="grid w-full max-w-[280px] gap-1" aria-live="polite">
          <progress className="h-2 w-full accent-eau" max={avancement.total} value={avancement.fait} aria-label="Préparation des pages" />
          <span className="text-[13px] text-texte-secondaire tabular-nums">
            Page {avancement.fait} sur {avancement.total}
          </span>
        </div>
      ) : (
        <span className="text-[13px] text-texte-secondaire">ou glissez-le ici</span>
      )}
      {erreur ? (
        <p role="alert" className="text-[13.5px] text-erreur">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
