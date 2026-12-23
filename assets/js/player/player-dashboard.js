
(function () {
  let currentUser = null;
  let currentProfile = null;
  let myTeamRegs = [];
  let editingTeamReg = null;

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

  function openEditTeamModal(reg) {
    const modal = document.getElementById("player-team-modal");
    const list = document.getElementById("player-team-roster-editor");
    const saveBtn = document.getElementById("player-team-save-btn");
    if (!modal || !list) return;

    editingTeamReg = reg;
    clearAlert("player-team-modal-message");
    const s = reg.scrims || {};
    const canEdit = s.status === "Registration Open" || s.status === "Registration Closed";

    document.getElementById("player-team-modal-title").textContent =
      reg.team_name + " (Slot #" + String(reg.slot_number).padStart(2, "0") + ")";
    document.getElementById("player-team-modal-scrim").textContent = s.title || "Scrim";

    const players = (reg.scrim_team_players || [])
      .slice()
      .sort((a, b) => (b.is_captain ? 1 : 0) - (a.is_captain ? 1 : 0));

    list.innerHTML = "";
    players.forEach(function (p, idx) {
      const box = document.createElement("div");
      box.className = "profile-field";
      box.style.marginBottom = "0.65rem";
      box.innerHTML =
        "<div style='margin-bottom:0.4rem;'><strong>" +
        (p.is_captain ? "Captain (Player 1)" : "Teammate " + idx) +
        "</strong></div>" +
        '<div class="form-grid-3">' +
        '<div class="form-group" style="margin-bottom:0;"><label class="form-label">Name</label><input type="text" class="form-control" data-tp-name /></div>' +
        '<div class="form-group" style="margin-bottom:0;"><label class="form-label">BGMI IGN</label><input type="text" class="form-control" data-tp-ign /></div>' +
        '<div class="form-group" style="margin-bottom:0;"><label class="form-label">BGMI ID</label><input type="text" class="form-control" data-tp-id inputmode="numeric" /></div>' +
        "</div>";

      const nIn = box.querySelector("[data-tp-name]");
      const iIn = box.querySelector("[data-tp-ign]");
      const idIn = box.querySelector("[data-tp-id]");
      nIn.value = p.player_name;
      iIn.value = p.bgmi_ign;
      idIn.value = p.bgmi_id;
      nIn.disabled = !canEdit;
      iIn.disabled = !canEdit;
      idIn.disabled = !canEdit;
      box.dataset.playerId = p.id;
      list.appendChild(box);
    });

    if (saveBtn) saveBtn.classList.toggle("is-hidden", !canEdit);
    modal.classList.remove("is-hidden");
    modal.setAttribute("aria-hidden", "false");
  }

  async function saveTeamEdits() {
    if (!editingTeamReg) return;
    const client = getClient();
    const list = document.getElementById("player-team-roster-editor");
    if (!client || !list) return;

    clearAlert("player-team-modal-message");
    const rows = Array.from(list.children);
    const seenIds = {};
    const updates = [];

    for (const row of rows) {
      const pid = row.dataset.playerId;
      const name = row.querySelector("[data-tp-name]").value.trim();
      const ign = row.querySelector("[data-tp-ign]").value.trim();
      const bgmiId = row.querySelector("[data-tp-id]").value.trim();

      if (!name || !ign || !/^\d{6,15}$/.test(bgmiId)) {
        showAlert("player-team-modal-message", "Each player must have a valid Name, IGN, and 6â€“15 digit BGMI ID.", "error");
        return;
      }
      if (seenIds[bgmiId]) {
        showAlert("player-team-modal-message", "Duplicate BGMI ID (" + bgmiId + ") is not allowed.", "error");
        return;
      }
      seenIds[bgmiId] = true;
      updates.push({ id: pid, player_name: name, bgmi_ign: ign, bgmi_id: bgmiId });
    }

    try {
      for (const u of updates) {
        const { error } = await client
          .from("scrim_team_players")
          .update({ player_name: u.player_name, bgmi_ign: u.bgmi_ign, bgmi_id: u.bgmi_id })
          .eq("id", u.id);
        if (error) throw error;
      }

      showAlert("player-team-modal-message", "Team roster updated.", "success");
      await loadMyScrims();
    } catch (err) {
      showAlert("player-team-modal-message", "Update failed: " + (err.message || err), "error");
    }
  }

  async function withdrawFromScrim(reg) {
    const client = getClient();
    if (!client) return;
    clearAlert("player-scrims-message");

    const { error } = await client
      .from("scrim_team_registrations")
      .update({ registration_status: "Withdrawn", team_status: "Withdrawn" })
      .eq("id", reg.id)
      .eq("captain_user_id", currentUser.id);

    if (error) {
      showAlert("player-scrims-message", error.message, "error");
      return;
    }

    showAlert("player-scrims-message", "Withdrawn from " + ((reg.scrims && reg.scrims.title) || "scrim") + ".", "success");
    await loadMyScrims();
  }

  async function handlePrizeScreenshotUpload(reg, fileInput, statusEl) {
    if (!currentProfile || !currentProfile.upi_id) {
      showAlert(
        "player-prize-message",
        "Please add your UPI ID in your Player Profile above before claiming your prize.",
        "error"
      );
      const profileSection = document.getElementById("profile");
      if (profileSection) profileSection.scrollIntoView({ behavior: "smooth" });
      return;
    }

    const client = getClient();
    if (!client || !fileInput.files || !fileInput.files[0]) {
      showAlert("player-prize-message", "Please select an image file first.", "error");
      return;
    }

    const file = fileInput.files[0];
    const allowed = ["image/png", "image/jpeg", "image/webp"];
    if (!allowed.includes(file.type)) {
      showAlert("player-prize-message", "Only PNG, JPG, or WebP screenshots are allowed.", "error");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showAlert("player-prize-message", "File size must be 5 MB or smaller.", "error");
      return;
    }

    clearAlert("player-prize-message");
    if (statusEl) statusEl.textContent = "Uploading...";

    try {
      const ext = file.name.split(".").pop();
      const storagePath = reg.scrim_id + "/" + reg.id + "/" + Date.now() + "." + ext;

      const { error: upErr } = await client.storage
        .from("prize-screenshots")
        .upload(storagePath, file, { upsert: true });

      if (upErr) throw upErr;

      const { error: rpcErr } = await client.rpc("submit_scrim_prize_screenshot", {
        p_scrim_id: reg.scrim_id,
        p_team_registration_id: reg.id,
        p_screenshot_path: storagePath,
      });

      if (rpcErr) throw rpcErr;

      showAlert("player-prize-message", "Prize verification screenshot submitted! Awaiting admin review.", "success");
      await loadMyScrims();
    } catch (err) {
      showAlert("player-prize-message", "Upload failed: " + (err.message || err), "error");
      if (statusEl) statusEl.textContent = "Error";
    }
  }

  async function loadMyScrims() {
    const client = getClient();
    const tbody = document.getElementById("player-scrims-table-body");
    const wrapper = document.getElementById("player-scrims-table-wrapper");
    const emptyEl = document.getElementById("player-scrims-empty");
    const loadingEl = document.getElementById("player-scrims-loading");
    const prizeBody = document.getElementById("player-prize-table-body");
    const prizeWrapper = document.getElementById("player-prize-table-wrapper");
    const prizeEmpty = document.getElementById("player-prize-empty");

    if (!client || !currentUser || !tbody) return;
    if (loadingEl) loadingEl.classList.remove("is-hidden");

    try {
      const { data, error } = await client
        .from("scrim_team_registrations")
        .select("*, scrims(*), scrim_team_players(*), scrim_prize_verifications(*)")
        .eq("captain_user_id", currentUser.id)
        .order("created_at", { ascending: false });

      if (error) {
        showAlert("player-scrims-message", error.message, "error");
        return;
      }

      myTeamRegs = data || [];
      tbody.innerHTML = "";

      if (!myTeamRegs.length) {
        wrapper.classList.add("is-hidden");
        emptyEl.classList.remove("is-hidden");
        if (prizeWrapper) prizeWrapper.classList.add("is-hidden");
        if (prizeEmpty) prizeEmpty.classList.remove("is-hidden");
        return;
      }

      wrapper.classList.remove("is-hidden");
      emptyEl.classList.add("is-hidden");

      const eligiblePrizeRows = [];

      for (const reg of myTeamRegs) {
        const s = reg.scrims || {};
        const tr = document.createElement("tr");

        tr.innerHTML = "<td><strong></strong></td><td></td><td></td><td></td><td></td><td></td><td></td>";
        const cells = tr.querySelectorAll("td");
        cells[0].querySelector("strong").textContent = s.title || "Scrim";
        cells[1].textContent = reg.team_name;
        cells[2].textContent = "#" + String(reg.slot_number).padStart(2, "0");
        cells[3].textContent = "Captain (" + (reg.scrim_team_players ? reg.scrim_team_players.length : 4) + " Players)";
        cells[4].textContent = reg.registration_status;
        cells[5].textContent = s.status || "â€”";

        const wrap = document.createElement("div");
        wrap.className = "admin-table-actions";

        const viewScrim = document.createElement("a");
        viewScrim.href = "scrim-details.html?id=" + encodeURIComponent(reg.scrim_id);
        viewScrim.className = "btn btn-secondary btn-sm";
        viewScrim.textContent = "View Scrim";
        wrap.appendChild(viewScrim);

        const teamBtn = document.createElement("button");
        teamBtn.type = "button";
        teamBtn.className = "btn btn-primary btn-sm";
        teamBtn.textContent = "View / Edit Team";
        teamBtn.addEventListener("click", () => openEditTeamModal(reg));
        wrap.appendChild(teamBtn);

        if (
          reg.registration_status === "Registered" &&
          (s.status === "Registration Open" || s.status === "Registration Closed")
        ) {
          const wBtn = document.createElement("button");
          wBtn.type = "button";
          wBtn.className = "btn btn-danger btn-sm";
          wBtn.textContent = "Withdraw";
          wBtn.addEventListener("click", () => withdrawFromScrim(reg));
          wrap.appendChild(wBtn);
        }

        cells[6].appendChild(wrap);
        tbody.appendChild(tr);
        if (reg.registration_status === "Registered" && Number(s.prize_winner_count) > 0) {
          const { data: standings } = await client.rpc("get_scrim_standings", { p_scrim_id: reg.scrim_id });
          const idx = (standings || []).findIndex((st) => st.team_registration_id === reg.id);
          if (idx !== -1 && idx < Number(s.prize_winner_count)) {
            const [mDatesRes, issueRes] = await Promise.all([
              client
                .from("scrim_matches")
                .select("match_date")
                .eq("scrim_id", reg.scrim_id)
                .order("match_date", { ascending: false })
                .limit(1),
              client
                .from("prize_claim_issues")
                .select("*")
                .eq("team_registration_id", reg.id)
                .maybeSingle(),
            ]);
            const lastMatchDate =
              mDatesRes.data && mDatesRes.data[0] ? mDatesRes.data[0].match_date : null;
            eligiblePrizeRows.push({
              reg: reg,
              scrim: s,
              rank: idx + 1,
              points: standings[idx].total_points,
              lastMatchDate: lastMatchDate,
              issue: issueRes.data || null,
            });
          }
        }
      }
      if (prizeBody) {
        prizeBody.innerHTML = "";
        if (!eligiblePrizeRows.length) {
          prizeWrapper.classList.add("is-hidden");
          prizeEmpty.classList.remove("is-hidden");
        } else {
          prizeWrapper.classList.remove("is-hidden");
          prizeEmpty.classList.add("is-hidden");

          eligiblePrizeRows.forEach((item) => {
            const verif = item.reg.scrim_prize_verifications;
            const statusText = verif ? verif.verification_status : "Not Submitted";
            const notesText = verif && verif.admin_notes ? verif.admin_notes : "â€”";

            const tr = document.createElement("tr");
            tr.innerHTML = "<td><strong></strong></td><td></td><td></td><td></td><td></td><td></td>";
            const cells = tr.querySelectorAll("td");
            cells[0].querySelector("strong").textContent = item.scrim.title;
            cells[1].textContent = item.reg.team_name + " (Rank #" + item.rank + " â€¢ " + item.points + " pts)";
            if (statusText === "Approved") {
              const verifiedMs = verif && verif.verified_at ? new Date(verif.verified_at).getTime() : Date.now();
              const isExpired24h =
                verif && verif.payout_status !== "Sent" && Date.now() - verifiedMs > 24 * 60 * 60 * 1000;
              const upiNote = currentProfile && currentProfile.upi_id ? " (" + currentProfile.upi_id + ")" : "";

              if (verif && verif.payout_status === "Sent") {
                cells[2].textContent = "Sent â€” Prize paid to your UPI ID" + upiNote;
              } else if (isExpired24h || (verif && verif.payout_status === "Not Sent")) {
                cells[2].textContent = "Not Sent â€” 24h window expired; winning amount can no longer be claimed.";
              } else {
                cells[2].textContent = "Approved â€” Prize will be sent to your UPI ID" + upiNote + " within 24 hours";
              }
            } else if (!currentProfile || !currentProfile.upi_id) {
              cells[2].textContent = statusText + " (Add UPI ID in Profile to claim)";
            } else {
              cells[2].textContent = statusText;
            }
            cells[3].textContent = notesText;

            const fileIn = document.createElement("input");
            fileIn.type = "file";
            fileIn.accept = "image/png,image/jpeg,image/webp";
            fileIn.className = "form-control";
            fileIn.style.maxWidth = "210px";
            cells[4].appendChild(fileIn);

            const isPaidOrExpired =
              statusText === "Approved" ||
              (verif && (verif.payout_status === "Sent" || verif.payout_status === "Not Sent"));

            const upBtn = document.createElement("button");
            upBtn.type = "button";
            upBtn.className = "btn btn-primary btn-sm";
            upBtn.textContent =
              verif && verif.payout_status === "Sent"
                ? "Prize Sent"
                : statusText === "Approved"
                ? "Approved"
                : "Upload Proof";
            upBtn.disabled = isPaidOrExpired;
            upBtn.addEventListener("click", () => handlePrizeScreenshotUpload(item.reg, fileIn, cells[2]));

            const actionWrap = document.createElement("div");
            actionWrap.className = "admin-table-actions";
            actionWrap.appendChild(upBtn);
            if (statusText === "Approved" && (!verif || verif.payout_status !== "Sent")) {
              if (item.issue) {
                const issueTag = document.createElement("span");
                issueTag.className = "badge badge-secondary";
                issueTag.textContent =
                  "Issue: " +
                  item.issue.issue_status +
                  (item.issue.admin_response ? " (" + item.issue.admin_response + ")" : "");
                actionWrap.appendChild(issueTag);
              } else {
                const lastMs = item.lastMatchDate ? new Date(item.lastMatchDate + "T00:00:00").getTime() : null;
                const deadlineMs = lastMs ? lastMs + 4 * 24 * 60 * 60 * 1000 - 1 : null;
                const canReportIssue = lastMs !== null && Date.now() >= lastMs && Date.now() <= deadlineMs;

                if (canReportIssue) {
                  const issueInput = document.createElement("input");
                  issueInput.type = "text";
                  issueInput.className = "status-select";
                  issueInput.placeholder = "Describe payout issue...";
                  issueInput.style.maxWidth = "160px";

                  const issueBtn = document.createElement("button");
                  issueBtn.type = "button";
                  issueBtn.className = "btn btn-danger btn-sm";
                  issueBtn.textContent = "Claim Issue";
                  issueBtn.addEventListener("click", async () => {
                    const msg = issueInput.value.trim();
                    if (msg.length < 5) {
                      showAlert("player-prize-message", "Please describe your issue (at least 5 characters).", "error");
                      return;
                    }
                    issueBtn.disabled = true;
                    issueBtn.textContent = "Sending...";
                    const { error: issErr } = await client.rpc("submit_prize_claim_issue", {
                      p_scrim_id: item.reg.scrim_id,
                      p_team_registration_id: item.reg.id,
                      p_issue_message: msg,
                    });
                    if (issErr) {
                      issueBtn.disabled = false;
                      issueBtn.textContent = "Claim Issue";
                      showAlert("player-prize-message", issErr.message, "error");
                    } else {
                      showAlert("player-prize-message", "Prize issue submitted to admin!", "success");
                      await loadMyScrims();
                    }
                  });
                  actionWrap.appendChild(issueInput);
                  actionWrap.appendChild(issueBtn);
                } else {
                  const lockedBtn = document.createElement("button");
                  lockedBtn.type = "button";
                  lockedBtn.className = "btn btn-secondary btn-sm";
                  lockedBtn.disabled = true;
                  const isBefore = lastMs !== null && Date.now() < lastMs;
                  lockedBtn.textContent = isBefore ? "Claim Issue (After last match)" : "Claim Window Closed (3d limit)";
                  lockedBtn.title = item.lastMatchDate
                    ? "Available within 3 days after last match (" + item.lastMatchDate + ")"
                    : "Available within 3 days after last match";
                  actionWrap.appendChild(lockedBtn);
                }
              }
            }

            cells[5].appendChild(actionWrap);

            prizeBody.appendChild(tr);
          });
        }
      }
    } finally {
      if (loadingEl) loadingEl.classList.add("is-hidden");
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    const saveBtn = document.getElementById("player-team-save-btn");
    if (saveBtn) saveBtn.addEventListener("click", saveTeamEdits);

    document.querySelectorAll("[data-team-modal-close]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = document.getElementById("player-team-modal");
        if (m) m.classList.add("is-hidden");
      });
    });
  });

  document.addEventListener("battlextreme:authorized", function (event) {
    if (event.detail && event.detail.user) {
      currentUser = event.detail.user;
      currentProfile = event.detail.profile || null;
      loadMyScrims();
    }
  });

  document.addEventListener("battlextreme:profile-updated", function (event) {
    if (event.detail && event.detail.profile) {
      currentProfile = event.detail.profile;
      loadMyScrims();
    }
  });
})();
