/** The top bar goes solid over the colored sections, and hides its logo while the big one is on screen. */
export function watchHeader() {
  const header = document.querySelector('.site-header');
  const walk = document.querySelector('.walk');
  const landing = document.querySelector('.landing');
  const menu = document.querySelector('.menu');

  function update() {
    const barHeight = header.offsetHeight;
    const { top: walkTop, bottom: walkBottom } = walk.getBoundingClientRect();
    const overPhotos = walkTop < barHeight && walkBottom > barHeight && menu.getBoundingClientRect().top >= 0;
    const distanceFromLanding = Math.abs(landing.getBoundingClientRect().top);

    header.classList.toggle('solid', !overPhotos);
    header.classList.toggle('at-landing', distanceFromLanding < innerHeight * 0.4);
  }

  addEventListener('scroll', update, { passive: true });
  update();
}

/** Lets a mouse drag the poster strip. Touch and keyboard can already scroll it. */
export function makePostersDraggable() {
  const strip = document.querySelector('.poster-strip');
  let lastX = null;
  const release = () => { lastX = null; };

  strip.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse') return;
    lastX = event.clientX;
    strip.setPointerCapture(event.pointerId);
  });
  strip.addEventListener('pointermove', event => {
    if (lastX === null) return;
    strip.scrollLeft -= event.clientX - lastX;
    lastX = event.clientX;
  });
  strip.addEventListener('pointerup', release);
  strip.addEventListener('pointercancel', release);
}
