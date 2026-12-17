import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

// The input is valid UTF-8 and every pattern names only ASCII, so the work
// is done on the raw bytes held in a latin1 string (one byte per char) and
// written back as latin1: non-ASCII bytes pass through untouched, and the
// string stays one-byte, which the regex engine scans faster. A byte >= 128
// is a non-word character for \b, exactly as the decoded character is.

// Character classes of the email pattern, as lookup tables.
const LOCAL = new Uint8Array(256); // [A-Za-z0-9._%+-]
const DOMAIN = new Uint8Array(256); // [A-Za-z0-9.-]
const LETTER = new Uint8Array(256); // [A-Za-z]
for (let c = 0; c < 256; c++) {
  const letter = (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
  const alnum = letter || (c >= 48 && c <= 57);
  if (alnum || c === 46 || c === 95 || c === 37 || c === 43 || c === 45) LOCAL[c] = 1;
  if (alnum || c === 46 || c === 45) DOMAIN[c] = 1;
  if (letter) LETTER[c] = 1;
}

// Equivalent to s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
// '[EMAIL]'), but anchored on '@' instead of trying the pattern at every
// word character (that attempt-and-backtrack is what makes the plain regex
// slow on logs). For each '@', the only possible match using it starts at
// the beginning of the LOCAL run right before it: a shorter local part would
// not be followed by '@', and an earlier start cannot cross the non-LOCAL
// character before the run. The domain part is greedy, so it ends at the
// rightmost dot in the DOMAIN run after the '@' that has a DOMAIN character
// before it and at least two letters after it, taking all those letters.
// Scanning resumes right after each match, as with replace.
function redactEmails(s) {
  const n = s.length;
  let out = null;
  let copy = 0; // s[copy..] not yet copied to out; also the resume point
  let at = s.indexOf('@');
  while (at !== -1) {
    let a = at;
    while (a > copy && LOCAL[s.charCodeAt(a - 1)]) a--;
    if (a < at) {
      let end = -1;
      for (let j = at + 1; j < n && DOMAIN[s.charCodeAt(j)]; j++) {
        if (
          s.charCodeAt(j) === 46 && // '.'
          j > at + 1 &&
          j + 2 < n &&
          LETTER[s.charCodeAt(j + 1)] &&
          LETTER[s.charCodeAt(j + 2)]
        ) {
          let e = j + 3;
          while (e < n && LETTER[s.charCodeAt(e)]) e++;
          end = e;
        }
      }
      if (end > 0) {
        if (out === null) out = [];
        out.push(s.slice(copy, a), '[EMAIL]');
        copy = end;
        at = s.indexOf('@', end);
        continue;
      }
    }
    at = s.indexOf('@', at + 1);
  }
  if (out === null) return s;
  out.push(s.slice(copy));
  return out.join('');
}

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir)[0];
const text = readFileSync(inDir + '/' + name, 'latin1');
const out = redactEmails(
  text.replace(/(?:sk_|pk_|mfk_)[A-Za-z0-9_-]{12,}/g, '[KEY]'),
).replace(/\b\d{4}[- ]?\d{4}[- ]?\d{4}[- ]?\d{4}\b/g, '[CARD]');
writeFileSync(outDir + '/' + name.replace(/\.in$/, '.out'), out, 'latin1');
