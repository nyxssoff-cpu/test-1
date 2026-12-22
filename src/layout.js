/*
 * Finds the paragraphs in plain text, without changing a character: putting the
 * pieces back together gives the original.
 *
 * Text files are often wrapped by hand at 70-odd columns. To fit them to another
 * width, the breaks that only mark the edge of the page have to be told apart
 * from the ones the author meant. The test is simple: if the first word of the
 * next line would have fitted on this one, the break was deliberate.
 */
(function (root) {
  'use strict';

  const LONGEST_BLOCK = 100; // lines; a log has no blank lines to split it at
  const LONG = 100; // characters; more than this is a paragraph, not a line of verse

  const TABLE_ROW = /\S {3,}\S|\S\t+\S|[\u2500-\u259f]|^\s*[|+].*[|+]\s*$/;
  const RULE = /^\s*([-=_*~#^+.])\1{2,}\s*$/;
  const MARKER = /^\s*(?:[-*+•·]\s|\d{1,3}[.)]\s|[>|#;%])/;
  const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/g;

  /** How many columns a line takes up on a fixed grid. */
  const columns = line => line.trimEnd().replace(/\t/g, '        ').replace(WIDE, 'xx').length;
  const indent = line => columns(line.match(/^\s*/)[0] + '.') - 1;

  const isTable = rows => rows.length > 0 && rows.filter(row => TABLE_ROW.test(row)).length * 2 >= rows.length;

  /** Runs of lines with something on them, each with the blank lines that follow. */
  function blocks(text) {
    const found = [];
    let block = { rows: [], blank: [] };
    for (const line of text.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
      if (!line.trim()) { block.blank.push(line); continue; }
      if (block.blank.length || block.rows.length === LONGEST_BLOCK) {
        found.push(block);
        block = { rows: [], blank: [] };
      }
      block.rows.push(line);
    }
    if (block.rows.length || block.blank.length) found.push(block);
    return found.map(({ rows, blank }) => ({ rows, blank, table: isTable(rows) }));
  }

  /** How far a line would have reached with the first word of the next one on it. */
  const reach = (row, next) => columns(row) + 1 + next.match(/\S+/)[0].length;

  /** Poems start nearly every line with a capital. Wrapped prose rarely does. */
  function isVerse(rows) {
    const later = rows.slice(1).filter(row => !MARKER.test(row));
    const capitals = later.filter(row => /^[^\p{L}]*\p{Lu}/u.test(row)).length;
    return later.length > 1 && capitals > later.length * 0.6;
  }

  /** How far a line has to reach to count as full, or 0 if nobody wrapped this file. */
  function fullWidth(all) {
    const prose = all.filter(({ rows, table }) => !table && !isVerse(rows)).map(({ rows }) => rows);
    const at = (share, values) => values.sort((a, b) => a - b)[Math.floor(values.length * share)] ?? 0;
    const edge = at(0.9, prose.flatMap(rows => rows.slice(0, -1).map(columns)));
    if (edge < 50 || edge > 120) return 0;
    // Many old files were not wrapped evenly. Allow for that as far as this one needs it.
    const shortest = at(0.03, prose.flatMap(rows => rows.slice(1).map((row, i) => reach(rows[i], row))));
    return Math.max(edge * 0.7, Math.min(edge, shortest));
  }

  /** Joins the rows of a block into the lines the author meant. */
  function join(rows, width) {
    const line = row => ({ text: row, first: indent(row), rest: indent(row), rows: 1, item: MARKER.test(row) });
    const meant = i => RULE.test(rows[i - 1]) || RULE.test(rows[i]) || MARKER.test(rows[i]);
    const full = i => reach(rows[i - 1], rows[i]) > width;

    // In a list or a poem the odd line is long enough to pass the test, so it takes
    // half of the block to agree that this is running text.
    let open = 0, wrapped = 0;
    for (let i = 1; i < rows.length; i++) if (!meant(i)) { open++; if (full(i)) wrapped++; }
    const running = width > 0 && !isVerse(rows) && wrapped * 2 >= open;

    const lines = [line(rows[0])];
    for (let i = 1; i < rows.length; i++) {
      const last = lines[lines.length - 1];
      const deeper = last.rows > 1 && indent(rows[i]) > indent(rows[i - 1]); // a new paragraph, indented
      if (running && !meant(i) && full(i) && !deeper) {
        last.text += rows[i];
        last.rest = indent(rows[i]);
        last.rows++;
      } else {
        lines.push(line(rows[i]));
      }
    }
    // A line this long is a paragraph, so an indent belongs to its first line only.
    for (const l of lines) if (l.rows === 1 && !l.item && l.text.length > LONG) l.rest = 0;
    return lines;
  }

  /**
   * Returns [{ table, lines, blank, gap, count }]. Each line has its `text`, the
   * indents of its `first` row and the `rest`, and `apart` if it is a paragraph
   * of its own with no blank line after it. `count` is how many lines of the file
   * the whole thing covers.
   */
  function paragraphs(text) {
    const all = blocks(text);
    const width = fullWidth(all);
    return all.map(({ rows, blank, table }) => ({
      table,
      lines: !rows.length ? [] : table ? [{ text: rows.join(''), first: 0, rest: 0 }]
        : join(rows, width).map(({ text, first, rest, item }, i, { length }) =>
          ({ text, first, rest, apart: !item && text.length > LONG && i < length - 1 })),
      blank: blank.join(''),
      gap: blank.length,
      count: rows.length + blank.length,
    }));
  }

  /** Logs, code and tables are better left the way they were typed. */
  function isProse(text) {
    const sample = text.slice(0, 20000).replace(/\s/g, '');
    const symbols = sample.replace(/[\p{L}\p{M}.,;:!?'"‘’“”()_-]/gu, '').length;
    return symbols < sample.length * 0.12;
  }

  Object.assign(root, { paragraphs, isProse, columns });
})(typeof module === 'object' ? module.exports : window);
