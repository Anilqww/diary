const calendarState = {
  user: null,
  entries: [],
  year: new Date().getFullYear(),
  month: new Date().getMonth(),
  selectedDate: null,
};

const calendarCurrentEmailEl = document.getElementById(
  "calendar-current-email",
);
const calendarLogoutBtn = document.getElementById("calendar-logout-btn");
const calendarStatusCard = document.getElementById("calendar-status-card");
const calendarStatusTitle = document.getElementById("calendar-status-title");
const calendarStatusText = document.getElementById("calendar-status-text");
const calendarContent = document.getElementById("calendar-content");

const monthTitleEl = document.getElementById("calendar-month-title");
const prevMonthBtn = document.getElementById("prev-month-btn");
const nextMonthBtn = document.getElementById("next-month-btn");
const todayMonthBtn = document.getElementById("today-month-btn");
const calendarGridEl = document.getElementById("calendar-grid");

const selectedDayTitleEl = document.getElementById("selected-day-title");
const selectedDaySubtitleEl = document.getElementById("selected-day-subtitle");
const selectedDayEntriesEl = document.getElementById("selected-day-entries");

const MONTH_NAMES = [
  "Январь",
  "Февраль",
  "Март",
  "Апрель",
  "Май",
  "Июнь",
  "Июль",
  "Август",
  "Сентябрь",
  "Октябрь",
  "Ноябрь",
  "Декабрь",
];

const MOOD_LABELS = {
  1: "Тяжёлое",
  2: "Пониженное",
  3: "Нейтральное",
  4: "Хорошее",
  5: "Отличное",
};

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDateKey(year, monthIndex, day) {
  const mm = String(monthIndex + 1).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

function getTodayKey() {
  const now = new Date();
  return formatDateKey(now.getFullYear(), now.getMonth(), now.getDate());
}

function getEarliestEntryMonth() {
  const dates = calendarState.entries
    .map((entry) => String(entry.entry_date || "").slice(0, 10))
    .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date))
    .sort();

  if (!dates.length) {
    const now = new Date();
    return now.getFullYear() * 12 + now.getMonth();
  }

  const [year, month] = dates[0].split("-").map(Number);
  return year * 12 + month - 1;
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

function showCalendarStatus(title, text) {
  calendarContent?.classList.add("hidden");
  calendarStatusCard?.classList.remove("hidden");

  if (calendarStatusTitle) calendarStatusTitle.textContent = title;
  if (calendarStatusText) calendarStatusText.textContent = text;
}

function showCalendarContent() {
  calendarStatusCard?.classList.add("hidden");
  calendarContent?.classList.remove("hidden");
}

function groupEntriesByDate() {
  const map = new Map();

  for (const entry of calendarState.entries) {
    const key = String(entry.entry_date || "").slice(0, 10);

    if (!key) continue;

    if (!map.has(key)) {
      map.set(key, []);
    }

    map.get(key).push(entry);
  }

  return map;
}

function getAvgMood(dayEntries) {
  if (!dayEntries || !dayEntries.length) return null;

  const sum = dayEntries.reduce(
    (acc, item) => acc + Number(item.mood_score || 0),
    0,
  );

  return Math.round(sum / dayEntries.length);
}

function renderSelectedDay(entriesByDate) {
  const dateKey = calendarState.selectedDate;

  if (!dateKey) {
    if (selectedDayTitleEl) {
      selectedDayTitleEl.textContent = "Выберите день в календаре";
    }

    if (selectedDaySubtitleEl) {
      selectedDaySubtitleEl.textContent =
        "Здесь появятся оценки настроения, часы сна и заметки за выбранную дату";
    }

    if (selectedDayEntriesEl) {
      selectedDayEntriesEl.innerHTML = "";
    }

    return;
  }

  const dayEntries = entriesByDate.get(dateKey) || [];

  if (selectedDayTitleEl) {
    selectedDayTitleEl.textContent = `Записи за ${dateKey}`;
  }

  if (!dayEntries.length) {
    if (selectedDaySubtitleEl) {
      selectedDaySubtitleEl.textContent = "За этот день записей нет.";
    }

    if (selectedDayEntriesEl) {
      selectedDayEntriesEl.innerHTML =
        '<p class="card-subtitle">Можно добавить запись за эту дату на странице дневника.</p>';
    }

    return;
  }

  if (selectedDaySubtitleEl) {
    selectedDaySubtitleEl.textContent = `Найдено записей: ${dayEntries.length}`;
  }

  if (selectedDayEntriesEl) {
    selectedDayEntriesEl.innerHTML = dayEntries
      .map((item) => {
        const score = Number(item.mood_score || 0);
        const label = MOOD_LABELS[score] || "";

        return `
          <article class="day-entry-item">
            <div class="day-entry-top">
              <span class="mood-badge mood-${escapeHtml(score)}">
                Настроение: <b>${escapeHtml(score)}</b> / 5${label ? ` — ${escapeHtml(label)}` : ""}
              </span>
              <span class="day-entry-meta">Сон: <b>${escapeHtml(item.sleep_hours)} ч</b></span>
              <span class="day-entry-meta">Погода: <b>${escapeHtml(item.weather)}</b></span>
            </div>
            <p class="day-entry-activity"><b>Активность:</b> ${escapeHtml(item.activity)}</p>
            <p class="day-entry-note">${escapeHtml(item.note || "Без заметки")}</p>
          </article>
        `;
      })
      .join("");
  }
}

function renderCalendar() {
  const { year, month, selectedDate } = calendarState;

  const now = new Date();
  const currentMonth = now.getFullYear() * 12 + now.getMonth();
  const displayedMonth = year * 12 + month;

  const earliestMonth = Math.min(getEarliestEntryMonth(), currentMonth);

  if (prevMonthBtn) {
    prevMonthBtn.disabled = displayedMonth <= earliestMonth;
  }

  if (nextMonthBtn) {
    nextMonthBtn.disabled = displayedMonth >= currentMonth;
  }

  const entriesByDate = groupEntriesByDate();
  const todayKey = getTodayKey();

  if (monthTitleEl) {
    monthTitleEl.textContent = `${MONTH_NAMES[month]} ${year}`;
  }

  const firstDayOfMonth = new Date(year, month, 1);
  const startOffset = (firstDayOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells = [];

  for (let i = 0; i < startOffset; i += 1) {
    cells.push('<div class="calendar-cell is-empty" aria-hidden="true"></div>');
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateKey = formatDateKey(year, month, day);
    const dayEntries = entriesByDate.get(dateKey) || [];
    const avgMood = getAvgMood(dayEntries);
    const moodClass = avgMood ? `mood-${avgMood}` : "mood-empty";
    const isSelected = selectedDate === dateKey ? " is-selected" : "";
    const isToday = todayKey === dateKey ? " is-today" : "";

    const badgeText = dayEntries.length ? `${avgMood}/5` : "—";

    cells.push(`
      <button
        type="button"
        class="calendar-cell ${moodClass}${isSelected}${isToday}"
        data-date="${escapeHtml(dateKey)}"
      >
        <span class="calendar-day-num">${day}</span>
        <span class="calendar-day-mood">${escapeHtml(badgeText)}</span>
      </button>
    `);
  }

  if (calendarGridEl) {
    calendarGridEl.innerHTML = cells.join("");
  }

  renderSelectedDay(entriesByDate);
}

async function initCalendarPage() {
  try {
    const meData = await api("/api/me");
    calendarState.user = meData.user || null;
  } catch (_) {
    calendarState.user = null;
  }

  if (!calendarState.user) {
    if (calendarCurrentEmailEl) calendarCurrentEmailEl.textContent = "—";

    showCalendarStatus(
      "Требуется вход",
      "Вы не авторизованы. Войдите в свой аккаунт на главной странице, чтобы открыть календарь настроения.",
    );

    return;
  }

  if (calendarCurrentEmailEl) {
    calendarCurrentEmailEl.textContent =
      calendarState.user.email || calendarState.user.username || "—";
  }

  showCalendarContent();

  try {
    const data = await api("/api/entries");
    calendarState.entries = Array.isArray(data.entries) ? data.entries : [];
  } catch (err) {
    showCalendarStatus(
      "Ошибка загрузки",
      err.message || "Не удалось загрузить записи для календаря.",
    );

    return;
  }

  calendarState.selectedDate = getTodayKey();

  renderCalendar();
}

prevMonthBtn?.addEventListener("click", () => {
  const displayedMonth = calendarState.year * 12 + calendarState.month;

  if (displayedMonth <= getEarliestEntryMonth()) return;

  calendarState.month -= 1;

  if (calendarState.month < 0) {
    calendarState.month = 11;
    calendarState.year -= 1;
  }

  renderCalendar();
});

nextMonthBtn?.addEventListener("click", () => {
  const now = new Date();
  const currentMonth = now.getFullYear() * 12 + now.getMonth();
  const displayedMonth = calendarState.year * 12 + calendarState.month;

  if (displayedMonth >= currentMonth) return;

  calendarState.month += 1;

  if (calendarState.month > 11) {
    calendarState.month = 0;
    calendarState.year += 1;
  }

  renderCalendar();
});

todayMonthBtn?.addEventListener("click", () => {
  const now = new Date();

  calendarState.year = now.getFullYear();
  calendarState.month = now.getMonth();
  calendarState.selectedDate = getTodayKey();

  renderCalendar();
});

calendarGridEl?.addEventListener("click", (event) => {
  const cell = event.target.closest("[data-date]");

  if (!cell) return;

  calendarState.selectedDate = cell.getAttribute("data-date");

  renderCalendar();
});

calendarLogoutBtn?.addEventListener("click", async () => {
  try {
    await api("/api/logout", { method: "POST" });
  } catch (_) {}

  window.location.href = "/";
});

initCalendarPage();
