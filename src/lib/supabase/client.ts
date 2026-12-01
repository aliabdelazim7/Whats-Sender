import { createClient } from '@supabase/supabase-js';

const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL || 'https://pjgodomfaucbfnryoncn.supabase.co';
const supabasePublishableKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_cXKM6LpKOqtUrEGJEQWdlw_mYbP1Vj6';

export const WORKSPACE_USER_ID = '0a005878-5665-4330-a878-f2279c43cfe4';

export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
