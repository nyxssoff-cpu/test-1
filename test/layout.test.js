'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { paragraphs, isProse } = require('../src/layout.js');

const whole = text => paragraphs(text).map(p => p.lines.map(l => l.text).join('') + p.blank).join('');
const lines = text => paragraphs(text).flatMap(p => p.lines.map(l => l.text.trim().replace(/\s*\n\s*/g, ' ')));

const PROSE = `\
The first thing anyone noticed about the house was the quiet. It stood
at the end of a lane that nobody used, behind a row of limes that had
been planted by someone with more hope than sense, and it kept its own
counsel.

Inside there were clocks, eleven of them, and not one was running.
`;

test('never changes the text', () => {
  const awkward = ['', '\n', '\n\n  a\n\n\n', 'no newline at the end', '\tTab\tbed\n x\n', PROSE,
    'a  b\n\n | c | d |\n | e | f |\n\n\n\n- g\n  h\n', 'x\n'.repeat(350)];
  for (const text of awkward) assert.equal(whole(text), text);
});

test('joins lines that were only wrapped to fit the page', () => {
  assert.equal(lines(PROSE).length, 2);
  assert.match(lines(PROSE)[0], /quiet\. It stood at the end .* its own counsel\.$/);
});

test('keeps the lines of a poem, even inside wrapped prose', () => {
  const poem = 'How doth the little crocodile\nImprove his shining tail,\nAnd pour the waters of the Nile\nOn every golden scale!\n';
  assert.equal(lines(PROSE + '\n' + poem).length, 2 + 4);
  assert.equal(lines(poem).length, 4);
});

test('keeps list items apart and joins the wrapped lines inside them', () => {
  const list = `\
  - The first item is long enough that it had to be wrapped on to a
    second line by whoever typed it.
  - The second is short.
  1. So is this one.
`;
  assert.equal(lines(PROSE + '\n' + list).length, 2 + 3);
});

test('keeps headings and their underlines apart', () => {
  const heading = 'A heading that happens to run nearly to the edge of the page, too\n=====\n';
  assert.equal(lines(PROSE + '\n' + heading).length, 2 + 2);
});

test('starts a new line at an indented paragraph', () => {
  const novel = `\
    The road went down to the river and did not come up again, which
was the sort of thing that roads did in that country and which nobody
had thought to remark on until the surveyors came through in the wet.
    They had brought their own chairs. This was remembered long after
the rest of it had been forgotten, and was held against them always.
`;
  assert.equal(lines(novel).length, 2);
});

test('leaves tables alone', () => {
  const [table] = paragraphs('Name      Size    Lines\nalpha       10        2\nbeta      2000       41\n');
  assert.equal(table.table, true);
  assert.equal(table.lines.length, 1);
});

test('does not join long lines that were never wrapped', () => {
  const long = 'word '.repeat(80).trim();
  assert.equal(lines(`${long}\n${long}\n${long}\n`).length, 3);
});

test('tells prose from logs and tables of figures', () => {
  assert.equal(isProse(PROSE), true);
  assert.equal(isProse('2026-12-22 15:00:43 INFO  [http-8] GET /index.html 200 12ms\n'.repeat(20)), false);
  assert.equal(isProse('id,name,price\n1,"bolt",0.12\n2,"nut",0.08\n'.repeat(20)), false);
});
