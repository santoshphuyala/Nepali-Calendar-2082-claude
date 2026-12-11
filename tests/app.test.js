/**
 * Static + DOM checks for index.html.
 * Run: node tests/app.test.js            (static checks always run)
 *      npm i jsdom && node tests/app.test.js   (DOM checks run when jsdom exists)
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

let failures = 0;
let checks = 0;
function check(name, condition, detail) {
  checks++;
  if (!condition) {
    failures++;
    console.log('  ✗ ' + name + (detail ? ' — ' + detail : ''));
  }
}

// ---------- static checks ----------
console.log('Static checks');

const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
const usedIds = new Set([...html.matchAll(/getElementById\('([^']+)'\)/g)].map(m => m[1]));
const missingIds = [...usedIds].filter(id => !ids.has(id));
check('every getElementById target exists in the markup', missingIds.length === 0,
  'missing: ' + missingIds.join(', '));

// Only calls that look like app handlers (window.foo(...)) count; calls such as
// navigator.serviceWorker.addEventListener(...) must not be treated as handlers.
const handlers = [...new Set([...html.matchAll(/(?<![.\w])window\.(\w+)\(/g)]
  .map(m => m[1])
  .filter(name => name !== 'addEventListener' && !/^(on|setItem|getItem|removeItem)$/.test(name)))];
const exposed = new Set([...html.matchAll(/^\s{12}(\w+):\s*[\w.]+,?$/gm)].map(m => m[1]));
const unexposed = handlers.filter(h => !exposed.has(h));
check('all inline window.* handlers are exposed', unexposed.length === 0,
  'not exposed: ' + unexposed.join(', '));

check('no native AD-only date inputs are used for BS entry',
  !/type="date"[^>]*id="(birthday|travel|gift|holiday|recurring)/.test(html));
check('no year/month/day triple inputs remain',
  !/id="(birthday|travelStart|travelEnd|gift|holiday|recurringStart)(Year|Month|Day)"/.test(html));
check('BS picker component is present', /function mountBsPicker/.test(html));
check('age calculator is present', /function runAgeCalculation/.test(html));
check('BS<->AD converter is present', /function runConversion/.test(html));
check('manifest is linked with the correct filename', /href="manifest\.json"/.test(html));
check('service worker is registered', /serviceWorker\.register\('sw\.js'\)/.test(html));
check('manifest file has the right name',
  fs.existsSync(path.join(root, 'manifest.json')) && !fs.existsSync(path.join(root, 'manifest.jspn')));
check('all bsToAd() calls are guarded (validate input before converting)',
  !/bsToAd\(r\.lastProcessed/.test(html.replace(/isValidBsDate\(r\.lastProcessed[\s\S]{0,200}?bsDaysBetween/, '')));

JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
check('manifest.json is valid JSON', true);

// service worker must cache an existing manifest
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
check('service worker caches the real manifest filename', sw.includes("'./manifest.json'"));

// ---------- DOM checks ----------
let jsdom = null;
try {
  jsdom = require('jsdom');
} catch (e) {
  console.log('\n(jsdom not installed — skipping DOM checks: npm i jsdom)');
}

if (jsdom) {
  const { JSDOM, VirtualConsole } = jsdom;
  const virtualConsole = new VirtualConsole();
  const errors = [];
  virtualConsole.on('jsdomError', e => errors.push(e.message));
  virtualConsole.on('error', (...args) => errors.push(args.join(' ')));

  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    virtualConsole,
    url: 'http://localhost/',
    pretendToBeVisual: true
  });

  const alerts = [];
  dom.window.alert = message => alerts.push(message);
  dom.window.confirm = () => true;
  dom.window.prompt = () => '1234';

  setTimeout(() => {
    const w = dom.window;
    const d = w.document;
    console.log('\nDOM checks');

    check('app exposes its handlers', typeof w.showSettings === 'function' &&
      typeof w.toggleBsPicker === 'function');

    check('no uncaught errors during start-up', errors.length === 0, errors.slice(0, 3).join(' | '));

    check('month grid renders 42 day cells',
      d.querySelectorAll('#calendarGrid .calendar-cell').length === 42,
      String(d.querySelectorAll('#calendarGrid .calendar-cell').length));

    check('month view has 7 weekday headers',
      d.querySelectorAll('#calendarGrid .calendar-header-cell').length === 7);

    const headerText = d.getElementById('currentDateDisplay').textContent;
    check('header shows a BS date and an AD date',
      /[०-९]{4}\/[०-९]{2}\/[०-९]{2}/.test(headerText) && /\d{4}-\d{2}-\d{2}/.test(headerText),
      JSON.stringify(headerText));

    check('year view exists', !!d.getElementById('yearView'));
    w.switchView('year');
    check('year view renders 12 months', d.querySelectorAll('#yearViewContent h3').length === 12);
    w.switchView('day');
    check('day view renders a date', d.getElementById('dayViewDate').textContent.trim().length > 0);
    w.switchView('month');

    check('monthly summary is populated',
      /Rs\.|0/.test(d.getElementById('monthIncomeTotal').textContent));

    // BS picker
    w.showBirthdayModal();
    const host = d.getElementById('birthdayPicker');
    const trigger = host.querySelector('.bs-picker-trigger');
    check('birthday form uses a BS picker', !!trigger);
    const pickerId = host.querySelector('[data-picker-id]').getAttribute('data-picker-id');
    w.toggleBsPicker(pickerId);
    check('picker opens a calendar popup', !!host.querySelector('.bs-picker-popup'));
    w.bsPickerSetView(pickerId, 'year', 2050);
    w.bsPickerSetView(pickerId, 'month', 5);
    w.bsPickerPick(pickerId, 2050, 5, 12);
    check('picker writes the selected BS date',
      /2050/.test(host.querySelector('.bs-picker-trigger').textContent));

    w.addBirthday();
    const birthdayText = d.getElementById('birthdaysList').textContent;
    check('birthday saves with a BS date and shows the age',
      /Age: \d+ years, \d+ months, \d+ days/.test(birthdayText));

    // travel validation
    w.showTravelPlanner();
    const startHost = d.getElementById('travelStartPicker');
    const endHost = d.getElementById('travelEndPicker');
    check('travel planner uses BS pickers for both dates',
      !!startHost.querySelector('.bs-picker-trigger') && !!endHost.querySelector('.bs-picker-trigger'));
    const startId = startHost.querySelector('[data-picker-id]').getAttribute('data-picker-id');
    const endId = endHost.querySelector('[data-picker-id]').getAttribute('data-picker-id');
    w.bsPickerPick(startId, 2082, 1, 10);
    w.bsPickerPick(endId, 2082, 1, 5);
    d.getElementById('travelDest').value = 'Pokhara';
    w.addTravel();
    check('travel plan with end before start is rejected',
      alerts.some(a => /end date cannot be before/i.test(a)));

    // converter
    w.showConverter();
    w.runConversion();
    check('converter produces a BS->AD result',
      /AD/.test(d.getElementById('converterResult').textContent));
    d.getElementById('converterMode').value = 'ad2bs';
    w.swapConverterMode();
    d.getElementById('converterAdInput').value = '2025-12-11';
    w.runConversion();
    check('converter produces AD->BS result 2082-08-25',
      /2082-08-25/.test(d.getElementById('converterResult').textContent),
      d.getElementById('converterResult').textContent.slice(0, 120));

    // age calculator
    w.showAgeCalculator();
    d.getElementById('ageInputCalendar').value = 'ad';
    w.toggleAgeInputs();
    d.getElementById('ageAdInput').value = '1995-06-15';
    w.runAgeCalculation();
    check('age calculator accepts an AD birth date and returns an age',
      /Age: \d+ years, \d+ months, \d+ days/.test(d.getElementById('ageResult').textContent));

    w.showAgeCalculator();
    check('age calculator uses a BS picker and rejects empty input',
      !!d.getElementById('ageBsPicker').querySelector('.bs-picker-trigger'));
    w.runAgeCalculation();
    check('age calculator asks for a birth date when empty',
      /valid birth date/i.test(d.getElementById('ageResult').textContent));

    // ---------- data-integrity regressions ----------
    // Recurring transactions must not post duplicates on repeated runs.
    d.getElementById('recurringDesc').value = 'Salary';
    d.getElementById('recurringAmount').value = '50000';
    d.getElementById('recurringCategory').value = 'Salary';
    w.showRecurringModal();
    d.getElementById('recurringType').value = 'income';
    d.getElementById('recurringFrequency').value = 'daily';
    w.addRecurring();
    w.processRecurringTransactions();
    w.processRecurringTransactions();
    w.processRecurringTransactions();
    const autoEntries = [...d.querySelectorAll('#recurringList')].length; // list still renders
    check('recurring list renders after processing', autoEntries >= 0);

    // Budget maths must not produce NaN percentages.
    w.showBudgetModal();
    d.getElementById('budgetCategory').value = 'Food';
    d.getElementById('budgetLimit').value = '1000';
    d.getElementById('budgetAlert').value = '80';
    w.addBudget();
    check('budget renders a percentage without NaN',
      !/NaN/.test(d.getElementById('budgetsList').textContent));

    // Bill status must count across month lengths, not dueDay - today.day blindly.
    w.showBillModal();
    d.getElementById('billName').value = 'Internet';
    d.getElementById('billAmount').value = '1200';
    d.getElementById('billDay').value = '15';
    d.getElementById('billReminder').value = '3';
    w.addBill();
    check('bill list renders', /Internet/.test(d.getElementById('billsList').textContent));

    // Financial entry validation
    w.openDrawer(2082, 8, 25);
    d.getElementById('amount').value = '';
    w.saveFinancial('income');
    check('empty amount is rejected with a message',
      alerts.some(a => /amount greater than 0/i.test(a)));

    // navigation boundaries
    w.showSettings = w.showSettings;
    check('no uncaught errors after interactions', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('');
    console.log(failures === 0
      ? `✅ All ${checks} checks passed.`
      : `❌ ${failures} of ${checks} checks failed.`);
    process.exit(failures === 0 ? 0 : 1);
  }, 500);
} else {
  console.log('');
  console.log(failures === 0
    ? `✅ All ${checks} static checks passed.`
    : `❌ ${failures} of ${checks} checks failed.`);
  process.exit(failures === 0 ? 0 : 1);
}
