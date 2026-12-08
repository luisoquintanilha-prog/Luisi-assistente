/* Painel de leitura das regras de automação salvas na conta. */
(() => {
  const byId = (id) => document.getElementById(id);
  const rules = {
    afterHours: byId("automation-after-hours"),
    consecutive: byId("automation-consecutive"),
    manual: byId("automation-manual"),
    farewell: byId("automation-farewell")
  };
  if (!rules.afterHours) return;

  function render(snapshot) {
    const automation = snapshot?.settings?.automation || {};
    rules.afterHours.textContent = automation.afterHours === "silent"
      ? "Não responder automaticamente fora do horário."
      : "Responder de forma educada fora do horário.";
    rules.consecutive.textContent = automation.consecutiveMessages === "separate"
      ? "Tratar cada mensagem separadamente."
      : "Agrupar mensagens seguidas na mesma conversa.";
    rules.manual.textContent = automation.manualMode === "continue"
      ? "Manter as respostas automáticas quando você assumir."
      : "Pausar as respostas automáticas quando você assumir.";
    rules.farewell.textContent = automation.farewell === false
      ? "Não enviar mensagem automática de despedida."
      : "Enviar uma mensagem automática de despedida.";
    const feedback = byId("automation-feedback");
    if (feedback) feedback.textContent = "Preferências carregadas da sua conta. Para alterá-las, abra Configurações.";
  }

  async function load() {
    const api = window.luisiUserSettings;
    const supabase = window.luisiSupabase;
    const feedback = byId("automation-feedback");
    if (!api || !supabase) {
      if (feedback) feedback.textContent = "Não foi possível carregar as regras. Atualize a página.";
      return;
    }
    try {
      const { data, error } = await supabase.auth.getUser();
      if (error) throw error;
      if (!data?.user) {
        if (feedback) feedback.textContent = "Entre na sua conta para visualizar suas regras.";
        return;
      }
      const snapshot = await api.load(data.user.id);
      if (snapshot) render(snapshot);
    } catch (error) {
      console.error("Luisi automation panel:", error);
      if (feedback) feedback.textContent = "Não foi possível carregar as regras. Tente atualizar a página.";
    }
  }

  load();
  window.addEventListener("luisi:settings-saved", (event) => render(event.detail));
})();
