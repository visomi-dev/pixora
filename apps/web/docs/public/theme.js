try {
  const theme = localStorage.getItem('pixora.theme');

  if (theme === 'light' || theme === 'dark') {
    document.documentElement.dataset.theme = theme;
  }
} catch {
  // CSS follows the system preference if storage is unavailable.
}
