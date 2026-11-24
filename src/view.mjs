export const PAGE_ROWS = 7;
export const PAGE_COLS = 5;

export function windowOf({ rows, profile }, rowPage = 0, colPage = 0) {
  const first = profile.header ? 1 : 0;
  const rowPages = Math.max(1, Math.ceil((rows.length - first) / PAGE_ROWS));
  const colPages = Math.ceil(profile.width / PAGE_COLS);
  rowPage = Math.max(0, Math.min(rowPages - 1, rowPage));
  colPage = Math.max(0, Math.min(colPages - 1, colPage));
  const rowStart = first + rowPage * PAGE_ROWS;
  const colStart = colPage * PAGE_COLS;
  return {
    rowStart, colStart, rowPage, colPage, rowPages, colPages,
    rows: rows.slice(rowStart, rowStart + PAGE_ROWS).map(row => row.slice(colStart, colStart + PAGE_COLS)),
  };
}
