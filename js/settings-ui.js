/* Interface das preferências pessoais e de comportamento do Luisi. */
(() => {
  const byId = (id) => document.getElementById(id);
  const form = byId("settings-form");
  if (!form) return;

  const feedback = byId("user-settings-feedback");
  const saveButton = byId("settings-save");
  const displayName = byId("settings-display-name");
  const afterHours = byId("settings-after-hours");
  const consecutive = byId("settings-consecutive");
  const manualMode = byId("settings-manual-mode");
  const farewell = byId("settings-farewell");

  function showFeedback(message, isError = false) {
    if (!feedback) return;
    feedback.textContent = message;
    feedback.dataset.state = isError ? "error" : "success";
  }

  function applySnapshot(snapshot) {
    const settings = snapshot?.settings || {};
    const profile = settings.profile || {};
    const automation = settings.automation || {};

    displayName.value = profile.displayName || "";
    const greeting = document.getElementById("dashboard-greeting");
    if (greeting) greeting.textContent = profile.displayName ? `Olá, ${profile.displayName}! Aqui está o resumo das suas conversas.` : "Olá! Aqui está o resumo das suas conversas.";
    afterHours.value = automation.afterHours || "polite";
    consecutive.value = automation.consecutiveMessages || "append";
    manualMode.value = automation.manualMode || "pause";
    farewell.value = automation.farewell === false ? "false" : "true";
  }

  async function loadSettings() {
    const api = window.luisiUserSettings;
    const supabase = window.luisiSupabase;
    if (!api || !supabase) {
      showFeedback("Não foi possível iniciar as configurações. Atualize a página.", true);
      return;
    }

    try {
      const { data, error } = await supabase.auth.getUser();
      if (error) throw error;
      if (!data?.user) {
        showFeedback("Entre na sua conta para carregar suas preferências.", true);
        return;
      }
      const snapshot = await api.load(data.user.id);
      if (snapshot) applySnapshot(snapshot);
    } catch (error) {
      console.error("Luisi settings UI load:", error);
      showFeedback("Não foi possível carregar suas preferências. Tente novamente.", true);
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!window.luisiUserSettings) {
      showFeedback("O serviço de configurações não está disponível.", true);
      return;
    }

    const name = displayName.value.trim();
    if (name.length > 40) {
      showFeedback("O nome deve ter no máximo 40 caracteres.", true);
      displayName.focus();
      return;
    }

    const previous = window.luisiUserSettings.getSnapshot()?.settings || {};
    const patch = {
      profile: {
        ...(previous.profile || {}),
        displayName: name
      },
      automation: {
        ...(previous.automation || {}),
        afterHours: afterHours.value,
        consecutiveMessages: consecutive.value,
        manualMode: manualMode.value,
        farewell: farewell.value === "true"
      }
    };

    saveButton.disabled = true;
    saveButton.textContent = "Salvando...";
    showFeedback("Salvando suas preferências...");
    try {
      const saved = await window.luisiUserSettings.save(patch);
      applySnapshot(saved);
      window.dispatchEvent(new CustomEvent("luisi:settings-saved", { detail: saved }));
      showFeedback("Preferências salvas na sua conta.");
    } catch (error) {
      console.error("Luisi settings UI save:", error);
      showFeedback("Não foi possível salvar. Confira sua conexão e tente novamente.", true);
    } finally {
      saveButton.disabled = false;
      saveButton.textContent = "Salvar preferências";
    }
  });

  loadSettings();
})();
