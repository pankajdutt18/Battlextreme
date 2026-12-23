
(function () {
  let standings = [];
  let sortMode = "overall";

  function getClient() {
    return window.BattleXtremeSupabase && window.BattleXtremeSupabase.client;
  }

  function sortStandings(list, mode) {
    return list.slice().sort(function (a, b) {
      const ptsA = Number(a.total_points) || 0;
      const ptsB = Number(b.total_points) || 0;
      const killsA = Number(a.total_kills) || 0;
      const killsB = Number(b.total_kills) || 0;
      const bestA = Number(a.best_placement) || 999;
      const bestB = Number(b.best_placement) || 999;

      if (mode === "kills") {
        if (killsB !== killsA) return killsB - killsA;
        return ptsB - ptsA;
      }
      if (mode === "placement") {
        if (bestA !== bestB) return bestA - bestB;
        return ptsB - ptsA;
      }
      if (ptsB !== ptsA) return ptsB - ptsA;
      if (killsB !== killsA) return killsB - killsA;
      return bestA - bestB;
    });
  }

  function renderPodium(overallTopThree) {
    const podium = document.getElementById("leaderboard-podium");
    if (!podium) return;

    podium.innerHTML = "";
    if (!overallTopThree.length) {
      podium.classList.add("is-hidden");
      return;
    }

    podium.classList.remove("is-hidden");
    overallTopThree.slice(0, 3).forEach(function (team, idx) {
      const card = document.createElement("article");
      card.className = "card";
      card.innerHTML =
        '<div class="card-header"><span class="podium-rank">#' +
        (idx + 1) +
        ' Rank</span><span class="badge badge-secondary">Slot #' +
        String(team.slot_number).padStart(2, "0") +
        "</span></div>" +
        '<h3 class="card-title"></h3>' +
        '<p class="card-text"></p>' +
        '<div class="card-meta">' +
        '<div><span class="meta-label">Total Points</span><span class="meta-value"></span></div>' +
        '<div><span class="meta-label">Matches Played</span><span class="meta-value"></span></div>' +
        '<div><span class="meta-label">Total Kills</span><span class="meta-value"></span></div>' +
        '<div><span class="meta-label">Best Placement</span><span class="meta-value"></span></div>' +
        "</div>";

      card.querySelector(".card-title").textContent = team.team_name;
      card.querySelector(".card-text").textContent = team.scrim_title;
      const vals = card.querySelectorAll(".meta-value");
      vals[0].textContent = String(team.total_points);
      vals[1].textContent = String(team.matches_played);
      vals[2].textContent = String(team.total_kills);
      vals[3].textContent = "#" + team.best_placement;
      podium.appendChild(card);
    });
  }

  function renderLeaderboard() {
    const tbody = document.getElementById("leaderboard-table-body");
    const wrapper = document.getElementById("leaderboard-table-wrapper");
    const emptyEl = document.getElementById("leaderboard-empty");
    const sortButtons = document.querySelectorAll("#leaderboard-filters [data-sort]");
    if (!tbody) return;

    const overall = sortStandings(standings, "overall");
    renderPodium(overall);

    const sorted = sortStandings(standings, sortMode);
    sortButtons.forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-sort") === sortMode);
    });

    tbody.innerHTML = "";
    if (!sorted.length) {
      wrapper.classList.add("is-hidden");
      emptyEl.classList.remove("is-hidden");
      return;
    }

    wrapper.classList.remove("is-hidden");
    emptyEl.classList.add("is-hidden");

    sorted.forEach(function (t, idx) {
      const tr = document.createElement("tr");
      tr.innerHTML = "<td></td><td><strong></strong></td><td></td><td></td><td></td><td><strong></strong></td>";
      const cells = tr.querySelectorAll("td");
      cells[0].textContent = "#" + (idx + 1);
      cells[1].querySelector("strong").textContent = t.team_name + " (Slot #" + String(t.slot_number).padStart(2, "0") + ")";
      cells[2].textContent = t.scrim_title;
      cells[3].textContent = String(t.matches_played);
      cells[4].textContent = String(t.total_kills);
      cells[5].querySelector("strong").textContent = String(t.total_points);
      tbody.appendChild(tr);
    });
  }

  async function loadStandingsForScrim(scrimId) {
    const client = getClient();
    const loadingEl = document.getElementById("leaderboard-loading");
    const errorEl = document.getElementById("leaderboard-error");
    if (!client || !scrimId) {
      standings = [];
      renderLeaderboard();
      return;
    }

    if (loadingEl) loadingEl.classList.remove("is-hidden");
    try {
      const { data, error } = await client.rpc("get_scrim_standings", {
        p_scrim_id: scrimId,
      });
      if (error) {
        if (errorEl) {
          errorEl.textContent = error.message;
          errorEl.classList.remove("is-hidden");
        }
        return;
      }
      standings = data || [];
      renderLeaderboard();
    } finally {
      if (loadingEl) loadingEl.classList.add("is-hidden");
    }
  }

  async function initLeaderboard() {
    const client = getClient();
    const sel = document.getElementById("leaderboard-scrim-select");
    const loadingEl = document.getElementById("leaderboard-loading");
    if (!client || !sel) return;

    const { data: scrims } = await client
      .from("scrims")
      .select("id, title, status")
      .neq("status", "Draft")
      .order("created_at", { ascending: false });

    const list = scrims || [];
    sel.innerHTML = "";
    if (!list.length) {
      sel.innerHTML = '<option value="">No Scrims Available</option>';
      if (loadingEl) loadingEl.classList.add("is-hidden");
      renderLeaderboard();
      return;
    }

    list.forEach((s) => {
      const opt = document.createElement("option");
      opt.value = s.id;
      opt.textContent = s.title + " (" + s.status + ")";
      sel.appendChild(opt);
    });

    await loadStandingsForScrim(list[0].id);
  }

  document.addEventListener("DOMContentLoaded", function () {
    const sel = document.getElementById("leaderboard-scrim-select");
    if (sel) sel.addEventListener("change", () => loadStandingsForScrim(sel.value));

    document.querySelectorAll("#leaderboard-filters [data-sort]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sortMode = btn.getAttribute("data-sort");
        renderLeaderboard();
      });
    });

    initLeaderboard();
  });
})();
