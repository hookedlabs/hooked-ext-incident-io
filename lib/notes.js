// Pure logic, with no hooked API: easy to test with `node --test`.

export const MAX_NOTES = 50;

/** Adds a note at the top of the list and keeps the newest MAX_NOTES. */
export function addNote(notes, text, now = Date.now()) {
  const clean = String(text || '').trim().slice(0, 500);
  if (!clean) throw Object.assign(new Error('a note needs some text'), { code: 400 });
  return [{ id: now.toString(36), text: clean, at: new Date(now).toISOString() }, ...notes].slice(0, MAX_NOTES);
}

export function removeNote(notes, id) {
  return notes.filter((n) => n.id !== id);
}
