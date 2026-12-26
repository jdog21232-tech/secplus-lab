# SecPlus Lab: build summary for review

Prepared for: 303
Date: 2026-12-26
Status: built and verified locally. Not committed, not pushed, not deployed.

## 1. What was asked

Build, from an empty folder, an interactive web study platform for CompTIA Security+ (SY0-701), verify it locally, and leave it ready for a person to push to GitHub and deploy on Render's free tier.

Constraints in the brief:

- React 18, TypeScript, Vite, Tailwind, small Express server, `localStorage` persistence with JSON export and import.
- Dark UI on `#0B0F14` / `#111827` with emerald `#10B981`; no purple or magenta gradients.
- 70/20/10 split: hands-on labs and projects, quizzes and PBQs, short concept briefs.
- Minimums: 10 labs, 5 PBQs, 5 projects, 90 questions weighted to the exam blueprint.
- No placeholders, no fake click handlers.
- No `git push`, no Render calls, no reading of `.env` files, SSH keys or credentials.

## 2. What was delivered

| Item | Required | Delivered |
|---|---|---|
| Labs | 10 | 13 |
| PBQs | 5 | 6 |
| Portfolio projects | 5 | 5 (30 steps, 92 checklist items, 25 verification questions) |
| Questions | 90 | 110 |
| Concept briefs | not specified | 20 |
| Unit tests | core engines | 121 tests in 5 suites |

Per domain:

| Domain | Weight | Labs | PBQs | Questions | In a 90-question exam |
|---|---|---|---|---|---|
| 1 General Security Concepts | 12% | 2 | 1 | 14 | 11 |
| 2 Threats, Vulnerabilities, Mitigations | 22% | 2 | 1 | 24 | 20 |
| 3 Security Architecture | 18% | 2 | 1 | 20 | 16 |
| 4 Security Operations | 28% | 6 | 2 | 30 | 25 |
| 5 Program Management and Oversight | 20% | 1 | 1 | 22 | 18 |

### Labs

| Type | Labs |
|---|---|
| Simulated terminal (6) | nmap reconnaissance; iptables default-deny host firewall; chmod permission audit; grep brute-force investigation; dig and openssl trust checks; ssh and netstat service hardening |
| Firewall / ACL builder (2) | rule order (reorder only); DMZ policy from scratch |
| IAM / RBAC editor (2) | least-privilege policy clean-up; RBAC access review |
| SIEM triage (1) | 40 events, 13 malicious, 4 triage questions |
| Phishing header triage (1) | 5 emails: SPF, DKIM, DMARC, Reply-To and Return-Path mismatch, lookalike domains |
| Quantitative risk (1) | SLE, ALE and control value for 5 risks |

### PBQs

Four drag-and-drop matching, one ordering (incident response), one configuration debugging (wireless controller). Partial credit per item; 80% passes.

### Projects

Hardening a Linux Server; Building a Home-Lab Firewall Policy; Phishing Header Analysis Playbook; Incident Response Tabletop; Risk Register for a Small Business.

### Exam simulator

- Full mode: 90 questions, 90 minutes, no repeats, no feedback until submit, auto-submit at zero. The timer survives a page refresh.
- Custom mode: choose domains and length, optional timer, optional explanation after each answer.
- Review shows why the correct option is right and why each of the other three is wrong.
- "Review what you keep missing" drills questions answered wrong at least half the time.

### Dashboard and progress

Persistent sidebar with exam readiness, domain mastery for all five domains, labs completed, projects built, PBQs passed and study streak. Dashboard adds a next-step card, a weak-domain heatmap over the last 8 attempts, and recent attempts. Backup page exports and imports JSON with field-by-field validation and a confirm step before replacing.

## 3. How it is built

- All grading logic is pure TypeScript under `src/engines/`, separate from React, which is what the unit tests exercise.
- Terminal: tokenizer, pipes, redirects, `sudo`, a file system with permissions, hosts, DNS, listeners and a packet filter. Objectives are checked against the resulting machine state, so more than one correct approach passes.
- Firewall: top-down, first match, implicit deny, shadowed-rule detection.
- IAM: explicit deny beats allow beats implicit deny; graded on access scenarios plus excess permissions.
- Exam: largest-remainder allocation by blueprint weight, seeded shuffle of questions and options.
- Routing uses hash URLs so the same build works as a Render Web Service or Static Site.
- `server.js`: security headers including a Content-Security-Policy, `/healthz`, long caching for fingerprinted assets, 404 for missing files, graceful shutdown.
- `render.yaml`: free web service, build `npm install && npm run build`, start `npm start`, health check `/healthz`, no secrets or add-ons.

File layout is listed in `README.md` under "Project structure".

## 4. Verification performed

| Check | Result |
|---|---|
| `npm run typecheck` | Clean |
| `npm test` | 121 of 121 passed |
| `npm run build` | Succeeded: 658 kB JS (212 kB gzipped), 31 kB CSS |
| Built server `GET /` | 200, HTML |
| Built server `GET /healthz` | 200, `{"status":"ok"}` |
| Built server, missing asset | 404 |
| Test server shutdown | Stopped, port confirmed closed |

What the tests cover:

- Every terminal lab's reference solution is replayed and must complete the lab.
- Firewall and IAM lab reference solutions must pass their own grading; the broken starting states must fail.
- Phishing indicators are derived correctly for each of the 5 emails.
- A 90-question exam has no duplicates across 5 seeds and matches the blueprint split.
- Storage round-trip, rejection of malformed imports, streak logic.
- Content checks: unique ids, valid answer keys, answer positions spread across A to D, minimum counts, no placeholder text.

Checked by hand in a browser (desktop and 375px wide):

- All 13 labs and every page render with no console errors and no horizontal scroll.
- nmap lab completed by typing commands; completion saved and sidebar updated.
- 20-question quiz taken through to the review page and the heatmap.
- Two PBQs submitted and graded.
- Project checklist tick saved.
- Backup import: bad file rejected with reasons, valid file accepted.
- Mobile menu drawer opens with the progress panel.

## 5. Not verified, and known limits

Please weigh these when reviewing.

1. **Question accuracy has not been reviewed by a person.** The 110 questions, 20 briefs and 5 projects were drafted by subagents. Tests confirm structure only, not that every fact and rationale is correct.
2. **Twelve of the 13 labs were not completed by hand in the browser.** Their grading is covered by unit tests and they render, but only the nmap lab was played through in the UI.
3. **Mouse drag-and-drop was not exercised.** The click-to-place and arrow-button paths were. Drag uses standard HTML5 events.
4. **A full 90-minute timed run was not sat.** Timer maths and auto-submit are unit tested; a 20-question untimed quiz was run by hand.
5. **Scaled score is an estimate.** It is a straight line from percent correct to 100 to 900 with 750 as the pass mark. CompTIA does not publish its method. The app states this.
6. **Refresher links all point to one page**, the Professor Messer SY0-701 course index, because individual video addresses could not be verified.
7. **The terminal is a simulation.** Known inaccuracy: `echo -n` still writes a trailing newline when redirected to a file.
8. **Bundle size.** One 658 kB JavaScript file; Vite warns above 500 kB. Works, but code-splitting by route would cut first-load size.
9. **No real browsers beyond the in-app pane were tested** (no Safari, Firefox or physical phone).
10. **Render deployment itself is untested**, by instruction. `render.yaml` follows Render's blueprint format but has not been applied.
11. **Progress is per browser.** Clearing site data erases it unless a backup was exported.

## 6. Issues found and fixed during the build

- `dig` reported NOERROR for names that do not exist; now NXDOMAIN.
- `sed` replacement handling was fragile; rewritten.
- RBAC lab reference solution would have failed its own excess-permission check; three missing access tests added.
- DMZ lab hint said seven rules but listed eight.
- A phishing email on a cousin domain was classified as display-name spoofing; the engine now treats a brand used as a hyphenated word as a lookalike domain.
- Horizontal overflow at phone width on exam setup, exam review and the phishing lab.
- The server returned the app page with status 200 for missing asset files; now 404.

## 7. Suggested review order

1. Read `README.md`.
2. Run the three checks:

```bash
npm install
```

```bash
npm run typecheck && npm test && npm run build
```

```bash
npm start
```

3. Open http://localhost:3000 and try one lab of each type, one PBQ and a 10-question quiz.
4. Spot-check questions in `src/data/questions/d1.ts` to `d5.ts` for accuracy (item 1 above).
5. If satisfied, follow the git and Render steps in `README.md`.

## 8. Not done, by instruction

- No `git init`, commit or push.
- No Render account action or deploy.
- No `.env` files, SSH keys or credentials read or created.
