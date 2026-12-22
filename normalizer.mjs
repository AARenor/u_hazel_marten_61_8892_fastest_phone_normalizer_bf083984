import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const rows = [
  [1, 0, 10], [20, 1, 8, 9, 10], [27, 1, 9], [30, 0, 10],
  [31, 1, 9], [32, 1, 8, 9], [33, 1, 9], [34, 0, 9],
  [39, 0, 6, 7, 8, 9, 10, 11], [40, 1, 9], [41, 1, 9],
  [44, 1, 9, 10], [45, 0, 8], [46, 1, 7, 8, 9], [47, 0, 8],
  [48, 0, 9], [49, 1, 6, 7, 8, 9, 10, 11], [51, 1, 8, 9],
  [52, 0, 10], [55, 1, 10, 11], [56, 0, 9], [60, 1, 8, 9, 10],
  [61, 1, 9], [64, 1, 8, 9, 10], [65, 0, 8], [66, 1, 8, 9],
  [81, 1, 9, 10], [82, 1, 8, 9, 10], [84, 1, 9, 10],
  [86, 1, 10, 11], [90, 1, 10], [91, 1, 10], [92, 1, 9, 10],
  [94, 1, 9], [212, 1, 9], [234, 1, 8, 10], [254, 1, 9],
  [351, 0, 9], [353, 1, 7, 8, 9], [380, 1, 9], [420, 0, 9],
  [852, 0, 8], [886, 1, 8, 9], [966, 1, 9], [971, 1, 8, 9],
  [972, 1, 8, 9]
];

const lookup = new Int16Array(1000);
const flags = new Uint8Array(rows.length);
const lengths = new Uint16Array(rows.length);
const extensionRest = [101, 110, 115, 105, 111, 110];
for (let r = 0; r < rows.length; r++) {
  const row = rows[r];
  const code = row[0];
  lookup[code] = r + 1;
  flags[r] = code === 1 ? 3 : code === 39 ? 2 : row[1];
  let mask = 0;
  for (let j = 2; j < row.length; j++) mask |= 1 << (row[j] - 6);
  lengths[r] = mask;
}

function validExtension(b, pos, end) {
  const first = b[pos];
  if (first === 35 || first === 88 || first === 120) {
    pos++;
  } else if (first === 69 || first === 101) {
    if (pos + 3 > end || (b[pos + 1] | 32) !== 120 || (b[pos + 2] | 32) !== 116) return false;
    pos += 3;
    if (pos < end && b[pos] === 46) {
      pos++;
    } else if (pos < end && (b[pos] | 32) === 101) {
      if (pos + 6 > end) return false;
      for (let j = 0; j < 6; j++) {
        if ((b[pos + j] | 32) !== extensionRest[j]) return false;
      }
      pos += 6;
    }
  } else {
    return false;
  }
  while (pos < end && (b[pos] === 32 || b[pos] === 9)) pos++;
  let count = 0;
  while (pos < end && b[pos] >= 48 && b[pos] <= 57) {
    pos++;
    if (++count > 6) return false;
  }
  if (count === 0) return false;
  while (pos < end && (b[pos] === 32 || b[pos] === 9)) pos++;
  return pos === end;
}

function normalizeLine(b, start, end, digits, out, pos) {
  let count = 0;
  let plus = false;
  let tail = -1;
  for (let i = start; i < end; i++) {
    const c = b[i];
    if (c >= 48 && c <= 57) {
      digits[count++] = c - 48;
    } else if (c === 43) {
      if (plus || count !== 0) return -1;
      plus = true;
    } else if (c === 32 || c === 9 || c === 45 || c === 46 || c === 47 || c === 40 || c === 41) {
      continue;
    } else if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 35) {
      tail = i;
      break;
    } else {
      return -1;
    }
  }
  if (tail !== -1 && !validExtension(b, tail, end)) return -1;
  if (count === 0) return -1;

  let first = 0;
  if (!plus) {
    if (digits[0] === 0) {
      if (count > 1 && digits[1] === 0) {
        first = 2;
      } else if (count > 2 && digits[1] === 1 && digits[2] === 1) {
        first = 3;
      } else {
        return -1;
      }
    } else if (count === 10 && digits[0] >= 2) {
      out[pos++] = 43;
      out[pos++] = 49;
      for (let i = 0; i < count; i++) out[pos++] = digits[i] + 48;
      out[pos++] = 10;
      return pos;
    }
  }
  if (first >= count) return -1;

  const available = count - first;
  const leadingCodeDigit = digits[first];
  let row = 0;
  let codeLength = 0;
  if (available >= 2) {
    const pair = leadingCodeDigit * 10 + digits[first + 1];
    if (pair >= 10) {
      row = lookup[pair];
      if (row !== 0) {
        codeLength = 2;
      } else if (available >= 3) {
        row = lookup[pair * 10 + digits[first + 2]];
        if (row !== 0) codeLength = 3;
      }
    }
  }
  if (row === 0) {
    row = lookup[leadingCodeDigit];
    if (row !== 0) codeLength = 1;
  }
  if (row === 0) return -1;
  row--;

  let national = first + codeLength;
  if (flags[row] === 1 && national < count && digits[national] === 0) national++;
  const nationalLength = count - national;
  if (nationalLength < 6 || nationalLength > 11 || (lengths[row] & (1 << (nationalLength - 6))) === 0) return -1;
  const leading = digits[national];
  if (flags[row] === 3) {
    if (leading < 2 || leading > 9) return -1;
  } else if (flags[row] !== 2 && leading === 0) {
    return -1;
  }

  out[pos++] = 43;
  for (let i = first; i < first + codeLength; i++) out[pos++] = digits[i] + 48;
  for (let i = national; i < count; i++) out[pos++] = digits[i] + 48;
  out[pos++] = 10;
  return pos;
}

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inputDir)[0];
const input = readFileSync(inputDir + '/' + name);
let output = Buffer.allocUnsafe(input.length + 17);
const invalid = Buffer.from('INVALID\n');
const digits = new Uint8Array(64);
let inputPos = 0;
let outputPos = 0;
while (inputPos < input.length) {
  let lf = input.indexOf(10, inputPos);
  let next;
  if (lf === -1) {
    lf = input.length;
    next = lf;
  } else {
    next = lf + 1;
  }
  let lineEnd = lf;
  if (lineEnd > inputPos && input[lineEnd - 1] === 13) lineEnd--;
  if (outputPos + 17 > output.length) {
    const larger = Buffer.allocUnsafe(output.length * 2);
    output.copy(larger, 0, 0, outputPos);
    output = larger;
  }
  const result = normalizeLine(input, inputPos, lineEnd, digits, output, outputPos);
  if (result === -1) {
    output.set(invalid, outputPos);
    outputPos += 8;
  } else {
    outputPos = result;
  }
  inputPos = next;
}
writeFileSync(outputDir + '/' + name.slice(0, -2) + 'out', output.subarray(0, outputPos));
