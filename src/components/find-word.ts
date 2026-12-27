/** Where one of these words stands in a text, by itself: "etc", but not the one in "fetch". */
export function findWord(text: string, words: string[]) {
  const any = words.map((word) => word.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')).join('|');
  const found = new RegExp(
    `(?<![\\p{L}\\p{M}\\p{N}])(?:${any})(?![\\p{L}\\p{M}\\p{N}])`,
    'iu',
  ).exec(text);
  return found && { from: found.index, to: found.index + found[0].length };
}
