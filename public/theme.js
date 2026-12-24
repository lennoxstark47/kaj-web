/* The only place that decides between light and dark. Colours follow data-theme in styles.css. */
(function () {
  var dark = window.matchMedia('(prefers-color-scheme: dark)');
  function saved() {
    try {
      return localStorage.getItem('kaj-theme');
    } catch {
      return null;
    }
  }
  function apply(choice) {
    var mode = choice === 'light' || choice === 'dark' ? choice : dark.matches ? 'dark' : 'light';
    document.documentElement.dataset.theme = mode;
  }
  window.kajTheme = {
    set: function (choice) {
      try {
        localStorage.setItem('kaj-theme', choice);
      } catch {
        /* Private browsing. The choice still comes from the server after signing in. */
      }
      apply(choice);
    },
  };
  dark.addEventListener('change', function () {
    apply(saved());
  });
  apply(saved());
})();
