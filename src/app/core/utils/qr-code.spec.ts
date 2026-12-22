import { describe, expect, it } from 'vitest';
import { encodeQr, formatBits, qrPath, reedSolomon, versionBits } from './qr-code';

/**
 * Reads a code back, written separately from the encoder: which cells are
 * data, the zigzag order, the format bits and the block layout. Versions 1-6.
 */
function decode(modules: boolean[][]): { text: string; mask: number; blocksCheck: boolean } {
  const size = modules.length;
  const version = (size - 17) / 4;
  expect(version).toBeLessThanOrEqual(6);

  // Format bits, top-left copy: (8,0..5), (8,7), (8,8), (7,8), then (5..0, 8).
  const cells: [number, number][] = [
    [8, 0],
    [8, 1],
    [8, 2],
    [8, 3],
    [8, 4],
    [8, 5],
    [8, 7],
    [8, 8],
    [7, 8],
    [5, 8],
    [4, 8],
    [3, 8],
    [2, 8],
    [1, 8],
    [0, 8],
  ];
  let format = 0;
  cells.forEach(([x, y], i) => (format |= (modules[y][x] ? 1 : 0) << i));
  // The second copy agrees.
  let second = 0;
  for (let i = 0; i < 8; i++) second |= (modules[8][size - 1 - i] ? 1 : 0) << i;
  for (let i = 8; i < 15; i++) second |= (modules[size - 15 + i][8] ? 1 : 0) << i;
  expect(second).toBe(format);
  const plain = format ^ 0x5412;
  expect(plain >>> 13).toBe(0); // level M
  const mask = (plain >>> 10) & 7;

  const isData = (x: number, y: number): boolean => {
    if (x === 6 || y === 6) return false;
    if (x <= 8 && y <= 8) return false;
    if (x >= size - 8 && y <= 8) return false;
    if (x <= 8 && y >= size - 8) return false;
    if (version >= 2) {
      const a = size - 7;
      if (Math.abs(x - a) <= 2 && Math.abs(y - a) <= 2) return false;
    }
    return true;
  };
  const flip = [
    (x: number, y: number) => (x + y) % 2 === 0,
    (_x: number, y: number) => y % 2 === 0,
    (x: number) => x % 3 === 0,
    (x: number, y: number) => (x + y) % 3 === 0,
    (x: number, y: number) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
    (x: number, y: number) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x: number, y: number) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
    (x: number, y: number) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ][mask];

  const bits: number[] = [];
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    const rows = [...Array(size).keys()];
    if (upward) rows.reverse();
    for (const y of rows) {
      for (const x of [col, col - 1]) {
        if (isData(x, y)) bits.push(modules[y][x] !== flip(x, y) ? 1 : 0);
      }
    }
    upward = !upward;
  }
  const codewords: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    codewords.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  }

  // Level M block layout for versions 1-6: [blocks, data codewords per block, ecc per block].
  const layout = [[], [1, 16, 10], [1, 28, 16], [1, 44, 26], [2, 32, 18], [2, 43, 24], [4, 27, 16]][
    version
  ];
  const [blocks, dataLen, eccLen] = layout;
  const data: number[][] = Array.from({ length: blocks }, () => []);
  const ecc: number[][] = Array.from({ length: blocks }, () => []);
  let k = 0;
  for (let i = 0; i < dataLen; i++) for (let b = 0; b < blocks; b++) data[b].push(codewords[k++]);
  for (let i = 0; i < eccLen; i++) for (let b = 0; b < blocks; b++) ecc[b].push(codewords[k++]);
  const blocksCheck = data.every((d, b) => reedSolomon(d, eccLen).join() === ecc[b].join());

  const stream = data.flat();
  expect(stream[0] >>> 4).toBe(0b0100); // byte mode
  const count = ((stream[0] & 15) << 4) | (stream[1] >>> 4);
  const bytes: number[] = [];
  for (let i = 0; i < count; i++) {
    bytes.push(((stream[1 + i] & 15) << 4) | (stream[2 + i] >>> 4));
  }
  return { text: new TextDecoder().decode(new Uint8Array(bytes)), mask, blocksCheck };
}

describe('QR code', () => {
  it('makes the published error correction for "HELLO WORLD" at 1-M', () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    expect(reedSolomon(data, 10)).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });

  it('writes the published format and version bits', () => {
    expect(formatBits(0).toString(2)).toBe('101010000010010');
    expect(formatBits(5).toString(2)).toBe('100000011001110');
    expect(formatBits(7).toString(2)).toBe('100101010100000');
    expect(versionBits(7).toString(2).padStart(18, '0')).toBe('000111110010010100');
  });

  it.each([
    ['1234', 21],
    ['https://mv.inite.tech/check-in#482913', 29],
    ['https://mv-next.inite.tech/check-in#482913', 29],
    ['A link long enough to need two error correction blocks: ' + 'x'.repeat(10), 37],
  ])('reads back what it wrote: %s', (text, size) => {
    const code = encodeQr(text);
    expect(code.size).toBe(size);
    const read = decode(code.modules);
    expect(read.text).toBe(text);
    expect(read.blocksCheck).toBe(true);
  });

  it('has its three finders and the dark module', () => {
    const { size, modules } = encodeQr('check-in');
    for (const [x, y] of [
      [0, 0],
      [size - 7, 0],
      [0, size - 7],
    ]) {
      expect(modules[y][x]).toBe(true);
      expect(modules[y + 1][x + 1]).toBe(false);
      expect(modules[y + 3][x + 3]).toBe(true);
    }
    expect(modules[size - 8][8]).toBe(true);
  });

  it('refuses text too long for version 10', () => {
    expect(() => encodeQr('x'.repeat(300))).toThrow(RangeError);
  });

  it('draws one square per dark module', () => {
    const code = encodeQr('1');
    const dark = code.modules.flat().filter(Boolean).length;
    expect(qrPath(code).split('M').length - 1).toBe(dark);
  });
});
