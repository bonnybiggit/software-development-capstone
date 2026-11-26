// QR Model 2, version 6-L, byte mode, mask 0. This fixed configuration fits ticket tokens.
const size = 41;
const dataPerBlock = 68;
const parityPerBlock = 18;

function multiply(x, y) {
  let value = 0;
  for (let bit = 7; bit >= 0; bit -= 1) {
    value = (value << 1) ^ ((value >>> 7) * 0x11d);
    value ^= ((y >>> bit) & 1) * x;
  }
  return value;
}

function parity(data) {
  const divisor = new Uint8Array(parityPerBlock);
  divisor[parityPerBlock - 1] = 1;
  let root = 1;
  for (let i = 0; i < parityPerBlock; i += 1) {
    for (let j = 0; j < parityPerBlock; j += 1) {
      divisor[j] = multiply(divisor[j], root) ^ (divisor[j + 1] ?? 0);
    }
    root = multiply(root, 2);
  }
  const result = new Uint8Array(parityPerBlock);
  for (const byte of data) {
    const factor = byte ^ result[0];
    result.copyWithin(0, 1);
    result[parityPerBlock - 1] = 0;
    for (let i = 0; i < parityPerBlock; i += 1) result[i] ^= multiply(divisor[i], factor);
  }
  return result;
}

function codewords(text) {
  const input = new TextEncoder().encode(text);
  if (input.length > 134) throw new RangeError('Ticket code exceeds QR capacity');
  const bits = [];
  const append = (value, count) => {
    for (let i = count - 1; i >= 0; i -= 1) bits.push((value >>> i) & 1);
  };
  append(4, 4);
  append(input.length, 8);
  for (const byte of input) append(byte, 8);
  append(0, 4);
  const bytes = [];
  for (let i = 0; i < bits.length; i += 8) {
    bytes.push(bits.slice(i, i + 8).reduce((value, bit) => (value << 1) | bit, 0));
  }
  for (let pad = 0; bytes.length < 2 * dataPerBlock; pad += 1) bytes.push(pad % 2 ? 0x11 : 0xec);

  const first = bytes.slice(0, dataPerBlock);
  const second = bytes.slice(dataPerBlock);
  const firstParity = parity(first);
  const secondParity = parity(second);
  const result = [];
  for (let i = 0; i < dataPerBlock; i += 1) result.push(first[i], second[i]);
  for (let i = 0; i < parityPerBlock; i += 1) result.push(firstParity[i], secondParity[i]);
  return result;
}

function template() {
  const cells = Array.from({ length: size }, () => Array(size).fill(null));
  const mark = (x, y, dark) => {
    if (x >= 0 && y >= 0 && x < size && y < size) cells[y][x] = dark;
  };
  for (let i = 0; i < size; i += 1) {
    mark(6, i, i % 2 === 0);
    mark(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let y = -4; y <= 4; y += 1) {
      for (let x = -4; x <= 4; x += 1) {
        const distance = Math.max(Math.abs(x), Math.abs(y));
        mark(cx + x, cy + y, distance !== 2 && distance !== 4);
      }
    }
  }
  for (let y = -2; y <= 2; y += 1) {
    for (let x = -2; x <= 2; x += 1) mark(34 + x, 34 + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  }

  const format = (bit) => Boolean((0x77c4 >>> bit) & 1);
  for (let i = 0; i < 6; i += 1) mark(8, i, format(i));
  mark(8, 7, format(6));
  mark(8, 8, format(7));
  mark(7, 8, format(8));
  for (let i = 9; i < 15; i += 1) mark(14 - i, 8, format(i));
  for (let i = 0; i < 8; i += 1) mark(size - 1 - i, 8, format(i));
  for (let i = 8; i < 15; i += 1) mark(8, size - 15 + i, format(i));
  mark(8, size - 8, true);

  return cells;
}

function* dataCells(cells) {
  let up = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let row = 0; row < size; row += 1) {
      const y = up ? size - 1 - row : row;
      for (let x = right; x >= right - 1; x -= 1) {
        if (cells[y][x] !== null) continue;
        yield [x, y];
      }
    }
    up = !up;
  }
}

export function encodeQr(text) {
  const words = codewords(text);
  const cells = template();
  let bit = 0;
  for (const [x, y] of dataCells(cells)) {
    const value = ((words[bit >>> 3] ?? 0) >>> (7 - (bit & 7))) & 1;
    cells[y][x] = Boolean(value ^ ((x + y) % 2 === 0));
    bit += 1;
  }
  return cells;
}

// Fallback for the app's own straight-on ticket PNGs when native scanning is unavailable.
export function readTicketImage({ data, width, height }) {
  const dark = (x, y) => {
    const i = 4 * (y * width + x);
    return data[i + 3] > 127 && data[i] + data[i + 1] + data[i + 2] < 384;
  };
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!dark(x, y)) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  const stepX = (right - left + 1) / size;
  const stepY = (bottom - top + 1) / size;
  if (stepX < 1 || stepY < 1 || Math.abs(stepX / stepY - 1) > 0.1) return null;
  const cell = (x, y) => dark(Math.floor(left + (x + 0.5) * stepX), Math.floor(top + (y + 0.5) * stepY));
  const fixed = template();
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (fixed[y][x] !== null && fixed[y][x] !== cell(x, y)) return null;
    }
  }
  const words = new Uint8Array(dataPerBlock * 2);
  let bit = 0;
  for (const [x, y] of dataCells(fixed)) {
    if (bit === 8 * words.length) break;
    words[bit >>> 3] = (words[bit >>> 3] << 1) | (cell(x, y) ^ ((x + y) % 2 === 0));
    bit += 1;
  }
  const bytes = new Uint8Array(words.length);
  for (let i = 0; i < dataPerBlock; i += 1) {
    bytes[i] = words[i * 2];
    bytes[i + dataPerBlock] = words[i * 2 + 1];
  }
  const length = ((bytes[0] & 0x0f) << 4) | (bytes[1] >>> 4);
  if ((bytes[0] >>> 4) !== 4 || length < 1 || length > 134) return null;
  const input = Uint8Array.from({ length }, (_, i) => ((bytes[i + 1] & 0x0f) << 4) | (bytes[i + 2] >>> 4));
  return new TextDecoder().decode(input);
}

export function drawQr(canvas, text) {
  const cells = encodeQr(text);
  const scale = 5;
  const border = 4;
  canvas.width = canvas.height = (size + 2 * border) * scale;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#000';
  cells.forEach((row, y) => row.forEach((dark, x) => {
    if (dark) context.fillRect((x + border) * scale, (y + border) * scale, scale, scale);
  }));
}
