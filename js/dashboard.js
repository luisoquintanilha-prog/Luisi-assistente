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
let deletedContacts = [];
let showingDeletedContacts = false;
let workspaceConversations = [];
let workspaceUserId = null;
let workspaceLoadInProgress = false;
let activeConversationId = null;
const activeFilters = new Set();
const urgencyLabels = { urgent: "Urgente", normal: "Normal", calm: "Sem pressa", uninformed: "Não classificada" };
const urgencyClasses = { urgent: "pill-urgent", normal: "pill-normal", calm: "pill-calm", uninformed: "pill-calm" };

const inboxList = document.querySelector("#conversation-items");
const inboxSearch = document.querySelector("#conversation-search");
const inboxFilterButtons = document.querySelectorAll("[data-inbox-filter]");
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
    deletedContacts = [];
    showingDeletedContacts = false;
    workspaceConversations = [];
    activeConversationId = null;
    const replyInput = document.querySelector("#reply-input");
    if (replyInput) replyInput.value = "";
    renderQuickReplies();
    const draftStatus = document.querySelector("#reply-draft-status");
    if (draftStatus) draftStatus.textContent = "Rascunho salvo automaticamente neste dispositivo.";
    renderCategoryManager();
    renderInbox();
    renderThread();
    renderContacts();
    updateDashboardCounts();
    return;
  }
  if (session?.user && ["INITIAL_SESSION", "SIGNED_IN", "TOKEN_REFRESHED"].includes(event)) {
    queueMicrotask(() => renderQuickReplies());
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
      categorySupabase.from("contacts").select("id, user_id, name, phone, category_id, favorite, priority, notes, created_at, deleted_at").eq("user_id", user.id).order("name", { ascending: true }),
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
      deletedAt: contact.deleted_at || null,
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
        urgency: ["urgent", "normal", "calm", "uninformed"].includes(row.urgency) ? row.urgency : "uninformed",
        unread: Boolean(row.unread),
        needsReply: Boolean(row.needs_reply),
        favorite: contact.favorite,
        priority: contact.priority,
        contactDeleted: Boolean(contact.deletedAt),
        status: row.status || "open",
        mode: row.mode || "automatic",
        category: contact.category,
        messages
      };
      if (!contact.conversation) contact.conversation = conversation;
      return conversation;
    }).filter(Boolean);
    const allContacts = [...contactsById.values()];
    workspaceContacts = allContacts.filter((contact) => !contact.deletedAt);
    deletedContacts = allContacts.filter((contact) => Boolean(contact.deletedAt));
    workspaceUserId = user.id;
    renderQuickReplies();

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

async function verifyWorkspaceSession() {
  if (!categorySupabase || !workspaceUserId) throw new Error("Sua sessão não está disponível. Entre novamente.");
  const { data, error } = await categorySupabase.auth.getUser();
  if (error) throw error;
  if (!data?.user || data.user.id !== workspaceUserId) throw new Error("A sessão mudou. Atualize a página e entre novamente.");
  return data.user;
}

async function updateOwnedRecord(table, id, patch) {
  const user = await verifyWorkspaceSession();
  const { data, error } = await categorySupabase
    .from(table)
    .update(patch)
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("O registro não foi encontrado ou você não tem permissão para alterá-lo.");
  return data;
}

async function saveContactPatch(conversation, patch) {
  if (!conversation?.contactId) throw new Error("Este contato não está disponível.");
  return updateOwnedRecord("contacts", conversation.contactId, patch);
}

async function saveConversationPatch(conversation, patch) {
  if (!conversation?.id) throw new Error("Esta conversa não está disponível.");
  return updateOwnedRecord("conversations", conversation.id, patch);
}

function syncContactSnapshot(conversation, patch) {
  const contact = workspaceContacts.find((item) => item.id === conversation.contactId);
  if (!contact) return;
  if (Object.prototype.hasOwnProperty.call(patch, "favorite")) contact.favorite = patch.favorite;
  if (Object.prototype.hasOwnProperty.call(patch, "priority")) contact.priority = patch.priority;
  if (Object.prototype.hasOwnProperty.call(patch, "category_id")) {
    contact.categoryId = patch.category_id;
    contact.category = categoryRecords.find((item) => item.id === patch.category_id)?.name || "Sem categoria";
  }
  if (Object.prototype.hasOwnProperty.call(patch, "notes")) contact.notes = patch.notes;
}

function showSaveError(error, fallback) {
  console.error("Luisi save:", error);
  if (inboxFeedback) inboxFeedback.textContent = error?.message || fallback;
}

function quickRepliesStorageKey() {
  return workspaceUserId ? `luisi:quick-replies:${workspaceUserId}` : null;
}

function loadQuickReplies() {
  const key = quickRepliesStorageKey();
  if (!key) return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed.filter((item) =>
      item && typeof item.id === "string" &&
      typeof item.title === "string" &&
      typeof item.text === "string"
    ) : [];
  } catch (error) {
    console.warn("Luisi quick replies read:", error);
    return [];
  }
}

function saveQuickReplies(items) {
  const key = quickRepliesStorageKey();
  if (!key) return false;
  try {
    localStorage.setItem(key, JSON.stringify(items));
    return true;
  } catch (error) {
    console.warn("Luisi quick replies save:", error);
    return false;
  }
}

function renderQuickReplies() {
  const select = document.querySelector("#quick-reply-select");
  const feedback = document.querySelector("#quick-reply-feedback");
  if (!select) return;
  const items = loadQuickReplies();
  const previous = select.value;
  select.innerHTML = '<option value="">Escolha uma resposta rápida</option>' +
    items.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.title)}</option>`).join("");
  if (items.some((item) => item.id === previous)) select.value = previous;
  const disabled = items.length === 0;
  const insertButton = document.querySelector("#insert-quick-reply");
  const deleteButton = document.querySelector("#delete-quick-reply");
  if (insertButton) insertButton.disabled = disabled;
  if (deleteButton) deleteButton.disabled = disabled;
  if (feedback && !items.length) feedback.textContent = "Suas mensagens frequentes aparecerão aqui.";
}

function draftStorageKey(conversationId) {
  if (!workspaceUserId || !conversationId) return null;
  return `luisi:draft:${workspaceUserId}:${conversationId}`;
}

function loadReplyDraft(conversationId) {
  const key = draftStorageKey(conversationId);
  if (!key) return "";
  try {
    return localStorage.getItem(key) || "";
  } catch (error) {
    console.warn("Luisi draft read:", error);
    return "";
  }
}

function saveReplyDraft(conversationId, value) {
  const key = draftStorageKey(conversationId);
  if (!key) return false;
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
    return true;
  } catch (error) {
    console.warn("Luisi draft save:", error);
    return false;
  }
}

function getConversation(id) {
  return workspaceConversations.find((conversation) => conversation.id === id);
}

function matchesFilters(conversation) {
  if (activeFilters.has("urgent") && (conversation.urgency !== "urgent" || conversation.status === "resolved")) return false;
  if (activeFilters.has("unread") && !conversation.unread) return false;
  if (activeFilters.has("waiting") && (!conversation.needsReply || conversation.status === "resolved")) return false;
  if (activeFilters.has("resolved") && conversation.status !== "resolved") return false;
  return true;
}

function renderInbox() {
  if (!inboxList) return;
  const query = (inboxSearch?.value || "").trim().toLocaleLowerCase("pt-BR");
  const filtered = workspaceConversations.filter((conversation) => {
    const text = conversation.messages.map((message) => message.text).join(" ").toLocaleLowerCase("pt-BR");
    const matchesSearch = !query || conversation.name.toLocaleLowerCase("pt-BR").includes(query) || text.includes(query);
    return matchesSearch && matchesFilters(conversation);
  }).sort((a, b) => {
    const lastA = a.messages[a.messages.length - 1]?.createdAt || "";
    const lastB = b.messages[b.messages.length - 1]?.createdAt || "";
    const score = (item) => (item.status === "resolved" ? 0 : 8) +
      (item.urgency === "urgent" ? 4 : 0) + (item.needsReply ? 2 : 0) + (item.unread ? 1 : 0);
    return score(b) - score(a) || new Date(lastB).getTime() - new Date(lastA).getTime();
  });

  const filterNames = { urgent: "Urgentes", unread: "Não lidas", waiting: "Aguardando retorno", resolved: "Resolvidas" };
  const activeNames = [...activeFilters].map((key) => filterNames[key]);
  if (inboxCount) inboxCount.textContent = activeNames.length ? activeNames.join(" + ") : "Conversas";
  if (inboxCountDetail) inboxCountDetail.textContent = `${filtered.length} de ${workspaceConversations.length}`;

  if (!filtered.length) {
    const hasCriteria = query || activeFilters.size;
    inboxList.innerHTML = hasCriteria
      ? '<div class="inbox-no-results"><strong>Nenhuma conversa corresponde a essa busca.</strong><span>Tente remover um filtro ou usar outros termos.</span></div>'
      : '<div class="inbox-no-results"><strong>Suas conversas aparecerão aqui.</strong><span>Quando houver mensagens na sua conta, você poderá pesquisar e organizar os atendimentos neste espaço.</span></div>';
    return;
  }

  inboxList.innerHTML = filtered.map((conversation) => {
    const lastMessage = conversation.messages[conversation.messages.length - 1];
    const time = lastMessage?.time || "";
    const unread = conversation.unread ? '<span class="unread-dot" aria-label="Não lida"></span>' : "";
    const urgency = `<span class="pill ${urgencyClasses[conversation.urgency] || urgencyClasses.normal}">${urgencyLabels[conversation.urgency] || "Não classificada"}</span>`;
    const state = conversation.status === "resolved" ? '<span class="inbox-state">Resolvida</span>' : conversation.needsReply ? '<span class="inbox-state">Aguardando resposta</span>' : "";
    return `<button type="button" class="inbox-item ${conversation.unread ? "unread" : ""} ${conversation.urgency === "urgent" && conversation.status !== "resolved" ? "urgent" : ""}" data-conversation-id="${conversation.id}" aria-current="${activeConversationId === conversation.id ? "true" : "false"}" aria-label="${escapeHtml(conversation.name)}${conversation.unread ? ", mensagem não lida" : ""}${conversation.urgency === "urgent" && conversation.status !== "resolved" ? ", urgente" : ""}">
      <span class="contact-avatar ${conversation.color}">${escapeHtml(conversation.initials)}</span>
      <span class="inbox-preview"><strong>${escapeHtml(conversation.name)}</strong><span>${escapeHtml(lastMessage?.text || "Sem mensagens")}</span></span>
      <span class="inbox-item-meta"><time>${time}</time>${urgency}${state}${unread}</span>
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
  const urgencySelect = document.querySelector("#thread-urgency");
  if (urgencySelect) urgencySelect.value = conversation.urgency || "uninformed";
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
    ${conversation.contactDeleted ? '<span class="pill pill-contact-priority">Contato excluído · histórico preservado</span>' : ""}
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

async function selectConversation(id) {
  activeConversationId = id;
  const replyInput = document.querySelector("#reply-input");
  if (replyInput) replyInput.value = loadReplyDraft(id);
  const draftStatus = document.querySelector("#reply-draft-status");
  if (draftStatus) draftStatus.textContent = replyInput?.value ? "Rascunho recuperado neste dispositivo." : "Rascunho salvo automaticamente neste dispositivo.";
  const conversation = getConversation(id);
  if (conversation?.unread) {
    try {
      await saveConversationPatch(conversation, { unread: false });
      conversation.unread = false;
      if (inboxFeedback) inboxFeedback.textContent = `Conversa com ${conversation.name} marcada como lida e salva.`;
    } catch (error) {
      showSaveError(error, "Não foi possível atualizar o status de leitura.");
    }
  } else if (inboxFeedback && conversation) {
    inboxFeedback.textContent = `Conversa com ${conversation.name} selecionada.`;
  }
  renderInbox();
  renderThread();
  renderContacts();
  updateDashboardCounts();
}

function renderCategoryManager() {
  renderContactCreateCategories();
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
  const createPanel = document.querySelector("#contact-create-panel");
  const categoryPanel = document.querySelector("#category-manager-panel");
  if (createPanel) createPanel.hidden = showingDeletedContacts;
  if (categoryPanel) categoryPanel.hidden = showingDeletedContacts;
  const activeTab = document.querySelector("#show-active-contacts");
  const deletedTab = document.querySelector("#show-deleted-contacts");
  activeTab?.setAttribute("aria-pressed", String(!showingDeletedContacts));
  deletedTab?.setAttribute("aria-pressed", String(showingDeletedContacts));
  const source = showingDeletedContacts ? deletedContacts : workspaceContacts;
  const list = source.filter((contact) => {
    if (showingDeletedContacts) return true;
    if (filter === "favorite") return contact.favorite;
    if (filter === "priority") return contact.priority === "priority";
    if (filter === "vip") return contact.priority === "vip";
    return true;
  });
  contactsGrid.innerHTML = list.map((contact) => `
    <article class="contact-card">
      <div class="contact-card-top"><span class="contact-avatar ${contact.color}">${escapeHtml(contact.initials)}</span><span class="contact-category">${escapeHtml(contact.category)}</span></div>
      <h3>${escapeHtml(contact.name)}</h3>
      <div class="contact-card-details">
        ${contact.phone ? `<span>${escapeHtml(contact.phone)}</span>` : ""}
        ${contact.notes ? `<span>${escapeHtml(contact.notes)}</span>` : ""}
      </div>
      <div class="contact-labels">
        ${contact.favorite ? '<span class="pill pill-favorite">★ Favorito</span>' : ""}
        ${contact.priority !== "none" ? `<span class="pill pill-contact-priority">${contactPriorityLabels[contact.priority]}</span>` : ""}
        ${contact.conversation ? `<span class="pill ${urgencyClasses[contact.conversation.urgency] || urgencyClasses.normal}">${urgencyLabels[contact.conversation.urgency] || "Não classificada"}</span>` : '<span class="pill pill-calm">Sem conversa</span>'}
      </div>
      <div class="contact-card-actions">
        ${showingDeletedContacts
          ? `<button class="primary-button" type="button" data-restore-contact="${contact.id}">Restaurar contato</button>`
          : `<button class="secondary-button contact-edit-button" type="button" data-edit-contact="${contact.id}" aria-expanded="false">Editar contato</button>
             <button class="secondary-button contact-open-button" type="button" data-open-contact="${contact.conversation?.id || ""}" data-start-conversation="${contact.conversation ? "" : contact.id}">${contact.conversation ? "Abrir conversa" : "Iniciar conversa"}</button>
             <button class="secondary-button contact-delete-button" type="button" data-delete-contact="${contact.id}">Excluir contato</button>`}
      </div>
      ${showingDeletedContacts ? `<p class="deleted-contact-note">Excluído em ${escapeHtml(new Date(contact.deletedAt).toLocaleDateString("pt-BR"))}. O histórico foi preservado.</p>` : ""}
      ${showingDeletedContacts ? "" : `<form class="contact-edit-form" data-contact-edit-form="${contact.id}" hidden>
        <label>Nome <input name="name" type="text" maxlength="100" value="${escapeHtml(contact.name)}" required></label>
        <label>Telefone <input name="phone" type="tel" maxlength="30" value="${escapeHtml(contact.phone || "")}"></label>
        <label>Categoria <select name="category_id">
          <option value="">Sem categoria</option>
          ${categoryRecords.map((category) => `<option value="${escapeHtml(category.id)}" ${contact.categoryId === category.id ? "selected" : ""}>${escapeHtml(category.name)}</option>`).join("")}
        </select></label>
        <label>Observações <textarea name="notes" rows="2" maxlength="2000">${escapeHtml(contact.notes || "")}</textarea></label>
        <div class="contact-edit-actions">
          <button class="primary-button" type="submit">Salvar alterações</button>
          <button class="secondary-button" type="button" data-cancel-contact-edit>Cancelar</button>
        </div>
        <p class="contact-edit-feedback" role="status" aria-live="polite"></p>
      </form>`}
    </article>
  `).join("") || `<p class="inbox-no-results">${showingDeletedContacts ? "Você não tem contatos excluídos." : "Nenhum contato corresponde a esse filtro."}</p>`;
  contactsGrid.querySelectorAll("[data-delete-contact]").forEach((button) => {
    button.addEventListener("click", async () => {
      const contact = workspaceContacts.find((item) => item.id === button.dataset.deleteContact);
      if (!contact) return;
      if (!window.confirm(`Excluir ${contact.name}? O contato sairá da lista, mas as conversas e mensagens serão preservadas. Você poderá restaurá-lo depois.`)) return;
      button.disabled = true;
      try {
        const deletedAt = new Date().toISOString();
        await updateOwnedRecord("contacts", contact.id, { deleted_at: deletedAt });
        contact.deletedAt = deletedAt;
        deletedContacts.push(contact);
        workspaceContacts = workspaceContacts.filter((item) => item.id !== contact.id);
        workspaceConversations.filter((item) => item.contactId === contact.id).forEach((item) => { item.contactDeleted = true; });
        renderContacts(); renderInbox(); renderThread(); updateDashboardCounts();
        const notice = document.querySelector("#contacts-feedback");
        if (notice) notice.textContent = `${contact.name} foi movido para contatos excluídos. O histórico foi preservado.`;
      } catch (error) {
        console.error("Luisi contact soft delete:", error);
        const notice = document.querySelector("#contacts-feedback");
        if (notice) notice.textContent = error?.message || "Não foi possível excluir o contato.";
        button.disabled = false;
      }
    });
  });
  contactsGrid.querySelectorAll("[data-restore-contact]").forEach((button) => {
    button.addEventListener("click", async () => {
      const contact = deletedContacts.find((item) => item.id === button.dataset.restoreContact);
      if (!contact) return;
      button.disabled = true;
      try {
        await updateOwnedRecord("contacts", contact.id, { deleted_at: null });
        contact.deletedAt = null;
        deletedContacts = deletedContacts.filter((item) => item.id !== contact.id);
        workspaceContacts.push(contact);
        workspaceContacts.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
        workspaceConversations.filter((item) => item.contactId === contact.id).forEach((item) => { item.contactDeleted = false; });
        renderContacts(); renderInbox(); renderThread(); updateDashboardCounts();
        const notice = document.querySelector("#contacts-feedback");
        if (notice) notice.textContent = `${contact.name} foi restaurado e voltou para seus contatos.`;
      } catch (error) {
        console.error("Luisi contact restore:", error);
        const notice = document.querySelector("#contacts-feedback");
        if (notice) notice.textContent = error?.message || "Não foi possível restaurar o contato.";
        button.disabled = false;
      }
    });
  });
  contactsGrid.querySelectorAll("[data-edit-contact]").forEach((button) => {
    button.addEventListener("click", () => {
      const form = contactsGrid.querySelector(`[data-contact-edit-form="${button.dataset.editContact}"]`);
      if (!form) return;
      const willOpen = form.hidden;
      contactsGrid.querySelectorAll("[data-contact-edit-form]").forEach((item) => { item.hidden = true; });
      contactsGrid.querySelectorAll("[data-edit-contact]").forEach((item) => item.setAttribute("aria-expanded", "false"));
      form.hidden = !willOpen;
      button.setAttribute("aria-expanded", String(willOpen));
      if (willOpen) form.querySelector('input[name="name"]')?.focus();
    });
  });
  contactsGrid.querySelectorAll("[data-cancel-contact-edit]").forEach((button) => {
    button.addEventListener("click", () => {
      const form = button.closest("[data-contact-edit-form]");
      if (form) form.hidden = true;
      const toggle = contactsGrid.querySelector(`[data-edit-contact="${form?.dataset.contactEditForm}"]`);
      toggle?.setAttribute("aria-expanded", "false");
    });
  });
  contactsGrid.querySelectorAll("[data-contact-edit-form]").forEach((form) => {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const contact = workspaceContacts.find((item) => item.id === form.dataset.contactEditForm);
      const feedback = form.querySelector(".contact-edit-feedback");
      const submit = form.querySelector('button[type="submit"]');
      if (!contact) {
        if (feedback) feedback.textContent = "Este contato não está mais disponível.";
        return;
      }
      const formData = new FormData(form);
      const name = String(formData.get("name") || "").trim();
      const phone = String(formData.get("phone") || "").trim() || null;
      const notes = String(formData.get("notes") || "").trim() || null;
      const categoryId = String(formData.get("category_id") || "") || null;
      if (!name) {
        if (feedback) feedback.textContent = "Informe o nome do contato.";
        form.querySelector('input[name="name"]')?.focus();
        return;
      }
      if (submit) { submit.disabled = true; submit.textContent = "Salvando..."; }
      try {
        await updateOwnedRecord("contacts", contact.id, {
          name, phone, notes, category_id: categoryId
        });
        contact.name = name;
        contact.initials = initialsForName(name);
        contact.phone = phone || "";
        contact.notes = notes || "";
        contact.categoryId = categoryId;
        contact.category = categoryRecords.find((item) => item.id === categoryId)?.name || "Sem categoria";
        if (contact.conversation) {
          contact.conversation.name = contact.name;
          contact.conversation.initials = contact.initials;
          contact.conversation.category = contact.category;
        }
        workspaceConversations.filter((item) => item.contactId === contact.id).forEach((item) => {
          item.name = contact.name;
          item.initials = contact.initials;
          item.category = contact.category;
        });
        workspaceContacts.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
        renderContacts();
        renderInbox();
        renderThread();
        const notice = document.querySelector("#contacts-feedback");
        if (notice) notice.textContent = `Contato "${name}" atualizado com sucesso.`;
      } catch (error) {
        console.error("Luisi contact update:", error);
        if (feedback) feedback.textContent = error?.message || "Não foi possível atualizar o contato.";
      } finally {
        if (submit) { submit.disabled = false; submit.textContent = "Salvar alterações"; }
      }
    });
  });
  contactsGrid.querySelectorAll("[data-open-contact]").forEach((button) => {
    if (!button.dataset.openContact) return;
    button.addEventListener("click", () => {
      showPage("messages");
      selectConversation(button.dataset.openContact);
    });
  });
  contactsGrid.querySelectorAll("[data-start-conversation]").forEach((button) => {
    if (!button.dataset.startConversation) return;
    button.addEventListener("click", async () => {
      const contact = workspaceContacts.find((item) => item.id === button.dataset.startConversation);
      if (!contact) return;
      button.disabled = true;
      button.textContent = "Preparando...";
      try {
        const user = await verifyWorkspaceSession();
        const { data: existing, error: lookupError } = await categorySupabase
          .from("conversations")
          .select("id")
          .eq("user_id", user.id)
          .eq("contact_id", contact.id)
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (lookupError) throw lookupError;

        let conversationId = existing?.id;
        if (!conversationId) {
          const { data: created, error: createError } = await categorySupabase
            .from("conversations")
            .insert({
              user_id: user.id,
              contact_id: contact.id,
              urgency: "uninformed",
              status: "open",
              mode: "automatic",
              needs_reply: false,
              unread: false
            })
            .select("id, contact_id, urgency, status, mode, needs_reply, unread, updated_at")
            .single();
          if (createError) throw createError;
          conversationId = created.id;
          const conversation = {
            id: created.id,
            contactId: contact.id,
            name: contact.name,
            initials: contact.initials,
            color: contact.color,
            urgency: created.urgency || "uninformed",
            unread: Boolean(created.unread),
            needsReply: Boolean(created.needs_reply),
            favorite: contact.favorite,
            priority: contact.priority,
            contactDeleted: false,
            status: created.status || "open",
            mode: created.mode || "automatic",
            category: contact.category,
            messages: []
          };
          workspaceConversations.unshift(conversation);
          contact.conversation = conversation;
        } else {
          await loadWorkspaceData(user.id);
        }

        showPage("messages");
        await selectConversation(conversationId);
        if (inboxFeedback) inboxFeedback.textContent = `Conversa com ${contact.name} pronta para organizar. O WhatsApp ainda não está conectado.`;
      } catch (error) {
        console.error("Luisi start conversation:", error);
        if (inboxFeedback) inboxFeedback.textContent = error?.message || "Não foi possível iniciar a conversa. Tente novamente.";
        button.disabled = false;
        button.textContent = "Iniciar conversa";
      }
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

  const attentionBanner = document.querySelector("#attention-banner");
  const attentionMessage = document.querySelector("#attention-message");
  const attentionUrgentCount = document.querySelector("#attention-urgent-count");
  const attentionUnreadCount = document.querySelector("#attention-unread-count");
  if (attentionUrgentCount) attentionUrgentCount.textContent = String(counts.urgent);
  if (attentionUnreadCount) attentionUnreadCount.textContent = String(counts.unread);
  if (attentionBanner) {
    const hasAttention = counts.urgent > 0 || counts.unread > 0 || counts.waiting > 0;
    attentionBanner.classList.toggle("has-attention", hasAttention);
    attentionBanner.classList.toggle("all-clear", !hasAttention);
  }
  if (attentionMessage) {
    if (counts.urgent || counts.unread || counts.waiting) {
      const parts = [];
      if (counts.urgent) parts.push(`${counts.urgent} conversa${counts.urgent === 1 ? "" : "s"} urgente${counts.urgent === 1 ? "" : "s"}`);
      if (counts.unread) parts.push(`${counts.unread} não lida${counts.unread === 1 ? "" : "s"}`);
      if (counts.waiting) parts.push(`${counts.waiting} aguardando retorno`);
      attentionMessage.textContent = parts.join(" · ") + ". Vale dar uma olhada.";
    } else {
      attentionMessage.textContent = "Tudo em dia por enquanto. O painel avisará visualmente quando houver algo que precise de atenção.";
    }
  }
}

function setMessageFilter(filter) {
  activeFilters.clear();
  if (["urgent", "unread", "waiting", "resolved"].includes(filter)) activeFilters.add(filter);
  inboxFilterButtons.forEach((button) => button.setAttribute("aria-pressed", String(activeFilters.has(button.dataset.inboxFilter))));
  renderInbox();
  const names = { urgent: "urgentes", unread: "não lidas", waiting: "aguardando retorno", resolved: "resolvidas" };
  const activeNames = [...activeFilters].map((key) => names[key]);
  if (filterTitle) filterTitle.textContent = activeNames.length ? `Mensagens ${activeNames[0]}` : "Todas as conversas";
  if (filterDescription) filterDescription.textContent = activeNames.length
    ? `Filtro aplicado: ${activeNames.join(", ")}.`
    : "Exibindo as conversas da sua conta.";
  if (clearFilterButton) clearFilterButton.hidden = activeFilters.size === 0;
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
document.querySelectorAll("[data-attention-filter]").forEach((button) => {
  button.addEventListener("click", () => showPage("messages", button.dataset.attentionFilter));
});
clearFilterButton?.addEventListener("click", () => setMessageFilter("all"));
inboxFilterButtons.forEach((button) => button.addEventListener("click", () => {
  const filter = button.dataset.inboxFilter;
  if (!["urgent", "unread", "waiting", "resolved"].includes(filter)) return;
  if (activeFilters.has(filter)) activeFilters.delete(filter);
  else activeFilters.add(filter);
  inboxFilterButtons.forEach((item) => item.setAttribute("aria-pressed", String(activeFilters.has(item.dataset.inboxFilter))));
  renderInbox();
  if (filterTitle) filterTitle.textContent = activeFilters.size ? "Filtros aplicados" : "Todas as conversas";
  if (filterDescription) filterDescription.textContent = activeFilters.size ? "Os filtros selecionados são combinados entre si." : "Exibindo as conversas da sua conta.";
  if (clearFilterButton) clearFilterButton.hidden = activeFilters.size === 0;
}));
inboxSearch?.addEventListener("input", renderInbox);

document.querySelector("#contact-favorite")?.addEventListener("click", async () => {
  const conversation = getConversation(activeConversationId);
  const button = document.querySelector("#contact-favorite");
  if (!conversation || !button) return;
  const nextValue = !conversation.favorite;
  button.disabled = true;
  try {
    await saveContactPatch(conversation, { favorite: nextValue });
    conversation.favorite = nextValue;
    syncContactSnapshot(conversation, { favorite: nextValue });
    renderThread(); renderInbox(); renderContacts();
    if (inboxFeedback) inboxFeedback.textContent = nextValue
      ? `${conversation.name} foi adicionado aos favoritos e a alteração foi salva.`
      : `${conversation.name} foi removido dos favoritos e a alteração foi salva.`;
  } catch (error) {
    showSaveError(error, "Não foi possível salvar o favorito.");
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#contact-priority")?.addEventListener("change", async (event) => {
  const conversation = getConversation(activeConversationId);
  if (!conversation) return;
  const select = event.target;
  const previous = conversation.priority || "none";
  const nextValue = select.value;
  select.disabled = true;
  try {
    await saveContactPatch(conversation, { priority: nextValue });
    conversation.priority = nextValue;
    syncContactSnapshot(conversation, { priority: nextValue });
    renderThread(); renderInbox(); renderContacts();
    if (inboxFeedback) inboxFeedback.textContent = `Classificação de ${conversation.name} salva: ${contactPriorityLabels[nextValue]}.`;
  } catch (error) {
    select.value = previous;
    showSaveError(error, "Não foi possível salvar a classificação.");
  } finally {
    select.disabled = false;
  }
});

document.querySelector("#contact-category")?.addEventListener("change", async (event) => {
  const conversation = getConversation(activeConversationId);
  if (!conversation) return;
  const select = event.target;
  const previous = conversation.category;
  const nextName = select.value;
  const category = categoryRecords.find((item) => item.name === nextName);
  if (!category) {
    select.value = previous;
    if (inboxFeedback) inboxFeedback.textContent = "Essa categoria ainda não foi sincronizada. Atualize a página e tente novamente.";
    return;
  }
  select.disabled = true;
  try {
    await saveContactPatch(conversation, { category_id: category.id });
    conversation.category = category.name;
    syncContactSnapshot(conversation, { category_id: category.id });
    renderCategoryManager();
    renderThread(); renderInbox(); renderContacts();
    if (inboxFeedback) inboxFeedback.textContent = `Categoria de ${conversation.name} salva: ${conversation.category}.`;
  } catch (error) {
    select.value = previous;
    showSaveError(error, "Não foi possível salvar a categoria.");
  } finally {
    select.disabled = false;
  }
});
document.querySelector("#thread-urgency")?.addEventListener("change", async (event) => {
  const conversation = getConversation(activeConversationId);
  if (!conversation) return;
  const select = event.target;
  const previous = conversation.urgency || "uninformed";
  const nextValue = select.value;
  select.disabled = true;
  try {
    await saveConversationPatch(conversation, { urgency: nextValue });
    conversation.urgency = nextValue;
    renderThread();
    renderInbox();
    updateDashboardCounts();
    if (inboxFeedback) inboxFeedback.textContent = `Urgência de ${conversation.name} salva: ${urgencyLabels[nextValue]}.`;
  } catch (error) {
    select.value = previous;
    showSaveError(error, "Não foi possível salvar a urgência.");
  } finally {
    select.disabled = false;
  }
});

const contactCreateForm = document.querySelector("#contact-create-form");
const contactCreateFeedback = document.querySelector("#contact-create-feedback");
const contactCreateCategory = document.querySelector("#contact-create-category");

function renderContactCreateCategories() {
  if (!contactCreateCategory) return;
  const selected = contactCreateCategory.value;
  contactCreateCategory.innerHTML = '<option value="">Sem categoria</option>' +
    categoryRecords.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join("");
  if (categoryRecords.some((item) => item.id === selected)) contactCreateCategory.value = selected;
}

contactCreateForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const nameInput = document.querySelector("#contact-create-name");
  const phoneInput = document.querySelector("#contact-create-phone");
  const notesInput = document.querySelector("#contact-create-notes");
  const submitButton = contactCreateForm.querySelector('button[type="submit"]');
  const name = nameInput?.value.trim();
  const phone = phoneInput?.value.trim() || null;
  const notes = notesInput?.value.trim() || null;
  const categoryId = contactCreateCategory?.value || null;
  if (!name) {
    if (contactCreateFeedback) contactCreateFeedback.textContent = "Informe o nome do contato.";
    nameInput?.focus();
    return;
  }
  if (submitButton) {
    submitButton.disabled = true;
    submitButton.textContent = "Salvando...";
  }
  try {
    const user = await verifyWorkspaceSession();
    const payload = { user_id: user.id, name, phone, notes, category_id: categoryId, favorite: false, priority: "none" };
    const { data, error } = await categorySupabase.from("contacts")
      .insert(payload)
.select("id, user_id, name, phone, notes, category_id, favorite, priority, created_at, deleted_at")
      .single();
    if (error) throw error;
    const contact = {
      id: data.id, name: data.name, initials: initialsForName(data.name), color: "",
      phone: data.phone || "", notes: data.notes || "", favorite: Boolean(data.favorite),
      priority: data.priority || "none", categoryId: data.category_id,
      category: categoryRecords.find((item) => item.id === data.category_id)?.name || "Sem categoria",
      deletedAt: null,
      conversation: null
    };
    workspaceContacts.push(contact);
    workspaceContacts.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    contactCreateForm.reset();
    renderContacts();
    if (contactCreateFeedback) contactCreateFeedback.textContent = `Contato "${data.name}" salvo na sua conta. Nenhuma conversa foi criada.`;
  } catch (error) {
    console.error("Luisi contact create:", error);
    if (contactCreateFeedback) contactCreateFeedback.textContent = error?.message || "Não foi possível salvar o contato. Tente novamente.";
  } finally {
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = "Salvar contato";
    }
  }
});

contactsFilter?.addEventListener("change", renderContacts);
document.querySelector("#show-active-contacts")?.addEventListener("click", () => { showingDeletedContacts = false; renderContacts(); });
document.querySelector("#show-deleted-contacts")?.addEventListener("click", () => { showingDeletedContacts = true; renderContacts(); });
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

document.querySelector("#thread-mode")?.addEventListener("click", async (event) => {
  const conversation = getConversation(activeConversationId);
  const button = event.currentTarget;
  if (!conversation || !button) return;
  const nextMode = conversation.mode === "manual" ? "automatic" : "manual";
  button.disabled = true;
  try {
    await saveConversationPatch(conversation, { mode: nextMode });
    conversation.mode = nextMode;
    renderThread();
    renderInbox();
    if (inboxFeedback) inboxFeedback.textContent = nextMode === "manual"
      ? `Atendimento manual ativado para ${conversation.name} e salvo.`
      : `Atendimento automático reativado para ${conversation.name} e salvo.`;
  } catch (error) {
    showSaveError(error, "Não foi possível salvar o modo de atendimento.");
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#thread-resolve")?.addEventListener("click", async (event) => {
  const conversation = getConversation(activeConversationId);
  const button = event.currentTarget;
  if (!conversation || !button) return;
  const nextStatus = conversation.status === "resolved" ? "open" : "resolved";
  button.disabled = true;
  try {
    await saveConversationPatch(conversation, nextStatus === "resolved"
      ? { status: nextStatus, needs_reply: false }
      : { status: nextStatus });
    conversation.status = nextStatus;
    if (nextStatus === "resolved") conversation.needsReply = false;
    renderThread();
    renderInbox();
    updateDashboardCounts();
    if (inboxFeedback) inboxFeedback.textContent = nextStatus === "resolved"
      ? `Conversa com ${conversation.name} encerrada e salva.`
      : `Conversa com ${conversation.name} reaberta e salva.`;
  } catch (error) {
    showSaveError(error, "Não foi possível salvar o status da conversa.");
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#insert-quick-reply")?.addEventListener("click", () => {
  const select = document.querySelector("#quick-reply-select");
  const input = document.querySelector("#reply-input");
  const item = loadQuickReplies().find((reply) => reply.id === select?.value);
  const feedback = document.querySelector("#quick-reply-feedback");
  if (!item || !input) return;
  const separator = input.value.trim() ? "\\n" : "";
  input.value = input.value + separator + item.text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  if (feedback) feedback.textContent = `"${item.title}" inserida no campo de resposta.`;
  input.focus();
});

document.querySelector("#save-quick-reply")?.addEventListener("click", () => {
  const title = window.prompt("Nome curto para esta resposta rápida:");
  if (title === null) return;
  const cleanTitle = title.trim();
  if (!cleanTitle || cleanTitle.length > 40) {
    window.alert("Use um nome entre 1 e 40 caracteres.");
    return;
  }
  const text = window.prompt("Digite o texto da resposta rápida:");
  if (text === null) return;
  const cleanText = text.trim();
  if (!cleanText || cleanText.length > 1000) {
    window.alert("A resposta precisa ter entre 1 e 1.000 caracteres.");
    return;
  }
  const items = loadQuickReplies();
  if (items.length >= 30) {
    window.alert("Você já atingiu o limite de 30 respostas rápidas.");
    return;
  }
  if (items.some((item) => item.title.toLocaleLowerCase("pt-BR") === cleanTitle.toLocaleLowerCase("pt-BR"))) {
    window.alert("Já existe uma resposta rápida com esse nome.");
    return;
  }
  items.push({ id: `qr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, title: cleanTitle, text: cleanText });
  const saved = saveQuickReplies(items);
  renderQuickReplies();
  const select = document.querySelector("#quick-reply-select");
  if (saved && select) select.value = items[items.length - 1].id;
  const feedback = document.querySelector("#quick-reply-feedback");
  if (feedback) feedback.textContent = saved ? "Resposta rápida salva neste dispositivo." : "Não foi possível salvar neste navegador.";
});

document.querySelector("#delete-quick-reply")?.addEventListener("click", () => {
  const select = document.querySelector("#quick-reply-select");
  const selected = loadQuickReplies().find((item) => item.id === select?.value);
  if (!selected) return;
  if (!window.confirm(`Excluir a resposta rápida "${selected.title}"?`)) return;
  const remaining = loadQuickReplies().filter((item) => item.id !== selected.id);
  const saved = saveQuickReplies(remaining);
  renderQuickReplies();
  const feedback = document.querySelector("#quick-reply-feedback");
  if (feedback) feedback.textContent = saved ? "Resposta rápida excluída." : "Não foi possível atualizar as respostas neste navegador.";
});

document.querySelector("#reply-input")?.addEventListener("input", (event) => {
  const conversation = getConversation(activeConversationId);
  if (!conversation) return;
  const saved = saveReplyDraft(conversation.id, event.target.value);
  const draftStatus = document.querySelector("#reply-draft-status");
  if (draftStatus) draftStatus.textContent = saved
    ? (event.target.value ? "Rascunho salvo neste dispositivo." : "Campo limpo.")
    : "Não foi possível salvar o rascunho neste navegador.";
});

document.querySelector("#reply-form")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const conversation = getConversation(activeConversationId);
  const input = document.querySelector("#reply-input");
  const form = event.currentTarget;
  const submitButton = form.querySelector('button[type="submit"]');
  const messageText = input?.value.trim();
  if (!conversation || !messageText || !workspaceUserId) return;
  if (submitButton) {
    submitButton.disabled = true;
    submitButton.textContent = "Salvando...";
  }
  try {
    const user = await verifyWorkspaceSession();
    const { data: inserted, error: insertError } = await categorySupabase
      .from("messages")
      .insert({
        user_id: user.id,
        conversation_id: conversation.id,
        sender: "owner",
        content: messageText
      })
      .select("id, sender, content, created_at")
      .single();
    if (insertError) throw insertError;

    const nextMode = "manual";
    try {
      await saveConversationPatch(conversation, { needs_reply: false, status: "open", mode: nextMode });
    } catch (updateError) {
      console.error("Luisi reply conversation update:", updateError);
      if (inboxFeedback) inboxFeedback.textContent = "A resposta foi salva no histórico, mas não foi possível atualizar o status da conversa. Atualize a página para conferir.";
    }

    conversation.messages.push({
      id: inserted.id,
      from: inserted.sender,
      text: inserted.content,
      time: formatMessageTime(inserted.created_at),
      createdAt: inserted.created_at
    });
    conversation.needsReply = false;
    conversation.status = "open";
    conversation.mode = nextMode;
    input.value = "";
    saveReplyDraft(conversation.id, "");
    const draftStatus = document.querySelector("#reply-draft-status");
    if (draftStatus) draftStatus.textContent = "Resposta adicionada ao histórico.";
    renderThread();
    renderInbox();
    updateDashboardCounts();
    if (inboxFeedback && !inboxFeedback.textContent.includes("A resposta foi salva no histórico")) {
      inboxFeedback.textContent = "Resposta salva no histórico do Luisi. Ela ainda não foi enviada pelo WhatsApp.";
    }
  } catch (error) {
    showSaveError(error, "Não foi possível salvar a resposta.");
  } finally {
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = "Adicionar resposta";
    }
  }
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
renderQuickReplies();
renderCategoryManager();
renderContacts();
updateDashboardCounts();
