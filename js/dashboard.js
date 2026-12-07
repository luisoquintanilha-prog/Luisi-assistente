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

const messageFilters = {
  urgent: { title: "Mensagens urgentes", description: "Filtro selecionado: conversas marcadas como urgentes." },
  unread: { title: "Mensagens não lidas", description: "Filtro selecionado: conversas que ainda não foram visualizadas." },
  waiting: { title: "Mensagens aguardando retorno", description: "Filtro selecionado: conversas que precisam de uma resposta." },
  resolved: { title: "Mensagens resolvidas", description: "Filtro selecionado: conversas encerradas ou resolvidas." }
};

function showPage(page, filter = null) {
  pageSections.forEach((section) => {
    section.classList.toggle("is-active", section.dataset.section === page);
  });

  navLinks.forEach((link) => {
    if (link.dataset.page === page && !link.hasAttribute("data-filter")) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });

  if (pageTitle) pageTitle.textContent = pageNames[page] || "Painel";

  if (page === "messages") {
    const selectedFilter = messageFilters[filter];
    if (filterTitle) filterTitle.textContent = selectedFilter?.title || "Todas as conversas";
    if (filterDescription) {
      filterDescription.textContent = selectedFilter?.description || "Exibindo todas as conversas de demonstração.";
    }
    if (clearFilterButton) clearFilterButton.hidden = !selectedFilter;
  }

  sidebar?.classList.remove("is-open");
  menuButton?.setAttribute("aria-expanded", "false");
}

navLinks.forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    showPage(link.dataset.page, link.dataset.filter || null);
  });
});

clearFilterButton?.addEventListener("click", () => showPage("messages"));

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
    const message = button.dataset.demoAction;
    const feedback = document.querySelector("#demo-feedback");
    if (feedback) feedback.textContent = message;
  });
});
