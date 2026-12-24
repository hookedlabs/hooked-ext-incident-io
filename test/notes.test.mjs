import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addNote, removeNote, MAX_NOTES } from '../lib/notes.js';

test('adds a note at the top and trims it', () => {
  const notes = addNote([{ id: 'a', text: 'old' }], '  new  ', 0);
  assert.equal(notes[0].text, 'new');
  assert.equal(notes[1].id, 'a');
});

test('refuses an empty note', () => {
  assert.throws(() => addNote([], '   '), /needs some text/);
});

test('keeps the newest notes only', () => {
  let notes = [];
  for (let i = 0; i < MAX_NOTES + 5; i++) notes = addNote(notes, `n${i}`, i);
  assert.equal(notes.length, MAX_NOTES);
  assert.equal(notes[0].text, `n${MAX_NOTES + 4}`);
});

test('removes a note by id', () => {
  assert.deepEqual(removeNote([{ id: 'a' }, { id: 'b' }], 'a'), [{ id: 'b' }]);
});
