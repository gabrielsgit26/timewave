# Timewave — Chrome Extension

Timezone-aware timeline calendar with scrollable months and Chrome notifications so you never miss important times.

## Your default schedule (PST)

| Days | Hours |
|------|-------|
| Mon, Wed, Fri | 8am – 2pm |
| Tue, Thu | 1pm – 6pm |
| Sat, Sun | Noon – 5pm |

These are pre-loaded as **weekly** rules. Edit or delete them anytime from the sidebar.

## Install

1. Open Chrome and go to `chrome://extensions`
2. Turn on **Developer mode** (top right)
3. Click **Load unpacked**
4. Select this folder: `Scheduler`

## Use

1. Click the extension icon in the toolbar to open Timewave
2. Scroll up/down to browse past and future weeks — months and years are grouped with sticky headers
3. **Today** is highlighted in amber; **weekend** day titles (Sat/Sun) use a rose accent
4. Each row shows a horizontal time bar (6am–10pm) with colored work blocks
5. Use **+ Add rule** to create work times:
   - **Every week** — same days every week until you delete it
   - **Every day** — applies to every calendar day
   - **Special day** — one specific date only
6. Enable **Alerts** in the sidebar to get Chrome notifications before work blocks start and end

## Timezones

Client work hours are stored in **client time (PST)**. Your timezone defaults to **Seoul (GMT+9)**.

In the sidebar **Timezones** section you can set:

- **Client timezone** — where your client's schedule lives (default: Los Angeles / PST)
- **Your timezone** — where you work from (default: Seoul / GMT+9)
- **Timeline view**
  - *My time* — calendar and bars in your timezone (work may appear on the next calendar day)
  - *Client time* — calendar and bars in PST
  - *My time + client in tooltips* — your timeline with PST shown on hover

Example: client Mon 8am–2pm PST → **Tue 1am–7am** in Seoul (GMT+9).

Rules list and alert notifications show **both** client and your local time.

## Alerts

- Notifications fire based on each rule’s alert settings (default: 15 min before start, 5 min before end)
- Alarms reschedule automatically when you change rules
- Make sure Chrome notifications are allowed for extensions

## Files

- `scheduler.html` — main UI
- `scheduler.js` — calendar rendering and rules
- `scheduler.css` — styles
- `background.js` — alarms and notifications


https://drive.google.com/file/d/1I8gyOb_SFasI7s6vjKb6DbMcwgmQoXAS/view?usp=drive_link
https://drive.google.com/file/d/1e86yP01BYgV3O1VqUNloehEZCU6hMBX8/view?usp=drive_link
https://drive.google.com/drive/folders/1XUln-qfEm9rpDtBqzkNnzGV4YSQIVvpW?usp=drive_link