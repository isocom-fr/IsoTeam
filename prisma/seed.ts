import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { getStorage } from "../src/lib/storage";
import { makePdf, makePng, svgChart, svgFlow, svgLogos } from "./seed-files";

const db = new PrismaClient();
const storage = getStorage();
const NOW = Date.now();
const ago = (minutes: number) => new Date(NOW - minutes * 60_000);
const H = 60;
const D = 24 * H;

const USERS = [
  ["maya", "Maya Lindqvist", "Head of Product", "#0E5E5A"],
  ["amara", "Amara Osei", "Content Strategist", "#C2522D"],
  ["lucas", "Lucas Ferreira", "Senior Product Designer", "#4B4FB8"],
  ["priya", "Priya Raman", "Engineering Manager", "#7A3E8C"],
  ["tom", "Tom Becker", "Frontend Engineer", "#2B6CB0"],
  ["sofia", "Sofia Marchetti", "Marketing Lead", "#B03A5B"],
  ["kenji", "Kenji Watanabe", "Data Analyst", "#9A6B12"],
  ["elena", "Elena Petrova", "Customer Success Lead", "#2F7D3B"],
  ["noah", "Noah Adeyemi", "Backend Engineer", "#12302E"],
  ["chloe", "Chloé Martin", "Operations Manager", "#C2522D"],
] as const;
type U = (typeof USERS)[number][0];

type SeedFile = { name: string; mime: string; data: () => Buffer };
type Reply = [U, string, number, SeedFile[]?];
type Thread = { by: U; at: number; body: string; files?: SeedFile[]; replies?: Reply[] };
type ChannelSeed = { name: string; description: string; threads: Thread[]; looseFiles?: [U, number, SeedFile][] };
type TeamSeed = {
  name: string;
  description: string;
  color: string;
  visibility: "PUBLIC" | "PRIVATE";
  owners: U[];
  members: U[];
  channels: ChannelSeed[];
};

const f = {
  heroA: { name: "homepage-hero-crop-a.png", mime: "image/png", data: () => makePng(960, 540, "#0e5e5a", "#f2c14e", [{ x: 0.7, y: 0.4, r: 0.18, c: "#e0703a" }, { x: 0.25, y: 0.7, r: 0.1, c: "#fbe9df" }]) },
  heroB: { name: "homepage-hero-crop-b.png", mime: "image/png", data: () => makePng(720, 720, "#12302e", "#4b4fb8", [{ x: 0.5, y: 0.45, r: 0.22, c: "#e0703a" }]) },
  moodboard: { name: "moodboard-warm-paper.png", mime: "image/png", data: () => makePng(800, 500, "#f7f4ee", "#e7c9a9", [{ x: 0.2, y: 0.3, r: 0.12, c: "#0e5e5a" }, { x: 0.6, y: 0.6, r: 0.15, c: "#c2522d" }, { x: 0.85, y: 0.25, r: 0.08, c: "#4b4fb8" }]) },
  flow: { name: "onboarding-flow-v2.svg", mime: "image/svg+xml", data: svgFlow },
  logos: { name: "logo-explorations.svg", mime: "image/svg+xml", data: svgLogos },
  signupsChart: { name: "weekly-signups-chart.svg", mime: "image/svg+xml", data: () => svgChart("Weekly sign-ups (last 8 weeks)", [412, 438, 455, 431, 502, 548, 590, 671]) },
  brief: {
    name: "Q1-launch-brief.pdf",
    mime: "application/pdf",
    data: () =>
      makePdf("Q1 Launch Brief: Shared Workspaces", [
        "# Goal",
        "Ship shared workspaces to all paid plans by 18 February.",
        "Target: 30% of active teams create a second channel within 14 days.",
        "# Audience",
        "Team leads at 10-200 person companies who manage files in email today.",
        "# Key messages",
        "1. One home for every team's conversations and files.",
        "2. Threads keep context; nobody digs through a wall of chat.",
        "3. Files live next to the conversation that produced them.",
        "# Milestones",
        "6 Jan  Copy freeze      13 Jan  Beta cohort (40 teams)",
        "27 Jan Pricing page     18 Feb  General availability",
        "# Owners",
        "Product: Maya L.   Design: Lucas F.   Marketing: Sofia M.   Eng: Priya R.",
      ]),
  },
  research: {
    name: "interview-synthesis-nov.pdf",
    mime: "application/pdf",
    data: () =>
      makePdf("Customer interviews: November synthesis", [
        "# Who we spoke to",
        "14 interviews: 6 team leads, 5 individual contributors, 3 IT admins.",
        "# Top themes",
        "1. Files get lost in long chat histories (11 of 14).",
        "2. People want to know what changed since they last looked (9 of 14).",
        "3. Admins need simple member management, not a policy engine (3 of 3).",
        "# Quotes",
        "\"I search my email for the file someone posted in chat.\" - Ops lead",
        "\"Threads are the only reason I can take a day off.\" - Designer",
        "# Recommendation",
        "Prioritise per-channel file libraries and a team-wide file search.",
      ]),
  },
  postmortem: {
    name: "postmortem-2026-11-18-upload-latency.md",
    mime: "text/markdown",
    data: () =>
      Buffer.from(`# Postmortem: upload latency spike (18 Nov 2026)

**Severity:** SEV-2  **Duration:** 47 minutes  **Author:** Noah Adeyemi

## Summary
Between 14:02 and 14:49 UTC, file uploads over 5 MB took 20-40 s (p95) instead of < 3 s.

## Timeline
- 14:02 Deploy of storage client 3.4.0 goes out
- 14:09 Alert: upload p95 > 10 s
- 14:21 Root cause identified: multipart chunk size reverted to 256 KB
- 14:41 Hotfix 3.4.1 deployed
- 14:49 Latency back to baseline

## Root cause
A config default changed between minor versions of the storage client. Our config relied on the default.

## Action items
- [x] Pin chunk size explicitly (Noah)
- [ ] Add upload latency to the deploy canary checks (Tom)
- [ ] Renovate: require changelog review for storage packages (Priya)
`),
  },
  apiGuide: {
    name: "api-v2-migration-guide.md",
    mime: "text/markdown",
    data: () =>
      Buffer.from(`# API v2 migration guide (draft)

## What changes
| v1 | v2 |
|----|----|
| \`GET /channels/:id/messages?page=2\` | \`GET /channels/:id/messages?cursor=...\` |
| Offset pagination | Cursor pagination |
| \`file_url\` (public) | \`file_id\` + signed download URL |

## Timeline
1. 15 Jan: v2 in beta behind \`X-Api-Version: 2\`
2. 1 Mar: v2 default, v1 deprecated
3. 1 Jun: v1 removed

## Open questions
- Do we keep \`include=replies\` or always nest replies?
- Rate limits: per token or per team?
`),
  },
  openapi: {
    name: "messages.openapi.json",
    mime: "application/json",
    data: () =>
      Buffer.from(JSON.stringify({ openapi: "3.1.0", info: { title: "IsoTeams Messages API", version: "2.0.0-beta" }, paths: { "/channels/{id}/messages": { get: { parameters: [{ name: "cursor", in: "query" }], responses: { "200": { description: "A page of messages" } } } } } }, null, 2)),
  },
  signupsCsv: {
    name: "weekly-signups.csv",
    mime: "text/csv",
    data: () =>
      Buffer.from(`week,signups,activated,activation_rate,top_channel
2026-10-05,412,231,56.1%,organic
2026-10-12,438,249,56.8%,organic
2026-10-19,455,262,57.6%,referral
2026-10-26,431,240,55.7%,organic
2026-11-02,502,297,59.2%,paid-social
2026-11-09,548,334,60.9%,paid-social
2026-11-16,590,366,62.0%,referral
2026-11-23,671,428,63.8%,newsletter
`),
  },
  budget: {
    name: "budget-2027-draft.csv",
    mime: "text/csv",
    data: () =>
      Buffer.from(`department,2026_actual,2027_proposed,change,notes
Product & Design,1240000,1385000,+11.7%,2 hires (designer + researcher)
Engineering,3410000,3760000,+10.3%,3 hires + infra growth
Marketing,980000,1120000,+14.3%,Launch campaign Q1
Customer Success,610000,690000,+13.1%,EU coverage
Operations,420000,435000,+3.6%,Flat headcount
Total,6660000,7390000,+11.0%,
`),
  },
  scorecard: {
    name: "interview-scorecard-designer.md",
    mime: "text/markdown",
    data: () =>
      Buffer.from(`# Interview scorecard: Product Designer

Score each area 1-4. Write evidence, not impressions.

1. **Problem framing**: Did they ask who the user is before sketching?
2. **Craft**: Hierarchy, spacing, type. Would we ship it?
3. **Collaboration**: How do they handle pushback from engineering?
4. **Communication**: Can they explain a trade-off in two sentences?

Overall recommendation: Strong yes / Yes / No / Strong no
`),
  },
  campaignCopy: {
    name: "launch-email-copy-v4.txt",
    mime: "text/plain",
    data: () =>
      Buffer.from(`Subject A: Your team finally has a home
Subject B: Stop digging through chat for that file

Preheader: Channels, threads and files, together.

Hi {first_name},

Every team has the same problem: the conversation is in one place and the files are somewhere else.
Shared workspaces fix that. Each team gets channels for every topic, and every file lands in the channel where it was discussed.

[Create your first workspace]

Talk soon,
Sofia and the team
`),
  },
  roadmap: { name: "roadmap-h1-2027.png", mime: "image/png", data: () => makePng(1000, 420, "#ffffff", "#e2efec", [{ x: 0.15, y: 0.5, r: 0.06, c: "#0e5e5a" }, { x: 0.4, y: 0.5, r: 0.06, c: "#0e5e5a" }, { x: 0.65, y: 0.5, r: 0.06, c: "#e0703a" }, { x: 0.9, y: 0.5, r: 0.06, c: "#c9c3b8" }]) },
  offsite: { name: "offsite-lisbon-photo.png", mime: "image/png", data: () => makePng(900, 600, "#f2c14e", "#2b6cb0", [{ x: 0.5, y: 0.75, r: 0.35, c: "#e7c9a9" }, { x: 0.8, y: 0.2, r: 0.08, c: "#fff6d5" }]) },
  feedbackCsv: {
    name: "nps-comments-november.csv",
    mime: "text/csv",
    data: () =>
      Buffer.from(`score,segment,comment
10,Team lead,"Threads changed how we run standups"
9,IC,"Love that files stay with the conversation"
6,Admin,"Need bulk add for members"
4,IC,"Notifications are too noisy on mobile"
8,Team lead,"Search across teams would be great"
`),
  },
} satisfies Record<string, SeedFile>;

const TEAMS: TeamSeed[] = [
  {
    name: "Northwind Studio",
    description: "Product and design for the shared workspaces launch.",
    color: "#0E5E5A",
    visibility: "PUBLIC",
    owners: ["maya"],
    members: ["amara", "lucas", "tom", "sofia", "kenji", "priya"],
    channels: [
      {
        name: "General",
        description: "Team-wide news and questions.",
        threads: [
          { by: "maya", at: 6 * D, body: "Welcome to the new home for Northwind Studio 👋 Design work goes in #design-crit, launch logistics in #launch-q1, and interview notes in #research.", replies: [["lucas", "Finally. My bookmarks folder thanks you.", 6 * D - 20], ["amara", "Moving the copy doc links over today.", 6 * D - 45]] },
          { by: "priya", at: 3 * D + 4 * H, body: "Heads up: staging will be down Thursday 07:00-08:00 UTC for the database upgrade. Nothing to do on your side.", replies: [["tom", "Noted, I'll avoid merging anything risky Wednesday evening.", 3 * D + 3 * H]] },
          { by: "chloe", at: 26 * H, body: "Lisbon offsite is confirmed for 12-14 March 🎉 Flights are booked through ops this time, please send me your preferred departure airport by Friday.", files: [f.offsite], replies: [["kenji", "Amsterdam for me, thanks Chloé!", 25 * H], ["amara", "London Heathrow. Can't wait.", 24 * H], ["maya", "@Chloé Martin can we hold one afternoon for the roadmap review?", 22 * H], ["chloe", "Done, Thursday afternoon is blocked.", 21 * H]] },
          { by: "maya", at: 90, body: "Reminder: roadmap review tomorrow at 10:00. Please skim the H1 draft before then so we can spend the time on trade-offs, not reading.", files: [f.roadmap], replies: [["sofia", "Will do. I'll bring the launch timing questions.", 70]] },
        ],
      },
      {
        name: "design-crit",
        description: "Share work in progress. Be kind, be specific.",
        threads: [
          { by: "lucas", at: 4 * D, body: "Moodboard for the new marketing site direction. Leaning into warm paper tones and our teal, with ember as the only accent. Thoughts?", files: [f.moodboard], replies: [["amara", "The paper texture makes it feel calmer than every other SaaS site. Big yes.", 4 * D - 30], ["tom", "From a build point of view: can we keep the texture as a CSS gradient instead of an image? Saves ~200 KB.", 4 * D - 50], ["lucas", "Good call, I'll check if it survives as a gradient.", 4 * D - 80]] },
          { by: "lucas", at: 2 * D + 5 * H, body: "Logo explorations round 2. Option A is the current mark refined, B-D push the colour. I'm still on A.", files: [f.logos], replies: [["maya", "A. The teal is already recognisable for our beta users.", 2 * D + 4 * H], ["sofia", "A for the product, but D would be fun for the launch merch.", 2 * D + 3 * H], ["kenji", "A 👍", 2 * D + 2 * H], ["amara", "A, and I like Sofia's merch idea.", 2 * D + H]] },
          { by: "lucas", at: 5 * H, body: "Two crops of the homepage hero for review. A is for wide screens, B is the square we'd use on social.", files: [f.heroA, f.heroB], replies: [["maya", "A feels more like us. On B the ember circle fights with the headline.", 4 * H], ["amara", "Agree with Maya. Could B have the circle lower so the headline sits above it?", 3 * H], ["lucas", "Trying that now.", 2 * H]] },
        ],
      },
      {
        name: "launch-q1",
        description: "Everything for the shared workspaces launch on 18 Feb.",
        threads: [
          { by: "maya", at: 5 * D, body: "Here's the launch brief. Milestones and owners are on page 1. Shout if your name is next to something you didn't agree to 😅", files: [f.brief], replies: [["priya", "Engineering milestones look right. Beta cohort on 13 Jan is tight but doable.", 5 * D - 60], ["sofia", "Pricing page on 27 Jan works for us.", 5 * D - 90]] },
          { by: "amara", at: 30 * H, body: "Launch email copy v4. Two subject lines to A/B test. I'd love a second pair of eyes on the opening paragraph.", files: [f.campaignCopy], replies: [["sofia", "Subject B will win on open rate, I'd bet on it.", 29 * H], ["maya", "Opening paragraph reads well. Maybe cut \"finally\" from subject A, it sounds like we were late.", 28 * H], ["amara", "Ha, fair. v5 coming tomorrow.", 27 * H]] },
          { by: "kenji", at: 3 * H, body: "Sign-ups are up 14% week on week, mostly from the newsletter. Chart and raw numbers attached.", files: [f.signupsChart, f.signupsCsv], replies: [["sofia", "That's the newsletter feature on shared workspaces paying off.", 2 * H], ["maya", "Great news. Can we split activation by acquisition channel next week?", H + 20], ["kenji", "Yes, I'll add it to Monday's report.", H]] },
        ],
      },
      {
        name: "research",
        description: "Interview notes, synthesis and open questions.",
        threads: [
          { by: "maya", at: 8 * D, body: "November interview synthesis is ready. TL;DR: files get lost in chat, and people want a quick 'what changed' view.", files: [f.research], replies: [["lucas", "The quote about searching email for a chat file is painfully real.", 8 * D - 40], ["elena", "Matches what I hear in support tickets every week.", 7 * D]] },
          { by: "lucas", at: 2 * D, body: "Updated onboarding flow based on the interviews. The biggest drop-off is at 'First post', so I'm proposing a pre-filled welcome post.", files: [f.flow], replies: [["tom", "Pre-filled post is easy to build. Do we let people edit it before posting?", 2 * D - 30], ["lucas", "Yes, editable and skippable.", 2 * D - 45]] },
        ],
      },
    ],
  },
  {
    name: "Platform Engineering",
    description: "APIs, infrastructure and on-call.",
    color: "#4B4FB8",
    visibility: "PUBLIC",
    owners: ["priya"],
    members: ["tom", "noah", "maya", "kenji"],
    channels: [
      {
        name: "General",
        description: "Engineering announcements.",
        threads: [
          { by: "priya", at: 2 * D, body: "On-call rotation for December is up. Noah has the holiday week, thank you Noah 🙏", replies: [["noah", "Happy to. I'll be the one eating cake next to my laptop.", 2 * D - 15]] },
          { by: "tom", at: 6 * H, body: "Node 22 upgrade is merged. CI is 18% faster. Please rebase open PRs.", replies: [["noah", "Nice. My branch went green first try after rebasing.", 5 * H]] },
        ],
      },
      {
        name: "incidents",
        description: "Live incidents and postmortems.",
        threads: [
          { by: "noah", at: 15 * D, body: "Postmortem for the 18 Nov upload latency spike. Root cause was a changed default in the storage client. Two action items still open.", files: [f.postmortem], replies: [["priya", "Thanks for the clear write-up. Tom, can you take the canary check this sprint?", 15 * D - 60], ["tom", "On it.", 15 * D - 70]] },
        ],
      },
      {
        name: "api-v2",
        description: "Design and rollout of the v2 public API.",
        threads: [
          { by: "noah", at: 3 * D, body: "Draft migration guide for API v2. Biggest change is cursor pagination. Open questions at the bottom.", files: [f.apiGuide, f.openapi], replies: [["tom", "Always nest replies. Clients keep asking for it.", 3 * D - 30], ["priya", "Rate limits per team, otherwise one noisy integration starves everyone else's tokens.", 3 * D - 60], ["maya", "From the product side: 3 months between deprecation and removal feels short for enterprise customers.", 2 * D], ["noah", "Fair. I'll move removal to 1 September.", 2 * D - 30]] },
        ],
      },
      { name: "code-review", description: "Ask for reviews, share patterns.", threads: [{ by: "tom", at: 50, body: "Small one: https://example.com/pr/482 adds keyboard shortcuts to the composer. Anyone around to review?", replies: [["noah", "Looking now.", 40]] }] },
    ],
  },
  {
    name: "Growth & Marketing",
    description: "Campaigns, content and the numbers behind them.",
    color: "#B03A5B",
    visibility: "PUBLIC",
    owners: ["sofia"],
    members: ["amara", "kenji", "maya"],
    channels: [
      { name: "General", description: "Marketing team updates.", threads: [{ by: "sofia", at: 4 * D, body: "Q1 campaign calendar is final. Launch week is 16-20 Feb, newsletter goes out on the 18th.", replies: [["amara", "Blog post draft will be ready by 2 Feb.", 4 * D - 60]] }] },
      { name: "campaigns", description: "Plans and creative for each campaign.", threads: [{ by: "amara", at: 20 * H, body: "Social cut of the hero image for launch day.", files: [f.heroB], replies: [["sofia", "Love it. Schedule it for 09:00 CET on the 18th.", 19 * H]] }] },
      { name: "analytics", description: "Dashboards and data questions.", threads: [{ by: "kenji", at: 3 * H, body: "Same sign-up data as in #launch-q1, posting here for the marketing folks.", files: [f.signupsCsv] }] },
    ],
  },
  {
    name: "Leadership",
    description: "Private space for the leadership group.",
    color: "#9A6B12",
    visibility: "PRIVATE",
    owners: ["maya"],
    members: ["priya", "sofia", "chloe"],
    channels: [
      { name: "General", description: "Leadership discussions.", threads: [{ by: "maya", at: 2 * D, body: "Agenda for Monday: 2027 budget, hiring plan, offsite goals.", replies: [["chloe", "Added the offsite logistics doc to the agenda.", 2 * D - 30]] }] },
      { name: "budget-2027", description: "Budget planning for next year.", threads: [{ by: "chloe", at: 26 * H, body: "First draft of the 2027 budget. Total is +11%, driven by headcount in Engineering and Product.", files: [f.budget], replies: [["priya", "Engineering number includes the infra growth we discussed.", 25 * H], ["sofia", "Marketing +14% is mostly the Q1 launch campaign, it drops back in H2.", 24 * H]] }] },
      { name: "hiring", description: "Open roles and interview loops.", threads: [{ by: "maya", at: 9 * H, body: "Scorecard for the product designer loop. Please use it for every interview so we compare like with like.", files: [f.scorecard] }] },
    ],
  },
  {
    name: "Customer Voice",
    description: "What customers tell us, straight from support and success.",
    color: "#2F7D3B",
    visibility: "PUBLIC",
    owners: ["elena"],
    members: ["amara", "kenji"],
    channels: [
      { name: "General", description: "Customer insights.", threads: [{ by: "elena", at: 5 * H, body: "November NPS comments are in. 62 overall, up from 54. Mobile notifications are the top complaint.", files: [f.feedbackCsv], replies: [["kenji", "I'll break it down by plan tier.", 4 * H]] }] },
      { name: "feedback", description: "Feature requests from customers.", threads: [{ by: "elena", at: 2 * D, body: "Three enterprise customers asked for bulk member import this month." }] },
    ],
  },
  {
    name: "Social Club",
    description: "Lunch spots, book club and pet photos.",
    color: "#2B6CB0",
    visibility: "PUBLIC",
    owners: ["chloe"],
    members: ["tom", "lucas", "noah", "elena"],
    channels: [
      { name: "General", description: "Anything goes.", threads: [{ by: "tom", at: 8 * H, body: "New ramen place on Kinkerstraat is excellent. Who's in for Friday lunch?", replies: [["lucas", "Me!", 7 * H], ["noah", "Count me in.", 6 * H]] }] },
      { name: "book-club", description: "One book a month.", threads: [{ by: "elena", at: 3 * D, body: "December pick: 'The Design of Everyday Things'. Discussion on the 19th." }] },
    ],
  },
];

async function storeFile(file: SeedFile, teamId: string, channelId: string, uploaderId: string, messageId: string | null, createdAt: Date) {
  const data = file.data();
  const ext = file.name.split(".").pop();
  const key = `${teamId}/${channelId}/${randomUUID()}.${ext}`;
  await storage.put(key, data, file.mime);
  await db.file.create({ data: { teamId, channelId, uploaderId, messageId, name: file.name, mimeType: file.mime, size: data.length, storageKey: key, createdAt } });
}

async function main() {
  console.log(`Seeding with storage driver "${storage.name}"…`);
  const old = await db.file.findMany({ select: { storageKey: true } });
  await Promise.all(old.map((o) => storage.delete(o.storageKey).catch(() => {})));
  await db.file.deleteMany();
  await db.message.deleteMany();
  await db.channel.deleteMany();
  await db.membership.deleteMany();
  await db.team.deleteMany();
  await db.user.deleteMany();

  const passwordHash = await bcrypt.hash("isoteams-demo", 10);
  const users: Record<string, string> = {};
  for (const [key, name, title, color] of USERS) {
    const u = await db.user.create({ data: { name, email: `${key}@isoteams.dev`, title, avatarColor: color, passwordHash, createdAt: ago(40 * D) } });
    users[key] = u.id;
  }

  for (const [ti, t] of TEAMS.entries()) {
    const team = await db.team.create({
      data: {
        name: t.name,
        slug: t.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
        description: t.description,
        color: t.color,
        visibility: t.visibility,
        createdById: users[t.owners[0]],
        createdAt: ago(30 * D - ti * D),
      },
    });
    const everyone = [...new Set([...t.owners, ...t.members])];
    for (const [i, u] of everyone.entries()) {
      await db.membership.create({ data: { teamId: team.id, userId: users[u], role: t.owners.includes(u) ? "OWNER" : "MEMBER", joinedAt: ago(30 * D - ti * D - i * 60) } });
    }
    for (const c of t.channels) {
      const channel = await db.channel.create({
        data: { teamId: team.id, name: c.name, slug: c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), description: c.description, isDefault: c.name === "General", createdAt: ago(29 * D - ti * D) },
      });
      for (const th of c.threads) {
        const msg = await db.message.create({ data: { channelId: channel.id, authorId: users[th.by], body: th.body, createdAt: ago(th.at) } });
        for (const file of th.files ?? []) await storeFile(file, team.id, channel.id, users[th.by], msg.id, ago(th.at));
        for (const [by, body, at, files] of th.replies ?? []) {
          const r = await db.message.create({ data: { channelId: channel.id, authorId: users[by], body, parentId: msg.id, createdAt: ago(at) } });
          for (const file of files ?? []) await storeFile(file, team.id, channel.id, users[by], r.id, ago(at));
        }
      }
      for (const [by, at, file] of c.looseFiles ?? []) await storeFile(file, team.id, channel.id, users[by], null, ago(at));
    }
  }

  const counts = await Promise.all([db.user.count(), db.team.count(), db.channel.count(), db.message.count(), db.file.count()]);
  console.log(`Done: ${counts[0]} users, ${counts[1]} teams, ${counts[2]} channels, ${counts[3]} messages, ${counts[4]} files.`);
  console.log("Sign in with maya@isoteams.dev / isoteams-demo (any *@isoteams.dev user works).");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
