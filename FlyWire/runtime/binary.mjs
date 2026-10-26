import { readFileSync } from 'node:fs';
import { open } from 'node:fs/promises';

export function readArray(path, Type) {
  const bytes = readFileSync(path);
  if (bytes.length % Type.BYTES_PER_ELEMENT) throw Error('Misaligned binary file');
  // Reuse whole-file buffers; copy pooled buffers so .buffer exposes only this file.
  const buffer =
    bytes.byteOffset === 0 && bytes.buffer.byteLength === bytes.length
      ? bytes.buffer
      : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
  return new Type(buffer);
}

export async function readBytes(path, start, length) {
  if (
    !Number.isSafeInteger(start) ||
    start < 0 ||
    !Number.isSafeInteger(length) ||
    length < 0 ||
    !Number.isSafeInteger(start + length)
  )
    throw Error('Invalid binary range');
  const file = await open(path, 'r');
  try {
    const bytes = Buffer.alloc(length);
    let offset = 0;
    while (offset < length) {
      const { bytesRead } = await file.read(bytes, offset, length - offset, start + offset);
      if (!bytesRead) throw Error('Truncated binary file');
      offset += bytesRead;
    }
    return bytes;
  } finally {
    await file.close();
  }
}
