/* Cliente público do Supabase para o frontend do Luisi.
   A chave publishable pode ficar no navegador; nunca coloque service_role aqui. */
(() => {
  if (!window.supabase?.createClient) {
    console.error("Luisi: biblioteca Supabase não foi carregada.");
    return;
  }

  const SUPABASE_URL = "https://hjdnsfhtqilpeiddzcsa.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_DbALbQq6S5VLqNKj3yVU3g_idEPz03L";

  window.luisiSupabase = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true
      }
    }
  );
})();
