/*
 * Works out how a text file was encoded.
 *
 * The file itself does not say. A byte order mark settles it, zero bytes point
 * to UTF-16, and UTF-8 has a structure that other encodings almost never match
 * by accident. Anything else is decoded with each encoding listed here, and the
 * result that looks most like real writing wins.
 */
(function (root) {
  'use strict';

  // Languages written in the Latin alphabet, and the accented letters they use.
  const LATIN = [
    ['windows-1252', 'éèàêçôîùûâœëï'], // French
    ['windows-1252', 'áéíóúñü'], // Spanish
    ['windows-1252', 'ãáéçíóêõâúàô'], // Portuguese
    ['windows-1252', 'àèéíòóúïüç'], // Catalan
    ['windows-1252', 'äöüß'], // German
    ['windows-1252', 'àèéìòù'], // Italian
    ['windows-1252', 'åäöé'], // Swedish, Finnish
    ['windows-1252', 'æøåé'], // Danish, Norwegian
    ['windows-1252', 'ðáíæþöóéúý'], // Icelandic
    ['windows-1250 iso-8859-2', 'ąćęłńóśźż'], // Polish
    ['windows-1250 iso-8859-2', 'áčďéěíňóřšťúůýžľĺôŕä'], // Czech, Slovak
    ['windows-1250 iso-8859-2', 'áéíóöőúüű'], // Hungarian
    ['windows-1250 iso-8859-2', 'ăâîşţ'], // Romanian
    ['windows-1250 iso-8859-2', 'čćđšž'], // Croatian, Slovene
    ['windows-1254', 'çğıöşüâîİ'], // Turkish
    ['windows-1257', 'ąčęėįšųūž'], // Lithuanian
    ['windows-1257', 'āčēģīķļņšūž'], // Latvian
    ['windows-1257', 'äõöüšž'], // Estonian
  ];

  // Other scripts: the most frequent characters, and roughly what share of an
  // ordinary text they make up.
  const OTHER = [
    ['windows-1251 koi8-u ibm866', 'оеаинтсрвлкмдпуіј', 0.75], // Cyrillic
    ['windows-1256 iso-8859-6', 'اليومنرتبةعدهسفكقأ', 0.8], // Arabic
    ['windows-1255', 'יוהלארתשבמםנ', 0.7], // Hebrew
    ['windows-1253', 'αοιετνσηυρπςκμλάέήίόώύ', 0.85], // Greek
    ['windows-874', 'านรอกเง่มยวล้ดทสัีต', 0.7], // Thai
    ['euc-kr', '이다는의에을를가은하고지기사로도한인어리자대', 0.3], // Korean
    ['shift_jis euc-jp', 'のにはをがでとてたしいるれなっかりこすあらもきさまンスル', 0.4], // Japanese
    ['gb18030', '的一是在不了有和人这中大为上个国我以要他时来用们生到作地于出就分对成会可主发年动同工也能下过子说产种面而方后多定行学法所民得经', 0.35], // Simplified Chinese
    ['big5', '的一是在不了有和人這中大為上個國我以要他時來用們生到作地於出就分對成會可主發年動同工也能下過子說產種面而方後多定行學法所民得經', 0.35], // Traditional Chinese
  ];

  const CANDIDATES = [
    // An accented letter sits next to an ordinary one, or alone like "à".
    ...LATIN.map(([encodings, letters]) => [encodings, 1, new RegExp(
      `(?<=[a-z])[${letters}]+|[${letters}]+(?=[a-z])|(?<![^\\0-\\x7f])[${letters}](?![^\\0-\\x7f])`, 'gi')]),
    // Letters of another script do not touch a-z.
    ...OTHER.map(([encodings, letters, share]) => [encodings, share, new RegExp(
      `(?<![A-Za-z])[${letters}](?![A-Za-z])`, 'g')]),
  ].flatMap(([encodings, share, pattern]) =>
    encodings.split(' ').map(encoding => ({ encoding, share, pattern })));

  // Punctuation that turns up in any language and so says nothing.
  const NEUTRAL = /[\0-\x7f\u00a0«»“”„‘’‚‹›…–—•·°§©®™€£¥¡¿ªº\u200b-\u200f\ufeff、。，：；！？（）「」『』《》]/g;

  function guess(sample) {
    const decoded = {};
    let best = { encoding: 'windows-1252', score: 0 };
    for (const { encoding, share, pattern } of CANDIDATES) {
      const text = decoded[encoding] ??= new TextDecoder(encoding).decode(sample, { stream: true });
      const letters = text.replace(NEUTRAL, '').length;
      const familiar = (text.match(pattern) ?? []).join('').length / share;
      const score = (Math.min(letters, familiar) + 1) / (letters + 1);
      if (score > best.score) best = { encoding, score };
    }
    return best.encoding;
  }

  /** Text has next to no control characters, apart from tabs, breaks and escapes. */
  function isReadable(bytes, encoding) {
    const text = new TextDecoder(encoding).decode(bytes, { stream: true });
    const junk = text.match(/[\0-\x07\x0e-\x19\x1c-\x1f\ufffd]/g) ?? [];
    return junk.length <= text.length / 50;
  }

  /** Returns the name of the encoding, or null if the bytes are not text. */
  function detectEncoding(bytes) {
    if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return 'utf-8';
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le';
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16be';

    // Only UTF-16 text has zero bytes, and there they fall on one side of each pair.
    const head = bytes.subarray(0, 65536);
    const zeros = [0, 0];
    head.forEach((byte, i) => { if (byte === 0) zeros[i % 2]++; });
    const [few, many] = [...zeros].sort((a, b) => a - b);
    const utf16 = zeros[1] > zeros[0] ? 'utf-16le' : 'utf-16be';
    if (many > head.length / 100 && many > few * 10 && isReadable(head, utf16)) return utf16;
    if (!isReadable(head, 'windows-1252')) return null;

    const first = bytes.findIndex(byte => byte > 127);
    if (first < 0) return 'utf-8';
    const sample = bytes.subarray(Math.max(0, first - 32), first + 16384);

    // A damaged character or two should not rule UTF-8 out.
    const text = new TextDecoder().decode(sample, { stream: true });
    const broken = (text.match(/\ufffd/g) ?? []).length;
    const intact = (text.match(/[^\0-\x7f\ufffd]/g) ?? []).length;
    return intact > broken * 4 ? 'utf-8' : guess(sample);
  }

  root.detectEncoding = detectEncoding;
})(typeof module === 'object' ? module.exports : window);
