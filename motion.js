/* The two signature movements of Moress. Both animate only transform and
   opacity, so the phone never has to recalculate the layout mid-animation. */

const reduced = matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- 1. The flowing glass selection ----------
   One surface travels between items, stretching slightly in the direction
   of travel and settling when it arrives.                                  */
export function glide(surface, index, { vertical = false, animate = true } = {}) {
  const size = vertical ? surface.offsetHeight : surface.offsetWidth;
  const place = (percent, along = 1, across = 1) => vertical
    ? `translateY(${percent}%) scale(${across}, ${along})`
    : `translateX(${percent}%) scale(${along}, ${across})`;

  // Start from wherever the surface is right now, even if it is still moving.
  const matrix = new DOMMatrix(getComputedStyle(surface).transform);
  const from = size ? ((vertical ? matrix.m42 : matrix.m41) / size) * 100 : index * 100;
  const to = index * 100;

  surface.getAnimations().forEach(a => a.cancel());
  surface.style.transform = place(to);
  if (!animate || reduced.matches || Math.abs(to - from) < 1) return;

  const stretch = 1 + Math.min(.16 * (Math.abs(to - from) / 100), .28);
  surface.animate(
    [
      { transform: place(from) },
      { transform: place(from + (to - from) * .55, stretch, .9), offset: .42 },
      { transform: place(to) },
    ],
    { duration: 320, easing: 'cubic-bezier(.3,.6,.2,1)' },
  );
}

/* ---------- 2. The flying message ----------
   A copy of the new bubble lifts out of the composer and glides to its
   place in the conversation; then the real bubble takes over.            */
export function flyIn(bubble, origin) {
  if (reduced.matches) return;
  const end = bubble.getBoundingClientRect();
  const clone = bubble.cloneNode(true);
  clone.classList.add('flyer');
  const style = getComputedStyle(bubble);
  Object.assign(clone.style, {
    left: end.left + 'px', top: end.top + 'px', width: end.width + 'px', height: end.height + 'px',
    borderRadius: style.borderRadius,
  });
  clone.setAttribute('aria-hidden', 'true');
  document.body.append(clone);
  bubble.classList.add('flying');

  // Distance from the bubble's final corner back to the composer.
  const dx = Math.min(0, origin.right - end.right);
  const dy = origin.bottom - end.bottom;

  const flight = clone.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(.94)`, opacity: .35 },
      { opacity: 1, offset: .4 },
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
    ],
    { duration: 300, easing: 'cubic-bezier(.2,.75,.2,1)' },
  );
  const land = () => { clone.remove(); bubble.classList.remove('flying'); };
  flight.finished.then(land, land);
}
