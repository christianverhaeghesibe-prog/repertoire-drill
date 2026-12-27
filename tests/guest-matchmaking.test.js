import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const matchmaking = read("../supabase/migrations/202612270003_guest_casual_matchmaking.sql");
const onlinePlay = read("../src/OnlinePlay.jsx");
const onlineGame = read("../src/OnlineGame.jsx");
const app = read("../src/main.jsx");
const supabaseConfig = read("../supabase/config.toml");
const workflow = read("../.github/workflows/firebase-production.yml");

test("guest authentication is enabled for Casual without opening the normal anon API role", () => {
  assert.match(supabaseConfig, /enable_anonymous_sign_ins\s*=\s*true/);
  assert.match(workflow, /external_anonymous_users_enabled/);
  assert.match(onlinePlay, /signInAnonymously/);
});

test("Casual and Ranked matchmaking are separate queue types", () => {
  assert.match(matchmaking, /q\.is_ranked\s*=\s*p_is_ranked/);
  assert.match(matchmaking, /rating between 100 and 5000/);
  assert.match(matchmaking, /is_ranked\s*=\s*excluded\.is_ranked/);
  assert.match(onlinePlay, /p_is_ranked:initialView==="ranked"/);
  assert.match(onlinePlay, /onStart=\{quickMatch\}/);
});

test("anonymous users can only enter Casual matchmaking", () => {
  assert.match(matchmaking, /v_is_anonymous\s+or\s+not public\.social_is_workspace_member\(\)/);
  assert.match(matchmaking, /elsif not v_is_anonymous and not public\.social_is_workspace_member\(\)/);
  assert.match(onlinePlay, /initialView==="ranked"&&isGuest/);
  assert.ok(app.includes('if(authSession.user.is_anonymous){setAuthMessage("");return'));
});

test("production migration creates the rating prerequisites before using them", () => {
  assert.match(matchmaking, /create table if not exists public\.online_ratings/);
  assert.match(matchmaking, /create table if not exists public\.online_rating_history/);
  assert.match(matchmaking, /add column if not exists initial_ms integer/);
  assert.match(matchmaking, /create trigger challenge_room_apply_ratings/);
});

test("Casual games are not rated and anonymous guests cannot read ranked ratings", () => {
  assert.match(matchmaking, /or not coalesce\(new\.is_ranked,true\)/);
  assert.match(matchmaking, /using\(coalesce\(\(auth\.jwt\(\)->>'is_anonymous'\)::boolean,false\)=false\)/);
  assert.match(onlineGame, /user\?\.is_anonymous/);
});

test("Casual and Ranked matches show the animated crossed-swords intro once per game", () => {
  const styles = read("../src/styles.css");
  assert.match(onlineGame, /setShowVersusIntro\(true\)/);
  assert.match(onlineGame, /zh-versus-clash/);
  assert.match(onlineGame, /aria-label="Game starting"/);
  assert.match(styles, /@keyframes zh-sword-left/);
  assert.match(styles, /@keyframes zh-sword-right/);
  assert.match(styles, /@keyframes zh-versus-impact/);
  assert.match(styles, /prefers-reduced-motion:reduce/);
});

test("public site remains accessible without login or admin approval", () => {
  assert.doesNotMatch(app, /if\(authSession&&!authorized\)return <div className="mw-auth-screen"/);
  assert.match(app, /Public pages stay accessible to signed-out visitors/);
  assert.match(app, /readyTimer=setTimeout\(\(\)=>\{if\(active\)setAuthReady\(true\)\},4000\)/);
});

test("guest UI does not expose account-only social actions or reporting", () => {
  assert.match(onlinePlay, /activeTab==="players"&&!competitive&&!guest/);
  assert.match(onlinePlay, /activeTab==="new"&&!isGuest/);
  assert.match(onlineGame, /opponentId&&!user\?\.is_anonymous/);
});


test("guest Casual room codes do not depend on pgcrypto random-byte lookup", () => {
  assert.match(matchmaking, /replace\\(gen_random_uuid\\(\\)::text,'-',''\\)/);
  assert.doesNotMatch(matchmaking, /gen_random_bytes\\(/);
});
