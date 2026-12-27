import { expect, it } from 'vitest';
import { leftAfter } from './activity';

it('keeps what was typed while a comment was being saved', () => {
  expect(leftAfter('The first.', 'The first.')).toBe('');
  expect(leftAfter('The first.', 'The first. The second.')).toBe('The second.');
  expect(leftAfter('The first.', 'The first.\n\nThe second.')).toBe('The second.');
  // The old text was replaced, so all of it is new.
  expect(leftAfter('The first.', 'The second.')).toBe('The second.');
  expect(leftAfter('The first.', '')).toBe('');
});
