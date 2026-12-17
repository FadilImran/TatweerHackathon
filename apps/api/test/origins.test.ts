import { expect, test } from 'vitest';
import { allowedOrigins } from '../src/app';

test('local development accepts every loopback name for the web origin', () => {
  const dev = allowedOrigins('http://localhost:5173', 'development');
  expect([...dev].sort()).toEqual(['http://127.0.0.1:5173', 'http://[::1]:5173', 'http://localhost:5173']);
  expect(dev.has('http://localhost:5174')).toBe(false);
  expect(dev.has('http://evil.example:5173')).toBe(false);
});

test('production and non-loopback origins stay exact', () => {
  expect([...allowedOrigins('http://localhost:5173', 'production')]).toEqual(['http://localhost:5173']);
  expect([...allowedOrigins('https://riwaq.example', 'development')]).toEqual(['https://riwaq.example']);
});
