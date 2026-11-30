# Horario

A dead-simple, browser-only 3D print schedule: **the next 7 days on an hourly grid**, driven by drag & drop. No server, no account, no cloud.

👉 **Live:** https://mateuszoleksy.github.io/horario/

## How it works

| Action | Result |
|---|---|
| Drop **`.3mf`** file(s) | Creates task(s) back-to-back with model name, print time, material & plate preview |
| Drop **image / text / link** | Creates a 1 h task (clickable if URL) |
| `Ctrl+V` | Pastes at the next available time slot |
| Drag block / bottom edge | Move task or resize duration |
| Drag outside window | Deletes task (5 s *Undo*) |
| Click / double-click | Edit or add task |
| **Sync** | Generates a QR code & link (`#data=…`) to copy your schedule to another device |

## Storage & Run

Data and thumbnails stay locally in your browser (`IndexedDB`). **Sync** packs your schedule (without images) into a compressed URL for one-off transfer to another device.

Zero build step (plain ES modules). To run locally:

```bash
python3 -m http.server -d docs 8000
