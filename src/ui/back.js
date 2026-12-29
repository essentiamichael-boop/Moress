// The phone's Back button steps out of whatever is open, one layer at a time,
// instead of closing the app. Each open layer gets one browser history entry.
let depth = Number(history.state?.moress) || 0;
let sources = () => [];

// `list` returns one "close me" function per open layer, topmost first.
export function setupBack(list) {
  sources = list;
  const later = () => setTimeout(syncBack, 0);
  // Entries are added right after a tap, which is when browsers allow it.
  document.addEventListener("click", later, true);
  document.addEventListener("pointerup", later, true);
  new MutationObserver(later).observe(document.body, { childList: true });

  addEventListener("popstate", event => {
    depth = Number(event.state?.moress) || 0;
    const [close] = sources();
    if (!close) return history.back(); // a leftover entry: carry on out
    close();
    later();
  });
}

export function syncBack() {
  const wanted = sources().length;
  while (depth < wanted) history.pushState({ moress: ++depth }, "");
}
