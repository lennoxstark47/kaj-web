import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Prose } from './markdown';

describe('what people write', () => {
  it.each([
    '<script>window.hacked = true</script>',
    '<img src=x onerror="window.hacked = true">',
    'Hello <b onclick="window.hacked = true">there</b>',
    '<iframe src="https://evil.example"></iframe>',
    '<style>body { display: none }</style>',
    '<svg onload="window.hacked = true"></svg>',
  ])('is shown as text when it is HTML: %s', (text) => {
    const { container } = render(<Prose>{text}</Prose>);
    expect(container.querySelector('script, img, iframe, style, svg, b, [onclick]')).toBeNull();
    expect(container.textContent).toContain(text);
    expect(window).not.toHaveProperty('hacked');
  });

  it.each([
    '[Click](javascript:alert(1))',
    '[Click](JaVaScRiPt:alert(1))',
    '[Click](data:text/html,<script>alert(1)</script>)',
    '[Click](vbscript:x)',
  ])("can't run anything from a link: %s", (text) => {
    const { container } = render(<Prose>{text}</Prose>);
    expect(container.textContent).toContain('Click');
    expect(container.querySelector('a')).toBeNull();
  });

  it('never loads a picture from another server', () => {
    const { container } = render(<Prose>{'![Map](https://other.example/a.png)'}</Prose>);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByRole('link', { name: 'Map' })).toHaveAttribute(
      'rel',
      expect.stringContaining('noreferrer'),
    );
  });

  it('still formats Markdown, in Bangla too', () => {
    render(<Prose>{'**ধাপ**\n\n- এক\n- দুই\n\n| a | b |\n|---|---|\n| 1 | 2 |'}</Prose>);
    expect(screen.getByText('ধাপ').tagName).toBe('STRONG');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('table')).toBeInTheDocument();
  });
});
