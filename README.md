# SecPlus Lab

A hands-on study platform for CompTIA Security+ (SY0-701). Everything runs in the browser: there is no account, no database and no API key. Progress is saved in the browser's `localStorage` and can be exported to and imported from a JSON file.

The time split is 70/20/10:

- **70% doing**: 13 interactive labs and 5 portfolio mini-projects.
- **20% testing**: 6 performance-based questions (PBQs), domain quizzes and a timed exam simulator with 110 original questions.
- **10% reading**: 20 short concept briefs, each with an optional "Need a refresher?" link.

## What is inside

| Content | Count | Notes |
|---|---|---|
| Labs | 13 | D1: 2, D2: 2, D3: 2, D4: 6, D5: 1 |
| PBQs | 6 | drag-and-drop matching (4), ordering (1), config debugging (1) |
| Projects | 5 | 30 steps, 92 checklist items, 25 verification questions |
| Questions | 110 | D1: 14, D2: 24, D3: 20, D4: 30, D5: 22 |
| Briefs | 20 | 4 per domain |

A full exam draws 90 questions with no repeats in blueprint proportions: 11 / 20 / 16 / 25 / 18 for domains 1 to 5 (weights 12 / 22 / 18 / 28 / 20%).

Labs:

- **Simulated terminal** (6 labs): `nmap`, `iptables`, `chmod`, `ssh`, `grep`, `dig`, `netstat`/`ss`, `openssl`, plus the usual helpers (`ls`, `cat`, `sed`, `awk`, `systemctl`, pipes, redirects, `sudo`). The shell has a file system, logs, hosts, DNS and a packet filter. Objectives are checked against the machine state, so any correct approach passes.
- **Firewall / ACL builder** (2 labs): reorderable rules, evaluated top-down with first match and implicit deny, tested against packets, with shadowed-rule warnings.
- **IAM / RBAC editor** (2 labs): explicit deny beats allow beats implicit deny; graded on access scenarios and on excess permissions.
- **SIEM triage** (1 lab): searchable event log, flag the attack chain, answer triage questions.
- **Phishing header triage** (1 lab): SPF, DKIM, DMARC, Reply-To and Return-Path mismatches, lookalike domains.
- **Quantitative risk** (1 lab): SLE, ALE and control value.

Honest limits:

- The terminal is a teaching simulation, not a real shell. It never touches a real system or network.
- Simulated lab files include fake private-key headers and placeholder hashes so learners can practise finding sensitive material. Those values are not real credentials.
- The 100 to 900 "scaled score" is a straight-line estimate from percent correct with 750 as the pass mark. CompTIA does not publish its real scoring method.
- Questions are original practice items written for this project, not real exam questions.

## Local development

Needs Node.js 18 or newer.

```bash
npm install
```

```bash
npm run dev
```

Vite prints the local address (normally http://localhost:5173).

| Command | What it does |
|---|---|
| `npm run dev` | Development server with hot reload |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest unit tests for the engines and the content |
| `npm run scan` | Scan the tree for private paths, secrets, and internal notes |
| `npm run build` | Production build into `dist/` |
| `npm start` | Express server that serves `dist/` (run the build first) |

To try the production server locally:

```bash
npm run build && npm start
```

Then open http://localhost:3000. The health check is at http://localhost:3000/healthz.

## Project structure

```
server.js               Express static server: security headers, /healthz, SPA fallback
render.yaml             Render blueprint (free web service)
index.html              Vite entry
scripts/
  scan-public-repo.mjs  Public-repo hygiene scan used by CI
src/
  main.tsx, App.tsx     Entry, routes and layout
  types.ts              Shared content types
  engines/              Pure TypeScript logic, no React
    terminal/           Shell: tokenizer, pipes, file system, nmap, iptables, ssh, dig, openssl...
    firewall.ts         First-match rule evaluation, grading, shadowed rules
    iam.ts              Policy evaluation, least-privilege grading
    triage.ts           SIEM query language, email header analysis
    exam.ts             Blueprint allocation, seeded shuffle, scoring, timer maths
    pbq.ts, risk.ts     PBQ grading, SLE / ALE maths
    storage.ts          localStorage schema, validation, export / import, streak
    progress.ts         Mastery, readiness, heatmap
    __tests__/          Vitest suites (121 tests)
  data/                 Content: domains, labs, pbqs, projects, briefs, questions/d1..d5
  lib/                  React store (context), exam session persistence
  components/           Sidebar, cards, PBQ view, question review, labs/* (one view per lab type)
  pages/                Dashboard, domains, labs, PBQs, projects, exam setup / run / review, briefs, backup
```

Adding content is a data change only: append to the arrays in `src/data/`. `npm test` validates ids, answer keys, counts and that every terminal lab's reference solution still completes the lab.

## Deploy on Render (free tier)

This repository includes `render.yaml`, so a Render Blueprint can create the web service with no extra configuration. No environment variables, secrets or paid add-ons are used.

1. Sign in at https://dashboard.render.com and choose **New +** then **Blueprint**.
2. Connect the GitHub account that owns this repository and pick the repository.
3. Render shows one service, `secplus-lab`, on the **Free** plan. Click **Apply**.
4. Wait for the first build (`npm install && npm run build`) and start (`npm start`). The service is live when the health check on `/healthz` passes.
5. Open the `https://<name>.onrender.com` address Render shows.

Things to know about the free plan: the service sleeps after a period without traffic, so the first visit afterwards takes a little while to wake it. Check Render's pricing page for the current limits.

Alternative without a server: create a **Static Site** on Render with build command `npm install && npm run build` and publish directory `dist`. The app uses hash routes (`/#/labs`), so no rewrite rules are needed.

### Clone and run

```bash
git clone https://github.com/jdog21232-tech/secplus-lab.git
```

```bash
cd secplus-lab
```

```bash
npm install
```

```bash
npm run dev
```

## Data and privacy

- Progress is one JSON document under the `secplus-lab.progress.v1` key in `localStorage`. An exam in progress is kept under `secplus-lab.exam-session.v1` so the timer survives a refresh.
- **Backup and restore** in the app downloads that document and imports it again. Imports are validated field by field and nothing is replaced until you confirm.
- The server sets a Content-Security-Policy that only allows the app's own scripts. No analytics, fonts or other third-party requests are made.

## Public repository checks

Pushes and pull requests run `scripts/scan-public-repo.mjs`. The scan fails on local machine paths, internal hostnames, personal contact details, credential material, chat transcripts, and internal notes. Simulated lab content is allowlisted only in the files that implement the teaching scenarios.

## Authorship

The code and study content in this repository were written with AI using Claude Code (Anthropic) on December 26, 2026. A few later wording edits were made to the practice questions.

## Credits

- Stack: React 18, TypeScript, Vite 5, Tailwind CSS 3, React Router 6, Express 4, Vitest 2 (all MIT).
- Icons: [lucide-react](https://lucide.dev) (ISC).
- UI: hand-built Tailwind components. Colours: `#0B0F14` and `#111827` base, `#10B981` accent. System fonts only.
- "Need a refresher?" links point to Professor Messer's free SY0-701 course index. This project is not affiliated with Professor Messer or CompTIA. CompTIA and Security+ are trademarks of CompTIA.

Reviewed by Grok, December 28, 2026
