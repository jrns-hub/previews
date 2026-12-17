// Hours and events for both rooms, always in Asheville time.
// This is the only file to edit when something changes. Run `node js/schedule.test.mjs` afterwards.

const SUNDAY = 0, MONDAY = 1, TUESDAY = 2, WEDNESDAY = 3, FRIDAY = 5;
const MIDNIGHT = 24;
const LAST_EVENT_ENDS = 23;
const DAYS_TO_LOOK_AHEAD = 60;

const rummy = { name: 'Rummy Night', time: '7 PM', note: 'With Ellie, every Monday.' };
const chess = { name: 'Chess Club', time: '7 PM', note: 'All levels welcome.' };
const art = { name: 'Art Night', time: '6 PM', note: 'Skwerl hosts. Some supplies are on the table, bring whatever you are making.' };
const NOTHING_ON = null;

const rooms = {
  downtown: {
    opens: 11,
    closes: [23, 23, 23, 23, MIDNIGHT, MIDNIGHT, MIDNIGHT], // Sunday to Saturday
    weekly: {
      [MONDAY]: rummy,
      [TUESDAY]: chess,
      [WEDNESDAY]: art,
      [FRIDAY]: { name: 'Open Mic', time: '8:30 PM', note: 'Sign-ups at 7.' },
    },
    skipsLastTuesday: true, // chess takes it off
    // A date listed here replaces whatever is normally on that night
    dated: {
      '2026-12-20': { name: 'Poetry Slam', time: '8 PM', note: 'Back Porch Poets take the stage.' },
      '2026-12-25': NOTHING_ON,
      '2026-12-26': { name: 'Odd Sundays', time: '8 PM', note: 'The band. Yes, on a Saturday.' },
      '2026-12-29': chess,
      '2026-12-31': { name: 'New Year’s Eve Bingo', time: '', note: 'Call for the start time.' },
      '2027-01-01': NOTHING_ON,
      '2027-01-02': { name: 'Celica ST', time: '9 PM', note: 'DJ set: old school and acid house until 11.' },
    },
  },
  west: {
    opens: 8,
    closes: Array(7).fill(MIDNIGHT),
    weekly: {
      [SUNDAY]: { name: 'Open Mic', time: '8 PM', note: 'Sign-ups at 7.' },
      [TUESDAY]: { name: 'Magic Night', time: '6:30 PM', note: 'Magic: the Gathering.' },
      [WEDNESDAY]: { name: 'Open Jam', time: '8 PM', note: '' },
    },
    dated: {
      '2026-12-18': { name: 'Bingo', time: '8:30 PM', note: '' },
      '2026-12-27': { name: 'Secret Santa', time: '7 PM', note: '' },
      '2026-12-28': { name: 'Board Game Night', time: '7 PM', note: 'All levels welcome. Chris Davis hosts.' },
    },
  },
};

const holidays = ['12-24', '12-25', '12-31', '01-01'];

const ashevilleClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

function ashevilleTime(now) {
  const part = Object.fromEntries(ashevilleClock.formatToParts(now).map(({ type, value }) => [type, value]));
  return { today: `${part.year}-${part.month}-${part.day}`, hour: Number(part.hour) + part.minute / 60 };
}

// Dates are handled at noon UTC so that adding days never trips over daylight saving
function addDays(isoDay, days) {
  const date = new Date(`${isoDay}T12:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date;
}

const toIsoDay = date => date.toISOString().slice(0, 10);

function spokenHour(hour) {
  if (hour === MIDNIGHT) return 'midnight';
  return `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** `open` is true, false, or null when it is a holiday and we cannot promise either way. */
export function status(roomName, now = new Date()) {
  const { opens, closes } = rooms[roomName];
  const { today, hour } = ashevilleTime(now);
  const closesAt = closes[addDays(today, 0).getUTCDay()];

  if (holidays.includes(today.slice(5))) return { open: null, text: 'Holiday hours, call first' };
  if (hour < opens) return { open: false, text: `Opens at ${spokenHour(opens)}` };
  if (hour >= closesAt) return { open: false, text: `Closed, back at ${spokenHour(opens)}` };
  return { open: true, text: `Open until ${spokenHour(closesAt)}` };
}

function eventOn(room, date) {
  const isoDay = toIsoDay(date);
  if (isoDay in room.dated) return room.dated[isoDay];

  const isLastOfItsWeekday = addDays(isoDay, 7).getUTCMonth() !== date.getUTCMonth();
  if (room.skipsLastTuesday && date.getUTCDay() === TUESDAY && isLastOfItsWeekday) return NOTHING_ON;
  return room.weekly[date.getUTCDay()];
}

export function upcoming(roomName, count, now = new Date()) {
  const { today, hour } = ashevilleTime(now);
  const events = [];
  const firstDay = hour >= LAST_EVENT_ENDS ? 1 : 0;

  for (let day = firstDay; day < DAYS_TO_LOOK_AHEAD && events.length < count; day++) {
    const date = addDays(today, day);
    const event = eventOn(rooms[roomName], date);
    if (event) events.push({ ...event, date, isToday: day === 0 });
  }
  return events;
}
