/* ================================================================
   CLOUD SETTINGS (Supabase)
   Paste your values from Supabase → Project Settings → API.
   Leave both empty to run on this device only (no cloud).

   The "anon / publishable" key is meant to be public — it's safe in
   website code ONLY because the database is locked with Row Level
   Security (see supabase-setup.sql) and sign-ups are turned off.
   NEVER put the "service_role" / secret key here.
================================================================ */
const CLOUD = {
  url: 'https://mrgflspnxkzsfhuulltq.supabase.co',   // e.g. 'https://abcdefghijk.supabase.co'
  key: 'sb_publishable_N8XP5VjD_ElBIV9ORzUHDw_Q4uvUs_b',   // e.g. 'sb_publishable_...'  or the long 'eyJ...' anon key
};
