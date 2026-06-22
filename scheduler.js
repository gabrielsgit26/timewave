const DAY_START_HOUR = 0;
const DAY_END_HOUR = 24;

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

const DEFAULT_RULES = [
  { id: "default-mwf", type: "weekly", days: [1, 3, 5], startTime: "08:00", endTime: "14:00", label: "Client work", color: "#3b82f6", timeZone: CLIENT_TZ, alertStart: 15, alertEnd: 5 },
  { id: "default-tuth", type: "weekly", days: [2, 4], startTime: "13:00", endTime: "18:00", label: "Client work", color: "#6366f1", timeZone: CLIENT_TZ, alertStart: 15, alertEnd: 5 },
  { id: "default-weekend", type: "weekly", days: [0, 6], startTime: "12:00", endTime: "17:00", label: "Client work", color: "#8b5cf6", timeZone: CLIENT_TZ, alertStart: 15, alertEnd: 5 }
];

const DEFAULT_SETTINGS = {
  clientTimezone: CLIENT_TZ,
  displayTimezone: DEFAULT_DISPLAY_TZ,
  viewMode: "local",
  alertsEnabled: true,
  alertStartMinutes: 15,
  alertEndMinutes: 5
};

let state = {
  rules: [],
  settings: { ...DEFAULT_SETTINGS }
};

const timelineEl = document.getElementById("timeline");
const scrollContainer = document.getElementById("scroll-container");
const todayBtn = document.getElementById("today-btn");
const addRuleBtn = document.getElementById("add-rule-btn");
const addEventToolbarBtn = document.getElementById("add-event-toolbar-btn");
const rulesListEl = document.getElementById("rules-list");
const modalEl = document.getElementById("rule-modal");
const ruleForm = document.getElementById("rule-form");
const modalTitle = document.getElementById("modal-title");
const cancelBtn = document.getElementById("cancel-btn");
const deleteBtn = document.getElementById("delete-btn");
const ruleTypeSelect = document.getElementById("rule-type");
const weeklyDaysGroup = document.getElementById("weekly-days-group");
const specialDateGroup = document.getElementById("special-date-group");
const alertsToggle = document.getElementById("alerts-enabled");
const alertStartInput = document.getElementById("alert-start-minutes");
const alertEndInput = document.getElementById("alert-end-minutes");
const clientTzSelect = document.getElementById("client-timezone");
const displayTzSelect = document.getElementById("display-timezone");
const viewModeSelect = document.getElementById("view-mode");
const legendTzEl = document.getElementById("legend-timezone");
const ruleTimeHintEl = document.getElementById("rule-time-hint");
const ruleTimezoneSelect = document.getElementById("rule-timezone");

let editingRuleId = null;
let scrollObserver = null;
let isRendering = false;
let isLoadingWeeks = false;
let nowLineTimer = null;

function timelineViewTz() {
  const { clientTimezone, displayTimezone, viewMode } = state.settings;
  return viewMode === "client" ? clientTimezone : displayTimezone;
}

function getNowLineLeftPercent() {
  const parts = getZonedParts(new Date(), timelineViewTz());
  const minutes = parts.hour * 60 + parts.minute;
  const totalMinutes = (DAY_END_HOUR - DAY_START_HOUR) * 60;
  const rangeStart = DAY_START_HOUR * 60;
  return ((minutes - rangeStart) / totalMinutes) * 100;
}

function updateNowLines() {
  const left = getNowLineLeftPercent();
  const visible = left >= 0 && left <= 100;

  document.querySelectorAll(".now-line").forEach((line) => {
    line.style.left = `${left}%`;
    line.style.opacity = visible ? "1" : "0";
  });
}

function startNowLineTimer() {
  if (nowLineTimer) clearInterval(nowLineTimer);
  updateNowLines();
  nowLineTimer = setInterval(updateNowLines, 30000);
}

function uid() {
  return "rule-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function calendarTz() {
  return state.settings.viewMode === "client"
    ? state.settings.clientTimezone
    : state.settings.displayTimezone;
}

function dateFromIso(iso) {
  const [y, mo, d] = iso.split("-").map(Number);
  return new Date(y, mo - 1, d);
}

function isoDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function startOfWeek(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay());
  return d;
}

function todayCalendarDate() {
  return dateFromIso(isoDateInZone(new Date(), calendarTz()));
}

function isToday(date) {
  return isoDate(date) === isoDateInZone(new Date(), calendarTz());
}

function isWeekend(date) {
  return date.getDay() === 0 || date.getDay() === 6;
}

function populateTimezoneSelects() {
  const options = TIMEZONE_OPTIONS.map(
    (o) => `<option value="${o.value}">${o.label}</option>`
  ).join("");

  clientTzSelect.innerHTML = options;
  displayTzSelect.innerHTML = options;
  clientTzSelect.value = state.settings.clientTimezone;
  displayTzSelect.value = state.settings.displayTimezone;
  viewModeSelect.value = state.settings.viewMode;
}

function populateRuleTimezoneSelect(selectedTz) {
  if (!ruleTimezoneSelect) return;
  ruleTimezoneSelect.innerHTML = TIMEZONE_OPTIONS.map(
    (o) => `<option value="${o.value}">${o.label}</option>`
  ).join("");
  ruleTimezoneSelect.value = selectedTz || state.settings.displayTimezone;
}

function updateRuleTimeHint() {
  if (!ruleTimeHintEl || !ruleTimezoneSelect) return;
  const tz = ruleTimezoneSelect.value;
  ruleTimeHintEl.textContent = `Start/end times use ${getTimezoneShort(tz)} (${getTimezoneLabel(tz)}).`;
}

function updateTimezoneLabels() {
  const clientShort = getTimezoneShort(state.settings.clientTimezone);
  const displayShort = getTimezoneShort(state.settings.displayTimezone);
  const mode = state.settings.viewMode;

  if (mode === "client") {
    legendTzEl.textContent = `Timeline in ${clientShort} (client time)`;
  } else if (mode === "local") {
    legendTzEl.textContent = `Timeline in ${displayShort} (your time)`;
  } else {
    legendTzEl.textContent = `Your time (${displayShort}) with ${clientShort} in tooltips`;
  }

  updateRuleTimeHint();
}

async function loadState() {
  const data = await chrome.storage.local.get(["rules", "settings"]);
  state.rules = (data.rules?.length ? data.rules : structuredClone(DEFAULT_RULES)).map((rule) => ({
    ...rule,
    timeZone: rule.timeZone || (rule.id?.startsWith("default-") ? CLIENT_TZ : (data.settings?.displayTimezone || DEFAULT_DISPLAY_TZ))
  }));
  state.settings = { ...DEFAULT_SETTINGS, ...data.settings };
  alertsToggle.checked = state.settings.alertsEnabled;
  alertStartInput.value = state.settings.alertStartMinutes;
  alertEndInput.value = state.settings.alertEndMinutes;
  populateTimezoneSelects();
  populateRuleTimezoneSelect(state.settings.displayTimezone);
  updateTimezoneLabels();
}

async function saveState() {
  await chrome.storage.local.set({
    rules: state.rules,
    settings: state.settings
  });
  try {
    chrome.runtime.sendMessage({ type: "reschedule-alarms" });
  } catch {
    // Page may reload before the service worker responds.
  }
}

function getBlocksForRow(dateIso) {
  const { clientTimezone, displayTimezone, viewMode } = state.settings;
  const displayTz = viewMode === "client" ? clientTimezone : displayTimezone;
  return getDisplayBlocksForDate(dateIso, displayTz, state.rules, clientTimezone);
}

function formatBlockPeriod(block) {
  const { displayTimezone, viewMode } = state.settings;
  const displayTz = viewMode === "client" ? state.settings.clientTimezone : displayTimezone;
  const displayRange = `${formatMinutes12(block.startMin)} – ${formatMinutes12(block.endMin)} ${getTimezoneShort(displayTz)}`;

  if (block.sourceTz === displayTz) return displayRange;

  const sourceRange = `${formatTime12(block.sourceStart)} – ${formatTime12(block.sourceEnd)} ${getTimezoneShort(block.sourceTz)}`;
  return `${displayRange} (${sourceRange})`;
}

function renderSingleEventBar(block, showNowLine = false) {
  const totalMinutes = (DAY_END_HOUR - DAY_START_HOUR) * 60;
  const rangeStart = DAY_START_HOUR * 60;

  const bar = document.createElement("div");
  bar.className = "time-bar";

  const track = document.createElement("div");
  track.className = "time-track";

  const left = ((block.startMin - rangeStart) / totalMinutes) * 100;
  const width = ((block.endMin - block.startMin) / totalMinutes) * 100;

  const segment = document.createElement("div");
  segment.className = "time-segment";
  if (block.crossesDay) segment.classList.add("crosses-day");
  segment.style.left = `${Math.max(0, left)}%`;
  segment.style.width = `${Math.max(0.5, Math.min(100 - Math.max(0, left), width))}%`;
  segment.style.background = block.rule.color || "#3b82f6";
  segment.title = `${block.rule.label || "Event"}\n${formatBlockPeriod(block)}`;

  track.appendChild(segment);

  if (showNowLine) {
    const nowLine = document.createElement("div");
    nowLine.className = "now-line";
    nowLine.setAttribute("aria-hidden", "true");
    track.appendChild(nowLine);
  }

  bar.appendChild(track);
  return bar;
}

function renderEmptyTimeTrack(showNowLine = false) {
  const bar = document.createElement("div");
  bar.className = "time-bar";
  const track = document.createElement("div");
  track.className = "time-track time-track-empty";
  if (showNowLine) {
    const nowLine = document.createElement("div");
    nowLine.className = "now-line";
    nowLine.setAttribute("aria-hidden", "true");
    track.appendChild(nowLine);
  }
  bar.appendChild(track);
  return bar;
}

function renderTimeAxis() {
  const axis = document.createElement("div");
  axis.className = "time-axis";
  for (let h = DAY_START_HOUR; h < DAY_END_HOUR; h += 3) {
    const tick = document.createElement("span");
    tick.className = "time-tick";
    const hour = h % 24;
    tick.textContent = hour === 0 ? "12a" : hour < 12 ? `${hour}a` : hour === 12 ? "12p" : `${hour - 12}p`;
    axis.appendChild(tick);
  }
  return axis;
}
function renderDayGroup(date) {
  const dateIso = isoDate(date);
  const blocks = getBlocksForRow(dateIso);
  const group = document.createElement("div");
  group.className = "day-group";
  group.dataset.date = dateIso;

  if (isToday(date)) group.classList.add("today");
  else if (isWeekend(date)) group.classList.add("weekend");

  const label = document.createElement("div");
  label.className = "day-label";
  label.innerHTML = `
    <span class="day-name">${DAY_NAMES[date.getDay()]}</span>
    <span class="day-date">${date.getDate()}</span>
    ${blocks.length > 1 ? `<span class="event-count">${blocks.length} events</span>` : ""}
  `;
  group.appendChild(label);

  const eventsCol = document.createElement("div");
  eventsCol.className = "day-events";
  const showNowLine = isToday(date);

  if (blocks.length) {
    eventsCol.appendChild(renderTimeAxis());

    blocks.forEach((block) => {
      const subrow = document.createElement("div");
      subrow.className = "event-subrow";

      const meta = document.createElement("div");
      meta.className = "event-meta";
      meta.innerHTML = `
        <span class="event-name">${block.rule.label || "Event"}</span>
        <span class="event-period">${formatBlockPeriod(block)}</span>
      `;
      subrow.appendChild(meta);
      subrow.appendChild(renderSingleEventBar(block, showNowLine));
      subrow.title = "Double-click to edit this event";
      subrow.addEventListener("dblclick", () => openRuleModal(block.rule.id));

      eventsCol.appendChild(subrow);
    });
  } else if (showNowLine) {
    eventsCol.appendChild(renderTimeAxis());
    const subrow = document.createElement("div");
    subrow.className = "event-subrow";
    subrow.appendChild(renderEmptyTimeTrack(true));
    eventsCol.appendChild(subrow);
    group.title = "Double-click to add an event on this day";
    group.addEventListener("dblclick", () => openRuleModalForDate(dateIso));
  } else {
    const empty = document.createElement("div");
    empty.className = "event-empty";
    empty.textContent = "No events · double-click to add";
    eventsCol.appendChild(empty);
    group.title = "Double-click to add an event on this day";
    group.addEventListener("dblclick", () => openRuleModalForDate(dateIso));
  }

  group.appendChild(eventsCol);
  return group;
}

function renderWeek(weekStart) {
  const weekEl = document.createElement("div");
  weekEl.className = "week-block";
  weekEl.dataset.weekStart = isoDate(weekStart);

  for (let i = 0; i < 7; i++) {
    weekEl.appendChild(renderDayGroup(addDays(weekStart, i)));
  }

  return weekEl;
}

function renderMonthHeader(date) {
  const header = document.createElement("div");
  header.className = "month-header";
  header.dataset.month = `${date.getFullYear()}-${date.getMonth()}`;
  header.innerHTML = `
    <span class="month-name">${MONTH_NAMES[date.getMonth()]}</span>
    <span class="month-year">${date.getFullYear()}</span>
  `;
  return header;
}

function appendWeeksBefore(count) {
  const weeks = timelineEl.querySelectorAll(".week-block");
  const firstWeek = weeks[0];
  const anchor = timelineEl.querySelector(".scroll-sentinel.top") || timelineEl.firstChild;

  const firstWeekStart = firstWeek?.dataset?.weekStart
    ? dateFromIso(firstWeek.dataset.weekStart)
    : startOfWeek(todayCalendarDate());

  const frag = document.createDocumentFragment();
  let lastMonthKey = null;

  for (let i = 0; i < count; i++) {
    const weekStart = addDays(firstWeekStart, -(count - i) * 7);
    const monthKey = `${weekStart.getFullYear()}-${weekStart.getMonth()}`;
    if (monthKey !== lastMonthKey) {
      frag.appendChild(renderMonthHeader(weekStart));
      lastMonthKey = monthKey;
    }
    frag.appendChild(renderWeek(weekStart));
  }

  timelineEl.insertBefore(frag, anchor);
}

function appendWeeksAfter(count) {
  const weeks = timelineEl.querySelectorAll(".week-block");
  const lastWeek = weeks[weeks.length - 1];
  const anchor = timelineEl.querySelector(".scroll-sentinel.bottom");

  let cursor = lastWeek?.dataset?.weekStart
    ? addDays(dateFromIso(lastWeek.dataset.weekStart), 7)
    : addDays(startOfWeek(todayCalendarDate()), 7);

  let lastMonthKey = weeks.length
    ? `${addDays(dateFromIso(lastWeek.dataset.weekStart), 6).getFullYear()}-${addDays(dateFromIso(lastWeek.dataset.weekStart), 6).getMonth()}`
    : null;

  const frag = document.createDocumentFragment();

  for (let i = 0; i < count; i++) {
    const monthKey = `${cursor.getFullYear()}-${cursor.getMonth()}`;
    if (monthKey !== lastMonthKey) {
      frag.appendChild(renderMonthHeader(cursor));
      lastMonthKey = monthKey;
    }
    frag.appendChild(renderWeek(cursor));
    cursor = addDays(cursor, 7);
  }

  if (anchor) {
    timelineEl.insertBefore(frag, anchor);
  } else {
    timelineEl.appendChild(frag);
  }
}

function setupInfiniteScroll() {
  let topSentinel = timelineEl.querySelector(".scroll-sentinel.top");
  let bottomSentinel = timelineEl.querySelector(".scroll-sentinel.bottom");

  if (!topSentinel) {
    topSentinel = document.createElement("div");
    topSentinel.className = "scroll-sentinel top";
    timelineEl.prepend(topSentinel);
  }
  if (!bottomSentinel) {
    bottomSentinel = document.createElement("div");
    bottomSentinel.className = "scroll-sentinel bottom";
    timelineEl.append(bottomSentinel);
  }

  if (scrollObserver) scrollObserver.disconnect();

  scrollObserver = new IntersectionObserver(
    (entries) => {
      if (isRendering || isLoadingWeeks) return;

      for (const entry of entries) {
        if (!entry.isIntersecting) continue;

        if (entry.target === topSentinel) {
          isLoadingWeeks = true;
          const prevScrollHeight = scrollContainer.scrollHeight;
          const prevScrollTop = scrollContainer.scrollTop;
          appendWeeksBefore(4);
          requestAnimationFrame(() => {
            scrollContainer.scrollTop = prevScrollTop + (scrollContainer.scrollHeight - prevScrollHeight);
            isLoadingWeeks = false;
          });
        } else if (entry.target === bottomSentinel) {
          isLoadingWeeks = true;
          appendWeeksAfter(4);
          requestAnimationFrame(() => {
            isLoadingWeeks = false;
          });
        }
      }
    },
    { root: scrollContainer, rootMargin: "120px", threshold: 0 }
  );

  scrollObserver.observe(topSentinel);
  scrollObserver.observe(bottomSentinel);
}

function initialRender() {
  isRendering = true;
  timelineEl.innerHTML = "";

  const topSentinel = document.createElement("div");
  topSentinel.className = "scroll-sentinel top";
  const bottomSentinel = document.createElement("div");
  bottomSentinel.className = "scroll-sentinel bottom";
  timelineEl.appendChild(topSentinel);
  timelineEl.appendChild(bottomSentinel);

  const thisWeek = startOfWeek(todayCalendarDate());
  const frag = document.createDocumentFragment();
  frag.appendChild(renderMonthHeader(thisWeek));
  frag.appendChild(renderWeek(thisWeek));
  timelineEl.insertBefore(frag, bottomSentinel);

  appendWeeksBefore(4);
  appendWeeksAfter(4);
  isRendering = false;
}

function enableInfiniteScrollAfterScroll() {
  requestAnimationFrame(() => {
    scrollToToday(false);
    requestAnimationFrame(() => setupInfiniteScroll());
  });
}

function scrollToToday(smooth = true) {
  const todayGroup = timelineEl.querySelector(".day-group.today");
  if (todayGroup) {
    todayGroup.scrollIntoView({ behavior: smooth ? "smooth" : "instant", block: "center" });
  }
}

function renderRulesList() {
  rulesListEl.innerHTML = "";
  const { clientTimezone, displayTimezone } = state.settings;

  if (!state.rules.length) {
    rulesListEl.innerHTML = `<p class="empty-rules">No rules yet. Click "+ Add rule" to create one.</p>`;
    return;
  }

  for (const rule of state.rules) {
    const item = document.createElement("div");
    item.className = "rule-item";

    let desc = "";
    if (rule.type === "weekly") {
      desc = rule.days.map((d) => DAY_NAMES[d]).join(", ");
    } else if (rule.type === "daily") {
      desc = "Every day";
    } else {
      desc = rule.date;
    }

    const ruleTz = getRuleTimezone(rule, state.settings.clientTimezone);
    const timeDesc = formatDualTime(
      rule.startTime,
      rule.endTime,
      ruleTz,
      displayTimezone,
      rule.type === "special" ? rule.date : undefined
    );

    item.innerHTML = `
      <div class="rule-color" style="background:${rule.color || "#3b82f6"}"></div>
      <div class="rule-info">
        <strong>${rule.label || "Work time"}</strong>
        <span>${desc}</span>
        <span class="rule-times">${timeDesc}</span>
        <span class="rule-type-badge">${rule.type}</span>
      </div>
      <button class="edit-rule-btn" data-id="${rule.id}" title="Edit">✎</button>
    `;
    rulesListEl.appendChild(item);
  }

  rulesListEl.querySelectorAll(".edit-rule-btn").forEach((btn) => {
    btn.addEventListener("click", () => openRuleModal(btn.dataset.id));
  });
}

function refreshSchedule() {
  const scrollTop = scrollContainer.scrollTop;
  if (scrollObserver) scrollObserver.disconnect();
  initialRender();
  scrollContainer.scrollTop = scrollTop;
  renderRulesList();
  updateTimezoneLabels();
  setupInfiniteScroll();
  startNowLineTimer();
}

function openRuleModalForDate(dateIso) {
  openRuleModal();
  ruleTypeSelect.value = "special";
  updateModalFields();
  document.getElementById("rule-date").value = dateIso;
  populateRuleTimezoneSelect(state.settings.displayTimezone);
  updateRuleTimeHint();
  modalTitle.textContent = `Add event · ${dateIso}`;
}

function openRuleModal(ruleId = null) {
  editingRuleId = ruleId;
  ruleForm.reset();

  if (ruleId) {
    const rule = state.rules.find((r) => r.id === ruleId);
    if (!rule) return;
    modalTitle.textContent = "Edit event";
    deleteBtn.style.display = "block";
    ruleTypeSelect.value = rule.type;
    document.getElementById("rule-label").value = rule.label || "";
    document.getElementById("rule-start").value = rule.startTime;
    document.getElementById("rule-end").value = rule.endTime;
    document.getElementById("rule-color").value = rule.color || "#3b82f6";
    document.getElementById("rule-alert-start").value = rule.alertStart ?? 15;
    document.getElementById("rule-alert-end").value = rule.alertEnd ?? 5;
    populateRuleTimezoneSelect(getRuleTimezone(rule, state.settings.clientTimezone));

    if (rule.type === "special") {
      document.getElementById("rule-date").value = rule.date;
    }

    document.querySelectorAll("#weekly-days-group input").forEach((cb) => {
      cb.checked = rule.days?.includes(Number(cb.value)) ?? false;
    });
  } else {
    modalTitle.textContent = "Add event";
    deleteBtn.style.display = "none";
    ruleTypeSelect.value = "special";
    document.getElementById("rule-color").value = "#22c55e";
    document.getElementById("rule-alert-start").value = 15;
    document.getElementById("rule-alert-end").value = 5;
    document.getElementById("rule-label").value = "";
    document.getElementById("rule-start").value = "09:00";
    document.getElementById("rule-end").value = "10:00";
    document.getElementById("rule-date").value = isoDateInZone(new Date(), state.settings.displayTimezone);
    populateRuleTimezoneSelect(state.settings.displayTimezone);
  }

  updateModalFields();
  updateRuleTimeHint();
  modalEl.classList.add("open");
}

function closeRuleModal() {
  modalEl.classList.remove("open");
  editingRuleId = null;
}

function updateModalFields() {
  const type = ruleTypeSelect.value;
  weeklyDaysGroup.style.display = type === "weekly" ? "block" : "none";
  specialDateGroup.style.display = type === "special" ? "block" : "none";
}

function collectRuleFromForm() {
  const type = ruleTypeSelect.value;
  const rule = {
    id: editingRuleId || uid(),
    type,
    label: document.getElementById("rule-label").value.trim() || "Event",
    startTime: document.getElementById("rule-start").value,
    endTime: document.getElementById("rule-end").value,
    color: document.getElementById("rule-color").value,
    timeZone: ruleTimezoneSelect.value,
    alertStart: Number(document.getElementById("rule-alert-start").value) || 0,
    alertEnd: Number(document.getElementById("rule-alert-end").value) || 0
  };

  if (type === "weekly") {
    rule.days = [...document.querySelectorAll("#weekly-days-group input:checked")].map((cb) => Number(cb.value));
    if (!rule.days.length) {
      alert("Pick at least one day for a weekly rule.");
      return null;
    }
  } else if (type === "special") {
    rule.date = document.getElementById("rule-date").value;
    if (!rule.date) {
      alert("Pick a date for a special-day rule.");
      return null;
    }
  }

  if (parseTime(rule.startTime) >= parseTime(rule.endTime)) {
    alert("End time must be after start time.");
    return null;
  }

  return rule;
}

async function saveRuleFromForm(e) {
  e.preventDefault();
  const rule = collectRuleFromForm();
  if (!rule) return;

  if (editingRuleId) {
    const idx = state.rules.findIndex((r) => r.id === editingRuleId);
    if (idx >= 0) state.rules[idx] = rule;
  } else {
    state.rules.push(rule);
  }

  await saveState();
  closeRuleModal();
  refreshSchedule();
  requestAnimationFrame(() => scrollToToday(false));
}

async function deleteRule() {
  if (!editingRuleId) return;
  if (!confirm("Delete this event?")) return;
  state.rules = state.rules.filter((r) => r.id !== editingRuleId);
  await saveState();
  closeRuleModal();
  refreshSchedule();
}

async function saveAlertSettings() {
  state.settings.alertsEnabled = alertsToggle.checked;
  state.settings.alertStartMinutes = Number(alertStartInput.value) || 15;
  state.settings.alertEndMinutes = Number(alertEndInput.value) || 5;
  await saveState();
}

async function saveTimezoneSettings() {
  state.settings.clientTimezone = clientTzSelect.value;
  state.settings.displayTimezone = displayTzSelect.value;
  state.settings.viewMode = viewModeSelect.value;
  await saveState();
  refreshSchedule();
}

todayBtn.addEventListener("click", scrollToToday);
addRuleBtn.addEventListener("click", () => openRuleModal());
addEventToolbarBtn.addEventListener("click", () => openRuleModal());
cancelBtn.addEventListener("click", closeRuleModal);
deleteBtn.addEventListener("click", deleteRule);
ruleForm.addEventListener("submit", saveRuleFromForm);
ruleTypeSelect.addEventListener("change", updateModalFields);
modalEl.addEventListener("click", (e) => {
  if (e.target === modalEl) closeRuleModal();
});
modalEl.querySelector(".modal").addEventListener("click", (e) => e.stopPropagation());
alertsToggle.addEventListener("change", saveAlertSettings);
alertStartInput.addEventListener("change", saveAlertSettings);
alertEndInput.addEventListener("change", saveAlertSettings);
clientTzSelect.addEventListener("change", saveTimezoneSettings);
displayTzSelect.addEventListener("change", saveTimezoneSettings);
viewModeSelect.addEventListener("change", saveTimezoneSettings);
if (ruleTimezoneSelect) {
  ruleTimezoneSelect.addEventListener("change", updateRuleTimeHint);
}

loadState().then(() => {
  initialRender();
  renderRulesList();
  enableInfiniteScrollAfterScroll();
  startNowLineTimer();
}).catch((err) => {
  console.error("Scheduler failed to load:", err);
  rulesListEl.innerHTML = `<p class="empty-rules">Failed to load. Reload the extension page.</p>`;
});
