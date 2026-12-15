import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Секретный ключ живёт только на сервере. Не добавлять к нему NEXT_PUBLIC_.
let client: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  client ??= createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}

export const REVIEW_PHOTOS_BUCKET = "review-photos";
