export type Theme = 'system' | 'light' | 'dark';

declare global {
  interface Window {
    /** Set by public/theme.js, which runs before the page shows. */
    kajTheme?: { set: (choice: Theme) => void };
  }
}

/** Shows this choice now and remembers it for the next time the page opens. */
export const applyTheme = (choice: Theme) => window.kajTheme?.set(choice);
