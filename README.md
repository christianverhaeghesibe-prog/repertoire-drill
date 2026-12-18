# ZeroHeroChess

**Your all-in-one chess hub. Play. Train. Analyse. Compete. Connect.**

ZeroHeroChess brings the main parts of a chess player's journey together in one responsive workspace.

## What you can do

- **Play:** challenge other players in live Bullet, Blitz and Rapid games.
- **Train:** practise opening repertoires, tactics, puzzles, endgames and middlegame plans.
- **Analyse:** review imported Chess.com and Lichess games and revisit critical positions.
- **Explore:** study openings with Lichess master-game data.
- **Compete:** organise private tournaments and follow live chess broadcasts.
- **Connect:** find friends, send messages, issue challenges and manage your social connections.
- **Improve:** use Coach recommendations, progress tracking, milestones and a training calendar.

## Run locally

```bash
npm install
npm run dev
```

Create a production build with `npm run build`.

## Data and privacy

The app uses public Lichess and Chess.com endpoints for supported public chess data. Private account access requires a separate authorisation flow; never put account passwords or private API tokens in frontend code.

User workspace data is synchronised through Supabase when the configured account and database permissions are available. Some features require their matching Supabase migrations to be applied.

## Project status

ZeroHeroChess is actively developed. Feature availability depends on the connected services, database setup and current deployment.
