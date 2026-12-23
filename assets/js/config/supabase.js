
(function () {
  const SUPABASE_URL = "https://ojqglfcamvelfricxwyg.supabase.co";
  const SUPABASE_ANON_KEY = "sb_publishable_eo42lGmz_47QexZBj3AtWg_WkF4dP62";

  function isConfigured() {
    return (
      Boolean(SUPABASE_URL) &&
      Boolean(SUPABASE_ANON_KEY) &&
      !SUPABASE_URL.includes("YOUR_SUPABASE") &&
      !SUPABASE_ANON_KEY.includes("YOUR_SUPABASE") &&
      SUPABASE_URL.startsWith("https://")
    );
  }

  let client = null;
  let configError = null;

  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    configError =
      "Supabase JS library failed to load. Check your internet connection or CDN script tag.";
  } else if (!isConfigured()) {
    configError =
      "Supabase is not configured yet. Add your Project URL and Publishable/Anon key in assets/js/supabase.js.";
  } else {
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }

  window.BattleXtremeSupabase = {
    client: client,
    isConfigured: isConfigured(),
    configError: configError,
  };
})();
