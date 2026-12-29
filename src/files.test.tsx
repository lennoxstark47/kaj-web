import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { nameOf, sayBytes } from './api/files';
import { Prose, withCheck } from './components/markdown';
import { addLines, refersTo, withoutFile } from './components/plain-field';
import { readAddress } from './editor/link-box';

const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
const show = (text: string, onCheck?: (place: number, checked: boolean) => void) =>
  render(
    <MemoryRouter initialEntries={['/w/shebok']}>
      <Routes>
        <Route path="/w/:workspace" element={<Prose onCheck={onCheck ?? null}>{text}</Prose>} />
      </Routes>
    </MemoryRouter>,
  );

describe('files in a text', () => {
  it('are shown and saved through Kaj', () => {
    show(`![shot](kajfile:${id})\n\n[brief.pdf](kajfile:${id})`);
    const address = `/api/v1/w/shebok/attachments/${id}/file`;
    expect(screen.getByRole('img', { name: 'shot' })).toHaveAttribute('src', address);
    expect(screen.getByRole('link', { name: 'brief.pdf' })).toHaveAttribute(
      'href',
      `${address}?download=1`,
    );
  });

  it.each(['kajfile:../../me', 'kajfile:x', `KAJFILE:${id}`, `kajfile:${id}?a=1`])(
    'are nothing with an address that Kaj never makes: %s',
    (address) => {
      const { container } = show(`![shot](${address}) [x](${address})`);
      expect(container.querySelector('img, a')).toBeNull();
    },
  );

  it('have names that say something', () => {
    const now = new Date(2026, 11, 28, 9, 5, 7);
    expect(nameOf(new File([], 'image.png'), now)).toBe('Screenshot 2026-12-28 09.05.07.png');
    expect(nameOf(new File([], 'my image.png'), now)).toBe('my image.png');
    expect([999, 12_345, 1_500_000, 48_000_000].map(sayBytes)).toEqual([
      '999 bytes',
      '12 KB',
      '1.5 MB',
      '48 MB',
    ]);
  });

  it('leave a text without a trace', () => {
    const file = { id, name: 'a [1].png', image: true } as Parameters<typeof refersTo>[0];
    expect(withoutFile(`Before ${refersTo(file)} after`, id)).toBe('Before after');
    expect(withoutFile('Before [x](y) after', id)).toBe('Before [x](y) after');
  });
});

describe('a checklist on the page', () => {
  it('says which box was ticked, and only that one changes', () => {
    const text = '- [ ] one\n  - [x] two\n\n> 1. [ ] three';
    const onCheck = vi.fn();
    show(text, onCheck);
    const boxes = screen.getAllByRole('checkbox');
    boxes.forEach((box) => box.click());
    const after = onCheck.mock.calls.map(([place, checked]) =>
      withCheck(text, place as number, checked as boolean),
    );
    expect(after).toEqual([
      '- [x] one\n  - [x] two\n\n> 1. [ ] three',
      '- [ ] one\n  - [ ] two\n\n> 1. [ ] three',
      '- [ ] one\n  - [x] two\n\n> 1. [x] three',
    ]);
  });

  it('is only to look at without permission', () => {
    const { container } = show('- [ ] one');
    expect(container.querySelector('input')).toBeDisabled();
  });
});

describe('small helpers of the editor', () => {
  it.each([
    ['example.com/a', 'https://example.com/a'],
    ['http://localhost:3000', 'http://localhost:3000'],
    ['asha@example.com', 'mailto:asha@example.com'],
    ['javascript:alert(1)', null],
    ['data:text/html,x', null],
    ['two words', null],
    ['', null],
  ])('an address %j is %j', (typed, meant) => {
    expect(readAddress(typed)).toBe(meant);
  });

  it('adds lines as paragraphs, with a place to finish the first', () => {
    const { text, cursor } = addLines('Text\n', 'Steps:\nExpected:');
    expect(text).toBe('Text\n\nSteps: \n\nExpected: ');
    expect(text.slice(0, cursor)).toBe('Text\n\nSteps: ');
  });
});
