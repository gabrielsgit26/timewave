const DAY_START_HOUR = 0;
const DAY_END_HOUR = 24;

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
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
const dateNavTreeEl = document.getElementById("date-nav-tree");
const dateNavEl = document.getElementById("date-nav");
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
const monthlyDayGroup = document.getElementById("monthly-day-group");
const yearlyDateGroup = document.getElementById("yearly-date-group");
const startDatetimeInputs = document.getElementById("start-datetime-inputs");
const endDatetimeInputs = document.getElementById("end-datetime-inputs");
const specialDatetimeHint = document.getElementById("special-datetime-hint");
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
let navScrollLock = false;
let navRebuildTimer = null;
let navActiveFrame = null;
let eventTooltipEl = null;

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

function formatWeekRange(weekStartIso) {
  const start = dateFromIso(weekStartIso);
  const end = addDays(start, 6);
  if (start.getMonth() === end.getMonth()) {
    return `${MONTH_NAMES[start.getMonth()].slice(0, 3)} ${start.getDate()}–${end.getDate()}`;
  }
  return `${MONTH_NAMES[start.getMonth()].slice(0, 3)} ${start.getDate()}–${MONTH_NAMES[end.getMonth()].slice(0, 3)} ${end.getDate()}`;
}

function getScrollOffset(el) {
  return scrollContainer.scrollTop + (el.getBoundingClientRect().top - scrollContainer.getBoundingClientRect().top);
}

function scrollToTimelineElement(el, smooth = true) {
  if (!el) return;
  navScrollLock = true;
  scrollContainer.scrollTo({
    top: Math.max(0, getScrollOffset(el) - 12),
    behavior: smooth ? "smooth" : "instant"
  });
  setTimeout(() => {
    navScrollLock = false;
    updateDateNavActive(false);
  }, smooth ? 400 : 0);
}

function scheduleRebuildDateNav() {
  clearTimeout(navRebuildTimer);
  navRebuildTimer = setTimeout(rebuildDateNav, 80);
}

function rebuildDateNav() {
  if (!dateNavTreeEl) return;

  const today = todayCalendarDate();
  const currentMonthKey = monthKeyFromDate(today);
  const structure = new Map();

  timelineEl.querySelectorAll(".month-block").forEach((block) => {
    const { year, month } = parseMonthKey(block.dataset.monthKey);
    if (!structure.has(year)) structure.set(year, new Map());
    if (!structure.get(year).has(block.dataset.monthKey)) {
      structure.get(year).set(block.dataset.monthKey, { month });
    }
  });

  dateNavTreeEl.innerHTML = "";

  [...structure.keys()].sort((a, b) => a - b).forEach((year) => {
    const yearEl = document.createElement("div");
    yearEl.className = "date-nav-year";

    const yearBtn = document.createElement("button");
    yearBtn.type = "button";
    yearBtn.className = "date-nav-year-btn";
    yearBtn.dataset.year = String(year);
    yearBtn.textContent = String(year);
    yearEl.appendChild(yearBtn);

    [...structure.get(year).keys()]
      .sort((a, b) => compareMonthKeys(a, b))
      .forEach((monthKey) => {
        const { month } = structure.get(year).get(monthKey);
        const monthEl = document.createElement("div");
        monthEl.className = "date-nav-month";

        const monthBtn = document.createElement("button");
        monthBtn.type = "button";
        monthBtn.className = "date-nav-month-btn";
        monthBtn.dataset.month = monthKey;
        monthBtn.textContent = MONTH_NAMES[month];
        if (monthKey === currentMonthKey) monthBtn.classList.add("is-current-month");
        monthEl.appendChild(monthBtn);
        yearEl.appendChild(monthEl);
      });

    dateNavTreeEl.appendChild(yearEl);
  });

  updateDateNavActive(false);
}

function updateDateNavActive(scrollNavPanel = true) {
  if (!dateNavTreeEl || navScrollLock) return;

  const marker = scrollContainer.scrollTop + 100;
  let bestMonth = null;
  let bestScore = Infinity;

  timelineEl.querySelectorAll(".month-block").forEach((block) => {
    const top = getScrollOffset(block);
    const score = Math.abs(top - marker);
    if (top <= marker + 120 && score < bestScore) {
      bestScore = score;
      bestMonth = block;
    }
  });

  if (!bestMonth) return;

  const monthKey = bestMonth.dataset.monthKey;
  const { year } = parseMonthKey(monthKey);

  dateNavTreeEl.querySelectorAll(".is-active").forEach((el) => el.classList.remove("is-active"));
  dateNavTreeEl.querySelector(`.date-nav-year-btn[data-year="${year}"]`)?.classList.add("is-active");
  const activeMonthBtn = dateNavTreeEl.querySelector(`.date-nav-month-btn[data-month="${monthKey}"]`);
  activeMonthBtn?.classList.add("is-active");

  if (scrollNavPanel && activeMonthBtn && dateNavEl) {
    activeMonthBtn.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
}

function setupDateNav() {
  if (!dateNavTreeEl) return;

  dateNavTreeEl.addEventListener("click", (e) => {
    const target = e.target.closest("[data-year], [data-month]");
    if (!target) return;

    if (target.dataset.month) {
      ensureMonthsAround(target.dataset.month, 2, 2);
      scrollToMonth(target.dataset.month);
    } else if (target.dataset.year) {
      const monthEl = timelineEl.querySelector(`.month-block[data-month-key^="${target.dataset.year}-"]`);
      scrollToTimelineElement(monthEl);
    }
  });

  scrollContainer.addEventListener("scroll", () => {
    if (navActiveFrame) cancelAnimationFrame(navActiveFrame);
    navActiveFrame = requestAnimationFrame(() => updateDateNavActive(true));
  }, { passive: true });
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

function monthKeyFromDate(date) {
  return `${date.getFullYear()}-${date.getMonth()}`;
}

function parseMonthKey(monthKey) {
  const [yearStr, monthStr] = monthKey.split("-");
  return { year: Number(yearStr), month: Number(monthStr) };
}

function compareMonthKeys(a, b) {
  const pa = parseMonthKey(a);
  const pb = parseMonthKey(b);
  return pa.year - pb.year || pa.month - pb.month;
}

function nextMonthKey(monthKey) {
  const { year, month } = parseMonthKey(monthKey);
  const next = addMonths(year, month, 1);
  return `${next.year}-${next.month}`;
}

function normalizeSentinels() {
  const top = timelineEl.querySelector(".scroll-sentinel.top");
  const bottom = timelineEl.querySelector(".scroll-sentinel.bottom");
  if (top && timelineEl.firstElementChild !== top) timelineEl.prepend(top);
  if (bottom && timelineEl.lastElementChild !== bottom) timelineEl.append(bottom);
}

function insertMonthInOrder(year, month) {
  const monthKey = `${year}-${month}`;
  if (hasMonthBlock(monthKey)) return false;

  const block = renderMonthBlock(year, month);
  const blocks = timelineEl.querySelectorAll(".month-block");

  for (const existing of blocks) {
    if (compareMonthKeys(monthKey, existing.dataset.monthKey) < 0) {
      timelineEl.insertBefore(block, existing);
      return true;
    }
  }

  const bottom = timelineEl.querySelector(".scroll-sentinel.bottom");
  if (bottom) timelineEl.insertBefore(block, bottom);
  else timelineEl.appendChild(block);
  return true;
}

function insertMonthsRange(startMonthKey, endMonthKeyExclusive) {
  let { year, month } = parseMonthKey(startMonthKey);
  const end = parseMonthKey(endMonthKeyExclusive);
  let inserted = false;

  while (year < end.year || (year === end.year && month < end.month)) {
    if (insertMonthInOrder(year, month)) inserted = true;
    ({ year, month } = addMonths(year, month, 1));
  }

  if (inserted) {
    normalizeSentinels();
    scheduleRebuildDateNav();
  }

  return inserted;
}

function repairTimelineGaps() {
  const blocks = [...timelineEl.querySelectorAll(".month-block")];
  let repaired = false;

  for (let i = 1; i < blocks.length; i++) {
    const prevKey = blocks[i - 1].dataset.monthKey;
    const currKey = blocks[i].dataset.monthKey;
    const expectedNext = nextMonthKey(prevKey);

    if (expectedNext !== currKey) {
      if (compareMonthKeys(currKey, expectedNext) > 0) {
        insertMonthsRange(expectedNext, currKey);
      } else {
        // Out-of-order block; re-sort by moving curr after the correct chain
        const bottom = timelineEl.querySelector(".scroll-sentinel.bottom");
        timelineEl.insertBefore(blocks[i], bottom);
        normalizeSentinels();
      }
      repaired = true;
      break;
    }
  }

  if (repaired) repairTimelineGaps();
}

function dedupeMonthBlocks() {
  const seen = new Set();
  [...timelineEl.querySelectorAll(".month-block")].forEach((block) => {
    const key = block.dataset.monthKey;
    if (seen.has(key)) block.remove();
    else seen.add(key);
  });
}

function sortTimelineMonths() {
  dedupeMonthBlocks();
  const bottom = timelineEl.querySelector(".scroll-sentinel.bottom");
  const blocks = [...timelineEl.querySelectorAll(".month-block")];
  blocks.sort((a, b) => compareMonthKeys(a.dataset.monthKey, b.dataset.monthKey));
  blocks.forEach((block) => timelineEl.insertBefore(block, bottom));
  normalizeSentinels();
  repairTimelineGaps();
}

function daysInMonth(year, month) {
  return new Date(year, month + 1, 0).getDate();
}

function addMonths(year, month, delta) {
  const d = new Date(year, month + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

function startOfWeek(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay());
  return d;
}

function isoDateFromPartsYmd(year, monthIndex, day) {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function todayIsoInCalendar() {
  return isoDateInZone(new Date(), calendarTz());
}

function isTodayIso(dateIso) {
  return dateIso === todayIsoInCalendar();
}

function isPastDayIso(dateIso) {
  return dateIso < todayIsoInCalendar();
}

function isWeekendIso(dateIso) {
  const day = getDayOfWeekFromIso(dateIso);
  return day === 0 || day === 6;
}

function todayCalendarDate() {
  return dateFromIso(todayIsoInCalendar());
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getEventTooltipEl() {
  if (!eventTooltipEl) {
    eventTooltipEl = document.createElement("div");
    eventTooltipEl.className = "event-tooltip";
    eventTooltipEl.setAttribute("role", "tooltip");
    eventTooltipEl.hidden = true;
    document.body.appendChild(eventTooltipEl);
  }
  return eventTooltipEl;
}

function buildEventTooltipContent(block) {
  const title = escapeHtml(block.rule.label || "Event");
  const period = escapeHtml(formatBlockPeriod(block));
  const comment = block.rule.comment?.trim();
  let html = `<div class="event-tooltip-title">${title}</div>`;
  html += `<div class="event-tooltip-meta">${period}</div>`;
  if (comment) {
    html += `<div class="event-tooltip-comment">${escapeHtml(comment)}</div>`;
  }
  return html;
}

function positionEventTooltip(event, tip) {
  const pad = 14;
  tip.style.left = "0";
  tip.style.top = "0";
  const rect = tip.getBoundingClientRect();
  let left = event.clientX + pad;
  let top = event.clientY + pad;

  if (left + rect.width > window.innerWidth - pad) {
    left = event.clientX - rect.width - pad;
  }
  if (top + rect.height > window.innerHeight - pad) {
    top = event.clientY - rect.height - pad;
  }

  tip.style.left = `${Math.max(pad, left)}px`;
  tip.style.top = `${Math.max(pad, top)}px`;
}

function attachEventTooltip(segment, block) {
  const tip = getEventTooltipEl();
  const ariaText = [
    block.rule.label || "Event",
    formatBlockPeriod(block),
    block.rule.comment?.trim()
  ].filter(Boolean).join(". ");

  segment.setAttribute("aria-label", ariaText);

  const show = (e) => {
    tip.innerHTML = buildEventTooltipContent(block);
    tip.hidden = false;
    positionEventTooltip(e, tip);
  };
  const move = (e) => {
    if (!tip.hidden) positionEventTooltip(e, tip);
  };
  const hide = () => {
    tip.hidden = true;
  };

  segment.addEventListener("mouseenter", show);
  segment.addEventListener("mousemove", move);
  segment.addEventListener("mouseleave", hide);
}

function populateYearMonthSelect(selectedMonth = 1) {
  const select = document.getElementById("rule-year-month");
  if (!select) return;
  select.innerHTML = MONTH_NAMES.map(
    (name, i) => `<option value="${i + 1}">${name}</option>`
  ).join("");
  select.value = String(selectedMonth);
}

function formatRuleRepeatDesc(rule) {
  if (rule.type === "weekly") {
    return rule.days?.map((d) => DAY_NAMES[d]).join(", ") || "Weekly";
  }
  if (rule.type === "daily") return "Every day";
  if (rule.type === "monthly") return `Day ${rule.dayOfMonth} each month`;
  if (rule.type === "yearly") {
    return `${MONTH_NAMES[(rule.month || 1) - 1]} ${rule.dayOfMonth} every year`;
  }
  if (rule.type === "special") {
    if (!rule.date) return "One-time";
    const end = getSpecialRuleEndDate(rule);
    return end !== rule.date ? `${rule.date} → ${end}` : rule.date;
  }
  return rule.type;
}

function sampleDateForRule(rule, fallbackTz) {
  return getSampleDateForRule(rule, fallbackTz);
}

function setRepeatFieldsFromDate(dateIso) {
  const { month, day } = getDatePartsFromIso(dateIso);
  document.getElementById("rule-day-of-month").value = day;
  document.getElementById("rule-year-day").value = day;
  populateYearMonthSelect(month);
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

function normalizeStoredRules(rules, settings) {
  return (rules ?? [])
    .filter((rule) => !rule.id?.startsWith("default-"))
    .map((rule) => ({
      ...rule,
      timeZone: rule.timeZone || settings.displayTimezone || DEFAULT_DISPLAY_TZ
    }));
}

async function loadState() {
  const data = await chrome.storage.local.get(["rules", "settings"]);
  state.settings = { ...DEFAULT_SETTINGS, ...data.settings };
  state.rules = normalizeStoredRules(data.rules, state.settings);

  if (data.rules?.some((rule) => rule.id?.startsWith("default-"))) {
    await chrome.storage.local.set({ rules: state.rules, settings: state.settings });
  }

  alertsToggle.checked = state.settings.alertsEnabled;
  alertStartInput.value = state.settings.alertStartMinutes;
  alertEndInput.value = state.settings.alertEndMinutes;
  populateTimezoneSelects();
  populateYearMonthSelect();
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
  const ruleFallbackTz = clientTimezone || displayTimezone;
  return getDisplayBlocksForDate(dateIso, displayTz, state.rules, ruleFallbackTz);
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
  attachEventTooltip(segment, block);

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

function formatHourTick(hour) {
  const h = hour % 24;
  if (h === 0) return "12a";
  if (h < 12) return `${h}a`;
  if (h === 12) return "12p";
  return `${h - 12}p`;
}

function renderTimeAxis() {
  const axis = document.createElement("div");
  axis.className = "time-axis";
  for (let h = DAY_START_HOUR; h <= DAY_END_HOUR; h += 3) {
    const tick = document.createElement("span");
    tick.className = "time-tick";
    tick.textContent = formatHourTick(h);
    const pct = (h / DAY_END_HOUR) * 100;
    tick.style.left = `${pct}%`;
    if (h === DAY_START_HOUR) tick.style.transform = "translateX(0)";
    else if (h === DAY_END_HOUR) tick.style.transform = "translateX(-100%)";
    axis.appendChild(tick);
  }
  return axis;
}
function renderDayGroup(dateIso) {
  const blocks = getBlocksForRow(dateIso);
  const { day } = getDatePartsFromIso(dateIso);
  const group = document.createElement("div");
  group.className = "day-group";
  group.dataset.date = dateIso;

  if (isTodayIso(dateIso)) group.classList.add("today");
  else if (isPastDayIso(dateIso)) group.classList.add("past");
  if (!isTodayIso(dateIso) && isWeekendIso(dateIso)) group.classList.add("weekend");

  const label = document.createElement("div");
  label.className = "day-label";
  label.innerHTML = `
    <span class="day-name">${DAY_NAMES[getDayOfWeekFromIso(dateIso)]}</span>
    <span class="day-date">${day}</span>
    ${blocks.length > 1 ? `<span class="event-count">${blocks.length} events</span>` : ""}
  `;
  group.appendChild(label);

  const eventsCol = document.createElement("div");
  eventsCol.className = "day-events";
  const showNowLine = isTodayIso(dateIso);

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

function renderMonthBlock(year, month) {
  const monthKey = `${year}-${month}`;
  const block = document.createElement("div");
  block.className = "month-block";
  block.id = `month-${monthKey}`;
  block.dataset.monthKey = monthKey;

  block.appendChild(renderMonthHeader(new Date(year, month, 1)));

  const totalDays = daysInMonth(year, month);
  for (let day = 1; day <= totalDays; day++) {
    block.appendChild(renderDayGroup(isoDateFromPartsYmd(year, month, day)));
  }

  return block;
}

function renderMonthHeader(date) {
  const header = document.createElement("div");
  header.className = "month-header";
  const monthKey = monthKeyFromDate(date);
  header.id = `month-header-${monthKey}`;
  header.dataset.month = monthKey;
  header.innerHTML = `
    <span class="month-name">${MONTH_NAMES[date.getMonth()]}</span>
    <span class="month-year">${date.getFullYear()}</span>
  `;
  return header;
}

function hasMonthBlock(monthKey) {
  return Boolean(timelineEl.querySelector(`.month-block[data-month-key="${monthKey}"]`));
}

function getViewAnchorMonthKey() {
  const marker = scrollContainer.scrollTop + scrollContainer.clientHeight * 0.35;
  let bestKey = null;
  let bestScore = Infinity;

  timelineEl.querySelectorAll(".month-block").forEach((block) => {
    const top = getScrollOffset(block);
    const score = Math.abs(top - marker);
    if (score < bestScore) {
      bestScore = score;
      bestKey = block.dataset.monthKey;
    }
  });

  return bestKey || monthKeyFromDate(todayCalendarDate());
}

function ensureMonthsAround(monthKey, before = 2, after = 2) {
  const { year, month } = parseMonthKey(monthKey);
  const start = addMonths(year, month, -before);
  const end = addMonths(year, month, after + 1);
  insertMonthsRange(`${start.year}-${start.month}`, `${end.year}-${end.month}`);
  sortTimelineMonths();
}

function appendMonthsBefore(count) {
  const blocks = timelineEl.querySelectorAll(".month-block");
  const firstKey = blocks[0]?.dataset?.monthKey || monthKeyFromDate(todayCalendarDate());
  const { year, month } = parseMonthKey(firstKey);
  const start = addMonths(year, month, -count);
  insertMonthsRange(`${start.year}-${start.month}`, firstKey);
  sortTimelineMonths();
}

function appendMonthsAfter(count) {
  const blocks = timelineEl.querySelectorAll(".month-block");
  const lastKey = blocks[blocks.length - 1]?.dataset?.monthKey || monthKeyFromDate(todayCalendarDate());
  const { year, month } = parseMonthKey(lastKey);
  const start = addMonths(year, month, 1);
  const end = addMonths(year, month, count + 1);
  insertMonthsRange(`${start.year}-${start.month}`, `${end.year}-${end.month}`);
  sortTimelineMonths();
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
          appendMonthsBefore(3);
          requestAnimationFrame(() => {
            scrollContainer.scrollTop = prevScrollTop + (scrollContainer.scrollHeight - prevScrollHeight);
            isLoadingWeeks = false;
            scheduleRebuildDateNav();
          });
        } else if (entry.target === bottomSentinel) {
          isLoadingWeeks = true;
          appendMonthsAfter(3);
          requestAnimationFrame(() => {
            isLoadingWeeks = false;
            scheduleRebuildDateNav();
          });
        }
      }
    },
    { root: scrollContainer, rootMargin: "120px", threshold: 0 }
  );

  scrollObserver.observe(topSentinel);
  scrollObserver.observe(bottomSentinel);
}

function initialRender(centerMonthKey = null) {
  isRendering = true;
  timelineEl.innerHTML = "";

  const topSentinel = document.createElement("div");
  topSentinel.className = "scroll-sentinel top";
  const bottomSentinel = document.createElement("div");
  bottomSentinel.className = "scroll-sentinel bottom";
  timelineEl.appendChild(topSentinel);
  timelineEl.appendChild(bottomSentinel);

  const centerKey = centerMonthKey || monthKeyFromDate(todayCalendarDate());
  const { year, month } = parseMonthKey(centerKey);
  insertMonthInOrder(year, month);

  appendMonthsBefore(3);
  appendMonthsAfter(3);
  sortTimelineMonths();
  isRendering = false;
  scheduleRebuildDateNav();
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

    let desc = formatRuleRepeatDesc(rule);

    const timeDesc = formatRuleListTimeDescription(rule, displayTimezone, clientTimezone);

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

function scrollToMonth(monthKey, smooth = true) {
  const monthEl = timelineEl.querySelector(`.month-block[data-month-key="${monthKey}"]`);
  scrollToTimelineElement(monthEl, smooth);
}

function refreshSchedule(resetScroll = false) {
  const anchorMonth = resetScroll ? null : getViewAnchorMonthKey();
  if (scrollObserver) scrollObserver.disconnect();
  initialRender(anchorMonth);
  renderRulesList();
  updateTimezoneLabels();
  if (resetScroll) {
    enableInfiniteScrollAfterScroll();
  } else if (anchorMonth) {
    requestAnimationFrame(() => {
      scrollToMonth(anchorMonth, false);
      setupInfiniteScroll();
    });
  } else {
    setupInfiniteScroll();
  }
  startNowLineTimer();
}

function openRuleModalForDate(dateIso) {
  openRuleModal();
  ruleTypeSelect.value = "special";
  updateModalFields();
  document.getElementById("rule-date").value = dateIso;
  document.getElementById("rule-end-date").value = dateIso;
  setRepeatFieldsFromDate(dateIso);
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
    document.getElementById("rule-comment").value = rule.comment || "";
    document.getElementById("rule-start").value = rule.startTime;
    document.getElementById("rule-end").value = rule.endTime;
    document.getElementById("rule-color").value = rule.color || "#3b82f6";
    document.getElementById("rule-alert-start").value = rule.alertStart ?? 15;
    document.getElementById("rule-alert-end").value = rule.alertEnd ?? 5;
    populateRuleTimezoneSelect(getRuleTimezone(rule, state.settings.clientTimezone));

    if (rule.type === "special") {
      document.getElementById("rule-date").value = rule.date;
      document.getElementById("rule-end-date").value = getSpecialRuleEndDate(rule);
    } else if (rule.type === "monthly") {
      document.getElementById("rule-day-of-month").value = rule.dayOfMonth ?? 1;
    } else if (rule.type === "yearly") {
      populateYearMonthSelect(rule.month ?? 1);
      document.getElementById("rule-year-day").value = rule.dayOfMonth ?? 1;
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
    document.getElementById("rule-comment").value = "";
    document.getElementById("rule-start").value = "09:00";
    document.getElementById("rule-end").value = "10:00";
    document.getElementById("rule-date").value = isoDateInZone(new Date(), state.settings.displayTimezone);
    document.getElementById("rule-end-date").value = document.getElementById("rule-date").value;
    setRepeatFieldsFromDate(document.getElementById("rule-date").value);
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
  const isSpecial = type === "special";
  weeklyDaysGroup.style.display = type === "weekly" ? "block" : "none";
  monthlyDayGroup.style.display = type === "monthly" ? "block" : "none";
  yearlyDateGroup.style.display = type === "yearly" ? "block" : "none";

  document.querySelectorAll(".datetime-date").forEach((el) => {
    el.hidden = !isSpecial;
  });
  startDatetimeInputs?.classList.toggle("show-dates", isSpecial);
  endDatetimeInputs?.classList.toggle("show-dates", isSpecial);
  if (specialDatetimeHint) specialDatetimeHint.hidden = !isSpecial;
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

  const comment = document.getElementById("rule-comment").value.trim();
  if (comment) rule.comment = comment;
  else delete rule.comment;

  if (type === "weekly") {
    rule.days = [...document.querySelectorAll("#weekly-days-group input:checked")].map((cb) => Number(cb.value));
    if (!rule.days.length) {
      alert("Pick at least one day for a weekly rule.");
      return null;
    }
  } else if (type === "monthly") {
    rule.dayOfMonth = Number(document.getElementById("rule-day-of-month").value);
    if (!rule.dayOfMonth || rule.dayOfMonth < 1 || rule.dayOfMonth > 31) {
      alert("Enter a valid day of month (1–31).");
      return null;
    }
  } else if (type === "yearly") {
    rule.month = Number(document.getElementById("rule-year-month").value);
    rule.dayOfMonth = Number(document.getElementById("rule-year-day").value);
    if (!rule.month || rule.month < 1 || rule.month > 12) {
      alert("Pick a valid month.");
      return null;
    }
    if (!rule.dayOfMonth || rule.dayOfMonth < 1 || rule.dayOfMonth > 31) {
      alert("Enter a valid day (1–31).");
      return null;
    }
  } else if (type === "special") {
    rule.date = document.getElementById("rule-date").value;
    rule.endDate = document.getElementById("rule-end-date").value || rule.date;
    if (!rule.date) {
      alert("Pick a start date for this event.");
      return null;
    }
    if (!rule.endDate) {
      alert("Pick an end date for this event.");
      return null;
    }
    if (rule.endDate < rule.date) {
      alert("End date cannot be before start date.");
      return null;
    }
    const { startUtc, endUtc } = getRuleUtcRange(rule, rule.timeZone);
    if (endUtc <= startUtc) {
      alert("End date & time must be after start date & time.");
      return null;
    }
  } else if (parseTime(rule.startTime) >= parseTime(rule.endTime)) {
    alert("End time must be after start time (or use a later end date for multi-day events).");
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
  refreshSchedule(true);
}

todayBtn.addEventListener("click", scrollToToday);
addRuleBtn.addEventListener("click", () => openRuleModal());
addEventToolbarBtn.addEventListener("click", () => openRuleModal());
cancelBtn.addEventListener("click", closeRuleModal);
deleteBtn.addEventListener("click", deleteRule);
ruleForm.addEventListener("submit", saveRuleFromForm);
ruleTypeSelect.addEventListener("change", updateModalFields);
document.getElementById("rule-date")?.addEventListener("change", (e) => {
  if (e.target.value) {
    setRepeatFieldsFromDate(e.target.value);
    const endInput = document.getElementById("rule-end-date");
    if (!endInput.value || endInput.value < e.target.value) {
      endInput.value = e.target.value;
    }
  }
});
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
  setupDateNav();
  initialRender();
  renderRulesList();
  enableInfiniteScrollAfterScroll();
  startNowLineTimer();
}).catch((err) => {
  console.error("Scheduler failed to load:", err);
  rulesListEl.innerHTML = `<p class="empty-rules">Failed to load. Reload the extension page.</p>`;
});
