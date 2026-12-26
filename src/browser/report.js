// Runs first in every page. Collects what goes wrong and reports it once the page is drawn.
(() => {
  // Video calls can send data out, and no page policy stops them. A frame inside the page still has them.
  for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection']) delete window[name];

  const errors = [];
  const add = (text) => {
    if (errors.length < 10 && !errors.includes(text)) errors.push(text);
  };

  addEventListener(
    'error',
    (event) => {
      if (event.target === window) add(`${event.message} (line ${event.lineno})`);
      else add(`Could not load ${event.target.outerHTML?.slice(0, 120) ?? 'a file'}`);
    },
    true,
  );
  addEventListener('unhandledrejection', ({ reason }) => add(String(reason?.message ?? reason)));
  addEventListener('securitypolicyviolation', ({ blockedURI }) => add(`Blocked ${blockedURI}: a page cannot load anything, so put it inside the file`));

  /** Diagrams put their promise here, so the report waits for them. */
  window.estampes = { add, drawing: null, quick: false };

  addEventListener('load', async () => {
    await window.estampes.drawing;
    await new Promise((resolve) => setTimeout(resolve, 300));
    let drawn;
    if (window.estampes.quick) {
      const copy = document.documentElement.cloneNode(true);
      copy.querySelectorAll('[data-live]').forEach((element) => element.remove());
      drawn = `<!doctype html>\n${copy.outerHTML}`;
    }
    const rev = Number(location.pathname.split('/').pop());
    parent.postMessage({ estampes: 'report', rev, errors, drawn }, '*');
  });
})();
