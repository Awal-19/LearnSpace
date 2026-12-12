/* global localStorage, window, document */
(function () {
  try {
    var stored = localStorage.getItem('ls-theme');
    var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    var dark = stored === 'dark' || ((stored === null || stored === 'system') && prefersDark);
    var mode = dark ? 'dark' : 'light';
    var strength = localStorage.getItem('ls-backdrop-strength');
    if (strength !== 'low' && strength !== 'medium' && strength !== 'high') {
      strength = 'medium';
    }
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.setAttribute('data-theme', mode);
    document.documentElement.setAttribute('data-backdrop-strength', strength);
    document.documentElement.style.colorScheme = mode;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', dark ? '#0B1220' : '#EEF4FC');
    }
  } catch {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();
