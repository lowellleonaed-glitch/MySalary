const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

assert.match(app, /function calculatePayroll\(/);
assert.match(app, /function validatePayrollInputs\(/);
assert.match(app, /function renderAnnualSummary\(/);
assert.match(app, /typeof Chart === 'undefined'/);
// Backup export UI was intentionally removed (commit 7f3975f) — assert it stays removed.
assert.doesNotMatch(html, /id="exportBackupBtn"/);
assert.doesNotMatch(html, /id="importBackupInput"/);
assert.match(html, /id="annualSummary"/);

// Verify initChart() does not show an error toast when #dashboardChart is absent,
// and still warns when #dashboardChart exists but Chart.js is unavailable.
{
    let hasCanvas = false;
    const toasts = [];
    const context = {
        console,
        __chartToasts: toasts,
        document: {
            addEventListener: () => {},
            getElementById: (id) => (id === 'dashboardChart' && hasCanvas ? { getContext: () => ({}) } : null)
        },
        localStorage: { getItem: () => null, setItem: () => {} }
    };
    vm.createContext(context);
    vm.runInContext(
        app + '\nshowToast = (message, type) => { __chartToasts.push({ message, type }); };\nglobalThis.__initChart = initChart;',
        context
    );

    hasCanvas = false;
    context.__initChart();
    assert.equal(toasts.length, 0, 'initChart must not call showToast when #dashboardChart is absent');

    hasCanvas = true;
    context.__initChart();
    assert.equal(toasts.length, 1, 'initChart must warn when #dashboardChart exists but Chart is undefined');
    assert.equal(toasts[0].message, 'ไม่สามารถโหลดกราฟได้ กรุณาเปิดอินเทอร์เน็ตแล้วรีโหลดหน้า');
    assert.equal(toasts[0].type, 'error');
}

console.log('Phase 3 regression checks passed');
