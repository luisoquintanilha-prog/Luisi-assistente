const navLinks = document.querySelectorAll("[data-page]");
const pageSections = document.querySelectorAll("[data-section]");
const pageTitle = document.querySelector("#page-title");
const sidebar = document.querySelector(".sidebar");
const menuButton = document.querySelector("#mobile-menu-button");
const filterTitle = document.querySelector("#messages-filter-title");
const filterDescription = document.querySelector("#messages-filter-description");
const clearFilterButton = document.querySelector("#clear-message-filter");

const pageNames = {
  overview: "Visão geral",
  messages: "Central de mensagens",
  contacts: "Contatos",
  automations: "Automações",
  settings: "Configurações"
};

const demoConversations = [
  { id: "ana", name: "Ana Souza", initials: "AS", color: "", urgency: "urgent", unread: true, needsReply: true, favorite: true, priority: "vip", status: "open", mode: "automatic", category: "Faculdade", messages: [
    { from: "contact", text: "Oii! Tudo bem? Você consegue me ajudar com uma dúvida sobre o trabalho?", time: "14:20" },
    { from: "contact", text: "Preciso entregar ainda hoje.", time: "14:32" }
  ]},
  { id: "pedro", name: "Pedro Lima", initials: "PL", color: "copper", urgency: "normal", unread: true, needsReply: true, favorite: false, priority: "priority", status: "open", mode: "automatic", category: "Trabalho", messages: [
    { from: "contact", text: "Enviei os arquivos que você pediu.", time: "13:48" }
  ]},
  { id: "marina", name: "Marina Costa", initials: "MC", color: "gold", urgency: "calm", unread: false, needsReply: false, favorite: true, priority: "none", status: "open", mode: "manual", category: "Amigos", messages: [
    { from: "contact", text: "Quando puder, me chama! Queria combinar uma coisa com você.", time: "12:15" },
    { from: "owner", text: "Claro! Assim que eu terminar aqui te respondo.", time: "12:40" }
  ]},
  { id: "rafael", name: "Rafael Alves", initials: "RA", color: "", urgency: "normal", unread: false, needsReply: true, favorite: false, priority: "none", status: "open", mode: "manual", category: "Pessoal", messages: [
    { from: "contact", text: "Estou aguardando seu retorno sobre aquele assunto.", time: "Ontem" }
  ]},
  { id: "beatriz", name: "Beatriz Melo", initials: "BM", color: "gold", urgency: "urgent", unread: true, needsReply: false, favorite: false, priority: "vip", status: "open", mode: "automatic", category: "Família", messages: [
    { from: "contact", text: "Luis, pode falar comigo assim que possível?", time: "11:06" }
  ]},
  { id: "gabriel", name: "Gabriel Rocha", initials: "GR", color: "copper", urgency: "urgent", unread: false, needsReply: false, favorite: false, priority: "priority", status: "open", mode: "automatic", category: "Faculdade", messages: [
    { from: "contact", text: "A apresentação mudou de horário. Precisamos alinhar isso.", time: "10:42" }
  ]},
  { id: "carol", name: "Carolina Dias", initials: "CD", color: "", urgency: "normal", unread: true, needsReply: false, favorite: false, priority: "none", status: "resolved", mode: "automatic", category: "Compromissos", messages: [
    { from: "contact", text: "Obrigada pela ajuda! Deu tudo certo.", time: "Ontem" },
    { from: "owner", text: "Que bom! Fico feliz em ajudar.", time: "Ontem" }
  ]},
  { id: "lucas", name: "Lucas Martins", initials: "LM", color: "copper", urgency: "calm", unread: false, needsReply: false, favorite: false, priority: "none", status: "resolved", mode: "automatic", category: "Outros", messages: [
    { from: "contact", text: "Perfeito, era só isso mesmo. Valeu!", time: "Segunda" },
    { from: "owner", text: "Por nada! Até mais.", time: "Segunda" }
  ]}
];

let activeConversationId = null;
let activeFilter = "all";
const urgencyLabels = { urgent: "Urgente", normal: "Normal", calm: "Sem pressa" };
const urgencyClasses = { urgent: "pill-urgent", normal: "pill-normal", calm: "pill-calm" };

const inboxList = document.querySelector("#conversation-items");
const inboxSearch = document.querySelector("#conversation-search");
const inboxFilter = document.querySelector("#conversation-filter");
const inboxCount = document.querySelector("#conversation-count");
const inboxCountDetail = document.querySelector("#conversation-count-detail");
const inboxFeedback = document.querySelector("#inbox-feedback");
const contactsGrid = document.querySelector("#contacts-grid");
const contactsFilter = document.querySelector("#contacts-filter");
const contactPriorityLabels = { none: "Sem classificação", priority: "Prioritário", vip: "VIP" };
const defaultContactCategories = ["Faculdade", "Trabalho", "Família", "Amigos", "Compromissos", "Pessoal", "Outros"];
let contactCategories = [...defaultContactCategories];
let categoryRecords = [];
let categoryUserId = null;
let categoryLoadInProgress = false;
const categoryList = document.querySelector("#category-list");
const categorySupabase = window.luisiSupabase;

function categoryErrorMessage(error) {
  if (error?.code === "23505") return "Já existe uma categoria com esse nome.";
  if (error?.code === "42501" || error?.code === "PGRST301") return "O acesso às categorias foi bloqueado. Confira as permissões da sua conta.";
  if (error?.message?.toLowerCase().includes("fetch")) return "Não foi possível conectar ao servidor. Verifique sua internet e tente novamente.";
  return "Não foi possível salvar as categorias. Tente novamente.";
}

async function loadCategoriesForUser(expectedUserId) {
  if (!categorySupabase || categoryLoadInProgress) return;
  categoryLoadInProgress = true;
  try {
    const { data: authData, error: authError } = await categorySupabase.auth.getUser();
    if (authError) throw authError;
    const user = authData?.user;
    if (!user || user.id !== expectedUserId) return;

    const { data, error } = await categorySupabase
      .from("categories")
      .select("id, name")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true });
    if (error) throw error;

    let rows = data || [];
    if (rows.length === 0) {
      const initialRows = defaultContactCategories.map((name) => ({ name, user_id: user.id }));
      const { data: inserted, error: insertError } = await categorySupabase
        .from("categories")
        .insert(initialRows)
        .select("id, name");
      if (insertError && insertError.code !== "23505") throw insertError;
      if (inserted?.length) {
        rows = inserted;
      } else {
        const { data: refreshed, error: refreshError } = await categorySupabase
          .from("categories")
          .select("id, name")
          .eq("user_id", user.id)
          .order("created_at", { ascending: true });
        if (refreshError) throw refreshError;
        rows = refreshed || [];
      }
    }

    categoryUserId = user.id;
    categoryRecords = rows;
    contactCategories = rows.map((row) => row.name);
    renderCategoryManager();
    renderContacts();
    renderThread();
    if (categoryFeedback) categoryFeedback.textContent = "Categorias sincronizadas com sua conta.";
  } catch (error) {
    console.error("Luisi categories load:", error);
    if (categoryFeedback) categoryFeedback.textContent = categoryErrorMessage(error);
  } finally {
    categoryLoadInProgress = false;
  }
}

categorySupabase?.auth.onAuthStateChange((event, session) => {
  if (event === "SIGNED_OUT") {
    categoryUserId = null;
    categoryRecords = [];
    contactCategories = [...defaultContactCategories];
    renderCategoryManager();
    renderContacts();
    return;
  }
  if (session?.user && ["INITIAL_SESSION", "SIGNED_IN", "TOKEN_REFRESHED"].includes(event)) {
    queueMicrotask(() => loadCategoriesForUser(session.user.id));
  }
});
const categoryForm = document.querySelector("#category-form");
const categoryInput = document.querySelector("#new-category-name");
const categoryFeedback = document.querySelector("#category-feedback");

function getConversation(id) {
  return demoConversations.find((conversation) => conversation.id === id);
}

function matchesFilter(conversation, filter) {
  if (filter === "urgent") return conversation.urgency === "urgent" && conversation.status !== "resolved";
  if (filter === "unread") return conversation.unread;
  if (filter === "waiting") return conversation.needsReply && conversation.status !== "resolved";
  if (filter === "resolved") return conversation.status === "resolved";
  return true;
}

function renderInbox() {
  if (!inboxList) return;
  const query = (inboxSearch?.value || "").trim().toLocaleLowerCase("pt-BR");
  const filtered = demoConversations.filter((conversation) => {
    const text = conversation.messages.map((message) => message.text).join(" ").toLocaleLowerCase("pt-BR");
    const matchesSearch = !query || conversation.name.toLocaleLowerCase("pt-BR").includes(query) || text.includes(query);
    return matchesSearch && matchesFilter(conversation, activeFilter);
  });

  if (inboxCount) inboxCount.textContent = activeFilter === "all" ? "Conversas" : ({
    urgent: "Urgentes", unread: "Não lidas", waiting: "Aguardando retorno", resolved: "Resolvidas"
  }[activeFilter] || "Conversas");
  if (inboxCountDetail) inboxCountDetail.textContent = `${filtered.length} de ${demoConversations.length}`;

  if (!filtered.length) {
    inboxList.innerHTML = '<p class="inbox-no-results">Nenhuma conversa encontrada com esses critérios.</p>';
    return;
  }

  inboxList.innerHTML = filtered.map((conversation) => {
    const lastMessage = conversation.messages[conversation.messages.length - 1];
    const time = lastMessage?.time || "";
    const unread = conversation.unread ? '<span class="unread-dot" aria-label="Não lida"></span>' : "";
    const urgency = `<span class="pill ${urgencyClasses[conversation.urgency]}">${urgencyLabels[conversation.urgency]}</span>`;
    return `<button type="button" class="inbox-item ${conversation.unread ? "unread" : ""}" data-conversation-id="${conversation.id}" aria-current="${activeConversationId === conversation.id ? "true" : "false"}">
      <span class="contact-avatar ${conversation.color}">${conversation.initials}</span>
      <span class="inbox-preview"><strong>${conversation.name}</strong><span>${lastMessage?.text || "Sem mensagens"}</span></span>
      <span class="inbox-item-meta"><time>${time}</time>${urgency}${unread}</span>
    </button>`;
  }).join("");

  inboxList.querySelectorAll("[data-conversation-id]").forEach((button) => {
    button.addEventListener("click", () => selectConversation(button.dataset.conversationId));
  });
}

function renderThread() {
  const conversation = getConversation(activeConversationId);
  const empty = document.querySelector("#thread-empty");
  const content = document.querySelector("#thread-content");
  if (!conversation) {
    if (empty) empty.hidden = false;
    if (content) content.hidden = true;
    return;
  }

  if (empty) empty.hidden = true;
  if (content) content.hidden = false;
  document.querySelector("#thread-avatar").className = `contact-avatar ${conversation.color}`;
  document.querySelector("#thread-avatar").textContent = conversation.initials;
  document.querySelector("#thread-name").textContent = conversation.name;
  document.querySelector("#thread-subtitle").textContent = conversation.category;
  document.querySelector("#thread-mode").textContent = conversation.mode === "manual" ? "Reativar automático" : "Assumir conversa";
  document.querySelector("#thread-resolve").textContent = conversation.status === "resolved" ? "Reabrir" : "Encerrar";
  const favoriteButton = document.querySelector("#contact-favorite");
  if (favoriteButton) {
    favoriteButton.textContent = conversation.favorite ? "★ Favorito" : "☆ Favoritar";
    favoriteButton.setAttribute("aria-pressed", String(Boolean(conversation.favorite)));
  }
  const prioritySelect = document.querySelector("#contact-priority");
  if (prioritySelect) prioritySelect.value = conversation.priority || "none";
  const categorySelect = document.querySelector("#contact-category");
  if (categorySelect) {
    categorySelect.innerHTML = contactCategories.map((category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`).join("");
    categorySelect.value = conversation.category;
  }

  document.querySelector("#thread-tags").innerHTML = `
    <span class="pill ${urgencyClasses[conversation.urgency]}">${urgencyLabels[conversation.urgency]}</span>
    <span class="pill pill-calm">${escapeHtml(conversation.category)}</span>
    ${conversation.favorite ? '<span class="pill pill-favorite">★ Favorito</span>' : ""}
    ${conversation.priority !== "none" ? `<span class="pill pill-contact-priority">${contactPriorityLabels[conversation.priority]}</span>` : ""}
    <span class="pill ${conversation.mode === "manual" ? "pill-manual" : "pill-normal"}">${conversation.mode === "manual" ? "Atendimento manual" : "Automático"}</span>
    ${conversation.status === "resolved" ? '<span class="pill pill-calm">Resolvida</span>' : ""}
    ${conversation.needsReply ? '<span class="pill pill-normal">Aguardando retorno</span>' : ""}
  `;
  const messages = document.querySelector("#thread-messages");
  messages.innerHTML = conversation.messages.map((message) => `
    <div class="message-bubble ${message.from === "owner" ? "outgoing" : ""}">
      ${escapeHtml(message.text)}
      <time>${message.from === "owner" ? "Você" : conversation.name} · ${message.time}</time>
    </div>
  `).join("");
  messages.scrollTop = messages.scrollHeight;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[character]));
}

function selectConversation(id) {
  activeConversationId = id;
  const conversation = getConversation(id);
  if (conversation) conversation.unread = false;
  renderInbox();
  renderThread();
  renderContacts();
  updateDashboardCounts();
  if (inboxFeedback && conversation) inboxFeedback.textContent = `Conversa com ${conversation.name} selecionada. Ao abrir, ela foi marcada como lida.`;
}

function renderCategoryManager() {
  const categorySelect = document.querySelector("#contact-category");
  if (categorySelect) {
    const selectedCategory = getConversation(activeConversationId)?.category || categorySelect.value;
    categorySelect.innerHTML = contactCategories.map((category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`).join("");
    if (contactCategories.includes(selectedCategory)) categorySelect.value = selectedCategory;
  }
  if (!categoryList) return;
  categoryList.innerHTML = contactCategories.map((category) => `
    <div class="category-row">
      <span class="category-name">${escapeHtml(category)}</span>
      <div class="category-actions">
        <button class="secondary-button" type="button" data-rename-category="${escapeHtml(category)}">Renomear</button>
        <button class="secondary-button category-delete-button" type="button" data-delete-category="${escapeHtml(category)}">Excluir</button>
      </div>
    </div>
  `).join("");

  categoryList.querySelectorAll("[data-rename-category]").forEach((button) => {
    button.addEventListener("click", async () => {
      const oldName = button.dataset.renameCategory;
      const record = categoryRecords.find((item) => item.name === oldName);
      if (!record || !categoryUserId) {
        if (categoryFeedback) categoryFeedback.textContent = "Aguarde a sincronização das categorias e tente novamente.";
        return;
      }
      const nextName = window.prompt(`Novo nome para "${oldName}":`, oldName);
      if (nextName === null) return;
      const cleanName = nextName.trim();
      if (!cleanName) {
        if (categoryFeedback) categoryFeedback.textContent = "O nome da categoria não pode ficar vazio.";
        return;
      }
      if (cleanName.length > 30) {
        if (categoryFeedback) categoryFeedback.textContent = "Use no máximo 30 caracteres para o nome da categoria.";
        return;
      }
      if (contactCategories.some((item) => item.toLocaleLowerCase("pt-BR") === cleanName.toLocaleLowerCase("pt-BR") && item !== oldName)) {
        if (categoryFeedback) categoryFeedback.textContent = "Já existe uma categoria com esse nome.";
        return;
      }

      button.disabled = true;
      try {
        const { data, error } = await categorySupabase
          .from("categories")
          .update({ name: cleanName })
          .eq("id", record.id)
          .eq("user_id", categoryUserId)
          .select("id, name")
          .single();
        if (error) throw error;
        categoryRecords = categoryRecords.map((item) => item.id === record.id ? data : item);
        contactCategories = categoryRecords.map((item) => item.name);
        demoConversations.forEach((contact) => { if (contact.category === oldName) contact.category = cleanName; });
        renderCategoryManager();
        renderContacts();
        renderThread();
        if (categoryFeedback) categoryFeedback.textContent = `Categoria "${oldName}" renomeada para "${cleanName}" e sincronizada.`;
      } catch (error) {
        console.error("Luisi category rename:", error);
        if (categoryFeedback) categoryFeedback.textContent = categoryErrorMessage(error);
        button.disabled = false;
      }
    });
  });

  categoryList.querySelectorAll("[data-delete-category]").forEach((button) => {
    button.addEventListener("click", async () => {
      const name = button.dataset.deleteCategory;
      const record = categoryRecords.find((item) => item.name === name);
      if (!record || !categoryUserId) {
        if (categoryFeedback) categoryFeedback.textContent = "Aguarde a sincronização das categorias e tente novamente.";
        return;
      }
      if (!window.confirm(`Excluir a categoria "${name}"? Os contatos de demonstração que usam essa categoria serão reclassificados localmente.`)) return;

      button.disabled = true;
      try {
        const { error } = await categorySupabase
          .from("categories")
          .delete()
          .eq("id", record.id)
          .eq("user_id", categoryUserId);
        if (error) throw error;
        categoryRecords = categoryRecords.filter((item) => item.id !== record.id);
        contactCategories = categoryRecords.map((item) => item.name);
        const fallback = contactCategories[0] || "Sem categoria";
        demoConversations.forEach((contact) => { if (contact.category === name) contact.category = fallback; });
        renderCategoryManager();
        renderContacts();
        renderThread();
        if (categoryFeedback) categoryFeedback.textContent = `Categoria "${name}" excluída. Os dados fictícios foram ajustados apenas nesta demonstração.`;
      } catch (error) {
        console.error("Luisi category delete:", error);
        if (categoryFeedback) categoryFeedback.textContent = categoryErrorMessage(error);
        button.disabled = false;
      }
    });
  });
}

function renderContacts() {
  if (!contactsGrid) return;
  const filter = contactsFilter?.value || "all";
  const list = demoConversations.filter((contact) => {
    if (filter === "favorite") return contact.favorite;
    if (filter === "priority") return contact.priority === "priority";
    if (filter === "vip") return contact.priority === "vip";
    return true;
  });
  contactsGrid.innerHTML = list.map((contact) => `
    <article class="contact-card">
      <div class="contact-card-top"><span class="contact-avatar ${contact.color}">${contact.initials}</span><span class="contact-category">${escapeHtml(contact.category)}</span></div>
      <h3>${escapeHtml(contact.name)}</h3>
      <div class="contact-labels">
        ${contact.favorite ? '<span class="pill pill-favorite">★ Favorito</span>' : ""}
        ${contact.priority !== "none" ? `<span class="pill pill-contact-priority">${contactPriorityLabels[contact.priority]}</span>` : ""}
        <span class="pill ${urgencyClasses[contact.urgency]}">${urgencyLabels[contact.urgency]} · mensagem</span>
      </div>
      <button class="secondary-button contact-open-button" type="button" data-open-contact="${contact.id}">Abrir conversa</button>
    </article>
  `).join("") || '<p class="inbox-no-results">Nenhum contato corresponde a esse filtro.</p>';
  contactsGrid.querySelectorAll("[data-open-contact]").forEach((button) => {
    button.addEventListener("click", () => {
      showPage("messages");
      selectConversation(button.dataset.openContact);
    });
  });
}

function updateDashboardCounts() {
  const counts = {
    urgent: demoConversations.filter((item) => item.urgency === "urgent" && item.status !== "resolved").length,
    unread: demoConversations.filter((item) => item.unread).length,
    waiting: demoConversations.filter((item) => item.needsReply && item.status !== "resolved").length,
    resolved: demoConversations.filter((item) => item.status === "resolved").length
  };
  const selectors = {
    urgent: '[data-filter="urgent"] .stat-number',
    unread: '[data-filter="unread"] .stat-number',
    waiting: '[data-filter="waiting"] .stat-number',
    resolved: '[data-filter="resolved"] .stat-number'
  };
  Object.entries(counts).forEach(([key, count]) => {
    const element = document.querySelector(selectors[key]);
    if (element) element.textContent = String(count).padStart(2, "0");
    const card = document.querySelector(`[data-filter="${key}"]`);
    if (card) card.setAttribute("aria-label", `Abrir mensagens: ${card.querySelector(".stat-top span").textContent}, ${count} conversas`);
  });
}

function setMessageFilter(filter) {
  activeFilter = ["urgent", "unread", "waiting", "resolved"].includes(filter) ? filter : "all";
  if (inboxFilter) inboxFilter.value = activeFilter;
  renderInbox();
  if (filterTitle) filterTitle.textContent = ({
    urgent: "Mensagens urgentes", unread: "Mensagens não lidas",
    waiting: "Mensagens aguardando retorno", resolved: "Mensagens resolvidas"
  }[activeFilter] || "Todas as conversas");
  if (filterDescription) filterDescription.textContent = activeFilter === "all"
    ? "Exibindo todas as conversas de demonstração."
    : `Filtro aplicado: ${filterTitle.textContent.toLocaleLowerCase("pt-BR")}.`;
  if (clearFilterButton) clearFilterButton.hidden = activeFilter === "all";
}

function showPage(page, filter = null) {
  pageSections.forEach((section) => section.classList.toggle("is-active", section.dataset.section === page));
  navLinks.forEach((link) => {
    if (link.dataset.page === page && !link.hasAttribute("data-filter")) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  if (pageTitle) pageTitle.textContent = pageNames[page] || "Painel";
  if (page === "messages") setMessageFilter(filter || "all");
  sidebar?.classList.remove("is-open");
  menuButton?.setAttribute("aria-expanded", "false");
}

navLinks.forEach((link) => link.addEventListener("click", (event) => {
  event.preventDefault();
  showPage(link.dataset.page, link.dataset.filter || null);
}));
clearFilterButton?.addEventListener("click", () => setMessageFilter("all"));
inboxFilter?.addEventListener("change", () => setMessageFilter(inboxFilter.value));
inboxSearch?.addEventListener("input", renderInbox);

document.querySelector("#contact-favorite")?.addEventListener("click", () => {
  const contact = getConversation(activeConversationId);
  if (!contact) return;
  contact.favorite = !contact.favorite;
  renderThread(); renderInbox(); renderContacts();
  if (inboxFeedback) inboxFeedback.textContent = contact.favorite
    ? `${contact.name} foi adicionado aos favoritos.`
    : `${contact.name} foi removido dos favoritos.`;
});
document.querySelector("#contact-priority")?.addEventListener("change", (event) => {
  const contact = getConversation(activeConversationId);
  if (!contact) return;
  contact.priority = event.target.value;
  renderThread(); renderInbox(); renderContacts();
  if (inboxFeedback) inboxFeedback.textContent = `Classificação de ${contact.name}: ${contactPriorityLabels[contact.priority]}.`;
});
document.querySelector("#contact-category")?.addEventListener("change", (event) => {
  const contact = getConversation(activeConversationId);
  if (!contact) return;
  contact.category = event.target.value;
  renderCategoryManager();
  renderThread(); renderInbox(); renderContacts();
  if (inboxFeedback) inboxFeedback.textContent = `Categoria de ${contact.name} alterada para ${contact.category}.`;
});
contactsFilter?.addEventListener("change", renderContacts);
categoryForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = categoryInput?.value.trim();
  if (!name) return;
  if (!categoryUserId || !categorySupabase) {
    if (categoryFeedback) categoryFeedback.textContent = "Aguarde a conexão com sua conta antes de adicionar uma categoria.";
    return;
  }
  if (name.length > 30) {
    if (categoryFeedback) categoryFeedback.textContent = "Use no máximo 30 caracteres para o nome da categoria.";
    return;
  }
  if (contactCategories.some((item) => item.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR"))) {
    if (categoryFeedback) categoryFeedback.textContent = "Essa categoria já existe.";
    return;
  }

  const submitButton = categoryForm.querySelector('button[type="submit"]');
  if (submitButton) {
    submitButton.disabled = true;
    submitButton.textContent = "Salvando...";
  }
  try {
    const { data, error } = await categorySupabase
      .from("categories")
      .insert({ name, user_id: categoryUserId })
      .select("id, name")
      .single();
    if (error) throw error;
    categoryRecords.push(data);
    contactCategories = categoryRecords.map((item) => item.name);
    categoryInput.value = "";
    renderCategoryManager();
    renderContacts();
    if (categoryFeedback) categoryFeedback.textContent = `Categoria "${name}" adicionada e salva na sua conta.`;
  } catch (error) {
    console.error("Luisi category create:", error);
    if (categoryFeedback) categoryFeedback.textContent = categoryErrorMessage(error);
  } finally {
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = "Adicionar categoria";
    }
  }
});

document.querySelector("#thread-mode")?.addEventListener("click", () => {
  const conversation = getConversation(activeConversationId);
  if (!conversation) return;
  conversation.mode = conversation.mode === "manual" ? "automatic" : "manual";
  renderThread();
  renderInbox();
  if (inboxFeedback) inboxFeedback.textContent = conversation.mode === "manual"
    ? `Você assumiu a conversa com ${conversation.name}. A automação está pausada apenas para este contato.`
    : `A automação foi reativada para ${conversation.name}.`;
});

document.querySelector("#thread-resolve")?.addEventListener("click", () => {
  const conversation = getConversation(activeConversationId);
  if (!conversation) return;
  conversation.status = conversation.status === "resolved" ? "open" : "resolved";
  if (conversation.status === "resolved") conversation.needsReply = false;
  renderThread();
  renderInbox();
  updateDashboardCounts();
  if (inboxFeedback) inboxFeedback.textContent = conversation.status === "resolved"
    ? `Conversa com ${conversation.name} encerrada na demonstração.`
    : `Conversa com ${conversation.name} reaberta na demonstração.`;
});

document.querySelector("#reply-form")?.addEventListener("submit", (event) => {
  event.preventDefault();
  const conversation = getConversation(activeConversationId);
  const input = document.querySelector("#reply-input");
  const text = input?.value.trim();
  if (!conversation || !text) return;
  conversation.messages.push({ from: "owner", text, time: "Agora" });
  conversation.needsReply = false;
  conversation.status = "open";
  if (conversation.mode !== "manual") conversation.mode = "manual";
  input.value = "";
  renderThread();
  renderInbox();
  updateDashboardCounts();
  if (inboxFeedback) inboxFeedback.textContent = "Resposta adicionada ao histórico de demonstração. Nenhuma mensagem foi enviada.";
});

menuButton?.addEventListener("click", () => {
  const isOpen = sidebar?.classList.toggle("is-open") ?? false;
  menuButton.setAttribute("aria-expanded", String(isOpen));
});
document.addEventListener("click", (event) => {
  if (window.matchMedia("(max-width: 720px)").matches &&
      sidebar?.classList.contains("is-open") &&
      !sidebar.contains(event.target) &&
      !menuButton?.contains(event.target)) {
    sidebar.classList.remove("is-open");
    menuButton?.setAttribute("aria-expanded", "false");
  }
});
document.querySelectorAll("[data-demo-action]").forEach((button) => {
  button.addEventListener("click", () => {
    const feedback = document.querySelector("#demo-feedback");
    if (feedback) feedback.textContent = button.dataset.demoAction;
  });
});

renderInbox();
renderCategoryManager();
renderContacts();
updateDashboardCounts();
