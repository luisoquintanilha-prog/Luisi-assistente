/* Autenticação privada do Luisi com Supabase Auth. */
(() => {
  const supabase = window.luisiSupabase;
  const authScreen = document.querySelector("#auth-screen");
  const dashboard = document.querySelector("#dashboard-shell");
  const form = document.querySelector("#login-form");
  const emailInput = document.querySelector("#login-email");
  const passwordInput = document.querySelector("#login-password");
  const submitButton = document.querySelector("#login-submit");
  const errorMessage = document.querySelector("#login-error");
  const logoutButton = document.querySelector("#logout-button");
  const profileEmail = document.querySelector("#profile-email");

  if (!supabase || !authScreen || !dashboard || !form) {
    console.error("Luisi: não foi possível iniciar a autenticação.");
    if (errorMessage) {
      errorMessage.hidden = false;
      errorMessage.textContent = "Não foi possível carregar o sistema de acesso. Atualize a página.";
    }
    return;
  }

  function showLogin(message = "") {
    dashboard.hidden = true;
    authScreen.hidden = false;
    if (message) setError(message);
  }

  function showDashboard(user) {
    authScreen.hidden = true;
    dashboard.hidden = false;
    if (profileEmail && user?.email) profileEmail.textContent = user.email;
  }

  function setError(message) {
    errorMessage.textContent = message;
    errorMessage.hidden = !message;
  }

  function friendlyAuthError(error) {
    const code = error?.code || "";
    const message = (error?.message || "").toLowerCase();

    if (code === "invalid_credentials" || message.includes("invalid login credentials")) {
      return "E-mail ou senha incorretos. Confira os dados e tente novamente.";
    }
    if (code === "email_not_confirmed" || message.includes("email not confirmed")) {
      return "Este e-mail ainda não foi confirmado. Verifique sua caixa de entrada.";
    }
    if (code === "too_many_requests" || message.includes("rate limit")) {
      return "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.";
    }
    if (message.includes("fetch") || message.includes("network")) {
      return "Não foi possível conectar ao servidor. Verifique sua internet e tente novamente.";
    }
    return "Não foi possível entrar. Confira seus dados e tente novamente.";
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    setError("");

    const email = emailInput.value.trim();
    const password = passwordInput.value;
    if (!email || !password) {
      setError("Informe seu e-mail e sua senha para continuar.");
      return;
    }

    submitButton.disabled = true;
    submitButton.textContent = "Entrando...";
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (!data.session || !data.user) {
        throw new Error("A autenticação não retornou uma sessão válida.");
      }
      passwordInput.value = "";
      showDashboard(data.user);
    } catch (error) {
      console.error("Luisi Auth:", error);
      setError(friendlyAuthError(error));
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = "Entrar no Luisi";
    }
  });

  logoutButton?.addEventListener("click", async () => {
    logoutButton.disabled = true;
    logoutButton.textContent = "Saindo...";
    try {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
      showLogin();
      passwordInput.value = "";
      form.reset();
      emailInput.focus();
    } catch (error) {
      console.error("Luisi signOut:", error);
      setError("Não foi possível encerrar a sessão agora. Tente novamente.");
    } finally {
      logoutButton.disabled = false;
      logoutButton.textContent = "Sair";
    }
  });

  // A validação inicial confirma o usuário no Auth antes de liberar o painel.
  async function initializeSession() {
    showLogin();
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;

      if (!data.session) {
        showLogin();
        return;
      }

      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) {
        await supabase.auth.signOut({ scope: "local" });
        showLogin("Sua sessão expirou. Entre novamente para continuar.");
        return;
      }

      showDashboard(userData.user);
    } catch (error) {
      console.error("Luisi session:", error);
      showLogin("Não foi possível validar sua sessão. Verifique sua conexão e entre novamente.");
    }
  }

  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
      showLogin();
      if (passwordInput) passwordInput.value = "";
    } else if (event === "SIGNED_IN" && session?.user) {
      showDashboard(session.user);
    }
  });

  initializeSession();
})();
