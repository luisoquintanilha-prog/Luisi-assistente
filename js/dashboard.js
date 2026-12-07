const navLinks = document.querySelectorAll("[data-page]");
const pageSections = document.querySelectorAll("[data-section]");
const pageTitle = document.querySelector("#page-title");
const sidebar = document.querySelector(".sidebar");
const menuButton = document.querySelector("#mobile-menu-button");
const pageNames = {
  overview: "Visão geral",
  messages: "Central de mensagens",
  contacts: "Contatos",
  automations: "Automações",
  settings: "Configurações"
};

function showPage(page) {
  pageSections.forEach((section) => {
    section.classList.toggle("is-active", section.dataset.section === page);
  });
  navLinks.forEach((link) => {
    if (link.dataset.page === page) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  if (pageTitle) pageTitle.textContent = pageNames[page] || "Painel";
  sidebar?.classList.remove("is-open");
}

navLinks.forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    showPage(link.dataset.page);
  });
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
    const message = button.dataset.demoAction;
    const feedback = document.querySelector("#demo-feedback");
    if (feedback) feedback.textContent = message;
  });
});
