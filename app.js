const state = {
  user: null,
  entries: [],
  search: "",
};

const headerActions = document.getElementById("header-actions");
const userPanel = document.getElementById("user-panel");
const currentUserEmailEl = document.getElementById("current-user-email");
const adminLink = document.getElementById("admin-link");
const openLoginBtn = document.getElementById("open-login-btn");
const openRegisterBtn = document.getElementById("open-register-btn");
const logoutBtn = document.getElementById("logout-btn");

const authModal = document.getElementById("auth-modal");
const authModalTitle = document.getElementById("auth-modal-title");
const closeAuthModalBtn = document.getElementById("close-auth-modal");
const loginForm = document.getElementById("login-form");
const registerForm = document.getElementById("register-form");
const authError = document.getElementById("auth-error");

const editModal = document.getElementById("edit-modal");
const closeEditModalBtn = document.getElementById("close-edit-modal");
const cancelEditBtn = document.getElementById("cancel-edit-btn");
const editEntryForm = document.getElementById("edit-entry-form");
const editError = document.getElementById("edit-error");

const editEntryId = document.getElementById("edit-entry-id");
const editEntryDate = document.getElementById("edit-entry-date");
const editMoodScore = document.getElementById("edit-mood-score");
const editSleepHours = document.getElementById("edit-sleep-hours");
const editWeather = document.getElementById("edit-weather");
const editActivity = document.getElementById("edit-activity");
const editNote = document.getElementById("edit-note");

const landingSection = document.getElementById("landing-section");
const diarySection = document.getElementById("diary-section");

const entryForm = document.getElementById("entry-form");
const entryDateInput = document.getElementById("entry-date");
const moodScoreInput = document.getElementById("mood-score");
const sleepHoursInput = document.getElementById("sleep-hours");
const weatherInput = document.getElementById("weather");
const activityInput = document.getElementById("activity");
const noteInput = document.getElementById("note");
const entryError = document.getElementById("entry-error");

const entriesBody = document.getElementById("entries-body");
const searchInput = document.getElementById("search-input");

const statTotal = document.getElementById("stat-total");
const statAvgMood = document.getElementById("stat-avg-mood");
const statAvgSleep = document.getElementById("stat-avg-sleep");

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function resetEntryForm() {
  entryForm?.reset();
  if (entryDateInput) entryDateInput.value = "";
  if (moodScoreInput) moodScoreInput.value = "";
  if (sleepHoursInput) sleepHoursInput.value = "";
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    ...options,
  });
  let data = null;
  try {
    data = await res.json();
  } catch (_) {
    data = null;
  }
  if (!res.ok) {
    throw new Error((data && data.error) || `Ошибка запроса (${res.status})`);
  }
  return data;
}

function openAuthModal(mode = "login") {
  authError.textContent = "";
  if (mode === "register") {
    authModalTitle.textContent = "Регистрация";
    loginForm.classList.add("hidden");
    registerForm.classList.remove("hidden");
  } else {
    authModalTitle.textContent = "Вход в аккаунт";
    registerForm.classList.add("hidden");
    loginForm.classList.remove("hidden");
  }
  authModal.classList.remove("hidden");
}

function closeAuthModal() {
  authModal.classList.add("hidden");
  authError.textContent = "";
}

function openEditModal(entry) {
  editError.textContent = "";
  editEntryId.value = String(entry.id);
  editEntryDate.value = entry.entry_date || "";
  editMoodScore.value = String(entry.mood_score ?? 4);
  editSleepHours.value = String(entry.sleep_hours ?? 7.5);
  editWeather.value = entry.weather || "";
  editActivity.value = entry.activity || "";
  editNote.value = entry.note || "";
  editModal.classList.remove("hidden");
}

function closeEditModal() {
  editModal.classList.add("hidden");
  editError.textContent = "";
  editEntryForm.reset();
}

function renderAuthUI() {
  const isAdmin = Boolean(state.user && state.user.role === "admin");
  if (adminLink) {
    adminLink.hidden = !isAdmin;
    adminLink.classList.toggle("hidden", !isAdmin);
  }

  if (state.user) {
    headerActions.classList.add("hidden");
    userPanel.classList.remove("hidden");
    if (currentUserEmailEl) {
      currentUserEmailEl.textContent =
        state.user.email || state.user.username || "—";
    }
    landingSection.classList.add("hidden");
    diarySection.classList.remove("hidden");
  } else {
    headerActions.classList.remove("hidden");
    userPanel.classList.add("hidden");
    if (currentUserEmailEl) {
      currentUserEmailEl.textContent = "—";
    }
    landingSection.classList.remove("hidden");
    diarySection.classList.add("hidden");
  }
}

function updateStats() {
  const total = state.entries.length;
  statTotal.textContent = String(total);

  if (!total) {
    statAvgMood.textContent = "0 / 5";
    statAvgSleep.textContent = "0 ч";
    return;
  }

  const moodSum = state.entries.reduce(
    (acc, item) => acc + Number(item.mood_score || 0),
    0,
  );
  const sleepSum = state.entries.reduce(
    (acc, item) => acc + Number(item.sleep_hours || 0),
    0,
  );

  statAvgMood.textContent = `${(moodSum / total).toFixed(1)} / 5`;
  statAvgSleep.textContent = `${(sleepSum / total).toFixed(1)} ч`;
}

function renderEntries() {
  const q = state.search.trim().toLowerCase();
  const filtered = q
    ? state.entries.filter((item) =>
        [
          item.entry_date,
          item.mood_score,
          item.sleep_hours,
          item.weather,
          item.activity,
          item.note,
        ]
          .filter(Boolean)
          .some((val) => String(val).toLowerCase().includes(q)),
      )
    : state.entries;

  if (!filtered.length) {
    entriesBody.innerHTML = '<tr><td colspan="7">Записей пока нет</td></tr>';
    return;
  }

  entriesBody.innerHTML = filtered
    .map(
      (item) => `
      <tr>
        <td class="col-date">${escapeHtml(item.entry_date)}</td>
        <td class="col-nowrap"><b>${escapeHtml(item.mood_score)}</b> / 5</td>
        <td class="col-nowrap">${escapeHtml(item.sleep_hours)} ч</td>
        <td>${escapeHtml(item.weather)}</td>
        <td>${escapeHtml(item.activity)}</td>
        <td>${escapeHtml(item.note || "—")}</td>
        <td class="col-nowrap">
          <div class="row-actions">
            <button class="btn btn-edit" type="button" data-edit-id="${escapeHtml(item.id)}">Изменить</button>
            <button class="btn btn-danger" type="button" data-delete-id="${escapeHtml(item.id)}">Удалить</button>
          </div>
        </td>
      </tr>
    `,
    )
    .join("");
}

async function loadEntries() {
  const data = await api("/api/entries");
  state.entries = Array.isArray(data.entries) ? data.entries : [];
  updateStats();
  renderEntries();
}

async function init() {
  resetEntryForm();
  try {
    const meData = await api("/api/me");
    state.user = meData.user || null;
  } catch (_) {
    state.user = null;
  }

  renderAuthUI();
  if (state.user) {
    await loadEntries();
  }
}

openLoginBtn?.addEventListener("click", () => openAuthModal("login"));
openRegisterBtn?.addEventListener("click", () => openAuthModal("register"));
closeAuthModalBtn?.addEventListener("click", closeAuthModal);

authModal?.addEventListener("click", (event) => {
  if (event.target === authModal) {
    closeAuthModal();
  }
});

closeEditModalBtn?.addEventListener("click", closeEditModal);
cancelEditBtn?.addEventListener("click", closeEditModal);

editModal?.addEventListener("click", (event) => {
  if (event.target === editModal) {
    closeEditModal();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (!editModal.classList.contains("hidden")) {
      closeEditModal();
    } else if (!authModal.classList.contains("hidden")) {
      closeAuthModal();
    }
  }
});

loginForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  authError.textContent = "";
  const email = document.getElementById("login-email").value.trim();
  const password = document.getElementById("login-password").value;

  try {
    const data = await api("/api/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    state.user = data.user;
    loginForm.reset();
    closeAuthModal();
    renderAuthUI();
    await loadEntries();
  } catch (err) {
    authError.textContent = err.message;
  }
});

registerForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  authError.textContent = "";
  const username = document.getElementById("reg-username").value.trim();
  const email = document.getElementById("reg-email").value.trim();
  const password = document.getElementById("reg-password").value;

  try {
    const data = await api("/api/register", {
      method: "POST",
      body: JSON.stringify({ username, email, password }),
    });
    state.user = data.user;
    registerForm.reset();
    closeAuthModal();
    renderAuthUI();
    await loadEntries();
  } catch (err) {
    authError.textContent = err.message;
  }
});

logoutBtn?.addEventListener("click", async () => {
  try {
    await api("/api/logout", { method: "POST" });
  } catch (_) {}
  state.user = null;
  state.entries = [];
  closeEditModal();
  renderAuthUI();
  updateStats();
  renderEntries();
});

entryForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  entryError.textContent = "";

  const payload = {
    entry_date: entryDateInput.value,
    mood_score: Number(moodScoreInput.value),
    sleep_hours: Number(sleepHoursInput.value),
    weather: weatherInput.value.trim(),
    activity: activityInput.value.trim(),
    note: noteInput.value.trim(),
  };

  try {
    await api("/api/entries", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    resetEntryForm();
    await loadEntries();
  } catch (err) {
    entryError.textContent = err.message;
  }
});

editEntryForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  editError.textContent = "";

  const id = editEntryId.value;
  const payload = {
    entry_date: editEntryDate.value,
    mood_score: Number(editMoodScore.value),
    sleep_hours: Number(editSleepHours.value),
    weather: editWeather.value.trim(),
    activity: editActivity.value.trim(),
    note: editNote.value.trim(),
  };

  try {
    await api(`/api/entries/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    closeEditModal();
    await loadEntries();
  } catch (err) {
    editError.textContent = err.message;
  }
});

entriesBody?.addEventListener("click", async (event) => {
  const editBtn = event.target.closest("[data-edit-id]");
  if (editBtn) {
    const id = editBtn.getAttribute("data-edit-id");
    const entry = state.entries.find((item) => String(item.id) === String(id));
    if (entry) {
      openEditModal(entry);
    }
    return;
  }

  const delBtn = event.target.closest("[data-delete-id]");
  if (delBtn) {
    const id = delBtn.getAttribute("data-delete-id");
    try {
      await api(`/api/entries/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      await loadEntries();
    } catch (err) {
      alert(err.message);
    }
  }
});

searchInput?.addEventListener("input", (event) => {
  state.search = event.target.value || "";
  renderEntries();
});

init();
