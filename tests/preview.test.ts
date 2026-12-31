import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const html = readFileSync('index.html', 'utf8');
const tag = (name: string) => html.match(new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)" />`))?.[1];
const PAGE = 'https://faltiy.github.io/solar-system-sandbox/';

/** Width and height from the frame header of a JPEG file. */
function jpegSize(file: string): [number, number] {
  const data = readFileSync(file);
  for (let at = 2; at < data.length; at += 2 + data.readUInt16BE(at + 2)) {
    const marker = data[at + 1];
    if (marker >= 0xc0 && marker <= 0xc2) return [data.readUInt16BE(at + 7), data.readUInt16BE(at + 5)];
  }
  throw new Error('no size found');
}

test('a shared link has a title, a description, a picture and a full address', () => {
  expect(tag('og:title')).toBe('Solar System Sandbox');
  expect(tag('og:description')).toBeTruthy();
  expect(tag('og:url')).toBe(PAGE);
  expect(tag('og:image')).toBe(`${PAGE}preview.jpg`);
  expect(tag('twitter:image')).toBe(tag('og:image'));
  expect(tag('twitter:card')).toBe('summary_large_image');
});

test('the picture is there, and has the size the page says', () => {
  expect(jpegSize('public/preview.jpg')).toEqual([1200, 630]);
  expect([tag('og:image:width'), tag('og:image:height')]).toEqual(['1200', '630']);
});
