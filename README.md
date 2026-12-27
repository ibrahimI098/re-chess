# Re:Chess

**Play Live:** https://ibrahimi098.github.io/re-chess/

A modern chess board-recreation game built with React 19, TypeScript, Vite, Tailwind CSS, `chess.js`, and Three.js (2D & 3D boards) — playable on desktop and mobile.

## Highlights

- **14 Playable Modes:** 240-stage Story Campaign (White & Black = 480 unique stages with Mini-Boss & World Boss milestones and a smooth, monotonic World 1–8 Rival AI curve), Daily Blueprints (3 daily tiers + streak tracking), Quick Play Studio, Zero-to-Chess Academy, Sensei Strategic Coach, Crime Scene Detective (with locked Blindfold mode), 1v1 Sabotage, 1v1 Parallel Race, 2P Co-op (Mentor & Silent Telepathy), 32-Player Royale Cup, Creator Studio & Shelf, Global Leaderboards, Profile & Cloud Sync, and Cosmetics Workshop.
- **10-Second Interactive Onboarding:** Zero-jargon 1-move Home Hub quick-start board (`MiniOnboardingBoard`) that teaches the core loop immediately.
- **Material-Adaptive Audio & 12 Free Atmospheres (Zero Music):** Procedural WebAudio foley adapted to 6 board materials (wood, marble, stone, glass, metal, solid) plus 12 infinite zero-music ambient soundscapes (Rainy Window, Open Meadow, Cozy Fireplace, Quiet Café, Library Study, Ocean Shore, and more).
- **Iconic Chess Styles & 2D/3D Parity:** 21 piece skins (including *Dubrovnik 1950* & *Bauhaus 1923*), 22 board themes (including free *Lichess Classic*), 8 lock-in VFX, and 10 3D environments with live try-before-you-buy preview and WCAG-verified contrast.
- **Mobile-First UX:** Compact single-row header, thumb-friendly 5-tab bottom navigation + slide-up Modes sheet, collapsible Mobile Target Peek bar, and touch-friendly 2D/3D boards.
- **GothamChess-Grade Board Craft:** Chained multi-move **Premoves** (up to 5 ahead with auto-execution), Desktop + Mobile multi-color **Tactical Arrows & Square Marking** (including L-shaped Knight arrows), live `!!` / `✓` / `?!` Move Quality Badges, and interactive **Move Timeline Replay** (`←` / `→` / `Live`).
- **Viral Sharing:** Native mobile Web Share (`navigator.share`), downloadable 720×900 Canvas PNG Score Cards with Accuracy % & `!!` Brilliant Move badges (plus Clean Edition for Club Pass owners), spoiler-free Wordle-style emoji cards, and subpath-safe Ghost Race & Custom Blueprint links.
- **Cross-Platform & Zero-Hack Security:** Offline-first PWA Service Worker (`public/sw.js`), Capacitor config for Google Play Store & Apple App Store (`capacitor.config.ts`), hardened CSP/HSTS headers (`firebase.json`, `public/_headers`), strict `firestore.rules`, and server-authoritative Cloud Functions (`functions/src/index.ts`). See [PUBLISHING.md](./PUBLISHING.md).
- **Verified Quality:** 137 automated Vitest tests across 13 test suites covering engine math, premoves & board marking, anti-cheat & cloud sync, monetization pricing & unit economics, Story difficulty/latency benchmarks, audio synthesis, cosmetics contrast, viral sharing, services, 3D primitives, and full UI flows.

## Getting Started

```bash
npm install
npm run dev
```

## Scripts

- `npm run dev` — Start the Vite dev server (use `npm run dev -- --host` to playtest from a phone on the same Wi-Fi).
- `npm run build` — Type-check (`tsc -b`) and build the production bundle in `dist/`.
- `npm run preview` — Preview the built `dist/` bundle locally.
- `npm test` — Run all 137 Vitest tests (`vitest run`).
- `npm run cap:sync` — Build `dist/` and sync into native Android / iOS Capacitor projects.
- `npm run deploy:rules` / `npm run deploy:functions` — Deploy Firestore security rules and server-authoritative Cloud Functions.

## Deployment

GitHub Actions automatically builds and deploys `dist/` to GitHub Pages on every push to `main` via `.github/workflows/deploy-pages.yml` (`base: './'` in `vite.config.ts`).

## Production & Payments Setup

Re:Chess follows a strict **Fair Play Monetization Pledge**: 100% free to play, zero ads forever, zero subscriptions, zero pay-to-win, and every optional one-time supporter unlock is capped at **≤ $4.99 USD**.

### Fair One-Time Pricing Table

| SKU | Item | One-Time Price | Notes |
| --- | --- | --- | --- |
| `club-pass-lifetime` | **Re:Chess Club — Lifetime Pass** | **$4.99** | Playable 14-day Daily Archive, Unlimited Streak Shields, Custom 32P Royale Hosting, HD No-Watermark PNG Share Cards, 2× Cosmetic Coins, Founding Club Stamp & `CLUB` Badge |
| `cosmetics-vault-lifetime` | **Complete Cosmetics Vault** | **$4.99** (`$2.99` for Club owners) | Permanently unlocks all 21 Piece Skins, 22 Boards, 10 3D Environments, and 8 Lock-In FX (includes up to `$2.00` Style Pack credit) |
| `pack-cozy-cabin` | Cozy Cabin Style Pack | **$1.99** | Dubrovnik 1950 + Maple Board + Gold Spark + Cozy Library + 300 bonus coins |
| `pack-tournament-pro` | Tournament Pro Style Pack | **$1.99** | Ebony Boxwood + Lichess Classic + Emerald Snap + Studio + 300 bonus coins |
| `pack-royal-marble` | Royal Marble Style Pack | **$2.49** | Marble Onyx + Marble Tournament + Prism Burst + Ocean Pavilion + 400 bonus coins |
| `pack-midnight-neon` | Midnight Neon Style Pack | **$2.49** | Neon Pieces + Midnight Neon + Cyber Pulse + Neon City + 400 bonus coins |

### Hosted Checkout Environment Variables (Paddle / Lemon Squeezy)

When no checkout URLs are set, the Workshop runs in transparent **Local Preview Mode** so every Club & Vault perk can be tested end-to-end without real charges. To enable live one-time checkout via Paddle or Lemon Squeezy, set these build-time Vite environment variables (e.g., in `.env.production` or GitHub Actions repository secrets):

```bash
VITE_CHECKOUT_URL_CLUB_PASS=https://your-store.lemonsqueezy.com/checkout/buy/...
VITE_CHECKOUT_URL_COSMETICS_VAULT=https://your-store.lemonsqueezy.com/checkout/buy/...
VITE_CHECKOUT_URL_PACK_COZY_CABIN=https://your-store.lemonsqueezy.com/checkout/buy/...
VITE_CHECKOUT_URL_PACK_TOURNAMENT_PRO=https://your-store.lemonsqueezy.com/checkout/buy/...
VITE_CHECKOUT_URL_PACK_ROYAL_MARBLE=https://your-store.lemonsqueezy.com/checkout/buy/...
VITE_CHECKOUT_URL_PACK_MIDNIGHT_NEON=https://your-store.lemonsqueezy.com/checkout/buy/...
```

1. **Checkout UID Binding:** `monetizationService.ts` automatically appends `?checkout[custom][uid]=<playerUid>` to configured HTTPS checkout URLs so webhook handlers know which player to credit.
2. **Server-Side Entitlements:** Deploy the Firestore rules snippet from **Profile & Cloud** (which blocks client-side writes to `users/{userId}.entitlements`) and configure your Paddle or Lemon Squeezy webhook Cloud Function to write verified entitlements to `users/{userId}.entitlements`.
3. **Production Build & Deploy:** Run `npm run build` and deploy `dist/` to GitHub Pages, Cloudflare Pages, Vercel, or Netlify. The included `public/manifest.webmanifest` and `public/icon.svg` enable one-tap PWA installation on iOS, Android, and desktop.

## Project Structure

- `src/modes/` — All 14 game, competitive, social, and workshop mode views
- `src/components/` — Reusable UI, 2D board, `board3d/` Three.js renderer, `AudioMoodDrawer`, `MiniOnboardingBoard`, and `DualBoardArena`
- `src/engine/` — Blueprint generation, Rival AI & hint engine, scoring, feasibility, Story Mode briefings, and Sensei diagnostics
- `src/audio/` — Material-adaptive procedural WebAudio foley (`soundEffects.ts`) and 12 natural ambient soundscapes (`ambientSoundscapes.ts`)
- `src/data/realChessLibrary.ts` — Curated real-world chess openings and historical master games
- `src/config/` — Cosmetics catalogue, piece skins, board themes, rarity, surfaces, and 6 UI palettes
- `src/utils/` — Subpath-safe challenge/blueprint URLs (`challengeUrl.ts`), PNG & Wordle share cards (`shareCardGenerator.ts`), contrast, and celebration FX
- `src/services/` — Cloud sync, Firebase client, Elo ownership verification, and multiplayer rooms
- `src/store/` — Profile state persistence (`useProfileStore.ts`)
