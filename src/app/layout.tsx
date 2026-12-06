import type { Metadata } from "next";
import type { ReactNode } from "react";

import { fontVariables } from "@/lib/fonts";
import { accord, leNom } from "@/lib/nom-document";
import { lireNomDocumentPublic } from "@/lib/nom-document-serveur";
import { SCRIPT_MENU } from "@/lib/menu-admin";

import "./globals.css";

/* Adresse publique, pour les liens absolus de l'aperçu de partage (sinon, Vercel fournit la sienne) */
function adresseDuSite(): URL | undefined {
  try {
    return process.env.NEXT_PUBLIC_SITE_URL ? new URL(process.env.NEXT_PUBLIC_SITE_URL) : undefined;
  } catch {
    return undefined;
  }
}

/*
  Métadonnées du site : titre et description avec le nom du document en cours (D135), lu à chaque demande
  (repli sur le nom d'origine sans base ni configuration, par exemple au build sans variables).
*/
export async function generateMetadata(): Promise<Metadata> {
  const nom = await lireNomDocumentPublic();
  const titre = nom.titre.replace(/\s*\n\s*/g, " ");
  const description = `Lire et signer ${leNom(nom)} ${accord(nom, "présenté")} à Abu Dhabi`;
  return {
    metadataBase: adresseDuSite(),
    description,
    openGraph: {
      title: titre,
      description,
      type: "website",
      locale: "fr_SN",
      siteName: titre,
    },
    title: {
      default: titre,
      template: `%s · ${titre}`,
    },
    /* Aucune page à référencer (D29) */
    robots: { index: false, follow: false },
  };
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    /* data-menu et data-apparition sont posés par le script avant l'hydratation (menu de l'admin, R2) */
    <html lang="fr" className={fontVariables} suppressHydrationWarning>
      <head>
        {/* Menu de l'admin réduit ou déployé, appliqué avant le premier affichage : aucun saut au chargement */}
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_MENU }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
