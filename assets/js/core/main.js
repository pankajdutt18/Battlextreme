
(function () {
  function showAlert(id, msg, type) {
    const el = typeof id === "string" ? document.getElementById(id) : id;
    if (!el) return;
    el.textContent = msg;
    el.className = "form-alert " + (type ? "form-alert-" + type : "");
    el.classList.remove("is-hidden");
  }

  function clearAlert(id) {
    const el = typeof id === "string" ? document.getElementById(id) : id;
    if (!el) return;
    el.textContent = "";
    el.classList.add("is-hidden");
  }

  function formatDate(isoStr) {
    if (!isoStr) return "â€”";
    try {
      return new Date(isoStr).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    } catch (e) {
      return isoStr;
    }
  }

  function formatDateTime(isoStr) {
    if (!isoStr) return "â€”";
    try {
      return new Date(isoStr).toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
    } catch (e) {
      return isoStr;
    }
  }

  function formatTime(timeStr) {
    if (!timeStr) return "â€”";
    const parts = timeStr.split(":");
    if (parts.length < 2) return timeStr;
    let h = parseInt(parts[0], 10);
    const m = parts[1];
    const ap = h >= 12 ? "PM" : "AM";
    h = h % 12 || 12;
    return h + ":" + m + " " + ap;
  }

  function initMobileNavigation() {
    const navToggle = document.getElementById("nav-toggle");
    const navMenu = document.getElementById("nav-menu");
    if (!navToggle || !navMenu) return;

    navToggle.addEventListener("click", function () {
      const isOpen = navMenu.classList.toggle("open");
      navToggle.setAttribute("aria-expanded", String(isOpen));
    });

    navMenu.querySelectorAll(".nav-link").forEach(function (link) {
      link.addEventListener("click", function () {
        navMenu.classList.remove("open");
        navToggle.setAttribute("aria-expanded", "false");
      });
    });
  }

  function initActiveNavLink() {
    const currentPath = window.location.pathname;
    const currentPage = currentPath.split("/").pop() || "index.html";
    document.querySelectorAll(".nav-menu .nav-link").forEach(function (link) {
      const href = link.getAttribute("href") || "";
      const linkPage = href.split("/").pop();
      link.classList.toggle("active", linkPage === currentPage);
    });
  }

  window.BattleXtremeUI = {
    showAlert: showAlert,
    clearAlert: clearAlert,
    formatDate: formatDate,
    formatDateTime: formatDateTime,
    formatTime: formatTime,
  };

  document.addEventListener("DOMContentLoaded", function () {
    initMobileNavigation();
    initActiveNavLink();
  });
})();
