// Shared mutable state. Modules read and write these fields; nothing here imports anything.

/** Task: { id, title, day 'YYYY-MM-DD', start_min, minutes, url, material, color, done, image: Blob|null,
 *          uid (calendar event), cal (id of the subscribed calendar it came from), hue (colour of that calendar) } */
export const state = {
  tasks: [],
  calendars: [], // subscribed calendar links: { id, name, url, hue, updated, error }
  seq: 0,       // last used task id
  snap: 30,     // grid step in minutes
  op: null,     // pointer move / resize in progress (see interactions.js)
};
