# GM Lines v2 — iPad-first chess training platform

Vite + React front-end prototype for an advanced personalised chess opening coach.

## Run locally
```bash
npm install
npm run dev
npm run build
```

## Prototype included
- Responsive iPad-first dashboard, sidebar and mobile navigation
- Repertoire, game-analysis, puzzle, drill and progress workspaces
- Chessboard display and answer-selection interaction
- Account-connection UX for Chess.com and Lichess
- Clearly labelled sample metrics and sample repertoire content

## Required before production
This is a front-end prototype. Account buttons, analytics, puzzle content and recommendation cards are not live integrations.

1. Lichess: implement OAuth Authorization Code + PKCE on a backend; store tokens encrypted server-side; request minimum read scopes; import games through the official API.
2. Chess.com: use its public Published-Data API for public profile/game archives by username. This is not equivalent to private-account OAuth. Confirm current access policy and rate limits.
3. Ingestion: store PGN, player colour, time control, result, opening metadata and source IDs; deduplicate imports.
4. Analysis: run Stockfish in a worker/service with configurable depth, multi-PV and time limits; persist evaluations and best lines.
5. Personalisation: classify recurring opening positions and errors; schedule spaced repetition; base recommendations on imported games.
6. Puzzles: integrate a licensed curated source and validate every FEN/solution.
7. Security: add authentication, consent, disconnect/revoke, data export/deletion, rate limits and per-user access controls.

## Defaults
- Rating: 2200+
- Style: aggressive and positional
- Providers: Chess.com and Lichess

Design: graphite/olive palette, lime accent, editorial serif display accents, compact data typography and touch-friendly responsive layouts.
