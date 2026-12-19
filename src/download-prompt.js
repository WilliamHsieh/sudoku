export const preparing = `<div class="startup preparing" role="status">
  <div class="mini-board" aria-hidden="true">${[0, 5, 2, 7, 4, 1, 8, 3, 6].map((i) => `<i style="--i:${i}"></i>`).join("")}</div>
  <h1>Getting puzzles ready</h1>
  <p>Downloading puzzles for offline play.</p>
  <p class="foot">Keep Sudoku open until this finishes.</p>
</div>`;

// Lucide circle-alert. ISC License. Copyright (c) Lucide Contributors.
export const downloadError = `<div class="startup preparing">
  <svg class="alert-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg>
  <h1>Couldn’t download puzzles</h1>
  <p role="alert"></p>
  <button type="button" class="primary">Retry</button>
  <a href="">Reload Sudoku</a>
</div>`;
