import { createClient } from "@supabase/supabase-js";
import { config } from "../config.js";

let cached = null;

export function getSupabaseClient() {
  if (cached) {
    return cached;
  }

  if (!config.supabase.url || !config.supabase.anonKey) {
    return null;
  }

  cached = createClient(config.supabase.url, config.supabase.anonKey, {
    auth: {
      persistSession: false
    }
  });

  return cached;
}

export function getSupabaseAdminClient() {
  if (!config.supabase.url || !config.supabase.serviceRoleKey) {
    return null;
  }

  return createClient(config.supabase.url, config.supabase.serviceRoleKey, {
    auth: {
      persistSession: false
    }
  });
}
