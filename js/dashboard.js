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

let workspaceContacts = [];
let workspaceConversations = [];
let workspaceUserId = null;
let workspaceLoadInProgress = false;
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
    if (workspaceUserId === user.id) await loadWorkspaceData(user.id);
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
    workspaceUserId = null;
    workspaceContacts = [];
    workspaceConversations = [];
    activeConversationId = null;
    renderCategoryManager();
    renderInbox();
    renderThread();
    renderContacts();
    updateDashboardCounts();
    return;
  }
  if (session?.user && ["INITIAL_SESSION", "SIGNED_IN", "TOKEN_REFRESHED"].includes(event)) {
    queueMicrotask(async () => { await loadCategoriesForUser(session.user.id); await loadWorkspaceData(session.user.id); });
  }
});
const categoryForm = document.querySelector("#category-form");
const categoryInput = document.querySelector("#new-category-name");
const categoryFeedback = document.querySelector("#category-feedback");

function initialsForName(name) {
  return String(name || "?").trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toLocaleUpperCase("pt-BR");
}

function formatMessageTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  return sameDay ? date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) :
    date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

function workspaceErrorMessage(error) {
  console.error("Luisi workspace load:", error);
  if (error?.code === "42501" || error?.code === "PGRST301") return "O acesso aos dados foi bloqueado. Confira as permissões da sua conta.";
  if (error?.message?.toLowerCase().includes("fetch")) return "Não foi possível conectar ao Supabase. Verifique sua internet.";
  return "Não foi possível carregar seus contatos e conversas. Tente atualizar a página.";
}

async function loadWorkspaceData(expectedUserId) {
  if (!categorySupabase || workspaceLoadInProgress) return;
  workspaceLoadInProgress = true;
  try {
    const { data: authData, error: authError } = await categorySupabase.auth.getUser();
    if (authError) throw authError;
    const user = authData?.user;
    if (!user || user.id !== expectedUserId) return;

    const [contactsResult, conversationsResult, messagesResult] = await Promise.all([
      categorySupabase.from("contacts").select("id, user_id, name, phone, category_id, favorite, priority, notes, created_at").eq("user_id", user.id).order("name", { ascending: true }),
      categorySupabase.from("conversations").select("id, user_id, contact_id, urgency, status, mode, needs_reply, unread, created_at, updated_at").eq("user_id", user.id).order("updated_at", { ascending: false }),
      categorySupabase.from("messages").select("id, user_id, conversation_id, sender, content, created_at").eq("user_id", user.id).order("created_at", { ascending: true })
    ]);
    if (contactsResult.error) throw contactsResult.error;
    if (conversationsResult.error) throw conversationsResult.error;
    if (messagesResult.error) throw messagesResult.error;

    const { data: checkData, error: checkError } = await categorySupabase.auth.getUser();
    if (checkError) throw checkError;
    if (checkData?.user?.id !== user.id) return;

    const categoryNames = new Map(categoryRecords.map((item) => [item.id, item.name]));
    const contactsById = new Map((contactsResult.data || []).map((contact) => [contact.id, {
      id: contact.id,
      name: contact.name,
      initials: initialsForName(contact.name),
      color: "",
      phone: contact.phone || "",
      notes: contact.notes || "",
      favorite: Boolean(contact.favorite),
      priority: contact.priority || "none",
      categoryId: contact.category_id,
      category: categoryNames.get(contact.category_id) || "Sem categoria",
      conversation: null
    }]));
    const messagesByConversation = new Map();
    (messagesResult.data || []).forEach((message) => {
      if (!messagesByConversation.has(message.conversation_id)) messagesByConversation.set(message.conversation_id, []);
      messagesByConversation.get(message.conversation_id).push({
        id: message.id,
        from: message.sender,
        text: message.content || "",
        time: formatMessageTime(message.created_at),
        createdAt: message.created_at
      });
    });

    workspaceConversations = (conversationsResult.data || []).map((row) => {
      const contact = contactsById.get(row.contact_id);
      if (!contact) return null;
      const messages = messagesByConversation.get(row.id) || [];
      const conversation = {
        id: row.id,
        contactId: row.contact_id,
        name: contact.name,
        initials: contact.initials,
        color: contact.color,
        urgency: ["urgent", "normal", "calm"].includes(row.urgency) ? row.urgency : "normal",
        unread: Boolean(row.unread),
        needsReply: Boolean(row.needs_reply),
        favorite: contact.favorite,
        priority: contact.priority,
        status: row.status || "open",
        mode: row.mode || "automatic",
        category: contact.category,
        messages
      };
      if (!contact.conversation) contact.conversation = conversation;
      return conversation;
    }).filter(Boolean);
    workspaceContacts = [...contactsById.values()];
    workspaceUserId = user.id;

    if (activeConversationId && !workspaceConversations.some((item) => item.id === activeConversationId)) activeConversationId = null;
    renderInbox();
    renderThread();
    renderContacts();
    updateDashboardCounts();
    const recentList = document.querySelector(".conversation-list");
    if (recentList) {
      const recent = workspaceConversations.slice(0, 4);
      recentList.innerHTML = recent.length ? recent.map((item) => {
        const last = item.messages[item.messages.length - 1];
        return `<button class="conversation" type="button" data-recent-conversation="${item.id}">
          <span class="contact-avatar ${item.color}">${escapeHtml(item.initials)}</span>
          <span class="conversation-info"><strong>${escapeHtml(item.name)}</strong><span>${escapeHtml(last?.text || "Conversa sem mensagens")}</span></span>
          <span class="conversation-meta"><span>${formatMessageTime(last?.createdAt || "")}</span><span class="pill ${urgencyClasses[item.urgency]}">${urgencyLabels[item.urgency]}</span></span>
        </button>`;
      }).join("") : '<p class="empty-state">Suas conversas recentes aparecerão aqui quando houver registros.</p>';
      recentList.querySelectorAll("[data-recent-conversation]").forEach((button) => button.addEventListener("click", () => {
        showPage("messages");
        selectConversation(button.dataset.recentConversation);
      }));
    }
    const demoNotice = document.querySelector(".demo-notice");
    if (demoNotice) demoNotice.innerHTML = '<span aria-hidden="true">ⓘ</span><span><strong>Dados da sua conta:</strong> contatos, conversas e mensagens carregados do Supabase. O envio pelo WhatsApp ainda não está conectado.</span>';
    if (inboxFeedback) inboxFeedback.textContent = "Contatos e conversas sincronizados com sua conta.";
  } catch (error) {
    if (inboxFeedback) inboxFeedback.textContent = workspaceErrorMessage(error);
    const recentList = document.querySelector(".conversation-list");
    if (recentList) recentList.innerHTML = '<p class="empty-state">Não foi possível carregar as conversas.</p>';
  } finally {
    workspaceLoadInProgress = false;
  }
}

function getConversation(id) {
  return workspaceConversations.find((conversation) => conversation.id === id);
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
  const filtered = workspaceConversations.filter((conversation) => {
    const text = conversation.messages.map((message) => message.text).join(" ").toLocaleLowerCase("pt-BR");
    const matchesSearch = !query || conversation.name.toLocaleLowerCase("pt-BR").includes(query) || text.includes(query);
    return matchesSearch && matchesFilter(conversation, activeFilter);
  });

  if (inboxCount) inboxCount.textContent = activeFilter === "all" ? "Conversas" : ({
    urgent: "Urgentes", unread: "Não lidas", waiting: "Aguardando retorno", resolved: "Resolvidas"
  }[activeFilter] || "Conversas");
  if (inboxCountDetail) inboxCountDetail.textContent = `${filtered.length} de ${workspaceConversations.length}`;

  if (!filtered.length) {
    inboxList.innerHTML = '<p class="inbox-no-results">Nenhuma conversa encontrada. Quando houver mensagens na sua conta, elas aparecerão aqui.</p>';
    return;
  }

  inboxList.innerHTML = filtered.map((conversation) => {
    const lastMessage = conversation.messages[conversation.messages.length - 1];
    const time = lastMessage?.time || "";
    const unread = conversation.unread ? '<span class="unread-dot" aria-label="Não lida"></span>' : "";
    const urgency = `<span class="pill ${urgencyClasses[conversation.urgency] || urgencyClasses.normal}">${urgencyLabels[conversation.urgency] || "Não classificada"}</span>`;
    return `<button type="button" class="inbox-item ${conversation.unread ? "unread" : ""}" data-conversation-id="${conversation.id}" aria-current="${activeConversationId === conversation.id ? "true" : "false"}">
      <span class="contact-avatar ${conversation.color}">${escapeHtml(conversation.initials)}</span>
      <span class="inbox-preview"><strong>${escapeHtml(conversation.name)}</strong><span>${lastMessage?.text || "Sem mensagens"}</span></span>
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
    <span class="pill ${urgencyClasses[conversation.urgency] || urgencyClasses.normal}">${urgencyLabels[conversation.urgency] || "Não classificada"}</span>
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
      <time>${message.from === "owner" ? "Você" : escapeHtml(conversation.name)} · ${escapeHtml(message.time)}</time>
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
  if (inboxFeedback && conversation) inboxFeedback.textContent = `Conversa com ${conversation.name} selecionada. A atualização de leitura será sincronizada na próxima etapa.`;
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
        workspaceContacts.forEach((contact) => { if (contact.category === oldName) contact.category = cleanName; });
        workspaceConversations.forEach((item) => { if (item.category === oldName) item.category = cleanName; });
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
      if (!window.confirm(`Excluir a categoria "${name}"? Se houver contatos vinculados, o banco poderá impedir a exclusão para preservar esses vínculos.`)) return;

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
        workspaceContacts.forEach((contact) => { if (contact.category === name) contact.category = fallback; });
        renderCategoryManager();
        renderContacts();
        renderThread();
        if (categoryFeedback) categoryFeedback.textContent = `Categoria "${name}" excluída.`;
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
  const list = workspaceContacts.filter((contact) => {
    if (filter === "favorite") return contact.favorite;
    if (filter === "priority") return contact.priority === "priority";
    if (filter === "vip") return contact.priority === "vip";
    return true;
  });
  contactsGrid.innerHTML = list.map((contact) => `
    <article class="contact-card">
      <div class="contact-card-top"><span class="contact-avatar ${contact.color}">${escapeHtml(contact.initials)}</span><span class="contact-category">${escapeHtml(contact.category)}</span></div>
      <h3>${escapeHtml(contact.name)}</h3>
      <div class="contact-labels">
        ${contact.favorite ? '<span class="pill pill-favorite">★ Favorito</span>' : ""}
        ${contact.priority !== "none" ? `<span class="pill pill-contact-priority">${contactPriorityLabels[contact.priority]}</span>` : ""}
        ${contact.conversation ? `<span class="pill ${urgencyClasses[contact.conversation.urgency] || urgencyClasses.normal}">${urgencyLabels[contact.conversation.urgency] || "Não classificada"}</span>` : '<span class="pill pill-calm">Sem conversa</span>'}
      </div>
      <button class="secondary-button contact-open-button" type="button" data-open-contact="${contact.conversation?.id || ""}" ${contact.conversation ? "" : "disabled"}>${contact.conversation ? "Abrir conversa" : "Ainda sem conversa"}</button>
    </article>
  `).join("") || '<p class="inbox-no-results">Nenhum contato corresponde a esse filtro.</p>';
  contactsGrid.querySelectorAll("[data-open-contact]").forEach((button) => {
    if (!button.dataset.openContact) return;
    button.addEventListener("click", () => {
      showPage("messages");
      selectConversation(button.dataset.openContact);
    });
  });
}

function updateDashboardCounts() {
  const counts = {
    urgent: workspaceConversations.filter((item) => item.urgency === "urgent" && item.status !== "resolved").length,
    unread: workspaceConversations.filter((item) => item.unread).length,
    waiting: workspaceConversations.filter((item) => item.needsReply && item.status !== "resolved").length,
    resolved: workspaceConversations.filter((item) => item.status === "resolved").length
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
    ? "Exibindo as conversas da sua conta."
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
  const linkedContact = workspaceContacts.find((item) => item.id === contact.contactId);
  if (linkedContact) linkedContact.favorite = contact.favorite;
  renderThread(); renderInbox(); renderContacts();
  if (inboxFeedback) inboxFeedback.textContent = contact.favorite
    ? `${contact.name} foi adicionado aos favoritos.`
    : `${contact.name} foi removido dos favoritos.`;
});
document.querySelector("#contact-priority")?.addEventListener("change", (event) => {
  const contact = getConversation(activeConversationId);
  if (!contact) return;
  contact.priority = event.target.value;
  const linkedContact = workspaceContacts.find((item) => item.id === contact.contactId);
  if (linkedContact) linkedContact.priority = contact.priority;
  renderThread(); renderInbox(); renderContacts();
  if (inboxFeedback) inboxFeedback.textContent = `Classificação de ${contact.name}: ${contactPriorityLabels[contact.priority]}.`;
});
document.querySelector("#contact-category")?.addEventListener("change", (event) => {
  const contact = getConversation(activeConversationId);
  if (!contact) return;
  contact.category = event.target.value;
  const linkedContact = workspaceContacts.find((item) => item.id === contact.contactId);
  if (linkedContact) linkedContact.category = contact.category;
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
    ? `Conversa com ${conversation.name} encerrada nesta sessão. A sincronização das alterações será habilitada na próxima etapa.`
    : `Conversa com ${conversation.name} reaberta nesta sessão. A sincronização das alterações será habilitada na próxima etapa.`;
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
  if (inboxFeedback) inboxFeedback.textContent = "Resposta adicionada apenas à visualização desta sessão. Nenhuma mensagem foi enviada pelo WhatsApp.";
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
