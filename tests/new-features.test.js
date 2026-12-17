const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

console.log('--- Starting New Features Test Suite (Calendar, Half-Day Leave, Savings Goal, Tax Estimator) ---');

const ROOT = path.resolve(__dirname, '..');

// 1. Check HTML Markup Elements
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert.match(html, /id="calendarModal"/, 'index.html must contain #calendarModal');
assert.match(html, /id="openCalendarBtn"/, 'index.html must contain #openCalendarBtn');
assert.doesNotMatch(html, /id="mobileCalendarBtn"/, 'index.html must not contain #mobileCalendarBtn');
assert.doesNotMatch(html, /id="mobileQuickLockBtn"/, 'index.html must not contain #mobileQuickLockBtn');
assert.match(html, /id="calPrevMonthBtn"/, 'index.html must contain #calPrevMonthBtn');
assert.match(html, /id="calNextMonthBtn"/, 'index.html must contain #calNextMonthBtn');
assert.match(html, /id="calTodayBtn"/, 'index.html must contain #calTodayBtn');
assert.match(html, /id="toggleDayHalfDay"/, 'index.html must contain #toggleDayHalfDay');
assert.match(html, /id="calSumHalfDays"/, 'index.html must contain #calSumHalfDays');
assert.match(html, /id="inputHalfDays"/, 'index.html must contain #inputHalfDays');
assert.match(html, /id="inputHalfDaysNum"/, 'index.html must contain #inputHalfDaysNum');

assert.match(html, /class="tax-estimator-panel/, 'index.html must contain .tax-estimator-panel');
assert.match(html, /id="taxEstimatedAnnual"/, 'index.html must contain #taxEstimatedAnnual');
console.log('✓ index.html structure for new features verified');

// 2. Check CSS Classes
const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
assert.match(css, /\.savings-goal-card/, 'style.css must contain .savings-goal-card');
assert.match(css, /\.tax-estimator-panel/, 'style.css must contain .tax-estimator-panel');
assert.match(css, /\.calendar-modal-content/, 'style.css must contain .calendar-modal-content');
assert.match(css, /\.cal-day-cell/, 'style.css must contain .cal-day-cell');
assert.match(css, /\.cal-nav-btn/, 'style.css must contain .cal-nav-btn');
assert.match(css, /\.is-today/, 'style.css must contain .is-today');
assert.match(css, /\.b-halfday/, 'style.css must contain .b-halfday');
assert.match(css, /\.dot-halfday/, 'style.css must contain .dot-halfday');
console.log('✓ style.css classes for new features verified');

// 3. Test Business Logic & Calculations in VM
const appSource = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8') + `
globalThis.__featureTest = {
    state,
    calculations,
    DEFAULT_CONFIG,
    DEFAULT_INPUTS,
    calculatePayroll,
    getCurrentPayPeriodMonth,
    getAdjacentPayPeriodMonth,
    getSavingsTargetAmount,
    calculateAnnualTax,
    getMonthDaysCount,
    getCalendarDataForMonth,
    syncCalendarToSliders,
    fillCalendarWeekdays,
    clearCalendarMonth,
    getThaiMonthSortKey,
    populateMonthSelector,
    getPayPeriodInfo,
    saveCurrentMonthData,
    applyMonthData,
    saveDataToLocalStorage,
    selectCalendarDateKey,
    toggleCalendarType,
    calculateAll,
    syncCurrentMonthToHistory,
    deleteHistoryRecord,
    deleteCurrentMonth
};
`;

const mockStorage = {};
const mockElements = {
    appToast: { classList: { add: () => {}, remove: () => {} }, style: {} },
    toastMessage: { textContent: '' },
    toastIcon: { setAttribute: () => {} },
    pinDotsContainer: { innerHTML: '', classList: { add: () => {}, remove: () => {} } },
    pinLockError: { textContent: '', className: '' },
    pinLockOverlay: { style: { display: 'none' } },
    pinStatusPill: { classList: { add: () => {}, remove: () => {} } },
    pinStatusLabel: { textContent: '' },
    setupPinBtn: { style: { display: 'flex' } },
    changePinBtn: { style: { display: 'none' } },
    disablePinBtn: { style: { display: 'none' } },
    setPinAutoLock: { value: '5', addEventListener: () => {} },
    calCurrentMonthLabel: { textContent: '' },
    calendarDaysGrid: { innerHTML: '' },
    calSumWorked: { textContent: '' },
    calSumHalfDays: { textContent: '' },
    calSumOt: { textContent: '' },
    calSumOtHours: { textContent: '' },
    calSumShift: { textContent: '' },
    calSumWeekend: { textContent: '' },
    toggleDayWork: { classList: { toggle: () => {}, add: () => {}, remove: () => {} } },
    toggleDayHalfDay: { classList: { toggle: () => {}, add: () => {}, remove: () => {} } },
    toggleDayOt: { classList: { toggle: () => {}, add: () => {}, remove: () => {} } },
    toggleDayShift: { classList: { toggle: () => {}, add: () => {}, remove: () => {} } },
    toggleDayWeekend: { classList: { toggle: () => {}, add: () => {}, remove: () => {} } },
    savingsGoalSubText: { textContent: '' },
    savingsCurrentAmount: { textContent: '' },
    savingsTargetAmount: { textContent: '' },
    savingsProgressFill: { style: { width: '0%' }, className: '', classList: { add: () => {}, remove: () => {} } },
    savingsProgressPercent: { textContent: '' },
    savingsRemainingText: { textContent: '' },
    financialHealthBadge: { className: '', classList: { add: () => {}, remove: () => {} } },
    financialHealthText: { textContent: '' },
    taxAnnualGross: { textContent: '' },
    taxTotalDeductions: { textContent: '' },
    taxNetTaxable: { textContent: '' },
    taxEstimatedAnnual: { textContent: '' },
    taxMonthlyWithholdingDesc: { textContent: '' },
    taxBracketBadge: { textContent: '' },
    inputDaysWorked: { value: '0' },
    inputDaysWorkedNum: { value: '0' },
    inputHalfDays: { value: '0' },
    inputHalfDaysNum: { value: '0' },
    inputOtdays: { value: '0' },
    inputOtdaysNum: { value: '0' },
    inputOtDays: { value: '0' },
    inputOtDaysNum: { value: '0' },
    inputShiftDays: { value: '0' },
    inputShiftDaysNum: { value: '0' },
    inputWeekendDays: { value: '0' },
    inputWeekendDaysNum: { value: '0' },
    inputBonusPay: { value: '0' },
    inputBonus: { value: '0' }
};

const context = {
    console,
    document: {
        addEventListener: () => {},
        getElementById: (id) => mockElements[id] || {
            textContent: '',
            innerHTML: '',
            value: '0',
            style: {},
            classList: { add: () => {}, remove: () => {}, toggle: () => {} },
            setAttribute: () => {}
        },
        querySelectorAll: () => [],
        querySelector: () => null,
        documentElement: { getAttribute: () => 'dark' }
    },
    window: {
        addEventListener: () => {}
    },
    localStorage: {
        getItem: (k) => mockStorage[k] || null,
        setItem: (k, v) => { mockStorage[k] = String(v); }
    },
    setTimeout: (fn) => fn(),
    clearTimeout: () => {},
    confirm: () => true,
    performance: { now: () => Date.now() },
    requestAnimationFrame: (cb) => {},
    Date,
    Math,
    JSON
};

vm.createContext(context);
vm.runInContext(appSource, context);

const testApi = context.__featureTest;

// Test A1: Pay Period Auto-Sync Month Detection (16th-to-15th rule)
// Aug 17, 2026 (day >= 16) -> Next month cycle: Sep 2569
assert.equal(testApi.getCurrentPayPeriodMonth(new Date(2026, 7, 17)), 'กันยายน 2569');
// Aug 10, 2026 (day < 16) -> Current month cycle: Aug 2569
assert.equal(testApi.getCurrentPayPeriodMonth(new Date(2026, 7, 10)), 'สิงหาคม 2569');
// Dec 16, 2026 (day >= 16) -> Year rollover cycle: Jan 2570
assert.equal(testApi.getCurrentPayPeriodMonth(new Date(2026, 11, 16)), 'มกราคม 2570');
// Dec 10, 2026 (day < 16) -> Dec 2569
assert.equal(testApi.getCurrentPayPeriodMonth(new Date(2026, 11, 10)), 'ธันวาคม 2569');
// Jan 1, 2027 (day < 16) -> Jan 2570
assert.equal(testApi.getCurrentPayPeriodMonth(new Date(2027, 0, 1)), 'มกราคม 2570');

assert.equal(testApi.getAdjacentPayPeriodMonth('สิงหาคม 2569', 1), 'กันยายน 2569');
assert.equal(testApi.getAdjacentPayPeriodMonth('สิงหาคม 2569', -1), 'กรกฎาคม 2569');
assert.equal(testApi.getAdjacentPayPeriodMonth('ธันวาคม 2569', 1), 'มกราคม 2570');
assert.equal(testApi.getAdjacentPayPeriodMonth('มกราคม 2570', -1), 'ธันวาคม 2569');
console.log('✓ Pay Period cycle resolution & navigation verified');

// Test A2: Half-Day Leave (ลาครึ่งวัน) Calculation Logic
const testConfig = { ...testApi.DEFAULT_CONFIG, baseSalary: 12500, baseDays: 30, breakfastRate: 60, travelRate: 105, targetRate: 100, otFoodRate: 60 };
const testInputs = { daysWorked: 24, halfDays: 1, otDays: 0, weekendDays: 0, shiftDays: 0, bonus: 0 };
const calcRes = testApi.calculatePayroll(testConfig, testInputs, []);

// Daily rate: 12500 / 30 = 416.6666...
// Half day deduction: 1 * (416.6666... * 0.5) = 208.3333...
// Base wage: 12500 - 208.3333... = 12291.6666...
assert.ok(Math.abs(calcRes.dailyRate - 416.6667) < 0.01, 'Daily rate should be ~416.67');
assert.ok(Math.abs(calcRes.halfDayDeduction - 208.3333) < 0.01, 'Half day deduction should be ~208.33');
assert.ok(Math.abs(calcRes.baseWagePay - 12291.6667) < 0.01, 'Base wage should be ~12291.67');

// Allowances:
// Breakfast: (24 + 1) * 60 = 1500
assert.equal(calcRes.breakfastPay, 1500, 'Breakfast allowance should include full days + half days');
// Travel: (24 + 1) * 105 = 2625
assert.equal(calcRes.travelPay, 2625, 'Travel allowance should include full days + half days');
// Target: 24 * 100 = 2400 (Half days do NOT receive target allowance)
assert.equal(calcRes.targetPay, 2400, 'Target allowance should only include full days');
// OT food: 0
assert.equal(calcRes.otFoodPay, 0, 'No OT food for half days');
console.log('✓ Half-Day Leave calculation rules verified');

// Test A: Savings Goal Calculation
assert.equal(testApi.getSavingsTargetAmount(30000), 6000, '20% of 30,000 should be 6,000');
testApi.state.config.savings = { mode: 'fixed', targetValue: 8000 };
assert.equal(testApi.getSavingsTargetAmount(30000), 8000, 'Fixed savings target should return 8,000');
console.log('✓ Savings target calculations verified');

// Test B: Thai Tax Calculation (ภ.ง.ด.91)
testApi.calculations.totalRevenue = 30000;
testApi.state.history = [];
testApi.state.config.socialSecurity = 750;
testApi.state.config.tax = { customPvd: 0, lifeInsurance: 0, homeLoanInterest: 0 };

const taxResult = testApi.calculateAnnualTax();
assert.equal(taxResult.annualGross, 360000, 'Annual Gross must be 360,000');
assert.equal(taxResult.totalDeductions, 169000, 'Total Deductions should be 169,000');
assert.equal(taxResult.taxableIncome, 191000, 'Taxable Income should be 191,000');
assert.equal(taxResult.annualTax, 2050, 'Annual Tax for 191,000 taxable income should be 2,050');
assert.equal(taxResult.bracketName, 'ฐาน 5%');
console.log('✓ Thai Tax (ภ.ง.ด.91) progressive bracket calculations verified');

// Test C: Calendar Pay Period & Sync with Half-Days
testApi.state.currentMonth = 'กุมภาพันธ์ 2569';
const periodInfo = testApi.getPayPeriodInfo('กุมภาพันธ์ 2569');
assert.equal(periodInfo.days.length, 31, 'Pay period for Feb 2569 (16 Jan - 15 Feb) should have 31 days');
assert.equal(periodInfo.days[0].key, '2026-01-16', 'First day of cycle must be 16 Jan 2026');
assert.equal(periodInfo.days[periodInfo.days.length - 1].key, '2026-02-15', 'Last day of cycle must be 15 Feb 2026');

testApi.clearCalendarMonth();
const cal = testApi.getCalendarDataForMonth('กุมภาพันธ์ 2569');
assert.equal(Object.keys(cal).length, 0, 'Calendar data should be empty after clear');

// Mark 5 full work days, 2 half-days, 2 weekend days
for (let i = 0; i < 5; i++) {
    const k = periodInfo.days[i].key;
    cal[k] = { worked: true, halfDay: false, ot: true, shift: true, weekend: false };
}
cal[periodInfo.days[5].key] = { worked: false, halfDay: true, ot: false, shift: false, weekend: false };
cal[periodInfo.days[6].key] = { worked: false, halfDay: true, ot: false, shift: false, weekend: false };
cal[periodInfo.days[7].key] = { worked: false, halfDay: false, ot: false, shift: false, weekend: true };
cal[periodInfo.days[8].key] = { worked: false, halfDay: false, ot: false, shift: false, weekend: true };

testApi.syncCalendarToSliders();
assert.equal(testApi.state.inputs.daysWorked, 5, 'Full work days should sync to 5');
assert.equal(testApi.state.inputs.halfDays, 2, 'Half days should sync to 2');
assert.equal(testApi.state.inputs.otDays, 5, 'OT days should sync to 5');
assert.equal(testApi.state.inputs.shiftDays, 5, 'Shift days should sync to 5');
assert.equal(testApi.state.inputs.weekendDays, 2, 'Weekend days should sync to 2');
console.log('✓ 16th-to-15th Pay Period Calendar & Sync to Sliders verified');

// Test D: Month Chronological Sorting
const unsortedMonths = ['พฤษภาคม 2569', 'มกราคม 2569', 'ธันวาคม 2568', 'กุมภาพันธ์ 2569', 'ธันวาคม 2569'];
const sortedMonths = [...unsortedMonths].sort((a, b) => testApi.getThaiMonthSortKey(a) - testApi.getThaiMonthSortKey(b));
assert.deepEqual(sortedMonths, [
    'ธันวาคม 2568',
    'มกราคม 2569',
    'กุมภาพันธ์ 2569',
    'พฤษภาคม 2569',
    'ธันวาคม 2569'
], 'Months must be sorted chronologically from oldest year/month to newest');
console.log('✓ Thai Month Chronological Sorting verified');

// Test E: Calendar Persistence
testApi.saveCurrentMonthData();
testApi.saveDataToLocalStorage();
assert.ok(testApi.state.monthlyData['กุมภาพันธ์ 2569'].calendar, 'Monthly data must retain calendar object');
assert.equal(testApi.state.monthlyData['กุมภาพันธ์ 2569'].calendar[periodInfo.days[0].key].worked, true, 'First marked day must stay true after save');
assert.equal(testApi.state.monthlyData['กุมภาพันธ์ 2569'].calendar[periodInfo.days[5].key].halfDay, true, 'Half day marked must stay true after save');

// Test F: Day Toggle Rules (halfDay allows shift, OT auto-checks worked)
const testDateKey = periodInfo.days[0].key;
// Start with day having worked, ot, shift, weekend
testApi.getCalendarDataForMonth('กุมภาพันธ์ 2569')[testDateKey] = { worked: true, halfDay: false, ot: true, shift: true, weekend: true };
testApi.selectCalendarDateKey(testDateKey);

// 1. Toggle halfDay -> worked, ot, weekend must be false, but shift is preserved!
testApi.toggleCalendarType('halfDay');
const dayAfterHalfDay = testApi.getCalendarDataForMonth('กุมภาพันธ์ 2569')[testDateKey];
assert.equal(dayAfterHalfDay.halfDay, true, 'Toggling halfDay should set halfDay to true');
assert.equal(dayAfterHalfDay.worked, false, 'Toggling halfDay must clear worked');
assert.equal(dayAfterHalfDay.ot, false, 'Toggling halfDay must clear ot');
assert.equal(dayAfterHalfDay.weekend, false, 'Toggling halfDay must clear weekend');
assert.equal(dayAfterHalfDay.shift, true, 'Toggling halfDay can coexist with shift');

// 2. Can also toggle shift off and on while halfDay is active
testApi.toggleCalendarType('shift');
assert.equal(testApi.getCalendarDataForMonth('กุมภาพันธ์ 2569')[testDateKey].shift, false, 'Shift can be toggled off');
assert.equal(testApi.getCalendarDataForMonth('กุมภาพันธ์ 2569')[testDateKey].halfDay, true, 'HalfDay remains true when shift is toggled off');

testApi.toggleCalendarType('shift');
assert.equal(testApi.getCalendarDataForMonth('กุมภาพันธ์ 2569')[testDateKey].shift, true, 'Shift can be toggled on with halfDay');
assert.equal(testApi.getCalendarDataForMonth('กุมภาพันธ์ 2569')[testDateKey].halfDay, true, 'HalfDay remains true when shift is toggled on');

// 3. Toggle OT -> automatically enables worked: true, and clears halfDay: false
testApi.toggleCalendarType('ot');
const dayAfterOt = testApi.getCalendarDataForMonth('กุมภาพันธ์ 2569')[testDateKey];
assert.equal(dayAfterOt.ot, true, 'Toggling OT should set OT to true');
assert.equal(dayAfterOt.worked, true, 'Toggling OT must automatically set worked to true');
assert.equal(dayAfterOt.halfDay, false, 'Toggling OT must clear halfDay');

// 4. Unticking worked -> automatically unticks ot
testApi.toggleCalendarType('worked');
const dayAfterUntickWorked = testApi.getCalendarDataForMonth('กุมภาพันธ์ 2569')[testDateKey];
assert.equal(dayAfterUntickWorked.worked, false, 'Worked should be false');
assert.equal(dayAfterUntickWorked.ot, false, 'Unticking worked should automatically untick ot');

console.log('✓ Half-day with shift & OT auto-checking worked verified');

// Test G: History Auto-Sync
testApi.state.currentMonth = 'มกราคม 2569';
testApi.state.inputs.daysWorked = 22;
testApi.state.inputs.halfDays = 0;
testApi.state.inputs.otDays = 10;
testApi.calculateAll();

const janRecord = testApi.state.history.find(h => h.month === 'มกราคม 2569');
assert.ok(janRecord, 'Month with revenue must be automatically synced into state.history');
assert.ok(janRecord.totalRevenue > 0, 'Jan record must have positive revenue');

testApi.deleteHistoryRecord(janRecord.id);
assert.equal(testApi.state.history.some(h => h.month === 'มกราคม 2569'), false, 'Jan must be removed from history');
assert.equal(testApi.state.monthlyData['มกราคม 2569'], undefined, 'Jan monthlyData must be deleted');
console.log('✓ History Auto-Sync & deleteHistoryRecord verified');

// Test H: deleteCurrentMonth
testApi.state.currentMonth = 'กุมภาพันธ์ 2569';
testApi.state.inputs.daysWorked = 20;
testApi.calculateAll();
assert.ok(testApi.state.history.some(h => h.month === 'กุมภาพันธ์ 2569'), 'Feb must be in history');

testApi.deleteCurrentMonth();
assert.equal(testApi.state.history.some(h => h.month === 'กุมภาพันธ์ 2569'), false, 'Feb must be removed by deleteCurrentMonth');
assert.equal(testApi.state.monthlyData['กุมภาพันธ์ 2569'], undefined, 'Feb monthlyData must be deleted');
console.log('✓ deleteCurrentMonth verified');

// ==========================================================================
// Focused regression: reopen/reload must restore the saved/active month and pay-period default
// ==========================================================================
{
    const lastName = {
        config: 'salary_hub_config',
        expenses: 'salary_hub_expenses',
        history: 'salary_hub_history',
        monthlyData: 'salary_hub_monthly_data',
        currentMonth: 'salary_hub_current_month',
        pin: 'salary_hub_pin_config',
        otPromptConfig: 'salary_hub_ot_prompt_config',
        otPromptLog: 'salary_hub_ot_prompt_log',
        pushState: 'salary_hub_push_state',
        pushPendingUnsubs: 'salary_hub_push_pending_unsubs'
    };
    const reloadSource = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8') + `
globalThis.__reloadApi = {
    state,
    initializeMonthSelector,
    loadDataFromLocalStorage,
    hydrateCurrentMonth,
    persistCurrentMonth,
    normalizeMonthLabel,
    syncSlidersToState,
    saveDataToLocalStorage,
    getCurrentPayPeriodMonth,
    DEFAULT_INPUTS
};
`;

    function createReloadContext(now, initialStorage = {}) {
        const RealDate = Date;
        class FakeDate extends RealDate {
            constructor(...args) {
                if (args.length === 0) super(now);
                else super(...args);
            }
            static now() { return now; }
        }
        const storage = {};
        for (const [key, value] of Object.entries(initialStorage)) storage[key] = String(value);
        const elements = {
            currentMonthSelect: { value: '', innerHTML: '' },
            inputDaysWorked: { value: '0' },
            inputDaysWorkedNum: { value: '0' },
            inputHalfDays: { value: '0' },
            inputHalfDaysNum: { value: '0' },
            inputOtdays: { value: '0' },
            inputOtdaysNum: { value: '0' },
            inputWeekendDays: { value: '0' },
            inputWeekendDaysNum: { value: '0' },
            inputShiftDays: { value: '0' },
            inputShiftDaysNum: { value: '0' },
            inputBonus: { value: '0' }
        };
        const fallbackElement = () => ({
            textContent: '',
            innerHTML: '',
            value: '0',
            style: {},
            classList: { add: () => {}, remove: () => {}, toggle: () => {} },
            setAttribute: () => {},
            addEventListener: () => {}
        });
        const ctx = {
            console: { log: () => {}, warn: () => {}, error: () => {} },
            document: {
                addEventListener: () => {},
                getElementById: (id) => elements[id] || fallbackElement(),
                querySelectorAll: () => [],
                querySelector: () => null,
                documentElement: { getAttribute: () => 'dark' }
            },
            window: { addEventListener: () => {} },
            localStorage: {
                getItem: (key) => Object.prototype.hasOwnProperty.call(storage, key) ? storage[key] : null,
                setItem: (key, value) => { storage[key] = String(value); },
                removeItem: (key) => { delete storage[key]; }
            },
            setTimeout: () => 0,
            clearTimeout: () => {},
            confirm: () => true,
            performance: { now: () => now },
            requestAnimationFrame: () => {},
            Date: FakeDate,
            Math,
            JSON
        };
        vm.createContext(ctx);
        vm.runInContext(reloadSource, ctx);
        return { api: ctx.__reloadApi, storage, elements };
    }

    // 1) User's bug: Dec 17, 2026 (after the 16th) is pay period January 2570.
    // Data saved under 'มกราคม 2570' must be shown on reopen (old bug defaulted to calendar December 2569 and showed 0.00).
    {
        const savedInputsJan = {
            ...testApi.DEFAULT_INPUTS,
            daysWorked: 22,
            halfDays: 1,
            otDays: 7,
            weekendDays: 2,
            shiftDays: 3,
            bonus: 1234
        };
        const savedInputsDec = { ...testApi.DEFAULT_INPUTS, daysWorked: 18, otDays: 1 };
        const initialStorage = {
            [lastName.monthlyData]: JSON.stringify({
                'ธันวาคม 2569': { inputs: savedInputsDec, expenses: [], calendar: {} },
                'มกราคม 2570': { inputs: savedInputsJan, expenses: [], calendar: {} }
            })
        };
        const { api, storage, elements } = createReloadContext(new Date(2026, 11, 17, 10, 0, 0).getTime(), initialStorage);
        // Mirror DOMContentLoaded order: initialize selector first, then load data, then sync inputs.
        api.initializeMonthSelector();
        api.loadDataFromLocalStorage();
        api.syncSlidersToState();
        assert.equal(api.getCurrentPayPeriodMonth(), 'มกราคม 2570', 'Dec 17, 2026 belongs to January 2570 pay period');
        assert.equal(api.state.currentMonth, 'มกราคม 2570', 'reopen after Dec 16 must select saved pay-period month January 2570, not calendar December 2569');
        assert.equal(elements.currentMonthSelect.value, 'มกราคม 2570', 'month dropdown must show January 2570');
        assert.match(elements.currentMonthSelect.innerHTML, /value="มกราคม 2570" selected/, 'January 2570 option must be marked selected');
        assert.equal(api.state.inputs.daysWorked, 22, 'saved January daysWorked must load');
        assert.equal(api.state.inputs.otDays, 7, 'saved January otDays must load');
        assert.equal(api.state.inputs.weekendDays, 2, 'saved January weekendDays must load');
        assert.equal(api.state.inputs.shiftDays, 3, 'saved January shiftDays must load');
        assert.equal(api.state.inputs.halfDays, 1, 'saved January halfDays must load');
        assert.equal(api.state.inputs.bonus, 1234, 'saved January bonus must load');
        assert.equal(elements.inputDaysWorked.value, 22, 'daysWorked input must show saved value');
        assert.equal(elements.inputOtdays.value, 7, 'otDays input must show saved value');
        // Existing data for another month must be preserved byte-for-value after reload; no cross-month overwrite.
        const savedAfterLoad = JSON.parse(storage[lastName.monthlyData]);
        assert.equal(savedAfterLoad['ธันวาคม 2569'].inputs.daysWorked, 18, 'other saved month data must stay untouched');
        assert.equal(savedAfterLoad['มกราคม 2570'].inputs.daysWorked, 22, 'active saved month data must stay intact');
        // Saving data must persist the active month key so the next reopen returns to the same month.
        api.saveDataToLocalStorage();
        assert.equal(storage[lastName.currentMonth], JSON.stringify('มกราคม 2570'), 'saveDataToLocalStorage must persist current month key');
    }

    // 2) No stored month: fallback must be getCurrentPayPeriodMonth() for <16, >=16 and year rollover.
    for (const [now, expectedMonth, label] of [
        [new Date(2026, 11, 10, 9, 0, 0), 'ธันวาคม 2569', 'Dec 10 (<16)'],
        [new Date(2026, 11, 16, 0, 0, 0), 'มกราคม 2570', 'Dec 16 (>=16 year rollover)'],
        [new Date(2026, 11, 17, 10, 0, 0), 'มกราคม 2570', 'Dec 17 (>=16 year rollover)'],
        [new Date(2027, 0, 1, 8, 0, 0), 'มกราคม 2570', 'Jan 1 (<16)'],
        [new Date(2027, 0, 16, 8, 0, 0), 'กุมภาพันธ์ 2570', 'Jan 16 (>=16)']
    ]) {
        const { api, elements } = createReloadContext(now.getTime());
        api.initializeMonthSelector();
        api.loadDataFromLocalStorage();
        assert.equal(api.state.currentMonth, expectedMonth, `fallback without stored month must use pay period for ${label}`);
        assert.equal(elements.currentMonthSelect.value, expectedMonth, `dropdown must select pay-period fallback for ${label}`);
        assert.equal(api.state.inputs.daysWorked, 0, 'blank fallback month must keep default inputs');
    }

    // 3) Stored month is used before fallback (even on a different pay-period date), and takes effect when loadData is called directly.
    {
        const storedInputs = { ...testApi.DEFAULT_INPUTS, daysWorked: 19, otDays: 4, bonus: 777 };
        const initialStorage = {
            [lastName.currentMonth]: JSON.stringify('ตุลาคม 2569'),
            [lastName.monthlyData]: JSON.stringify({
                'ตุลาคม 2569': { inputs: storedInputs, expenses: [], calendar: {} },
                'มกราคม 2570': { inputs: { ...testApi.DEFAULT_INPUTS, daysWorked: 22 }, expenses: [], calendar: {} }
            })
        };
        const { api, elements } = createReloadContext(new Date(2026, 11, 17, 10, 0, 0).getTime(), initialStorage);
        api.loadDataFromLocalStorage();
        api.syncSlidersToState();
        assert.equal(api.state.currentMonth, 'ตุลาคม 2569', 'stored month must win over current pay-period fallback');
        assert.equal(elements.currentMonthSelect.value, 'ตุลาคม 2569', 'dropdown must select stored month');
        assert.equal(api.state.inputs.daysWorked, 19, 'inputs for stored month must load');
        assert.equal(api.state.inputs.bonus, 777, 'saved bonus for stored month must load');
        assert.equal(elements.inputDaysWorked.value, 19);
    }

    // 4) Selecting/switching month persists it; reopening returns to that month even if the calendar/pay-period differs.
    {
        const first = createReloadContext(new Date(2026, 11, 17, 10, 0, 0).getTime());
        first.api.initializeMonthSelector();
        first.api.loadDataFromLocalStorage();
        assert.equal(first.api.state.currentMonth, 'มกราคม 2570');
        first.api.state.currentMonth = 'มีนาคม 2570';
        first.api.state.inputs.daysWorked = 21;
        first.api.saveDataToLocalStorage();
        assert.equal(first.storage[lastName.currentMonth], JSON.stringify('มีนาคม 2570'));
        assert.equal(JSON.parse(first.storage[lastName.monthlyData])['มีนาคม 2570'].inputs.daysWorked, 21, 'saving must write active month data under its own key');

        const second = createReloadContext(new Date(2026, 11, 17, 10, 0, 0).getTime(), first.storage);
        second.api.initializeMonthSelector();
        second.api.loadDataFromLocalStorage();
        second.api.syncSlidersToState();
        assert.equal(second.api.state.currentMonth, 'มีนาคม 2570', 'reopen must restore last saved non-pay-period month');
        assert.equal(second.elements.currentMonthSelect.value, 'มีนาคม 2570');
        assert.equal(second.api.state.inputs.daysWorked, 21, 'restored selected month inputs must match saved data');
        assert.equal(second.elements.inputDaysWorked.value, 21);
        const saved = JSON.parse(second.storage[lastName.monthlyData]);
        assert.equal(saved['มกราคม 2570'].inputs.daysWorked, 0, 'switching to March must not write March data into January');
        assert.equal(saved['มีนาคม 2570'].inputs.daysWorked, 21, 'saved March input must stay under March key');
    }

    // 5) Invalid/garbage stored month is ignored safely and falls back to current pay period.
    for (const garbage of ['ไม่ใช่เดือน', 'มกราคม 20', 'มกราคม 2570<script>', '[object Object]', '']) {
        const storage = { [lastName.currentMonth]: JSON.stringify(garbage) };
        const { api, elements } = createReloadContext(new Date(2026, 11, 17, 10, 0, 0).getTime(), storage);
        api.initializeMonthSelector();
        api.loadDataFromLocalStorage();
        assert.equal(api.state.currentMonth, 'มกราคม 2570', `invalid stored month ${JSON.stringify(garbage)} must fall back to pay period`);
        assert.equal(elements.currentMonthSelect.value, 'มกราคม 2570');
        assert.equal(api.normalizeMonthLabel(garbage), '', 'garbage month labels must normalize to empty string');
    }

    console.log('✓ Reopen month persistence + 16-15 pay-period fallback + stored month hydration regression verified');
}

// ==========================================================================
// Focused regression: vibration on daily OT prompt (new: [200, 100, 200], stop on close/answer/snooze, defensive)
// ==========================================================================
{
    const VIBRATION_PATTERN = [200, 100, 200];
    const normVibration = (value) => JSON.parse(JSON.stringify(value));
    const vibrationSource = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8') + `
globalThis.__otVibe = {
    state,
    shouldShowDailyOtPrompt,
    checkDailyOtPrompt,
    openOtPromptModal,
    closeOtPromptModal,
    snoozeDailyOtPrompt,
    handleDailyOtPromptAnswer,
    saveOtPromptLog,
    getOtPromptLog,
    OT_PROMPT_VIBRATION_PATTERN
};
`;

    function createOtPromptVibrationContext({ nowMs, includeNavigator = true, hasVibrate = true, vibrateThrows = false, initialStorage = {} }) {
        const clock = { nowMs };
        const RealDate = Date;
        class FakeDate extends RealDate {
            constructor(...args) {
                if (args.length === 0) super(clock.nowMs);
                else super(...args);
            }
            static now() { return clock.nowMs; }
        }
        const vibrateCalls = [];
        const storage = {};
        for (const [key, value] of Object.entries(initialStorage)) storage[key] = String(value);
        const modal = { style: { display: '' } };
        const elements = {
            otPromptModal: modal,
            otPromptDateBadge: { textContent: '' },
            otPromptHoursLabel: { textContent: '' },
            appToast: { classList: { add: () => {}, remove: () => {} }, style: {} },
            toastMessage: { textContent: '' },
            toastIcon: { setAttribute: () => {} }
        };
        const fallbackElement = () => ({
            textContent: '',
            innerHTML: '',
            value: '0',
            disabled: false,
            style: {},
            className: '',
            classList: { add: () => {}, remove: () => {}, toggle: () => {} },
            setAttribute: () => {},
            addEventListener: () => {}
        });
        const ctx = {
            console: { log: () => {}, warn: () => {}, error: () => {} },
            document: {
                addEventListener: () => {},
                getElementById: (id) => elements[id] || fallbackElement(),
                querySelectorAll: () => [],
                querySelector: () => null,
                documentElement: { getAttribute: () => 'dark' },
                hidden: false
            },
            window: { addEventListener: () => {} },
            localStorage: {
                getItem: (key) => Object.prototype.hasOwnProperty.call(storage, key) ? storage[key] : null,
                setItem: (key, value) => { storage[key] = String(value); },
                removeItem: (key) => { delete storage[key]; }
            },
            setTimeout: () => 0,
            clearTimeout: () => {},
            confirm: () => true,
            performance: { now: () => clock.nowMs },
            requestAnimationFrame: () => {},
            Date: FakeDate,
            Math,
            JSON,
            Intl
        };
        if (includeNavigator) {
            ctx.navigator = hasVibrate
                ? {
                    vibrate(pattern) {
                        vibrateCalls.push(Array.isArray(pattern) ? Array.from(pattern) : pattern);
                        if (vibrateThrows) throw new Error('vibration blocked');
                        return true;
                    }
                }
                : {};
        }
        vm.createContext(ctx);
        vm.runInContext(vibrationSource, ctx);
        const api = ctx.__otVibe;
        api.state.otPromptConfig = { enabled: true, time: '17:00', lastPromptDate: null };
        api.state.currentMonth = 'มกราคม 2570';
        return { api, vibrateCalls, modal, clock, storage };
    }

    const dueMs = new Date(2026, 11, 17, 17, 5, 0).getTime();

    // 1) Due check opens and vibrates once; repeated check while modal is open must NOT vibrate again.
    {
        const { api, vibrateCalls, modal } = createOtPromptVibrationContext({ nowMs: dueMs });
        assert.deepEqual(normVibration(api.OT_PROMPT_VIBRATION_PATTERN), VIBRATION_PATTERN, 'OT prompt vibration pattern constant must be [200, 100, 200]');
        assert.equal(api.shouldShowDailyOtPrompt(), true);
        api.checkDailyOtPrompt();
        assert.equal(modal.style.display, 'flex');
        assert.deepEqual(normVibration(vibrateCalls), [VIBRATION_PATTERN], 'due OT prompt must vibrate once with [200, 100, 200]');
        api.checkDailyOtPrompt();
        api.checkDailyOtPrompt();
        api.checkDailyOtPrompt();
        assert.deepEqual(normVibration(vibrateCalls), [VIBRATION_PATTERN], 'repeated 30s checks while modal stays open must not vibrate again');
        assert.equal(modal.style.display, 'flex');
    }

    // 2) Close stops vibration with vibrate(0); explicit test/force open vibrates again later.
    {
        const { api, vibrateCalls, modal } = createOtPromptVibrationContext({ nowMs: dueMs });
        api.checkDailyOtPrompt();
        api.closeOtPromptModal();
        assert.equal(modal.style.display, 'none');
        assert.deepEqual(normVibration(vibrateCalls), [VIBRATION_PATTERN, 0], 'closing modal must call navigator.vibrate(0)');
        api.openOtPromptModal(true);
        assert.equal(modal.style.display, 'flex');
        assert.deepEqual(normVibration(vibrateCalls), [VIBRATION_PATTERN, 0, VIBRATION_PATTERN], 'test/reopen after close must vibrate again');
    }

    // 3) Answering stops vibration and marks today answered -> later checks do not vibrate.
    {
        const { api, vibrateCalls, modal } = createOtPromptVibrationContext({ nowMs: dueMs });
        api.checkDailyOtPrompt();
        api.handleDailyOtPromptAnswer(false);
        assert.deepEqual(normVibration(vibrateCalls), [VIBRATION_PATTERN, 0], 'answering must stop vibration');
        assert.equal(modal.style.display, 'none');
        api.checkDailyOtPrompt();
        assert.deepEqual(normVibration(vibrateCalls), [VIBRATION_PATTERN, 0], 'answered day must not vibrate again');
    }

    // 4) Snoozing stops vibration; while snoozed no vibrate; after 1 hour expires, next check vibrates again normally.
    {
        const { api, vibrateCalls, modal, clock } = createOtPromptVibrationContext({ nowMs: dueMs });
        api.checkDailyOtPrompt();
        api.snoozeDailyOtPrompt();
        assert.deepEqual(normVibration(vibrateCalls), [VIBRATION_PATTERN, 0], 'snoozing must stop vibration');
        api.checkDailyOtPrompt();
        assert.deepEqual(normVibration(vibrateCalls), [VIBRATION_PATTERN, 0], 'snoozed state must not vibrate');
        clock.nowMs += 60 * 60 * 1000 + 1000;
        api.checkDailyOtPrompt();
        assert.equal(modal.style.display, 'flex');
        assert.deepEqual(normVibration(vibrateCalls), [VIBRATION_PATTERN, 0, VIBRATION_PATTERN], 'after snooze expires, due prompt must vibrate again');
    }

    // 5) No vibration when reminder disabled, before time, answered, snoozed or PIN locked.
    {
        // disabled
        const disabled = createOtPromptVibrationContext({ nowMs: dueMs });
        disabled.api.state.otPromptConfig.enabled = false;
        disabled.api.checkDailyOtPrompt();
        assert.deepEqual(disabled.vibrateCalls, [], 'disabled reminder must not vibrate');
        assert.notEqual(disabled.modal.style.display, 'flex');

        // before time (16:59 vs 17:00)
        const earlyMs = new Date(2026, 11, 17, 16, 59, 0).getTime();
        const early = createOtPromptVibrationContext({ nowMs: earlyMs });
        early.api.checkDailyOtPrompt();
        assert.deepEqual(early.vibrateCalls, [], 'before reminder time must not vibrate');
        assert.notEqual(early.modal.style.display, 'flex');

        // answered today
        const answered = createOtPromptVibrationContext({ nowMs: dueMs });
        answered.api.saveOtPromptLog({ '2026-12-17': { answered: true, didOt: false, timestamp: dueMs } });
        assert.equal(answered.api.shouldShowDailyOtPrompt(), false);
        answered.api.checkDailyOtPrompt();
        assert.deepEqual(answered.vibrateCalls, [], 'already answered day must not vibrate');

        // actively snoozed
        const snoozed = createOtPromptVibrationContext({ nowMs: dueMs });
        snoozed.api.state.otPromptSnoozeUntil = dueMs + 60 * 60 * 1000;
        assert.equal(snoozed.api.shouldShowDailyOtPrompt(), false);
        snoozed.api.checkDailyOtPrompt();
        assert.deepEqual(snoozed.vibrateCalls, [], 'active snooze must not vibrate');

        // PIN locked (regular check and explicit open must not vibrate while locked)
        const locked = createOtPromptVibrationContext({ nowMs: dueMs });
        locked.api.state.isLocked = true;
        assert.equal(locked.api.shouldShowDailyOtPrompt(), false);
        locked.api.checkDailyOtPrompt();
        locked.api.openOtPromptModal(true);
        assert.deepEqual(locked.vibrateCalls, [], 'PIN locked state must not vibrate');
    }

    // 6) Defensive: navigator missing, no vibrate function, or vibrate throwing must never crash.
    {
        const noNavigator = createOtPromptVibrationContext({ nowMs: dueMs, includeNavigator: false });
        assert.doesNotThrow(() => noNavigator.api.checkDailyOtPrompt());
        assert.equal(noNavigator.modal.style.display, 'flex');
        assert.doesNotThrow(() => noNavigator.api.closeOtPromptModal());

        const noVibrate = createOtPromptVibrationContext({ nowMs: dueMs, hasVibrate: false });
        assert.doesNotThrow(() => noVibrate.api.checkDailyOtPrompt());
        assert.equal(noVibrate.modal.style.display, 'flex');
        assert.doesNotThrow(() => noVibrate.api.handleDailyOtPromptAnswer(false));

        const throws = createOtPromptVibrationContext({ nowMs: dueMs, vibrateThrows: true });
        assert.doesNotThrow(() => throws.api.checkDailyOtPrompt());
        assert.equal(throws.modal.style.display, 'flex');
        assert.doesNotThrow(() => throws.api.closeOtPromptModal());
        assert.deepEqual(throws.vibrateCalls, [VIBRATION_PATTERN, 0], 'throwing vibrate should still be attempted defensively and swallowed');
    }

    console.log('✓ OT prompt vibration: due open [200,100,200] once, no repeat while open, vibrate(0) on close/answer/snooze, snooze expiry re-vibrates, negative states and unsupported/throwing navigator verified');
}

console.log('\nAll New Features test assertions PASSED successfully!');
