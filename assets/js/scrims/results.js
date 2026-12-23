
(function () {
  let allScrims = [];
  let currentResults = [];
  let selectedMatchId = "all";
  let sortBy = "total_points";

  function getClient() {
    return window.BattleXtremeSupabase && window.BattleXtremeSupabase.client;
  }

  function renderResults() {
    const tbody = document.getElementById("results-table-body");
    const wrapper = document.getElementById("results-table-wrapper");
    const emptyEl = document.getElementById("results-empty");
    const sortButtons = document.querySelectorAll("#results-sort-controls [data-result-sort]");
    if (!tbody) return;

    const filtered = currentResults.filter(function (r) {
      return selectedMatchId === "all" || r.scrim_match_id === selectedMatchId;
    });

    const sorted = filtered.slice().sort(function (a, b) {
      if (sortBy === "placement_points") {
        const diff = (Number(b.placement_points) || 0) - (Number(a.placement_points) || 0);
        if (diff !== 0) return diff;
        return (Number(b.total_points) || 0) - (Number(a.total_points) || 0);
      }
      if (sortBy === "kill_points") {
        const diff = (Number(b.kill_points) || 0) - (Number(a.kill_points) || 0);
        if (diff !== 0) return diff;
        return (Number(b.total_points) || 0) - (Number(a.total_points) || 0);
      }
      const diff = (Number(b.total_points) || 0) - (Number(a.total_points) || 0);
      if (diff !== 0) return diff;
      return (Number(a.placement) || 999) - (Number(b.placement) || 999);
    });

    sortButtons.forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-result-sort") === sortBy);
    });

    tbody.innerHTML = "";
    if (!sorted.length) {
      wrapper.classList.add("is-hidden");
      emptyEl.classList.remove("is-hidden");
      return;
    }

    wrapper.classList.remove("is-hidden");
    emptyEl.classList.add("is-hidden");

    sorted.forEach(function (r) {
      const tr = document.createElement("tr");
      tr.innerHTML =
        "<td></td><td></td><td><strong></strong></td><td></td><td></td><td></td><td></td><td><strong></strong></td>";
      const cells = tr.querySelectorAll("td");
      cells[0].textContent = "Match #" + r.match_number + " (" + r.map + ")";
      cells[1].textContent = "#" + String(r.slot_number).padStart(2, "0");
      cells[2].querySelector("strong").textContent = r.team_name;
      cells[3].textContent = "#" + r.placement;
      cells[4].textContent = String(r.kills);
      cells[5].textContent = String(r.placement_points);
      cells[6].textContent = String(r.kill_points);
      cells[7].querySelector("strong").textContent = String(r.total_points);
      tbody.appendChild(tr);
    });
  }

  async function loadResultsForScrim(scrimId) {
    const client = getClient();
    const loadingEl = document.getElementById("results-loading");
    const errorEl = document.getElementById("results-error");
    const matchSel = document.getElementById("results-single-match-filter");

    selectedMatchId = "all";
    if (!client || !scrimId) {
      currentResults = [];
      if (matchSel) matchSel.innerHTML = '<option value="all">All Matches</option>';
      renderResults();
      return;
    }

    if (loadingEl) loadingEl.classList.remove("is-hidden");
    try {
      const [matchesRes, resultsRes] = await Promise.all([
        client
          .from("scrim_matches")
          .select("id, match_number, map")
          .eq("scrim_id", scrimId)
          .order("match_number", { ascending: true }),
        client.rpc("get_scrim_match_published_results", {
          p_scrim_id: scrimId,
          p_scrim_match_id: null,
        }),
      ]);

      if (matchSel) {
        matchSel.innerHTML = '<option value="all">All Matches</option>';
        (matchesRes.data || []).forEach(function (m) {
          const opt = document.createElement("option");
          opt.value = m.id;
          opt.textContent = "#" + m.match_number + " Match (" + m.map + ")";
          matchSel.appendChild(opt);
        });
      }

      if (resultsRes.error) {
        if (errorEl) {
          errorEl.textContent = resultsRes.error.message;
          errorEl.classList.remove("is-hidden");
        }
        return;
      }
      currentResults = resultsRes.data || [];
      renderResults();
    } finally {
      if (loadingEl) loadingEl.classList.add("is-hidden");
    }
  }

  async function initResultsPage() {
    const client = getClient();
    const sel = document.getElementById("results-match-filter");
    const loadingEl = document.getElementById("results-loading");
    if (!client || !sel) return;

    const { data } = await client
      .from("scrims")
      .select("id, title, status")
      .neq("status", "Draft")
      .order("created_at", { ascending: false });

    allScrims = data || [];
    sel.innerHTML = "";

    if (!allScrims.length) {
      sel.innerHTML = '<option value="">No Scrims Available</option>';
      if (loadingEl) loadingEl.classList.add("is-hidden");
      renderResults();
      return;
    }

    allScrims.forEach((s) => {
      const opt = document.createElement("option");
      opt.value = s.id;
      opt.textContent = s.title + " (" + s.status + ")";
      sel.appendChild(opt);
    });

    await loadResultsForScrim(allScrims[0].id);
  }

  document.addEventListener("DOMContentLoaded", function () {
    const scrimSel = document.getElementById("results-match-filter");
    if (scrimSel) scrimSel.addEventListener("change", () => loadResultsForScrim(scrimSel.value));

    const matchSel = document.getElementById("results-single-match-filter");
    if (matchSel) {
      matchSel.addEventListener("change", () => {
        selectedMatchId = matchSel.value;
        renderResults();
      });
    }

    document.querySelectorAll("#results-sort-controls [data-result-sort]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sortBy = btn.getAttribute("data-result-sort");
        renderResults();
      });
    });

    initResultsPage();
  });
})();
