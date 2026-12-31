import { expect, test } from 'vitest';
import { parseSettings } from '../src/ui/display';

test.each([null, '', '{', 'null', '[true]', '7', '"x"'])('damaged or missing settings (%s) are ignored', (text) => {
  expect(parseSettings(text)).toEqual({});
});

test('only on and off values are kept', () => {
  expect(parseSettings('{"lines":false,"names":"no","stars":true}')).toEqual({ lines: false, stars: true });
});
