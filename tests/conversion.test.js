/**
 * BS <-> AD conversion tests.
 * Run: node tests/conversion.test.js
 *
 * The HTML app embeds the calendar table + conversion functions inside an IIFE,
 * so this test extracts that block and evaluates it in isolation.
 */
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const source = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));

const start = source.indexOf('const NEPALI_CALENDAR_MIN_YEAR');
const end = source.indexOf('function toNepaliNumber');
if (start === -1 || end === -1) {
  console.error('FAIL: could not locate the date-conversion block in index.html');
  process.exit(1);
}

const block = source.slice(start, end) + `
module.exports = { nepaliCalendarData, adToBs, bsToAd, safeBsToAd, getDaysInNepaliMonth,
  isValidBsDate, getAgeBS, bsDaysBetween, NEPALI_CALENDAR_MIN_YEAR, NEPALI_CALENDAR_MAX_YEAR };`;

const tmp = path.join(require('os').tmpdir(), 'nepali-calendar-conv-' + process.pid + '.js');
fs.writeFileSync(tmp, block);
const M = require(tmp);
fs.unlinkSync(tmp);

let failures = 0;
let checks = 0;

function check(name, condition, detail) {
  checks++;
  if (!condition) {
    failures++;
    console.log('  ✗ ' + name + (detail ? ' — ' + detail : ''));
  }
}

function iso(date) {
  return date.getFullYear() + '-' +
    String(date.getMonth() + 1).padStart(2, '0') + '-' +
    String(date.getDate()).padStart(2, '0');
}

// --- 1. Known real-world anchors (Nepal government patro) ---
const anchors = [
  [[2080, 1, 1], '2023-04-14'],
  [[2081, 1, 1], '2024-04-13'],
  [[2082, 1, 1], '2025-04-14'],
  [[2082, 8, 25], '2025-12-11'],
  [[2082, 12, 30], '2026-04-13'],
  [[2083, 1, 1], '2026-04-14'],
  [[2084, 1, 1], '2027-04-14'],
  [[2085, 1, 1], '2028-04-13'],
  [[2086, 1, 1], '2029-04-14'],
  [[2087, 1, 1], '2030-04-14'],
  [[2088, 1, 1], '2031-04-15'],
  [[2089, 1, 1], '2032-04-14'],
  [[2090, 1, 1], '2033-04-14'],
  [[2100, 12, 30], '2044-04-12'],
  [[1975, 1, 1], '1918-04-13']
];

console.log('Anchors (BS -> AD)');
anchors.forEach(([bs, expected]) => {
  const got = iso(M.bsToAd(bs[0], bs[1], bs[2]));
  check(`${bs.join('-')} -> ${expected}`, got === expected, 'got ' + got);
});

// --- 2. Exhaustive round-trip, every supported day ---
console.log('Round-trip (all supported days)');
let days = 0;
let roundTripFailures = 0;
Object.keys(M.nepaliCalendarData).map(Number).sort((a, b) => a - b).forEach(year => {
  for (let month = 1; month <= 12; month++) {
    const dim = M.getDaysInNepaliMonth(year, month);
    for (let day = 1; day <= dim; day++) {
      days++;
      const back = M.adToBs(M.bsToAd(year, month, day));
      if (back.year !== year || back.month !== month || back.day !== day) {
        roundTripFailures++;
        if (roundTripFailures <= 5) {
          console.log(`  ✗ ${year}-${month}-${day} -> ${back.year}-${back.month}-${back.day}`);
        }
      }
    }
  }
});
check(`${days} days round-trip exactly`, roundTripFailures === 0, roundTripFailures + ' failures');

// --- 3. No gaps / overlaps across month and year boundaries ---
console.log('Continuity');
let continuityFailures = 0;
const years = Object.keys(M.nepaliCalendarData).map(Number).sort((a, b) => a - b);
for (let i = 0; i < years.length; i++) {
  const year = years[i];
  for (let month = 2; month <= 12; month++) {
    const prev = M.bsToAd(year, month - 1, M.getDaysInNepaliMonth(year, month - 1));
    const curr = M.bsToAd(year, month, 1);
    if (Math.round((curr - prev) / 86400000) !== 1) continuityFailures++;
  }
  if (i > 0) {
    const prevLastDay = M.getDaysInNepaliMonth(years[i - 1], 12);
    const prevYearEnd = M.bsToAd(years[i - 1], 12, prevLastDay);
    const yearStart = M.bsToAd(year, 1, 1);
    if (Math.round((yearStart - prevYearEnd) / 86400000) !== 1) continuityFailures++;
  }
}
check('every month/year boundary is exactly one day apart', continuityFailures === 0,
  continuityFailures + ' broken boundaries');

// --- 4. Invalid input must throw, not silently shift ---
console.log('Validation');
function throws(fn, label) {
  let threw = false;
  try { fn(); } catch (e) { threw = true; }
  check(label, threw);
}
throws(() => M.bsToAd(1974, 1, 1), 'year below range throws');
throws(() => M.bsToAd(2101, 1, 1), 'year above range throws');
throws(() => M.bsToAd(2082, 13, 1), 'month 13 throws');
throws(() => M.bsToAd(2082, 0, 1), 'month 0 throws');
throws(() => M.bsToAd(2082, 1, 32), 'day 32 throws');
throws(() => M.bsToAd(2082, 2, 32), 'day beyond month length throws (Jestha 2082 = 31)');
throws(() => M.adToBs(new Date(1900, 0, 1)), 'AD before range throws');
check('safeBsToAd returns null instead of throwing', M.safeBsToAd({ year: 2082, month: 2, day: 32 }) === null);
check('leap-length BS year has 366 days', M.getDaysInNepaliMonth(2081, 2) === 32);
check('2082 Jestha is 31 days (previously wrong in the old table)',
  M.getDaysInNepaliMonth(2082, 2) === 31);

// --- 5. Age maths ---
console.log('Age');
const age1 = M.getAgeBS({ year: 2050, month: 5, day: 12 }, { year: 2082, month: 8, day: 25 });
check('age of 2050-05-12 on 2082-08-25 is 32y 3m 13d',
  age1.years === 32 && age1.months === 3 && age1.days === 13,
  JSON.stringify(age1));

const newborn = M.getAgeBS({ year: 2082, month: 8, day: 25 }, { year: 2082, month: 8, day: 25 });
check('newborn age is 0/0/0', newborn.years === 0 && newborn.months === 0 && newborn.days === 0,
  JSON.stringify(newborn));

const beforeBirthday = M.getAgeBS({ year: 2050, month: 12, day: 20 }, { year: 2082, month: 8, day: 25 });
check('age before this year\'s birthday borrows correctly',
  beforeBirthday.years === 31 && beforeBirthday.months === 8, JSON.stringify(beforeBirthday));

const dayAfterBirth = M.getAgeBS({ year: 2082, month: 8, day: 24 }, { year: 2082, month: 8, day: 25 });
check('one-day-old is 0y 0m 1d', dayAfterBirth.days === 1 && dayAfterBirth.months === 0,
  JSON.stringify(dayAfterBirth));

// --- 6. Day differences ---
console.log('Day differences');
check('bsDaysBetween across a month boundary',
  M.bsDaysBetween({ year: 2082, month: 1, day: 30 }, { year: 2082, month: 2, day: 2 }) === 3);
check('bsDaysBetween across a year boundary',
  M.bsDaysBetween({ year: 2081, month: 12, day: 30 }, { year: 2082, month: 1, day: 1 }) === 2);
check('bsDaysBetween is signed', M.bsDaysBetween({ year: 2082, month: 1, day: 2 }, { year: 2082, month: 1, day: 1 }) === -1);

// --- 7. Timezone independence ---
console.log('Timezone independence');
const tz = process.env.TZ;
process.env.TZ = 'Pacific/Kiritimati'; // UTC+14
const plus14 = M.adToBs(new Date(2025, 11, 11));
process.env.TZ = 'Pacific/Midway';    // UTC-11
const minus11 = M.adToBs(new Date(2025, 11, 11));
process.env.TZ = tz;
check('same calendar day in UTC+14 and UTC-11 gives the same BS date',
  JSON.stringify(plus14) === JSON.stringify(minus11),
  JSON.stringify(plus14) + ' vs ' + JSON.stringify(minus11));
check('2025-12-11 is 2082-08-25 in every timezone',
  plus14.year === 2082 && plus14.month === 8 && plus14.day === 25, JSON.stringify(plus14));

console.log('');
console.log(failures === 0
  ? `✅ All ${checks} checks passed.`
  : `❌ ${failures} of ${checks} checks failed.`);
process.exit(failures === 0 ? 0 : 1);
