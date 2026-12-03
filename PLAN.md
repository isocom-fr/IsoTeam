# IsoTeams: plan for version one

IsoTeams is a team workspace: people belong to teams, teams have channels, channels hold threaded
conversations and a file library. Name chosen by the client; original logo (a roof over two people), palette
(deep teal `#0E5E5A`, ink `#12302E`, ember `#E0703A`, warm paper `#F7F4EE`) and copy.
Note: "Teams" is also the name of a Microsoft product; check trademark clearance before commercial use.

## Stack
- Next.js 16 (App Router, TypeScript, Tailwind v4, Cache Components on)
- Postgres via Prisma 6
- Auth.js v5 (credentials: email + bcrypt password, JWT sessions)
- File storage behind `StorageProvider` (`src/lib/storage`): local disk by default, Supabase Storage optional

## Data model (`prisma/schema.prisma`)
| Model | Key fields | Notes |
|---|---|---|
| User | name, email (unique), passwordHash, title, avatarColor | |
| Team | name, slug (unique), description, color, visibility PUBLIC/PRIVATE | createdBy → User |
| Membership | userId, teamId, role OWNER/MEMBER | unique (userId, teamId) |
| Channel | teamId, name, slug, description, isDefault | unique (teamId, slug); "General" is default and undeletable |
| Message | channelId, authorId, body, parentId, editedAt | parentId = reply; one level of threading |
| File | teamId, channelId, uploaderId, messageId?, name, mimeType, size, storageKey | messageId null = uploaded from the Files tab |

## Screens
| Route | Screen |
|---|---|
| `/` | Landing page |
| `/login`, `/signup` | Auth (`/login?demo=1` pre-fills the demo account) |
| `/teams` | Your teams + discover public teams |
| `/teams/new` | Create team |
| `/t/[team]` | Team overview: channels with last activity, members, recent files (channel list on mobile) |
| `/t/[team]/[channel]` | Posts: threads, replies, attachments, edit/delete |
| `/t/[team]/[channel]/files` | Channel file library + upload |
| `/t/[team]/[channel]/about` | Channel stats, rename, delete |
| `/t/[team]/files` | All team files with search and type filter |
| `/t/[team]/new-channel` | Create channel |
| `/t/[team]/settings` | Team details, members (add by email, promote, remove), leave, delete |
| `/files` | Files across all your teams |
| `/files/[id]` | File preview (image, PDF, text, CSV table) + download |

## Permissions
- Public teams: anyone signed in can read and join. Private teams: invisible (404) to non-members.
- Members post, reply, upload, create and rename channels.
- Authors edit/delete their messages; owners can delete any message, file, channel; manage members; delete the team.
- File downloads are checked against team membership on every request.

## Third-party services
| Service | Needed? | Local default |
|---|---|---|
| Postgres | yes | local Postgres (any host works: Supabase, Neon, RDS) |
| Supabase Storage | optional | `LocalDiskStorage` writes to `./.data/uploads` |
No paid service is required to run the app.

## Left out of version one
- Realtime (posts refresh every 10 s while the tab is visible instead of websockets)
- Chat (1:1/group DMs), meetings, calls, calendar
- Notifications, unread counts, @mention autocomplete (mentions are only highlighted)
- Reactions, rich text/markdown, emoji picker
- Email invites and password reset (members are added by the email of an existing account)
- OAuth / SSO sign-in
- File versioning, folders, in-browser Office editing, virus scanning
- Private channels inside a team, search across messages
- Dark mode, i18n
