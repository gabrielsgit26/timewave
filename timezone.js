const CLIENT_TZ = "America/Los_Angeles";
const DEFAULT_DISPLAY_TZ = "Asia/Seoul";

const TIMEZONE_OPTIONS = [
  { value: "America/Los_Angeles", label: "PST/PDT — Los Angeles (client)" },
  { value: "America/New_York", label: "EST/EDT — New York" },
  { value: "America/Chicago", label: "CST/CDT — Chicago" },
  { value: "Europe/London", label: "GMT/BST — London" },
  { value: "Europe/Paris", label: "CET — Paris" },
  { value: "Asia/Seoul", label: "KST — Seoul (GMT+9)" },
  { value: "Asia/Tokyo", label: "JST — Tokyo (GMT+9)" },
  { value: "Asia/Shanghai", label: "CST — Shanghai (GMT+8)" },
  { value: "Asia/Singapore", label: "SGT — Singapore (GMT+8)" },
  { value: "Australia/Sydney", label: "AEST — Sydney" },
  { value: "UTC", label: "UTC" }
];

function getTimezoneLabel(tz) {
  const found = TIMEZONE_OPTIONS.find((o) => o.value === tz);
  if (found) return found.label.split("—").pop().trim();
  return tz.split("/").pop().replace(/_/g, " ");
}

function getTimezoneShort(tz) {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" })
      .formatToParts(new Date())
      .find((p) => p.type === "timeZoneName");
    return parts?.value || tz;
  } catch {
    return tz;
  }
}

function parseTime(timeStr) {
  const [h, m] = timeStr.split(":").map(Number);
  return h * 60 + m;
}

function minutesToTimeStr(minutes) {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function formatTime12(timeStr) {
  const [h, m] = timeStr.split(":").map(Number);
  const period = h >= 12 ? "pm" : "am";
  const hour = h % 12 || 12;
  return m === 0 ? `${hour}${period}` : `${hour}:${String(m).padStart(2, "0")}${period}`;
}

function formatMinutes12(minutes) {
  return formatTime12(minutesToTimeStr(minutes));
}

function getZonedParts(date, timeZone) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
  const parts = formatter.formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type).value;
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    hour: Number(get("hour")) % 24,
    minute: Number(get("minute"))
  };
}

function isoDateFromParts(parts) {
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

function isoDateInZone(date, timeZone) {
  return isoDateFromParts(getZonedParts(date, timeZone));
}

function localTimeInZoneToDate(dateIso, timeStr, timeZone) {
  const [y, mo, d] = dateIso.split("-").map(Number);
  const [h, mi] = timeStr.split(":").map(Number);

  let utc = Date.UTC(y, mo - 1, d, h, mi);

  for (let i = 0; i < 5; i++) {
    const parts = getZonedParts(new Date(utc), timeZone);
    const actual = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
    const target = Date.UTC(y, mo - 1, d, h, mi);
    utc -= actual - target;
  }

  return new Date(utc);
}

function addDaysFromIso(dateIso, days) {
  const [y, mo, d] = dateIso.split("-").map(Number);
  const dt = new Date(y, mo - 1, d);
  dt.setDate(dt.getDate() + days);
  return isoDateFromParts({ year: dt.getFullYear(), month: dt.getMonth() + 1, day: dt.getDate() });
}

function getDayOfWeekFromIso(dateIso) {
  const [y, mo, d] = dateIso.split("-").map(Number);
  return new Date(y, mo - 1, d).getDay();
}

function getRuleTimezone(rule, fallbackTz) {
  return rule.timeZone || fallbackTz;
}

function getDatePartsFromIso(dateIso) {
  const [year, month, day] = dateIso.split("-").map(Number);
  return { year, month, day };
}

function ruleMatchesSourceDate(rule, sourceDateIso) {
  if (rule.type === "special") return rule.date === sourceDateIso;
  if (rule.type === "daily") return true;
  if (rule.type === "weekly") return rule.days?.includes(getDayOfWeekFromIso(sourceDateIso));

  const { month, day } = getDatePartsFromIso(sourceDateIso);

  if (rule.type === "monthly") {
    return day === rule.dayOfMonth;
  }

  if (rule.type === "yearly") {
    return month === rule.month && day === rule.dayOfMonth;
  }

  return false;
}

function getSpecialRuleEndDate(rule) {
  return rule.endDate || rule.date;
}

function getRuleUtcRange(rule, ruleTz, sourceDateIso) {
  if (rule.type === "special") {
    const startDate = rule.date;
    const endDate = getSpecialRuleEndDate(rule);
    const startUtc = localTimeInZoneToDate(startDate, rule.startTime, ruleTz);
    let endUtc = localTimeInZoneToDate(endDate, rule.endTime, ruleTz);
    if (endUtc <= startUtc && endDate === startDate) {
      endUtc = new Date(endUtc.getTime() + 86400000);
    }
    return { startUtc, endUtc };
  }

  const startUtc = localTimeInZoneToDate(sourceDateIso, rule.startTime, ruleTz);
  let endUtc = localTimeInZoneToDate(sourceDateIso, rule.endTime, ruleTz);
  if (endUtc <= startUtc) {
    endUtc = new Date(endUtc.getTime() + 86400000);
  }
  return { startUtc, endUtc };
}

function utcRangeOverlapsDisplayDay(startUtc, endUtc, dayStartUtc, dayEndUtc) {
  return startUtc.getTime() < dayEndUtc && endUtc.getTime() > dayStartUtc;
}

function getSourceDatesOverlappingDisplayDay(displayDateIso, displayTz, ruleTz) {
  const dayStartUtc = localTimeInZoneToDate(displayDateIso, "00:00", displayTz);
  const dayEndUtc = new Date(localTimeInZoneToDate(displayDateIso, "23:59", displayTz).getTime() + 60000);
  const startIso = isoDateInZone(dayStartUtc, ruleTz);
  const endIso = isoDateInZone(new Date(dayEndUtc.getTime() - 1), ruleTz);
  const dates = [];
  let cursor = startIso;
  let guard = 0;
  while (cursor <= endIso && guard < 5) {
    dates.push(cursor);
    cursor = addDaysFromIso(cursor, 1);
    guard += 1;
  }
  return dates;
}

function clipRuleToDisplayDay(rule, sourceDateIso, ruleTz, displayDateIso, displayTz, dayStartUtc, dayEndUtc) {
  const { startUtc, endUtc } = getRuleUtcRange(rule, ruleTz, sourceDateIso);
  const blockStart = Math.max(startUtc.getTime(), dayStartUtc);
  const blockEnd = Math.min(endUtc.getTime(), dayEndUtc);
  if (blockStart >= blockEnd) return null;

  const segStartParts = getZonedParts(new Date(blockStart), displayTz);
  const segEndParts = getZonedParts(new Date(blockEnd - 1), displayTz);
  const displayStartIso = isoDateFromParts(getZonedParts(startUtc, displayTz));
  const displayEndIso = isoDateFromParts(getZonedParts(new Date(endUtc.getTime() - 1), displayTz));

  const startMin = segStartParts.hour * 60 + segStartParts.minute;
  const endMin = segEndParts.hour * 60 + segEndParts.minute + 1;

  return {
    rule,
    startMin,
    endMin: Math.max(endMin, startMin + 1),
    sourceDateIso,
    sourceStart: rule.startTime,
    sourceEnd: rule.endTime,
    sourceTz: ruleTz,
    crossesDay: displayStartIso !== displayEndIso || sourceDateIso !== displayDateIso
  };
}

function clipUtcRangeToDisplayDay(rule, startUtc, endUtc, ruleTz, displayDateIso, displayTz, dayStartUtc, dayEndUtc, anchorDateIso) {
  const blockStart = Math.max(startUtc.getTime(), dayStartUtc);
  const blockEnd = Math.min(endUtc.getTime(), dayEndUtc);
  if (blockStart >= blockEnd) return null;

  const segStartParts = getZonedParts(new Date(blockStart), displayTz);
  const segEndParts = getZonedParts(new Date(blockEnd - 1), displayTz);
  const rangeStartParts = getZonedParts(startUtc, displayTz);
  const rangeEndParts = getZonedParts(new Date(endUtc.getTime() - 1), displayTz);
  const displayStartIso = isoDateFromParts(rangeStartParts);
  const displayEndIso = isoDateFromParts(rangeEndParts);
  const ruleAnchorDate = anchorDateIso || displayDateIso;

  const startMin = segStartParts.hour * 60 + segStartParts.minute;
  const endMin = segEndParts.hour * 60 + segEndParts.minute + 1;

  return {
    rule,
    startMin,
    endMin: Math.max(endMin, startMin + 1),
    sourceDateIso: rule.type === "special" ? rule.date : ruleAnchorDate,
    sourceStart: rule.startTime,
    sourceEnd: rule.endTime,
    sourceTz: ruleTz,
    crossesDay: displayStartIso !== displayEndIso || ruleAnchorDate !== displayDateIso
  };
}

/** Recurring rules anchor to the rule's calendar day; clip UTC range onto each display day. */
function buildAnchoredDisplayBlock(rule, sourceDateIso, displayDateIso, ruleTz, displayTz) {
  const { startUtc, endUtc } = getRuleUtcRange(rule, ruleTz, sourceDateIso);
  const dayStartUtc = localTimeInZoneToDate(displayDateIso, "00:00", displayTz).getTime();
  const dayEndUtc = localTimeInZoneToDate(displayDateIso, "23:59", displayTz).getTime() + 60 * 1000;

  if (!utcRangeOverlapsDisplayDay(startUtc, endUtc, dayStartUtc, dayEndUtc)) return null;

  return clipUtcRangeToDisplayDay(rule, startUtc, endUtc, ruleTz, displayDateIso, displayTz, dayStartUtc, dayEndUtc, sourceDateIso);
}

function getDisplayBlocksForDate(displayDateIso, displayTz, rules, fallbackTz) {
  const segments = [];
  const seen = new Set();

  const dayStartUtc = localTimeInZoneToDate(displayDateIso, "00:00", displayTz).getTime();
  const dayEndUtc = localTimeInZoneToDate(displayDateIso, "23:59", displayTz).getTime() + 60 * 1000;

  for (const rule of rules) {
    const ruleTz = getRuleTimezone(rule, fallbackTz);

    if (rule.type === "special") {
      if (!rule.date) continue;
      const seg = clipRuleToDisplayDay(rule, rule.date, ruleTz, displayDateIso, displayTz, dayStartUtc, dayEndUtc);
      if (seg) segments.push(seg);
      continue;
    }

    if (ruleTz === displayTz) {
      if (!ruleMatchesSourceDate(rule, displayDateIso)) continue;
      const seg = buildAnchoredDisplayBlock(rule, displayDateIso, displayDateIso, ruleTz, displayTz);
      if (!seg) continue;
      const key = `${rule.id}-${displayDateIso}-${seg.startMin}`;
      if (!seen.has(key)) {
        seen.add(key);
        segments.push(seg);
      }
      continue;
    }

    const sourceDates = getSourceDatesOverlappingDisplayDay(displayDateIso, displayTz, ruleTz);
    for (const sourceDateIso of sourceDates) {
      if (!ruleMatchesSourceDate(rule, sourceDateIso)) continue;

      const seg = buildAnchoredDisplayBlock(rule, sourceDateIso, displayDateIso, ruleTz, displayTz);
      if (!seg) continue;
      const key = `${rule.id}-${displayDateIso}-${seg.startMin}`;
      if (!seen.has(key)) {
        seen.add(key);
        segments.push(seg);
      }
    }
  }

  return segments.sort((a, b) => a.startMin - b.startMin || a.rule.label.localeCompare(b.rule.label));
}

function getRuleOccurrences(rule, fallbackTz, startDateIso, daysAhead) {
  const ruleTz = getRuleTimezone(rule, fallbackTz);
  const occurrences = [];

  if (rule.type === "special") {
    if (rule.date) occurrences.push({ sourceDateIso: rule.date, ruleTz });
    return occurrences;
  }

  for (let d = 0; d <= daysAhead; d++) {
    const sourceDateIso = addDaysFromIso(startDateIso, d);
    if (ruleMatchesSourceDate(rule, sourceDateIso)) {
      occurrences.push({ sourceDateIso, ruleTz });
    }
  }

  return occurrences;
}

function formatDualTime(startTime, endTime, sourceTz, displayTz, sourceDateIso) {
  const sourceShort = getTimezoneShort(sourceTz);
  const displayShort = getTimezoneShort(displayTz);
  const sourceRange = `${formatTime12(startTime)} – ${formatTime12(endTime)} ${sourceShort}`;

  if (sourceTz === displayTz) return sourceRange;

  const dateIso = sourceDateIso || "2026-06-23";
  const startUtc = localTimeInZoneToDate(dateIso, startTime, sourceTz);
  const endUtc = localTimeInZoneToDate(dateIso, endTime, sourceTz);
  const dispStart = getZonedParts(startUtc, displayTz);
  const dispEnd = getZonedParts(endUtc, displayTz);
  const displayRange = `${formatMinutes12(dispStart.hour * 60 + dispStart.minute)} – ${formatMinutes12(dispEnd.hour * 60 + dispEnd.minute)} ${displayShort}`;

  return `${sourceRange} · ${displayRange}`;
}

function formatDualTimeForDate(dateIso, startTime, endTime, sourceTz, displayTz) {
  return formatDualTime(startTime, endTime, sourceTz, displayTz, dateIso);
}

function getSampleDateForRule(rule, fallbackTz) {
  if (rule.type === "special") return rule.date;
  if (rule.type === "yearly") {
    return `2026-${String(rule.month).padStart(2, "0")}-${String(rule.dayOfMonth).padStart(2, "0")}`;
  }
  if (rule.type === "monthly") {
    return `2026-06-${String(rule.dayOfMonth).padStart(2, "0")}`;
  }
  if (rule.type === "weekly" && rule.days?.length) {
    const ruleTz = getRuleTimezone(rule, fallbackTz);
    let cursor = isoDateInZone(new Date(), ruleTz);
    for (let i = 0; i < 14; i++) {
      if (ruleMatchesSourceDate(rule, cursor)) return cursor;
      cursor = addDaysFromIso(cursor, 1);
    }
  }
  return isoDateInZone(new Date(), getRuleTimezone(rule, fallbackTz));
}

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatZonedTimeRange(startUtc, endUtc, timeZone) {
  const startParts = getZonedParts(startUtc, timeZone);
  const endParts = getZonedParts(new Date(endUtc.getTime() - 1), timeZone);
  const startIso = isoDateFromParts(startParts);
  const endIso = isoDateFromParts(endParts);
  const tzShort = getTimezoneShort(timeZone);
  const startLabel = `${formatMinutes12(startParts.hour * 60 + startParts.minute)}`;
  const endLabel = `${formatMinutes12(endParts.hour * 60 + endParts.minute + 1)}`;

  if (startIso === endIso) {
    return `${WEEKDAY_SHORT[getDayOfWeekFromIso(startIso)]} ${startLabel}–${endLabel} ${tzShort}`;
  }
  return `${WEEKDAY_SHORT[getDayOfWeekFromIso(startIso)]} ${startLabel} – ${WEEKDAY_SHORT[getDayOfWeekFromIso(endIso)]} ${endLabel} ${tzShort}`;
}

function formatDateTimeShort(dateIso, timeStr, tz) {
  const utc = localTimeInZoneToDate(dateIso, timeStr, tz);
  const parts = getZonedParts(utc, tz);
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const month = monthNames[parts.month - 1] || String(parts.month);
  return `${month} ${parts.day} ${formatMinutes12(parts.hour * 60 + parts.minute)}`;
}

function formatSpecialRuleRange(rule, displayTz) {
  const ruleTz = getRuleTimezone(rule, displayTz);
  const endDate = getSpecialRuleEndDate(rule);
  const sourceShort = getTimezoneShort(ruleTz);
  const sourceRange = `${formatDateTimeShort(rule.date, rule.startTime, ruleTz)} – ${formatDateTimeShort(endDate, rule.endTime, ruleTz)} ${sourceShort}`;

  if (ruleTz === displayTz) return sourceRange;

  const { startUtc, endUtc } = getRuleUtcRange(rule, ruleTz);
  const dispStart = getZonedParts(startUtc, displayTz);
  const dispEnd = getZonedParts(new Date(endUtc.getTime() - 1), displayTz);
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const displayShort = getTimezoneShort(displayTz);
  const displayRange = `${formatMinutes12(dispStart.hour * 60 + dispStart.minute)} ${monthNames[dispStart.month - 1]} ${dispStart.day} – ${formatMinutes12(dispEnd.hour * 60 + dispEnd.minute)} ${monthNames[dispEnd.month - 1]} ${dispEnd.day} ${displayShort}`;
  return `${sourceRange} · ${displayRange}`;
}

function formatRuleListTimeDescription(rule, displayTz, fallbackTz) {
  if (rule.type === "special") return formatSpecialRuleRange(rule, displayTz);

  const ruleTz = getRuleTimezone(rule, fallbackTz);
  const sampleDate = getSampleDateForRule(rule, fallbackTz);
  const { startUtc, endUtc } = getRuleUtcRange(rule, ruleTz, sampleDate);
  const sourceRange = `${WEEKDAY_SHORT[getDayOfWeekFromIso(sampleDate)]} ${formatTime12(rule.startTime)}–${formatTime12(rule.endTime)} ${getTimezoneShort(ruleTz)}`;

  if (ruleTz === displayTz) return sourceRange;

  const displayRange = formatZonedTimeRange(startUtc, endUtc, displayTz);
  return `${sourceRange} · ${displayRange}`;
}

// Backwards compatibility
function getClientRulesForDate(clientDateIso, rules) {
  return rules.filter((rule) => ruleMatchesSourceDate(rule, clientDateIso))
    .sort((a, b) => parseTime(a.startTime) - parseTime(b.startTime));
}

if (typeof module !== "undefined") module.exports = {};
