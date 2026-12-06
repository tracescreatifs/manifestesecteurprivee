"use client";

import { createContext, useContext, type ReactNode } from "react";

import { NOM_PAR_DEFAUT, type NomDocument } from "@/lib/nom-document";

/* Nom du document pour les composants du navigateur (admin et espace CEO), fourni par la page ou le layout */
const Contexte = createContext<NomDocument>(NOM_PAR_DEFAUT);

export function FournisseurNomDocument({ nom, children }: { nom: NomDocument; children: ReactNode }) {
  return <Contexte.Provider value={nom}>{children}</Contexte.Provider>;
}

export function useNomDocument(): NomDocument {
  return useContext(Contexte);
}
