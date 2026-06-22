importScripts("timezone.js");

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const DEFAULT_RULES = [
  { id: "default-mwf", type: "weekly", days: [1, 3, 5], startTime: "08:00", endTime: "14:00", label: "Client work", timeZone: CLIENT_TZ, alertStart: 15, alertEnd: 5 },
  { id: "default-tuth", type: "weekly", days: [2, 4], startTime: "13:00", endTime: "18:00", label: "Client work", timeZone: CLIENT_TZ, alertStart: 15, alertEnd: 5 },
  { id: "default-weekend", type: "weekly", days: [0, 6], startTime: "12:00", endTime: "17:00", label: "Client work", timeZone: CLIENT_TZ, alertStart: 15, alertEnd: 5 }
];

const DEFAULT_SETTINGS = {
  clientTimezone: CLIENT_TZ,
  displayTimezone: DEFAULT_DISPLAY_TZ,
  viewMode: "local",
  alertsEnabled: true,
  alertStartMinutes: 15,
  alertEndMinutes: 5
};

async function loadData() {
  const data = await chrome.storage.local.get(["rules", "settings"]);
  const settings = { ...DEFAULT_SETTINGS, ...data.settings };
  const rules = (data.rules?.length ? data.rules : DEFAULT_RULES).map((rule) => ({
    ...rule,
    timeZone: rule.timeZone || (rule.id?.startsWith("default-") ? CLIENT_TZ : settings.displayTimezone)
  }));
  return { rules, settings };
}

function buildAlarmEvents(rules, settings, daysAhead = 14) {
  if (!settings.alertsEnabled) return [];

  const events = [];
  const now = new Date();
  const displayTz = settings.displayTimezone || DEFAULT_DISPLAY_TZ;
  const fallbackTz = settings.clientTimezone || CLIENT_TZ;

  for (const rule of rules) {
    const ruleTz = getRuleTimezone(rule, fallbackTz);
    const startDateIso = rule.type === "special" && rule.date
      ? rule.date
      : isoDateInZone(now, ruleTz);

    const days = rule.type === "special" ? 0 : daysAhead;
    const occurrences = getRuleOccurrences(rule, fallbackTz, startDateIso, days);

    for (const { sourceDateIso, ruleTz: occTz } of occurrences) {
      const startMs = localTimeInZoneToDate(sourceDateIso, rule.startTime, occTz).getTime();
      const endMs = localTimeInZoneToDate(sourceDateIso, rule.endTime, occTz).getTime();

      if (endMs <= now.getTime()) continue;

      const alertStartMin = rule.alertStart ?? settings.alertStartMinutes ?? 15;
      const alertEndMin = rule.alertEnd ?? settings.alertEndMinutes ?? 5;
      const dayLabel = DAY_NAMES[getDayOfWeekFromIso(sourceDateIso)];
      const startParts = getZonedParts(new Date(startMs), displayTz);
      const endParts = getZonedParts(new Date(endMs), displayTz);

      if (alertStartMin > 0) {
        const fireAt = startMs - alertStartMin * 60 * 1000;
        if (fireAt > now.getTime()) {
          events.push({
            id: `start-${sourceDateIso}-${rule.id}`,
            fireAt,
            title: `${rule.label || "Event"} starts in ${alertStartMin} min`,
            message: `${dayLabel} · ${formatTime12(rule.startTime)} ${getTimezoneShort(occTz)} · You: ${formatMinutes12(startParts.hour * 60 + startParts.minute)} ${getTimezoneShort(displayTz)}`
          });
        }
      }

      if (alertEndMin > 0) {
        const fireAt = endMs - alertEndMin * 60 * 1000;
        if (fireAt > now.getTime()) {
          events.push({
            id: `end-${sourceDateIso}-${rule.id}`,
            fireAt,
            title: `${rule.label || "Event"} ends in ${alertEndMin} min`,
            message: `${dayLabel} · ${formatTime12(rule.endTime)} ${getTimezoneShort(occTz)} · You: ${formatMinutes12(endParts.hour * 60 + endParts.minute)} ${getTimezoneShort(displayTz)}`
          });
        }
      }
    }
  }

  return events.sort((a, b) => a.fireAt - b.fireAt);
}

async function rescheduleAlarms() {
  const alarms = await chrome.alarms.getAll();
  for (const alarm of alarms) {
    if (alarm.name.startsWith("sched-")) {
      await chrome.alarms.clear(alarm.name);
    }
  }

  const { rules, settings } = await loadData();
  const events = buildAlarmEvents(rules, settings);

  for (const event of events) {
    await chrome.alarms.create(`sched-${event.id}`, { when: event.fireAt });
    await chrome.storage.local.set({ [`sched-meta-${event.id}`]: { title: event.title, message: event.message } });
  }

  const staleKeys = Object.keys(await chrome.storage.local.get(null)).filter(
    (k) => k.startsWith("sched-meta-") && !events.some((e) => k === `sched-meta-${e.id}`)
  );
  if (staleKeys.length) {
    await chrome.storage.local.remove(staleKeys);
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  const data = await chrome.storage.local.get(["rules"]);
  if (!data.rules?.length) {
    await chrome.storage.local.set({ rules: DEFAULT_RULES, settings: DEFAULT_SETTINGS });
  }
  await rescheduleAlarms();
});

chrome.runtime.onStartup.addListener(() => {
  rescheduleAlarms();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (!alarm.name.startsWith("sched-")) return;

  const eventId = alarm.name.replace("sched-", "");
  const meta = (await chrome.storage.local.get(`sched-meta-${eventId}`))[`sched-meta-${eventId}`];

  if (meta) {
    chrome.notifications.create(`notif-${eventId}`, {
      type: "basic",
      iconUrl: "icons/icon128.png",
      title: meta.title,
      message: meta.message,
      priority: 2
    });
  }

  await rescheduleAlarms();
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === "reschedule-alarms") {
    rescheduleAlarms().then(() => sendResponse({ ok: true }));
    return true;
  }
});

chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL("scheduler.html") });
});

setInterval(() => {
  rescheduleAlarms();
}, 6 * 60 * 60 * 1000);
