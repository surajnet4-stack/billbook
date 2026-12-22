// BillBook — a small QR Code encoder (Model 2, byte mode, error correction M).
// Pure JavaScript, no dependency and no network. It works offline in the app
// and in the built-in PDF writer.

const MAX_VERSION = 15;
const CAPACITY = [0];
for (let v = 1; v <= MAX_VERSION; v += 1) {
  let modules = (16 * v + 128) * v + 64;
  if (v >= 2) {
    const align = Math.floor(v / 7) + 2;
    modules -= (25 * align - 10) * align - 55;
    if (v >= 7) modules -= 36;
  }
  CAPACITY.push(Math.floor(modules / 8));
}

// Level M tables, indexed by version.
const ECC_PER_BLOCK = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24];
const NUM_BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10];
const ALIGN_POS = [
  [], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
  [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58],
  [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70],
];

function dataCodewords(version) {
  return CAPACITY[version] - ECC_PER_BLOCK[version] * NUM_BLOCKS[version];
}

/* --------------------------- Reed-Solomon over GF256 --------------------------- */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255];
}

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGenerator(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data, gen) {
  const rem = new Array(gen.length - 1).fill(0);
  for (const byte of data) {
    const factor = byte ^ rem[0];
    rem.shift();
    rem.push(0);
    for (let j = 0; j < gen.length - 1; j += 1) {
      rem[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return rem;
}

/* --------------------------------- Encoder ---------------------------------- */

function buildCodewords(bytes, version) {
  const total = dataCodewords(version);
  const capacityBits = total * 8;
  const bits = [];
  const append = (value, length) => {
    for (let i = length - 1; i >= 0; i -= 1) bits.push((value >>> i) & 1);
  };
  append(0x4, 4); // byte mode
  append(bytes.length, version <= 9 ? 8 : 16);
  for (const byte of bytes) append(byte, 8);
  const terminator = Math.min(4, capacityBits - bits.length);
  append(0, terminator);
  while (bits.length % 8 !== 0) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let value = 0;
    for (let j = 0; j < 8; j += 1) value = (value << 1) | bits[i + j];
    data.push(value);
  }
  let pad = 0;
  while (data.length < total) {
    data.push(pad % 2 === 0 ? 0xec : 0x11);
    pad += 1;
  }

  const blocks = NUM_BLOCKS[version];
  const eccLen = ECC_PER_BLOCK[version];
  const shortLen = Math.floor(total / blocks);
  const numLong = total % blocks;
  const gen = rsGenerator(eccLen);
  const groups = [];
  let offset = 0;
  for (let i = 0; i < blocks; i += 1) {
    const len = shortLen + (i >= blocks - numLong ? 1 : 0);
    const part = data.slice(offset, offset + len);
    offset += len;
    groups.push({ data: part, ecc: rsRemainder(part, gen) });
  }

  const result = [];
  const maxLen = shortLen + (numLong > 0 ? 1 : 0);
  for (let i = 0; i < maxLen; i += 1) {
    for (const group of groups) {
      if (i < group.data.length) result.push(group.data[i]);
    }
  }
  for (let i = 0; i < eccLen; i += 1) {
    for (const group of groups) result.push(group.ecc[i]);
  }
  return result;
}

function maskBit(mask, x, y) {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
    case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    default: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
  }
}

function penaltyScore(modules, size) {
  let score = 0;
  // Rule 1: runs of 5 or more same-colour modules in a row or column.
  const runScore = (len) => (len >= 5 ? 3 + (len - 5) : 0);
  for (let y = 0; y < size; y += 1) {
    let color = modules[y][0];
    let len = 1;
    for (let x = 1; x < size; x += 1) {
      if (modules[y][x] === color) len += 1;
      else { score += runScore(len); color = modules[y][x]; len = 1; }
    }
    score += runScore(len);
  }
  for (let x = 0; x < size; x += 1) {
    let color = modules[0][x];
    let len = 1;
    for (let y = 1; y < size; y += 1) {
      if (modules[y][x] === color) len += 1;
      else { score += runScore(len); color = modules[y][x]; len = 1; }
    }
    score += runScore(len);
  }
  // Rule 2: 2x2 blocks of the same colour.
  for (let y = 0; y < size - 1; y += 1) {
    for (let x = 0; x < size - 1; x += 1) {
      const c = modules[y][x];
      if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) score += 3;
    }
  }
  // Rule 3: finder-like pattern with 4 light modules on either side.
  const pattern = [true, false, true, true, true, false, true];
  const match = (get, start) => {
    for (let i = 0; i < 7; i += 1) if (get(start + i) !== pattern[i]) return false;
    return true;
  };
  const lightRun = (get, from, to) => {
    for (let i = from; i < to; i += 1) if (get(i)) return false;
    return true;
  };
  const scan = (len, get) => {
    for (let s = 0; s <= len - 7; s += 1) {
      if (!match(get, s)) continue;
      let hit = false;
      if (s >= 4 && lightRun(get, s - 4, s)) hit = true;
      if (s + 11 <= len && lightRun(get, s + 7, s + 11)) hit = true;
      if (hit) score += 40;
    }
  };
  for (let y = 0; y < size; y += 1) scan(size, (i) => modules[y][i]);
  for (let x = 0; x < size; x += 1) scan(size, (i) => modules[i][x]);
  // Rule 4: balance of dark and light modules.
  let dark = 0;
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) if (modules[y][x]) dark += 1;
  const percent = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(percent - 50) / 5) * 10;
  return score;
}

function buildMatrix(version, codewords) {
  const size = version * 4 + 17;
  const modules = Array.from({ length: size }, () => new Array(size).fill(false));
  const isFunction = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, dark) => {
    modules[y][x] = dark;
    isFunction[y][x] = true;
  };

  // Timing patterns.
  for (let i = 0; i < size; i += 1) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }

  // Finder patterns and separators.
  const drawFinder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        set(x, y, dist !== 2 && dist !== 4);
      }
    }
  };
  drawFinder(3, 3);
  drawFinder(size - 4, 3);
  drawFinder(3, size - 4);

  // Alignment patterns.
  const align = ALIGN_POS[version];
  for (const ay of align) {
    for (const ax of align) {
      if ((ax === 6 && ay === 6) || (ax === 6 && ay === size - 7) || (ax === size - 7 && ay === 6)) continue;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }

  // Format information (level M = 00) and dark module.
  const drawFormat = (mask) => {
    const data = mask;
    let rem = data;
    for (let i = 0; i < 10; i += 1) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    const bit = (i) => ((bits >>> i) & 1) !== 0;
    for (let i = 0; i <= 5; i += 1) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i += 1) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i += 1) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i += 1) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  drawFormat(0);

  // Version information (versions 7 and up).
  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i += 1) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (version << 12) | rem;
    for (let i = 0; i < 18; i += 1) {
      const bit = ((bits >>> i) & 1) !== 0;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b, bit);
      set(b, a, bit);
    }
  }

  // Data and error correction bits, in the two-column zigzag.
  const dataBits = [];
  for (const word of codewords) {
    for (let i = 7; i >= 0; i -= 1) dataBits.push((word >>> i) & 1);
  }
  let at = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      for (let j = 0; j < 2; j += 1) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFunction[y][x]) {
          modules[y][x] = at < dataBits.length ? dataBits[at] === 1 : false;
          if (at < dataBits.length) at += 1;
        }
      }
    }
  }

  // Pick the mask with the lowest penalty.
  const applyMask = (mask) => {
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        if (!isFunction[y][x] && maskBit(mask, x, y)) modules[y][x] = !modules[y][x];
      }
    }
  };
  let bestMask = 0;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask += 1) {
    applyMask(mask);
    const score = penaltyScore(modules, size);
    if (score < bestScore) {
      bestScore = score;
      bestMask = mask;
    }
    applyMask(mask); // undo
  }
  applyMask(bestMask);
  drawFormat(bestMask);

  return { version, size, modules, mask: bestMask };
}

/**
 * Encode text as a QR code with error correction level M.
 * Returns { version, size, modules, mask } or null if the text is too long.
 * modules[y][x] is true for a dark module (quiet zone not included).
 */
export function encodeQr(text) {
  const bytes = new TextEncoder().encode(String(text ?? ''));
  let version = 0;
  for (let v = 1; v <= MAX_VERSION; v += 1) {
    const countBits = v <= 9 ? 8 : 16;
    if (bytes.length < (1 << countBits) && 4 + countBits + bytes.length * 8 <= dataCodewords(v) * 8) {
      version = v;
      break;
    }
  }
  if (!version) return null;
  const codewords = buildCodewords(bytes, version);
  return buildMatrix(version, codewords);
}

function escapeAttr(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

/** SVG markup for a QR code, with a 4-module white quiet zone. */
export function qrSvgMarkup(qr, { label = 'QR code', dark = '#111111', light = '#ffffff', margin = 4 } = {}) {
  if (!qr) return '';
  const total = qr.size + margin * 2;
  let path = '';
  for (let y = 0; y < qr.size; y += 1) {
    let x = 0;
    while (x < qr.size) {
      if (!qr.modules[y][x]) { x += 1; continue; }
      const start = x;
      while (x < qr.size && qr.modules[y][x]) x += 1;
      path += `M${start + margin} ${y + margin}h${x - start}v1h-${x - start}z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="${escapeAttr(label)}"><rect width="${total}" height="${total}" fill="${light}"/><path d="${path}" fill="${dark}"/></svg>`;
}
