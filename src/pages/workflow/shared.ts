/* Used by the canvas and by the page around it. The canvas is loaded on its own, so nothing here may need it. */

/** What is selected on the canvas, and open in the panel. */
export type Selected = { kind: 'status' | 'move'; id: string } | null;

export const sayIssues = (count: number) => (count === 1 ? '1 issue' : `${count} issues`);
