'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { detectEncoding } = require('../src/decode.js');

/** TextEncoder only writes UTF-8, so read the other encodings backwards. */
function encode(text, encoding) {
  const table = new Map();
  const decoder = new TextDecoder(encoding, { fatal: true });
  const learn = bytes => {
    try {
      const char = decoder.decode(Uint8Array.from(bytes));
      if ([...char].length === 1 && !table.has(char)) table.set(char, bytes);
    } catch {}
  };
  for (let a = 0; a < 256; a++) learn([a]);
  for (let a = 0x81; a < 256; a++) for (let b = 0x40; b < 256; b++) learn([a, b]);
  return Uint8Array.from([...text].flatMap(char => table.get(char) ?? assert.fail(`${encoding} has no ${char}`)));
}

const SAMPLES = {
  'windows-1252': [
    'Le garçon était déjà là, à côté de la fenêtre, où il lisait une lettre.',
    'Mañana el niño comerá con su mamá en el jardín; después irán al río.',
    'Die Bücher stehen schön geordnet über dem großen Tisch.',
    'He said “that’s enough” — and left.',
    'Rendez-vous à 9 h',
  ],
  'windows-1250': ['Zażółć gęślą jaźń. Książka leży na półce, a kot śpi pod łóżkiem.'],
  'windows-1254': ['Çocuklar bahçede oynuyordu, güneş batarken ağaçların altında ışık azaldı.'],
  'windows-1251': ['Все счастливые семьи похожи друг на друга, каждая несчастливая семья несчастлива по-своему.'],
  'koi8-u': ['Все счастливые семьи похожи друг на друга, каждая несчастливая семья несчастлива по-своему.'],
  'windows-1253': ['Όλοι οι άνθρωποι γεννιούνται ελεύθεροι και ίσοι στην αξιοπρέπεια και τα δικαιώματα.'],
  'windows-1255': ['כל בני האדם נולדו בני חורין ושווים בערכם ובזכויותיהם.'],
  'windows-1256': ['كان يا ما كان في قديم الزمان رجل يعيش في مدينة صغيرة قرب البحر، وكان يحب القراءة.'],
  'windows-874': ['มนุษย์ทั้งหลายเกิดมามีอิสระและเสมอภาคกันในเกียรติศักดิ์และสิทธิ'],
  'shift_jis': ['吾輩は猫である。名前はまだ無い。どこで生れたかとんと見当がつかぬ。'],
  'euc-jp': ['吾輩は猫である。名前はまだ無い。どこで生れたかとんと見当がつかぬ。'],
  'euc-kr': ['모든 인간은 태어날 때부터 자유로우며 그 존엄과 권리에 있어 동등하다.'],
  'gb18030': ['我们都是在这个城市里长大的，他说他不会忘记那时候的生活。'],
  'big5': ['我們都是在這個城市裡長大的，他說他不會忘記那時候的生活。'],
};

for (const [encoding, texts] of Object.entries(SAMPLES)) {
  test(`recognises ${encoding}`, () => {
    for (const text of texts) {
      const bytes = encode(text, encoding);
      const found = detectEncoding(bytes);
      assert.equal(new TextDecoder(found).decode(bytes), text, `took it for ${found}`);
    }
  });
}

test('recognises UTF-8 with and without a byte order mark', () => {
  const bytes = new TextEncoder().encode('Déjà vu, здравствуй, مرحبا, 你好');
  assert.equal(detectEncoding(bytes), 'utf-8');
  assert.equal(detectEncoding(Uint8Array.of(0xef, 0xbb, 0xbf, ...bytes)), 'utf-8');
  assert.equal(detectEncoding(new TextEncoder().encode('plain ASCII')), 'utf-8');
  assert.equal(detectEncoding(new Uint8Array()), 'utf-8');
});

test('stays with UTF-8 when a few bytes are damaged', () => {
  const bytes = new TextEncoder().encode('déjà vu, où ça? été, forêt, garçon');
  assert.equal(detectEncoding(Uint8Array.of(...bytes, 0xff)), 'utf-8');
});

test('recognises UTF-16 with and without a byte order mark', () => {
  const little = new Uint8Array(Buffer.from('Hello, عالم. Привет.\n', 'utf16le'));
  const big = new Uint8Array(Buffer.from(little).swap16());
  assert.equal(detectEncoding(little), 'utf-16le');
  assert.equal(detectEncoding(big), 'utf-16be');
  assert.equal(detectEncoding(Uint8Array.of(0xff, 0xfe, ...little)), 'utf-16le');
  assert.equal(detectEncoding(Uint8Array.of(0xfe, 0xff, ...big)), 'utf-16be');
});

test('turns away files that are not text', () => {
  const png = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52, 0, 0, 1, 0, 0, 0, 1, 0, 8, 6);
  assert.equal(detectEncoding(png), null);
});
