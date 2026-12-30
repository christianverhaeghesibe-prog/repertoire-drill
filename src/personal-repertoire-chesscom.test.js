import test from "node:test";
import assert from "node:assert/strict";
import { buildChessComPersonalRepertoire, getSavedChessComPersonalRepertoireIds, getSavedChessComPersonalRepertoireLines } from "./personal-repertoire.js";
const whiteWin=`[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.12.01"]
[White "myplayer"]
[Black "opponent"]
[Result "1-0"]
[ECO "C50"]
[Opening "Italian Game"]
[Variation "Giuoco Piano"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d3 d6 1-0`;
const blackLoss=`[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.12.02"]
[White "opponent"]
[Black "myplayer"]
[Result "1-0"]
[ECO "C50"]
[Opening "Italian Game"]
[Variation "Giuoco Piano"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d3 d6 1-0`;
test("builds separate White and Black lines from imported Chess.com games",()=>{
 const result=buildChessComPersonalRepertoire([{source:"Chess.com",pgn:whiteWin,userColor:"white",outcome:"win",timestamp:2},{source:"Chess.com",pgn:blackLoss,userColor:"black",outcome:"loss",timestamp:1}],"myplayer");
 assert.equal(result.analysedGames,2);assert.equal(result.openingCount,2);
 assert.deepEqual(result.recommendations.map(item=>item.side).sort(),["Black","White"]);
 assert.ok(result.recommendations.every(item=>item.moves.includes("1. e4 e5")));
});
test("ignores non-Chess.com games and malformed PGNs",()=>{
 const result=buildChessComPersonalRepertoire([{source:"Lichess",pgn:whiteWin,userColor:"white"},{source:"Chess.com",pgn:"not a PGN",userColor:"white"}],"myplayer");
 assert.equal(result.analysedGames,0);assert.deepEqual(result.recommendations,[]);
});
test("excludes lines already saved in the repertoire",()=>{
 const games=[{source:"Chess.com",pgn:whiteWin,userColor:"white",outcome:"win"}];
 const first=buildChessComPersonalRepertoire(games,"myplayer"),id=first.recommendations[0].id;
 const second=buildChessComPersonalRepertoire(games,"myplayer",["library-"+id]);
 assert.equal(second.recommendations.length,0);
});

test("keeps different continuations in the same opening as separate addable lines",()=>{
 const secondLine=whiteWin.replace("5. d3 d6","5. d3 a6");
 const result=buildChessComPersonalRepertoire([
  {source:"Chess.com",pgn:whiteWin,userColor:"white",outcome:"win"},
  {source:"Chess.com",pgn:secondLine,userColor:"white",outcome:"loss"},
 ],"myplayer");
 assert.equal(result.recommendations.length,2);
 assert.notEqual(result.recommendations[0].id,result.recommendations[1].id);
});


test("normalizes saved Chess.com line IDs for visible added-state checks",()=>{
 const ids=getSavedChessComPersonalRepertoireIds([{id:"library-chesscom-personal-italian-abc"},{id:"other-opening"},{id:"chesscom-personal-sicilian-def"}]);
 assert.equal(ids.has("chesscom-personal-italian-abc"),true);
 assert.equal(ids.has("chesscom-personal-sicilian-def"),true);
 assert.equal(ids.has("other-opening"),false);
});

test("collects only saved playable Chess.com lines and respects the selected side",()=>{
 const repertoire=[
  {id:"library-chesscom-personal-italian-white",colour:"White",moves:whiteWin},
  {id:"library-chesscom-personal-italian-black",colour:"Black",moves:blackLoss},
  {id:"library-other-opening",colour:"White",moves:whiteWin},
  {id:"library-chesscom-personal-empty",colour:"White",moves:""},
 ];
 assert.deepEqual(getSavedChessComPersonalRepertoireLines(repertoire).map(item=>item.id),[
  "library-chesscom-personal-italian-white",
  "library-chesscom-personal-italian-black",
 ]);
 assert.deepEqual(getSavedChessComPersonalRepertoireLines(repertoire,"White").map(item=>item.id),[
  "library-chesscom-personal-italian-white",
 ]);
});
