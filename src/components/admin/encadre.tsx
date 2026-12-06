import type { ReactNode } from "react";

/* Encadré d'information (fond eau doux) ou d'avertissement (fond erreur doux) */
export function Encadre({ ton = "info", children }: { ton?: "info" | "erreur"; children: ReactNode }) {
  return (
    <div
      role={ton === "erreur" ? "alert" : "status"}
      className={
        "rounded-controle px-4 py-3 text-[14.5px] " +
        (ton === "erreur" ? "bg-erreur-doux text-[#7a2a1d]" : "bg-eau-doux text-[#173e49]")
      }
    >
      {children}
    </div>
  );
}
