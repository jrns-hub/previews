// node js/schedule.test.mjs
import assert from 'node:assert/strict';
import { status, upcoming } from './schedule.js';
const at = s => new Date(s), names = l => l.map(e => e.date.getUTCDate() + e.name); // -05:00 is Asheville in winter, -04:00 in summer
assert.equal(status('downtown', at('2026-12-17T12:00-05:00')).text, 'Open until midnight');
assert.equal(status('downtown', at('2026-12-18T00:00-05:00')).text, 'Opens at 11 AM');
assert.equal(status('downtown', at('2026-12-20T22:59-05:00')).text, 'Open until 11 PM');
assert.equal(status('downtown', at('2026-12-20T23:00-05:00')).text, 'Closed, back at 11 AM');
assert.equal(status('downtown', at('2026-12-25T15:00-05:00')).open, null);
assert.equal(status('downtown', at('2027-07-01T11:00-04:00')).open, true);
assert.equal(status('west', at('2026-12-20T23:30-05:00')).text, 'Open until midnight');
assert.equal(status('west', at('2026-12-21T07:59-05:00')).text, 'Opens at 8 AM');
assert.deepEqual(names(upcoming('downtown', 12, at('2026-12-17T18:00-05:00'))), ['18Open Mic', '20Poetry Slam', '21Rummy Night', '22Chess Club', '23Art Night', '26Odd Sundays', '28Rummy Night', '29Chess Club', '30Art Night', '31New Year’s Eve Bingo', '2Celica ST', '4Rummy Night']);
assert.deepEqual(names(upcoming('west', 8, at('2026-12-17T18:00-05:00'))), ['18Bingo', '20Open Mic', '22Magic Night', '23Open Jam', '27Secret Santa', '28Board Game Night', '29Magic Night', '30Open Jam']);
assert.equal(upcoming('downtown', 1, at('2026-12-18T22:59-05:00'))[0].isToday, true);
assert.equal(upcoming('downtown', 1, at('2026-12-18T23:00-05:00'))[0].name, 'Poetry Slam');
assert.ok(!upcoming('downtown', 9, at('2027-01-20T12:00-05:00')).some(e => e.name === 'Chess Club' && e.date.getUTCDate() === 26));
console.log('ok');
