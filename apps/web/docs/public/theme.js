const root = document.documentElement;

try {
  const theme = localStorage.getItem('pixora.theme');

  if (theme === 'light' || theme === 'dark') {
    root.dataset.theme = theme;
  }
} catch {
  // Fall back to the system preference if storage is unavailable.
}

root.classList.toggle(
  'dark',
  root.dataset.theme === 'dark' || (!root.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches),
);
