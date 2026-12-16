import { createClient } from "@supabase/supabase-js";

const supabaseUrl = "https://yfhzcuwzxzwntvvixfaz.supabase.co";
const supabasePublishableKey = "sb_publishable_CLKVYlelV2WSgIl583qieQ_kpsRntxO";

export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});
