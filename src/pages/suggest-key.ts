/** "Medicine delivery" suggests MED. Names without Latin letters, such as Bangla, suggest nothing. */
export const suggestKey = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[^A-Za-z0-9]/g, '')
    .replace(/^[0-9]+/, '')
    .slice(0, 3)
    .toUpperCase();
