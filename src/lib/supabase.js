import { createClient } from "@supabase/supabase-js";

export const supabaseUrl = "https://yfhzcuwzxzwntvvixfaz.supabase.co";
export const supabasePublishableKey = "sb_publishable_CLKVYlelV2WSgIl583qieQ_kpsRntxO";

export const supabaseFunctionHeaders = {
  apikey: supabasePublishableKey,
  Authorization: `Bearer ${supabasePublishableKey}`,
};

export function supabaseFunctionUrl(name, query = "") {
  const suffix = query instanceof URLSearchParams ? query.toString() : String(query || "").replace(/^\?/, "");
  // Keep the existing local Vite puzzle proxy for StackBlitz development.
  // Firebase production uses the protected-token Supabase Edge Function.
  const base = import.meta.env.DEV && name === "lichess-puzzle"
    ? `/api/${name}`
    : `${supabaseUrl}/functions/v1/${name}`;
  return suffix ? `${base}?${suffix}` : base;
}

export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});
