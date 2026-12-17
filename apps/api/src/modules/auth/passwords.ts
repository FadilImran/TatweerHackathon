import { randomBytes, scrypt as derive, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(derive);
const keyBytes = 64;

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const key = (await scrypt(password, salt, keyBytes)) as Buffer;
  return salt + ':' + key.toString('hex');
}

export async function verifyPassword(password: string, stored?: string) {
  // Always perform the derivation, including for unknown usernames.
  const [salt, hex] = stored?.split(':') ?? ['0'.repeat(32), '0'.repeat(keyBytes * 2)];
  const expected = Buffer.from(hex, 'hex');
  const actual = (await scrypt(password, salt, keyBytes)) as Buffer;
  return expected.length === actual.length && timingSafeEqual(expected, actual) && stored !== undefined;
}
