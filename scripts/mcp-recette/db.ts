// Client Prisma sans moteur natif (compilateur WASM + pilote pg), généré par setup.sh : banc d'essai local uniquement.
import { PrismaClient } from "./client/index.js";
import { PrismaPg } from "@prisma/adapter-pg";
const url = process.env.HARNESS_DB ?? "postgresql://iso:iso@localhost:5432/isotest";
// Garde-fou : la recette crée et supprime des données, elle ne tourne que sur une base locale.
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url)) throw new Error("Recette refusée : base non locale.");
export const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
