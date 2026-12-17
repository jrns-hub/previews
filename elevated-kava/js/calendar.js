import { status, upcoming } from './schedule.js';

const REFRESH_MS = 60_000;
const EVENTS_SHOWN = { downtown: 9, west: 5 };

const rowTemplate = document.querySelector('#event-row');

function eventRow({ name, time, note, date, isToday }) {
  const row = rowTemplate.content.cloneNode(true).firstElementChild;
  const day = row.querySelector('time');

  day.dateTime = date.toISOString().slice(0, 10);
  day.querySelector('span').textContent = date.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
  day.querySelector('b').textContent = date.getUTCDate();
  row.querySelector('h3').textContent = name;
  row.querySelector('.start').textContent = time;
  row.querySelector('p').textContent = note;
  row.classList.toggle('today', isToday);
  return row;
}

function tonightAt(roomName) {
  const [next] = upcoming(roomName, 1);
  if (next?.isToday) return `Tonight: ${[next.name, next.time].filter(Boolean).join(', ')}`;
  return status(roomName).open ? 'Nothing booked tonight, so grab the good couch.' : '';
}

function refresh() {
  for (const label of document.querySelectorAll('[data-status]')) {
    label.textContent = status(label.dataset.status).text;
  }
  for (const list of document.querySelectorAll('[data-events]')) {
    const room = list.dataset.events;
    list.replaceChildren(...upcoming(room, EVENTS_SHOWN[room]).map(eventRow));
  }
  document.querySelector('#tonight').textContent = tonightAt('downtown');
}

export function keepCalendarCurrent() {
  refresh();
  setInterval(refresh, REFRESH_MS);
}
