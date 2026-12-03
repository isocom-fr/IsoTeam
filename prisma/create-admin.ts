import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

// Crée (ou promeut) le premier administrateur en production :
// ADMIN_EMAIL=... ADMIN_NAME="..." ADMIN_PASSWORD=... npm run admin:create
const db = new PrismaClient();

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const name = process.env.ADMIN_NAME?.trim() || "Administrateur";
  const password = process.env.ADMIN_PASSWORD ?? "";
  if (!email) throw new Error("ADMIN_EMAIL manquant.");
  const existing = await db.user.findUnique({ where: { email } });
  if (existing) {
    await db.user.update({ where: { email }, data: { role: "ADMIN", active: true, ...(password ? { passwordHash: await bcrypt.hash(password, 10) } : {}) } });
    console.log(`${email} est maintenant administrateur.`);
    return;
  }
  if (password.length < 8) throw new Error("ADMIN_PASSWORD : 8 caractères minimum.");
  await db.user.create({ data: { email, name, role: "ADMIN", passwordHash: await bcrypt.hash(password, 10), avatarColor: "#1E3151" } });
  console.log(`Administrateur ${email} créé.`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
