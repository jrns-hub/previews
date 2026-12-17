// What is on and whether the door is open, always in Asheville time. Edit this file to change hours or events.
const RUMMY = ['Rummy Night', '7 PM', 'With Ellie, every Monday.'];
const CHESS = ['Chess Club', '7 PM', 'All levels welcome.'];
const ART = ['Art Night', '6 PM', 'Skwerl hosts. Some supplies are on the table, bring whatever you are making.'];

const PLACES = {
  // closes and weekly run Sunday (0) to Saturday (6). In dated, null means nothing is on, and dated beats weekly.
  downtown: {
    opens: 11, closes: [23, 23, 23, 23, 24, 24, 24],
    weekly: { 1: RUMMY, 2: CHESS, 3: ART, 5: ['Open Mic', '8:30 PM', 'Sign-ups at 7.'] },
    skipLastTuesday: true, // chess takes the last Tuesday off
    dated: {
      '2026-12-20': ['Poetry Slam', '8 PM', 'Back Porch Poets take the stage.'],
      '2026-12-25': null,
      '2026-12-26': ['Odd Sundays', '8 PM', 'The band. Yes, on a Saturday.'],
      '2026-12-29': CHESS,
      '2026-12-31': ['New Year’s Eve Bingo', '', 'Call for the start time.'],
      '2027-01-01': null,
      '2027-01-02': ['Celica ST', '9 PM', 'DJ set: old school and acid house until 11.'],
    },
  },
  west: {
    opens: 8, closes: [24, 24, 24, 24, 24, 24, 24],
    weekly: { 0: ['Open Mic', '8 PM', 'Sign-ups at 7.'], 2: ['Magic Night', '6:30 PM', 'Magic: the Gathering.'], 3: ['Open Jam', '8 PM', ''] },
    dated: {
      '2026-12-18': ['Bingo', '8:30 PM', ''],
      '2026-12-27': ['Secret Santa', '7 PM', ''],
      '2026-12-28': ['Board Game Night', '7 PM', 'All levels welcome. Chris Davis hosts.'],
    },
  },
};
const CALL_FIRST = new Set(['12-24', '12-25', '12-31', '01-01']);

const clock = h => h === 24 ? 'midnight' : `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
const parts = now => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(now).map(x => [x.type, x.value]));
  return { key: `${p.year}-${p.month}-${p.day}`, hour: +p.hour + p.minute / 60 };
};
const plus = (key, n) => { const d = new Date(key + 'T12:00Z'); d.setUTCDate(d.getUTCDate() + n); return d; };

export function status(place, now = new Date()) {
  const { opens, closes } = PLACES[place], { key, hour } = parts(now), close = closes[plus(key, 0).getUTCDay()];
  if (CALL_FIRST.has(key.slice(5))) return { open: null, text: 'Holiday hours, call first' };
  if (hour < opens) return { open: false, text: `Opens at ${clock(opens)}` };
  if (hour >= close) return { open: false, text: `Closed, back at ${clock(opens)}` };
  return { open: true, text: `Open until ${clock(close)}` };
}

export function upcoming(place, count, now = new Date()) {
  const { weekly, dated, skipLastTuesday } = PLACES[place], { key, hour } = parts(now), out = [];
  for (let n = hour >= 23 ? 1 : 0; out.length < count && n < 60; n++) { // every event is over by 11 PM
    const d = plus(key, n), k = d.toISOString().slice(0, 10), day = d.getUTCDay();
    const off = skipLastTuesday && day === 2 && plus(k, 7).getUTCMonth() !== d.getUTCMonth();
    const e = k in dated ? dated[k] : off ? null : weekly[day];
    if (e) out.push({ date: d, today: n === 0, name: e[0], time: e[1], note: e[2] });
  }
  return out;
}
