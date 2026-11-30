# Horario

A dead-simple 3D print schedule: **the next 7 days on an hourly grid**, driven by drag & drop.
It is a static site (made for GitHub Pages): no server, no account, no cloud. Your plan lives in your browser.

| You do | It does |
|---|---|
| Drop a **`.3mf`** at a time slot | Creates a task with the model name, print time (block length), main material and the plate thumbnail. Several files are queued back-to-back |
| Drop an **image** | Creates a 1 h task with that picture |
| Drop **text or a link** | Creates a 1 h task with that text. Clicking the title opens the link |
| `Ctrl+V` | Same as above, at the next snap step from now |
| Drag a block | Moves it to another day or time |
| Drag a block's **bottom edge** | Changes its duration |
| **Release a block outside the browser window** (or on the red bar) | Deletes it, with a 5 s *Undo* |
| Click a block / double-click empty space | Edit / new task |
| **Sync** | Shows a QR code and a link to open a copy of your plan on another device |

- **Snap** (1 · 5 · 10 · 15 · 30 · 60 min, default 30) sets how drops, moves and resizes snap to the grid.
- **Colours:** every task gets its own colour. Overlapping tasks turn slightly translucent and are indented.
- **Theme:** neutral white/grey UI with a light/dark switch.

## Storage & sync

- Everything is saved in the browser's **IndexedDB**: tasks plus pictures, shrunk to 320 px WebP. Each browser and device has its own copy.
- **Sync** packs the current and upcoming tasks into the link itself (`#data=…`, compressed with `lz-string`) and shows it as a **QR code**. The packed data holds titles, times, links, materials and colours, but no pictures. Opening the link on another device loads that plan there and saves it locally. That device's past tasks are kept, and an *Undo* is offered.
- It is a one-off copy, not live sync. To bring changes back, press Sync on the other device.

## Run

**GitHub Pages:** *Settings → Pages → Build and deployment → Deploy from a branch → `main` / `/docs`*.
The site is then at `https://<user>.github.io/<repo>/`.

**Locally:** serve the folder with any static server (opening `index.html` as a file won't work: browsers block ES modules on `file://`), e.g.

```bash
python3 -m http.server -d docs 8000     # http://localhost:8000
```

`docs/` holds the whole app, with no build step (plain ES modules):

```
docs/index.html, style.css
docs/js/main.js          start-up, header controls
docs/js/calendar.js      drawing the 7-day hourly grid
docs/js/interactions.js  move / resize / delete by dragging, drops and paste
docs/js/files.js         .3mf, pictures, text → tasks
docs/js/store.js         IndexedDB and task changes
docs/js/sync.js          #data link + QR code
docs/js/dialog.js        new / edit task dialog
docs/js/util.js, state.js
```
Libraries load from jsDelivr: `idb-keyval` (storage), `fflate` (reading `.3mf` zips), `lz-string` (sync link) and `qrcode-generator`.
