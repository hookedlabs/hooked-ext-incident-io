/*
 * The page as a declarative view: a tree of nodes the desktop app draws natively
 * (hooked docs/extensions.md, "Desktop page"). No web code, no rebuild of the app.
 *   GET  ?path=''        the notes
 *   POST { op, ... }     from the page's buttons and form
 */
import { addNote, removeNote } from '../lib/notes.js';

const button = (label, action, extra = {}) => ({ type: 'button', label, action, ...extra });
const post = (body, extra = {}) => ({ post: 'view', body, ...extra });

export function pageView({ notes, greeting }) {
  return {
    type: 'column',
    refresh: 30,
    children: [
      { type: 'text', value: greeting, tone: 'muted' },
      { type: 'section', title: 'New note' },
      {
        type: 'form',
        id: 'note',
        fields: [{ type: 'text', key: 'text', label: 'Note', value: '', hint: 'Anything you want to keep.' }],
        submit: button('Add', post({ op: 'add' }), { tone: 'primary' }),
      },
      { type: 'section', title: `Notes (${notes.length})` },
      notes.length
        ? {
          type: 'list',
          // Checkboxes on the items, and actions on the picked ones: the post gets `selected`.
          select: {
            id: 'notes',
            actions: [button('Delete selected', post({ op: 'delete-selected' }, { confirm: 'Delete the selected notes?' }), { tone: 'danger' })],
          },
          items: notes.map((n) => ({
            key: n.id,
            title: n.text,
            subtitle: n.at,
            badges: n.session ? [{ label: 'from a session', tone: 'muted' }] : [],
            actions: [
              ...(n.session ? [button('Open session', { open: { session: n.session } })] : []),
              button('Delete', post({ op: 'delete', id: n.id }, { confirm: 'Delete this note?' }), { tone: 'danger' }),
            ],
          })),
        }
        : { type: 'empty', text: 'No note yet. Add one above, or from a session menu: Add a note.' },
    ],
  };
}

/** A POST of the page. → { flash } or { error }, what the app shows. */
export function pageAction(body, store) {
  const notes = store.read();
  switch (body?.op) {
    case 'add':
      store.write(addNote(notes, body.form?.text));
      return { flash: 'Note added' };
    case 'delete':
      store.write(removeNote(notes, body.id));
      return { flash: 'Note deleted' };
    case 'delete-selected': {
      const picked = new Set(Array.isArray(body.selected) ? body.selected : []);
      store.write(notes.filter((n) => !picked.has(n.id)));
      return { flash: `${picked.size} note(s) deleted` };
    }
    default:
      return { error: `unknown op ${body?.op}` };
  }
}
