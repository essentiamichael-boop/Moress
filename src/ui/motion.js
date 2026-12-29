// All movement lives here. Only transform and opacity are animated.
export const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export const EASE_OUT = "cubic-bezier(.22, 1, .36, 1)";
export const EASE_SPRING = "cubic-bezier(.3, 1.28, .5, 1)";

export function animate(node, frames, options = {}) {
  if (!node?.animate) return Promise.resolve();
  const animation = node.animate(frames, {
    duration: 320, easing: EASE_OUT, fill: "backwards", ...options,
    ...(reduced() ? { duration: 1, delay: 0 } : {})
  });
  return animation.finished.catch(() => {});
}

export function stagger(nodes, step = 34) {
  [...nodes].slice(0, 12).forEach((node, i) =>
    animate(node, [{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }],
      { duration: 380, delay: i * step }));
}

// FLIP: remember where rows are, change the list, then glide them to their new places.
export function flip(container, change) {
  const before = new Map([...container.children].map(n => [n.dataset.key, n.getBoundingClientRect().top]));
  change();
  if (reduced()) return;
  for (const node of container.children) {
    const old = before.get(node.dataset.key);
    if (old === undefined) continue;
    const delta = old - node.getBoundingClientRect().top;
    if (delta) animate(node, [{ transform: `translateY(${delta}px)` }, { transform: "none" }], { duration: 360 });
  }
}

// The sent bubble lifts out of the composer and settles into the timeline.
export function flyFrom(bubble, origin) {
  const to = bubble.getBoundingClientRect();
  const x = Math.min(0, origin.left - to.left);
  const y = origin.top - to.top;
  animate(bubble, [
    { opacity: .25, transform: `translate(${x * .6}px, ${y}px) scale(1.04, .92)` },
    { opacity: 1, offset: .45 },
    { opacity: 1, transform: "none" }
  ], { duration: 330, easing: "cubic-bezier(.2, .9, .25, 1.05)" });
}

// Switch light/dark as a circle growing from the button that was pressed.
export function reveal(origin, change) {
  if (!document.startViewTransition || reduced()) return change();
  const box = origin.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(change).ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 480, easing: EASE_OUT, pseudoElement: "::view-transition-new(root)" });
  }).catch(() => {});
}
