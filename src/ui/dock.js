// The navigation dock: a floating bar whose swell flows to the open tab,
// carrying a chat-bubble shaped orb. This file only draws and moves it.
const RISE = 20;    // how far the swell lifts above the bar
const HALF = 42;    // half the swell's width when at rest
const HEIGHT = 64;  // the bar itself
const INSET = 22;   // space between the bar's ends and the first tab

export const dockMarkup = () => `<svg class="dock-shape" aria-hidden="true"><path></path></svg>
  <span class="dock-orb" aria-hidden="true"><i></i><i></i><i></i></span>`;

// The bar's outline, with the swell centred on x.
function outline(width, x, half, rise) {
  const top = RISE + 2, bottom = top + HEIGHT - 1;
  const r = Math.max(12, Math.min(24, x - half));
  const left = Math.max(r, x - half), right = Math.min(width - r, x + half);
  return `M${r} ${top}H${left}C${x - half * .52} ${top} ${x - half * .58} ${top - rise} ${x} ${top - rise}
    C${x + half * .58} ${top - rise} ${x + half * .52} ${top} ${right} ${top}H${width - r}
    A${r} ${r} 0 0 1 ${width} ${top + r}V${bottom - r}A${r} ${r} 0 0 1 ${width - r} ${bottom}
    H${r}A${r} ${r} 0 0 1 0 ${bottom - r}V${top + r}A${r} ${r} 0 0 1 ${r} ${top}Z`;
}

export function createDock(nav, count) {
  const svg = nav.querySelector(".dock-shape"), path = svg.querySelector("path");
  const orb = nav.querySelector(".dock-orb");
  let index = 0, x = null, speed = 0, frame = 0, settle = 0;

  const target = () => INSET + (nav.clientWidth - INSET * 2) * (index + .5) / count;
  function draw() {
    const width = nav.clientWidth;
    if (!width) return;
    // The faster it travels, the wider and flatter the wave.
    const pull = Math.min(1, Math.abs(speed) / 22);
    svg.setAttribute("viewBox", `0 0 ${width} ${HEIGHT + RISE + 2}`);
    path.setAttribute("d", outline(width, x, HALF + pull * 14, RISE - pull * 7));
    orb.style.setProperty("--x", `${x}px`);
    orb.style.setProperty("--pull", pull.toFixed(3));
  }
  function step() {
    const goal = target();
    speed = (speed + (goal - x) * .11) * .7;
    x += speed;
    if (Math.abs(goal - x) < .3 && Math.abs(speed) < .3) { x = goal; speed = 0; frame = 0; }
    else frame = requestAnimationFrame(step);
    draw();
  }
  function move(next, instant = false) {
    const changed = next !== index;
    index = next;
    nav.style.setProperty("--index", index);
    if (x === null || instant || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      cancelAnimationFrame(frame);
      frame = 0; speed = 0; x = target();
      return draw();
    }
    if (!changed) return;
    nav.classList.add("flowing");
    clearTimeout(settle);
    settle = setTimeout(() => nav.classList.remove("flowing"), 330);
    if (!frame) frame = requestAnimationFrame(step);
  }
  new ResizeObserver(() => { if (nav.clientWidth) { x = target(); draw(); } }).observe(nav);
  move(0, true);
  return { move };
}
