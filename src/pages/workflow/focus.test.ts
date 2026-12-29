import { afterEach, expect, it } from 'vitest';
import { focusSoon } from './focus';

const button = (name: string) => {
  const made = document.createElement('button');
  made.textContent = name;
  document.body.append(made);
  return made;
};
const frames = async (count: number) => {
  for (let i = 0; i < count; i += 1) await new Promise((done) => requestAnimationFrame(done));
};
afterEach(() => document.body.replaceChildren());

it('waits for what is drawn a little later', async () => {
  focusSoon(() => document.querySelector('button'));
  await frames(3);
  const late = button('Late');
  await frames(2);
  expect(late).toHaveFocus();
});

it('leaves the focus alone once someone has pressed something', async () => {
  const [removed, own] = [button('Next row'), button('Their own choice')];
  focusSoon(() => removed);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  own.focus();
  await frames(3);
  expect(own).toHaveFocus();
});

it('only follows the last one that was asked for', async () => {
  const [first, second] = [button('First'), button('Second')];
  let there = false;
  focusSoon(() => (there ? first : null));
  focusSoon(() => second);
  there = true;
  await frames(3);
  expect(second).toHaveFocus();
});
