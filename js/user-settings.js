/* Persistência das preferências pessoais do Luisi.
   A tabela user_settings já existe; este módulo não altera o schema. */
(() => {
  const supabase = window.luisiSupabase;
  const feedback = () => document.querySelector("#user-settings-feedback");
  let activeUserId = null;
  let currentRow = null;
  let loadPromise = null;

  function setFeedback(message, isError = false) {
    const element = feedback();
    if (!element) return;
    element.textContent = message;
    element.dataset.state = isError ? "error" : "success";
  }

  function detectedTimezone() {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo";
    } catch {
      return "America/Sao_Paulo";
    }
  }

  async function fetchOwnRow(userId) {
    const { data, error } = await supabase
      .from("user_settings")
      .select("user_id, timezone, settings, updated_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  async function loadForUser(expectedUserId) {
    if (!supabase || !expectedUserId) return null;
    if (loadPromise) return loadPromise;

    loadPromise = (async () => {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const user = authData?.user;
      if (!user || user.id !== expectedUserId) return null;

      let row = await fetchOwnRow(user.id);
      if (!row) {
        const { data: inserted, error: insertError } = await supabase
          .from("user_settings")
          .insert({
            user_id: user.id,
            timezone: detectedTimezone(),
            settings: {}
          })
          .select("user_id, timezone, settings, updated_at")
          .single();

        if (insertError) {
          // Outra aba pode ter criado o registro entre a consulta e o INSERT.
          if (insertError.code !== "23505") throw insertError;
          row = await fetchOwnRow(user.id);
          if (!row) throw insertError;
        } else {
          row = inserted;
        }
      }

      // Evita que uma resposta atrasada de uma sessão anterior contamine o estado atual.
      const { data: latestAuth, error: latestAuthError } = await supabase.auth.getUser();
      if (latestAuthError) throw latestAuthError;
      if (latestAuth?.user?.id !== user.id) return null;

      activeUserId = user.id;
      currentRow = {
        user_id: row.user_id,
        timezone: row.timezone || "America/Sao_Paulo",
        settings: row.settings && typeof row.settings === "object" && !Array.isArray(row.settings)
          ? row.settings
          : {},
        updated_at: row.updated_at
      };
      setFeedback("Suas configurações estão sincronizadas com sua conta.");
      return getSnapshot();
    })();

    try {
      return await loadPromise;
    } catch (error) {
      console.error("Luisi user settings load:", error);
      setFeedback("Não foi possível carregar suas configurações. Tente atualizar a página.", true);
      throw error;
    } finally {
      loadPromise = null;
    }
  }

  function getSnapshot() {
    if (!currentRow) return null;
    return {
      user_id: currentRow.user_id,
      timezone: currentRow.timezone,
      settings: { ...currentRow.settings },
      updated_at: currentRow.updated_at
    };
  }

  async function saveSettings(patch) {
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
      throw new TypeError("As configurações devem ser enviadas como um objeto.");
    }

    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError) throw authError;
    const user = authData?.user;
    if (!user) throw new Error("É necessário entrar na sua conta para salvar configurações.");

    if (!currentRow || activeUserId !== user.id) {
      await loadForUser(user.id);
    }
    if (!currentRow || activeUserId !== user.id) {
      throw new Error("Não foi possível identificar as configurações desta conta.");
    }

    const nextSettings = { ...currentRow.settings, ...patch };
    const { data, error } = await supabase
      .from("user_settings")
      .update({ settings: nextSettings })
      .eq("user_id", user.id)
      .select("user_id, timezone, settings, updated_at")
      .single();
    if (error) throw error;

    currentRow = {
      user_id: data.user_id,
      timezone: data.timezone || currentRow.timezone,
      settings: data.settings && typeof data.settings === "object" && !Array.isArray(data.settings)
        ? data.settings
        : nextSettings,
      updated_at: data.updated_at
    };
    setFeedback("Alterações salvas na sua conta.");
    return getSnapshot();
  }

  if (!supabase) {
    setFeedback("O serviço de configurações não foi inicializado.", true);
    return;
  }

  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
      activeUserId = null;
      currentRow = null;
      loadPromise = null;
      setFeedback("Entre na sua conta para carregar suas configurações.");
      return;
    }

    if (session?.user && ["INITIAL_SESSION", "SIGNED_IN"].includes(event)) {
      queueMicrotask(() => {
        loadForUser(session.user.id).catch(() => {
          // O erro já é apresentado no estado acessível da tela.
        });
      });
    }
  });

  window.luisiUserSettings = {
    load: loadForUser,
    save: saveSettings,
    getSnapshot
  };
})();
