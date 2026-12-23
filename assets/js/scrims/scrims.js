
(function () {
  let allScrims = [];
  let teamCountsMap = {};
  let scrimMapsMap = {};
  let currentUser = null;
  let currentProfile = null;
  let activeFilter = "all";
  let activeJoinScrim = null;
  let detailScrim = null;
  let detailMatches = [];
  let detailSquads = [];
  let detailStandings = [];

  function getClient() {
    return window.BattleXtremeSupabase && window.BattleXtremeSupabase.client;
  }

  function showAlert(id, msg, type) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = msg;
    el.className = "form-alert " + (type ? "form-alert-" + type : "");
    el.classList.remove("is-hidden");
  }

  function clearAlert(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = "";
    el.classList.add("is-hidden");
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
  async function openJoinModal(scrim) {
    const modal = document.getElementById("team-join-modal");
    if (!modal) return;

    const client = getClient();
    if (client && !currentUser) {
      const { data } = await client.auth.getSession();
      currentUser = data && data.session ? data.session.user : null;
    }

    if (!currentUser) {
      const currentPage = window.location.pathname.split("/").pop() + window.location.search;
      window.location.href = "login.html?redirect=" + encodeURIComponent(currentPage);
      return;
    }

    activeJoinScrim = scrim;
    clearAlert("team-join-message");
    document.getElementById("team-join-form").reset();
    document.getElementById("team-join-confirm-btn").disabled = false;
    document.getElementById("team-join-confirm-btn").textContent = "CONFIRM TEAM REGISTRATION";

    const regCount = teamCountsMap[scrim.id] || 0;
    const remaining = Math.max(0, Number(scrim.maximum_teams) - regCount);

    document.getElementById("join-scrim-name").textContent = scrim.title;
    document.getElementById("join-scrim-deadline").textContent = formatDateTime(scrim.registration_close_at);
    document.getElementById("join-scrim-slots").textContent = remaining + " / " + scrim.maximum_teams + " Slots Remaining";
    if (client && !currentProfile) {
      const { data: prof } = await client
        .from("profiles")
        .select("full_name, bgmi_ign, bgmi_id")
        .eq("id", currentUser.id)
        .single();
      currentProfile = prof || null;
    }

    const meta = currentUser.user_metadata || {};
    document.getElementById("cap-name").value = (currentProfile && currentProfile.full_name) || meta.full_name || "";
    document.getElementById("cap-ign").value = (currentProfile && currentProfile.bgmi_ign) || meta.bgmi_ign || "";
    document.getElementById("cap-id").value = (currentProfile && currentProfile.bgmi_id) || meta.bgmi_id || "";

    modal.classList.remove("is-hidden");
    modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }

  function closeJoinModal() {
    const modal = document.getElementById("team-join-modal");
    if (!modal) return;
    activeJoinScrim = null;
    modal.classList.add("is-hidden");
    modal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  }

  function initJoinModalForm() {
    const form = document.getElementById("team-join-form");
    const submitBtn = document.getElementById("team-join-confirm-btn");
    if (!form) return;

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      clearAlert("team-join-message");
      if (!activeJoinScrim) return;

      const teamName = document.getElementById("join-team-name").value.trim();
      const players = [
        {
          player_name: document.getElementById("cap-name").value.trim(),
          bgmi_ign: document.getElementById("cap-ign").value.trim(),
          bgmi_id: document.getElementById("cap-id").value.trim(),
          is_captain: true,
        },
        {
          player_name: document.getElementById("tm1-name").value.trim(),
          bgmi_ign: document.getElementById("tm1-ign").value.trim(),
          bgmi_id: document.getElementById("tm1-id").value.trim(),
          is_captain: false,
        },
        {
          player_name: document.getElementById("tm2-name").value.trim(),
          bgmi_ign: document.getElementById("tm2-ign").value.trim(),
          bgmi_id: document.getElementById("tm2-id").value.trim(),
          is_captain: false,
        },
        {
          player_name: document.getElementById("tm3-name").value.trim(),
          bgmi_ign: document.getElementById("tm3-ign").value.trim(),
          bgmi_id: document.getElementById("tm3-id").value.trim(),
          is_captain: false,
        },
      ];

      if (!teamName || teamName.length < 2) {
        showAlert("team-join-message", "Please enter a valid Team Name (at least 2 characters).", "error");
        return;
      }

      const seenIds = {};
      for (let i = 0; i < players.length; i++) {
        const p = players[i];
        if (!p.player_name || !p.bgmi_ign || !p.bgmi_id) {
          showAlert("team-join-message", "All 4 players (Captain + 3 Teammates) must have Name, BGMI IGN, and BGMI ID.", "error");
          return;
        }
        if (!/^\d{6,15}$/.test(p.bgmi_id)) {
          showAlert("team-join-message", "Each BGMI ID must be 6â€“15 digits (" + p.player_name + ").", "error");
          return;
        }
        if (seenIds[p.bgmi_id]) {
          showAlert("team-join-message", "Duplicate BGMI ID (" + p.bgmi_id + ") is not allowed inside the same squad.", "error");
          return;
        }
        seenIds[p.bgmi_id] = true;
      }

      const client = getClient();
      if (!client) return;

      submitBtn.disabled = true;
      submitBtn.textContent = "Registering Team...";

      try {
        const { data, error } = await client.rpc("register_scrim_team", {
          p_scrim_id: activeJoinScrim.id,
          p_team_name: teamName,
          p_players: players,
        });

        if (error) {
          showAlert("team-join-message", error.message, "error");
          submitBtn.disabled = false;
          submitBtn.textContent = "CONFIRM TEAM REGISTRATION";
          return;
        }

        const slotStr = String(data.slot_number).padStart(2, "0");
        showAlert(
          "team-join-message",
          "Your team has successfully joined " + activeJoinScrim.title + ". Your assigned slot is #" + slotStr + ".",
          "success"
        );
        submitBtn.textContent = "Registered (Slot #" + slotStr + ")";

        if (document.getElementById("scrims-grid")) await loadPublicScrims();
        if (document.getElementById("scrim-details-root")) await loadScrimDetailsPage();
      } catch (err) {
        showAlert("team-join-message", "Failed to register team. Please try again.", "error");
        submitBtn.disabled = false;
        submitBtn.textContent = "CONFIRM TEAM REGISTRATION";
      }
    });

    document.querySelectorAll("[data-join-modal-close]").forEach((btn) => {
      btn.addEventListener("click", closeJoinModal);
    });
  }
  function createScrimCard(scrim, isHomePage) {
    const regCount = teamCountsMap[scrim.id] || 0;
    const maxTeams = Number(scrim.maximum_teams) || 0;
    const canJoin = scrim.status === "Registration Open" && regCount < maxTeams;
    const mapsList = scrimMapsMap[scrim.id] || "Erangel, Miramar";
    const detailsHref = (isHomePage ? "pages/" : "") + "scrim-details.html?id=" + encodeURIComponent(scrim.id);

    const card = document.createElement("article");
    card.className = "card";

    if (scrim.banner_url) {
      const img = document.createElement("img");
      img.src = scrim.banner_url;
      img.alt = scrim.title + " Banner";
      img.className = "scrim-banner-img";
      card.appendChild(img);
    }

    const header = document.createElement("div");
    header.className = "card-header";
    header.innerHTML =
      '<span class="badge">Entry: FREE</span>' +
      '<span class="badge badge-secondary">' + scrim.status + "</span>";

    const title = document.createElement("h3");
    title.className = "card-title";
    title.textContent = scrim.title;

    const meta = document.createElement("div");
    meta.className = "card-meta";
    meta.innerHTML =
      '<div><span class="meta-label">Total Matches</span><span class="meta-value"></span></div>' +
      '<div><span class="meta-label">Maps</span><span class="meta-value"></span></div>' +
      '<div><span class="meta-label">Reg. Deadline</span><span class="meta-value"></span></div>' +
      '<div><span class="meta-label">Teams</span><span class="meta-value"></span></div>' +
      '<div style="grid-column: 1 / -1;"><span class="meta-label">Prize Pool</span><span class="meta-value"></span></div>';

    const vals = meta.querySelectorAll(".meta-value");
    vals[0].textContent = scrim.number_of_matches + " Matches";
    vals[1].textContent = mapsList;
    vals[2].textContent = formatDateTime(scrim.registration_close_at);
    vals[3].textContent = regCount + " / " + maxTeams + " Teams";
    vals[4].textContent = "INR " + (Number(scrim.prize_pool) || 0).toFixed(0);

    const footer = document.createElement("div");
    footer.className = "card-footer";

    const viewLink = document.createElement("a");
    viewLink.href = detailsHref;
    viewLink.className = "btn btn-secondary btn-sm";
    viewLink.textContent = "VIEW";

    footer.appendChild(viewLink);

    if (!isHomePage) {
      const joinBtn = document.createElement("button");
      joinBtn.type = "button";
      joinBtn.className = "btn btn-primary btn-sm";
      joinBtn.textContent = "JOIN";
      joinBtn.disabled = !canJoin;
      joinBtn.addEventListener("click", () => openJoinModal(scrim));
      footer.appendChild(joinBtn);
    }

    card.appendChild(header);
    card.appendChild(title);
    card.appendChild(meta);
    card.appendChild(footer);
    return card;
  }

  function renderPublicScrims() {
    const grid = document.getElementById("scrims-grid");
    const emptyEl = document.getElementById("scrims-empty");
    const filterBtns = document.querySelectorAll("#scrim-filters [data-filter]");
    if (!grid) return;

    const filtered = allScrims.filter((s) => {
      if (activeFilter === "all") return true;
      return s.status === activeFilter;
    });

    filterBtns.forEach((btn) => {
      const active = btn.getAttribute("data-filter") === activeFilter;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    grid.innerHTML = "";
    if (!filtered.length) {
      if (emptyEl) emptyEl.classList.remove("is-hidden");
      return;
    }
    if (emptyEl) emptyEl.classList.add("is-hidden");

    filtered.forEach((scrim) => grid.appendChild(createScrimCard(scrim, false)));
  }

  async function loadPublicScrims() {
    const grid = document.getElementById("scrims-grid");
    const homeGrid = document.getElementById("featured-scrims-grid");
    if (!grid && !homeGrid) return;

    const client = getClient();
    const loadingId = grid ? "scrims-loading" : "featured-scrims-loading";
    const errorId = grid ? "scrims-error" : "featured-scrims-error";
    const loadingEl = document.getElementById(loadingId);

    if (!client) {
      showAlert(errorId, "Supabase is not configured.", "error");
      if (loadingEl) loadingEl.classList.add("is-hidden");
      return;
    }

    if (loadingEl) loadingEl.classList.remove("is-hidden");
    clearAlert(errorId);

    try {
      const [scrimsRes, countsRes, mapsRes] = await Promise.all([
        client
          .from("scrims")
          .select("*")
          .neq("status", "Draft")
          .order("registration_close_at", { ascending: true }),
        client.rpc("get_scrim_team_counts"),
        client.from("scrim_matches").select("scrim_id, map"),
      ]);

      if (scrimsRes.error) {
        showAlert(errorId, scrimsRes.error.message, "error");
        return;
      }

      teamCountsMap = {};
      (countsRes.data || []).forEach((r) => {
        teamCountsMap[r.scrim_id] = Number(r.registered_teams) || 0;
      });

      scrimMapsMap = {};
      (mapsRes.data || []).forEach((m) => {
        if (!scrimMapsMap[m.scrim_id]) scrimMapsMap[m.scrim_id] = [];
        if (!scrimMapsMap[m.scrim_id].includes(m.map)) {
          scrimMapsMap[m.scrim_id].push(m.map);
        }
      });
      Object.keys(scrimMapsMap).forEach((k) => {
        scrimMapsMap[k] = scrimMapsMap[k].join(", ");
      });

      allScrims = scrimsRes.data || [];

      if (grid) renderPublicScrims();
      if (homeGrid) {
        homeGrid.innerHTML = "";
        const emptyHome = document.getElementById("featured-scrims-empty");
        const featured = allScrims.slice(0, 3);
        if (!featured.length) {
          if (emptyHome) emptyHome.classList.remove("is-hidden");
        } else {
          if (emptyHome) emptyHome.classList.add("is-hidden");
          featured.forEach((s) => homeGrid.appendChild(createScrimCard(s, true)));
        }
      }
    } finally {
      if (loadingEl) loadingEl.classList.add("is-hidden");
    }
  }
  async function loadScrimDetailsPage() {
    const root = document.getElementById("scrim-details-root");
    if (!root) return;

    const params = new URLSearchParams(window.location.search);
    const scrimId = params.get("id");
    const client = getClient();
    const loadingEl = document.getElementById("details-loading");

    if (!scrimId || !client) {
      showAlert("details-error", "Invalid scrim link or Supabase not configured.", "error");
      if (loadingEl) loadingEl.classList.add("is-hidden");
      return;
    }

    if (loadingEl) loadingEl.classList.remove("is-hidden");

    try {
      const [scrimRes, matchesRes, squadsRes, standingsRes, countsRes] = await Promise.all([
        client.from("scrims").select("*").eq("id", scrimId).single(),
        client.from("scrim_matches").select("*").eq("scrim_id", scrimId).order("match_number", { ascending: true }),
        client.rpc("get_scrim_public_squads", { p_scrim_id: scrimId }),
        client.rpc("get_scrim_standings", { p_scrim_id: scrimId }),
        client.rpc("get_scrim_team_counts"),
      ]);

      if (scrimRes.error || !scrimRes.data) {
        showAlert("details-error", "Scrim not found.", "error");
        return;
      }

      teamCountsMap = {};
      (countsRes.data || []).forEach((r) => {
        teamCountsMap[r.scrim_id] = Number(r.registered_teams) || 0;
      });

      detailScrim = scrimRes.data;
      detailMatches = matchesRes.data || [];
      detailSquads = squadsRes.data || [];
      detailStandings = standingsRes.data || [];

      renderScrimDetailsHeader();
      renderHomeTab();
      renderSquadsTab();
      await renderPointsTab();
      renderInfoTab();

      root.classList.remove("is-hidden");
    } finally {
      if (loadingEl) loadingEl.classList.add("is-hidden");
    }
  }

  function renderScrimDetailsHeader() {
    const s = detailScrim;
    const regCount = teamCountsMap[s.id] || 0;
    const canJoin = s.status === "Registration Open" && regCount < s.maximum_teams;

    document.getElementById("detail-title").textContent = s.title;
    document.getElementById("detail-status-badge").textContent = s.status;
    document.getElementById("detail-description").textContent = s.description || "BGMI Squad Scrim Competition";

    const bannerEl = document.getElementById("detail-banner-img");
    if (bannerEl) {
      if (s.banner_url) {
        bannerEl.src = s.banner_url;
        bannerEl.classList.remove("is-hidden");
      } else {
        bannerEl.classList.add("is-hidden");
      }
    }

    const joinBtn = document.getElementById("detail-join-btn");
    if (joinBtn) {
      joinBtn.disabled = !canJoin;
      joinBtn.textContent = canJoin ? "JOIN SCRIM (FREE)" : "Registration " + s.status;
      joinBtn.onclick = () => openJoinModal(s);
    }
  }

  function renderHomeTab() {
    const s = detailScrim;
    const regCount = teamCountsMap[s.id] || 0;
    const available = Math.max(0, s.maximum_teams - regCount);

    document.getElementById("home-reg-deadline").textContent = formatDateTime(s.registration_close_at);
    document.getElementById("home-teams-count").textContent = regCount + " / " + s.maximum_teams + " Teams";
    document.getElementById("home-available-slots").textContent = available + " Available Slots";
    document.getElementById("home-prize-pool").textContent =
      "INR " + (Number(s.prize_pool) || 0).toFixed(0) + " (Top " + s.prize_winner_count + " Teams Eligible)";

    const schedGrid = document.getElementById("home-schedule-grid");
    schedGrid.innerHTML = "";
    detailMatches.forEach((m) => {
      const card = document.createElement("article");
      card.className = "card";
      card.innerHTML =
        '<div class="card-header"><span class="badge">MATCH ' +
        m.match_number +
        '</span><span class="badge badge-secondary">' +
        m.status +
        "</span></div>" +
        '<div class="card-meta">' +
        '<div><span class="meta-label">Map</span><span class="meta-value">' + m.map + "</span></div>" +
        '<div><span class="meta-label">Date</span><span class="meta-value">' + m.match_date + "</span></div>" +
        '<div><span class="meta-label">Start Time</span><span class="meta-value">' + formatTime(m.match_start_time) + "</span></div>" +
        '<div><span class="meta-label">IDP Release</span><span class="meta-value">' + formatTime(m.idp_release_time) + "</span></div>" +
        "</div>";
      schedGrid.appendChild(card);
    });
  }

  function renderSquadsTab() {
    const grid = document.getElementById("squads-list-grid");
    const emptyEl = document.getElementById("squads-empty");
    const searchIn = document.getElementById("squads-search-input");
    if (!grid) return;

    const q = (searchIn ? searchIn.value : "").trim().toLowerCase();
    const filtered = detailSquads.filter((sq) =>
      !q || (sq.team_name || "").toLowerCase().includes(q)
    );

    grid.innerHTML = "";
    if (!filtered.length) {
      if (emptyEl) emptyEl.classList.remove("is-hidden");
      return;
    }
    if (emptyEl) emptyEl.classList.add("is-hidden");

    filtered.forEach((sq) => {
      const card = document.createElement("article");
      card.className = "card";
      card.innerHTML =
        '<div class="card-header"><span class="badge">Slot #' +
        String(sq.slot_number).padStart(2, "0") +
        '</span><span class="badge badge-secondary">' +
        sq.registration_status +
        "</span></div>" +
        '<h3 class="card-title"></h3>' +
        '<p class="card-text"></p>' +
        '<div class="roster-list"></div>';

      card.querySelector(".card-title").textContent = sq.team_name;
      card.querySelector(".card-text").textContent = "Captain: " + sq.captain_name;

      const roster = card.querySelector(".roster-list");
      (sq.players || []).forEach((p) => {
        const item = document.createElement("div");
        item.className = "roster-item";
        item.innerHTML =
          "<span><strong>" + p.bgmi_ign + "</strong>" + (p.is_captain ? " (C)" : "") + "</span>" +
          "<span>ID: " + p.bgmi_id + "</span>";
        roster.appendChild(item);
      });

      grid.appendChild(card);
    });
  }

  async function renderPointsTab() {
    const client = getClient();
    const overallBody = document.getElementById("points-overall-body");
    const matchSel = document.getElementById("points-match-select");
    const publishedCountEl = document.getElementById("points-published-matches-count");
    overallBody.innerHTML = "";
    if (!detailStandings.length) {
      overallBody.innerHTML = '<tr><td colspan="5">No published match results yet.</td></tr>';
    } else {
      detailStandings.forEach((row, idx) => {
        const tr = document.createElement("tr");
        tr.innerHTML =
          "<td>#" + (idx + 1) + "</td>" +
          "<td><strong>" + row.team_name + "</strong> (Slot #" + String(row.slot_number).padStart(2, "0") + ")</td>" +
          "<td>" + row.matches_played + "</td>" +
          "<td>" + row.total_kills + "</td>" +
          "<td><strong>" + row.total_points + "</strong></td>";
        overallBody.appendChild(tr);
      });
    }
    matchSel.innerHTML = '<option value="">-- Select a Match --</option>';
    detailMatches.forEach((m) => {
      const opt = document.createElement("option");
      opt.value = m.id;
      opt.textContent = "Match " + m.match_number + " â€” " + m.map + " (" + m.status + ")";
      matchSel.appendChild(opt);
    });

    const { data: pubRes } = await client.rpc("get_scrim_match_published_results", {
      p_scrim_id: detailScrim.id,
      p_scrim_match_id: null,
    });
    const uniquePubMatches = new Set((pubRes || []).map((r) => r.scrim_match_id));
    if (publishedCountEl) {
      publishedCountEl.textContent =
        "Standings include " + uniquePubMatches.size + " of " + detailMatches.length + " published matches.";
    }

    if (detailMatches.length) {
      matchSel.value = detailMatches[0].id;
      await loadSingleMatchPoints(detailMatches[0].id);
    }
  }

  async function loadSingleMatchPoints(matchId) {
    const tbody = document.getElementById("points-match-body");
    const client = getClient();
    if (!tbody || !client) return;

    if (!matchId) {
      tbody.innerHTML = '<tr><td colspan="7">Select a match to view points.</td></tr>';
      return;
    }

    const { data } = await client.rpc("get_scrim_match_published_results", {
      p_scrim_id: detailScrim.id,
      p_scrim_match_id: matchId,
    });

    const rows = data || [];
    tbody.innerHTML = "";
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="7">No published results for this match yet.</td></tr>';
      return;
    }

    rows.forEach((r, idx) => {
      const tr = document.createElement("tr");
      tr.innerHTML =
        "<td>#" + (idx + 1) + "</td>" +
        "<td><strong>" + r.team_name + "</strong></td>" +
        "<td>#" + r.placement + "</td>" +
        "<td>" + r.kills + "</td>" +
        "<td>" + r.placement_points + "</td>" +
        "<td>" + r.kill_points + "</td>" +
        "<td><strong>" + r.total_points + "</strong></td>";
      tbody.appendChild(tr);
    });
  }

  function renderInfoTab() {
    const s = detailScrim;
    document.getElementById("info-rules").textContent = s.rules || "Standard BGMI fair-play rules apply. Mobile devices only.";
    document.getElementById("info-help").textContent =
      s.help_information ||
      "Join using your 4-player squad on the Scrims page, check your assigned slot in SQUADS, follow match schedules in HOME, and contact the admin if you need assistance.";
    document.getElementById("info-checkin").textContent = s.check_in_instructions || "Be ready 10 minutes before IDP release time.";
    document.getElementById("info-eligibility").textContent = s.team_eligibility_conditions || "4-player squad registered before deadline.";

    const faqBox = document.getElementById("info-faqs");
    faqBox.innerHTML = "";
    const faqs = Array.isArray(s.faqs) ? s.faqs : [];
    if (!faqs.length) {
      faqBox.innerHTML = '<p class="card-text">No FAQs added for this scrim.</p>';
    } else {
      faqs.forEach((f) => {
        const div = document.createElement("div");
        div.className = "faq-item";
        div.innerHTML = "<strong></strong><p class='card-text' style='margin-top:0.25rem;'></p>";
        div.querySelector("strong").textContent = f.question;
        div.querySelector("p").textContent = f.answer;
        faqBox.appendChild(div);
      });
    }

    document.getElementById("info-prize-summary").textContent =
      "Total Prize Pool: INR " +
      (Number(s.prize_pool) || 0).toFixed(0) +
      " â€¢ Eligible Positions: Top " +
      s.prize_winner_count +
      " teams in Overall Scrim Standings.";
    document.getElementById("info-prize-instructions").textContent =
      (s.prize_distribution_instructions || "Prizes are distributed after manual screenshot verification.") +
      (s.prize_verification_requirements ? " Requirements: " + s.prize_verification_requirements : "");
  }

  document.addEventListener("DOMContentLoaded", function () {
    initJoinModalForm();
    loadPublicScrims();
    loadScrimDetailsPage();

    const filterBtns = document.querySelectorAll("#scrim-filters [data-filter]");
    filterBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        activeFilter = btn.getAttribute("data-filter");
        renderPublicScrims();
      });
    });

    const squadsSearch = document.getElementById("squads-search-input");
    if (squadsSearch) squadsSearch.addEventListener("input", renderSquadsTab);

    const pointsMatchSel = document.getElementById("points-match-select");
    if (pointsMatchSel) {
      pointsMatchSel.addEventListener("change", () => loadSingleMatchPoints(pointsMatchSel.value));
    }
    document.querySelectorAll("#scrim-details-tabs [data-tab-target]").forEach((tabBtn) => {
      tabBtn.addEventListener("click", () => {
        const target = tabBtn.getAttribute("data-tab-target");
        document.querySelectorAll("#scrim-details-tabs [data-tab-target]").forEach((b) => {
          b.classList.toggle("active", b === tabBtn);
        });
        document.querySelectorAll("[data-tab-panel]").forEach((panel) => {
          panel.classList.toggle("is-hidden", panel.getAttribute("data-tab-panel") !== target);
        });
      });
    });
  });
})();
