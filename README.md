# GM Lines

A responsive, iPad-friendly chess training workspace built with React, Vite and chess.js.

## Current features

- Personal opening repertoire stored in this browser.
- Add opening lines and notes, delete entries, import PGN files, and practise saved lines interactively.
- Lichess daily puzzle with a playable board and move validation against the published solution.
- Lichess masters opening explorer using classical over-the-board master-game statistics for the current board position.
- Import up to 50 recent public games from a Lichess username.
- Local progress counters for puzzle solves, repertoire lines and imported games.
- Responsive layout for desktop, tablet and mobile.

## Run locally

```bash
npm install
npm run dev
```

Create a production build with `npm run build`.

## Data and privacy

The app uses Lichess public endpoints for daily puzzles, the opening explorer and public game exports. The daily puzzle, public game import and masters opening explorer use public endpoints and do not require a Lichess API token. Personal repertoire, imported game list and puzzle count are saved in the browser's local storage.

No Lichess access token should be placed in frontend source code or committed to this repository. Private account features would require a server-side API route and a secret stored in Vercel environment variables.

## Current limitations

- Chess.com account integration is not implemented.
- Lichess private-account authorisation is not implemented.
- Engine analysis, cloud synchronisation, spaced-repetition scheduling and opening-tree drill mode are not implemented yet.
- Opening explorer statistics depend on Lichess service availability and its dataset.
