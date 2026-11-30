# Horario

A dead-simple, browser-only week planner: **the next 7 days on an hourly grid**, driven by drag & drop. Built for 3D print queues, works for anything. No server, no account, no cloud.

👉 **Live:** https://mateuszoleksy.github.io/horario/

![Typing a task with a date, dropping a calendar file and a link, resizing, moving and ticking off tasks](media/demo.gif)

## How it works

| Action | Result |
|---|---|
| Drop **`.3mf`** file(s) | Queues tasks back-to-back with model name, print time, material & plate preview |
| Drop **`.ics`** / **`.ical.zip`** / **`.eml`** | Imports the next 7 days of events (including recurring) without duplicates |
| Drop / paste **calendar or regular link** | Adds meeting with its time/URL, or a 1 h task with the page title & icon |
| Drop / paste **text with a date** | `jutro 15:00 dentysta`, `fri 10-11:30 standup`, `1.12 o 9 przegląd 2h` → sets day, time & length |
| Drop **image / plain text** | Creates a 1 h task |
| 🎤 **Microphone** (top bar) | Dictate tasks with live preview & *Undo* (Chrome, Edge, Safari) |
| `Ctrl+V` / Click / Double-click | Paste at next slot, or add/edit manually (understands dates too) |
| Drag block / bottom edge / outside | Move, resize (long-press on touch), or delete with 5 s *Undo* |
| **Manage › Calendars** | Paste a calendar’s iCal link – its events of the week stay in your plan, refreshed every 15 min, each calendar in its own colour. Works when the service lets web pages read the link (e.g. USOS; not Google) |
| **Manage › Choose files** | Same as dropping a file – the way to import on a phone |
| **Manage › Sync** | Generates a QR code & compressed link (`#data=…`) to copy your plan to another device |

<p align="center"><img src="media/mobile.png" width="560" alt="Horario on a phone, light and dark theme" /></p>

**Install it as an app** – it gets its own icon, opens full screen and works offline:
- **Android (Chrome):** menu ⋮ › *Install app* (or the *Install* prompt). Then *Share › Horario* from any app adds a link or text as a task.
- **iPhone / iPad (Safari):** Share › *Add to Home Screen*. Note: iOS keeps the app's data separate from Safari's.
- **Desktop (Chrome / Edge):** the install icon in the address bar.

## Storage & Run

Everything stays locally in `IndexedDB` (**Sync** transfers tasks without images via URL). Swipe to scroll on mobile, long-press to move, tap to add — in light or dark theme.

Zero build step (plain ES modules). Run locally:

```bash
python3 -m http.server -d docs 8080
```
