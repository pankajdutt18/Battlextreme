
(function () {
  let currentProfile = null;

  function formatDate(isoString) {
    if (!isoString) return "â€”";
    try {
      return new Date(isoString).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    } catch (e) {
      return isoString;
    }
  }

  function renderProfile(profile) {
    currentProfile = profile;

    const fieldMap = {
      "profile-full-name": profile.full_name,
      "profile-username": profile.username,
      "profile-email": profile.email,
      "profile-bgmi-ign": profile.bgmi_ign,
      "profile-bgmi-id": profile.bgmi_id,
      "profile-upi-id": profile.upi_id || "Not added",
      "profile-role": profile.role ? profile.role.toUpperCase() : "PLAYER",
      "profile-created-at": formatDate(profile.created_at),
    };

    Object.keys(fieldMap).forEach(function (id) {
      const el = document.getElementById(id);
      if (el) {
        el.textContent = fieldMap[id] || "â€”";
      }
    });
    const editForm = document.getElementById("edit-profile-form");
    if (editForm) {
      editForm.fullName.value = profile.full_name || "";
      editForm.username.value = profile.username || "";
      editForm.bgmiIgn.value = profile.bgmi_ign || "";
      editForm.bgmiId.value = profile.bgmi_id || "";
      if (editForm.upiId) editForm.upiId.value = profile.upi_id || "";
    }
  }

  function initProfileEditor() {
    const editBtn = document.getElementById("edit-profile-btn");
    const cancelBtn = document.getElementById("cancel-edit-profile-btn");
    const viewPanel = document.getElementById("profile-view-panel");
    const editForm = document.getElementById("edit-profile-form");
    const messageEl = document.getElementById("profile-message");
    const saveBtn = document.getElementById("save-profile-btn");

    if (!editBtn || !editForm || !viewPanel) return;

    editBtn.addEventListener("click", function () {
      window.BattleXtremeAuth.clearMessage(messageEl);
      viewPanel.classList.add("is-hidden");
      editForm.classList.remove("is-hidden");
    });

    if (cancelBtn) {
      cancelBtn.addEventListener("click", function () {
        window.BattleXtremeAuth.clearMessage(messageEl);
        if (currentProfile) renderProfile(currentProfile);
        editForm.classList.add("is-hidden");
        viewPanel.classList.remove("is-hidden");
      });
    }

    editForm.addEventListener("submit", async function (event) {
      event.preventDefault();
      window.BattleXtremeAuth.clearMessage(messageEl);

      const fullName = editForm.fullName.value.trim();
      const username = editForm.username.value.trim();
      const bgmiIgn = editForm.bgmiIgn.value.trim();
      const bgmiId = editForm.bgmiId.value.trim();
      const upiId = editForm.upiId ? editForm.upiId.value.trim() : "";

      if (!fullName || !username || !bgmiIgn || !bgmiId) {
        window.BattleXtremeAuth.showMessage(
          messageEl,
          "All editable profile fields are required.",
          "error"
        );
        return;
      }

      if (!/^[a-zA-Z0-9_]{3,24}$/.test(username)) {
        window.BattleXtremeAuth.showMessage(
          messageEl,
          "Username must be 3â€“24 characters (letters, numbers, underscores only).",
          "error"
        );
        return;
      }

      if (!/^\d{6,15}$/.test(bgmiId)) {
        window.BattleXtremeAuth.showMessage(
          messageEl,
          "BGMI Character ID must be 6â€“15 digits.",
          "error"
        );
        return;
      }

      if (upiId && !/^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,}$/.test(upiId)) {
        window.BattleXtremeAuth.showMessage(
          messageEl,
          "Please enter a valid UPI ID (e.g. yourname@upi).",
          "error"
        );
        return;
      }

      const sb = window.BattleXtremeSupabase;
      if (!sb || !sb.client || !currentProfile) {
        window.BattleXtremeAuth.showMessage(
          messageEl,
          "Unable to save profile: active session not found.",
          "error"
        );
        return;
      }

      window.BattleXtremeAuth.setButtonLoading(
        saveBtn,
        true,
        "Saving...",
        "Save Changes"
      );

      try {
        const { data, error } = await sb.client
          .from("profiles")
          .update({
            full_name: fullName,
            username: username,
            bgmi_ign: bgmiIgn,
            bgmi_id: bgmiId,
            upi_id: upiId || null,
          })
          .eq("id", currentProfile.id)
          .select(
            "id, username, full_name, bgmi_ign, bgmi_id, email, upi_id, role, created_at, updated_at"
          )
          .single();

        if (error) {
          window.BattleXtremeAuth.showMessage(
            messageEl,
            window.BattleXtremeAuth.formatAuthError(error),
            "error"
          );
          return;
        }

        renderProfile(data);
        document.dispatchEvent(
          new CustomEvent("battlextreme:profile-updated", { detail: { profile: data } })
        );
        editForm.classList.add("is-hidden");
        viewPanel.classList.remove("is-hidden");
        window.BattleXtremeAuth.showMessage(
          messageEl,
          "Profile updated successfully.",
          "success"
        );
      } catch (err) {
        window.BattleXtremeAuth.showMessage(
          messageEl,
          "Failed to update profile. Please try again.",
          "error"
        );
      } finally {
        window.BattleXtremeAuth.setButtonLoading(
          saveBtn,
          false,
          "Saving...",
          "Save Changes"
        );
      }
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    initProfileEditor();
  });

  document.addEventListener("battlextreme:authorized", function (event) {
    if (event.detail && event.detail.profile) {
      renderProfile(event.detail.profile);
    }
  });
})();
