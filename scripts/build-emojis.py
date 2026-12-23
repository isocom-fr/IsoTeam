#!/usr/bin/env python3
"""
Génère la liste des émojis du sélecteur (src/lib/emoji-data.ts) et leurs images (public/emoji/*.webp).

Sources (licence MIT) :
  - images : Fluent Emoji 3D de Microsoft, paquet npm @lobehub/fluent-emoji-3d (assets/<code>.webp)
  - noms et mots-clés français, catégories : paquet npm emojibase-data (fr/data.json, fr/messages.json)

Usage : python3 scripts/build-emojis.py <dossier fluent/package> <dossier emojibase/package>
Ne garde que les émojis qui ont une image Fluent, sans les variantes de couleur de peau.
"""
import json, os, subprocess, sys

fluent, base = sys.argv[1], sys.argv[2]
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
assets = {f[:-5] for f in os.listdir(os.path.join(fluent, "assets")) if f.endswith(".webp")}
data = json.load(open(os.path.join(base, "fr/data.json")))
subgroups = {s["order"]: s["key"] for s in json.load(open(os.path.join(base, "fr/messages.json")))["subgroups"]}

CATS = [
    ("smileys", "Smileys"), ("gestes", "Gestes"), ("personnes", "Personnes"), ("animaux", "Animaux et nature"),
    ("nourriture", "Nourriture et boissons"), ("voyages", "Voyages et lieux"), ("activites", "Activités"),
    ("objets", "Objets"), ("symboles", "Symboles"), ("drapeaux", "Drapeaux"),
]
GROUP = {0: "smileys", 3: "animaux", 4: "nourriture", 5: "voyages", 6: "activites", 7: "objets", 8: "symboles", 9: "drapeaux"}

def asset_name(hexcode):
    h = hexcode.lower()
    for cand in (h, h.replace("-fe0f", ""), h + "-fe0f"):
        if cand in assets:
            return cand
    return None

out = {k: [] for k, _ in CATS}
files = {}
for e in sorted(data, key=lambda x: x.get("order", 1e9)):
    g = e.get("group")
    if g is None or g == 2:
        continue
    if g == 1:
        cat = "gestes" if subgroups.get(e.get("subgroup"), "").startswith("hand") else "personnes"
    else:
        cat = GROUP.get(g)
    name = asset_name(e["hexcode"])
    if not cat or not name:
        continue
    kw = " ".join([e["label"]] + [t for t in e.get("tags", []) if t not in e["label"]])
    out[cat].append([e["emoji"], kw, name])
    files[name] = True

lines = [
    "/* Fichier généré par scripts/build-emojis.py : ne pas modifier à la main. */",
    "/* Images Fluent Emoji (Microsoft, licence MIT) ; libellés français : emojibase (licence MIT). */",
    "export type EmojiItem = [emoji: string, keywords: string, file: string];",
    "export type EmojiCategory = { id: string; label: string; items: EmojiItem[] };",
    "export const EMOJI_CATEGORIES: EmojiCategory[] = " + json.dumps(
        [{"id": k, "label": l, "items": out[k]} for k, l in CATS], ensure_ascii=False, separators=(",", ":")) + ";",
]
open(os.path.join(root, "src/lib/emoji-data.ts"), "w").write("\n".join(lines) + "\n")

# Liste légère des images (audit du 23/12/2026) : affichage des émojis sans le catalogue des mots-clés.
order = list(dict.fromkeys(item[2] for k, _ in CATS for item in out[k]))
open(os.path.join(root, "src/lib/emoji-files.ts"), "w").write(
    "/**\n"
    " * Noms des images Fluent (public/emoji/<nom>.webp), un par émoji du sélecteur : points de code en hexadécimal\n"
    " * séparés par « - ». Liste légère (sans les mots-clés de recherche) pour afficher les émojis partout sans charger\n"
    " * le catalogue complet (audit du 23/12/2026). Générée depuis emoji-data.ts : à régénérer avec lui (scripts/build-emojis.py).\n"
    " */\n"
    f'export const EMOJI_FILES = "{" ".join(order)}";\n'
)

dest = os.path.join(root, "public/emoji")
os.makedirs(dest, exist_ok=True)
for name in files:
    target = os.path.join(dest, name + ".webp")
    if not os.path.exists(target):
        subprocess.run(["convert", os.path.join(fluent, "assets", name + ".webp"), "-resize", "72x72", "-quality", "85", target], check=True)
print({k: len(v) for k, v in out.items()}, len(files), "images")
