# Horario

A dead-simple, browser-only week planner: **the next 7 days on an hourly grid**, driven by drag & drop. Made for 3D print queues, works for anything. No server, no account, no cloud.

👉 **Live:** https://mateuszoleksy.github.io/horario/

![Typing a task with a date, dropping a calendar file and a link, resizing, moving and ticking off tasks](media/demo.gif)

## How it works

| Action | Result |
|---|---|
| Drop **`.3mf`** file(s) | Creates task(s) back-to-back with model name, print time, material & plate preview |
| Drop **`.ics`** / **`.ical.zip`** export / **`.eml`** invitation | Adds the events of the next 7 days at their own times (recurring ones too); re-importing skips duplicates |
| Drop / paste **“Add to calendar” link** (Google, Outlook) | Adds the event at its time, with the meeting link |
| Drop **link** | 1 h task titled with the link’s text (or Zoom / Meet / YouTube name), with the site icon |
| Drop / paste **text with a date** | `jutro 15:00 dentysta`, `fri 10-11:30 standup`, `1.12 o 9 przegląd 2h` → right day, time and length |
| Drop **image / other text** | Creates a 1 h task |
| 🎤 **Microphone** (top bar) | Say *„jutro o piętnastej dentysta”* or *“tomorrow at 3pm dentist”* – adds it with a live preview and *Undo* (Chrome, Edge, Safari; the browser’s speech service hears the audio) |
| `Ctrl+V` | Pastes at the next available time slot |
| Drag block / bottom edge | Move task or resize duration (touch: long-press, then drag) |
| Drag outside window / onto trash | Deletes task (5 s *Undo*) |
| Click / double-click (tap on touch) | Edit or add task – the title understands dates too |
| **Sync** | Generates a QR code & link (`#data=…`) to copy your schedule to another device |

## On your phone

Swipe to scroll, **long-press** a task to move it, tap an empty slot to add one. Light and dark theme.

<p align="center"><img src="media/mobile.png" width="560" alt="Horario on a phone, light and dark theme" /></p>

**Install it as an app** – it gets its own icon, opens full screen and works offline:
- **Android (Chrome):** menu ⋮ › *Install app* (or the *Install* prompt). Then *Share › Horario* from any app adds a link or text as a task.
- **iPhone / iPad (Safari):** Share › *Add to Home Screen*. Note: iOS keeps the app's data separate from Safari's.
- **Desktop (Chrome / Edge):** the install icon in the address bar.

## Storage & Run

Data and thumbnails stay locally in your browser (`IndexedDB`). **Sync** packs your schedule (without images) into a compressed URL for one-off transfer to another device.

Zero build step (plain ES modules). To run locally:

```bash
python3 -m http.server -d docs 8000
