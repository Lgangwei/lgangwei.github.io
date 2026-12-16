// Consume the fragment before loading the app or changing views.
(() => {
  if (!location.hash.startsWith('#pair=')) return;
  const incoming = location.hash;
  history.replaceState(null, '', location.pathname);
  Object.defineProperty(window, '__takeSchedulePairing', {
    configurable:true, value() { delete window.__takeSchedulePairing; return incoming; }
  });
})();
