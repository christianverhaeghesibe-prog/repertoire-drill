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

## Lichess puzzle and opening data setup

Classic puzzles, tactical themes, Puzzle Rush and opening practice use a server-side Lichess API token with the `puzzle:read` permission. For Firebase Hosting, the token is stored as a **Supabase Edge Function secret**:

1. Create a Lichess API token with only the `puzzle:read` permission.
2. In the Supabase dashboard for this project, open **Edge Functions → Secrets**.
3. Add a secret named `LICHESS_API_TOKEN` and paste the token as its value.
4. Deploy the `lichess-puzzle` and `lichess-opening` Edge Functions from the `supabase/functions` folder.

Never name it `VITE_LICHESS_API_TOKEN`, put it in React code, or commit the value. The public daily puzzle does not need the token; themed puzzles, Rush and Lichess opening statistics do.

## Firebase Hosting (free Spark plan)

The Firebase configuration serves the Vite build from `dist`, keeps the large WebAssembly AI runtime as a normal static asset, and rewrites app routes to `index.html`. Supabase continues to provide accounts, database, storage and the server-side Lichess functions.

1. Create a Firebase project and keep it on the **Spark (no-cost) plan**. Do not enable billing or upgrade to Blaze.
2. In the StackBlitz terminal, install/use the Firebase CLI:
   `npx firebase-tools login`
3. Select your Firebase project (this creates `.firebaserc` locally):
   `npx firebase-tools use --add`
4. Build the site:
   `npm run build`
5. Deploy only the website:
   `npx firebase-tools deploy --only hosting`

Deploy the Supabase Edge Functions separately. With the Supabase CLI linked to this existing project, run:

```bash
npx supabase login
npx supabase link --project-ref yfhzcuwzxzwntvvixfaz
npx supabase functions deploy lichess-puzzle
npx supabase functions deploy lichess-opening
npx supabase functions deploy lichess-cloud-eval
```

Set `LICHESS_API_TOKEN` in Supabase **Edge Functions → Secrets** before testing themed puzzles, Rush or opening statistics. The game-review cloud-evaluation proxy does not need that token.

**Keep the existing Vercel deployment until the Firebase site and all three Supabase functions have been tested.** This migration is on a separate Git branch; it does not replace or delete the current deployment.

## Data and privacy

The app uses public Lichess and Chess.com endpoints for supported public chess data. Private account access requires a separate authorisation flow; never put account passwords or private API tokens in frontend code.

User workspace data is synchronised through Supabase when the configured account and database permissions are available. Some features require their matching Supabase migrations to be applied.

## Project status

ZeroHeroChess is actively developed. Feature availability depends on the connected services, database setup and current deployment.
