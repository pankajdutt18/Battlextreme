
(function () {
  let currentAdminUser = null;
  let allPlayers = [];
  let allScrims = [];
  let allTeamRegs = [];
  let editingScrimId = null;
  let scheduleMatches = [];
  let faqItems = [];
  let pendingDeleteScrim = null;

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

  function toDatetimeLocalValue(isoStr) {
    if (!isoStr) return "";
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return (
      d.getFullYear() +
      "-" +
      pad(d.getMonth() + 1) +
      "-" +
      pad(d.getDate()) +
      "T" +
      pad(d.getHours()) +
      ":" +
      pad(d.getMinutes())
    );
  }
  async function loadOverviewStats() {
    const client = getClient();
    const loadingEl = document.getElementById("overview-loading");
    if (!client) return;

    clearAlert("overview-error");
    if (loadingEl) loadingEl.classList.remove("is-hidden");

    try {
      const [
        playersRes,
        scrimsRes,
        openScrimsRes,
        completedScrimsRes,
        teamsRes,
        matchesRes,
        pendingPrizesRes,
      ] = await Promise.all([
        client.from("profiles").select("*", { count: "exact", head: true }).eq("role", "player"),
        client.from("scrims").select("*", { count: "exact", head: true }),
        client.from("scrims").select("*", { count: "exact", head: true }).eq("status", "Registration Open"),
        client.from("scrims").select("*", { count: "exact", head: true }).eq("status", "Completed"),
        client.from("scrim_team_registrations").select("*", { count: "exact", head: true }).eq("registration_status", "Registered"),
        client.from("scrim_matches").select("*", { count: "exact", head: true }),
        client.from("scrim_prize_verifications").select("*", { count: "exact", head: true }).eq("verification_status", "Pending Verification"),
      ]);

      const map = {
        "stat-total-players": playersRes.count || 0,
        "stat-total-scrims": scrimsRes.count || 0,
        "stat-open-scrims": openScrimsRes.count || 0,
        "stat-completed-scrims": completedScrimsRes.count || 0,
        "stat-total-teams": teamsRes.count || 0,
        "stat-total-scrim-matches": matchesRes.count || 0,
        "stat-pending-prizes": pendingPrizesRes.count || 0,
      };

      Object.keys(map).forEach(function (id) {
        const el = document.getElementById(id);
        if (el) el.textContent = String(map[id]);
      });
    } catch (err) {
      showAlert("overview-error", "Failed to load overview statistics.", "error");
    } finally {
      if (loadingEl) loadingEl.classList.add("is-hidden");
    }
  }
  async function loadPlayers() {
    const client = getClient();
    const loadingEl = document.getElementById("admin-players-loading");
    if (!client) return;
    if (loadingEl) loadingEl.classList.remove("is-hidden");

    try {
      const { data, error } = await client
        .from("profiles")
        .select("id, username, full_name, bgmi_ign, bgmi_id, role, created_at")
        .order("created_at", { ascending: false })
        .limit(200);

      if (error) {
        showAlert("admin-players-message", error.message, "error");
        return;
      }
      allPlayers = data || [];
      renderPlayersTable();
    } finally {
      if (loadingEl) loadingEl.classList.add("is-hidden");
    }
  }

  function renderPlayersTable() {
    const tbody = document.getElementById("admin-players-table-body");
    const wrapper = document.getElementById("admin-players-table-wrapper");
    const emptyEl = document.getElementById("admin-players-empty");
    const searchInput = document.getElementById("player-search-input");
    const filterSelect = document.getElementById("player-filter-select");
    if (!tbody) return;

    const q = (searchInput ? searchInput.value : "").trim().toLowerCase();
    const filter = filterSelect ? filterSelect.value : "all";
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;

    const filtered = allPlayers.filter(function (p) {
      if (filter === "admins" && p.role !== "admin") return false;
      if (filter === "recent") {
        const ms = new Date(p.created_at).getTime();
        if (isNaN(ms) || ms < sevenDaysAgo) return false;
      }
      if (!q) return true;
      return (
        (p.username || "").toLowerCase().includes(q) ||
        (p.full_name || "").toLowerCase().includes(q) ||
        (p.bgmi_ign || "").toLowerCase().includes(q) ||
        (p.bgmi_id || "").toLowerCase().includes(q)
      );
    });

    tbody.innerHTML = "";
    if (!filtered.length) {
      if (wrapper) wrapper.classList.add("is-hidden");
      if (emptyEl) emptyEl.classList.remove("is-hidden");
      return;
    }
    if (wrapper) wrapper.classList.remove("is-hidden");
    if (emptyEl) emptyEl.classList.add("is-hidden");

    filtered.forEach(function (p) {
      const tr = document.createElement("tr");
      tr.innerHTML = "<td><strong></strong></td><td></td><td></td><td></td><td></td><td></td><td></td>";
      const cells = tr.querySelectorAll("td");
      cells[0].querySelector("strong").textContent = p.username;
      cells[1].textContent = p.full_name;
      cells[2].textContent = p.bgmi_ign;
      cells[3].textContent = p.bgmi_id;
      cells[4].textContent = formatDate(p.created_at);
      const badge = document.createElement("span");
      badge.className = p.role === "admin" ? "badge" : "badge badge-secondary";
      badge.textContent = (p.role || "player").toUpperCase();
      cells[5].appendChild(badge);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-secondary btn-sm";
      btn.textContent = "View Details";
      btn.addEventListener("click", function () {
        openPlayerModal(p);
      });
      cells[6].appendChild(btn);
      tbody.appendChild(tr);
    });
  }

  async function openPlayerModal(player) {
    const modal = document.getElementById("admin-player-modal");
    const client = getClient();
    if (!modal || !client) return;

    const base = {
      username: player.username,
      fullname: player.full_name,
      ign: player.bgmi_ign,
      bgmiid: player.bgmi_id,
      joined: formatDate(player.created_at),
      role: (player.role || "player").toUpperCase(),
      scrimregs: "Loading...",
    };
    modal.querySelectorAll("[data-player-field]").forEach(function (el) {
      el.textContent = base[el.getAttribute("data-player-field")] || "â€”";
    });
    modal.classList.remove("is-hidden");
    modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";

    const { count } = await client
      .from("scrim_team_registrations")
      .select("*", { count: "exact", head: true })
      .eq("captain_user_id", player.id)
      .eq("registration_status", "Registered");

    const countEl = modal.querySelector('[data-player-field="scrimregs"]');
    if (countEl) countEl.textContent = String(count || 0);
  }
  function createDefaultMatchRow(num) {
    return {
      match_number: num,
      map: ["Erangel", "Miramar", "Sanhok", "Vikendi"][(num - 1) % 4],
      match_date: "",
      match_start_time: "19:00",
      idp_release_time: "18:55",
      status: "Upcoming",
    };
  }

  function syncScheduleArrayToCount(targetCount) {
    const count = Math.max(1, parseInt(targetCount, 10) || 1);
    while (scheduleMatches.length < count) {
      scheduleMatches.push(createDefaultMatchRow(scheduleMatches.length + 1));
    }
    if (scheduleMatches.length > count) {
      scheduleMatches = scheduleMatches.slice(0, count);
    }
    scheduleMatches.forEach(function (m, idx) {
      m.match_number = idx + 1;
    });
    renderScheduleBuilder();
  }

  function renderScheduleBuilder() {
    const container = document.getElementById("schedule-builder-list");
    const commonToggle = document.getElementById("scrim-common-idp-toggle");
    const commonTimeGroup = document.getElementById("common-idp-time-group");
    if (!container) return;

    const useCommon = commonToggle ? commonToggle.checked : true;
    if (commonTimeGroup) commonTimeGroup.classList.toggle("is-hidden", !useCommon);

    container.innerHTML = "";

    scheduleMatches.forEach(function (match, idx) {
      const box = document.createElement("div");
      box.className = "profile-field";
      box.style.marginBottom = "0.75rem";

      const header = document.createElement("div");
      header.className = "card-header";
      header.style.marginBottom = "0.6rem";
      header.innerHTML = "<strong>Match " + match.match_number + "</strong>";

      if (scheduleMatches.length > 1) {
        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "btn btn-danger btn-sm";
        removeBtn.textContent = "Remove";
        removeBtn.addEventListener("click", function () {
          scheduleMatches.splice(idx, 1);
          const countInput = document.getElementById("scrim-match-count");
          if (countInput) countInput.value = String(scheduleMatches.length);
          syncScheduleArrayToCount(scheduleMatches.length);
        });
        header.appendChild(removeBtn);
      }

      const grid = document.createElement("div");
      grid.className = "form-grid-3";
      grid.innerHTML =
        '<div class="form-group"><label class="form-label">Map</label><select class="form-control" data-m-field="map"><option value="Erangel">Erangel</option><option value="Miramar">Miramar</option><option value="Sanhok">Sanhok</option><option value="Vikendi">Vikendi</option></select></div>' +
        '<div class="form-group"><label class="form-label">Match Date</label><input type="date" class="form-control" data-m-field="match_date" required /></div>' +
        '<div class="form-group"><label class="form-label">Start Time</label><input type="time" class="form-control" data-m-field="match_start_time" required /></div>' +
        '<div class="form-group ' + (useCommon ? "is-hidden" : "") + '" data-idp-wrap><label class="form-label">IDP Release Time</label><input type="time" class="form-control" data-m-field="idp_release_time" /></div>' +
        '<div class="form-group"><label class="form-label">Match Status</label><select class="form-control" data-m-field="status"><option value="Upcoming">Upcoming</option><option value="Live">Live</option><option value="Completed">Completed</option><option value="Cancelled">Cancelled</option></select></div>';

      grid.querySelector('[data-m-field="map"]').value = match.map || "Erangel";
      grid.querySelector('[data-m-field="match_date"]').value = match.match_date || "";
      grid.querySelector('[data-m-field="match_start_time"]').value = (match.match_start_time || "19:00").slice(0, 5);
      grid.querySelector('[data-m-field="idp_release_time"]').value = (match.idp_release_time || "18:55").slice(0, 5);
      grid.querySelector('[data-m-field="status"]').value = match.status || "Upcoming";

      grid.querySelectorAll("[data-m-field]").forEach(function (input) {
        input.addEventListener("change", function () {
          match[input.getAttribute("data-m-field")] = input.value;
        });
      });

      box.appendChild(header);
      box.appendChild(grid);
      container.appendChild(box);
    });
  }

  function renderFaqBuilder() {
    const container = document.getElementById("faq-builder-list");
    if (!container) return;
    container.innerHTML = "";

    faqItems.forEach(function (faq, idx) {
      const row = document.createElement("div");
      row.className = "profile-field";
      row.style.marginBottom = "0.65rem";
      row.innerHTML =
        '<div class="form-group"><label class="form-label">Question ' + (idx + 1) + '</label><input type="text" class="form-control" data-faq-q placeholder="e.g. When is the Room ID released?" /></div>' +
        '<div class="form-group" style="margin-bottom:0.5rem;"><label class="form-label">Answer</label><textarea class="form-control" rows="2" data-faq-a placeholder="Answer..."></textarea></div>';

      const qInput = row.querySelector("[data-faq-q]");
      const aInput = row.querySelector("[data-faq-a]");
      qInput.value = faq.question || "";
      aInput.value = faq.answer || "";
      qInput.addEventListener("input", function () { faq.question = qInput.value; });
      aInput.addEventListener("input", function () { faq.answer = aInput.value; });

      const rmBtn = document.createElement("button");
      rmBtn.type = "button";
      rmBtn.className = "btn btn-danger btn-sm";
      rmBtn.textContent = "Remove FAQ";
      rmBtn.addEventListener("click", function () {
        faqItems.splice(idx, 1);
        renderFaqBuilder();
      });
      row.appendChild(rmBtn);
      container.appendChild(row);
    });
  }

  function subtractMinutesFromTime(timeStr, minutesToSubtract) {
    if (!timeStr) return "18:50";
    const parts = timeStr.split(":");
    const h = parseInt(parts[0], 10) || 0;
    const m = parseInt(parts[1], 10) || 0;
    let totalMins = h * 60 + m - (parseInt(minutesToSubtract, 10) || 0);
    if (totalMins < 0) totalMins += 24 * 60;
    const outH = String(Math.floor(totalMins / 60) % 24).padStart(2, "0");
    const outM = String(totalMins % 60).padStart(2, "0");
    return outH + ":" + outM;
  }

  function collectScrimPayload(forcedStatus) {
    const form = document.getElementById("scrim-wizard-form");
    const commonToggle = document.getElementById("scrim-common-idp-toggle");
    const offsetSelect = document.getElementById("scrim-common-idp-offset");
    if (!form) return null;

    const useCommonIdp = commonToggle ? commonToggle.checked : true;
    const offsetMins = offsetSelect ? parseInt(offsetSelect.value, 10) || 10 : 10;

    const placementPoints = {};
    for (let pos = 1; pos <= 8; pos++) {
      const inp = document.getElementById("pts-pos-" + pos);
      placementPoints[String(pos)] = Math.max(0, Number(inp ? inp.value : 0) || 0);
    }

    const matchesToSave = scheduleMatches.map(function (m, idx) {
      const computedIdp = useCommonIdp
        ? subtractMinutesFromTime(m.match_start_time, offsetMins)
        : (m.idp_release_time || subtractMinutesFromTime(m.match_start_time, 5));
      return {
        id: m.id || null,
        match_number: idx + 1,
        map: m.map,
        match_date: m.match_date,
        match_start_time: m.match_start_time,
        idp_release_time: computedIdp,
        status: m.status || "Upcoming",
      };
    });

    return {
      scrim: {
        title: form.title.value.trim(),
        description: form.description.value.trim() || null,
        banner_url: form.banner_url.value.trim() || null,
        status: forcedStatus || form.status.value,
        registration_open_at: form.registration_open_at.value
          ? new Date(form.registration_open_at.value).toISOString()
          : null,
        registration_close_at: form.registration_close_at.value
          ? new Date(form.registration_close_at.value).toISOString()
          : null,
        maximum_teams: parseInt(form.maximum_teams.value, 10),
        number_of_matches: matchesToSave.length,
        prize_pool: Number(form.prize_pool.value) || 0,
        prize_winner_count: parseInt(form.prize_winner_count.value, 10) || 0,
        common_idp_timing_enabled: useCommonIdp,
        common_idp_time: null,
        rules: form.rules.value.trim() || null,
        faqs: faqItems.filter((f) => f.question.trim() && f.answer.trim()),
        help_information: form.help_information.value.trim() || null,
        check_in_instructions: form.check_in_instructions.value.trim() || null,
        team_eligibility_conditions: form.team_eligibility_conditions.value.trim() || null,
        prize_distribution_instructions: form.prize_distribution_instructions.value.trim() || null,
        prize_verification_requirements: form.prize_verification_requirements.value.trim() || null,
      },
      scoring: {
        placement_points_enabled: Boolean(document.getElementById("pts-placement-enabled").checked),
        kill_points_enabled: Boolean(document.getElementById("pts-kill-enabled").checked),
        points_per_kill: Math.max(0, Number(document.getElementById("pts-per-kill").value) || 0),
        placement_points: placementPoints,
      },
      matches: matchesToSave,
    };
  }

  function validateScrimPayload(data) {
    const s = data.scrim;
    if (!s.title || s.title.length < 3) return "Scrim Name must be at least 3 characters.";
    if (!s.registration_open_at || !s.registration_close_at) return "Registration opening and closing dates are required.";
    if (new Date(s.registration_close_at) <= new Date(s.registration_open_at)) {
      return "Registration closing time must be after opening time.";
    }
    if (isNaN(s.maximum_teams) || s.maximum_teams < 1) return "Maximum team slots must be at least 1.";
    if (s.prize_pool < 0) return "Prize pool cannot be negative.";
    if (s.prize_winner_count < 0 || s.prize_winner_count > s.maximum_teams) {
      return "Prize-winning teams count must be between 0 and Maximum Team Slots.";
    }
    if (!data.matches.length) return "At least 1 match schedule is required.";
    for (let i = 0; i < data.matches.length; i++) {
      const m = data.matches[i];
      if (!m.match_date || !m.match_start_time || !m.idp_release_time) {
        return "Match " + m.match_number + " is missing date, start time, or IDP release time.";
      }
    }
    return null;
  }

  async function saveScrim(forcedStatus) {
    const client = getClient();
    const msgId = "scrim-wizard-message";
    clearAlert(msgId);

    const payload = collectScrimPayload(forcedStatus);
    const errText = validateScrimPayload(payload);
    if (errText) {
      showAlert(msgId, errText, "error");
      return;
    }

    if (!client || !currentAdminUser) return;
    const fileInput = document.getElementById("scrim-banner-file");
    if (fileInput && fileInput.files && fileInput.files[0]) {
      const file = fileInput.files[0];
      const ext = file.name.split(".").pop();
      const filePath = "banners/" + Date.now() + "_" + Math.random().toString(36).slice(2, 8) + "." + ext;
      const { error: upErr } = await client.storage.from("scrim-banners").upload(filePath, file);
      if (upErr) {
        showAlert(msgId, "Banner upload failed: " + upErr.message, "error");
        return;
      }
      const { data: pubUrl } = client.storage.from("scrim-banners").getPublicUrl(filePath);
      payload.scrim.banner_url = pubUrl.publicUrl;
    }

    try {
      let scrimId = editingScrimId;
      if (scrimId) {
        const { error: upScrimErr } = await client.from("scrims").update(payload.scrim).eq("id", scrimId);
        if (upScrimErr) throw upScrimErr;
      } else {
        payload.scrim.created_by = currentAdminUser.id;
        const { data: insScrim, error: insErr } = await client
          .from("scrims")
          .insert([payload.scrim])
          .select("id")
          .single();
        if (insErr) throw insErr;
        scrimId = insScrim.id;
      }
      const { error: scoreErr } = await client
        .from("scrim_scoring_configs")
        .upsert({ scrim_id: scrimId, ...payload.scoring }, { onConflict: "scrim_id" });
      if (scoreErr) throw scoreErr;
      for (const m of payload.matches) {
        const mRow = {
          scrim_id: scrimId,
          match_number: m.match_number,
          map: m.map,
          match_date: m.match_date,
          match_start_time: m.match_start_time,
          idp_release_time: m.idp_release_time,
          status: m.status,
        };
        if (m.id) {
          const { error: mUpErr } = await client.from("scrim_matches").update(mRow).eq("id", m.id);
          if (mUpErr) throw mUpErr;
        } else {
          const { error: mInsErr } = await client
            .from("scrim_matches")
            .upsert(mRow, { onConflict: "scrim_id,match_number" });
          if (mInsErr) throw mInsErr;
        }
      }

      showAlert(
        msgId,
        editingScrimId ? "Scrim updated successfully!" : "Scrim saved successfully!",
        "success"
      );
      resetScrimWizard();
      await refreshAllAdminData();
    } catch (err) {
      showAlert(msgId, "Error saving scrim: " + (err.message || err), "error");
    }
  }

  function resetScrimWizard() {
    const form = document.getElementById("scrim-wizard-form");
    const heading = document.getElementById("scrim-wizard-heading");
    const cancelBtn = document.getElementById("scrim-cancel-edit-btn");
    editingScrimId = null;
    if (form) form.reset();
    if (heading) heading.textContent = "Create New Scrim";
    if (cancelBtn) cancelBtn.classList.add("is-hidden");

    const defaults = { 1: 10, 2: 6, 3: 5, 4: 4, 5: 3, 6: 2, 7: 1, 8: 1 };
    Object.keys(defaults).forEach((pos) => {
      const el = document.getElementById("pts-pos-" + pos);
      if (el) el.value = String(defaults[pos]);
    });
    document.getElementById("pts-per-kill").value = "1";
    document.getElementById("pts-placement-enabled").checked = true;
    document.getElementById("pts-kill-enabled").checked = true;

    scheduleMatches = [
      createDefaultMatchRow(1),
      createDefaultMatchRow(2),
      createDefaultMatchRow(3),
      createDefaultMatchRow(4),
    ];
    document.getElementById("scrim-match-count").value = "4";
    faqItems = [{ question: "When will Room ID & Password be shared?", answer: "At the scheduled IDP release time." }];
    renderScheduleBuilder();
    renderFaqBuilder();
  }

  async function editScrim(scrim) {
    const client = getClient();
    const form = document.getElementById("scrim-wizard-form");
    if (!client || !form) return;
    clearAlert("scrim-wizard-message");

    editingScrimId = scrim.id;
    document.getElementById("scrim-wizard-heading").textContent = "Edit Scrim: " + scrim.title;
    document.getElementById("scrim-cancel-edit-btn").classList.remove("is-hidden");

    form.title.value = scrim.title || "";
    form.description.value = scrim.description || "";
    form.banner_url.value = scrim.banner_url || "";
    form.status.value = scrim.status || "Draft";
    form.registration_open_at.value = toDatetimeLocalValue(scrim.registration_open_at);
    form.registration_close_at.value = toDatetimeLocalValue(scrim.registration_close_at);
    form.maximum_teams.value = scrim.maximum_teams;
    form.number_of_matches.value = scrim.number_of_matches;
    form.prize_pool.value = scrim.prize_pool || 0;
    form.prize_winner_count.value = scrim.prize_winner_count || 0;
    form.rules.value = scrim.rules || "";
    form.help_information.value = scrim.help_information || "";
    form.check_in_instructions.value = scrim.check_in_instructions || "";
    form.team_eligibility_conditions.value = scrim.team_eligibility_conditions || "";
    form.prize_distribution_instructions.value = scrim.prize_distribution_instructions || "";
    form.prize_verification_requirements.value = scrim.prize_verification_requirements || "";

    document.getElementById("scrim-common-idp-toggle").checked = Boolean(scrim.common_idp_timing_enabled);
    const offsetEl = document.getElementById("scrim-common-idp-offset");
    if (offsetEl) offsetEl.value = "10";
    faqItems = Array.isArray(scrim.faqs) ? JSON.parse(JSON.stringify(scrim.faqs)) : [];

    const [mRes, sRes] = await Promise.all([
      client.from("scrim_matches").select("*").eq("scrim_id", scrim.id).order("match_number", { ascending: true }),
      client.from("scrim_scoring_configs").select("*").eq("scrim_id", scrim.id).single(),
    ]);

    scheduleMatches = mRes.data && mRes.data.length ? mRes.data : [createDefaultMatchRow(1)];
    if (sRes.data) {
      document.getElementById("pts-placement-enabled").checked = Boolean(sRes.data.placement_points_enabled);
      document.getElementById("pts-kill-enabled").checked = Boolean(sRes.data.kill_points_enabled);
      document.getElementById("pts-per-kill").value = String(sRes.data.points_per_kill ?? 1);
      const pp = sRes.data.placement_points || {};
      for (let pos = 1; pos <= 8; pos++) {
        const el = document.getElementById("pts-pos-" + pos);
        if (el) el.value = String(pp[String(pos)] ?? 0);
      }
    }

    renderScheduleBuilder();
    renderFaqBuilder();
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function openScrimPreviewModal() {
    const modal = document.getElementById("scrim-preview-modal");
    const body = document.getElementById("scrim-preview-body");
    if (!modal || !body) return;

    const payload = collectScrimPayload();
    const errText = validateScrimPayload(payload);
    if (errText) {
      showAlert("scrim-wizard-message", errText, "error");
      return;
    }

    const s = payload.scrim;
    body.innerHTML =
      "<p><strong>Scrim:</strong> " + s.title + "</p>" +
      "<p><strong>Status:</strong> " + s.status + " | <strong>Max Teams:</strong> " + s.maximum_teams + " | <strong>Matches:</strong> " + s.number_of_matches + "</p>" +
      "<p><strong>Prize Pool:</strong> INR " + s.prize_pool + " (Top " + s.prize_winner_count + " teams eligible)</p>" +
      "<p><strong>Kill Points:</strong> " + (payload.scoring.kill_points_enabled ? payload.scoring.points_per_kill + " pt/kill" : "Disabled") + "</p>" +
      "<p><strong>Matches:</strong> " + payload.matches.map((m) => "M" + m.match_number + ": " + m.map + " (" + m.match_date + " " + m.match_start_time + ", IDP " + m.idp_release_time + ")").join(" | ") + "</p>";

    modal.classList.remove("is-hidden");
    modal.setAttribute("aria-hidden", "false");
  }
  async function loadScrims() {
    const client = getClient();
    const loadingEl = document.getElementById("admin-scrims-loading");
    if (!client) return;
    if (loadingEl) loadingEl.classList.remove("is-hidden");

    try {
      const [scrimsRes, countsRes] = await Promise.all([
        client.from("scrims").select("*").order("created_at", { ascending: false }),
        client.rpc("get_scrim_team_counts"),
      ]);
      if (scrimsRes.error) {
        showAlert("admin-scrims-message", scrimsRes.error.message, "error");
        return;
      }
      const countsMap = {};
      (countsRes.data || []).forEach((r) => { countsMap[r.scrim_id] = Number(r.registered_teams) || 0; });
      allScrims = (scrimsRes.data || []).map((s) => ({ ...s, registered_teams: countsMap[s.id] || 0 }));
      renderScrimsTable();
      populateScrimDropdowns();
    } finally {
      if (loadingEl) loadingEl.classList.add("is-hidden");
    }
  }

  function renderScrimsTable() {
    const tbody = document.getElementById("admin-scrims-table-body");
    const wrapper = document.getElementById("admin-scrims-table-wrapper");
    const emptyEl = document.getElementById("admin-scrims-empty");
    const searchEl = document.getElementById("scrim-search-input");
    const filterEl = document.getElementById("scrim-status-filter");
    if (!tbody) return;

    const q = (searchEl ? searchEl.value : "").trim().toLowerCase();
    const st = filterEl ? filterEl.value : "all";

    const filtered = allScrims.filter((s) => {
      if (st !== "all" && s.status !== st) return false;
      if (q && !(s.title || "").toLowerCase().includes(q)) return false;
      return true;
    });

    tbody.innerHTML = "";
    if (!filtered.length) {
      if (wrapper) wrapper.classList.add("is-hidden");
      if (emptyEl) emptyEl.classList.remove("is-hidden");
      return;
    }
    if (wrapper) wrapper.classList.remove("is-hidden");
    if (emptyEl) emptyEl.classList.add("is-hidden");

    filtered.forEach(function (s) {
      const tr = document.createElement("tr");
      tr.innerHTML = "<td><strong></strong></td><td></td><td></td><td></td><td></td><td></td>";
      const cells = tr.querySelectorAll("td");
      cells[0].querySelector("strong").textContent = s.title;
      cells[1].textContent = s.number_of_matches + " Matches";
      cells[2].textContent = s.registered_teams + " / " + s.maximum_teams + " Teams";
      cells[3].textContent = "INR " + (Number(s.prize_pool) || 0).toFixed(0);

      const sel = document.createElement("select");
      sel.className = "status-select";
      ["Draft", "Registration Open", "Registration Closed", "Live", "Completed", "Cancelled"].forEach((optV) => {
        const o = document.createElement("option");
        o.value = optV;
        o.textContent = optV;
        if (s.status === optV) o.selected = true;
        sel.appendChild(o);
      });
      sel.addEventListener("change", async function () {
        const client = getClient();
        if (!client) return;
        const { error } = await client.from("scrims").update({ status: sel.value }).eq("id", s.id);
        if (error) showAlert("admin-scrims-message", error.message, "error");
        else showAlert("admin-scrims-message", "Scrim status updated to " + sel.value, "success");
        await refreshAllAdminData();
      });
      cells[4].appendChild(sel);

      const wrap = document.createElement("div");
      wrap.className = "admin-table-actions";
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn btn-secondary btn-sm";
      editBtn.textContent = "Edit";
      editBtn.addEventListener("click", () => editScrim(s));
      wrap.appendChild(editBtn);

      if (s.status === "Draft" && s.registered_teams === 0) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "btn btn-danger btn-sm";
        delBtn.textContent = "Delete";
        delBtn.addEventListener("click", () => {
          pendingDeleteScrim = s;
          document.getElementById("delete-scrim-title").textContent = s.title;
          document.getElementById("delete-scrim-modal").classList.remove("is-hidden");
        });
        wrap.appendChild(delBtn);
      }

      cells[5].appendChild(wrap);
      tbody.appendChild(tr);
    });
  }

  function populateScrimDropdowns() {
    ["team-reg-scrim-filter", "result-scrim-select", "prize-scrim-select"].forEach(function (id) {
      const sel = document.getElementById(id);
      if (!sel) return;
      const prev = sel.value;
      const isFilter = id === "team-reg-scrim-filter";
      sel.innerHTML = isFilter
        ? '<option value="all">All Scrims</option>'
        : '<option value="">-- Select a Scrim --</option>';
      allScrims.forEach(function (s) {
        const opt = document.createElement("option");
        opt.value = s.id;
        opt.textContent = s.title + " (" + s.status + ")";
        sel.appendChild(opt);
      });
      if (prev) sel.value = prev;
    });
  }
  async function loadTeamRegistrations() {
    const client = getClient();
    const loadingEl = document.getElementById("admin-team-regs-loading");
    if (!client) return;
    if (loadingEl) loadingEl.classList.remove("is-hidden");

    try {
      const { data, error } = await client
        .from("scrim_team_registrations")
        .select("*, scrims(title), profiles(username, full_name), scrim_team_players(*)")
        .order("created_at", { ascending: false })
        .limit(300);

      if (error) {
        showAlert("admin-team-regs-message", error.message, "error");
        return;
      }
      allTeamRegs = data || [];
      renderTeamRegistrationsTable();
    } finally {
      if (loadingEl) loadingEl.classList.add("is-hidden");
    }
  }

  function renderTeamRegistrationsTable() {
    const tbody = document.getElementById("admin-team-regs-body");
    const wrapper = document.getElementById("admin-team-regs-wrapper");
    const emptyEl = document.getElementById("admin-team-regs-empty");
    const searchEl = document.getElementById("team-reg-search-input");
    const scrimFilterEl = document.getElementById("team-reg-scrim-filter");
    const statusFilterEl = document.getElementById("team-reg-status-filter");
    if (!tbody) return;

    const q = (searchEl ? searchEl.value : "").trim().toLowerCase();
    const scrimId = scrimFilterEl ? scrimFilterEl.value : "all";
    const statusVal = statusFilterEl ? statusFilterEl.value : "all";

    const filtered = allTeamRegs.filter((r) => {
      if (scrimId !== "all" && r.scrim_id !== scrimId) return false;
      if (statusVal !== "all" && r.registration_status !== statusVal) return false;
      if (!q) return true;
      const cap = (r.profiles && r.profiles.username) || "";
      return (
        (r.team_name || "").toLowerCase().includes(q) ||
        cap.toLowerCase().includes(q)
      );
    });

    tbody.innerHTML = "";
    if (!filtered.length) {
      if (wrapper) wrapper.classList.add("is-hidden");
      if (emptyEl) emptyEl.classList.remove("is-hidden");
      return;
    }
    if (wrapper) wrapper.classList.remove("is-hidden");
    if (emptyEl) emptyEl.classList.add("is-hidden");

    filtered.forEach((r) => {
      const tr = document.createElement("tr");
      tr.innerHTML = "<td><strong></strong></td><td></td><td></td><td></td><td></td><td></td><td></td>";
      const cells = tr.querySelectorAll("td");
      cells[0].querySelector("strong").textContent = r.team_name;
      cells[1].textContent = "#" + String(r.slot_number).padStart(2, "0");
      cells[2].textContent = (r.scrims && r.scrims.title) || "â€”";
      cells[3].textContent = (r.profiles && r.profiles.username) || "â€”";
      cells[4].textContent = formatDate(r.created_at);
      cells[5].textContent = r.registration_status;

      const wrap = document.createElement("div");
      wrap.className = "admin-table-actions";
      const viewBtn = document.createElement("button");
      viewBtn.type = "button";
      viewBtn.className = "btn btn-secondary btn-sm";
      viewBtn.textContent = "Roster";
      viewBtn.addEventListener("click", () => openTeamRosterModal(r));
      wrap.appendChild(viewBtn);

      if (r.registration_status === "Registered") {
        const wBtn = document.createElement("button");
        wBtn.type = "button";
        wBtn.className = "btn btn-danger btn-sm";
        wBtn.textContent = "Withdraw";
        wBtn.addEventListener("click", async () => {
          const client = getClient();
          const { error } = await client
            .from("scrim_team_registrations")
            .update({ registration_status: "Withdrawn", team_status: "Withdrawn" })
            .eq("id", r.id);
          if (error) showAlert("admin-team-regs-message", error.message, "error");
          else showAlert("admin-team-regs-message", "Team marked Withdrawn.", "success");
          await refreshAllAdminData();
        });
        wrap.appendChild(wBtn);
      }

      cells[6].appendChild(wrap);
      tbody.appendChild(tr);
    });
  }

  function openTeamRosterModal(reg) {
    const modal = document.getElementById("admin-team-modal");
    const list = document.getElementById("admin-team-roster-list");
    if (!modal || !list) return;

    document.getElementById("admin-team-modal-title").textContent = reg.team_name + " (Slot #" + String(reg.slot_number).padStart(2, "0") + ")";
    document.getElementById("admin-team-modal-scrim").textContent = (reg.scrims && reg.scrims.title) || "â€”";

    const players = (reg.scrim_team_players || []).slice().sort((a, b) => (b.is_captain ? 1 : 0) - (a.is_captain ? 1 : 0));
    list.innerHTML = "";
    players.forEach((p) => {
      const div = document.createElement("div");
      div.className = "roster-item";
      div.innerHTML =
        "<div><strong>" + p.player_name + "</strong>" + (p.is_captain ? ' <span class="badge">Captain</span>' : "") + "</div>" +
        "<div>" + p.bgmi_ign + " â€¢ ID: " + p.bgmi_id + "</div>";
      list.appendChild(div);
    });

    modal.classList.remove("is-hidden");
    modal.setAttribute("aria-hidden", "false");
  }
  async function loadMatchesForSelectedScrim(scrimId) {
    const matchSel = document.getElementById("result-match-select");
    const client = getClient();
    if (!matchSel || !client) return;

    matchSel.innerHTML = '<option value="">-- Select a Match --</option>';
    document.getElementById("admin-results-table-wrapper").classList.add("is-hidden");
    document.getElementById("admin-results-publish-controls").classList.add("is-hidden");

    if (!scrimId) return;

    const { data } = await client
      .from("scrim_matches")
      .select("*")
      .eq("scrim_id", scrimId)
      .order("match_number", { ascending: true });

    (data || []).forEach((m) => {
      const opt = document.createElement("option");
      opt.value = m.id;
      opt.textContent = "Match " + m.match_number + " â€” " + m.map + " (" + m.status + ")";
      matchSel.appendChild(opt);
    });
  }

  async function loadTeamsForResultEntry(scrimId, matchId) {
    const tbody = document.getElementById("admin-results-table-body");
    const wrapper = document.getElementById("admin-results-table-wrapper");
    const emptyEl = document.getElementById("admin-results-empty");
    const pubControls = document.getElementById("admin-results-publish-controls");
    const client = getClient();
    if (!tbody || !client) return;

    clearAlert("admin-results-message");
    if (!scrimId || !matchId) {
      wrapper.classList.add("is-hidden");
      pubControls.classList.add("is-hidden");
      emptyEl.classList.add("is-hidden");
      return;
    }

    const [teamsRes, resRes, cfgRes] = await Promise.all([
      client.from("scrim_team_registrations").select("*").eq("scrim_id", scrimId).eq("registration_status", "Registered").order("slot_number", { ascending: true }),
      client.from("scrim_match_results").select("*").eq("scrim_match_id", matchId),
      client.from("scrim_scoring_configs").select("*").eq("scrim_id", scrimId).single(),
    ]);

    const teams = teamsRes.data || [];
    const existingMap = {};
    (resRes.data || []).forEach((r) => { existingMap[r.team_registration_id] = r; });
    const cfg = cfgRes.data || { placement_points_enabled: true, kill_points_enabled: true, points_per_kill: 1, placement_points: { 1: 10, 2: 6, 3: 5, 4: 4, 5: 3, 6: 2, 7: 1, 8: 1 } };

    function previewPoints(pl, kl) {
      let pp = 0;
      let kp = 0;
      if (cfg.placement_points_enabled && pl > 0) {
        pp = Number((cfg.placement_points || {})[String(pl)] || 0);
      }
      if (cfg.kill_points_enabled && kl >= 0) {
        kp = kl * (Number(cfg.points_per_kill) || 0);
      }
      return { pp, kp, total: pp + kp };
    }

    tbody.innerHTML = "";
    if (!teams.length) {
      wrapper.classList.add("is-hidden");
      pubControls.classList.add("is-hidden");
      emptyEl.classList.remove("is-hidden");
      return;
    }
    wrapper.classList.remove("is-hidden");
    pubControls.classList.remove("is-hidden");
    emptyEl.classList.add("is-hidden");

    teams.forEach((team) => {
      const ex = existingMap[team.id];
      const tr = document.createElement("tr");

      const teamTd = document.createElement("td");
      teamTd.innerHTML = "<strong>#" + String(team.slot_number).padStart(2, "0") + " â€” " + team.team_name + "</strong>";

      const placeTd = document.createElement("td");
      const placeIn = document.createElement("input");
      placeIn.type = "number";
      placeIn.min = "1";
      placeIn.className = "status-select";
      placeIn.style.width = "75px";
      placeIn.value = ex ? ex.placement : "";
      placeTd.appendChild(placeIn);

      const killsTd = document.createElement("td");
      const killsIn = document.createElement("input");
      killsIn.type = "number";
      killsIn.min = "0";
      killsIn.className = "status-select";
      killsIn.style.width = "75px";
      killsIn.value = ex ? ex.kills : "0";
      killsTd.appendChild(killsIn);

      const ptsTd = document.createElement("td");
      ptsTd.innerHTML = "<strong>" + (ex ? ex.total_points : "0") + "</strong>";

      function refreshPreview() {
        const calc = previewPoints(parseInt(placeIn.value, 10), parseInt(killsIn.value, 10) || 0);
        ptsTd.querySelector("strong").textContent = String(calc.total);
      }
      placeIn.addEventListener("input", refreshPreview);
      killsIn.addEventListener("input", refreshPreview);

      const statusTd = document.createElement("td");
      statusTd.textContent = ex ? (ex.published ? "Published" : "Draft") : "Not Entered";

      const actTd = document.createElement("td");
      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "btn btn-primary btn-sm";
      saveBtn.textContent = ex ? "Update" : "Save";
      saveBtn.addEventListener("click", async () => {
        const pl = parseInt(placeIn.value, 10);
        const kl = parseInt(killsIn.value, 10) || 0;
        if (isNaN(pl) || pl < 1) {
          showAlert("admin-results-message", "Placement must be 1 or greater.", "error");
          return;
        }
        saveBtn.disabled = true;
        const { error } = await client.from("scrim_match_results").upsert(
          {
            scrim_id: scrimId,
            scrim_match_id: matchId,
            team_registration_id: team.id,
            placement: pl,
            kills: kl,
            published: ex ? ex.published : false,
          },
          { onConflict: "scrim_match_id,team_registration_id" }
        );
        saveBtn.disabled = false;
        if (error) showAlert("admin-results-message", error.message, "error");
        else {
          showAlert("admin-results-message", "Saved result for " + team.team_name + ".", "success");
          await loadTeamsForResultEntry(scrimId, matchId);
        }
      });
      actTd.appendChild(saveBtn);

      tr.appendChild(teamTd);
      tr.appendChild(placeTd);
      tr.appendChild(killsTd);
      tr.appendChild(ptsTd);
      tr.appendChild(statusTd);
      tr.appendChild(actTd);
      tbody.appendChild(tr);
    });
  }
  async function loadPrizeVerifications(scrimId, preserveAlert) {
    const tbody = document.getElementById("admin-prize-table-body");
    const wrapper = document.getElementById("admin-prize-table-wrapper");
    const emptyEl = document.getElementById("admin-prize-empty");
    const client = getClient();
    if (!tbody || !client) return;

    if (!preserveAlert) {
      clearAlert("admin-prize-message");
    }
    if (!scrimId) {
      wrapper.classList.add("is-hidden");
      emptyEl.classList.add("is-hidden");
      return;
    }

    const scrim = allScrims.find((s) => s.id === scrimId);
    const winnerLimit = scrim ? Number(scrim.prize_winner_count) || 0 : 0;

    const [standingsRes, verifRes, regsRes] = await Promise.all([
      client.rpc("get_scrim_standings", { p_scrim_id: scrimId }),
      client.from("scrim_prize_verifications").select("*").eq("scrim_id", scrimId),
      client.from("scrim_team_registrations").select("id, profiles(*)").eq("scrim_id", scrimId),
    ]);

    const standings = (standingsRes.data || []).slice(0, winnerLimit);
    const verifMap = {};
    (verifRes.data || []).forEach((v) => { verifMap[v.team_registration_id] = v; });
    const capMap = {};
    const upiMap = {};
    (regsRes.data || []).forEach((r) => {
      capMap[r.id] = (r.profiles && r.profiles.username) || "Captain";
      upiMap[r.id] = (r.profiles && r.profiles.upi_id) || "";
    });

    tbody.innerHTML = "";
    if (!standings.length) {
      wrapper.classList.add("is-hidden");
      emptyEl.classList.remove("is-hidden");
      return;
    }
    wrapper.classList.remove("is-hidden");
    emptyEl.classList.add("is-hidden");

    standings.forEach((row, idx) => {
      const v = verifMap[row.team_registration_id];
      const captainUpi = upiMap[row.team_registration_id];
      const tr = document.createElement("tr");
      tr.innerHTML = "<td><strong></strong></td><td></td><td></td><td></td><td></td><td></td><td></td>";
      const cells = tr.querySelectorAll("td");
      cells[0].querySelector("strong").textContent = row.team_name;
      cells[1].textContent = capMap[row.team_registration_id] || "Captain";
      cells[2].textContent = "#" + (idx + 1);
      cells[3].textContent = String(row.total_points);
      cells[4].textContent = "Top " + winnerLimit + " Eligible";

      if (v && v.verification_status === "Approved") {
        const verifiedMs = v.verified_at ? new Date(v.verified_at).getTime() : Date.now();
        const isExpired24h =
          v.payout_status !== "Sent" && Date.now() - verifiedMs > 24 * 60 * 60 * 1000;

        if (v.payout_status === "Sent") {
          cells[5].innerHTML =
            "<strong>Sent</strong><div class='card-text'>Paid to: <strong>" +
            (captainUpi || "UPI") +
            "</strong></div>";
        } else if (isExpired24h || v.payout_status === "Not Sent") {
          cells[5].innerHTML =
            "<strong>Not Sent (24h Expired)</strong><div class='card-text'>Claim window closed (UPI: " +
            (captainUpi || "N/A") +
            ")</div>";
        } else {
          cells[5].innerHTML =
            "<strong>Approved</strong><div class='card-text'>UPI: <strong>" +
            (captainUpi || "Not added by captain") +
            "</strong> (Send within 24h)</div>";
        }
      } else {
        cells[5].textContent = v ? v.verification_status : "Not Submitted";
      }

      const wrap = document.createElement("div");
      wrap.className = "admin-table-actions";

      if (v && v.submitted_screenshot_url) {
        const viewBtn = document.createElement("button");
        viewBtn.type = "button";
        viewBtn.className = "btn btn-secondary btn-sm";
        viewBtn.textContent = "View Proof";
        viewBtn.addEventListener("click", async () => {
          const { data: signed, error } = await client.storage
            .from("prize-screenshots")
            .createSignedUrl(v.submitted_screenshot_url, 120);
          if (error || !signed) {
            showAlert("admin-prize-message", "Unable to open screenshot: " + (error ? error.message : ""), "error");
            return;
          }
          window.open(signed.signedUrl, "_blank", "noopener,noreferrer");
        });
        wrap.appendChild(viewBtn);

        const noteIn = document.createElement("input");
        noteIn.type = "text";
        noteIn.className = "status-select";
        noteIn.placeholder = "Admin note...";
        noteIn.value = v.admin_notes || "";
        noteIn.style.maxWidth = "130px";

        const appBtn = document.createElement("button");
        appBtn.type = "button";
        appBtn.className = "btn btn-primary btn-sm";
        appBtn.textContent = v.verification_status === "Approved" ? "Approved" : "Approve";
        appBtn.disabled = v.verification_status === "Approved";
        appBtn.addEventListener("click", async () => {
          appBtn.disabled = true;
          appBtn.textContent = "Approving...";
          const { error } = await client
            .from("scrim_prize_verifications")
            .update({ verification_status: "Approved", admin_notes: noteIn.value.trim() || null })
            .eq("id", v.id);
          if (error) {
            appBtn.disabled = false;
            appBtn.textContent = "Approve";
            showAlert("admin-prize-message", error.message, "error");
          } else {
            const upiMsg = captainUpi
              ? "Captain UPI ID: " + captainUpi + " â€” Send prize within 24 hours."
              : "Captain has not added a UPI ID in their profile yet.";
            showAlert("admin-prize-message", "Prize approved! " + upiMsg, "success");
            await loadPrizeVerifications(scrimId, true);
            await loadOverviewStats();
          }
        });

        const rejBtn = document.createElement("button");
        rejBtn.type = "button";
        rejBtn.className = "btn btn-danger btn-sm";
        rejBtn.textContent = v.verification_status === "Rejected" ? "Rejected" : "Reject";
        rejBtn.disabled = v.verification_status === "Rejected";
        rejBtn.addEventListener("click", async () => {
          rejBtn.disabled = true;
          rejBtn.textContent = "Rejecting...";
          const { error } = await client
            .from("scrim_prize_verifications")
            .update({ verification_status: "Rejected", admin_notes: noteIn.value.trim() || null })
            .eq("id", v.id);
          if (error) {
            rejBtn.disabled = false;
            rejBtn.textContent = "Reject";
            showAlert("admin-prize-message", error.message, "error");
          } else {
            showAlert("admin-prize-message", "Prize verification rejected.", "success");
            await loadPrizeVerifications(scrimId, true);
            await loadOverviewStats();
          }
        });

        const sentBtn = document.createElement("button");
        sentBtn.type = "button";
        sentBtn.className = "btn btn-primary btn-sm";
        const verifiedMs = v.verified_at ? new Date(v.verified_at).getTime() : Date.now();
        const isExpired24h =
          v.payout_status !== "Sent" && Date.now() - verifiedMs > 24 * 60 * 60 * 1000;

        if (v.payout_status === "Sent") {
          sentBtn.textContent = "Sent";
          sentBtn.disabled = true;
        } else if (isExpired24h || v.payout_status === "Not Sent") {
          sentBtn.textContent = "Not Sent (Expired)";
          sentBtn.disabled = true;
        } else {
          sentBtn.textContent = "Mark Sent";
        }

        sentBtn.addEventListener("click", async () => {
          sentBtn.disabled = true;
          sentBtn.textContent = "Saving...";
          const { error: sErr } = await client
            .from("scrim_prize_verifications")
            .update({ payout_status: "Sent", admin_notes: noteIn.value.trim() || null })
            .eq("id", v.id);

          if (sErr) {
            sentBtn.disabled = false;
            sentBtn.textContent = "Mark Sent";
            showAlert("admin-prize-message", sErr.message, "error");
            return;
          }
          let completedMsg = "";
          if (scrim && winnerLimit > 0) {
            const { count: sentCount } = await client
              .from("scrim_prize_verifications")
              .select("*", { count: "exact", head: true })
              .eq("scrim_id", scrimId)
              .eq("verification_status", "Approved")
              .eq("payout_status", "Sent");

            if ((sentCount || 0) >= winnerLimit && scrim.status !== "Completed") {
              const { error: compErr } = await client
                .from("scrims")
                .update({ status: "Completed" })
                .eq("id", scrimId);
              if (!compErr) {
                completedMsg = " All prizes sent â€” scrim marked as Completed!";
              }
            }
          }

          showAlert("admin-prize-message", "Prize marked as Sent!" + completedMsg, "success");
          await loadPrizeVerifications(scrimId, true);
          await loadScrims();
          await loadOverviewStats();
        });

        wrap.appendChild(noteIn);
        wrap.appendChild(appBtn);
        if (v.verification_status === "Approved") {
          wrap.appendChild(sentBtn);
        }
        wrap.appendChild(rejBtn);
      } else {
        wrap.textContent = "Awaiting screenshot";
      }

      cells[6].appendChild(wrap);
      tbody.appendChild(tr);
    });
  }
  async function loadRecentActivity() {
    const listEl = document.getElementById("admin-recent-activity-list");
    const emptyEl = document.getElementById("admin-recent-activity-empty");
    const client = getClient();
    if (!listEl || !client) return;

    try {
      const [pRes, sRes, trRes, resRes] = await Promise.all([
        client.from("profiles").select("username, created_at").order("created_at", { ascending: false }).limit(3),
        client.from("scrims").select("title, created_at").order("created_at", { ascending: false }).limit(3),
        client.from("scrim_team_registrations").select("team_name, created_at, scrims(title)").order("created_at", { ascending: false }).limit(3),
        client.from("scrim_match_results").select("updated_at, scrims(title)").eq("published", true).order("updated_at", { ascending: false }).limit(3),
      ]);

      const events = [];
      (pRes.data || []).forEach((p) => events.push({ type: "Player Joined", text: p.username, time: p.created_at }));
      (sRes.data || []).forEach((s) => events.push({ type: "Scrim Created", text: s.title, time: s.created_at }));
      (trRes.data || []).forEach((r) => events.push({ type: "Squad Registered", text: r.team_name + " â†’ " + ((r.scrims && r.scrims.title) || "Scrim"), time: r.created_at }));
      (resRes.data || []).forEach((r) => events.push({ type: "Result Published", text: (r.scrims && r.scrims.title) || "Scrim", time: r.updated_at }));

      events.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
      const top = events.slice(0, 8);
      listEl.innerHTML = "";

      if (!top.length) {
        if (emptyEl) emptyEl.classList.remove("is-hidden");
        return;
      }
      if (emptyEl) emptyEl.classList.add("is-hidden");

      top.forEach((ev) => {
        const li = document.createElement("li");
        li.className = "profile-field";
        li.style.display = "flex";
        li.style.justifyContent = "space-between";
        li.style.alignItems = "center";
        li.innerHTML = '<div><span class="badge badge-secondary" style="margin-right:0.5rem;"></span><span></span></div><small class="card-text"></small>';
        li.querySelector(".badge").textContent = ev.type;
        li.querySelector("div > span:last-child").textContent = ev.text;
        li.querySelector("small").textContent = formatDate(ev.time);
        listEl.appendChild(li);
      });
    } catch (e) {
      if (emptyEl) emptyEl.classList.remove("is-hidden");
    }
  }

  async function loadPrizeIssues() {
    const tbody = document.getElementById("admin-prize-issues-body");
    const wrapper = document.getElementById("admin-prize-issues-wrapper");
    const emptyEl = document.getElementById("admin-prize-issues-empty");
    const client = getClient();
    if (!tbody || !client) return;

    const { data, error } = await client
      .from("prize_claim_issues")
      .select("*, scrims(title), scrim_team_registrations(team_name, slot_number), profiles(username, upi_id)")
      .order("created_at", { ascending: false });

    if (error) return;
    const rows = data || [];
    tbody.innerHTML = "";

    if (!rows.length) {
      if (wrapper) wrapper.classList.add("is-hidden");
      if (emptyEl) emptyEl.classList.remove("is-hidden");
      return;
    }

    if (wrapper) wrapper.classList.remove("is-hidden");
    if (emptyEl) emptyEl.classList.add("is-hidden");

    rows.forEach((iss) => {
      const tr = document.createElement("tr");
      tr.innerHTML = "<td></td><td></td><td></td><td></td><td></td>";
      const cells = tr.querySelectorAll("td");
      cells[0].textContent = (iss.scrims && iss.scrims.title) || "Scrim";
      const teamName = (iss.scrim_team_registrations && iss.scrim_team_registrations.team_name) || "Team";
      const capName = (iss.profiles && iss.profiles.username) || "Captain";
      const upi = (iss.profiles && iss.profiles.upi_id) || "No UPI";
      cells[1].innerHTML = "<strong>" + teamName + "</strong><div class='card-text'>" + capName + " â€¢ " + upi + "</div>";
      cells[2].textContent = iss.issue_message;
      cells[3].textContent = iss.issue_status + (iss.admin_response ? " (" + iss.admin_response + ")" : "");

      const wrap = document.createElement("div");
      wrap.className = "admin-table-actions";
      const respIn = document.createElement("input");
      respIn.type = "text";
      respIn.className = "status-select";
      respIn.placeholder = "Response note...";
      respIn.value = iss.admin_response || "";
      respIn.style.maxWidth = "140px";

      const resBtn = document.createElement("button");
      resBtn.type = "button";
      resBtn.className = "btn btn-primary btn-sm";
      resBtn.textContent = iss.issue_status === "Resolved" ? "Resolved" : "Mark Resolved";
      resBtn.disabled = iss.issue_status === "Resolved";
      resBtn.addEventListener("click", async () => {
        const { error: uErr } = await client
          .from("prize_claim_issues")
          .update({ issue_status: "Resolved", admin_response: respIn.value.trim() || null })
          .eq("id", iss.id);
        if (uErr) showAlert("admin-prize-issues-message", uErr.message, "error");
        else {
          showAlert("admin-prize-issues-message", "Issue marked as Resolved.", "success");
          await loadPrizeIssues();
        }
      });

      wrap.appendChild(respIn);
      wrap.appendChild(resBtn);
      cells[4].appendChild(wrap);
      tbody.appendChild(tr);
    });
  }

  async function refreshAllAdminData() {
    await Promise.all([
      loadOverviewStats(),
      loadPlayers(),
      loadScrims(),
      loadTeamRegistrations(),
      loadPrizeIssues(),
      loadRecentActivity(),
    ]);
  }
  document.addEventListener("DOMContentLoaded", function () {
    resetScrimWizard();

    const matchCountIn = document.getElementById("scrim-match-count");
    if (matchCountIn) {
      matchCountIn.addEventListener("change", () => syncScheduleArrayToCount(matchCountIn.value));
    }

    const addMatchBtn = document.getElementById("add-schedule-match-btn");
    if (addMatchBtn) {
      addMatchBtn.addEventListener("click", () => {
        const next = scheduleMatches.length + 1;
        if (matchCountIn) matchCountIn.value = String(next);
        syncScheduleArrayToCount(next);
      });
    }

    const commonToggle = document.getElementById("scrim-common-idp-toggle");
    if (commonToggle) {
      commonToggle.addEventListener("change", renderScheduleBuilder);
    }

    const addFaqBtn = document.getElementById("add-faq-btn");
    if (addFaqBtn) {
      addFaqBtn.addEventListener("click", () => {
        faqItems.push({ question: "", answer: "" });
        renderFaqBuilder();
      });
    }

    const previewBtn = document.getElementById("scrim-preview-btn");
    if (previewBtn) previewBtn.addEventListener("click", openScrimPreviewModal);

    const saveDraftBtn = document.getElementById("scrim-save-draft-btn");
    if (saveDraftBtn) saveDraftBtn.addEventListener("click", () => saveScrim("Draft"));

    const publishScrimBtn = document.getElementById("scrim-publish-btn");
    if (publishScrimBtn) {
      publishScrimBtn.addEventListener("click", () => {
        const selStatus = document.getElementById("scrim-status").value;
        saveScrim(selStatus === "Draft" ? "Registration Open" : selStatus);
      });
    }

    const cancelEditBtn = document.getElementById("scrim-cancel-edit-btn");
    if (cancelEditBtn) {
      cancelEditBtn.addEventListener("click", () => {
        clearAlert("scrim-wizard-message");
        resetScrimWizard();
      });
    }
    const pSearch = document.getElementById("player-search-input");
    const pFilter = document.getElementById("player-filter-select");
    const pReset = document.getElementById("player-filter-reset");
    if (pSearch) pSearch.addEventListener("input", renderPlayersTable);
    if (pFilter) pFilter.addEventListener("change", renderPlayersTable);
    if (pReset) pReset.addEventListener("click", () => { pSearch.value = ""; pFilter.value = "all"; renderPlayersTable(); });

    const sSearch = document.getElementById("scrim-search-input");
    const sFilter = document.getElementById("scrim-status-filter");
    if (sSearch) sSearch.addEventListener("input", renderScrimsTable);
    if (sFilter) sFilter.addEventListener("change", renderScrimsTable);

    const trSearch = document.getElementById("team-reg-search-input");
    const trScrim = document.getElementById("team-reg-scrim-filter");
    const trStatus = document.getElementById("team-reg-status-filter");
    if (trSearch) trSearch.addEventListener("input", renderTeamRegistrationsTable);
    if (trScrim) trScrim.addEventListener("change", renderTeamRegistrationsTable);
    if (trStatus) trStatus.addEventListener("change", renderTeamRegistrationsTable);
    const resScrimSel = document.getElementById("result-scrim-select");
    const resMatchSel = document.getElementById("result-match-select");
    if (resScrimSel) resScrimSel.addEventListener("change", () => loadMatchesForSelectedScrim(resScrimSel.value));
    if (resMatchSel) resMatchSel.addEventListener("change", () => loadTeamsForResultEntry(resScrimSel.value, resMatchSel.value));

    const pubResBtn = document.getElementById("publish-results-btn");
    const unpubResBtn = document.getElementById("unpublish-results-btn");
    if (pubResBtn) {
      pubResBtn.addEventListener("click", async () => {
        const client = getClient();
        if (!client || !resMatchSel.value) return;
        const { error } = await client
          .from("scrim_match_results")
          .update({ published: true })
          .eq("scrim_match_id", resMatchSel.value);
        if (error) showAlert("admin-results-message", error.message, "error");
        else showAlert("admin-results-message", "Match results published!", "success");
        await loadTeamsForResultEntry(resScrimSel.value, resMatchSel.value);
      });
    }
    if (unpubResBtn) {
      unpubResBtn.addEventListener("click", async () => {
        const client = getClient();
        if (!client || !resMatchSel.value) return;
        const { error } = await client
          .from("scrim_match_results")
          .update({ published: false })
          .eq("scrim_match_id", resMatchSel.value);
        if (error) showAlert("admin-results-message", error.message, "error");
        else showAlert("admin-results-message", "Match results unpublished.", "success");
        await loadTeamsForResultEntry(resScrimSel.value, resMatchSel.value);
      });
    }
    const prizeSel = document.getElementById("prize-scrim-select");
    if (prizeSel) prizeSel.addEventListener("change", () => loadPrizeVerifications(prizeSel.value));
    const confirmDelBtn = document.getElementById("confirm-delete-scrim-btn");
    if (confirmDelBtn) {
      confirmDelBtn.addEventListener("click", async () => {
        const client = getClient();
        if (!client || !pendingDeleteScrim) return;
        const { error } = await client.from("scrims").delete().eq("id", pendingDeleteScrim.id);
        document.getElementById("delete-scrim-modal").classList.add("is-hidden");
        pendingDeleteScrim = null;
        if (error) showAlert("admin-scrims-message", error.message, "error");
        else showAlert("admin-scrims-message", "Draft scrim deleted.", "success");
        await refreshAllAdminData();
      });
    }
    document.querySelectorAll("[data-modal-dismiss]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const modal = btn.closest(".modal-backdrop");
        if (modal) {
          modal.classList.add("is-hidden");
          modal.setAttribute("aria-hidden", "true");
          document.body.style.overflow = "";
        }
      });
    });
  });

  document.addEventListener("battlextreme:authorized", function (event) {
    if (event.detail && event.detail.user) {
      currentAdminUser = event.detail.user;
      refreshAllAdminData();
    }
  });
})();
