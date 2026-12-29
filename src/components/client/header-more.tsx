"use client";

import { useEffect, useRef, useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { useRouter } from "next/navigation";
import { Bookmark, CircleHelp, Download, Keyboard, Settings, X } from "lucide-react";
import { MoreMenu } from "@/components/client/menu";
import { restartOnboarding } from "@/lib/lotb-actions";

/** Raccourcis clavier d'IsoTeams (fenêtre « Raccourcis clavier »). */
export const SHORTCUTS: [string, string][] = [
  ["Ctrl+K", "Recherche rapide (conversations, canaux, personnes)"],
  ["Ctrl+F", "Rechercher dans la conversation ou le canal ouvert"],
  ["Ctrl+Maj+F", "Filtrer la liste affichée"],
  ["Ctrl+Maj+,", "Paramètres (Mon compte)"],
  ["Alt+N", "Nouveau message"],
  ["Alt+R", "Citer le message sous le pointeur (ou le dernier reçu)"],
  ["Alt+Maj+R", "Répondre au dernier message reçu"],
  ["Maj+Échap", "Tout marquer comme lu (liste des conversations)"],
  ["Alt+Q", "Réduire toutes les sections de la liste"],
  ["↑", "Dans une zone de saisie vide : modifier mon dernier message"],
  ["Entrée / Maj+Entrée", "Envoyer / nouvelle ligne (inversable dans Mon compte)"],
  ["Ctrl+Alt+Maj+C", "Bloc de code"],
  ["Q, E, F, S, P, U, Suppr", "Dans le menu d’un message : citer, modifier, transférer, enregistrer, épingler, non lu, supprimer"],
];

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    ref.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-5 text-text shadow-2xl outline-none">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-navy">{title}</h2>
          <button type="button" onClick={onClose} className="rounded p-1 text-muted hover:bg-black/5" aria-label="Fermer"><X size={18} aria-hidden /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Appareil du visiteur, pour les instructions d'installation de l'application (PWA). */
function device() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  if (/Android/i.test(ua)) return "android";
  if (/Edg\//.test(ua)) return "edge";
  if (/Firefox/i.test(ua)) return "firefox";
  if (/Safari/i.test(ua) && !/Chrome/i.test(ua)) return "safari";
  return "chrome";
}

const INSTALL: Record<string, string[]> = {
  ios: ["Ouvrez IsoTeams dans Safari.", "Touchez le bouton Partager (carré avec une flèche vers le haut).", "Choisissez « Sur l’écran d’accueil », puis « Ajouter »."],
  android: ["Ouvrez IsoTeams dans Chrome.", "Touchez ⋮ en haut à droite.", "Choisissez « Installer l’application » (ou « Ajouter à l’écran d’accueil »)."],
  chrome: ["Dans la barre d’adresse de Chrome, cliquez sur l’icône d’installation (écran avec une flèche).", "Ou menu ⋮ › « Caster, enregistrer et partager » › « Installer la page en tant qu’application ».", "IsoTeams s’ouvre alors dans sa propre fenêtre, avec son icône dans la barre des tâches."],
  edge: ["Dans Edge, menu … › « Applications » › « Installer ce site en tant qu’application ».", "IsoTeams s’ouvre alors dans sa propre fenêtre."],
  safari: ["Sur Mac, dans Safari : menu Fichier › « Ajouter au Dock »."],
  firefox: ["Firefox n’installe pas les applications web. Ouvrez IsoTeams dans Chrome ou Edge pour l’installer."],
};

/**
 * « … » à côté de l'avatar (lot D4) : Paramètres (Ctrl+Maj+,), Aide (revoir la prise en main), Raccourcis clavier,
 * Installer l'application sur ce téléphone ou cet ordinateur.
 */
export function HeaderMore() {
  const router = useRouter();
  const [, start] = useTransition();
  const [dialog, setDialog] = useState<"keys" | "install" | null>(null);
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    const standalone = window.matchMedia("(display-mode: standalone)").matches;
    const t = setTimeout(() => setInstalled(standalone), 0);
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === "," || e.code === "Comma")) {
        e.preventDefault();
        router.push("/compte");
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      document.removeEventListener("keydown", onKey);
    };
  }, [router]);
  const steps = dialog === "install" ? INSTALL[device()] : [];
  return (
    <>
      <MoreMenu
        label="Paramètres et autres"
        className="rounded p-1.5 text-white/85 hover:bg-white/10 hover:text-white"
        items={[
          { label: "Paramètres", icon: Settings, kbd: "Ctrl+Maj+,", onSelect: () => router.push("/compte") },
          { label: "Éléments enregistrés", icon: Bookmark, onSelect: () => router.push("/enregistres") },
          { label: "Aide : revoir la prise en main", icon: CircleHelp, onSelect: () => start(async () => { await restartOnboarding(); router.refresh(); }) },
          { label: "Raccourcis clavier", icon: Keyboard, onSelect: () => setDialog("keys") },
          { label: "Installer l’application", icon: Download, hidden: installed, onSelect: () => (installEvent ? void installEvent.prompt().then(() => setInstallEvent(null)) : setDialog("install")) },
        ]}
      />
      {dialog === "keys" && (
        <Dialog title="Raccourcis clavier" onClose={() => setDialog(null)}>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-line">
              {SHORTCUTS.map(([k, d]) => (
                <tr key={k}>
                  <td className="whitespace-nowrap py-1.5 pr-4 align-top"><kbd className="rounded border border-line bg-paper px-1.5 py-0.5 font-sans text-xs">{k}</kbd></td>
                  <td className="py-1.5">{d}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-muted">Sur Mac, Ctrl correspond à ⌘.</p>
        </Dialog>
      )}
      {dialog === "install" && (
        <Dialog title="Installer IsoTeams" onClose={() => setDialog(null)}>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm">
            {steps.map((s) => <li key={s}>{s}</li>)}
          </ol>
          <p className="mt-3 text-xs text-muted">Une fois installée, IsoTeams peut recevoir les notifications même fermée (activez-les dans Mon compte).</p>
        </Dialog>
      )}
    </>
  );
}
