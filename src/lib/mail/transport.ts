import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import nodemailer from "nodemailer";
import { sendWithGmailApi } from "./gmail-api";

export type Mail = { to: string; subject: string; html: string; text: string };
export type MailDriver = "console" | "smtp" | "gmail" | "off";

export function mailDriver(): MailDriver {
  // Sans configuration : fichiers locaux en développement, rien en production.
  const d = process.env.MAIL_DRIVER ?? (process.env.NODE_ENV === "production" ? "off" : "console");
  return d === "smtp" || d === "gmail" || d === "off" ? d : "console";
}

let smtp: ReturnType<typeof nodemailer.createTransport> | null = null;

function smtpTransport() {
  if (!smtp) {
    const host = process.env.SMTP_HOST;
    if (!host) throw new Error("MAIL_DRIVER=smtp exige SMTP_HOST.");
    const port = Number(process.env.SMTP_PORT ?? 587);
    smtp = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? "" } : undefined,
    });
  }
  return smtp;
}

/** Envoie un e-mail. Pilote « console » : écrit le message dans .data/mails (développement). */
export async function deliver(mail: Mail) {
  const driver = mailDriver();
  if (driver === "off") return;
  if (driver === "gmail") {
    await sendWithGmailApi({ from: process.env.MAIL_FROM ?? `IsoTeams <${process.env.GMAIL_SENDER}>`, ...mail });
    return;
  }
  if (driver === "smtp") {
    await smtpTransport().sendMail({
      from: process.env.MAIL_FROM ?? "IsoTeams <no-reply@localhost>",
      to: mail.to,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
    });
    return;
  }
  const dir = path.resolve(process.env.MAIL_OUTPUT_DIR ?? ".data/mails");
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${Date.now()}-${mail.to.replace(/[^a-z0-9@.]/gi, "_")}.json`);
  await writeFile(file, JSON.stringify(mail, null, 2));
  console.info(`[mail] ${mail.to} : ${mail.subject}`);
}
