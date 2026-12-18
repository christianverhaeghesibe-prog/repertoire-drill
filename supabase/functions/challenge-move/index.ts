import {createClient} from "npm:@supabase/supabase-js@2";
import {Chess} from "npm:chess.js@1.4.0";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 const json=(v,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{...cors,"Content-Type":"application/json"}});
 try{
  const auth=req.headers.get("Authorization");if(!auth)return json({error:"Sign in required"},401);
  const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");if(!url||!key)return json({error:"Challenge service is not configured"},503);
  const db=createClient(url,key),{data:{user},error:ue}=await db.auth.getUser(auth.replace(/^Bearer\s+/i,""));if(ue||!user)return json({error:"Invalid session"},401);
  const {room_id,from,to}=await req.json();if(!room_id||!from||!to)return json({error:"Invalid move"},400);
  const {data:r,error}=await db.from("challenge_rooms").select("*").eq("id",room_id).single();if(error||!r)return json({error:"Room not found"},404);
  const side=user.id===r.white_player_id?"w":user.id===r.black_player_id?"b":null;if(!side)return json({error:"Not a room participant"},403);
  if(r.status!=="playing"||side!==r.side_to_move)return json({error:"Game is not active or it is not your turn"},409);
  const now=Date.now(),elapsed=Math.max(0,now-new Date(r.turn_started_at).getTime()),clock=side==="w"?"white_time_ms":"black_time_ms",other=side==="w"?"black_time_ms":"white_time_ms",remaining=Math.max(0,Number(r[clock])-elapsed);
  if(!remaining)return json({error:"Your clock expired"},409);
  const chess=new Chess(r.fen);let move;try{move=chess.move({from,to,promotion:"q"})}catch{return json({error:"Illegal move"},400)}if(!move)return json({error:"Illegal move"},400);
  const update={fen:chess.fen(),moves:[...(r.moves||[]),{from,to,san:move.san,uci:from+to+(move.promotion||"")}],[clock]:remaining+Number(r.increment_ms||0),[other]:Number(r[other]),side_to_move:side==="w"?"b":"w",turn_started_at:new Date(now).toISOString(),updated_at:new Date(now).toISOString()};
  if(chess.isGameOver()){update.status="finished";update.result=chess.isCheckmate()?(side==="w"?"1-0":"0-1"):"1/2-1/2"}
  const {data:next,error:we}=await db.from("challenge_rooms").update(update).eq("id",room_id).eq("updated_at",r.updated_at).select("*").single();
  if(we||!next)return json({error:"Position changed; refresh and retry"},409);return json({room:next});
 }catch(e){return json({error:e?.message||"Unexpected server error"},500)}
});
