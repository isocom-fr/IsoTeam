import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { getStorage } from "../src/lib/storage";
import { makePdf, makePng, svgChart, svgFlow, svgLogos } from "./seed-files";

// Données de démonstration : personnes, clients et numéros de commande fictifs.
const db = new PrismaClient();
const storage = getStorage();
const NOW = Date.now();
const ago = (minutes: number) => new Date(NOW - minutes * 60_000);
const H = 60;
const D = 24 * H;

const USERS = [
  ["camille", "Camille Durand", "Responsable de production", "#1E3151"],
  ["julie", "Julie Morel", "Chargée de clientèle", "#EB6A65"],
  ["hugo", "Hugo Lefèvre", "Infographiste PAO", "#E7711B"],
  ["sarah", "Sarah Benali", "Opératrice impression numérique", "#3E7C6B"],
  ["thomas", "Thomas Girard", "Responsable expéditions", "#2A4470"],
  ["lea", "Léa Fontaine", "Commerciale", "#B9403B"],
  ["nicolas", "Nicolas Perrin", "Opérateur badges", "#7A4E9C"],
  ["ines", "Inès Garnier", "Assistante de gestion", "#2B6CB0"],
  ["marc", "Marc Rousseau", "Directeur", "#16243D"],
  ["emma", "Emma Lambert", "Responsable PAO", "#C2522D"],
  ["paul", "Paul Martin", "Stagiaire PAO (parti)", "#616161"],
] as const;
type U = (typeof USERS)[number][0];

type SeedFile = { name: string; mime: string; data: () => Buffer };
type Reaction = [U, string];
type Reply = { by: U; at: number; body: string; files?: SeedFile[]; reactions?: Reaction[] };
type Thread = { by: U; at: number; subject?: string; body: string; files?: SeedFile[]; reactions?: Reaction[]; replies?: Reply[] };
type ChannelSeed = { name: string; general?: boolean; description: string; threads: Thread[]; looseFiles?: [U, number, SeedFile][] };
type TeamSeed = { name: string; description: string; color: string; visibility: "PUBLIC" | "PRIVATE"; owners: U[]; members: U[]; channels: ChannelSeed[] };

const pdf = (name: string, title: string, lines: string[]): SeedFile => ({ name, mime: "application/pdf", data: () => makePdf(title, lines) });
const png = (name: string, ...args: Parameters<typeof makePng>): SeedFile => ({ name, mime: "image/png", data: () => makePng(...args) });
const text = (name: string, mime: string, content: string): SeedFile => ({ name, mime, data: () => Buffer.from(content) });

const f = {
  batMugs: pdf("BAT_CMD-2026-4812_minimugs_v1.pdf", "BAT - Brasserie La Cale - Mini mugs", [
    "# Commande CMD-2026-4812",
    "Client : Brasserie La Cale (fictif)",
    "Article : Mini mug céramique blanc 15 cl - 50 ex.",
    "Marquage : sublimation quadri, 2 faces, zone 70 x 50 mm",
    "# Visuel",
    "Logo client centré, Pantone 7621 C + noir. Texte : « La Cale - depuis 1998 »",
    "# À valider par le client",
    "[ ] Orthographe     [ ] Couleurs     [ ] Position du marquage",
    "Bon pour accord : _____________     Date : ___/___/2026",
  ]),
  batGourdes: pdf("BAT_CMD-2026-4812_gourdes_inox_v2.pdf", "BAT - Brasserie La Cale - Gourdes inox 750 ml", [
    "# Commande CMD-2026-4812 (complément)",
    "Article : Gourde inox double paroi 750 ml, coloris noir mat - 30 ex.",
    "Marquage : gravure laser, 1 position, 60 x 25 mm",
    "# Modifications v2",
    "Logo agrandi de 10 %, suppression de la baseline à la demande du client.",
    "Bon pour accord : _____________     Date : ___/___/2026",
  ]),
  batBadges: pdf("BAT_badges_Festival_Escales_v3.pdf", "BAT - Badges nominatifs Festival Escales", [
    "# Commande CMD-2026-4790",
    "120 badges PVC 86 x 54 mm, impression recto, cordon tour de cou rouge",
    "Fichier de noms : export_benevoles.csv (120 lignes)",
    "# Points de contrôle",
    "Police Poppins Bold 18 pt pour le prénom, 11 pt pour la fonction",
    "Photo en option non retenue",
  ]),
  mockMug: png("rendu_minimug_face_A.png", 900, 600, "#f5f5f5", "#e9edf4", [{ x: 0.5, y: 0.55, r: 0.22, c: "#ffffff" }, { x: 0.5, y: 0.55, r: 0.09, c: "#b9403b" }]),
  mockGourde: png("rendu_gourde_inox_noir.png", 600, 900, "#f5f5f5", "#d9d9d9", [{ x: 0.5, y: 0.5, r: 0.28, c: "#242424" }, { x: 0.5, y: 0.45, r: 0.08, c: "#bdbdbd" }]),
  photoPalette: png("photo_palette_recue_quai2.png", 900, 600, "#c9a875", "#8d6e46", [{ x: 0.5, y: 0.45, r: 0.3, c: "#e9dcc3" }, { x: 0.3, y: 0.8, r: 0.12, c: "#6b5233" }]),
  photoDefaut: png("photo_defaut_impression_tshirt.png", 800, 800, "#ffffff", "#f0f0f0", [{ x: 0.5, y: 0.5, r: 0.25, c: "#1e3151" }, { x: 0.62, y: 0.42, r: 0.05, c: "#ffffff" }]),
  logos: { name: "propositions_logo_salon_pro.svg", mime: "image/svg+xml", data: svgLogos } as SeedFile,
  circuit: { name: "circuit_commande_personnalisee.svg", mime: "image/svg+xml", data: svgFlow } as SeedFile,
  chart: { name: "commandes_par_semaine.svg", mime: "image/svg+xml", data: () => svgChart("Commandes expédiées par semaine", [86, 92, 101, 97, 118, 124, 131, 142]) } as SeedFile,
  planning: text("planning_production_semaine_49.csv", "text/csv", `poste,lundi,mardi,mercredi,jeudi,vendredi
Impression numérique,CMD-4812 mugs,CMD-4812 gourdes,CMD-4820 tote bags,CMD-4820 tote bags,Maintenance
Badges,CMD-4790 (120 ex.),CMD-4803 (60 ex.),Stock badges vierges,CMD-4811 (300 ex.),CMD-4811 (suite)
Gravure laser,CMD-4812 gourdes,CMD-4799 stylos,CMD-4799 stylos,Libre,Libre
Brodure (sous-traitance),Départ CMD-4795,,,Retour CMD-4795,
`),
  bl: text("BL_CMD-2026-4795_Domaine_des_Coteaux.csv", "text/csv", `ref,designation,quantite,colis,poids_kg
TSH-ORG-M,T-shirt coton bio brodé - M,40,2,9.6
TSH-ORG-L,T-shirt coton bio brodé - L,35,2,8.4
SWT-NAV-L,Sweat marine brodé - L,20,1,11.2
TOT-NAT,Tote bag naturel sérigraphié,100,1,7.5
`),
  procedure: text("procedure_reception_marchandises.md", "text/markdown", `# Procédure : réception des marchandises

1. Contrôler le nombre de colis ou de palettes avec le bon de livraison.
2. Ouvrir un colis au hasard : quantité, coloris, tailles.
3. Toute anomalie : photo + réserve écrite sur le bon du transporteur.
4. Publier dans **Réception palettes et colis** avec le numéro de commande.
5. Ranger en zone « à produire » avec l’étiquette commande.

> Les réserves doivent être confirmées au transporteur sous 3 jours ouvrés.
`),
  litiges: text("reporting_litiges_novembre.csv", "text/csv", `date,commande,client,motif,statut,geste_commercial
2026-11-04,CMD-4701,Cabinet Avalis,Couleur logo non conforme,Clos,Réimpression
2026-11-12,CMD-4733,Festival Escales,Retard livraison 2 jours,Clos,Frais de port offerts
2026-11-19,CMD-4752,Clinique du Parc,10 pièces manquantes,En cours,Envoi complément
2026-11-27,CMD-4768,Brasserie La Cale,Retour positif client,Clos,
`),
  budget: text("budget_2027_previsionnel.csv", "text/csv", `poste,realise_2026,previsionnel_2027,evolution,commentaire
Matières et textiles,412000,455000,+10.4%,Hausse coton bio
Sous-traitance broderie,96000,88000,-8.3%,Nouvelle brodeuse interne
Machines,35000,62000,+77.1%,Remplacement imprimante UV
Transport,48000,51000,+6.3%,
Salaires,690000,735000,+6.5%,1 recrutement PAO
`),
  ficheposte: text("fiche_de_poste_infographiste.md", "text/markdown", `# Fiche de poste : Infographiste PAO (CDI)

**Missions**
- Préparer les BAT à partir des fichiers clients (vectorisation, colorimétrie)
- Échanger avec les chargées de clientèle pour les validations
- Préparer les fichiers de production (impression, gravure, broderie)

**Profil** : Illustrator, InDesign, notions de chaînes graphiques textile.
`),
  charte: pdf("guide_BAT_bonnes_pratiques.pdf", "Guide BAT : bonnes pratiques", [
    "# Avant d'envoyer un BAT",
    "1. Vérifier l'orthographe avec le bon de commande.",
    "2. Indiquer les références Pantone et la technique de marquage.",
    "3. Préciser les dimensions de la zone de marquage en mm.",
    "# Nommage des fichiers",
    "BAT_<numéro de commande>_<article>_v<version>.pdf",
    "# Délai de relance client",
    "48 h sans réponse : relance par la chargée de clientèle.",
  ]),
};

const TEAMS: TeamSeed[] = [
  {
    name: "Flux de production tous pôles",
    description: "Suivi des commandes de la validation du BAT jusqu’à l’expédition.",
    color: "#1E3151",
    visibility: "PUBLIC",
    owners: ["camille"],
    members: ["julie", "hugo", "sarah", "thomas", "lea", "nicolas", "emma", "ines"],
    channels: [
      {
        name: "Général", general: true, description: "Informations communes à tous les pôles de production.",
        threads: [
          { by: "camille", at: 6 * D, subject: "Planning de production semaine 49", body: "Bonjour à tous,\nVoici le planning de la semaine. La gravure laser est libre jeudi et vendredi si vous avez des urgences.", files: [f.planning], reactions: [["sarah", "👍"], ["nicolas", "👍"], ["thomas", "🙏"]], replies: [{ by: "nicolas", at: 6 * D - 40, body: "Noté pour les badges. On aura besoin de cordons rouges supplémentaires pour la CMD-4811." }, { by: "camille", at: 6 * D - 75, body: "@Nicolas Perrin je passe la commande de cordons aujourd’hui." }] },
          { by: "emma", at: 3 * D, subject: "Rappel : nommage des fichiers BAT", body: "Pour retrouver les BAT facilement, merci d’utiliser le format BAT_numéro de commande_article_version. Le guide est joint.", files: [f.charte], reactions: [["hugo", "👍"], ["julie", "👍"], ["camille", "❤️"]] },
          { by: "marc", at: 5 * H, subject: "Visite client jeudi 10 h", body: "Le Domaine des Coteaux vient visiter l’atelier jeudi à 10 h. Merci de garder les postes rangés et de prévoir une démonstration de gravure laser.", reactions: [["camille", "👍"], ["sarah", "👍"]], replies: [{ by: "sarah", at: 4 * H, body: "Je prépare quelques gourdes pour la démonstration." }] },
        ],
      },
      {
        name: "Flux commandes Pôle Numérique", description: "Impression numérique, sublimation, gravure : demandes de BAT et lancements de production.",
        threads: [
          {
            by: "julie", at: 7 * D + 2 * H, subject: "BAT Brasserie La Cale : mini mugs x 50 + gourdes inox 750 ml x 30",
            body: "Bonjour @Hugo Lefèvre,\n\nPeux-tu me préparer un BAT pour cette demande ?\n\\\\SRV-FICHIERS\\Visuels_clients\\B\\Brasserie La Cale\\CMD-2026-4812\n\nMerci pour ton aide, bonne journée",
            reactions: [["hugo", "👍"]],
            replies: [
              { by: "hugo", at: 6 * D + 22 * H, body: "@Julie Morel le BAT des mini mugs est disponible.", files: [f.batMugs, f.mockMug], reactions: [["julie", "🙏"]] },
              { by: "julie", at: 4 * D, body: "@Hugo Lefèvre en complément, peux-tu préparer le BAT des gourdes inox ? Même dossier, sous-dossier GOURDES." },
              { by: "hugo", at: 3 * D, body: "@Julie Morel BAT des gourdes disponible (v2 : logo agrandi, sans baseline).", files: [f.batGourdes, f.mockGourde], reactions: [["julie", "👍"], ["camille", "👍"]] },
              { by: "julie", at: 26 * H, body: "Les deux BAT sont validés par le client 🎉" },
              { by: "julie", at: 3 * H, body: "@Sarah Benali peux-tu lancer la production des mini mugs et des gourdes ? Merci d’avance", reactions: [["sarah", "👍"]] },
              { by: "sarah", at: 50, body: "C’est lancé, les mugs sortent ce soir et les gourdes passent en gravure demain matin.", reactions: [["julie", "❤️"]] },
            ],
          },
          {
            by: "lea", at: 2 * D, subject: "Tote bags Clinique du Parc : 200 ex., délai serré",
            body: "Commande CMD-2026-4820 confirmée ce matin. Livraison souhaitée le 16/12. @Camille Durand est-ce que c’est jouable avec le planning actuel ?",
            replies: [
              { by: "camille", at: 2 * D - 60, body: "Oui si le BAT est validé avant jeudi. Je réserve mercredi et jeudi sur la machine." },
              { by: "emma", at: 2 * D - 90, body: "Je prends le BAT, retour demain matin." },
            ],
          },
          { by: "sarah", at: 30 * H, subject: "Maintenance imprimante UV vendredi", body: "Le technicien passe vendredi de 8 h à 12 h. Aucune impression UV possible sur ce créneau.", reactions: [["camille", "👍"], ["julie", "👍"]] },
        ],
      },
      {
        name: "Flux commandes Pôle Badges", description: "Badges nominatifs, cordons et porte-badges.",
        threads: [
          {
            by: "lea", at: 4 * D, subject: "Badges Festival Escales : 120 bénévoles",
            body: "Le fichier des noms est arrivé. @Emma Lambert tu peux préparer le BAT ? Cordons rouges demandés.",
            replies: [
              { by: "emma", at: 3 * D + 20 * H, body: "BAT v3 en pièce jointe : police agrandie pour les prénoms.", files: [f.batBadges] },
              { by: "lea", at: 3 * D, body: "Validé par le client ✅" },
              { by: "nicolas", at: 2 * D, body: "Badges imprimés et contrôlés, 120/120. Prêts pour l’expédition.", reactions: [["lea", "🙏"], ["thomas", "👍"]] },
            ],
          },
          { by: "nicolas", at: 9 * H, subject: "Stock de badges PVC vierges", body: "Il reste environ 400 badges vierges. Avec la CMD-4811 (300 ex.), il faudra recommander cette semaine.", replies: [{ by: "ines", at: 8 * H, body: "Commande fournisseur passée, livraison prévue mardi." }] },
        ],
      },
      {
        name: "Retours clients (litiges ou positifs)", description: "Tous les retours clients, bons ou mauvais, pour s’améliorer.",
        threads: [
          { by: "julie", at: 5 * D, subject: "Défaut d’impression : t-shirts Cabinet Avalis", body: "Le client signale un léger décalage du logo sur 6 t-shirts. Photo jointe. On propose une réimpression ?", files: [f.photoDefaut], replies: [{ by: "camille", at: 5 * D - 120, body: "Oui, réimpression des 6 pièces en priorité. @Sarah Benali tu peux caler ça demain ?" }, { by: "sarah", at: 4 * D, body: "Fait, envoyé ce matin." }] },
          { by: "lea", at: 20 * H, subject: "Retour très positif : Brasserie La Cale", body: "Le gérant a adoré les premiers mugs reçus en échantillon. Il parle d’une recommande pour l’été 😊", reactions: [["julie", "❤️"], ["hugo", "😆"], ["camille", "👍"], ["sarah", "❤️"]] },
        ],
      },
    ],
  },
  {
    name: "Expéditions - Livraisons",
    description: "Réceptions fournisseurs, départs transporteurs et suivi des colis.",
    color: "#E7711B",
    visibility: "PUBLIC",
    owners: ["thomas"],
    members: ["camille", "ines", "julie", "nicolas"],
    channels: [
      { name: "Général", general: true, description: "Infos logistique.", threads: [{ by: "thomas", at: 4 * D, subject: "Procédure de réception mise à jour", body: "J’ai mis à jour la procédure de réception. Merci de la relire, surtout le point sur les réserves transporteur.", files: [f.procedure], reactions: [["ines", "👍"], ["camille", "👍"]] }] },
      {
        name: "Réception palettes et colis", description: "Une publication par arrivage, avec le numéro de commande.",
        threads: [
          { by: "thomas", at: 26 * H, subject: "1 palette textile reçue : CMD-2026-4795", body: "Palette conforme au bon de livraison, rangée en zone à produire.", files: [f.photoPalette, f.bl], replies: [{ by: "camille", at: 25 * H, body: "Merci Thomas, la broderie part en sous-traitance lundi." }] },
          { by: "thomas", at: 3 * H, body: "1 colis reçu : badges PVC vierges (commande fournisseur).", reactions: [["nicolas", "🙏"]] },
        ],
      },
      { name: "Départs transporteurs", description: "Enlèvements du jour.", threads: [{ by: "thomas", at: 70, subject: "Enlèvements du jour", body: "Chronopost 16 h : CMD-4790 (Festival Escales, 2 colis).\nMessagerie palette 17 h : CMD-4801.", replies: [{ by: "ines", at: 45, body: "@Thomas Girard les étiquettes de la CMD-4801 sont imprimées et posées sur la palette." }] }] },
    ],
  },
  {
    name: "Pôle commercial - Négoce et production",
    description: "Devis, suivi clients et reporting.",
    color: "#EB6A65",
    visibility: "PUBLIC",
    owners: ["lea"],
    members: ["julie", "marc", "camille", "ines"],
    channels: [
      { name: "Général", general: true, description: "Vie du pôle commercial.", threads: [{ by: "lea", at: 2 * D, subject: "Salon pro de mars : visuels du stand", body: "Hugo a proposé 4 déclinaisons du logo pour les goodies du salon. Votre préférée ?", files: [f.logos], reactions: [["julie", "👍"], ["marc", "👍"]], replies: [{ by: "julie", at: 2 * D - 30, body: "La A, elle reste fidèle à la charte." }, { by: "marc", at: 2 * D - 60, body: "A pour le stand, C pour les tote bags." }] }] },
      { name: "Reporting litiges clients", description: "Tableau mensuel des litiges et gestes commerciaux.", threads: [{ by: "ines", at: 3 * D, subject: "Reporting litiges : novembre", body: "4 dossiers ce mois-ci, dont 1 encore en cours (Clinique du Parc, pièces manquantes).", files: [f.litiges], replies: [{ by: "lea", at: 3 * D - 30, body: "Le complément Clinique du Parc part jeudi." }] }] },
    ],
  },
  {
    name: "Pôle PAO",
    description: "Préparation des fichiers, BAT et bibliothèque de logos clients.",
    color: "#3E7C6B",
    visibility: "PUBLIC",
    owners: ["emma"],
    members: ["hugo", "julie", "camille"],
    channels: [
      { name: "Général", general: true, description: "Organisation du pôle PAO.", threads: [{ by: "emma", at: 5 * D, subject: "Circuit d’une commande personnalisée", body: "Schéma du circuit actuel. L’étape « Validation client » est celle qui nous fait perdre le plus de temps : idées bienvenues.", files: [f.circuit], replies: [{ by: "julie", at: 5 * D - 50, body: "On pourrait relancer automatiquement à 48 h ?" }, { by: "emma", at: 5 * D - 80, body: "Bonne idée, je l’ajoute au guide BAT." }] }] },
      { name: "Validations BAT", description: "BAT en attente de retour client.", threads: [{ by: "hugo", at: 7 * H, subject: "BAT en attente au 03/12", body: "• CMD-4820 Clinique du Parc : envoyé hier\n• CMD-4811 badges salon : à envoyer demain\n• CMD-4799 stylos gravés : validé" }] },
    ],
  },
  {
    name: "Isocom - Vie de l’entreprise",
    description: "Infos internes, CSE, bons plans et informatique.",
    color: "#2A4470",
    visibility: "PUBLIC",
    owners: ["ines"],
    members: ["camille", "julie", "hugo", "sarah", "thomas", "lea", "nicolas", "marc", "emma"],
    channels: [
      { name: "Général", general: true, description: "Discussion générale vie d’entreprise.", threads: [{ by: "marc", at: 8 * D, subject: "Bienvenue sur IsoTeams", body: "Toutes nos discussions d’équipe passent désormais ici. Un canal par sujet, une publication par commande : merci de jouer le jeu !", reactions: [["camille", "👍"], ["julie", "❤️"], ["hugo", "👍"], ["ines", "🙏"]] }] },
      { name: "CSE - réunions et animations", description: "Comptes rendus et événements.", threads: [{ by: "ines", at: 2 * D, subject: "Repas de fin d’année : vendredi 19/12", body: "Le repas aura lieu à midi à l’atelier. Pensez à indiquer vos contraintes alimentaires en réponse.", replies: [{ by: "sarah", at: 2 * D - 20, body: "Végétarienne pour moi, merci !" }, { by: "thomas", at: 2 * D - 40, body: "Rien de spécial, j’apporte le dessert 🍰" }] }] },
      { name: "Informatique : PC, téléphone, internet", description: "Demandes et incidents informatiques.", threads: [{ by: "hugo", at: 4 * H, subject: "Accès lent au serveur de fichiers", body: "Depuis ce matin, l’ouverture des dossiers Visuels_clients est très lente. Quelqu’un d’autre ?", replies: [{ by: "emma", at: 3 * H, body: "Pareil de mon côté." }, { by: "ines", at: 2 * H, body: "Le prestataire est prévenu, intervention cet après-midi." }] }] },
    ],
  },
  {
    name: "Direction",
    description: "Espace privé de la direction et des responsables.",
    color: "#16243D",
    visibility: "PRIVATE",
    owners: ["marc"],
    members: ["camille", "ines", "lea"],
    channels: [
      { name: "Général", general: true, description: "Échanges de direction.", threads: [{ by: "marc", at: 2 * D, subject: "Ordre du jour de lundi", body: "Budget 2027, recrutement PAO, remplacement de l’imprimante UV.", replies: [{ by: "camille", at: 2 * D - 30, body: "J’ajoute le point sur les délais de validation BAT." }] }] },
      { name: "Budget 2027", description: "Préparation du budget.", threads: [{ by: "ines", at: 26 * H, subject: "Budget prévisionnel 2027 : première version", body: "Le poste machines augmente fortement avec le remplacement de l’imprimante UV.", files: [f.budget, f.chart], replies: [{ by: "marc", at: 24 * H, body: "OK pour l’imprimante, on en reparle lundi pour le financement." }] }] },
      { name: "Recrutement", description: "Postes ouverts.", threads: [{ by: "marc", at: 9 * H, subject: "Infographiste PAO en CDI", body: "Fiche de poste jointe. @Camille Durand tu participes aux entretiens ?", files: [f.ficheposte], replies: [{ by: "camille", at: 8 * H, body: "Oui, avec Emma." }] }] },
    ],
  },
  {
    name: "Club sport & sorties",
    description: "Course du midi, foot du jeudi et sorties d’équipe.",
    color: "#B9403B",
    visibility: "PUBLIC",
    owners: ["thomas"],
    members: ["sarah", "nicolas", "hugo"],
    channels: [{ name: "Général", general: true, description: "Tout le sport.", threads: [{ by: "nicolas", at: 6 * H, subject: "Foot jeudi 12 h 15", body: "Il manque deux joueurs, qui est partant ?", replies: [{ by: "hugo", at: 5 * H, body: "Partant !" }] }] }],
  },
];

async function storeFile(file: SeedFile, teamId: string, channelId: string, uploaderId: string, messageId: string | null, createdAt: Date) {
  const data = file.data();
  const ext = file.name.split(".").pop();
  const key = `${teamId}/${channelId}/${randomUUID()}.${ext}`;
  await storage.put(key, data, file.mime);
  await db.file.create({ data: { teamId, channelId, uploaderId, messageId, name: file.name, mimeType: file.mime, size: data.length, storageKey: key, createdAt } });
}

/** Conversations privées. Pour unreadFor, les messages de moins de 2 h restent non lus. */
type ChatSeed = { members: U[]; title?: string; unreadFor?: U[]; msgs: [U, number, string, Reaction[]?][] };
const CHATS: ChatSeed[] = [
  {
    members: ["camille", "julie"],
    unreadFor: ["camille"],
    msgs: [
      ["julie", 26 * H, "Coucou Camille, tu as 5 min pour le devis Clinique du Parc ?"],
      ["camille", 26 * H - 4, "Oui, appelle-moi après 14 h"],
      ["julie", 25 * H, "Merci, c’est réglé : ils prennent 200 badges + 200 cordons.", [["camille", "👍"]]],
      ["julie", 35, "Le client de la Brasserie La Cale demande s’il peut récupérer les mugs en direct vendredi."],
      ["julie", 34, "Tu me confirmes que ce sera prêt ?"],
    ],
  },
  {
    members: ["camille", "hugo"],
    msgs: [
      ["hugo", 3 * D, "Je t’envoie le BAT des gourdes v2 dans le canal, tu peux jeter un œil ?"],
      ["camille", 3 * D - 20, "Vu, c’est bon pour moi. Pense à mettre la version dans le nom du fichier 😉", [["hugo", "😆"]]],
      ["hugo", 3 * D - 22, "C’est fait !"],
      ["camille", 5 * H, "Tu as de la place demain matin pour une petite retouche sur les badges Escales ?"],
      ["hugo", 4 * H, "Oui, à partir de 9 h."],
    ],
  },
  {
    members: ["camille", "sarah", "nicolas", "hugo"],
    title: "Urgences atelier",
    unreadFor: ["camille"],
    msgs: [
      ["sarah", 2 * D, "L’imprimante UV fait des traînées sur les plaques, je lance un nettoyage des têtes."],
      ["nicolas", 2 * D - 10, "Ok, je décale les badges PVC à cet après-midi alors."],
      ["camille", 2 * D - 15, "Merci à vous deux. Prévenez-moi si ça dure plus d’une heure.", [["sarah", "👍"], ["nicolas", "👍"]]],
      ["sarah", 90, "Plus de cordons rouges en stock pour la CMD-4811 😬"],
      ["nicolas", 80, "@Camille Durand on a reçu la commande fournisseur ? Je ne la vois pas en réception."],
    ],
  },
  {
    members: ["camille", "marc"],
    msgs: [
      ["marc", 6 * D, "Tu peux me préparer un point sur les délais de validation BAT pour lundi ?"],
      ["camille", 6 * D - 30, "Oui, je t’envoie ça vendredi."],
      ["camille", 4 * D, "C’est dans le canal Direction › Général. En résumé : 2,5 jours en moyenne, 30 % des BAT ont une v2.", [["marc", "🙏"]]],
    ],
  },
  {
    members: ["camille", "thomas"],
    msgs: [
      ["thomas", 26 * H, "Palette textile CMD-4795 bien reçue, rangée zone à produire."],
      ["camille", 26 * H - 3, "Top, merci Thomas !", [["thomas", "👍"]]],
    ],
  },
];

const slug = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);

async function main() {
  // Données d'exemple pour le développement local uniquement : efface TOUTE la base.
  if (process.env.NODE_ENV === "production" || process.env.ISOTEAMS_DONNEES_EXEMPLE !== "oui") {
    console.error("Refusé : ce script efface toute la base. Réservé au développement local : ISOTEAMS_DONNEES_EXEMPLE=oui npm run db:exemple");
    process.exit(1);
  }
  console.log(`Données de démo, stockage "${storage.name}"…`);
  const old = await db.file.findMany({ select: { storageKey: true } });
  await Promise.all(old.map((o) => storage.delete(o.storageKey).catch(() => {})));
  await db.importMap.deleteMany();
  await db.emailOutbox.deleteMany();
  await db.appLink.deleteMany();
  await db.appLink.createMany({
    data: [
      { label: "Mail", url: "https://mail.google.com/a/iso-com.fr", icon: "mail", position: 1 },
      { label: "Tâches", url: "https://task.iso-com.fr", icon: "tasks", position: 3 },
      { label: "Production", url: "https://isocom26.github.io/stockbadge/?v=2", icon: "factory", position: 4 },
      { label: "Téléphonie", url: "https://3cx-isocom.intuidis.com:5001/", icon: "phone", position: 5 },
    ],
  });
  await db.conversation.deleteMany();
  await db.reaction.deleteMany();
  await db.file.deleteMany();
  await db.message.deleteMany();
  await db.channel.deleteMany();
  await db.membership.deleteMany();
  await db.team.deleteMany();
  await db.mentionGroup.deleteMany();
  await db.activityState.deleteMany();
  await db.taskProject.deleteMany();
  await db.user.deleteMany();

  const passwordHash = await bcrypt.hash("isoteams-demo", 10);
  const users: Record<string, string> = {};
  for (const [key, name, title, color] of USERS) {
    const u = await db.user.create({
      data: {
        name,
        email: `${key}@isoteams.dev`,
        title,
        avatarColor: color,
        passwordHash,
        createdAt: ago(40 * D),
        role: key === "camille" || key === "marc" ? "ADMIN" : "USER",
        active: key !== "paul",
      },
    });
    users[key] = u.id;
  }

  const react = async (messageId: string, reactions: Reaction[] | undefined, at: number) => {
    for (const [i, [u, emoji]] of (reactions ?? []).entries()) {
      await db.reaction.create({ data: { messageId, userId: users[u], emoji, createdAt: ago(Math.max(1, at - 5 - i * 3)) } });
    }
  };

  for (const [ti, t] of TEAMS.entries()) {
    const team = await db.team.create({
      data: { name: t.name, slug: slug(t.name), description: t.description, color: t.color, visibility: t.visibility, createdById: users[t.owners[0]], createdAt: ago(30 * D - ti * D) },
    });
    const everyone = [...new Set([...t.owners, ...t.members])];
    for (const [i, u] of everyone.entries()) {
      await db.membership.create({ data: { teamId: team.id, userId: users[u], role: t.owners.includes(u) ? "OWNER" : "MEMBER", joinedAt: ago(30 * D - ti * D - i * 60) } });
    }
    for (const c of t.channels) {
      const channel = await db.channel.create({
        data: { teamId: team.id, name: c.name, slug: c.general ? "general" : slug(c.name), description: c.description, isDefault: !!c.general, createdAt: ago(29 * D - ti * D) },
      });
      for (const th of c.threads) {
        const msg = await db.message.create({ data: { channelId: channel.id, authorId: users[th.by], subject: th.subject ?? null, body: th.body, createdAt: ago(th.at) } });
        for (const file of th.files ?? []) await storeFile(file, team.id, channel.id, users[th.by], msg.id, ago(th.at));
        await react(msg.id, th.reactions, th.at);
        for (const r of th.replies ?? []) {
          const reply = await db.message.create({ data: { channelId: channel.id, authorId: users[r.by], body: r.body, parentId: msg.id, createdAt: ago(r.at) } });
          for (const file of r.files ?? []) await storeFile(file, team.id, channel.id, users[r.by], reply.id, ago(r.at));
          await react(reply.id, r.reactions, r.at);
        }
      }
      for (const [by, at, file] of c.looseFiles ?? []) await storeFile(file, team.id, channel.id, users[by], null, ago(at));
    }
  }

  for (const c of CHATS) {
    const times = c.msgs.map((m) => ago(m[1]));
    const last = times[times.length - 1];
    const conv = await db.conversation.create({
      data: {
        isGroup: c.members.length > 2,
        title: c.title ?? null,
        directKey: c.members.length === 2 ? c.members.map((u) => users[u]).sort().join(":") : null,
        createdAt: times[0],
        lastMessageAt: last,
      },
    });
    // Non lu pour unreadFor : lu jusqu'au dernier message écrit par la personne (ou avant le premier).
    for (const u of c.members) {
      let readAt = last;
      if (c.unreadFor?.includes(u)) {
        const mine = c.msgs.map((m, i) => (m[0] === u ? times[i] : null)).filter(Boolean) as Date[];
        const before = c.msgs.findIndex((m, i) => i > 0 && m[1] < 120);
        readAt = before > 0 ? times[before - 1] : (mine.at(-1) ?? times[0]);
      }
      await db.conversationMember.create({ data: { conversationId: conv.id, userId: users[u], joinedAt: times[0], lastReadAt: readAt, seenAt: readAt } });
    }
    for (const [i, [by, at, body, reactions]] of c.msgs.entries()) {
      const m = await db.chatMessage.create({ data: { conversationId: conv.id, authorId: users[by], body, createdAt: times[i] } });
      for (const [j, [u, emoji]] of (reactions ?? []).entries()) {
        await db.chatReaction.create({ data: { messageId: m.id, userId: users[u], emoji, createdAt: ago(Math.max(1, at - 2 - j)) } });
      }
    }
  }

  // Groupes de mention d'exemple (gérés dans Administration › Groupes de mention).
  await db.mentionGroup.create({ data: { handle: "prod", name: "Atelier de production", members: { create: (["camille", "sarah", "nicolas", "thomas"] as U[]).map((u) => ({ userId: users[u] })) } } });
  await db.mentionGroup.create({ data: { handle: "commerciaux", name: "Équipe commerciale", members: { create: (["julie", "lea"] as U[]).map((u) => ({ userId: users[u] })) } } });

  // Tâches : un projet partagé « Production » (tableaux Atelier et Demandes PAO) et le projet personnel de Camille.
  const G = 65536;
  const days = (n: number, h = 17) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    d.setHours(h, 0, 0, 0);
    return d;
  };
  const prod = await db.taskProject.create({
    data: { name: "Production", background: "blue-steel", description: "Suivi de l’atelier et des demandes PAO.", managers: { create: [{ userId: users.camille }] } },
  });
  const atelier = await db.taskBoard.create({
    data: {
      projectId: prod.id,
      name: "Atelier",
      position: G,
      members: {
        create: [
          { userId: users.camille, role: "EDITOR" },
          { userId: users.sarah, role: "EDITOR" },
          { userId: users.nicolas, role: "EDITOR" },
          { userId: users.thomas, role: "EDITOR" },
          { userId: users.hugo, role: "VIEWER" },
        ],
      },
    },
  });
  await db.taskBoard.create({
    data: {
      projectId: prod.id,
      name: "Demandes PAO",
      position: 2 * G,
      members: { create: [{ userId: users.camille, role: "EDITOR" }, { userId: users.hugo, role: "EDITOR" }] },
      lists: { create: ["Nouvelles demandes", "BAT en cours", "Validé"].map((name, i) => ({ name, position: (i + 1) * G })) },
    },
  });
  const lbl: Record<string, string> = {};
  for (const [i, [name, color]] of ([["Urgent", "berry-red"], ["Badges PVC", "pumpkin-orange"], ["Impression UV", "lilac-eyes"], ["Client", "wet-moss"], ["Fournisseur", "sweet-lilac"], ["Qualité", "turquoise-sea"]] as const).entries()) {
    lbl[name] = (await db.taskLabel.create({ data: { boardId: atelier.id, name, color, position: (i + 1) * G } })).id;
  }
  const lists: [string, string, [string, string[], U[], Date | null, boolean, string?][]][] = [
    ["À faire", "dark-granite", [
      ["Réassort cordons rouges CMD-4811", ["Urgent", "Badges PVC"], ["sarah"], days(0), false],
      ["Nettoyage complet des têtes UV", ["Impression UV"], ["nicolas"], days(2), false, "Prévoir 2 h machine arrêtée. Kit de nettoyage dans l’armoire B."],
      ["Commander film de lamination mat", ["Fournisseur"], ["thomas"], null, false],
    ]],
    ["En cours", "lagoon-blue", [
      ["Badges salon Lyon : 1 200 ex.", ["Client", "Badges PVC"], ["camille", "nicolas"], days(5), false, "Commande client Salon Pro Lyon. Impression recto verso, cordon bleu marine, étui souple."],
      ["Plaques signalétique hall B", ["Impression UV"], ["sarah"], days(4), false],
    ]],
    ["Contrôle", "pumpkin-orange", [["Kakémonos Mairie : BAT validé", ["Client"], ["camille"], days(1), false]]],
    ["Terminé", "bright-moss", [
      ["Livraison CMD-4790", [], ["nicolas"], days(-1), true],
      ["Réglage massicot", [], ["thomas"], days(-2), true],
    ]],
  ];
  const orderField = await db.taskCustomField.create({ data: { boardId: atelier.id, name: "N° commande", position: G, showOnCard: true } });
  await db.taskCustomField.create({ data: { boardId: atelier.id, name: "Client", position: 2 * G } });
  for (const [i, [name, color, cards]] of lists.entries()) {
    const list = await db.taskList.create({ data: { boardId: atelier.id, name, color, position: (i + 1) * G } });
    for (const [j, [title, labels, members, due, done, description]] of cards.entries()) {
      const card = await db.taskCard.create({
        data: {
          boardId: atelier.id,
          listId: list.id,
          name: title,
          description: description ?? null,
          position: (j + 1) * G,
          dueDate: due,
          dueCompleted: done,
          creatorId: users.camille,
          labels: { create: labels.map((l) => ({ labelId: lbl[l] })) },
          members: { create: members.map((u) => ({ userId: users[u] })) },
          subscribers: { create: [{ userId: users.camille }] },
          actions: { create: { userId: users.camille, type: "createCard", data: { list: name }, createdAt: days(-3, 9) } },
        },
      });
      if (title.startsWith("Badges salon")) {
        const ago = (h: number) => new Date(Date.now() - h * 3600_000);
        await db.taskChecklist.create({
          data: {
            cardId: card.id,
            name: "Préparation",
            position: G,
            items: {
              create: [
                ["Valider le BAT avec le client", true],
                ["Commander les cordons bleu marine", true],
                ["Impression recto verso", false],
                ["Mise sous étui et colisage", false],
              ].map(([n, d], k) => ({ name: n as string, done: d as boolean, position: (k + 1) * G, assigneeId: k === 2 ? users.nicolas : null })),
            },
          },
        });
        await db.taskAttachment.create({ data: { cardId: card.id, creatorId: users.camille, name: "Fiche commande Salon Pro", url: "https://exemple.fr/commandes/salon-pro-lyon", createdAt: ago(30) } });
        await db.taskComment.create({ data: { cardId: card.id, userId: users.camille, text: "BAT validé par le client ce matin.", createdAt: ago(26) } });
        const c = await db.taskComment.create({
          data: { cardId: card.id, userId: users.nicolas, text: "@Camille Durand les cordons bleu marine sont arrivés, on lance l’impression demain matin.", createdAt: ago(3) },
        });
        await db.taskCardSubscription.create({ data: { cardId: card.id, userId: users.nicolas } });
        await db.taskNotification.create({ data: { userId: users.camille, creatorId: users.nicolas, cardId: card.id, commentId: c.id, type: "mention", data: {}, createdAt: ago(3) } });
        await db.taskCustomFieldValue.create({ data: { cardId: card.id, fieldId: orderField.id, content: "CMD-4820" } });
        await db.taskCard.update({ where: { id: card.id }, data: { stopwatchTotal: 2 * 3600 + 15 * 60 } });
      }
      if (title.startsWith("Réassort")) await db.taskCustomFieldValue.create({ data: { cardId: card.id, fieldId: orderField.id, content: "CMD-4811" } });
    }
  }

  // Une carte archivée, pour la démonstration des archives.
  const done = await db.taskList.findFirstOrThrow({ where: { boardId: atelier.id, name: "Terminé" } });
  await db.taskCard.create({ data: { boardId: atelier.id, listId: done.id, name: "Inventaire encres novembre", position: 10 * G, creatorId: users.thomas, archivedAt: days(-5), actions: { create: { userId: users.thomas, type: "archiveCard", data: {} } } } });

  const counts = await Promise.all([db.user.count(), db.team.count(), db.channel.count(), db.message.count(), db.file.count(), db.reaction.count()]);
  console.log(`Terminé : ${counts[0]} utilisateurs, ${counts[1]} équipes, ${counts[2]} canaux, ${counts[3]} messages, ${counts[4]} fichiers, ${counts[5]} réactions.`);
  console.log(`${await db.taskProject.count()} projets de tâches, ${await db.taskCard.count()} cartes.`);
  console.log(`${await db.conversation.count()} conversations, ${await db.chatMessage.count()} messages privés.`);
  console.log("Connexion : camille@isoteams.dev / isoteams-demo (administratrice ; tous les comptes *@isoteams.dev ont ce mot de passe).");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
