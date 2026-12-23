"use client";

import { errorText } from "@/lib/user-error";

/** Erreur dans la mise en page racine (rare) : page autonome, sans les styles de l'application. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="fr">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0, background: "#f5f5f5", color: "#242424" }}>
        <title>IsoTeams : problème</title>
        <div style={{ textAlign: "center", maxWidth: 420, padding: 24 }}>
          <h1 style={{ fontSize: 20, color: "#1e304f" }}>Un problème est survenu</h1>
          <p style={{ fontSize: 14, color: "#616161" }}>{errorText(error, "IsoTeams ne répond pas correctement. Réessayez dans un instant.")}</p>
          <button onClick={() => retry()} style={{ marginTop: 12, padding: "8px 16px", borderRadius: 6, border: 0, background: "#1e304f", color: "#fff", cursor: "pointer" }}>
            Réessayer
          </button>
        </div>
      </body>
    </html>
  );
}
