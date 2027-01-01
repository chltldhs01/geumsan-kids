import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

/**
 * 환경변수가 없어도 앱은 그대로 동작한다(연결 대기 모드).
 * 값이 모두 들어 있을 때만 Supabase 클라이언트를 만든다.
 */
export const isSupabaseConfigured = /^https?:\/\/\S+/.test(url) && anonKey.length >= 20;

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null;
