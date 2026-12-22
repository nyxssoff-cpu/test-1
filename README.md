# txt reader

A small open source reader for plain text files. It runs in your browser, works
offline, and never uploads what you read.

| Reflowed | As typed |
| --- | --- |
| ![The welcome text set as a book page](docs/reflowed.png) | ![The same text on banded printer paper](docs/as-typed.png) |

## Use it

Download the repository (**Code**, then **Download ZIP**), unpack it and open
`index.html`. There is nothing to install or build. Choose **Open file**, or drop
a file on the page.

It needs a browser updated since mid-2024.

## What it does

- **Opens old files properly.** It recognises 21 encodings, among them UTF-8,
  UTF-16 and the older Arabic, Cyrillic, Greek, Hebrew, Western and East Asian
  ones. If it guesses wrong, pick another in Settings.
- **Fits the text to your screen.** Lines that were broken at 70-odd characters
  are joined back into paragraphs. Poems, lists and tables keep their lines. "As
  typed" shows the file exactly as it is.
- **Keeps your place.** The last file opens where you stopped. It is stored in
  your browser only, and "Close this file" removes it.
- **Reads right to left** when the text does.
- **Handles long files.** A 60,000-line log opens in well under a second.

## What is in here

| Path | What it is |
| --- | --- |
| `index.html` | The page, including the welcome text |
| `src/decode.js` | Works out the encoding |
| `src/layout.js` | Tells wrapped lines from the ones the author meant |
| `src/app.js` | Opening files, the controls, keeping your place |
| `src/style.css` | The two layouts and three papers |
| `fonts/` | Literata and IBM Plex Mono |
| `test/` | Run with `node --test`; there are no dependencies |

## Put it online

It is a static page, so any web host will do. On GitHub, go to **Settings**,
**Pages**, and deploy the `main` branch from the root folder.

## Licence

[MIT](LICENSE). The fonts are under the SIL Open Font License; their licences are
in `fonts/`.
