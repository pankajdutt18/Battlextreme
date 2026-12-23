
(function () {
  let authListenerRegistered = false;

    function getPagePrefix() {
    return window.location.pathname.indexOf("/pages/") !== -1 ? "" : "pages/";
  }

  function getRootPrefix() {
    return window.location.pathname.indexOf("/pages/") !== -1 ? "../" : "";
  }

    function showMessage(element, message, type) {
    if (!element) return;
    element.textContent = message;
    element.className = "form-alert " + (type ? "form-alert-" + type : "");
    element.classList.remove("is-hidden");
  }

  function clearMessage(element) {
    if (!element) return;
    element.textContent = "";
    element.classList.add("is-hidden");
  }

    function setButtonLoading(button, isLoading, loadingText, defaultText) {
    if (!button) return;
    button.disabled = isLoading;
    button.textContent = isLoading ? loadingText : defaultText;
  }

    function getSupabaseClient(messageEl) {
    const sb = window.BattleXtremeSupabase;
    if (!sb || !sb.client) {
      const msg =
        (sb && sb.configError) ||
        "Supabase client is unavailable. Please configure assets/js/supabase.js.";
      showMessage(messageEl, msg, "error");
      return null;
    }
    return sb.client;
  }

    async function fetchUserProfile(client, userId) {
    const { data, error } = await client
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .single();

    if (error) {
      return { profile: null, error: error };
    }
    return { profile: data, error: null };
  }

    function getDashboardUrl(role) {
    const prefix = getPagePrefix();
    if (role === "admin") return prefix + "admin-dashboard.html";
    if (role === "player") return prefix + "player-dashboard.html";
    return null;
  }

    function formatAuthError(error) {
    if (!error || !error.message) {
      return "An unexpected authentication error occurred. Please try again.";
    }
    const msg = error.message.toLowerCase();
    if (msg.includes("invalid login credentials")) {
      return "Invalid email or password. Please check your credentials and try again.";
    }
    if (msg.includes("email not confirmed")) {
      return "Please verify your email address before logging in. Check your inbox for the confirmation link.";
    }
    if (msg.includes("user already registered") || msg.includes("already been registered")) {
      return "An account with this email already exists. Try logging in instead.";
    }
    if (msg.includes("duplicate key") && msg.includes("username")) {
      return "This username is already taken. Please choose a different username.";
    }
    if (msg.includes("database error saving new user")) {
      return "Could not create profile: this username may already be taken, or the profiles table/trigger is missing. Try a unique username.";
    }
    if (msg.includes("password should be at least")) {
      return "Password is too weak. Please use at least 6 characters.";
    }
    return error.message;
  }

    function initPasswordToggles() {
    const toggles = document.querySelectorAll("[data-toggle-password]");
    toggles.forEach(function (button) {
      button.addEventListener("click", function () {
        const targetId = button.getAttribute("data-toggle-password");
        const input = document.getElementById(targetId);
        if (!input) return;
        const isPassword = input.type === "password";
        input.type = isPassword ? "text" : "password";
        button.textContent = isPassword ? "Hide" : "Show";
        button.setAttribute(
          "aria-label",
          isPassword ? "Hide password" : "Show password"
        );
      });
    });
  }

    function initRegisterForm() {
    const form = document.getElementById("register-form");
    if (!form) return;

    const messageEl = document.getElementById("auth-message");
    const submitBtn = document.getElementById("register-submit-btn");

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      clearMessage(messageEl);

      const fullName = form.fullName.value.trim();
      const username = form.username.value.trim();
      const email = form.email.value.trim();
      const bgmiIgn = form.ign.value.trim();
      const bgmiId = form.bgmiUid.value.trim();
      const password = form.password.value;
      const confirmPassword = form.confirmPassword.value;
      if (!fullName || !username || !email || !bgmiIgn || !bgmiId || !password || !confirmPassword) {
        showMessage(messageEl, "Please fill in all required fields.", "error");
        return;
      }

      if (!/^[a-zA-Z0-9_]{3,24}$/.test(username)) {
        showMessage(
          messageEl,
          "Username must be 3â€“24 characters and contain only letters, numbers, or underscores.",
          "error"
        );
        return;
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showMessage(messageEl, "Please enter a valid email address.", "error");
        return;
      }

      if (!/^\d{6,15}$/.test(bgmiId)) {
        showMessage(
          messageEl,
          "BGMI Character ID must be 6â€“15 digits.",
          "error"
        );
        return;
      }

      if (password.length < 6) {
        showMessage(
          messageEl,
          "Password must be at least 6 characters long.",
          "error"
        );
        return;
      }

      if (password !== confirmPassword) {
        showMessage(
          messageEl,
          "Password and Confirm Password do not match.",
          "error"
        );
        return;
      }

      const client = getSupabaseClient(messageEl);
      if (!client) return;

      setButtonLoading(submitBtn, true, "Creating Account...", "Create Player Account");

      try {
        const { data, error } = await client.auth.signUp({
          email: email,
          password: password,
          options: {
            data: {
              full_name: fullName,
              username: username,
              bgmi_ign: bgmiIgn,
              bgmi_id: bgmiId,
            },
          },
        });

        if (error) {
          showMessage(messageEl, formatAuthError(error), "error");
          return;
        }
        if (!data.session) {
          showMessage(
            messageEl,
            "Account created successfully! You can now log in.",
            "success"
          );
          form.reset();
          return;
        }
        if (data.user) {
          const { profile, error: profileError } = await fetchUserProfile(
            client,
            data.user.id
          );

          if (profileError || !profile) {
            const { error: insertError } = await client.from("profiles").insert([
              {
                id: data.user.id,
                username: username,
                full_name: fullName,
                bgmi_ign: bgmiIgn,
                bgmi_id: bgmiId,
                email: email,
                role: "player",
              },
            ]);

            if (insertError) {
              showMessage(
                messageEl,
                "Your account was created, but saving your player profile failed (" +
                  formatAuthError(insertError) +
                  "). Please log in and update your profile.",
                "error"
              );
              return;
            }
          }

          showMessage(
            messageEl,
            "Account created! Redirecting to your Player Dashboard...",
            "success"
          );
          window.location.href = getDashboardUrl("player");
        }
      } catch (err) {
        showMessage(
          messageEl,
          "Unable to connect to authentication service. Please try again.",
          "error"
        );
      } finally {
        setButtonLoading(submitBtn, false, "Creating Account...", "Create Player Account");
      }
    });
  }

    function initLoginForm() {
    const form = document.getElementById("login-form");
    if (!form) return;

    const messageEl = document.getElementById("auth-message");
    const submitBtn = document.getElementById("login-submit-btn");
    (async function checkExistingSession() {
      const sb = window.BattleXtremeSupabase;
      if (!sb || !sb.client) return;
      const { data } = await sb.client.auth.getSession();
      if (data && data.session && data.session.user) {
        const { profile } = await fetchUserProfile(sb.client, data.session.user.id);
        const dest = profile ? getDashboardUrl(profile.role) : null;
        if (dest) {
          window.location.href = dest;
        }
      }
    })();

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      clearMessage(messageEl);

      const email = form.email.value.trim();
      const password = form.password.value;

      if (!email || !password) {
        showMessage(messageEl, "Please enter both email and password.", "error");
        return;
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showMessage(messageEl, "Please enter a valid email address.", "error");
        return;
      }

      const client = getSupabaseClient(messageEl);
      if (!client) return;

      setButtonLoading(submitBtn, true, "Signing In...", "Login");

      try {
        const { data, error } = await client.auth.signInWithPassword({
          email: email,
          password: password,
        });

        if (error) {
          showMessage(messageEl, formatAuthError(error), "error");
          return;
        }

        if (!data || !data.user) {
          showMessage(messageEl, "Login failed. Please try again.", "error");
          return;
        }
        const { profile, error: profileError } = await fetchUserProfile(
          client,
          data.user.id
        );

        if (profileError || !profile) {
          console.error("Profile fetch error:", profileError);
          const detail = profileError && profileError.message ? " (" + profileError.message + ")" : "";
          showMessage(
            messageEl,
            "Signed in, but your profile record could not be loaded from the database" + detail + ".",
            "error"
          );
          return;
        }

        const destination = getDashboardUrl(profile.role);
        if (!destination) {
          showMessage(
            messageEl,
            "Account role is not recognized. Access denied.",
            "error"
          );
          return;
        }
        const params = new URLSearchParams(window.location.search);
        const redirectTarget = params.get("redirect");
        const isSafeRedirect =
          redirectTarget &&
          (redirectTarget === "play.html" || redirectTarget.startsWith("scrim-details.html?"));
        const finalUrl =
          profile.role === "player" && isSafeRedirect
            ? getPagePrefix() + redirectTarget
            : destination;

        showMessage(messageEl, "Login successful! Redirecting...", "success");
        window.location.href = finalUrl;
      } catch (err) {
        showMessage(
          messageEl,
          "Unable to connect to Supabase. Please check your network and configuration.",
          "error"
        );
      } finally {
        setButtonLoading(submitBtn, false, "Signing In...", "Login");
      }
    });
    const forgotToggleBtn = document.getElementById("forgot-password-toggle");
    const forgotPanel = document.getElementById("forgot-password-panel");
    const forgotForm = document.getElementById("forgot-password-form");
    const forgotMsgEl = document.getElementById("forgot-message");
    const forgotSubmitBtn = document.getElementById("forgot-submit-btn");

    if (forgotToggleBtn && forgotPanel) {
      forgotToggleBtn.addEventListener("click", function () {
        const isHidden = forgotPanel.classList.toggle("is-hidden");
        forgotToggleBtn.setAttribute("aria-expanded", String(!isHidden));
      });
    }

    if (forgotForm) {
      forgotForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        clearMessage(forgotMsgEl);

        const resetEmail = forgotForm.resetEmail.value.trim();
        if (!resetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resetEmail)) {
          showMessage(forgotMsgEl, "Please enter a valid email address.", "error");
          return;
        }

        const client = getSupabaseClient(forgotMsgEl);
        if (!client) return;

        setButtonLoading(forgotSubmitBtn, true, "Sending...", "Send Recovery Email");

        try {
          const redirectTo =
            window.location.origin +
            window.location.pathname.replace("login.html", "reset-password.html");

          const { error } = await client.auth.resetPasswordForEmail(resetEmail, {
            redirectTo: redirectTo,
          });

          if (error) {
            showMessage(forgotMsgEl, formatAuthError(error), "error");
            return;
          }

          showMessage(
            forgotMsgEl,
            "If an account exists for that email, a password recovery link has been sent.",
            "success"
          );
          forgotForm.reset();
        } catch (err) {
          showMessage(
            forgotMsgEl,
            "Failed to send recovery email. Please try again later.",
            "error"
          );
        } finally {
          setButtonLoading(forgotSubmitBtn, false, "Sending...", "Send Recovery Email");
        }
      });
    }
  }

    function initResetPasswordForm() {
    const form = document.getElementById("reset-password-form");
    if (!form) return;

    const messageEl = document.getElementById("reset-message");
    const submitBtn = document.getElementById("reset-submit-btn");

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      clearMessage(messageEl);

      const newPassword = form.newPassword.value;
      const confirmNewPassword = form.confirmNewPassword.value;

      if (newPassword.length < 6) {
        showMessage(
          messageEl,
          "New password must be at least 6 characters long.",
          "error"
        );
        return;
      }

      if (newPassword !== confirmNewPassword) {
        showMessage(
          messageEl,
          "New password and confirmation do not match.",
          "error"
        );
        return;
      }

      const client = getSupabaseClient(messageEl);
      if (!client) return;

      setButtonLoading(submitBtn, true, "Updating...", "Update Password");

      try {
        const { data: sessionData } = await client.auth.getSession();
        if (!sessionData || !sessionData.session) {
          showMessage(
            messageEl,
            "Recovery session is missing or expired. Please request a new password reset link from the Login page.",
            "error"
          );
          return;
        }

        const { error } = await client.auth.updateUser({
          password: newPassword,
        });

        if (error) {
          showMessage(messageEl, formatAuthError(error), "error");
          return;
        }

        showMessage(
          messageEl,
          "Password updated successfully! You can now log in with your new password.",
          "success"
        );
        form.reset();
      } catch (err) {
        showMessage(
          messageEl,
          "Unable to update password. Please try again.",
          "error"
        );
      } finally {
        setButtonLoading(submitBtn, false, "Updating...", "Update Password");
      }
    });
  }

    async function handleLogout() {
    const sb = window.BattleXtremeSupabase;
    const loginUrl = getPagePrefix() + "login.html";

    if (sb && sb.client) {
      try {
        await sb.client.auth.signOut();
      } catch (err) {
      }
    }
    window.location.href = loginUrl;
  }

  function bindLogoutButtons() {
    const buttons = document.querySelectorAll("[data-logout-btn]");
    buttons.forEach(function (button) {
      button.addEventListener("click", handleLogout);
    });
  }

    async function initSharedAuthState() {
    const sb = window.BattleXtremeSupabase;
    const navAuthLink = document.getElementById("nav-auth-link");
    const navLogoutBtn = document.getElementById("nav-logout-btn");

    async function syncNavbar(session) {
      if (!navAuthLink) return;

      if (session && session.user && sb && sb.client) {
        const { profile } = await fetchUserProfile(sb.client, session.user.id);
        const dashboardUrl = profile
          ? getDashboardUrl(profile.role)
          : getPagePrefix() + "player-dashboard.html";

        navAuthLink.textContent = "Dashboard";
        navAuthLink.setAttribute("href", dashboardUrl || getPagePrefix() + "login.html");

        if (navLogoutBtn) {
          navLogoutBtn.classList.remove("is-hidden");
        }
      } else {
        navAuthLink.textContent = "Login";
        navAuthLink.setAttribute("href", getPagePrefix() + "login.html");
        if (navLogoutBtn) {
          navLogoutBtn.classList.add("is-hidden");
        }
      }
    }

    if (!sb || !sb.client) {
      syncNavbar(null);
      return;
    }

    const { data } = await sb.client.auth.getSession();
    await syncNavbar(data ? data.session : null);

    if (!authListenerRegistered) {
      authListenerRegistered = true;
      sb.client.auth.onAuthStateChange(function (_event, session) {
        syncNavbar(session);
      });
    }
  }

    async function guardDashboardPage() {
    const requiredRole = document.body.getAttribute("data-require-role");
    if (!requiredRole) return;

    const guardBanner = document.getElementById("dashboard-guard-status");
    const protectedContent = document.getElementById("dashboard-protected-content");
    const loginUrl = getPagePrefix() + "login.html";

    const sb = window.BattleXtremeSupabase;
    if (!sb || !sb.client) {
      showMessage(
        guardBanner,
        (sb && sb.configError) || "Supabase is not configured. Redirecting to login...",
        "error"
      );
      setTimeout(function () {
        window.location.href = loginUrl;
      }, 1500);
      return;
    }

    const { data, error } = await sb.client.auth.getSession();
    if (error || !data || !data.session || !data.session.user) {
      window.location.href = loginUrl;
      return;
    }

    const { profile, error: profileError } = await fetchUserProfile(
      sb.client,
      data.session.user.id
    );

    if (profileError || !profile) {
      console.error("Dashboard guard profile error:", profileError);
      const detail = profileError && profileError.message ? " (" + profileError.message + ")" : "";
      showMessage(
        guardBanner,
        "Unable to verify your account profile" + detail + ". Redirecting to login...",
        "error"
      );
      setTimeout(function () {
        window.location.href = loginUrl;
      }, 1500);
      return;
    }
    if (profile.role !== requiredRole) {
      if (profile.role === "admin") {
        window.location.href = getPagePrefix() + "admin-dashboard.html";
      } else if (profile.role === "player") {
        window.location.href = getPagePrefix() + "player-dashboard.html";
      } else {
        window.location.href = loginUrl;
      }
      return;
    }
    if (guardBanner) {
      guardBanner.classList.add("is-hidden");
    }
    if (protectedContent) {
      protectedContent.classList.remove("is-hidden");
    }

    document.dispatchEvent(
      new CustomEvent("battlextreme:authorized", {
        detail: { user: data.session.user, profile: profile },
      })
    );
  }
  window.BattleXtremeAuth = {
    showMessage: showMessage,
    clearMessage: clearMessage,
    setButtonLoading: setButtonLoading,
    fetchUserProfile: fetchUserProfile,
    formatAuthError: formatAuthError,
    getRootPrefix: getRootPrefix,
  };

  document.addEventListener("DOMContentLoaded", function () {
    initPasswordToggles();
    bindLogoutButtons();
    initRegisterForm();
    initLoginForm();
    initResetPasswordForm();
    initSharedAuthState();
    guardDashboardPage();
  });
})();
