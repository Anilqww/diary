const adminState = {
  user: null,
  users: [],
  entries: [],
  search: "",
};

const adminCurrentEmailEl = document.getElementById("admin-current-email");
const adminLogoutBtn = document.getElementById("admin-logout-btn");
const adminStatusCard = document.getElementById("admin-status-card");
const adminStatusTitle = document.getElementById("admin-status-title");
const adminStatusText = document.getElementById("admin-status-text");
const adminContent = document.getElementById("admin-content");

const adminStatUsers = document.getElementById("admin-stat-users");
const adminStatEntries = document.getElementById("admin-stat-entries");
const adminStatMood = document.getElementById("admin-stat-mood");

const adminUsersBody = document.getElementById("admin-users-body");
const adminEntriesBody = document.getElementById("admin-entries-body");
const adminSearchInput = document.getElementById("admin-search-input");

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getEntryEmail(item) {
  return item.email || item.user_email || "—";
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
    const err = new Error(
      (data && data.error) || `Ошибка запроса (${res.status})`,
    );
    err.status = res.status;
    throw err;
  }
  return data;
}

function showStatus(title, text) {
  adminContent?.classList.add("hidden");
  adminStatusCard?.classList.remove("hidden");
  if (adminStatusTitle) adminStatusTitle.textContent = title;
  if (adminStatusText) adminStatusText.textContent = text;
}

function showAdminPanel() {
  adminStatusCard?.classList.add("hidden");
  adminContent?.classList.remove("hidden");
}

function updateAdminStats() {
  const usersCount = adminState.users.length;
  const entriesCount = adminState.entries.length;

  if (adminStatUsers) adminStatUsers.textContent = String(usersCount);
  if (adminStatEntries) adminStatEntries.textContent = String(entriesCount);

  if (!entriesCount) {
    if (adminStatMood) adminStatMood.textContent = "0 / 5";
    return;
  }

  const moodSum = adminState.entries.reduce(
    (acc, item) => acc + Number(item.mood_score || 0),
    0,
  );
  if (adminStatMood) {
    adminStatMood.textContent = `${(moodSum / entriesCount).toFixed(1)} / 5`;
  }
}

function renderUsers() {
  if (!adminUsersBody) return;

  if (!adminState.users.length) {
    adminUsersBody.innerHTML =
      '<tr><td colspan="5">Пользователей пока нет</td></tr>';
    return;
  }

  adminUsersBody.innerHTML = adminState.users
    .map(
      (u) => `
      <tr>
        <td class="col-nowrap">${escapeHtml(u.id)}</td>
        <td>${escapeHtml(u.username || "—")}</td>
        <td>${escapeHtml(u.email)}</td>
        <td class="col-nowrap"><b>${escapeHtml(u.role)}</b></td>
        <td class="col-nowrap">${escapeHtml(u.entries_count ?? 0)}</td>
      </tr>
    `,
    )
    .join("");
}

function renderAdminEntries() {
  if (!adminEntriesBody) return;

  const query = adminState.search.trim().toLowerCase();
  const filtered = query
    ? adminState.entries.filter((item) =>
        [
          getEntryEmail(item),
          item.username,
          item.entry_date,
          item.mood_score,
          item.sleep_hours,
          item.weather,
          item.activity,
          item.note,
        ]
          .filter(Boolean)
          .some((val) => String(val).toLowerCase().includes(query)),
      )
    : adminState.entries;

  if (!filtered.length) {
    adminEntriesBody.innerHTML =
      '<tr><td colspan="8">Записей не найдено</td></tr>';
    return;
  }

  adminEntriesBody.innerHTML = filtered
    .map(
      (item) => `
      <tr>
        <td>${escapeHtml(getEntryEmail(item))}</td>
        <td class="col-date">${escapeHtml(item.entry_date)}</td>
        <td class="col-nowrap"><b>${escapeHtml(item.mood_score)}</b> / 5</td>
        <td class="col-nowrap">${escapeHtml(item.sleep_hours)} ч</td>
        <td>${escapeHtml(item.weather)}</td>
        <td>${escapeHtml(item.activity)}</td>
        <td>${escapeHtml(item.note || "—")}</td>
        <td class="col-nowrap">
          <button class="btn btn-danger" type="button" data-admin-delete-entry="${escapeHtml(item.id)}">
            Удалить
          </button>
        </td>
      </tr>
    `,
    )
    .join("");
}

async function loadAdminOverview() {
  const data = await api("/api/admin/overview");
  adminState.users = Array.isArray(data.users) ? data.users : [];
  adminState.entries = Array.isArray(data.entries) ? data.entries : [];
  updateAdminStats();
  renderUsers();
  renderAdminEntries();
}

async function initAdminPage() {
  try {
    const meData = await api("/api/me");
    adminState.user = meData.user || null;
  } catch (_) {
    adminState.user = null;
  }

  if (!adminState.user) {
    if (adminCurrentEmailEl) adminCurrentEmailEl.textContent = "—";
    showStatus(
      "Требуется вход",
      "Вы не авторизованы. Войдите в аккаунт администратора на главной странице.",
    );
    return;
  }

  if (adminCurrentEmailEl) {
    adminCurrentEmailEl.textContent =
      adminState.user.email || adminState.user.username || "—";
  }

  if (adminState.user.role !== "admin") {
    showStatus(
      "Недостаточно прав",
      "Раздел доступен только пользователям с ролью admin.",
    );
    return;
  }

  try {
    showAdminPanel();
    await loadAdminOverview();
  } catch (err) {
    showStatus(
      "Ошибка загрузки",
      err.message || "Не удалось загрузить данные панели администратора.",
    );
  }
}

adminLogoutBtn?.addEventListener("click", async () => {
  try {
    await api("/api/logout", { method: "POST" });
  } catch (_) {}
  window.location.href = "/";
});

adminSearchInput?.addEventListener("input", (event) => {
  adminState.search = event.target.value || "";
  renderAdminEntries();
});

adminEntriesBody?.addEventListener("click", async (event) => {
  const delBtn = event.target.closest("[data-admin-delete-entry]");
  if (!delBtn) return;
  const id = delBtn.getAttribute("data-admin-delete-entry");
  try {
    await api(`/api/entries/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await loadAdminOverview();
  } catch (err) {
    alert(err.message);
  }
});

initAdminPage();
