import { keepCalendarCurrent } from './calendar.js';
import { makePostersDraggable, watchHeader } from './page.js';
import { startWalk } from './walk.js';

const page = document.documentElement;
const requestedView = new URLSearchParams(location.search).get('view'); // ?view=live or ?view=still

/** Only things the visitor chose count here. Slow machines are handled by measuring, in render-quality.js. */
function prefersStillPage() {
  if (requestedView) return requestedView === 'still';
  return matchMedia('(prefers-reduced-motion: reduce)').matches || Boolean(navigator.connection?.saveData);
}

function showStillPage(reason) {
  page.dataset.still = reason;
  document.querySelector('#spin').hidden = true;
  document.querySelector('#motion-offer').hidden = false;
  document.querySelector('#still-link').hidden = true;
}

keepCalendarCurrent();
watchHeader();
makePostersDraggable();

if (prefersStillPage()) {
  showStillPage('visitor preference');
} else {
  try {
    await startWalk({ onGiveUp: showStillPage });
  } catch (error) {
    console.warn('Showing the still page instead of the 3D walk.', error);
    showStillPage(error.message);
  }
}
page.classList.add('settled'); // smooth scrolling any earlier would fight the jump to a linked section
