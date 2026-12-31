import { Chess } from "chess.js";

const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

function applyUci(chess, uci) {
  if (typeof uci !== "string" || !UCI.test(uci)) throw new Error("Invalid UCI move.");
  const move = chess.move({
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    ...(uci[4] ? { promotion: uci[4] } : {}),
  });
  if (!move || move.from + move.to + (move.promotion || "") !== uci) {
    throw new Error("Illegal UCI move.");
  }
  return move;
}

/** Strict material-only endgame classifier; ignores unreliable upstream labels. */
export function classifyEndgameMaterial(fen) {
  let board;
  try { board = new Chess(fen).board(); } catch { return []; }
  const c = { w: { k: 0, q: 0, r: 0, b: 0, n: 0, p: 0 }, b: { k: 0, q: 0, r: 0, b: 0, n: 0, p: 0 } };
  const bishops = { w: [], b: [] };
  for (let rank = 0; rank < 8; rank += 1) for (let file = 0; file < 8; file += 1) {
    const piece = board[rank][file];
    if (!piece) continue;
    c[piece.color][piece.type] += 1;
    if (piece.type === "b") bishops[piece.color].push((rank + file) % 2);
  }
  if (c.w.k !== 1 || c.b.k !== 1) return [];
  const total = (t) => c.w[t] + c.b[t];
  const noQueens = total("q") === 0;
  const noRooks = total("r") === 0;
  const noBishops = total("b") === 0;
  const noKnights = total("n") === 0;
  const result = [];
  if (noQueens && noBishops && noKnights && c.w.r > 0 && c.b.r > 0) result.push("rookEndgame");
  if (noQueens && noRooks && noBishops && noKnights && total("p") > 0) result.push("pawnEndgame");
  if (noQueens && noRooks && noKnights && c.w.b > 0 && c.b.b > 0) result.push("bishopEndgame");
  if (noQueens && noRooks && noBishops && c.w.n > 0 && c.b.n > 0) result.push("knightEndgame");
  if (noRooks && noBishops && noKnights && c.w.q > 0 && c.b.q > 0) result.push("queenEndgame");
  if (noBishops && noKnights && c.w.q > 0 && c.b.q > 0 && c.w.r > 0 && c.b.r > 0) result.push("queenRookEndgame");
  if (noQueens && total("r") + total("b") + total("n") <= 4) result.push("endgame");
  if (noQueens && noRooks && noKnights && bishops.w.length && bishops.b.length) {
    const whiteSquares = new Set(bishops.w);
    const blackSquares = new Set(bishops.b);
    // A strict same/opposite-colour label is only valid when every bishop
    // belonging to each side occupies one square colour.
    if (whiteSquares.size === 1 && blackSquares.size === 1) {
      result.push(bishops.w[0] === bishops.b[0] ? "sameBishops" : "oppositeBishops");
    }
  }
  return result;
}

/** Convert an official Lichess CSV row into a fully verified playable record. */
export function validateLichessCsvPuzzle(row) {
  const [id, sourceFen, movesText, ratingText, deviationText, popularityText, playsText, themesText, gameUrl, openingTagsText, dailyDate] = row;
  if (!id || !sourceFen || !movesText) throw new Error("Missing required puzzle fields.");
  const rating = Number(ratingText);
  if (!Number.isInteger(rating) || rating <= 0 || rating > 4000) throw new Error("Invalid puzzle rating.");
  const moves = String(movesText).trim().split(/\s+/).filter(Boolean);
  if (moves.length < 2) throw new Error("Puzzle has no setup move and solution.");
  const setup = new Chess(sourceFen);
  applyUci(setup, moves[0]);
  const positionFen = setup.fen();
  const solution = moves.slice(1);
  const verifier = new Chess(positionFen);
  for (const move of solution) applyUci(verifier, move);
  if (!verifier.isCheckmate() && verifier.isDraw() && solution.length < 2) {
    throw new Error("Puzzle line is incomplete.");
  }
  const themes = String(themesText || "").split(/\s+/).filter(Boolean);
  const endgameTypes = classifyEndgameMaterial(positionFen);
  const sideToMove = positionFen.split(" ")[1];
  if (!["w", "b"].includes(sideToMove)) throw new Error("Invalid side to move.");
  return {
    id: String(id), fen: positionFen, side_to_move: sideToMove, solution,
    rating, rating_deviation: Math.max(0, Number(deviationText) || 0),
    popularity: Number(popularityText) || 0, nb_plays: Number(playsText) || 0,
    themes, endgame_types: endgameTypes, game_url: gameUrl || null,
    opening_tags: String(openingTagsText || "").split(/\s+/).filter(Boolean),
    daily_date: dailyDate || null,
  };
}

export function matchesEndgameMaterial(puzzle, theme) {
  const types = Array.isArray(puzzle?.endgame_types) ? puzzle.endgame_types : classifyEndgameMaterial(puzzle?.fen);
  return types.includes(theme);
}
