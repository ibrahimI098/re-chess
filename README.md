# Re:Chess

**Play Live:** https://ibrahimi098.github.io/re-chess/

A modern chess board-recreation game built with React 19, TypeScript, Vite, Tailwind CSS, `chess.js`, and Three.js (2D & 3D boards) — playable on desktop and mobile.

## Highlights

- **14 Playable Modes:** 240-stage Story Campaign (White & Black = 480 unique stages with Mini-Boss & World Boss milestones and a smooth, monotonic World 1–8 Rival AI curve), Daily Blueprints (3 daily tiers + streak tracking), Quick Play Studio, Zero-to-Chess Academy, Sensei Strategic Coach, Crime Scene Detective (with locked Blindfold mode), 1v1 Sabotage, 1v1 Parallel Race, 2P Co-op (Mentor & Silent Telepathy), 32-Player Royale Cup, Creator Studio & Shelf, Global Leaderboards, Profile & Cloud Sync, and Cosmetics Workshop.
- **10-Second Interactive Onboarding:** Zero-jargon 1-move Home Hub quick-start board (`MiniOnboardingBoard`) that teaches the core loop immediately.
- **Material-Adaptive Audio & 12 Free Atmospheres (Zero Music):** Procedural WebAudio foley adapted to 6 board materials (wood, marble, stone, glass, metal, solid) plus 12 infinite zero-music ambient soundscapes (Rainy Window, Open Meadow, Cozy Fireplace, Quiet Café, Library Study, Ocean Shore, and more).
- **Iconic Chess Styles & 2D/3D Parity:** 21 piece skins (including *Dubrovnik 1950* & *Bauhaus 1923*), 22 board themes (including free *Lichess Classic*), 8 lock-in VFX, and 10 3D environments with live try-before-you-buy preview and WCAG-verified contrast.
- **Mobile-First UX:** Compact single-row header, thumb-friendly 5-tab bottom navigation + slide-up Modes sheet, collapsible Mobile Target Peek bar, and touch-friendly 2D/3D boards.
- **Viral Sharing:** Native mobile Web Share (`navigator.share`), downloadable 720×900 Canvas PNG Score Cards, spoiler-free Wordle-style emoji cards, and subpath-safe Ghost Race & Custom Blueprint links.
- **Verified Quality:** 94 automated Vitest tests across 9 test suites covering engine math, Story difficulty/latency benchmarks, audio synthesis, cosmetics contrast, viral sharing, services, 3D primitives, and full UI flows.

## Getting Started

```bash
npm install
npm run dev
```

## Scripts

- `npm run dev` — Start the Vite dev server (use `npm run dev -- --host` to playtest from a phone on the same Wi-Fi).
- `npm run build` — Type-check (`tsc -b`) and build the production bundle in `dist/`.
- `npm run preview` — Preview the built `dist/` bundle locally.
- `npm test` — Run all 94 Vitest tests (`vitest run`).

## Deployment

GitHub Actions automatically builds and deploys `dist/` to GitHub Pages on every push to `main` via `.github/workflows/deploy-pages.yml` (`base: './'` in `vite.config.ts`).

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
