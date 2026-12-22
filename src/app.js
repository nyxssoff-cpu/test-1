(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const root = document.documentElement;
  const page = $('page');
  const position = $('position');
  const settings = $('settings');
  const welcome = $('welcome').textContent;

  const LINES_PER_SECTION = 120;
  const WIDEST_SHEET = 132; // columns; anything wider wraps at the window instead

  let doc = null; // the open file: { key, name, bytes }, or null for the welcome page
  let total = 0; // lines in the text
  let line = 0; // the line being read, with a fraction for how far into it
  let dragging = false;

  // --- What the reader remembers ---------------------------------------------
  // A browser can refuse storage. Reading still works then, it just forgets.

  const memory = {
    get(key) {
      try { return JSON.parse(localStorage.getItem(key)) ?? {}; } catch { return {}; }
    },
    set(key, changes) {
      try { localStorage.setItem(key, JSON.stringify({ ...memory.get(key), ...changes })); } catch {}
    },
  };

  /** Keeps the open file itself, so it is still here after the tab is closed. */
  function shelf(mode, act) {
    return new Promise((resolve, reject) => {
      const opening = indexedDB.open('txt-reader', 1);
      opening.onupgradeneeded = () => opening.result.createObjectStore('files');
      opening.onerror = () => reject(opening.error);
      opening.onsuccess = () => {
        const request = act(opening.result.transaction('files', mode).objectStore('files'));
        request.onsuccess = () => { resolve(request.result); opening.result.close(); };
        request.onerror = () => reject(request.error);
      };
    });
  }

  // --- Putting text on the page ----------------------------------------------
  // The page holds the text exactly as it is in the file. "Reflowed" and "As
  // typed" are two ways of styling the same elements, so switching is instant.

  function element(tag, text, className) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    return el;
  }

  function lineElement({ text, first, rest, apart }) {
    const el = element('span', '', apart ? 'apart' : '');
    // A break after a hyphen joins up without a space: "well-" + "known".
    text.split(/(?<=\S-)(\n[ \t]*)(?=\S)/).forEach((part, i) => el.append(i % 2 ? element('i', part) : part));
    if (rest) el.style.setProperty('--rest', rest);
    if (first !== rest) el.style.setProperty('--hang', first - rest);
    return el;
  }

  function render(text) {
    const sections = [];
    let section = null, count = 0, at = 0;
    for (const paragraph of paragraphs(text)) {
      if (!section || count >= LINES_PER_SECTION) {
        section = element('section');
        section.line = at;
        section.style.setProperty('--from', at % 6);
        sections.push(section);
        count = 0;
      }
      const p = element('p', '', paragraph.table ? 'table' : '');
      p.dir = 'auto';
      p.line = at;
      p.count = paragraph.count;
      p.style.setProperty('--gap', Math.min(paragraph.gap, 4));
      p.append(...paragraph.lines.map(lineElement));
      if (paragraph.blank) p.append(element('i', paragraph.blank));
      section.append(p);
      at += paragraph.count;
      count += paragraph.count;
      section.style.setProperty('--lines', count);
    }
    const empty = !text.trim();
    if (empty) sections.splice(0, Infinity, element('p', 'This file is empty.'));
    total = empty ? 0 : at;

    const widest = text.split('\n').reduce((most, l) => Math.max(most, l.length < 1000 ? columns(l) : l.length), 0);
    page.classList.toggle('wide', widest > WIDEST_SHEET);
    page.style.setProperty('--columns', Math.max(40, Math.min(widest, WIDEST_SHEET)));
    page.replaceChildren(...sections);
  }

  function show({ name, text, encoding, layout, at }) {
    text = text.replace(/\r\n?/g, '\n').replace(/\f/g, '');
    render(text);
    $('name').textContent = name;
    $('encoding').value = encoding;
    $('encoding').disabled = $('close').hidden = !doc;
    document.title = doc ? `${name} · txt reader` : 'txt reader';
    page.lang = doc ? '' : 'en';
    setLayout(layout ?? (isProse(text) ? 'flow' : 'typed'));
    goTo(at ?? 0);
    update();
  }

  function setLayout(layout) {
    page.classList.toggle('flow', layout === 'flow');
    page.classList.toggle('typed', layout === 'typed');
    document.body.classList.toggle('desk', layout === 'typed');
    settings.querySelector(`[name=layout][value=${layout}]`).checked = true;
  }

  // --- Opening files -----------------------------------------------------------

  function open(name, bytes) {
    const key = `file:${name}:${bytes.length}`;
    const known = memory.get(key);
    const encoding = known.encoding ?? detectEncoding(bytes);
    if (!encoding) return notify(`${name} is not a text file, so there is nothing to read in it.`);
    save();
    doc = { key, name, bytes };
    show({ name, text: new TextDecoder(encoding).decode(bytes), encoding, layout: known.layout, at: known.line });
    $('notice').hidden = true;
    return true;
  }

  async function read(file) {
    let bytes;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch {
      return notify(`${file.name} could not be read. If it is a folder, open a file inside it.`);
    }
    if (open(file.name, bytes)) shelf('readwrite', s => s.put({ name: file.name, bytes }, 'open')).catch(() => {});
  }

  function close() {
    if (doc) shelf('readwrite', s => s.delete('open')).catch(() => {});
    doc = null;
    show({ name: 'welcome.txt', text: welcome, encoding: 'utf-8' });
  }

  let noticeTimer;
  function notify(message) {
    $('notice').textContent = message;
    $('notice').hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { $('notice').hidden = true; }, 8000);
  }

  // --- Keeping your place --------------------------------------------------------
  // The place is a line of the file, not a scroll offset, so it survives a change
  // of layout, text size, window or encoding. It is read where a finger would be:
  // at the top of the window at the start, and sliding to the bottom by the end.

  const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
  const windowHeight = () => innerHeight - $('bar').offsetHeight;

  /** The last element in order that passes the test, or the first one. */
  function lastWhere(list, test) {
    let low = 0, high = list.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (test(list[middle])) low = middle; else high = middle - 1;
    }
    return list[low];
  }

  function place() {
    const room = root.scrollHeight - innerHeight;
    if (room <= 0 || !total) return total;
    const y = clamp(scrollY / room, 0, 1) * windowHeight();
    const above = el => el.getBoundingClientRect().top <= y;
    const p = lastWhere(lastWhere(page.children, above).children, above);
    const { top, height } = p.getBoundingClientRect();
    return p.line + p.count * clamp((y - top) / (height || 1), 0, 1);
  }

  function goTo(target) {
    line = target;
    const aim = () => {
      if (target <= 0 || !total) return scrollTo(0, 0);
      const before = el => el.line <= target;
      const p = lastWhere(lastWhere(page.children, before).children, before);
      const { top, height } = p.getBoundingClientRect();
      scrollTo(0, scrollY + top + height * (target - p.line) / p.count - windowHeight() * target / total);
    };
    aim();
    // Sections that were never on screen only have an estimated height. Showing
    // them corrects it, so aim again once that has happened.
    requestAnimationFrame(() => { aim(); requestAnimationFrame(aim); });
  }

  function keepPlace(change) {
    const target = place();
    change();
    goTo(target);
  }

  function update() {
    line = place();
    const share = total ? clamp(line / total, 0, 1) : 1;
    const percent = `${Math.round(share * 100)}%`;
    $('percent').textContent = percent;
    if (!dragging) position.value = share;
    position.style.setProperty('--at', percent);
    position.setAttribute('aria-valuetext', percent);
  }

  function save() {
    if (doc) memory.set(doc.key, { line });
  }

  let frame = 0, saveTimer;
  addEventListener('scroll', () => {
    frame ||= requestAnimationFrame(() => { frame = 0; update(); });
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 300);
  }, { passive: true });
  addEventListener('pagehide', save);

  let width = innerWidth;
  addEventListener('resize', () => {
    if (innerWidth === width) return; // a phone hiding its address bar
    width = innerWidth;
    goTo(line);
  });

  // --- Controls ----------------------------------------------------------------

  $('open').addEventListener('click', () => $('file').click());
  $('file').addEventListener('change', event => {
    const [file] = event.target.files;
    if (file) read(file);
    event.target.value = '';
  });
  addEventListener('keydown', event => {
    if (event.key.toLowerCase() === 'o' && (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      $('file').click();
    }
  });

  const hasFile = event => event.dataTransfer?.types.includes('Files');
  const dropping = on => document.body.classList.toggle('dropping', on);
  addEventListener('dragover', event => { if (hasFile(event)) { event.preventDefault(); dropping(true); } });
  addEventListener('dragleave', event => { if (!event.relatedTarget) dropping(false); });
  addEventListener('drop', event => {
    if (!hasFile(event)) return;
    event.preventDefault();
    dropping(false);
    if (event.dataTransfer.files[0]) read(event.dataTransfer.files[0]);
  });

  position.addEventListener('input', () => { dragging = true; goTo(position.value * total); });
  position.addEventListener('change', () => { dragging = false; });

  $('close').addEventListener('click', () => { settings.hidePopover(); close(); });

  let size = memory.get('settings').size ?? 19;
  function setSize(next) {
    size = clamp(next, 13, 35);
    root.style.setProperty('--size', `${size}px`);
    settings.querySelector('[data-step="-2"]').disabled = size <= 13;
    settings.querySelector('[data-step="2"]').disabled = size >= 35;
  }

  settings.addEventListener('click', event => {
    const step = Number(event.target.dataset?.step);
    if (!step) return;
    keepPlace(() => setSize(size + step));
    memory.set('settings', { size });
  });

  function setPaper(paper) {
    root.dataset.paper = paper;
    document.querySelector('meta[name=theme-color]').content = getComputedStyle(root).getPropertyValue('--paper').trim();
  }

  settings.addEventListener('change', event => {
    const { name, id, value } = event.target;
    if (name === 'layout') {
      keepPlace(() => setLayout(value));
      if (doc) memory.set(doc.key, { layout: value });
    } else if (name === 'paper') {
      setPaper(value);
      memory.set('settings', { paper: value });
    } else if (id === 'encoding') {
      const layout = settings.querySelector('[name=layout]:checked').value;
      memory.set(doc.key, { encoding: value });
      show({ name: doc.name, text: new TextDecoder(value).decode(doc.bytes), encoding: value, layout, at: place() });
    }
  });

  // --- Start -------------------------------------------------------------------

  history.scrollRestoration = 'manual';
  setSize(size);
  setPaper(root.dataset.paper);
  settings.querySelector(`[name=paper][value=${root.dataset.paper}]`).checked = true;

  close();
  shelf('readonly', s => s.get('open'))
    .then(kept => { if (kept && !doc) open(kept.name, kept.bytes); })
    .catch(() => {});
  document.fonts.ready.then(() => goTo(line)); // the real typeface changes where lines fall
})();
