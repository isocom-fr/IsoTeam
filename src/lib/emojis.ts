/** Émojis proposés dans le sélecteur, par catégorie, avec des mots-clés français pour la recherche. */
export type EmojiCategory = { id: string; label: string; icon: string; items: [emoji: string, keywords: string][] };

export const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: "smileys", label: "Smileys", icon: "😀",
    items: [
      ["😀", "sourire content joie"], ["😃", "sourire grand joie"], ["😄", "rire sourire yeux"], ["😁", "rire dents"], ["😆", "mort de rire"],
      ["😅", "rire gêne sueur ouf"], ["🤣", "mdr rire par terre"], ["😂", "pleurer de rire mdr"], ["🙂", "sourire léger"], ["😉", "clin d'œil"],
      ["😊", "rougir content timide"], ["😇", "ange innocent"], ["🥰", "amour cœurs"], ["😍", "amoureux yeux cœur"], ["🤩", "étoiles waouh"],
      ["😘", "bisou"], ["😋", "miam délicieux"], ["😛", "langue"], ["😜", "langue clin d'œil blague"], ["🤪", "fou délire"],
      ["🤗", "câlin merci"], ["🤭", "oups main bouche"], ["🤫", "chut secret"], ["🤔", "réfléchir hmm question"], ["🤐", "bouche cousue"],
      ["🤨", "sceptique sourcil"], ["😐", "neutre"], ["😑", "blasé"], ["😶", "sans voix"], ["😏", "malin narquois"],
      ["🙄", "lever les yeux agacé"], ["😬", "grimace gêne"], ["😌", "soulagé serein"], ["😔", "pensif triste"], ["😪", "fatigué sommeil"],
      ["😴", "dormir sommeil"], ["😷", "masque malade"], ["🤒", "fièvre malade"], ["🤧", "rhume éternuer"], ["🥵", "chaud canicule"],
      ["🥶", "froid gel"], ["😵", "étourdi"], ["🤯", "tête qui explose choc"], ["🥳", "fête anniversaire"], ["😎", "cool lunettes"],
      ["🤓", "intello"], ["🧐", "monocle examiner"], ["😕", "perplexe"], ["😟", "inquiet"], ["🙁", "triste"],
      ["😮", "surpris oh"], ["😲", "stupéfait"], ["😳", "gêné rougir"], ["🥺", "supplier yeux"], ["😢", "pleurer larme triste"],
      ["😭", "sanglots pleurer"], ["😱", "peur cri horreur"], ["😖", "confus"], ["😩", "épuisé las"], ["😤", "énervé vapeur"],
      ["😡", "colère rouge"], ["🤬", "jurons colère"], ["😈", "diable malin"], ["💀", "mort crâne"], ["💩", "caca"],
      ["🤡", "clown"], ["👻", "fantôme"], ["🤖", "robot"], ["🙈", "singe ne pas voir"], ["🙉", "singe ne pas entendre"],
    ],
  },
  {
    id: "gestes", label: "Gestes", icon: "👍",
    items: [
      ["👍", "pouce ok d'accord valider"], ["👎", "pouce bas non"], ["👌", "parfait ok"], ["🤌", "italien"], ["✌️", "victoire paix"],
      ["🤞", "croiser les doigts chance"], ["🤟", "je t'aime"], ["🤘", "rock"], ["🤙", "appelle-moi"], ["👈", "gauche"],
      ["👉", "droite"], ["👆", "haut"], ["👇", "bas"], ["☝️", "attention un"], ["✋", "stop main"],
      ["👋", "coucou bonjour salut au revoir"], ["🖐️", "main cinq"], ["👏", "applaudir bravo"], ["🙌", "hourra bravo"], ["👐", "mains ouvertes"],
      ["🤲", "paumes"], ["🤝", "accord poignée de main deal"], ["🙏", "merci s'il te plaît prier"], ["✍️", "écrire"], ["💪", "force muscle courage"],
      ["🫡", "salut chef"], ["🫶", "cœur mains"], ["👀", "regarder yeux"], ["🧠", "cerveau idée"], ["🫠", "fondre"],
    ],
  },
  {
    id: "coeurs", label: "Cœurs et symboles", icon: "❤️",
    items: [
      ["❤️", "cœur amour rouge"], ["🧡", "cœur orange"], ["💛", "cœur jaune"], ["💚", "cœur vert"], ["💙", "cœur bleu"],
      ["💜", "cœur violet"], ["🖤", "cœur noir"], ["🤍", "cœur blanc"], ["💔", "cœur brisé"], ["💯", "cent parfait"],
      ["✅", "fait validé coche oui"], ["☑️", "case cochée"], ["✔️", "coche"], ["❌", "non erreur croix refusé"], ["❗", "important attention"],
      ["❓", "question"], ["⚠️", "attention danger alerte"], ["🚫", "interdit"], ["⛔", "sens interdit stop"], ["🔴", "rouge urgent"],
      ["🟠", "orange"], ["🟡", "jaune"], ["🟢", "vert ok"], ["🔵", "bleu"], ["⭐", "étoile favori"],
      ["🌟", "étoile brillante"], ["✨", "paillettes nouveau"], ["🔥", "feu urgent top"], ["💥", "boum"], ["💡", "idée ampoule"],
      ["🎯", "cible objectif"], ["🏆", "trophée victoire"], ["🥇", "médaille or premier"], ["🎉", "fête bravo confettis"], ["🎊", "confettis"],
      ["➡️", "flèche droite"], ["⬅️", "flèche gauche"], ["⬆️", "flèche haut"], ["⬇️", "flèche bas"], ["🔁", "répéter"],
    ],
  },
  {
    id: "travail", label: "Travail", icon: "💼",
    items: [
      ["💼", "travail mallette"], ["📅", "calendrier date"], ["📆", "agenda"], ["⏰", "réveil heure"], ["⏳", "sablier attente"],
      ["⌛", "temps fini"], ["📌", "épingle important"], ["📎", "trombone pièce jointe"], ["📝", "note mémo"], ["✏️", "crayon modifier"],
      ["📄", "document page"], ["📁", "dossier"], ["📊", "graphique statistiques"], ["📈", "hausse croissance"], ["📉", "baisse"],
      ["📋", "presse-papiers liste"], ["🗂️", "classeur"], ["📦", "colis carton livraison"], ["🚚", "camion livraison transporteur"], ["🏭", "usine production"],
      ["🖨️", "imprimante impression"], ["🖥️", "ordinateur écran"], ["💻", "portable pc"], ["📱", "téléphone mobile"], ["☎️", "téléphone fixe"],
      ["📧", "e-mail courriel"], ["📞", "appel"], ["🔧", "clé réparer"], ["🛠️", "outils"], ["⚙️", "réglage engrenage"],
      ["🔒", "cadenas sécurité"], ["🔑", "clé accès"], ["💰", "argent"], ["💶", "euro billet"], ["🧾", "facture reçu"],
      ["✂️", "ciseaux découpe"], ["🎨", "palette graphisme pao"], ["🏷️", "étiquette badge"], ["🪪", "badge carte"], ["🧵", "fil textile"],
    ],
  },
  {
    id: "fete", label: "Nourriture et fête", icon: "🍕",
    items: [
      ["☕", "café pause"], ["🍵", "thé"], ["🥐", "croissant"], ["🍞", "pain"], ["🥖", "baguette"],
      ["🧀", "fromage"], ["🍕", "pizza"], ["🍔", "burger"], ["🍟", "frites"], ["🥗", "salade"],
      ["🍝", "pâtes"], ["🍣", "sushi"], ["🍰", "gâteau dessert"], ["🎂", "anniversaire gâteau"], ["🍫", "chocolat"],
      ["🍪", "cookie biscuit"], ["🍩", "donut"], ["🍎", "pomme"], ["🍓", "fraise"], ["🍷", "vin"],
      ["🍺", "bière"], ["🍻", "santé trinquer"], ["🥂", "champagne santé"], ["🍾", "champagne bouteille"], ["🎁", "cadeau"],
      ["🎈", "ballon fête"], ["🎄", "noël sapin"], ["🎃", "halloween citrouille"], ["⚽", "foot ballon"], ["🏃", "courir"],
    ],
  },
  {
    id: "nature", label: "Nature et météo", icon: "☀️",
    items: [
      ["☀️", "soleil beau temps"], ["🌤️", "éclaircie"], ["☁️", "nuage"], ["🌧️", "pluie"], ["⛈️", "orage"],
      ["❄️", "neige flocon"], ["🌈", "arc-en-ciel"], ["🌙", "lune nuit"], ["⚡", "éclair rapide"], ["💧", "goutte eau"],
      ["🌍", "terre monde"], ["🌱", "pousse plante"], ["🌻", "tournesol fleur"], ["🌹", "rose"], ["🍀", "trèfle chance"],
      ["🐶", "chien"], ["🐱", "chat"], ["🦊", "renard"], ["🐻", "ours"], ["🐼", "panda"],
      ["🦁", "lion"], ["🐸", "grenouille"], ["🐢", "tortue lent"], ["🐝", "abeille"], ["🦄", "licorne"],
    ],
  },
];

const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function searchEmojis(q: string, limit = 64) {
  const n = normalize(q.trim());
  if (!n) return [];
  const out: string[] = [];
  for (const c of EMOJI_CATEGORIES) for (const [e, k] of c.items) if (normalize(k).split(" ").some((w) => w.startsWith(n)) || normalize(k).includes(n)) out.push(e);
  return [...new Set(out)].slice(0, limit);
}

const GIPHY_HOST_RE = /^(?:media\d*|i)\.giphy\.com$/;

/** Lien d'image GIPHY affichable en ligne : https, hôte du CDN GIPHY exact, image .gif ou .webp. */
export function isGiphyUrl(value: string) {
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    return false;
  }
  return u.protocol === "https:" && !u.username && !u.port && GIPHY_HOST_RE.test(u.hostname) && /\.(?:gif|webp)$/i.test(u.pathname);
}

/** Texte lisible d'un message pour les aperçus et les e-mails : les liens GIF deviennent « [GIF] ». */
export function plainText(body: string) {
  return body
    .split("\n")
    .map((l) => (isGiphyUrl(l.trim()) ? "[GIF]" : l))
    .join("\n")
    .trim();
}
