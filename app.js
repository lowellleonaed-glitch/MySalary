/**
 * Salary & Expense Hub - Core Application Logic
 * Implements the exact formulas from เงินเดือน.xlsx with dynamic updates,
 * local storage database, interactive charts, and premium animations.
 */

// ==============================================================================================================
// 1. Application State & Configurations
const THAI_MONTHS_SHORT = [
    "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
    "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."
];
const THAI_MONTHS = [
    "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
    "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"
];
// ==========================================================================

const DEFAULT_CONFIG = {
    baseSalary: 12500,     // ฐานเงินเดือนปกติ
    baseDays: 30,          // ตัวหารจำนวนวันในเดือน
    shiftRate: 100,        // ค่ากะพิเศษต่อวัน
    breakfastRate: 60,     // ค่าอาหารเช้าต่อวันทำงานจริง
    otFoodRate: 60,        // ค่าอาหารโอทีต่อวันทำโอที
    travelRate: 105,       // ค่าเดินทางต่อวันทำงานจริง
    targetRate: 100,       // ค่าเป้าหมายต่อวันทำงานจริง
    rentRate: 2000,        // ค่าเช่าบ้านต่อเดือน
    diligenceRate: 1200,   // เบี้ยขยันต่อเดือน
    incentiveRate: 1200,   // ค่า Incentive ต่อเดือน
    standardHours: 8,      // ชั่วโมงทำงานปกติ
    otHoursPerDay: 2.5,    // ชั่วโมงโอทีต่อครั้ง
    mulOtNormal: 1.5,      // ตัวคูณโอที จ-ศ
    mulWeekendStd: 1.0,    // ตัวคูณวันทำงานวันหยุดปกติ (ทำงาน 8 ชม.)
    mulWeekendOt: 3.0,     // ตัวคูณโอทีวันหยุด
    socialSecurity: 1300,  // ประกันสังคม
    customRates: []        // รายการเงินได้และเบี้ยเลี้ยงเพิ่มเติม
};

const DEFAULT_INPUTS = {
    daysWorked: 0,         // วันทำงานจริง
    halfDays: 0,           // วันลาครึ่งวัน
    otDays: 0,             // จำนวนวันที่มีโอที (จ-ศ)
    weekendDays: 0,        // วันทำงานวันหยุด (ส-อา)
    shiftDays: 0,          // วันเข้ากะดึก
    bonus: 0               // โบนัสเพิ่มเติม
};

const MAX_OT_DAYS = 22;
const MAX_WEEKEND_DAYS = 8;

const DEFAULT_EXPENSES = [
    { id: 'exp_car', label: 'ค่ารถ', value: 0, icon: 'car' },
    { id: 'exp_fuel', label: 'ค่าน้ำมัน', value: 0, icon: 'fuel' },
    { id: 'exp_electricity', label: 'ค่าไฟ', value: 0, icon: 'zap' },
    { id: 'exp_food', label: 'ค่ากิน', value: 0, icon: 'coffee' },
    { id: 'exp_internet', label: 'ค่าเน็ต', value: 0, icon: 'wifi' },
    { id: 'exp_savings', label: 'เงินเก็บ', value: 0, icon: 'piggy-bank' },
    { id: 'exp_parents', label: 'เงินให้แม่กับพ่อ', value: 0, icon: 'heart' },
    { id: 'exp_personal', label: 'ของใช้ส่วนตัว', value: 0, icon: 'shopping-bag' },
    { id: 'exp_extra', label: 'ค่าใช้จ่ายเพิ่มเติม', value: 0, icon: 'help-circle' }
];

const DEFAULT_PIN_CONFIG = {
    enabled: false,
    pinHash: '',
    pinLength: 4,
    autoLockMinutes: 5,
    lastUnlockedTime: Date.now()
};

const DEFAULT_OT_PROMPT_CONFIG = {
    enabled: true,
    time: '17:00'
};

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeJsAttr(value) {
    return escapeHtml(String(value ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'"));
}

let state = {
    config: { ...DEFAULT_CONFIG, customRates: [] },
    inputs: { ...DEFAULT_INPUTS },
    expenses: DEFAULT_EXPENSES.map(item => ({ ...item })),
    history: [],
    monthlyData: {},
    currentMonth: '',      // e.g. "พฤษภาคม 2569"
    activeTab: 'dashboard',
    activeChartType: 'doughnut', // doughnut or comparison
    chartInstance: null,
    pinConfig: { ...DEFAULT_PIN_CONFIG },
    otPromptConfig: { ...DEFAULT_OT_PROMPT_CONFIG },
    otPromptSnoozeUntil: 0,
    pushState: { enabled: false, endpoint: null },
    isLocked: false,
    lastBackgroundTime: 0
};

// ==========================================================================
// 2. Initialization and Data Loading
// ==========================================================================

document.addEventListener('DOMContentLoaded', () => {
    initializeMonthSelector();
    loadDataFromLocalStorage();
    initLucideIcons();
    initTabNavigation();
    initTheme();
    initEventListeners();
    initServiceWorker();
    initPwaInstallPrompt();
    initPinSecurity();
    initSettingsCategories();
    initNewFeatures();
    if (typeof initOtPromptListeners === 'function') initOtPromptListeners();
    syncSlidersToState();
    syncSettingsInputs();
        if (typeof syncPinSettingsUI === 'function') syncPinSettingsUI();
    
    // Perform initial calculations and render UI
    calculateAll();
    initChart();
    renderHistoryList();
    renderExpensesInputs();
});

// Initialize Lucide icons
function initLucideIcons() {
    if (typeof lucide === 'undefined' || !lucide.createIcons) return;
    lucide.createIcons();
}

// Sort key for Thai month labels like "พฤษภาคม 2569" (chronological)
function getThaiMonthSortKey(monthLabel) {
    const match = String(monthLabel || '').match(/^(.+)\s+(\d{4})$/);
    if (!match) return Number.MAX_SAFE_INTEGER;

    const monthIndex = THAI_MONTHS.indexOf(match[1]);
    if (monthIndex < 0) return Number.MAX_SAFE_INTEGER;
    return Number(match[2]) * 100 + monthIndex;
}

// Helper to get active pay period month (16th to 15th rule)
function getCurrentPayPeriodMonth(baseDate = new Date()) {
    const d = baseDate.getDate();
    const m = baseDate.getMonth();
    const gYear = baseDate.getFullYear();

    let targetMIdx = m;
    let targetGY = gYear;

    if (d >= 16) {
        targetMIdx = (m + 1) % 12;
        if (m === 11) {
            targetGY += 1;
        }
    }

    const thaiYear = targetGY + 543;
    return `${THAI_MONTHS[targetMIdx]} ${thaiYear}`;
}

function getAdjacentPayPeriodMonth(monthLabel, direction = 1) {
    const match = String(monthLabel || '').match(/^(.+?)\s+(\d{4})$/);
    let mIdx = match ? THAI_MONTHS.indexOf(match[1].trim()) : -1;
    let thaiYear = match ? Number(match[2]) : (new Date().getFullYear() + 543);
    
    if (mIdx < 0) {
        mIdx = new Date().getMonth();
    }

    let nextMIdx = mIdx + direction;
    let nextThaiYear = thaiYear;

    if (nextMIdx > 11) {
        nextMIdx = 0;
        nextThaiYear += 1;
    } else if (nextMIdx < 0) {
        nextMIdx = 11;
        nextThaiYear -= 1;
    }

    return `${THAI_MONTHS[nextMIdx]} ${nextThaiYear}`;
}

function normalizeMonthLabel(value) {
    if (typeof value !== 'string') return '';
    const trimmed = value.trim();
    const match = trimmed.match(/^(.+?)\s+(\d{4})$/);
    if (!match) return '';
    const monthName = match[1].trim();
    const year = Number(match[2]);
    if (!THAI_MONTHS.includes(monthName) || !Number.isInteger(year) || year <= 0) return '';
    return `${monthName} ${match[2]}`;
}

function readStoredCurrentMonth() {
    try {
        if (typeof localStorage === 'undefined' || !localStorage) return '';
        const raw = localStorage.getItem(STORAGE_KEYS.currentMonth);
        if (typeof raw !== 'string' || !raw) return '';
        let parsed = raw;
        try {
            parsed = JSON.parse(raw);
        } catch {
            parsed = raw;
        }
        return normalizeMonthLabel(parsed);
    } catch {
        return '';
    }
}

function persistCurrentMonth() {
    try {
        if (typeof localStorage === 'undefined' || !localStorage) return false;
        const month = normalizeMonthLabel(state.currentMonth);
        if (!month) return false;
        state.currentMonth = month;
        localStorage.setItem(STORAGE_KEYS.currentMonth, JSON.stringify(month));
        return true;
    } catch (e) {
        console.warn('ไม่สามารถบันทึกเดือนที่เลือกได้', e);
        return false;
    }
}

function hydrateCurrentMonth() {
    const storedMonth = readStoredCurrentMonth();
    if (storedMonth) {
        state.currentMonth = storedMonth;
        return storedMonth;
    }
    const current = normalizeMonthLabel(state.currentMonth);
    if (current) {
        state.currentMonth = current;
        return current;
    }
    state.currentMonth = getCurrentPayPeriodMonth();
    return state.currentMonth;
}

// Generate Month list chronologically (January to December & by year)
function populateMonthSelector(targetMonth) {
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
    const monthSelect = document.getElementById('currentMonthSelect');
    if (!monthSelect) return;

    const activeMonth = normalizeMonthLabel(targetMonth) || readStoredCurrentMonth() ||
        normalizeMonthLabel(state.currentMonth) || getCurrentPayPeriodMonth();

    const baseDate = new Date();
    const currentThaiYear = baseDate.getFullYear() + 543;

    // Collect all months to show
    const monthsSet = new Set();

    // 1. Add all 12 months for current year
    for (let m = 0; m < 12; m++) {
        monthsSet.add(`${THAI_MONTHS[m]} ${currentThaiYear}`);
    }

    // 2. Add any months from saved history
    if (Array.isArray(state.history)) {
        state.history.forEach(h => {
            if (h && h.month) monthsSet.add(h.month);
        });
    }

    // 3. Add any months from monthlyData
    if (state.monthlyData && typeof state.monthlyData === 'object') {
        Object.keys(state.monthlyData).forEach(m => {
            if (m) monthsSet.add(m);
        });
    }

    // 4. Always include the active month (pay-period default can be in the next year)
    const normalizedTarget = normalizeMonthLabel(targetMonth);
    if (normalizedTarget) monthsSet.add(normalizedTarget);
    monthsSet.add(activeMonth);

    // Sort months chronologically (January -> December, Year ascending)
    const sortedMonths = Array.from(monthsSet).sort((a, b) => getThaiMonthSortKey(a) - getThaiMonthSortKey(b));

    state.currentMonth = activeMonth;

    monthSelect.innerHTML = sortedMonths.map(m => {
        const isSel = (m === activeMonth) ? 'selected' : '';
        const safeMonth = escapeHtml(m);
        return `<option value="${safeMonth}" ${isSel}>${safeMonth}</option>`;
    }).join('');

    monthSelect.value = activeMonth;
}

function initializeMonthSelector() {
    hydrateCurrentMonth();
    populateMonthSelector(state.currentMonth);
}

// ==========================================================================
// 3. Storage & State Management
// ==========================================================================

const STORAGE_KEYS = {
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

const PUSH_API = {
    publicKey: '/api/push/public-key',
    subscribe: '/api/push/subscribe',
    unsubscribe: '/api/push/unsubscribe',
    test: '/api/push/test',
    resubscribe: '/api/push/resubscribe'
};

function cloneInputs(inputs = DEFAULT_INPUTS) {
    const cloned = { ...DEFAULT_INPUTS, ...inputs };
    cloned.daysWorked = Math.max(0, Number(cloned.daysWorked) || 0);
    cloned.halfDays = Math.max(0, Number(cloned.halfDays) || 0);
    cloned.otDays = Math.min(Math.max(Number(cloned.otDays) || 0, 0), MAX_OT_DAYS);
    cloned.weekendDays = Math.min(Math.max(Number(cloned.weekendDays) || 0, 0), MAX_WEEKEND_DAYS);
    cloned.shiftDays = Math.max(0, Number(cloned.shiftDays) || 0);
    cloned.bonus = Math.max(0, Number(cloned.bonus) || 0);
    return cloned;
}

function parseStoredJson(rawValue, fallbackValue) {
    if (!rawValue) return fallbackValue;
    try {
        return JSON.parse(rawValue);
    } catch (error) {
        console.warn('ข้ามข้อมูล localStorage ที่ไม่ใช่ JSON ที่ถูกต้อง', error);
        return fallbackValue;
    }
}

function cloneExpenses(expenses = DEFAULT_EXPENSES) {
    const source = Array.isArray(expenses) ? expenses : DEFAULT_EXPENSES;
    return source.map(item => ({ ...item, value: Number(item.value) || 0 }));
}

function createBlankMonthData(fallbackExpenses = DEFAULT_EXPENSES) {
    return {
        inputs: cloneInputs(),
        expenses: cloneExpenses(fallbackExpenses),
        calendar: {}
    };
}

function normalizeMonthData(data, fallbackExpenses = DEFAULT_EXPENSES) {
    if (!data) return createBlankMonthData(fallbackExpenses);

    return {
        inputs: cloneInputs(data.inputs),
        expenses: cloneExpenses(data.expenses ?? fallbackExpenses),
        calendar: (data.calendar && typeof data.calendar === 'object') ? JSON.parse(JSON.stringify(data.calendar)) : {}
    };
}

function applyMonthData(month, fallbackExpenses = state.expenses) {
    const monthData = normalizeMonthData(state.monthlyData[month], fallbackExpenses);

    state.inputs = monthData.inputs;
    // Expenses are global recurring data shared by every month.
    state.expenses = cloneExpenses(fallbackExpenses);
    
    const existingCal = (state.monthlyData[month] && state.monthlyData[month].calendar) 
        ? state.monthlyData[month].calendar 
        : monthData.calendar;

    state.monthlyData[month] = {
        inputs: cloneInputs(state.inputs),
        expenses: cloneExpenses(state.expenses),
        calendar: existingCal
    };
}

function saveCurrentMonthData() {
    if (!state.currentMonth) return;

    const existingCal = (state.monthlyData[state.currentMonth] && state.monthlyData[state.currentMonth].calendar) 
        ? state.monthlyData[state.currentMonth].calendar 
        : {};

    state.monthlyData[state.currentMonth] = {
        inputs: cloneInputs(state.inputs),
        expenses: cloneExpenses(state.expenses),
        calendar: existingCal
    };
}

function loadDataFromLocalStorage() {
    try {
        hydrateCurrentMonth();
        const storedConfig = parseStoredJson(localStorage.getItem(STORAGE_KEYS.config), null);
        if (storedConfig && typeof storedConfig === 'object' && !Array.isArray(storedConfig)) {
            state.config = { ...DEFAULT_CONFIG, ...storedConfig };
        }
        if (!Array.isArray(state.config.customRates)) {
            state.config.customRates = [];
        }

        let legacyExpenses = cloneExpenses();
        const storedExpenses = parseStoredJson(localStorage.getItem(STORAGE_KEYS.expenses), null);
        if (Array.isArray(storedExpenses)) {
            legacyExpenses = cloneExpenses(storedExpenses);
        }

        const storedMonthlyData = parseStoredJson(localStorage.getItem(STORAGE_KEYS.monthlyData), null);
        if (storedMonthlyData && typeof storedMonthlyData === 'object' && !Array.isArray(storedMonthlyData)) {
            state.monthlyData = storedMonthlyData;
        }

        if (Object.keys(state.monthlyData).length === 0 && state.currentMonth) {
            const legacyInputs = localStorage.getItem('salary_hub_inputs');

            if (legacyInputs) {
                const parsedLegacyInputs = parseStoredJson(legacyInputs, null);
                if (parsedLegacyInputs && typeof parsedLegacyInputs === 'object') {
                    state.monthlyData[state.currentMonth] = normalizeMonthData({
                        inputs: parsedLegacyInputs,
                        expenses: legacyExpenses
                    }, legacyExpenses);
                }
            }
        }

        const storedHistory = parseStoredJson(localStorage.getItem(STORAGE_KEYS.history), null);
        if (Array.isArray(storedHistory)) {
            state.history = storedHistory;
        }

        const storedPin = parseStoredJson(localStorage.getItem(STORAGE_KEYS.pin), null);
        if (storedPin && typeof storedPin === 'object' && !Array.isArray(storedPin)) {
            state.pinConfig = { ...DEFAULT_PIN_CONFIG, ...storedPin };
        }

        const storedOtPrompt = parseStoredJson(localStorage.getItem(STORAGE_KEYS.otPromptConfig), null);
        if (storedOtPrompt && typeof storedOtPrompt === 'object' && !Array.isArray(storedOtPrompt)) {
            state.otPromptConfig = { ...DEFAULT_OT_PROMPT_CONFIG, ...storedOtPrompt };
        }

        const storedPushState = parseStoredJson(localStorage.getItem(STORAGE_KEYS.pushState), null);
        if (storedPushState && typeof storedPushState === 'object' && !Array.isArray(storedPushState)) {
            state.pushState = {
                enabled: !!storedPushState.enabled,
                endpoint: typeof storedPushState.endpoint === 'string' && storedPushState.endpoint ? storedPushState.endpoint : null
            };
        }
        loadPushPendingUnsubs();

        populateMonthSelector(state.currentMonth);
        applyMonthData(state.currentMonth, legacyExpenses);
    } catch (e) {
        console.error("Error reading localStorage", e);
        showToast("ไม่สามารถโหลดข้อมูลประวัติจากเว็บได้", "error");
        applyMonthData(state.currentMonth);
    }
}

function saveDataToLocalStorage() {
    try {
        saveCurrentMonthData();
        persistCurrentMonth();
        localStorage.setItem(STORAGE_KEYS.config, JSON.stringify(state.config));
        localStorage.setItem(STORAGE_KEYS.expenses, JSON.stringify(state.expenses));
        localStorage.setItem(STORAGE_KEYS.monthlyData, JSON.stringify(state.monthlyData));
        localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(state.history));
        localStorage.setItem(STORAGE_KEYS.pin, JSON.stringify(state.pinConfig));
        localStorage.setItem(STORAGE_KEYS.otPromptConfig, JSON.stringify(state.otPromptConfig));
    } catch (e) {
        console.error("Error writing localStorage", e);
        const isQuota = e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014);
        showToast(isQuota ? 'พื้นที่จัดเก็บข้อมูลเต็ม ไม่สามารถบันทึกข้อมูลได้' : 'ไม่สามารถบันทึกข้อมูลลงเครื่องได้', 'error');
    }
}

// ==========================================================================
// 4. History Rendering
// ==========================================================================

function renderAnnualSummary() {
    const container = document.getElementById('annualSummary');
    if (!container) return;

    const groups = {};
    state.history.forEach(record => {
        const yearMatch = String(record.month || '').match(/(\d{4})$/);
        const year = yearMatch ? yearMatch[1] : 'ไม่ระบุปี';
        if (!groups[year]) {
            groups[year] = { months: 0, revenue: 0, expenses: 0, balance: 0 };
        }
        groups[year].months += 1;
        groups[year].revenue += Number(record.totalRevenue || 0);
        groups[year].expenses += Number(record.totalExpenses || 0);
        groups[year].balance += Number(record.netBalance || 0);
    });

    const years = Object.keys(groups).sort().reverse();
    const badgeEl = document.getElementById('annualYearsBadge');
    if (badgeEl) {
        badgeEl.textContent = years.length > 0 ? `${years.length} ปี` : '';
        badgeEl.style.display = years.length > 0 ? 'inline-flex' : 'none';
    }

    if (years.length === 0) {
        container.innerHTML = `
            <div class="annual-empty">
                <div class="annual-empty-text">
                    <strong>ยังไม่มีข้อมูลสรุปรายปี</strong>
                    <span>เมื่อมีการบันทึกรายเดือน ระบบจะแสดงสรุปภาพรวมที่นี่</span>
                </div>
            </div>`;
        return;
    }

    container.innerHTML = years.map(year => {
        const item = groups[year];
        const savingsRate = item.revenue > 0 ? Math.round((item.balance / item.revenue) * 100) : 0;
        const rateClass = savingsRate >= 0 ? 'pos' : 'neg';
        const cardState = Number(item.balance || 0) >= 0 ? 'is-positive' : 'is-negative';
        return `
            <article class="history-card annual-record-card ${cardState}">
                <div class="history-card-top annual-card-top">
                    <div class="history-month annual-month">
                        <div class="history-month-meta annual-month-meta">
                            <span class="history-month-name">ปี ${escapeHtml(year)}</span>
                            <div class="history-badges">
                                <span class="history-chip days">${item.months}/12 เดือน</span>
                                <span class="annual-rate ${rateClass}">${savingsRate}% ออม</span>
                            </div>
                        </div>
                    </div>
                </div>
                <div class="history-card-stats history-metrics-group">
                    <div class="history-stat income val-income">
                        <span class="lbl">รายรับรวม</span>
                        <span class="val">฿${item.revenue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>
                    <div class="history-stat expense val-expense">
                        <span class="lbl">รายจ่ายรวม</span>
                        <span class="val">฿${item.expenses.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>
                    <div class="history-stat balance val-balance">
                        <span class="lbl">คงเหลือสุทธิ</span>
                        <span class="val">฿${item.balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>
                </div>
            </article>
        `;
    }).join('');
    if (typeof initLucideIcons === 'function') initLucideIcons();
}

// ==========================================================================
// 5. Tab and Theme Controllers
// ==========================================================================

function initTabNavigation() {
    const tabTriggers = document.querySelectorAll('[data-tab]');
    const tabContents = document.querySelectorAll('.tab-content');
    const pageTitle = document.getElementById('pageTitle');
    const pageSubtitle = document.getElementById('pageSubtitle');

    const tabTitles = {
        'dashboard': 'แผงควบคุม',
        'salary': 'รายละเอียดรายรับ',
        'expenses': 'บันทึกรายจ่าย',
        'history': 'ประวัติบันทึก',
        'settings': 'ตั้งค่าสูตร & อัตรา'
    };

    const subtitles = {
        'dashboard': 'ยินดีต้อนรับกลับมา! สรุปภาพรวมรายรับและรายจ่ายของคุณ',
        'salary': 'สรุปการแตกแขนงเงินเดือนและเบี้ยเลี้ยงของคุณตามการทำงานจริง',
        'expenses': 'กรอกรายการใช้จ่ายส่วนบุคคลเพื่อคำนวณและประเมินสัดส่วนของเงินคงเหลือสุทธิ',
        'history': 'บันทึกประวัติเงินรายเดือนที่ได้รับและรายการเก็บออมสะสม',
        'settings': 'ปรับเปลี่ยนฐานเงินเดือน เบี้ยขยัน อัตราค่าอาหารโอที และตัวคูณค่าล่วงเวลาปกติ'
    };

    tabTriggers.forEach(btn => {
        btn.addEventListener('click', () => {
            const tabId = btn.getAttribute('data-tab');
            if (!tabId) return;
            state.activeTab = tabId;

            // Sync active state across all matching tab buttons (sidebar + mobile nav)
            tabTriggers.forEach(b => {
                b.classList.toggle('active', b.getAttribute('data-tab') === tabId);
            });
            tabContents.forEach(tc => tc.classList.remove('active'));

            // Set active
            const targetTab = document.getElementById(`${tabId}-tab`);
            if (targetTab) targetTab.classList.add('active');

            // Update Titles
            if (pageTitle) pageTitle.textContent = tabTitles[tabId] || 'แผงควบคุม';
            if (pageSubtitle) pageSubtitle.textContent = subtitles[tabId] || '';

            // Smooth scroll to top on mobile tab switch
            if (typeof window !== 'undefined' && window.innerWidth <= 768) {
                window.scrollTo({ top: 0, behavior: 'smooth' });
            }

            // Run tab specific updates
            if (tabId === 'salary') {
                renderSalaryTable();
            } else if (tabId === 'history') {
                renderHistoryList();
            } else if (tabId === 'expenses') {
                renderExpensesInputs();
            } else if (tabId === 'settings') {
                if (typeof resetSettingsView === 'function') resetSettingsView();
            }
        });
    });
}

function initTheme() {
    const themeToggleBtn = document.getElementById('themeToggle');
    const themeToggleText = document.getElementById('themeToggleText');
    const htmlElement = document.documentElement;

    // Load theme from localStorage
    const savedTheme = localStorage.getItem('salary_hub_theme') || 'dark';
    htmlElement.setAttribute('data-theme', savedTheme);
    if (themeToggleText) {
        themeToggleText.textContent = savedTheme === 'dark' ? 'โหมดสว่าง' : 'โหมดมืด';
    }

    const mobileThemeToggle = document.getElementById('mobileThemeToggle');
    if (mobileThemeToggle) {
        mobileThemeToggle.addEventListener('click', () => {
            if (themeToggleBtn) themeToggleBtn.click();
        });
    }

    if (themeToggleBtn) {
        themeToggleBtn.addEventListener('click', () => {
            const currentTheme = htmlElement.getAttribute('data-theme');
            const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
            
            htmlElement.setAttribute('data-theme', newTheme);
            localStorage.setItem('salary_hub_theme', newTheme);
            
            if (themeToggleText) {
                themeToggleText.textContent = newTheme === 'dark' ? 'โหมดสว่าง' : 'โหมดมืด';
            }
            
            // Re-render chart to adapt colors
            updateChart();
            showToast(`เปลี่ยนเป็น${newTheme === 'dark' ? 'โหมดมืด' : 'โหมดสว่าง'}แล้ว`, "success");
        });
    }
}

// ==========================================================================
// 6. Calculation Engine (Excel Formula Mirroring)
// ==========================================================================

let calculations = {
    dailyRate: 0,
    baseWagePay: 0,
    halfDayDeduction: 0,
    halfDays: 0,
    otRateNormal: 0,
    otHoursNormal: 0,
    otPayNormal: 0,
    
    weekendStdRate: 0,
    weekendStdHours: 0,
    weekendStdPay: 0,
    
    weekendOtRate: 0,
    weekendOtHours: 0,
    weekendOtPay: 0,
    
    shiftPay: 0,
    breakfastPay: 0,
    otFoodPay: 0,
    travelPay: 0,
    targetPay: 0,
    
    rentPay: 0,
    diligencePay: 0,
    incentivePay: 0,
    bonusPay: 0,
    
    totalRevenue: 0,
    totalExpenses: 0,
    socialSecurity: 0,
    netBalance: 0,
    savingsRate: 0
};

// 6.1 Input validation
function validatePayrollInputs(config, inputs) {
    const errors = [];
    const nonNegativeConfig = [
        'baseSalary', 'baseDays', 'shiftRate', 'breakfastRate', 'otFoodRate',
        'travelRate', 'targetRate', 'rentRate', 'diligenceRate', 'incentiveRate',
        'standardHours', 'otHoursPerDay', 'mulOtNormal', 'mulWeekendStd',
        'mulWeekendOt', 'socialSecurity'
    ];
    const nonNegativeInputs = ['daysWorked', 'halfDays', 'otDays', 'weekendDays', 'shiftDays', 'bonus'];

    nonNegativeConfig.forEach(key => {
        if (!Number.isFinite(Number(config[key])) || Number(config[key]) < 0) {
            errors.push('อัตรา ' + key + ' ต้องเป็นตัวเลขไม่ติดลบ');
        }
    });
    nonNegativeInputs.forEach(key => {
        if (!Number.isFinite(Number(inputs[key] ?? 0)) || Number(inputs[key] ?? 0) < 0) {
            errors.push('ข้อมูล ' + key + ' ต้องเป็นตัวเลขไม่ติดลบ');
        }
    });

    if (Array.isArray(config.customRates)) {
        config.customRates.forEach((cr, idx) => {
            const val = Number(cr && cr.rate);
            if (!Number.isFinite(val) || val < 0) {
                errors.push('อัตราเพิ่มเติมรายการที่ ' + (idx + 1) + ' ต้องเป็นตัวเลขไม่ติดลบ');
            }
        });
    }

    if (!Number.isFinite(Number(config.baseDays)) || Number(config.baseDays) <= 0) errors.push('ตัวหารจำนวนวันต้องมากกว่า 0');
    if (!Number.isFinite(Number(config.standardHours)) || Number(config.standardHours) <= 0) errors.push('ชั่วโมงทำงานมาตรฐานต้องมากกว่า 0');
    if (Number(inputs.otDays) > MAX_OT_DAYS) errors.push('จำนวนวันที่ทำโอที (จ-ศ) ต้องไม่เกิน ' + MAX_OT_DAYS + ' วัน');
    if (Number(inputs.weekendDays) > MAX_WEEKEND_DAYS) errors.push('วันทำงานวันหยุด (ส-อา) ต้องไม่เกิน ' + MAX_WEEKEND_DAYS + ' วัน');
    return errors;
}

// 6.2 Core payroll calculation
function calculatePayroll(c, i, expenses) {
    const safeConfig = (c && typeof c === 'object') ? c : DEFAULT_CONFIG;
    const safeInputs = (i && typeof i === 'object') ? i : DEFAULT_INPUTS;
    const safeExpenses = Array.isArray(expenses) ? expenses : [];
    const safeNum = (v, fallback = 0) => {
        const n = Number(v);
        return Number.isFinite(n) ? n : fallback;
    };
    const safeNonNeg = (v, fallback = 0) => Math.max(0, safeNum(v, fallback));

    const daysWorkedCount = safeNonNeg(safeInputs.daysWorked);
    const halfDaysCount = safeNonNeg(safeInputs.halfDays);
    const otDaysCount = safeNonNeg(safeInputs.otDays);
    const weekendDaysCount = safeNonNeg(safeInputs.weekendDays);
    const shiftDaysCount = safeNonNeg(safeInputs.shiftDays);
    const bonusAmount = safeNonNeg(safeInputs.bonus);

    const hasIncomeInput =
        daysWorkedCount > 0 ||
        halfDaysCount > 0 ||
        otDaysCount > 0 ||
        weekendDaysCount > 0 ||
        shiftDaysCount > 0 ||
        bonusAmount > 0;

    const baseSalary = safeNonNeg(safeConfig.baseSalary);
    const baseDays = safeNum(safeConfig.baseDays, 0) > 0 ? safeNum(safeConfig.baseDays, 0) : 0;
    const standardHours = safeNum(safeConfig.standardHours, 0) > 0 ? safeNum(safeConfig.standardHours, 0) : 0;
    const otHoursPerDay = safeNonNeg(safeConfig.otHoursPerDay);
    const mulOtNormal = safeNonNeg(safeConfig.mulOtNormal);
    const mulWeekendStd = safeNonNeg(safeConfig.mulWeekendStd);
    const mulWeekendOt = safeNonNeg(safeConfig.mulWeekendOt);
    const socialSecurityRate = safeNonNeg(safeConfig.socialSecurity);

    const dailyRate = baseDays > 0 ? (baseSalary / baseDays) : 0;
    const hourlyRate = standardHours > 0 ? (dailyRate / standardHours) : 0;
    const halfDayDeduction = halfDaysCount * (dailyRate * 0.5);
    const baseWagePay = hasIncomeInput ? Math.max(0, baseSalary - halfDayDeduction) : 0;

    const result = {
        dailyRate: dailyRate,
        baseWagePay: baseWagePay,
        halfDayDeduction: halfDayDeduction,
        halfDays: halfDaysCount,
        otRateNormal: 0,
        otHoursNormal: otDaysCount * otHoursPerDay,
        otPayNormal: 0,
        weekendStdRate: 0,
        weekendStdHours: weekendDaysCount * standardHours,
        weekendStdPay: 0,
        weekendOtRate: 0,
        weekendOtHours: weekendDaysCount * otHoursPerDay,
        weekendOtPay: 0,
        shiftPay: shiftDaysCount * safeNonNeg(safeConfig.shiftRate),
        breakfastPay: (daysWorkedCount + halfDaysCount) * safeNonNeg(safeConfig.breakfastRate),
        otFoodPay: (otDaysCount + weekendDaysCount) * safeNonNeg(safeConfig.otFoodRate),
        travelPay: (daysWorkedCount + halfDaysCount) * safeNonNeg(safeConfig.travelRate),
        targetPay: daysWorkedCount * safeNonNeg(safeConfig.targetRate),
        rentPay: hasIncomeInput ? safeNonNeg(safeConfig.rentRate) : 0,
        diligencePay: hasIncomeInput ? safeNonNeg(safeConfig.diligenceRate) : 0,
        incentivePay: hasIncomeInput ? safeNonNeg(safeConfig.incentiveRate) : 0,
        bonusPay: bonusAmount,
        totalRevenue: 0,
        totalExpenses: 0,
        socialSecurity: hasIncomeInput ? socialSecurityRate : 0,
        netBalance: 0,
        savingsRate: 0
    };

    result.otRateNormal = hourlyRate * mulOtNormal;
    result.otPayNormal = result.otHoursNormal * result.otRateNormal;
    result.weekendStdRate = hourlyRate * mulWeekendStd;
    result.weekendStdPay = result.weekendStdHours * result.weekendStdRate;
    result.weekendOtRate = hourlyRate * mulWeekendOt;
    result.weekendOtPay = result.weekendOtHours * result.weekendOtRate;

    let customRatesPay = 0;
    const customRateItems = [];
    if (Array.isArray(safeConfig.customRates)) {
        safeConfig.customRates.forEach(cr => {
            if (!cr || typeof cr !== 'object') return;
            const rateVal = safeNonNeg(cr.rate);
            let pay = 0;
            let badge = '';
            if (cr.type === 'daily') {
                const totalWorkDays = daysWorkedCount + halfDaysCount;
                pay = totalWorkDays * rateVal;
                badge = (halfDaysCount > 0)
                    ? `${daysWorkedCount} วันทำงาน + ${halfDaysCount} วันลาครึ่งวัน`
                    : `${daysWorkedCount} วันทำงาน`;
            } else {
                pay = hasIncomeInput ? rateVal : 0;
                badge = 'รายเดือนคงที่';
            }
            customRatesPay += pay;
            customRateItems.push({
                id: cr.id,
                name: cr.name,
                icon: cr.icon || 'award',
                badge: badge,
                rate: cr.type === 'daily' ? `฿${rateVal.toLocaleString('th-TH')}/วัน` : `฿${rateVal.toLocaleString('th-TH')}/เดือน`,
                val: pay
            });
        });
    }

    result.customRateItems = customRateItems;
    result.customRatesPay = customRatesPay;

    result.totalRevenue =
        baseWagePay +
        result.otPayNormal +
        result.weekendStdPay +
        result.weekendOtPay +
        result.shiftPay +
        result.breakfastPay +
        result.otFoodPay +
        result.travelPay +
        result.targetPay +
        result.rentPay +
        result.diligencePay +
        result.incentivePay +
        result.bonusPay +
        customRatesPay;

    const sumUserExpenses = safeExpenses.reduce((sum, item) => sum + safeNonNeg(item && item.value), 0);
    result.totalExpenses = sumUserExpenses + result.socialSecurity;
    result.netBalance = result.totalRevenue - result.totalExpenses;
    result.savingsRate = result.totalRevenue > 0
        ? (result.netBalance / result.totalRevenue) * 100
        : 0;

    return result;
}

// 6.3 Recalculation, history sync & side effects
function calculateAll() {
    calculations = calculatePayroll(state.config, state.inputs, state.expenses);

    // Auto-sync current month into history if revenue exists
    syncCurrentMonthToHistory();

    // Update UI elements
    updateDashboardUI();
    updateDetailPills();
    if (typeof renderSalaryTable === 'function') renderSalaryTable();
    if (typeof updateSavingsGoalUI === 'function') updateSavingsGoalUI();
    if (typeof updateTaxEstimatorUI === 'function') updateTaxEstimatorUI();
}

// 6.4 Dashboard/UI updates
function updateDashboardUI() {
    const totalRevEl = document.getElementById('kpiTotalRevenue');
    const totalExpEl = document.getElementById('kpiTotalExpenses');
    const netBalEl = document.getElementById('kpiNetBalance');
    
    animateNumber(totalRevEl, calculations.totalRevenue);
    animateNumber(totalExpEl, calculations.totalExpenses);
    animateNumber(netBalEl, calculations.netBalance);

    // Expenses Percentage
    const expPercent = calculations.totalRevenue > 0 ? ((calculations.totalExpenses / calculations.totalRevenue) * 100).toFixed(1) : 0;
    const expPercentEl = document.getElementById('kpiExpensesPercent');
    const expProgressEl = document.getElementById('kpiExpensesProgress');
    if (expPercentEl) expPercentEl.textContent = `${expPercent}%`;
    if (expProgressEl) expProgressEl.style.width = `${Math.min(expPercent, 100)}%`;

    // Balance Percentage
    const balPercent = calculations.totalRevenue > 0 ? ((calculations.netBalance / calculations.totalRevenue) * 100).toFixed(1) : 0;
    const balPercentEl = document.getElementById('kpiBalancePercent');
    const balProgressEl = document.getElementById('kpiBalanceProgress');
    if (balPercentEl) balPercentEl.textContent = `${balPercent}%`;
    if (balProgressEl) balProgressEl.style.width = `${Math.max(Math.min(balPercent, 100), 0)}%`;

    // Sidebar/Mini Stats update (if present)
    const miniSavingsEl = document.getElementById('miniSavingsRate');
    if (miniSavingsEl) miniSavingsEl.textContent = `${calculations.savingsRate.toFixed(2)}%`;
    
    // Essential expenses: Total expenses - optional savings if configured in expense items
    const savingsExpenseItem = state.expenses.find(e => e.id === 'exp_savings');
    const essentialVal = calculations.totalExpenses - (savingsExpenseItem ? Number(savingsExpenseItem.value || 0) : 0);
    const miniEssentialEl = document.getElementById('miniEssentialExpenses');
    if (miniEssentialEl) miniEssentialEl.textContent = `฿${essentialVal.toLocaleString('th-TH', { minimumFractionDigits: 2 })}`;

    // Tab Expenses summary bar sync
    const expSumRevenue = document.getElementById('expSumRevenue');
    if (expSumRevenue) expSumRevenue.textContent = calculations.totalRevenue.toLocaleString('th-TH', { minimumFractionDigits: 2 });
    const expSumExpenses = document.getElementById('expSumExpenses');
    if (expSumExpenses) expSumExpenses.textContent = calculations.totalExpenses.toLocaleString('th-TH', { minimumFractionDigits: 2 });
    const expSumBalance = document.getElementById('expSumBalance');
    if (expSumBalance) expSumBalance.textContent = calculations.netBalance.toLocaleString('th-TH', { minimumFractionDigits: 2 });

    // Slider counters text info sync
    const otHoursEl = document.getElementById('textTotalOtHours');
    const weekendOtHoursEl = document.getElementById('textWeekendOtHours');
    if (otHoursEl) otHoursEl.textContent = calculations.otHoursNormal;
    if (weekendOtHoursEl) weekendOtHoursEl.textContent = calculations.weekendOtHours;
}

// Update the formulas help text rates dynamically
function updateDetailPills() {
    document.querySelectorAll('.calc-rate-daily').forEach(el => el.textContent = calculations.dailyRate.toFixed(2));
    document.querySelectorAll('.calc-rate-ot-normal').forEach(el => el.textContent = calculations.otRateNormal.toFixed(2));
    document.querySelectorAll('.calc-rate-weekend-std').forEach(el => el.textContent = calculations.weekendStdRate.toFixed(2));
    document.querySelectorAll('.calc-rate-weekend-ot').forEach(el => el.textContent = calculations.weekendOtRate.toFixed(2));
    
    document.querySelectorAll('.hl-work-days').forEach(el => el.textContent = state.inputs.daysWorked + (state.inputs.halfDays ? ' (+ลา ' + state.inputs.halfDays + ')' : ''));
    document.querySelectorAll('.hl-ot-days').forEach(el => el.textContent = state.inputs.otDays + state.inputs.weekendDays);
}

// Animate numbers smoothly
const animateRafMap = new WeakMap();

function animateNumber(element, targetValue) {
    if (!element) return;

    const prevRaf = animateRafMap.get(element);
    if (prevRaf) cancelAnimationFrame(prevRaf);

    const safeTarget = Number.isFinite(Number(targetValue)) ? Number(targetValue) : 0;
    const duration = 800; // ms
    const startTime = performance.now();
    const startValue = parseFloat(String(element.textContent || '').replace(/,/g, '')) || 0;

    function update(currentTime) {
        const elapsed = currentTime - startTime;
        if (elapsed >= duration) {
            element.textContent = safeTarget.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            animateRafMap.delete(element);
        } else {
            const progress = elapsed / duration;
            // Ease out cubic
            const easedProgress = 1 - Math.pow(1 - progress, 3);
            const value = startValue + (safeTarget - startValue) * easedProgress;
            element.textContent = value.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            animateRafMap.set(element, requestAnimationFrame(update));
        }
    }
    animateRafMap.set(element, requestAnimationFrame(update));
}

// ==========================================================================
// 7. Data Rendering Modules (Tables, Inputs, Logs)
// ==========================================================================

// 7.1 Salary breakdown
function renderSalaryTable() {
    const tbody = document.querySelector('#salaryBreakdownTable tbody');
    const mobileContainer = document.getElementById('salaryMobileCards');
    const totalEl = document.getElementById('tableTotalRevenue');

    const c = state.config;
    const i = state.inputs;

    const items = [
        {
            name: 'ฐานเงินเดือน',
            icon: 'banknote',
            badge: (i.halfDays > 0)
                ? `${c.baseDays} วันปกติ (ลาครึ่งวัน ${i.halfDays} วัน หัก ฿${(calculations.halfDayDeduction || 0).toFixed(2)})`
                : `${c.baseDays} วันปกติ`,
            rate: `฿${c.baseSalary.toLocaleString('th-TH')}`,
            val: calculations.baseWagePay ?? 0
        },
        {
            name: 'โอที จ-ศ',
            icon: 'clock',
            badge: `${i.otDays} วัน (${calculations.otHoursNormal} ชม.)`,
            rate: `฿${calculations.otRateNormal.toFixed(2)}/ชม.`,
            val: calculations.otPayNormal
        },
        {
            name: 'วันหยุด ส-อา',
            icon: 'calendar-check',
            badge: `${i.weekendDays} วัน (${calculations.weekendStdHours} ชม.)`,
            rate: `฿${calculations.weekendStdRate.toFixed(2)}/ชม.`,
            val: calculations.weekendStdPay
        },
        {
            name: 'โอทีวันหยุด ส-อา',
            icon: 'sparkles',
            badge: `${i.weekendDays} วัน (${calculations.weekendOtHours} ชม.)`,
            rate: `฿${calculations.weekendOtRate.toFixed(2)}/ชม.`,
            val: calculations.weekendOtPay
        },
        {
            name: 'ค่ากะพิเศษ',
            icon: 'moon',
            badge: `${i.shiftDays} วัน`,
            rate: `฿${c.shiftRate.toLocaleString('th-TH')}/วัน`,
            val: calculations.shiftPay
        },
        {
            name: 'ค่าอาหารเช้า',
            icon: 'coffee',
            badge: (i.halfDays > 0)
                ? `${i.daysWorked} วันทำงาน + ${i.halfDays} วันลาครึ่งวัน`
                : `${i.daysWorked} วันทำงาน`,
            rate: `฿${c.breakfastRate.toLocaleString('th-TH')}/วัน`,
            val: calculations.breakfastPay
        },
        {
            name: 'ค่าอาหารโอที',
            icon: 'utensils',
            badge: `${i.otDays + i.weekendDays} วันมีโอที`,
            rate: `฿${c.otFoodRate.toLocaleString('th-TH')}/วัน`,
            val: calculations.otFoodPay
        },
        {
            name: 'ค่าเดินทาง',
            icon: 'car',
            badge: (i.halfDays > 0)
                ? `${i.daysWorked} วันทำงาน + ${i.halfDays} วันลาครึ่งวัน`
                : `${i.daysWorked} วันทำงาน`,
            rate: `฿${c.travelRate.toLocaleString('th-TH')}/วัน`,
            val: calculations.travelPay
        },
        {
            name: 'ค่าเป้าหมาย',
            icon: 'target',
            badge: (i.halfDays > 0)
                ? `${i.daysWorked} วันทำงานเต็มวัน (ลาครึ่งวันไม่ได้)`
                : `${i.daysWorked} วันทำงาน`,
            rate: `฿${c.targetRate.toLocaleString('th-TH')}/วัน`,
            val: calculations.targetPay
        },
        {
            name: 'ค่าเช่าบ้าน',
            icon: 'home',
            badge: 'รายเดือนคงที่',
            rate: `฿${c.rentRate.toLocaleString('th-TH')}/เดือน`,
            val: calculations.rentPay
        },
        {
            name: 'เบี้ยขยัน',
            icon: 'award',
            badge: 'รายเดือนคงที่',
            rate: `฿${c.diligenceRate.toLocaleString('th-TH')}/เดือน`,
            val: calculations.diligencePay
        },
        {
            name: 'ค่า Incentive',
            icon: 'trending-up',
            badge: 'รายเดือนคงที่',
            rate: `฿${c.incentiveRate.toLocaleString('th-TH')}/เดือน`,
            val: calculations.incentivePay
        },
        {
            name: 'โบนัสพิเศษ',
            icon: 'gift',
            badge: 'ตามผลงาน',
            rate: 'ระบุเพิ่มเติม',
            val: calculations.bonusPay
        }
    ];

    if (Array.isArray(calculations.customRateItems)) {
        calculations.customRateItems.forEach(cr => {
            items.splice(items.length - 1, 0, {
                name: cr.name,
                icon: cr.icon || 'award',
                badge: cr.badge,
                rate: cr.rate,
                val: cr.val
            });
        });
    }

    // 1. Render Desktop Table
    if (tbody) {
        tbody.innerHTML = items.map(item => `
            <tr>
                <td>
                    <div class="table-item-name">
                        <i data-lucide="${escapeHtml(item.icon)}"></i>
                        <strong>${escapeHtml(item.name)}</strong>
                    </div>
                </td>
                <td><span class="cell-pill">${escapeHtml(item.badge)}</span></td>
                <td><span class="cell-rate">${escapeHtml(item.rate)}</span></td>
                <td class="text-right cell-val">฿${Number(item.val || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            </tr>
        `).join('');
    }

    // 2. Render Mobile Cards
    if (mobileContainer) {
        mobileContainer.innerHTML = items.map(item => {
            const valNum = Number(item.val || 0);
            const hasVal = valNum > 0;
            return `
            <div class="salary-card-item ${hasVal ? 'has-value' : 'is-zero'}">
                <div class="salary-card-head">
                    <div class="salary-item-icon">
                        <i data-lucide="${escapeHtml(item.icon)}"></i>
                    </div>
                    <span class="salary-item-title">${escapeHtml(item.name)}</span>
                </div>
                <div class="salary-card-body">
                    <span class="salary-item-badge">${escapeHtml(item.badge)}</span>
                    <span class="salary-item-rate">${escapeHtml(item.rate)}</span>
                </div>
                <div class="salary-card-foot">
                    <span class="salary-foot-label">รวม</span>
                    <span class="salary-item-amount">฿${valNum.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                </div>
            </div>
        `;
        }).join('');
    }

    // 3. Update Total Revenue
    if (totalEl) {
        totalEl.textContent = calculations.totalRevenue.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    initLucideIcons();
}

// 7.2 Expenses
function renderExpensesInputs() {
    const container = document.getElementById('expensesInputContainer');
    if (!container) return;

    const expenseColors = [
        { color: '#3b82f6', bg: 'rgba(59, 130, 246, 0.12)' },   // Blue (Car)
        { color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.12)' },  // Amber (Gas)
        { color: '#eab308', bg: 'rgba(234, 179, 8, 0.12)' },   // Yellow (Electricity)
        { color: '#ef4444', bg: 'rgba(239, 68, 68, 0.12)' },   // Red (Food)
        { color: '#06b6d4', bg: 'rgba(6, 182, 212, 0.12)' },   // Cyan (Internet)
        { color: '#10b981', bg: 'rgba(16, 185, 129, 0.12)' },  // Emerald (Savings)
        { color: '#f43f5e', bg: 'rgba(244, 63, 94, 0.12)' },   // Rose (Family)
        { color: '#8b5cf6', bg: 'rgba(139, 92, 246, 0.12)' },  // Violet (Personal)
        { color: '#ec4899', bg: 'rgba(236, 72, 153, 0.12)' },  // Pink (Extra)
        { color: '#64748b', bg: 'rgba(100, 116, 139, 0.12)' }  // Slate (Other)
    ];

    let html = '';
    state.expenses.forEach((item, index) => {
        const theme = expenseColors[index % expenseColors.length];
        const safeId = escapeHtml(item.id);
        const safeIdJs = escapeJsAttr(item.id);
        const safeLabel = escapeHtml(item.label);
        const safeIcon = escapeHtml(item.icon || 'circle-dollar-sign');
        const safeVal = Math.max(0, Number(item.value) || 0);
        const iconMarkup = `
            <div class="expense-icon-badge" style="background: ${theme.bg}; color: ${theme.color};">
                <i data-lucide="${safeIcon}"></i>
            </div>
        `;
        
        const deleteBtn = `<button class="delete-expense-btn" onclick="deleteExpenseItem('${safeIdJs}')" title="ลบรายการนี้" aria-label="ลบรายการ ${safeLabel}"><i data-lucide="trash-2"></i></button>`;

        html += `
            <div class="expense-row-item" id="card_${safeId}" style="--accent-border: ${theme.color};">
                <div class="expense-row-left">
                    ${iconMarkup}
                    <div class="expense-row-info">
                        <label for="inp_${safeId}" class="expense-row-label" title="${safeLabel}">${safeLabel}</label>
                    </div>
                </div>
                <div class="expense-row-right">
                    <div class="input-with-icon expense-row-input">
                        <span class="prefix">฿</span>
                        <input type="number" id="inp_${safeId}" min="0" value="${safeVal}" onfocus="this.select()" onchange="updateExpenseValue('${safeIdJs}', this.value)" placeholder="0">
                    </div>
                    ${deleteBtn}
                </div>
            </div>
        `;
    });
    
    // Include Social Security in the expenses display as a read-only settings mirror
    const ssColor = { color: '#0ea5e9', bg: 'rgba(14, 165, 233, 0.12)' };
    html += `
        <div class="expense-row-item read-only" style="--accent-border: ${ssColor.color};">
            <div class="expense-row-left">
                <div class="expense-icon-badge" style="background: ${ssColor.bg}; color: ${ssColor.color};">
                    <i data-lucide="shield-check"></i>
                </div>
                <div class="expense-row-info">
                    <label class="expense-row-label">ประกันสังคม (หักอัตโนมัติ)</label>
                    <span class="expense-row-subtext">คำนวณจากตั้งค่าระบบ</span>
                </div>
            </div>
            <div class="expense-row-right">
                <div class="input-with-icon expense-row-input">
                    <span class="prefix">฿</span>
                    <input type="number" value="${state.config.socialSecurity}" disabled style="opacity: 0.85; background: rgba(0,0,0,0.06);">
                </div>
                <div class="expense-row-spacer" aria-hidden="true"></div>
            </div>
        </div>
    `;

    container.innerHTML = html;
    initLucideIcons();
}

function updateExpenseValue(id, val) {
    const item = state.expenses.find(e => e.id === id);
    if (item) {
        item.value = Math.max(0, Number(val) || 0);
        calculateAll();
        updateChart();
        saveDataToLocalStorage();
    }
}

function deleteExpenseItem(id) {
    state.expenses = state.expenses.filter(e => e.id !== id);
    calculateAll();
    updateChart();
    renderExpensesInputs();
    saveDataToLocalStorage();
    showToast("ลบหมวดหมู่รายจ่ายสำเร็จ", "success");
}

// 7.3 History list & records
function renderHistoryList() {
    renderAnnualSummary();
    if (typeof updateTaxEstimatorUI === 'function') {
        updateTaxEstimatorUI();
    }
    const container = document.getElementById('historyListContainer');
    if (!container) return;

    if (state.history.length === 0) {
        container.innerHTML = `
            <div class="history-empty-state">
                <div class="history-empty-visual"><i data-lucide="folder-open"></i></div>
                <h4>ยังไม่มีประวัติรายเดือน</h4>
                <p>เมื่อมีรายรับในเดือนนั้น ระบบจะบันทึกประวัติให้อัตโนมัติ</p>
            </div>
        `;
        initLucideIcons();
        return;
    }

    // เรียงจากเดือนมกราคมไปธันวาคม และเรียงปีจากเก่าไปใหม่
    let sortedHistory = [...state.history].sort((a, b) => getThaiMonthSortKey(a.month) - getThaiMonthSortKey(b.month));

    let html = '';
    sortedHistory.forEach((record) => {
        if (!record || typeof record !== 'object') return;
        const recInputs = (record.inputs && typeof record.inputs === 'object') ? record.inputs : {};
        const recConfig = (record.config && typeof record.config === 'object') ? record.config : DEFAULT_CONFIG;
        const otHrsPerDay = Number(recConfig.otHoursPerDay ?? DEFAULT_CONFIG.otHoursPerDay) || 0;
        const wkdayOtHrs = (Number(recInputs.otDays) || 0) * otHrsPerDay;
        const wkndOtHrs = (Number(recInputs.weekendDays) || 0) * otHrsPerDay;
        const totalOtHrs = wkdayOtHrs + wkndOtHrs;
        const totalRev = Number(record.totalRevenue) || 0;
        const totalExp = Number(record.totalExpenses) || 0;
        const netBal = Number(record.netBalance) || 0;
        const balanceClass = netBal >= 0 ? 'is-positive' : 'is-negative';
        const safeId = escapeHtml(record.id);
        const safeIdJs = escapeJsAttr(record.id);
        const safeMonth = escapeHtml(record.month || '');
        const daysWorked = Number(recInputs.daysWorked) || 0;

        html += `
            <article class="history-card ${balanceClass}" id="history_${safeId}">
                <div class="history-card-top">
                    <div class="history-month">
                        <div class="history-month-meta">
                            <span class="history-month-name">${safeMonth}</span>
                            <div class="history-badges">
                                <span class="history-chip days">${daysWorked} วัน</span>
                                <span class="history-chip ot">OT ${totalOtHrs} ชม.</span>
                            </div>
                        </div>
                        <div class="history-card-actions actions">
                            <button class="btn btn-secondary btn-sm history-action-btn btn-danger-action" onclick="deleteHistoryRecord('${safeIdJs}')" title="ลบบันทึกเดือนนี้" aria-label="ลบบันทึกของ ${safeMonth}">
                                <i data-lucide="trash-2"></i>
                            </button>
                        </div>
                    </div>
                </div>
                <div class="history-card-stats history-metrics-group">
                    <div class="history-stat income val-income">
                        <span class="lbl">รายรับ</span>
                        <span class="val">฿${totalRev.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                    </div>
                    <div class="history-stat expense val-expense">
                        <span class="lbl">รายจ่าย</span>
                        <span class="val">฿${totalExp.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                    </div>
                    <div class="history-stat balance val-balance">
                        <span class="lbl">คงเหลือ</span>
                        <span class="val">฿${netBal.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                    </div>
                </div>
            </article>
        `;
    });

    container.innerHTML = html;
    initLucideIcons();
}

function loadHistoryRecord(id) {
    const record = state.history.find(h => h.id === id);
    if (!record) return;

    // Deep copy settings and inputs
    state.config = JSON.parse(JSON.stringify(record.config));
    state.inputs = JSON.parse(JSON.stringify(record.inputs));
    if (record.expenses) {
        state.expenses = cloneExpenses(record.expenses);
    }
    state.currentMonth = record.month;
    persistCurrentMonth();
    saveCurrentMonthData();

    // Sync input sliders and textboxes
    syncSlidersToState();
    syncSettingsInputs();

    // Recalculate and update
    calculateAll();
    updateChart();
    renderExpensesInputs();
    renderSalaryTable();

    // Select month in selector
    const monthSelect = document.getElementById('currentMonthSelect');
    if (monthSelect) monthSelect.value = record.month;

    showToast(`โหลดประวัติการรับเงินของ "${record.month}" สำเร็จ`, "success");
    
    // Jump to dashboard
    document.querySelector('.menu-item[data-tab="dashboard"]').click();
}

function deleteHistoryRecord(id) {
    const recordToDelete = state.history.find(h => h.id === id);
    if (!recordToDelete) return;

    if (confirm(`คุณแน่ใจว่าต้องการลบบันทึกประวัติของ "${recordToDelete.month}" หรือไม่?`)) {
        const deletedMonth = recordToDelete.month;
        state.history = state.history.filter(h => h.id !== id);

        // Delete from monthly data as well
        delete state.monthlyData[deletedMonth];

        // If deleting the currently active month, reset or switch to another month
        if (deletedMonth === state.currentMonth) {
            state.inputs = cloneInputs(DEFAULT_INPUTS);
            const remainingMonths = Object.keys(state.monthlyData);
            const nextMonth = remainingMonths.length > 0
                ? remainingMonths.sort((a, b) => getThaiMonthSortKey(b) - getThaiMonthSortKey(a))[0]
                : getCurrentPayPeriodMonth();

            state.currentMonth = nextMonth;
            if (!state.monthlyData[nextMonth]) {
                state.monthlyData[nextMonth] = createBlankMonthData();
            }
            applyMonthData(nextMonth, state.expenses);
            populateMonthSelector(nextMonth);
            syncSlidersToState();
            calculateAll();
            updateChart();
            renderSalaryTable();
        } else {
            populateMonthSelector(state.currentMonth);
        }

        saveDataToLocalStorage();
        renderHistoryList();
        if (typeof updateTaxEstimatorUI === 'function') {
            updateTaxEstimatorUI();
        }
        showToast(`ลบบันทึกประวัติของ "${deletedMonth}" เสร็จสิ้น`, "success");
    }
}

function deleteCurrentMonth() {
    const month = state.currentMonth;
    if (!month) return;

    if (confirm(`คุณแน่ใจว่าต้องการลบข้อมูลและบันทึกทั้งหมดของ "${month}" ใช่หรือไม่?`)) {
        // 1. Remove from history
        state.history = state.history.filter(h => h.month !== month);

        // 2. Remove from monthlyData
        delete state.monthlyData[month];

        // 3. Reset inputs
        state.inputs = cloneInputs(DEFAULT_INPUTS);

        // 4. Find another available month or fallback
        const remainingMonths = Object.keys(state.monthlyData).filter(m => m !== month);
        const nextMonth = remainingMonths.length > 0
            ? remainingMonths.sort((a, b) => getThaiMonthSortKey(b) - getThaiMonthSortKey(a))[0]
            : getCurrentPayPeriodMonth();

        state.currentMonth = nextMonth;
        if (!state.monthlyData[nextMonth]) {
            state.monthlyData[nextMonth] = createBlankMonthData();
        }
        applyMonthData(nextMonth, state.expenses);

        // 5. Update UI
        populateMonthSelector(nextMonth);
        syncSlidersToState();
        calculateAll();
        updateChart();
        renderSalaryTable();
        renderHistoryList();
        if (typeof updateSavingsGoalUI === 'function') updateSavingsGoalUI();
        if (typeof updateTaxEstimatorUI === 'function') updateTaxEstimatorUI();
        saveDataToLocalStorage();

        showToast(`ลบข้อมูลของ "${month}" เรียบร้อย`, "success");
    }
}

function syncCurrentMonthToHistory() {
    if (!state.currentMonth || !calculations || calculations.totalRevenue <= 0) return;

    const existingIndex = state.history.findIndex(h => h.month === state.currentMonth);
    const currentRecord = {
        id: existingIndex >= 0 ? state.history[existingIndex].id : 'rec_' + Date.now(),
        month: state.currentMonth,
        config: JSON.parse(JSON.stringify(state.config)),
        inputs: JSON.parse(JSON.stringify(state.inputs)),
        expenses: JSON.parse(JSON.stringify(state.expenses)),
        calendar: (state.monthlyData[state.currentMonth] && state.monthlyData[state.currentMonth].calendar) 
            ? JSON.parse(JSON.stringify(state.monthlyData[state.currentMonth].calendar)) 
            : {},
        totalRevenue: calculations.totalRevenue,
        totalExpenses: calculations.totalExpenses,
        netBalance: calculations.netBalance
    };

    if (existingIndex >= 0) {
        state.history[existingIndex] = currentRecord;
    } else {
        state.history.push(currentRecord);
    }

    if (typeof renderAnnualSummary === 'function') renderAnnualSummary();
}

// Sync slider handles on history load
function syncSlidersToState() {
    const i = state.inputs;
    const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = val;
    };

    setVal('inputDaysWorked', i.daysWorked || 0);
    setVal('inputDaysWorkedNum', i.daysWorked || 0);
    setVal('inputHalfDays', i.halfDays || 0);
    setVal('inputHalfDaysNum', i.halfDays || 0);
    setVal('inputOtdays', i.otDays || 0);
    setVal('inputOtdaysNum', i.otDays || 0);
    setVal('inputWeekendDays', i.weekendDays || 0);
    setVal('inputWeekendDaysNum', i.weekendDays || 0);
    setVal('inputShiftDays', i.shiftDays || 0);
    setVal('inputShiftDaysNum', i.shiftDays || 0);
    setVal('inputBonus', i.bonus || 0);
}

// Sync settings tab input values on load
function syncSettingsInputs() {
    const c = state.config;
    const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = val;
    };
    setVal('setBaseSalary', c.baseSalary);
    setVal('setBaseDays', c.baseDays);
    setVal('setShiftRate', c.shiftRate);
    setVal('setBreakfastRate', c.breakfastRate);
    setVal('setOtFoodRate', c.otFoodRate);
    setVal('setTravelRate', c.travelRate);
    setVal('setTargetRate', c.targetRate);
    setVal('setRentRate', c.rentRate);
    setVal('setDiligenceRate', c.diligenceRate);
    setVal('setIncentiveRate', c.incentiveRate);
    
    setVal('setStandardHours', c.standardHours);
    setVal('setOtHoursPerDay', c.otHoursPerDay);
    setVal('setMulOtNormal', c.mulOtNormal);
    setVal('setMulWeekendStd', c.mulWeekendStd);
    setVal('setMulWeekendOt', c.mulWeekendOt);
    setVal('setSocialSecurity', c.socialSecurity);
    renderCustomRatesInputs();
}

// ==========================================================================
// Custom Rate Management Functions (Global Scope)
// ==========================================================================

function openNewRateModal() {
    const rateModalEl = document.getElementById('newRateModal');
    if (rateModalEl) {
        rateModalEl.classList.add('active');
        if (document.body && document.body.classList) document.body.classList.add('modal-open');
        const nameEl = document.getElementById('newRateName');
        const valEl = document.getElementById('newRateValue');
        const typeEl = document.getElementById('newRateType');
        if (nameEl) {
            nameEl.value = '';
            setTimeout(() => nameEl.focus(), 80);
        }
        if (valEl) valEl.value = '';
        if (typeEl) typeEl.value = 'monthly';
    }
}

function closeNewRateModal() {
    const rateModalEl = document.getElementById('newRateModal');
    if (rateModalEl) {
        rateModalEl.classList.remove('active');
        if (document.body && document.body.classList && !document.querySelector('.modal.active')) {
            document.body.classList.remove('modal-open');
        }
    }
}

function saveNewCustomRateItem() {
    try {
        const nameEl = document.getElementById('newRateName');
        const valEl = document.getElementById('newRateValue');
        const typeEl = document.getElementById('newRateType');
        const iconEl = document.getElementById('newRateIcon');

        const name = nameEl ? nameEl.value.trim() : '';
        const type = (typeEl && typeEl.value) ? typeEl.value : 'monthly';
        const rate = valEl ? Math.max(0, Number(valEl.value) || 0) : 0;
        const icon = (iconEl && iconEl.value) ? iconEl.value : 'award';

        if (!name) {
            if (typeof showToast === 'function') {
                showToast('กรุณาระบุชื่อรายการเงินได้', 'error');
            } else {
                alert('กรุณาระบุชื่อรายการเงินได้');
            }
            if (nameEl) nameEl.focus();
            return;
        }

        if (!state.config) state.config = {};
        if (!Array.isArray(state.config.customRates)) {
            state.config.customRates = [];
        }

        const newId = 'rate_custom_' + Date.now();
        state.config.customRates.push({
            id: newId,
            name: name,
            type: type,
            rate: rate,
            icon: icon
        });

        // 1. Recalculate and update UI
        if (typeof calculateAll === 'function') calculateAll();
        if (typeof updateChart === 'function') updateChart();
        if (typeof renderSalaryTable === 'function') renderSalaryTable();
        if (typeof renderCustomRatesInputs === 'function') renderCustomRatesInputs();
        if (typeof saveDataToLocalStorage === 'function') saveDataToLocalStorage();
        
        // 2. Close modal
        closeNewRateModal();

        // 3. Feedback toast
        if (typeof showToast === 'function') {
            showToast(`เพิ่มอัตรา "${name}" สำเร็จเรียบร้อย`, 'success');
        }
    } catch (err) {
        console.error('Error saving custom rate:', err);
        closeNewRateModal();
        if (typeof showToast === 'function') {
            showToast('เกิดข้อผิดพลาดในการบันทึกอัตรา', 'error');
        }
    }
}

function updateCustomRateValue(id, val) {
    if (!state.config || !Array.isArray(state.config.customRates)) return;
    const item = state.config.customRates.find(r => r.id === id);
    if (item) {
        item.rate = Math.max(0, Number(val) || 0);
        if (typeof calculateAll === 'function') calculateAll();
        if (typeof updateChart === 'function') updateChart();
        if (typeof renderSalaryTable === 'function') renderSalaryTable();
        if (typeof saveDataToLocalStorage === 'function') saveDataToLocalStorage();
    }
}

function deleteCustomRateItem(id) {
    if (!state.config || !Array.isArray(state.config.customRates)) return;
    const target = state.config.customRates.find(r => r.id === id);
    const name = target ? target.name : 'รายการ';
    state.config.customRates = state.config.customRates.filter(r => r.id !== id);
    if (typeof calculateAll === 'function') calculateAll();
    if (typeof updateChart === 'function') updateChart();
    if (typeof renderSalaryTable === 'function') renderSalaryTable();
    if (typeof renderCustomRatesInputs === 'function') renderCustomRatesInputs();
    if (typeof saveDataToLocalStorage === 'function') saveDataToLocalStorage();
    if (typeof showToast === 'function') {
        showToast(`ลบรายการ "${name}" เรียบร้อยแล้ว`, "success");
    }
}

function renderCustomRatesInputs() {
    const listContainer = document.getElementById('customRatesListContainer');
    const dailyContainer = document.getElementById('customDailyRatesContainer');
    const monthlyContainer = document.getElementById('customMonthlyRatesContainer');

    const rates = (state.config && Array.isArray(state.config.customRates)) ? state.config.customRates : [];

    const renderCard = (item) => {
        const typeLabel = item.type === 'daily' ? 'บาท / วัน' : 'บาท / เดือน';
        const typeClass = item.type === 'daily' ? 'daily' : 'monthly';
        const safeId = escapeHtml(item.id);
        const safeIdJs = escapeJsAttr(item.id);
        const safeName = escapeHtml(item.name);
        const safeIcon = escapeHtml(item.icon || 'award');
        const safeRate = Math.max(0, Number(item.rate) || 0);
        return `
            <div class="rate-config-card custom-rate-card" id="rate_card_${safeId}">
                <div class="rate-config-header">
                    <div class="rate-config-icon custom"><i data-lucide="${safeIcon}"></i></div>
                    <div class="rate-config-meta">
                        <span class="rate-config-label">${safeName}</span>
                        <span class="rate-config-badge ${typeClass}">${typeLabel}</span>
                    </div>
                    <button type="button" class="delete-custom-rate-btn" onclick="deleteCustomRateItem('${safeIdJs}')" title="ลบรายการนี้">
                        <i data-lucide="trash-2"></i>
                    </button>
                </div>
                <div class="rate-config-input">
                    <div class="input-with-icon">
                        <span class="prefix">฿</span>
                        <input type="number" min="0" value="${safeRate}" onfocus="this.select()" onchange="updateCustomRateValue('${safeIdJs}', this.value)">
                    </div>
                </div>
            </div>
        `;
    };

    if (listContainer) {
        listContainer.innerHTML = rates.map(renderCard).join('');
    }

    if (dailyContainer) {
        const dailyRates = rates.filter(r => r.type === 'daily');
        dailyContainer.innerHTML = dailyRates.map(renderCard).join('');
    }

    if (monthlyContainer) {
        const monthlyRates = rates.filter(r => r.type !== 'daily');
        monthlyContainer.innerHTML = monthlyRates.map(renderCard).join('');
    }

    if (typeof updateSettingsMenuPreviews === 'function') updateSettingsMenuPreviews();

    initLucideIcons();
}

if (typeof window !== 'undefined') {
    window.openNewRateModal = openNewRateModal;
    window.closeNewRateModal = closeNewRateModal;
    window.saveNewCustomRateItem = saveNewCustomRateItem;
    window.deleteCustomRateItem = deleteCustomRateItem;
    window.updateCustomRateValue = updateCustomRateValue;
    window.renderCustomRatesInputs = renderCustomRatesInputs;
}

function refreshCurrentMonthUI() {
    syncSlidersToState();
    calculateAll();
    updateChart();
    renderExpensesInputs();
    renderCustomRatesInputs();
    renderSalaryTable();
    renderHistoryList();
}

// ==========================================================================
// 8. Event Handlers Configuration
// ==========================================================================

function initEventListeners() {
    // 1. Month Selector change
    const monthSelect = document.getElementById('currentMonthSelect');
    if (monthSelect) {
        monthSelect.addEventListener('change', (e) => {
            saveCurrentMonthData();
            state.currentMonth = e.target.value;
            applyMonthData(state.currentMonth, state.expenses);
            refreshCurrentMonthUI();
            saveDataToLocalStorage();
            showToast(`โหลดข้อมูลของ "${state.currentMonth}" แล้ว`, "success");
        });
    }

    // 2. Input sliders & corresponding compact numbers syncing
    const sliders = [
        { sId: 'inputDaysWorked', nId: 'inputDaysWorkedNum', key: 'daysWorked' },
        { sId: 'inputHalfDays', nId: 'inputHalfDaysNum', key: 'halfDays' },
        { sId: 'inputOtdays', nId: 'inputOtdaysNum', key: 'otDays' },
        { sId: 'inputWeekendDays', nId: 'inputWeekendDaysNum', key: 'weekendDays' },
        { sId: 'inputShiftDays', nId: 'inputShiftDaysNum', key: 'shiftDays' }
    ];

    sliders.forEach(pair => {
        const sliderEl = document.getElementById(pair.sId);
        const numEl = document.getElementById(pair.nId);

        if (sliderEl && numEl) {
            // Initial sync
            sliderEl.value = state.inputs[pair.key];
            numEl.value = state.inputs[pair.key];

            // Slider change
            sliderEl.addEventListener('input', (e) => {
                const val = Number(e.target.value);
                numEl.value = val;
                state.inputs[pair.key] = val;
                calculateAll();
                updateChart();
                saveDataToLocalStorage();
            });

            // Compact number change
            numEl.addEventListener('change', (e) => {
                let val = Number(e.target.value);
                const min = Number(sliderEl.min);
                const max = Number(sliderEl.max);
                
                // Constraints
                if (!Number.isFinite(val)) val = min;
                if (val < min) val = min;
                if (val > max) val = max;
                
                e.target.value = val;
                sliderEl.value = val;
                state.inputs[pair.key] = val;
                
                calculateAll();
                updateChart();
                saveDataToLocalStorage();
            });
        }
    });

    // Bonus input change
    const bonusInp = document.getElementById('inputBonus');
    if (bonusInp) {
        bonusInp.addEventListener('change', (e) => {
            state.inputs.bonus = Math.max(0, Number(e.target.value) || 0);
            e.target.value = state.inputs.bonus;
            calculateAll();
            updateChart();
            saveDataToLocalStorage();
        });
    }

    // 3. Save Record Button
    const saveBtn = document.getElementById('saveRecordBtn');
    if (saveBtn) {
        saveBtn.addEventListener('click', () => {
            // Check if month already exists in history
            const existingIndex = state.history.findIndex(h => h.month === state.currentMonth);
            
            const newRecord = {
                id: existingIndex >= 0 ? state.history[existingIndex].id : 'rec_' + Date.now(),
                month: state.currentMonth,
                config: JSON.parse(JSON.stringify(state.config)),
                inputs: JSON.parse(JSON.stringify(state.inputs)),
                expenses: JSON.parse(JSON.stringify(state.expenses)),
                calendar: (state.monthlyData[state.currentMonth] && state.monthlyData[state.currentMonth].calendar)
                    ? JSON.parse(JSON.stringify(state.monthlyData[state.currentMonth].calendar))
                    : {},
                totalRevenue: calculations.totalRevenue,
                totalExpenses: calculations.totalExpenses,
                netBalance: calculations.netBalance
            };

            if (existingIndex >= 0) {
                if (confirm(`พบข้อมูลของเดือน "${state.currentMonth}" บันทึกไว้อยู่แล้ว คุณต้องการบันทึกทับข้อมูลเดิมหรือไม่?`)) {
                    state.history[existingIndex] = newRecord;
                    showToast(`แก้ไขข้อมูลประจำเดือน "${state.currentMonth}" สำเร็จ`, "success");
                } else {
                    return;
                }
            } else {
                state.history.push(newRecord);
                showToast(`บันทึกรายรับ-รายจ่าย "${state.currentMonth}" เข้าสู่คลังประวัติแล้ว`, "success");
            }

            saveDataToLocalStorage();
            renderHistoryList();
        });
    }

    // 4. Settings saving (Functions for both Main & Calculation panels)
    function saveAllSettings() {
        const getNum = (id, fallback) => {
            const el = document.getElementById(id);
            if (!el || String(el.value).trim() === '') return fallback;
            const n = Number(el.value);
            return Number.isFinite(n) ? n : NaN;
        };

        const nextConfig = {
            ...state.config,
            baseSalary: getNum('setBaseSalary', state.config.baseSalary),
            baseDays: getNum('setBaseDays', state.config.baseDays),
            shiftRate: getNum('setShiftRate', state.config.shiftRate),
            breakfastRate: getNum('setBreakfastRate', state.config.breakfastRate),
            otFoodRate: getNum('setOtFoodRate', state.config.otFoodRate),
            travelRate: getNum('setTravelRate', state.config.travelRate),
            targetRate: getNum('setTargetRate', state.config.targetRate),
            rentRate: getNum('setRentRate', state.config.rentRate),
            diligenceRate: getNum('setDiligenceRate', state.config.diligenceRate),
            incentiveRate: getNum('setIncentiveRate', state.config.incentiveRate),
            standardHours: getNum('setStandardHours', state.config.standardHours),
            otHoursPerDay: getNum('setOtHoursPerDay', state.config.otHoursPerDay),
            mulOtNormal: getNum('setMulOtNormal', state.config.mulOtNormal),
            mulWeekendStd: getNum('setMulWeekendStd', state.config.mulWeekendStd),
            mulWeekendOt: getNum('setMulWeekendOt', state.config.mulWeekendOt),
            socialSecurity: getNum('setSocialSecurity', state.config.socialSecurity)
        };

        const validationErrors = validatePayrollInputs(nextConfig, state.inputs);
        if (validationErrors.length > 0) {
            syncSettingsInputs();
            showToast('บันทึกไม่ได้: ' + validationErrors[0], 'error');
            return;
        }

        state.config = nextConfig;
        calculateAll();
        updateChart();
        renderExpensesInputs();
        renderSalaryTable();
        if (typeof updateSavingsGoalUI === 'function') updateSavingsGoalUI();
        if (typeof updateTaxEstimatorUI === 'function') updateTaxEstimatorUI();
        saveDataToLocalStorage();
        updateSettingsMenuPreviews();
        showToast("บันทึกการตั้งค่าเสร็จสมบูรณ์", "success");
    }

    function resetAllSettings() {
        if (confirm("ต้องการกู้คืนอัตราแนะนำเริ่มต้นจากไฟล์ Excel ต้นฉบับหรือไม่?")) {
            const preservedSavings = (state.config && state.config.savings) ? { ...state.config.savings } : { ...DEFAULT_SAVINGS_CONFIG };
            const preservedTax = (state.config && state.config.tax) ? { ...state.config.tax } : { ...DEFAULT_TAX_CONFIG };
            state.config = {
                ...DEFAULT_CONFIG,
                customRates: [],
                savings: preservedSavings,
                tax: preservedTax
            };
            syncSettingsInputs();
            calculateAll();
            updateChart();
            renderExpensesInputs();
            renderSalaryTable();
            if (typeof updateSavingsGoalUI === 'function') updateSavingsGoalUI();
            if (typeof updateTaxEstimatorUI === 'function') updateTaxEstimatorUI();
            saveDataToLocalStorage();
            updateSettingsMenuPreviews();
            showToast("กู้คืนข้อมูลหลักเบื้องต้นแล้ว", "success");
        }
    }

    document.querySelectorAll('#settings-tab .settings-save-btn').forEach(btn => {
        btn.addEventListener('click', saveAllSettings);
    });

    document.querySelectorAll('#settings-tab .settings-reset-btn').forEach(btn => {
        btn.addEventListener('click', resetAllSettings);
    });
 
     // 7.1 Custom Rate modal event listeners
     const addRateBtn = document.getElementById('addNewRateBtn');
     const rateModalEl = document.getElementById('newRateModal');
     const closeRateModalBtn = document.getElementById('closeRateModalBtn');
     const cancelRateModalBtn = document.getElementById('cancelRateModalBtn');
     const saveNewRateBtn = document.getElementById('saveNewRateBtn');
 
     if (addRateBtn) addRateBtn.addEventListener('click', openNewRateModal);
     if (closeRateModalBtn) closeRateModalBtn.addEventListener('click', closeNewRateModal);
     if (cancelRateModalBtn) cancelRateModalBtn.addEventListener('click', closeNewRateModal);
     if (saveNewRateBtn) saveNewRateBtn.addEventListener('click', saveNewCustomRateItem);
 
     if (rateModalEl) {
         rateModalEl.addEventListener('click', (e) => {
             if (e.target === rateModalEl) closeNewRateModal();
         });
     }
 
     // 7. Custom Expense modal trigger
     const addExpenseBtn = document.getElementById('addNewExpenseBtn');
     const modalEl = document.getElementById('newExpenseModal');
     const closeModalBtn = document.getElementById('closeModalBtn');
     const cancelModalBtn = document.getElementById('cancelModalBtn');
     const saveNewExpenseBtn = document.getElementById('saveNewExpenseBtn');
 
     if (addExpenseBtn && modalEl) {
         addExpenseBtn.addEventListener('click', () => {
             modalEl.classList.add('active');
             if (document.body && document.body.classList) document.body.classList.add('modal-open');
             const lblEl = document.getElementById('newExpenseLabel');
             const valEl = document.getElementById('newExpenseValue');
             if (lblEl) lblEl.value = '';
             if (valEl) valEl.value = '';
             // รีเซ็ตไอคอนกลับตัวเลือกแรกทุกครั้งที่เปิดใหม่
             const iconSelect = document.getElementById('newExpenseIcon');
             if (iconSelect) iconSelect.selectedIndex = 0;
         });
     }
 
     const hideModal = () => {
         if (!modalEl) return;
         modalEl.classList.remove('active');
         if (document.body && document.body.classList && !document.querySelector('.modal.active')) {
             document.body.classList.remove('modal-open');
         }
     };
     if (closeModalBtn) closeModalBtn.addEventListener('click', hideModal);
     if (cancelModalBtn) cancelModalBtn.addEventListener('click', hideModal);
 
     if (saveNewExpenseBtn) {
         saveNewExpenseBtn.addEventListener('click', () => {
             const labelEl = document.getElementById('newExpenseLabel');
             const valEl = document.getElementById('newExpenseValue');
             const iconEl = document.getElementById('newExpenseIcon');
             const label = labelEl ? labelEl.value.trim() : '';
             const val = valEl ? Math.max(0, Number(valEl.value) || 0) : 0;
             const icon = iconEl ? iconEl.value : 'help-circle';
 
             if (!label) {
                 alert("กรุณากรอกชื่อหมวดหมู่รายจ่าย");
                 return;
             }
 
             const newId = 'exp_custom_' + Date.now();
             state.expenses.push({ id: newId, label, value: val, icon });
             
             calculateAll();
             updateChart();
             renderExpensesInputs();
             saveDataToLocalStorage();
             hideModal();
             showToast(`เพิ่มหมวดหมู่ "${label}" ในรายจ่ายเรียบร้อย`, "success");
         });
     }
 
     // Close Modal on clicking outside the card
     if (modalEl) {
         modalEl.addEventListener('click', (e) => {
             if (e.target === modalEl) hideModal();
         });
     }
 
     // 7. Clear All History
     const clearHistoryBtn = document.getElementById('clearHistoryBtn');
    if (clearHistoryBtn) {
        clearHistoryBtn.addEventListener('click', () => {
            if (confirm("คำเตือน: คุณต้องการลบประวัติการคำนวณรายเดือนที่บันทึกไว้ทั้งหมดใช่หรือไม่? ไม่สามารถกู้คืนกลับมาได้!")) {
                state.history = [];
                saveDataToLocalStorage();
                renderHistoryList();
                showToast("ล้างประวัติบันทึกทั้งหมดเรียบร้อยแล้ว", "success");
            }
        });
    }

    // 7.0 Annual Summary Accordion Collapsible Toggle
    const annualToggleBtn = document.getElementById('annualSummaryToggle');
    const annualBody = document.getElementById('annualSummary');
    const annualChevron = document.getElementById('annualChevronIcon');
    if (annualToggleBtn && annualBody) {
        annualToggleBtn.addEventListener('click', () => {
            const isExpanded = annualBody.style.display !== 'none';
            annualBody.style.display = isExpanded ? 'none' : 'grid';
            annualToggleBtn.setAttribute('aria-expanded', String(!isExpanded));
            if (annualChevron) {
                annualChevron.style.transform = isExpanded ? 'rotate(180deg)' : 'rotate(0deg)';
                annualChevron.style.transition = 'transform 0.25s ease';
            }
            if (typeof initLucideIcons === 'function') initLucideIcons();
        });
        annualToggleBtn.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                annualToggleBtn.click();
            }
        });
    }

    // 8. Sub charts tab selector
    const chartTabBtns = document.querySelectorAll('.sub-tab-btn');
    chartTabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            chartTabBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            state.activeChartType = btn.getAttribute('data-chart');
            updateChart();
        });
    });
}

// Toast display helper
let toastTimer = null;

// Toast display helper
function showToast(message, type = "success") {
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
    const toast = document.getElementById('appToast');
    const msgEl = document.getElementById('toastMessage');
    const iconEl = document.getElementById('toastIcon');

    if (!toast || !msgEl) return;

    if (toastTimer) {
        clearTimeout(toastTimer);
        toastTimer = null;
    }

    msgEl.textContent = message;
    
    // Style configurations based on theme colors
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    if (type === "success") {
        toast.style.borderColor = "var(--income-color)";
        if (iconEl) iconEl.setAttribute('data-lucide', 'check-circle');
    } else {
        toast.style.borderColor = "var(--expense-color)";
        if (iconEl) iconEl.setAttribute('data-lucide', 'alert-circle');
    }
    
    initLucideIcons();
    toast.classList.add('active');

    toastTimer = setTimeout(() => {
        toast.classList.remove('active');
        toastTimer = null;
    }, 3000);
}

// ==========================================================================
// 9. Interactive Charts (Chart.js Controller)
// ==========================================================================

// 9.1 Chart colors, config & rendering
function getChartColors() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    
    // Grid line and text colors matching theme specs
    return {
        textColor: isDark ? 'hsl(220, 14%, 72%)' : 'hsl(220, 15%, 40%)',
        gridColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)',
        expenseColors: [
            'hsl(355, 100%, 65%)', // Red/Pink
            'hsl(25, 100%, 60%)',  // Orange
            'hsl(45, 100%, 55%)',  // Amber
            'hsl(160, 85%, 45%)',  // Forest Green
            'hsl(200, 95%, 55%)',  // Sky Blue
            'hsl(235, 90%, 62%)',  // Indigo
            'hsl(268, 100%, 68%)', // Purple
            'hsl(300, 80%, 60%)',  // Fuchsia
            'hsl(330, 85%, 58%)'   // Pink Rose
        ],
        incomeColor: 'hsl(174, 100%, 41%)',
        balanceColor: 'hsl(268, 100%, 68%)',
        expenseSingle: 'hsl(355, 100%, 65%)'
    };
}

function initChart() {
    const canvas = document.getElementById('dashboardChart');
    if (!canvas) return;

    if (typeof Chart === 'undefined') {
        showToast('ไม่สามารถโหลดกราฟได้ กรุณาเปิดอินเทอร์เน็ตแล้วรีโหลดหน้า', 'error');
        return;
    }

    const ctx = canvas.getContext('2d');
    const colors = getChartColors();

    // Build data based on current state
    const chartConfig = getChartConfig(colors);
    
    // Create Chart
    state.chartInstance = new Chart(ctx, chartConfig);
}

function updateChart() {
    if (!state.chartInstance) return;

    const colors = getChartColors();
    const newConfig = getChartConfig(colors);

    state.chartInstance.type = newConfig.type;
    state.chartInstance.data = newConfig.data;
    state.chartInstance.options = newConfig.options;
    state.chartInstance.update();
}

function getChartConfig(colors) {
    // 1. Doughnut Chart: Expenses breakdown
    if (state.activeChartType === 'doughnut') {
        const dataItems = [];
        
        // Filter user non-zero expenses
        state.expenses.forEach(e => {
            if (e.value > 0) {
                dataItems.push({ label: e.label, val: e.value });
            }
        });

        // Add Social Security if non-zero
        if (state.config.socialSecurity > 0) {
            dataItems.push({ label: 'ประกันสังคม', val: state.config.socialSecurity });
        }

        // Default item if no expenses exist
        if (dataItems.length === 0) {
            dataItems.push({ label: 'ไม่มีค่าใช้จ่าย', val: 0.1 });
        }

        const labels = dataItems.map(d => d.label);
        const values = dataItems.map(d => d.val);

        return {
            type: 'doughnut',
            data: {
                labels: labels,
                datasets: [{
                    data: values,
                    backgroundColor: colors.expenseColors.slice(0, dataItems.length),
                    borderWidth: 1,
                    borderColor: 'rgba(22, 28, 45, 0.45)'
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'right',
                        labels: {
                            color: colors.textColor,
                            font: { family: 'Prompt', size: 11 }
                        }
                    },
                    tooltip: {
                        callbacks: {
                            label: function(context) {
                                let val = context.raw;
                                if (val === 0.1) val = 0;
                                return ` ${context.label}: ฿${val.toLocaleString()}`;
                            }
                        }
                    }
                },
                cutout: '68%'
            }
        };
    } 
    // 2. Bar Chart: Revenue vs Expenses vs Net Remaining
    else {
        return {
            type: 'bar',
            data: {
                labels: ['รายรับรวม', 'รายจ่ายรวม', 'คงเหลือสุทธิ'],
                datasets: [{
                    label: 'บาท',
                    data: [calculations.totalRevenue, calculations.totalExpenses, calculations.netBalance],
                    backgroundColor: [colors.incomeColor, colors.expenseSingle, colors.balanceColor],
                    borderRadius: 8,
                    borderWidth: 0,
                    barThickness: 32
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: {
                        grid: { display: false },
                        ticks: {
                            color: colors.textColor,
                            font: { family: 'Prompt', size: 12 }
                        }
                    },
                    y: {
                        grid: { color: colors.gridColor },
                        ticks: {
                            color: colors.textColor,
                            font: { family: 'Outfit', size: 10 }
                        }
                    }
                },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label: function(context) {
                                return ` ฿${context.raw.toLocaleString(undefined, {minimumFractionDigits: 2})}`;
                            }
                        }
                    }
                }
            }
        };
    }
}

// ==========================================================================
// 10. Progressive Web App (PWA) & Service Worker
// ==========================================================================

// 10.1 Service worker registration & install prompt
let deferredPwaPrompt = null;

function initServiceWorker() {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('./sw.js')
                .then((reg) => {
                    console.log('[PWA] Service Worker registered:', reg.scope);
                })
                .catch((err) => {
                    console.warn('[PWA] Service Worker registration failed:', err);
                });
        });
    }
}

function initPwaInstallPrompt() {
    const installBtns = document.querySelectorAll('.pwa-install-btn');
    if (typeof window === 'undefined') return;

    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredPwaPrompt = e;
        installBtns.forEach(btn => {
            btn.style.display = 'flex';
        });
    });

    installBtns.forEach(btn => {
        btn.addEventListener('click', async () => {
            if (!deferredPwaPrompt) return;
            deferredPwaPrompt.prompt();
            const { outcome } = await deferredPwaPrompt.userChoice;
            console.log('[PWA] Install prompt outcome:', outcome);
            deferredPwaPrompt = null;
            installBtns.forEach(b => { b.style.display = 'none'; });
        });
    });

    window.addEventListener('appinstalled', () => {
        installBtns.forEach(btn => { btn.style.display = 'none'; });
        showToast('ติดตั้ง SalaryHub ลงบนอุปกรณ์เรียบร้อยแล้ว!', 'success');
    });
}

// ==========================================================================
// 11. PIN Lock & Security Engine
// ==========================================================================

// 11.1 PIN security, lock overlay & setup state
let enteredLockPin = '';
let pinFailedAttempts = 0;
let pinLockoutUntil = 0;
const PIN_MAX_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 30 * 1000;

async function verifyCurrentPinPrompt(actionLabel) {
    if (!state.pinConfig || !state.pinConfig.enabled || !state.pinConfig.pinHash) return true;
    const now = Date.now();
    if (pinLockoutUntil > now) {
        const secs = Math.ceil((pinLockoutUntil - now) / 1000);
        showToast(`ป้อนรหัสผิดหลายครั้ง กรุณารออีก ${secs} วินาที`, 'error');
        return false;
    }
    const input = prompt(`กรุณากรอกรหัส PIN ปัจจุบันเพื่อ${actionLabel}`);
    if (input === null) return false;
    const hash = await hashPin(String(input));
    if (hash !== state.pinConfig.pinHash) {
        pinFailedAttempts += 1;
        if (pinFailedAttempts >= PIN_MAX_ATTEMPTS) {
            pinLockoutUntil = Date.now() + PIN_LOCKOUT_MS;
            pinFailedAttempts = 0;
            showToast('รหัส PIN ไม่ถูกต้องหลายครั้ง ระบบล็อกชั่วคราว 30 วินาที', 'error');
        } else {
            showToast('รหัส PIN ปัจจุบันไม่ถูกต้อง', 'error');
        }
        return false;
    }
    pinFailedAttempts = 0;
    pinLockoutUntil = 0;
    return true;
}
let pinSetupState = {
    step: 1,           // 1 = Enter new PIN, 2 = Confirm PIN
    length: 4,         // 4 or 6
    pin1: '',
    pin2: '',
    currentPin: '',
    isChangeMode: false
};

async function hashPin(pinString) {
    const salt = 'salary_hub_salt_';
    if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
        try {
            const encoder = new TextEncoder();
            const data = encoder.encode(`${salt}${pinString}`);
            const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
            const hashArray = Array.from(new Uint8Array(hashBuffer));
            return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
        } catch (e) {
            console.warn('[Security] Subtle crypto failed, using fallback', e);
        }
    }
    // Fallback hash for node / test environments
    let hash = 0;
    const str = `${salt}${pinString}`;
    for (let i = 0; i < str.length; i++) {
        hash = ((hash << 5) - hash) + str.charCodeAt(i);
        hash |= 0;
    }
    return 'fallback_' + Math.abs(hash).toString(16);
}

function initPinSecurity() {
    syncPinSettingsUI();

    // 1. Quick lock buttons in header & sidebar
    const quickLockBtn = document.getElementById('quickLockBtn');
    const sidebarLockBtn = document.getElementById('sidebarLockBtn');

    const triggerQuickLock = () => {
        if (!state.pinConfig.enabled) {
            showToast('คุณยังไม่ได้ตั้งค่ารหัส PIN กรุณาตั้งรหัสผ่านที่แท็บตั้งค่า', 'info');
            const settingsTabBtn = document.querySelector('[data-tab="settings"]');
            if (settingsTabBtn) settingsTabBtn.click();
            return;
        }
        showPinLockOverlay();
    };

    if (quickLockBtn) quickLockBtn.addEventListener('click', triggerQuickLock);
    if (sidebarLockBtn) sidebarLockBtn.addEventListener('click', triggerQuickLock);
    const mobileQuickLockBtn = document.getElementById('mobileQuickLockBtn');
    if (mobileQuickLockBtn) mobileQuickLockBtn.addEventListener('click', triggerQuickLock);

    // 2. Settings tab buttons
    const setupPinBtn = document.getElementById('setupPinBtn');
    const changePinBtn = document.getElementById('changePinBtn');
    const disablePinBtn = document.getElementById('disablePinBtn');
    const autoLockSelect = document.getElementById('setPinAutoLock');

    if (setupPinBtn) setupPinBtn.addEventListener('click', () => openPinSetupModal(false));
    if (changePinBtn) changePinBtn.addEventListener('click', async () => {
        if (!(await verifyCurrentPinPrompt('เปลี่ยนรหัส PIN'))) return;
        openPinSetupModal(true);
    });
    if (disablePinBtn) {
        disablePinBtn.addEventListener('click', async () => {
            if (!(await verifyCurrentPinPrompt('ปิดการใช้งานรหัส PIN'))) return;
            if (confirm('คุณต้องการปิดการใช้งานระบบล็อกรหัส PIN ใช่หรือไม่?')) {
                state.pinConfig.enabled = false;
                state.pinConfig.pinHash = '';
                saveDataToLocalStorage();
                syncPinSettingsUI();
                showToast('ปิดการใช้งานรหัส PIN แล้ว', 'success');
            }
        });
    }

    if (autoLockSelect) {
        autoLockSelect.value = state.pinConfig.autoLockMinutes ?? 5;
        autoLockSelect.addEventListener('change', (e) => {
            state.pinConfig.autoLockMinutes = Number(e.target.value);
            saveDataToLocalStorage();
            showToast('บันทึกการตั้งค่าล็อกอัตโนมัติแล้ว', 'success');
        });
    }

    // 3. Lock screen numpad & action listeners
    const lockNumpad = document.getElementById('pinLockNumpad');
    if (lockNumpad) {
        lockNumpad.addEventListener('click', (e) => {
            const btn = e.target.closest('.pin-key');
            if (!btn) return;
            const digit = btn.getAttribute('data-key');
            const action = btn.getAttribute('data-action');

            if (digit !== null) {
                handleLockDigit(digit);
            } else if (action === 'delete') {
                handleLockDelete();
            } else if (action === 'clear') {
                handleLockClear();
            }
        });
    }

    // Forgot PIN button
    const forgotPinBtn = document.getElementById('forgotPinBtn');
    if (forgotPinBtn) {
        forgotPinBtn.addEventListener('click', () => {
            if (confirm('คำเตือน: ต้องการรีเซ็ตรหัส PIN เพื่อเข้าใช้งานหรือไม่?\n(ข้อมูลเงินเดือนและประวัติจะยังคงอยู่ครบถ้วน)')) {
                state.pinConfig.enabled = false;
                state.pinConfig.pinHash = '';
                saveDataToLocalStorage();
                hidePinLockOverlay();
                syncPinSettingsUI();
                showToast('รีเซ็ตรหัส PIN เรียบร้อยแล้ว สามารถตั้งรหัสใหม่ได้ที่แท็บตั้งค่า', 'info');
            }
        });
    }

    // 4. PIN Setup Modal listeners
    initPinSetupModalListeners();

    // 5. Auto-lock & push sync on visibilitychange (single consolidated listener)
    if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                state.lastBackgroundTime = Date.now();
            } else {
                checkAutoLock();
                if (!state.isLocked && typeof checkDailyOtPrompt === 'function') {
                    checkDailyOtPrompt();
                }
                if (typeof syncPushSettingsUI === 'function') syncPushSettingsUI();
                if (typeof flushPendingPushUnsubs === 'function') {
                    flushPendingPushUnsubs().then(() => {
                        if (typeof isPushEnabledLocally === 'function' && isPushEnabledLocally() && typeof reconcilePushSubscription === 'function') {
                            reconcilePushSubscription();
                        }
                    });
                }
            }
        });
    }

    // 6. Global Physical Keyboard Listener
    if (typeof window !== 'undefined') {
        window.addEventListener('keydown', (e) => {
            // If lock screen is visible
            const lockOverlay = document.getElementById('pinLockOverlay');
            if (lockOverlay && state.isLocked && lockOverlay.style.display !== 'none') {
                if (e.key >= '0' && e.key <= '9') {
                    e.preventDefault();
                    handleLockDigit(e.key);
                } else if (e.key === 'Backspace') {
                    e.preventDefault();
                    handleLockDelete();
                } else if (e.key === 'Escape' || e.key === 'Delete') {
                    e.preventDefault();
                    handleLockClear();
                }
                return;
            }

            // If setup modal is open
            const setupModal = document.getElementById('pinSetupModal');
            if (setupModal && setupModal.classList.contains('active')) {
                if (e.key >= '0' && e.key <= '9') {
                    e.preventDefault();
                    handleSetupDigit(e.key);
                } else if (e.key === 'Backspace') {
                    e.preventDefault();
                    handleSetupDelete();
                } else if (e.key === 'Escape') {
                    e.preventDefault();
                    closePinSetupModal();
                }
            }
        });
    }

    // 7. Initial Lock Check on Startup
    if (state.pinConfig.enabled) {
        showPinLockOverlay();
    } else {
        if (typeof checkDailyOtPrompt === 'function') {
            checkDailyOtPrompt();
        }
    }
}

function syncPinSettingsUI() {
    const statusPill = document.getElementById('pinStatusPill');
    const statusLabel = document.getElementById('pinStatusLabel');
    const setupPinBtn = document.getElementById('setupPinBtn');
    const changePinBtn = document.getElementById('changePinBtn');
    const disablePinBtn = document.getElementById('disablePinBtn');
    const autoLockSelect = document.getElementById('setPinAutoLock');

    if (!statusPill) return;

    if (state.pinConfig.enabled) {
        statusPill.classList.add('active');
        if (statusLabel) statusLabel.textContent = `เปิดใช้งาน (${state.pinConfig.pinLength || 4} หลัก)`;
        if (setupPinBtn) setupPinBtn.style.display = 'none';
        if (changePinBtn) changePinBtn.style.display = 'flex';
        if (disablePinBtn) disablePinBtn.style.display = 'flex';
    } else {
        statusPill.classList.remove('active');
        if (statusLabel) statusLabel.textContent = 'ปิดใช้งาน';
        if (setupPinBtn) {
            setupPinBtn.style.display = 'flex';
            const btnText = document.getElementById('setupPinBtnText');
            if (btnText) btnText.textContent = 'ตั้งรหัส PIN ใหม่';
        }
        if (changePinBtn) changePinBtn.style.display = 'none';
        if (disablePinBtn) disablePinBtn.style.display = 'none';
    }

    const pinMenuBadge = document.getElementById('pinMenuBadge');
    if (pinMenuBadge) {
        pinMenuBadge.classList.toggle('active', !!state.pinConfig.enabled);
        pinMenuBadge.textContent = state.pinConfig.enabled ? 'เปิดใช้งาน' : 'ปิดใช้งาน';
    }

    if (autoLockSelect && state.pinConfig.autoLockMinutes !== undefined) {
        autoLockSelect.value = state.pinConfig.autoLockMinutes;
    }
}

// --------------------------------------------------------------------------
// Lock Screen Overlay Functions
// --------------------------------------------------------------------------

function showPinLockOverlay() {
    const overlay = document.getElementById('pinLockOverlay');
    if (!overlay) return;

    state.isLocked = true;
    enteredLockPin = '';
    overlay.style.display = 'flex';

    const errEl = document.getElementById('pinLockError');
    if (errEl) {
        errEl.textContent = '';
        errEl.className = 'pin-status-msg';
    }

    renderLockDots();
    initLucideIcons();
}

function hidePinLockOverlay() {
    const overlay = document.getElementById('pinLockOverlay');
    if (!overlay) return;

    state.isLocked = false;
    state.pinConfig.lastUnlockedTime = Date.now();
    saveDataToLocalStorage();
    overlay.style.display = 'none';
    enteredLockPin = '';
    if (typeof checkDailyOtPrompt === 'function') {
        checkDailyOtPrompt();
    }
}

function renderPinDots(containerId, totalLength, filledLength) {
    const container = document.getElementById(containerId);
    if (!container) return;

    let html = '';
    for (let i = 0; i < totalLength; i++) {
        const isFilled = i < filledLength ? 'filled' : '';
        html += `<span class="pin-dot ${isFilled}"></span>`;
    }
    container.innerHTML = html;
}

function renderLockDots() {
    renderPinDots('pinDotsContainer', state.pinConfig.pinLength || 4, enteredLockPin.length);
}

function handleLockDigit(digit) {
    const len = state.pinConfig.pinLength || 4;
    if (enteredLockPin.length >= len) return;

    enteredLockPin += digit;
    renderLockDots();

    if (enteredLockPin.length === len) {
        checkLockPin();
    }
}

function handleLockDelete() {
    if (enteredLockPin.length > 0) {
        enteredLockPin = enteredLockPin.slice(0, -1);
        renderLockDots();
    }
}

function handleLockClear() {
    enteredLockPin = '';
    renderLockDots();
    const errEl = document.getElementById('pinLockError');
    if (errEl) errEl.textContent = '';
}

async function checkLockPin() {
    const errEl = document.getElementById('pinLockError');
    const dotsEl = document.getElementById('pinDotsContainer');
    const now = Date.now();

    if (pinLockoutUntil > now) {
        const secs = Math.ceil((pinLockoutUntil - now) / 1000);
        if (errEl) {
            errEl.className = 'pin-status-msg error';
            errEl.textContent = `ป้อนรหัสผิดหลายครั้ง กรุณารอ ${secs} วินาที`;
        }
        enteredLockPin = '';
        renderLockDots();
        return;
    }

    const hash = await hashPin(enteredLockPin);

    if (hash === state.pinConfig.pinHash) {
        pinFailedAttempts = 0;
        pinLockoutUntil = 0;
        if (errEl) {
            errEl.className = 'pin-status-msg success';
            errEl.textContent = 'ปลดล็อกสำเร็จ';
        }
        setTimeout(() => {
            hidePinLockOverlay();
            showToast('ปลดล็อกหน้าจอแล้ว', 'success');
        }, 150);
    } else {
        pinFailedAttempts += 1;
        if (pinFailedAttempts >= PIN_MAX_ATTEMPTS) {
            pinLockoutUntil = Date.now() + PIN_LOCKOUT_MS;
            pinFailedAttempts = 0;
        }
        if (dotsEl) dotsEl.classList.add('shake');
        if (errEl) {
            errEl.className = 'pin-status-msg error';
            errEl.textContent = pinLockoutUntil > Date.now()
                ? 'รหัส PIN ผิดหลายครั้ง ระบบล็อกชั่วคราว 30 วินาที'
                : 'รหัส PIN ไม่ถูกต้อง กรุณาลองใหม่';
        }
        setTimeout(() => {
            if (dotsEl) dotsEl.classList.remove('shake');
            enteredLockPin = '';
            renderLockDots();
        }, 600);
    }
}

function checkAutoLock() {
    if (!state.pinConfig.enabled || state.isLocked) return;

    const autoMin = Number(state.pinConfig.autoLockMinutes);
    if (autoMin === -1) return; // Never auto lock

    if (autoMin === 0) {
        // Lock immediately on tab switch/hidden
        showPinLockOverlay();
        return;
    }

    const elapsedMs = Date.now() - (state.lastBackgroundTime || 0);
    if (elapsedMs >= autoMin * 60 * 1000) {
        showPinLockOverlay();
    }
}

// --------------------------------------------------------------------------
// PIN Setup Modal Functions
// --------------------------------------------------------------------------

function initPinSetupModalListeners() {
    const closeBtn = document.getElementById('closePinModalBtn');
    const cancelBtn = document.getElementById('cancelPinModalBtn');
    const numpad = document.getElementById('pinSetupNumpad');
    const lengthRadios = document.querySelectorAll('input[name="pinLengthChoice"]');

    if (closeBtn) closeBtn.addEventListener('click', closePinSetupModal);
    if (cancelBtn) cancelBtn.addEventListener('click', closePinSetupModal);

    lengthRadios.forEach(radio => {
        radio.addEventListener('change', (e) => {
            pinSetupState.length = Number(e.target.value);
            document.querySelectorAll('.radio-pill').forEach(pill => {
                pill.classList.toggle('active', pill.getAttribute('data-len') === e.target.value);
            });
            pinSetupState.currentPin = '';
            renderSetupDots();
        });
    });

    if (numpad) {
        numpad.addEventListener('click', (e) => {
            const btn = e.target.closest('.setup-key');
            if (!btn) return;
            const digit = btn.getAttribute('data-key');
            const action = btn.getAttribute('data-action');

            if (digit !== null) {
                handleSetupDigit(digit);
            } else if (action === 'delete') {
                handleSetupDelete();
            } else if (action === 'clear') {
                handleSetupClear();
            }
        });
    }
}

function openPinSetupModal(isChange = false) {
    const modal = document.getElementById('pinSetupModal');
    if (!modal) return;

    pinSetupState = {
        step: 1,
        length: isChange ? (state.pinConfig.pinLength || 4) : 4,
        pin1: '',
        pin2: '',
        currentPin: '',
        isChangeMode: isChange
    };

    const titleEl = document.getElementById('pinSetupModalTitle');
    const descEl = document.getElementById('pinSetupStepDesc');
    const lenSelector = document.getElementById('pinLengthSelector');
    const errEl = document.getElementById('pinSetupError');

    if (titleEl) titleEl.textContent = isChange ? 'เปลี่ยนรหัสผ่าน PIN' : 'ตั้งรหัสผ่าน PIN';
    if (descEl) descEl.textContent = `ขั้นตอนที่ 1/2: ป้อนรหัส PIN ${pinSetupState.length} หลักที่ต้องการ`;
    if (lenSelector) lenSelector.style.display = isChange ? 'none' : 'flex';
    if (errEl) { errEl.textContent = ''; errEl.className = 'pin-status-msg'; }

    // Reset length radio buttons to 4
    const radio4 = document.querySelector('input[name="pinLengthChoice"][value="4"]');
    if (radio4 && !isChange) {
        radio4.checked = true;
        document.querySelectorAll('.radio-pill').forEach(p => p.classList.toggle('active', p.getAttribute('data-len') === '4'));
    }

    renderSetupDots();
    initLucideIcons();
    modal.classList.add('active');
}

function closePinSetupModal() {
    const modal = document.getElementById('pinSetupModal');
    if (modal) modal.classList.remove('active');
    pinSetupState.currentPin = '';
}

function renderSetupDots() {
    renderPinDots('pinSetupDotsContainer', pinSetupState.length, pinSetupState.currentPin.length);
}

function handleSetupDigit(digit) {
    if (pinSetupState.currentPin.length >= pinSetupState.length) return;

    pinSetupState.currentPin += digit;
    renderSetupDots();

    if (pinSetupState.currentPin.length === pinSetupState.length) {
        setTimeout(() => {
            advanceSetupStep();
        }, 150);
    }
}

function handleSetupDelete() {
    if (pinSetupState.currentPin.length > 0) {
        pinSetupState.currentPin = pinSetupState.currentPin.slice(0, -1);
        renderSetupDots();
    }
}

function handleSetupClear() {
    pinSetupState.currentPin = '';
    renderSetupDots();
    const errEl = document.getElementById('pinSetupError');
    if (errEl) errEl.textContent = '';
}

async function advanceSetupStep() {
    const descEl = document.getElementById('pinSetupStepDesc');
    const errEl = document.getElementById('pinSetupError');
    const dotsEl = document.getElementById('pinSetupDotsContainer');

    if (pinSetupState.step === 1) {
        pinSetupState.pin1 = pinSetupState.currentPin;
        pinSetupState.step = 2;
        pinSetupState.currentPin = '';
        if (descEl) descEl.textContent = 'ขั้นตอนที่ 2/2: ยืนยันรหัส PIN อีกครั้ง';
        if (errEl) { errEl.textContent = ''; errEl.className = 'pin-status-msg'; }
        renderSetupDots();
    } else if (pinSetupState.step === 2) {
        pinSetupState.pin2 = pinSetupState.currentPin;

        if (pinSetupState.pin1 === pinSetupState.pin2) {
            const hash = await hashPin(pinSetupState.pin1);
            state.pinConfig.enabled = true;
            state.pinConfig.pinHash = hash;
            state.pinConfig.pinLength = pinSetupState.length;
            state.pinConfig.lastUnlockedTime = Date.now();

            const autoSelect = document.getElementById('setPinAutoLock');
            if (autoSelect) {
                const parsedAuto = Number(autoSelect.value);
                state.pinConfig.autoLockMinutes = Number.isFinite(parsedAuto) ? parsedAuto : 5;
            }

            saveDataToLocalStorage();
            syncPinSettingsUI();
            closePinSetupModal();
            showToast('ตั้งรหัสผ่าน PIN สำเร็จเรียบร้อยแล้ว!', 'success');
        } else {
            if (dotsEl) dotsEl.classList.add('shake');
            if (errEl) {
                errEl.className = 'pin-status-msg error';
                errEl.textContent = 'รหัส PIN ไม่ตรงกัน กรุณาเริ่มต้นใหม่';
            }
            setTimeout(() => {
                if (dotsEl) dotsEl.classList.remove('shake');
                pinSetupState.step = 1;
                pinSetupState.currentPin = '';
                pinSetupState.pin1 = '';
                pinSetupState.pin2 = '';
                if (descEl) descEl.textContent = `ขั้นตอนที่ 1/2: ป้อนรหัส PIN ${pinSetupState.length} หลักที่ต้องการ`;
                renderSetupDots();
            }, 700);
        }
    }
}


// ==========================================================================
// Settings Drill-Down Navigation (iOS Style Row Menu)
// ==========================================================================

function updateSettingsMenuPreviews() {
    const getVal = (id, fallback) => {
        const el = document.getElementById(id);
        return el ? Number(el.value) : fallback;
    };
    const fmt = (n) => Number(n || 0).toLocaleString('th-TH', { maximumFractionDigits: 2 });
    const setText = (id, txt) => {
        const el = document.getElementById(id);
        if (el) el.textContent = txt;
    };

    setText('previewBase', `฿${fmt(getVal('setBaseSalary', state.config.baseSalary))} · ${fmt(getVal('setBaseDays', state.config.baseDays))} วัน`);

    const customCount = Array.isArray(state.config.customRates) ? state.config.customRates.length : 0;
    setText('previewCustom', customCount > 0 ? `${customCount} รายการ` : 'ยังไม่มี');

    setText('previewHours', `${fmt(getVal('setStandardHours', 8))} ชม./วัน · OT ${fmt(getVal('setOtHoursPerDay', 2.5))} ชม.`);
    setText('previewMultipliers', `${getVal('setMulOtNormal', 1.5)}x · ${getVal('setMulWeekendStd', 1.0)}x · ${getVal('setMulWeekendOt', 3.0)}x`);
    setText('previewSso', `฿${fmt(getVal('setSocialSecurity', state.config.socialSecurity))}/เดือน`);

    const otBadge = document.getElementById('otPromptMenuBadge');
    if (otBadge) {
        const otOn = !!(state.otPromptConfig && state.otPromptConfig.enabled);
        otBadge.textContent = otOn ? `${(state.otPromptConfig && state.otPromptConfig.time) || '17:00'} น.` : 'ปิด';
        otBadge.className = otOn ? 'settings-row-badge active' : 'settings-row-badge';
    }
}

function resetSettingsView() {
    const menuView = document.getElementById('settingsMenuView');
    if (menuView) menuView.style.display = '';
    document.querySelectorAll('#settings-tab .settings-section').forEach(panel => panel.classList.remove('active'));
    updateSettingsMenuPreviews();
    initLucideIcons();
}

function initSettingsCategories() {
    const nav = document.getElementById('settingsCatNav');
    if (!nav) return;

    const menuView = document.getElementById('settingsMenuView');
    const pagePanels = {};
    document.querySelectorAll('#settings-tab .settings-section').forEach(panel => {
        const key = panel.getAttribute('data-settings-page');
        if (key) pagePanels[key] = panel;
    });

    const openSettingsPage = (key) => {
        const panel = pagePanels[key];
        if (!panel) return;
        if (menuView) menuView.style.display = 'none';
        Object.values(pagePanels).forEach(p => p.classList.toggle('active', p === panel));
        initLucideIcons();
        if (typeof window !== 'undefined' && window.innerWidth <= 768) {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    };

    const backToSettingsMenu = () => {
        Object.values(pagePanels).forEach(p => p.classList.remove('active'));
        if (menuView) menuView.style.display = '';
        updateSettingsMenuPreviews();
        initLucideIcons();
    };

    nav.querySelectorAll('.settings-cat-btn[data-settings-page]').forEach(btn => {
        btn.addEventListener('click', () => openSettingsPage(btn.getAttribute('data-settings-page')));
    });

    document.querySelectorAll('#settings-tab [data-settings-back]').forEach(btn => {
        btn.addEventListener('click', backToSettingsMenu);
    });

    updateSettingsMenuPreviews();
}


// ==========================================================================
// 12. Savings Goal & Financial Health Engine
// ==========================================================================

// 12.1 Savings target, health & tax defaults
const DEFAULT_SAVINGS_CONFIG = {
    mode: 'percent', // 'percent' | 'fixed'
    targetValue: 20
};

const DEFAULT_TAX_CONFIG = {
    customPvd: 0,
    lifeInsurance: 0,
    homeLoanInterest: 0
};

function getSavingsTargetAmount(totalRevenue) {
    const savings = state.config.savings || DEFAULT_SAVINGS_CONFIG;
    if (savings.mode === 'fixed') {
        return Number(savings.targetValue) || 0;
    }
    return (Number(totalRevenue || 0) * (Number(savings.targetValue || 20) / 100));
}

function updateSavingsGoalUI() {
    const currentBalance = calculations.netBalance || 0;
    const totalRev = calculations.totalRevenue || 0;
    const targetAmount = getSavingsTargetAmount(totalRev);
    const savings = state.config.savings || DEFAULT_SAVINGS_CONFIG;

    const subTextEl = document.getElementById('savingsGoalSubText');
    const currentEl = document.getElementById('savingsCurrentAmount');
    const targetEl = document.getElementById('savingsTargetAmount');
    const fillEl = document.getElementById('savingsProgressFill');
    const percentEl = document.getElementById('savingsProgressPercent');
    const remainingEl = document.getElementById('savingsRemainingText');
    const badgeEl = document.getElementById('financialHealthBadge');
    const badgeTextEl = document.getElementById('financialHealthText');

    if (!currentEl || !targetEl || !fillEl) return;

    if (subTextEl) {
        subTextEl.textContent = savings.mode === 'fixed'
            ? `เป้าหมายคงที่: ฿${Number(savings.targetValue).toLocaleString()} ต่อเดือน`
            : `เป้าหมาย: ${savings.targetValue}% ของรายรับ (฿${targetAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`;
    }

    currentEl.textContent = `฿${currentBalance.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    targetEl.textContent = `฿${targetAmount.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const progressRatio = targetAmount > 0 ? (currentBalance / targetAmount) : 0;
    const progressPercent = Math.max(0, Math.round(progressRatio * 100));

    fillEl.style.width = `${Math.min(100, Math.max(0, progressPercent))}%`;

    if (percentEl) {
        percentEl.textContent = `${progressPercent}% บรรลุเป้าหมาย`;
    }

    if (remainingEl) {
        if (currentBalance >= targetAmount) {
            remainingEl.textContent = `🎉 ออมเกินเป้าหมาย ฿${(currentBalance - targetAmount).toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
        } else {
            remainingEl.textContent = `ต้องการอีก ฿${Math.max(0, targetAmount - currentBalance).toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
        }
    }

    // Financial Health Badge Logic
    if (badgeEl && badgeTextEl) {
        badgeEl.className = 'financial-health-badge';
        if (fillEl) fillEl.className = 'savings-progress-fill';

        if (currentBalance < 0) {
            if (badgeEl.classList) badgeEl.classList.add('danger');
            if (fillEl && fillEl.classList) fillEl.classList.add('danger');
            badgeTextEl.textContent = 'รายจ่ายเกินตัว (ติดลบ)';
        } else if (currentBalance < targetAmount || (totalRev > 0 && (calculations.totalExpenses / totalRev) > 0.7)) {
            if (badgeEl.classList) badgeEl.classList.add('warning');
            if (fillEl && fillEl.classList) fillEl.classList.add('warning');
            badgeTextEl.textContent = 'ระวังงบประมาณ';
        } else {
            badgeTextEl.textContent = 'ยอดเยี่ยม (บรรลุเป้า)';
        }
    }
}

// ==========================================================================
// 13. Annual Tax Estimator Engine (ภ.ง.ด.91)
// ==========================================================================

// 13.1 Tax calculation & UI
function calculateAnnualTax() {
    const monthlyRev = Math.max(0, Number(calculations.totalRevenue) || 0);
    const history = Array.isArray(state.history) ? state.history : [];
    const taxConfig = state.config.tax || DEFAULT_TAX_CONFIG;

    // 1. Determine target tax year (Thai BE year) and filter history to that year only
    const currentYearMatch = String(state.currentMonth || '').match(/(\d{4})$/);
    const targetYear = currentYearMatch ? currentYearMatch[1] : String(new Date().getFullYear() + 543);
    const yearHistory = history.filter(r => {
        if (!r || typeof r !== 'object') return false;
        const m = String(r.month || '').match(/(\d{4})$/);
        return m ? m[1] === targetYear : false;
    });

    // Calculate or Project Annual Gross for the target year only
    let annualGross = 0;
    let recordedCount = yearHistory.length;
    if (recordedCount >= 1) {
        const historySum = yearHistory.reduce((sum, r) => sum + Math.max(0, Number(r.totalRevenue) || 0), 0);
        annualGross = historySum + (monthlyRev * Math.max(0, 12 - recordedCount));
    } else {
        annualGross = monthlyRev * 12;
    }

    // 2. Standard 50% deduction (max 100,000)
    const expenseDeduction = Math.min(annualGross * 0.5, 100000);

    // 3. Personal deduction (60,000)
    const personalDeduction = 60000;

    // 4. Social Security deduction (actual from year history + projected remaining months, max 9,000)
    const ssoMonthly = Math.max(0, Number(state.config.socialSecurity) || 0);
    let ssoRawAnnual = ssoMonthly * 12;
    if (recordedCount >= 1) {
        const historySso = yearHistory.reduce((sum, r) => {
            const hasRev = (Number(r.totalRevenue) || 0) > 0;
            if (!hasRev) return sum;
            const recSso = (r.config && Number.isFinite(Number(r.config.socialSecurity)))
                ? Math.max(0, Number(r.config.socialSecurity))
                : ssoMonthly;
            return sum + recSso;
        }, 0);
        ssoRawAnnual = historySso + (ssoMonthly * Math.max(0, 12 - recordedCount));
    }
    const ssoAnnual = Math.min(ssoRawAnnual, 9000);

    // 5. Additional custom deductions (clamped non-negative)
    const pvd = Math.max(0, Number(taxConfig.customPvd) || 0);
    const lifeInsurance = Math.max(0, Number(taxConfig.lifeInsurance) || 0);
    const homeLoan = Math.max(0, Number(taxConfig.homeLoanInterest) || 0);
    const additionalTotal = pvd + lifeInsurance + homeLoan;

    const totalDeductions = expenseDeduction + personalDeduction + ssoAnnual + additionalTotal;
    const taxableIncome = Math.max(0, annualGross - totalDeductions);

    // 6. Progressive Thai Tax Brackets (ภ.ง.ด.91)
    let tax = 0;
    let bracketName = '0% (ได้รับการยกเว้น)';

    if (taxableIncome > 150000) {
        const tier1 = Math.min(taxableIncome - 150000, 150000); // 150k - 300k @ 5%
        tax += tier1 * 0.05;
        bracketName = 'ฐาน 5%';
    }
    if (taxableIncome > 300000) {
        const tier2 = Math.min(taxableIncome - 300000, 200000); // 300k - 500k @ 10%
        tax += tier2 * 0.10;
        bracketName = 'ฐาน 10%';
    }
    if (taxableIncome > 500000) {
        const tier3 = Math.min(taxableIncome - 500000, 250000); // 500k - 750k @ 15%
        tax += tier3 * 0.15;
        bracketName = 'ฐาน 15%';
    }
    if (taxableIncome > 750000) {
        const tier4 = Math.min(taxableIncome - 750000, 250000); // 750k - 1,000k @ 20%
        tax += tier4 * 0.20;
        bracketName = 'ฐาน 20%';
    }
    if (taxableIncome > 1000000) {
        const tier5 = Math.min(taxableIncome - 1000000, 1000000); // 1,000k - 2,000k @ 25%
        tax += tier5 * 0.25;
        bracketName = 'ฐาน 25%';
    }
    if (taxableIncome > 2000000) {
        const tier6 = Math.min(taxableIncome - 2000000, 3000000); // 2,000k - 5,000k @ 30%
        tax += tier6 * 0.30;
        bracketName = 'ฐาน 30%';
    }
    if (taxableIncome > 5000000) {
        const tier7 = taxableIncome - 5000000; // > 5,000k @ 35%
        tax += tier7 * 0.35;
        bracketName = 'ฐาน 35%';
    }

    return {
        annualGross,
        totalDeductions,
        taxableIncome,
        annualTax: tax,
        monthlyWithholding: tax / 12,
        bracketName
    };
}

function updateTaxEstimatorUI() {
    const taxData = calculateAnnualTax();

    const grossEl = document.getElementById('taxAnnualGross');
    const dedEl = document.getElementById('taxTotalDeductions');
    const netEl = document.getElementById('taxNetTaxable');
    const taxEl = document.getElementById('taxEstimatedAnnual');
    const monthTaxEl = document.getElementById('taxMonthlyWithholdingDesc');
    const badgeEl = document.getElementById('taxBracketBadge');

    if (grossEl) grossEl.textContent = `฿${taxData.annualGross.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    if (dedEl) dedEl.textContent = `฿${taxData.totalDeductions.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    if (netEl) netEl.textContent = `฿${taxData.taxableIncome.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    if (taxEl) taxEl.textContent = `฿${taxData.annualTax.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    if (monthTaxEl) monthTaxEl.textContent = `เฉลี่ยเดือนละ ฿${taxData.monthlyWithholding.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    if (badgeEl) badgeEl.textContent = taxData.bracketName;
}

// ==========================================================================
// 14. Pay Period Calendar Manager (16th Previous Month - 15th Current Month)
// ==========================================================================

// 14.1 Pay period & calendar modal state/rendering
let activeSelectedDateKey = null;
let modalActiveMonth = null;

function getPayPeriodInfo(monthLabel) {
    const match = String(monthLabel || '').match(/^(.+?)\s+(\d{4})$/);
    let monthName = match ? match[1].trim() : '';
    let thaiYear = match ? Number(match[2]) : (new Date().getFullYear() + 543);
    let mIdx = THAI_MONTHS.indexOf(monthName);
    
    if (mIdx < 0) {
        const now = new Date();
        mIdx = now.getMonth();
        thaiYear = now.getFullYear() + 543;
        monthName = THAI_MONTHS[mIdx];
    }

    const gYear = thaiYear - 543;

    // Previous month (Cycle start: 16th of previous month)
    const prevDate = new Date(gYear, mIdx - 1, 16);
    const prevGY = prevDate.getFullYear();
    const prevMIdx = prevDate.getMonth();
    const prevThaiYear = prevGY + 543;
    const prevDaysInMonth = new Date(prevGY, prevMIdx + 1, 0).getDate();

    // Current month (Cycle end: 15th of current month)
    const currDate = new Date(gYear, mIdx, 15);
    const currGY = currDate.getFullYear();
    const currMIdx = currDate.getMonth();
    const currThaiYear = currGY + 543;

    const periodLabel = `รอบ 16 ${THAI_MONTHS_SHORT[prevMIdx]} - 15 ${THAI_MONTHS_SHORT[currMIdx]} (${monthName} ${thaiYear})`;
    const periodSubLabel = `รอบคิดเงิน: 16 ${THAI_MONTHS[prevMIdx]} ${prevThaiYear} ถึง 15 ${THAI_MONTHS[currMIdx]} ${currThaiYear}`;

    const days = [];

    // 1. 16th to end of previous month
    for (let d = 16; d <= prevDaysInMonth; d++) {
        const dateObj = new Date(prevGY, prevMIdx, d);
        const dayOfWeek = dateObj.getDay(); // 0 = Sun ... 6 = Sat
        const key = `${prevGY}-${String(prevMIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        days.push({
            key,
            dayNum: d,
            monthShort: THAI_MONTHS_SHORT[prevMIdx],
            monthFull: THAI_MONTHS[prevMIdx],
            yearThai: prevThaiYear,
            dayOfWeek,
            isWeekend: (dayOfWeek === 0 || dayOfWeek === 6),
            isPrevMonth: true,
            label: `${d} ${THAI_MONTHS_SHORT[prevMIdx]}`
        });
    }

    // 2. 1st to 15th of current month
    for (let d = 1; d <= 15; d++) {
        const dateObj = new Date(currGY, currMIdx, d);
        const dayOfWeek = dateObj.getDay();
        const key = `${currGY}-${String(currMIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        days.push({
            key,
            dayNum: d,
            monthShort: THAI_MONTHS_SHORT[currMIdx],
            monthFull: THAI_MONTHS[currMIdx],
            yearThai: currThaiYear,
            dayOfWeek,
            isWeekend: (dayOfWeek === 0 || dayOfWeek === 6),
            isPrevMonth: false,
            label: `${d} ${THAI_MONTHS_SHORT[currMIdx]}`
        });
    }

    return {
        periodLabel,
        periodSubLabel,
        days,
        startOffset: days.length > 0 ? days[0].dayOfWeek : 0
    };
}

function getMonthDaysCount(monthLabel) {
    const info = getPayPeriodInfo(monthLabel);
    return info.days.length;
}

function getCalendarDataForMonth(month) {
    const targetMonth = month || modalActiveMonth || state.currentMonth;
    if (!state.monthlyData[targetMonth]) {
        state.monthlyData[targetMonth] = createBlankMonthData();
    }
    if (!state.monthlyData[targetMonth].calendar) {
        state.monthlyData[targetMonth].calendar = {};
    }
    return state.monthlyData[targetMonth].calendar;
}

function renderCalendarModal(targetMonth) {
    const month = targetMonth || modalActiveMonth || state.currentMonth;
    modalActiveMonth = month;

    const gridEl = document.getElementById('calendarDaysGrid');
    const labelEl = document.getElementById('calCurrentMonthLabel');
    if (!gridEl || !month) return;

    const periodInfo = getPayPeriodInfo(month);
    if (labelEl) labelEl.textContent = periodInfo.periodLabel;

    const calData = getCalendarDataForMonth(month);

    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    let html = '';
    for (let o = 0; o < periodInfo.startOffset; o++) {
        html += '<div class="cal-day-cell empty"></div>';
    }

    periodInfo.days.forEach(dayObj => {
        const isWeekend = dayObj.isWeekend;
        const isToday = (dayObj.key === todayKey);
        const record = calData[dayObj.key] || { worked: false, halfDay: false, ot: false, shift: false, weekend: false };
        const isSelected = activeSelectedDateKey === dayObj.key;

        let badges = '';
        if (record.worked) badges += '<span class="cal-mini-badge b-work" title="ทำงานเต็มวัน"></span>';
        if (record.halfDay) badges += '<span class="cal-mini-badge b-halfday" title="ลาครึ่งวัน"></span>';
        if (record.ot) badges += '<span class="cal-mini-badge b-ot" title="โอที"></span>';
        if (record.shift) badges += '<span class="cal-mini-badge b-shift" title="เข้ากะ"></span>';
        if (record.weekend) badges += '<span class="cal-mini-badge b-weekend" title="วันหยุด"></span>';

        html += `
            <div class="cal-day-cell ${dayObj.isPrevMonth ? 'is-prev-month' : ''} ${isWeekend ? 'is-weekend' : ''} ${isToday ? 'is-today' : ''} ${isSelected ? 'selected' : ''}" onclick="selectCalendarDateKey('${dayObj.key}')">
                ${isToday ? '<span class="cal-today-tag">วันนี้</span>' : ''}
                <span class="cal-month-tag">${dayObj.monthShort}</span>
                <span class="cal-day-num">${dayObj.dayNum}</span>
                <div class="cal-day-badges">${badges}</div>
            </div>
        `;
    });

    gridEl.innerHTML = html;
    updateCalendarSummaryCounts();
}

function selectCalendarDateKey(key) {
    activeSelectedDateKey = key;
    const month = modalActiveMonth || state.currentMonth;
    const periodInfo = getPayPeriodInfo(month);
    const dayObj = periodInfo.days.find(d => d.key === key);
    if (!dayObj) return;

    const calData = getCalendarDataForMonth(month);
    const record = calData[key] || { worked: false, halfDay: false, ot: false, shift: false, weekend: false };

    const editorEl = document.getElementById('calDayEditor');
    const titleEl = document.getElementById('calSelectedDateText');
    if (!editorEl) return;

    editorEl.style.display = 'block';
    if (titleEl) titleEl.textContent = `บันทึกข้อมูล: วันที่ ${dayObj.dayNum} ${dayObj.monthFull} ${dayObj.yearThai}`;

    const btnWork = document.getElementById('toggleDayWork');
    const btnHalfDay = document.getElementById('toggleDayHalfDay');
    const btnOt = document.getElementById('toggleDayOt');
    const btnShift = document.getElementById('toggleDayShift');
    const btnWeekend = document.getElementById('toggleDayWeekend');

    const isWeekend = Boolean(record.weekend);
    if (btnWork) {
        btnWork.classList.toggle('active', Boolean(record.worked));
        btnWork.disabled = isWeekend;
    }
    if (btnHalfDay) btnHalfDay.classList.toggle('active', Boolean(record.halfDay));
    if (btnOt) {
        btnOt.classList.toggle('active', Boolean(record.ot));
        btnOt.disabled = isWeekend;
    }
    if (btnShift) btnShift.classList.toggle('active', Boolean(record.shift));
    if (btnWeekend) btnWeekend.classList.toggle('active', isWeekend);

    renderCalendarModal(month);
}

function selectCalendarDay(day) {
    const month = modalActiveMonth || state.currentMonth;
    const periodInfo = getPayPeriodInfo(month);
    const found = periodInfo.days.find(d => d.dayNum === day);
    if (found) selectCalendarDateKey(found.key);
}

function toggleCalendarType(type) {
    if (!activeSelectedDateKey) return;
    const month = modalActiveMonth || state.currentMonth;
    const calData = getCalendarDataForMonth(month);
    if (!calData[activeSelectedDateKey]) {
        calData[activeSelectedDateKey] = { worked: false, halfDay: false, ot: false, shift: false, weekend: false };
    }

    if (type === 'halfDay') {
        const nextVal = !calData[activeSelectedDateKey].halfDay;
        calData[activeSelectedDateKey].halfDay = nextVal;
        if (nextVal) {
            // ลาครึ่งวัน: เคลียร์ทำงานเต็มวัน, โอที, วันหยุด (แต่สามารถเข้ากะดึก 'shift' ได้)
            calData[activeSelectedDateKey].worked = false;
            calData[activeSelectedDateKey].ot = false;
            calData[activeSelectedDateKey].weekend = false;
        }
    } else if (type === 'ot') {
        if (calData[activeSelectedDateKey].weekend) return;
        const nextVal = !calData[activeSelectedDateKey].ot;
        calData[activeSelectedDateKey].ot = nextVal;
        if (nextVal) {
            // กดติ๊กโอที: ให้ติ๊กช่องทำงานเต็มวันให้อัตโนมัติ และเคลียร์ลาครึ่งวัน
            calData[activeSelectedDateKey].worked = true;
            calData[activeSelectedDateKey].halfDay = false;
        }
    } else if (type === 'worked') {
        if (calData[activeSelectedDateKey].weekend) return;
        const nextVal = !calData[activeSelectedDateKey].worked;
        calData[activeSelectedDateKey].worked = nextVal;
        if (nextVal) {
            // ติ๊กทำงานเต็มวัน: เคลียร์ลาครึ่งวัน
            calData[activeSelectedDateKey].halfDay = false;
        } else {
            // ปลดทำงานเต็มวัน: ปลดโอทีด้วย
            calData[activeSelectedDateKey].ot = false;
        }
    } else if (type === 'shift') {
        // เข้ากะดึก: สามารถติ๊กได้ทั้งวันทำงานปกติ และวันลาครึ่งวัน
        calData[activeSelectedDateKey].shift = !calData[activeSelectedDateKey].shift;
    } else if (type === 'weekend') {
        const nextVal = !calData[activeSelectedDateKey].weekend;
        calData[activeSelectedDateKey].weekend = nextVal;
        if (nextVal) {
            // ทำงานวันหยุด: เคลียร์ทำงานเต็มวัน, โอที และลาครึ่งวัน (และไม่ให้ติ๊ก worked/ot)
            calData[activeSelectedDateKey].worked = false;
            calData[activeSelectedDateKey].ot = false;
            calData[activeSelectedDateKey].halfDay = false;
        }
    }

    saveDataToLocalStorage();
    selectCalendarDateKey(activeSelectedDateKey);
}

if (typeof window !== 'undefined') {
    window.selectCalendarDateKey = selectCalendarDateKey;
    window.selectCalendarDay = selectCalendarDay;
    window.toggleCalendarType = toggleCalendarType;
    window.deleteHistoryRecord = deleteHistoryRecord;
    window.loadHistoryRecord = loadHistoryRecord;
    window.deleteCurrentMonth = deleteCurrentMonth;
}

function updateCalendarSummaryCounts() {
    const month = modalActiveMonth || state.currentMonth;
    const calData = getCalendarDataForMonth(month);
    const periodInfo = getPayPeriodInfo(month);

    let worked = 0, halfDays = 0, ot = 0, shift = 0, weekend = 0;
    periodInfo.days.forEach(dayObj => {
        const item = calData[dayObj.key];
        if (item) {
            if (item.worked) worked++;
            if (item.halfDay) halfDays++;
            if (item.ot) ot++;
            if (item.shift) shift++;
            if (item.weekend) weekend++;
        }
    });

    const sumW = document.getElementById('calSumWorked');
    const sumH = document.getElementById('calSumHalfDays');
    const sumOt = document.getElementById('calSumOt');
    const sumOtH = document.getElementById('calSumOtHours');
    const sumS = document.getElementById('calSumShift');
    const sumWe = document.getElementById('calSumWeekend');

    const otHrsPerDay = Math.max(0, Number(state.config.otHoursPerDay ?? DEFAULT_CONFIG.otHoursPerDay) || 0);
    if (sumW) sumW.textContent = worked;
    if (sumH) sumH.textContent = halfDays;
    if (sumOt) sumOt.textContent = ot;
    if (sumOtH) sumOtH.textContent = `${(ot * otHrsPerDay).toFixed(1)} ชม.`;
    if (sumS) sumS.textContent = shift;
    if (sumWe) sumWe.textContent = weekend;
}

function syncCalendarToSliders() {
    const month = modalActiveMonth || state.currentMonth;
    const calData = getCalendarDataForMonth(month);
    const periodInfo = getPayPeriodInfo(month);

    let worked = 0, halfDays = 0, ot = 0, shift = 0, weekend = 0;
    periodInfo.days.forEach(dayObj => {
        const item = calData[dayObj.key];
        if (item) {
            if (item.worked) worked++;
            if (item.halfDay) halfDays++;
            if (item.ot) ot++;
            if (item.shift) shift++;
            if (item.weekend) weekend++;
        }
    });

    state.inputs.daysWorked = Math.max(0, worked);
    state.inputs.halfDays = Math.max(0, halfDays);
    state.inputs.otDays = Math.min(Math.max(ot, 0), MAX_OT_DAYS);
    state.inputs.shiftDays = Math.max(0, shift);
    state.inputs.weekendDays = Math.min(Math.max(weekend, 0), MAX_WEEKEND_DAYS);
    state.currentMonth = month;

    if (!state.monthlyData[month]) {
        state.monthlyData[month] = createBlankMonthData();
    }
    state.monthlyData[month].inputs = cloneInputs(state.inputs);
    state.monthlyData[month].calendar = calData;

    populateMonthSelector(month);

    syncSlidersToState();
    calculateAll();
    updateChart();
    renderSalaryTable();
    updateSavingsGoalUI();
    updateTaxEstimatorUI();
    saveDataToLocalStorage();
    showToast(`ซิงก์ข้อมูลจากปฏิทินรอบ 16-15 (${month}) ลงการคำนวณเงินเดือนเรียบร้อย`, 'success');
}

function fillCalendarWeekdays() {
    const month = modalActiveMonth || state.currentMonth;
    const periodInfo = getPayPeriodInfo(month);
    const calData = getCalendarDataForMonth(month);

    periodInfo.days.forEach(dayObj => {
        const isWeekday = (dayObj.dayOfWeek >= 1 && dayObj.dayOfWeek <= 5);
        if (!calData[dayObj.key]) {
            calData[dayObj.key] = { worked: false, halfDay: false, ot: false, shift: false, weekend: false };
        }
        if (isWeekday) {
            calData[dayObj.key].worked = true;
            calData[dayObj.key].halfDay = false;
        }
    });

    saveDataToLocalStorage();
    renderCalendarModal(month);
    showToast('เติมวันทำงาน จ-ศ ของรอบตัดวิก 16-15 เรียบร้อย', 'success');
}

function clearCalendarMonth() {
    const month = modalActiveMonth || state.currentMonth;
    const periodInfo = getPayPeriodInfo(month);
    const calData = getCalendarDataForMonth(month);

    periodInfo.days.forEach(dayObj => {
        delete calData[dayObj.key];
    });

    activeSelectedDateKey = null;
    const editorEl = document.getElementById('calDayEditor');
    if (editorEl) editorEl.style.display = 'none';

    saveDataToLocalStorage();
    renderCalendarModal(month);
    showToast('ล้างข้อมูลปฏิทินของรอบนี้เรียบร้อย', 'success');
}

function initNewFeatures() {
    // 1. Calendar Modal Open & Close
    const openCalBtn = document.getElementById('openCalendarBtn');
    const mobileCalBtn = document.getElementById('mobileCalendarBtn');
    const calModal = document.getElementById('calendarModal');
    const closeCalBtn = document.getElementById('closeCalendarModalBtn');
    const cancelCalBtn = document.getElementById('cancelCalModalBtn');
    const saveCalSyncBtn = document.getElementById('saveCalendarSyncBtn');
    const fillWeekdaysBtn = document.getElementById('calFillWeekdaysBtn');
    const clearMonthBtn = document.getElementById('calClearMonthBtn');
    const closeDayEditorBtn = document.getElementById('closeDayEditorBtn');
    const calPrevMonthBtn = document.getElementById('calPrevMonthBtn');
    const calNextMonthBtn = document.getElementById('calNextMonthBtn');
    const calTodayBtn = document.getElementById('calTodayBtn');

    if (calPrevMonthBtn) {
        calPrevMonthBtn.addEventListener('click', () => {
            const currentM = modalActiveMonth || state.currentMonth;
            modalActiveMonth = getAdjacentPayPeriodMonth(currentM, -1);
            renderCalendarModal(modalActiveMonth);
            initLucideIcons();
        });
    }

    if (calNextMonthBtn) {
        calNextMonthBtn.addEventListener('click', () => {
            const currentM = modalActiveMonth || state.currentMonth;
            modalActiveMonth = getAdjacentPayPeriodMonth(currentM, 1);
            renderCalendarModal(modalActiveMonth);
            initLucideIcons();
        });
    }

    if (calTodayBtn) {
        calTodayBtn.addEventListener('click', () => {
            modalActiveMonth = getCurrentPayPeriodMonth();
            renderCalendarModal(modalActiveMonth);
            initLucideIcons();
        });
    }

    const showCalModal = () => {
        if (calModal) {
            modalActiveMonth = getCurrentPayPeriodMonth();
            calModal.classList.add('active');
            document.body.classList.add('modal-open');
            renderCalendarModal(modalActiveMonth);
            initLucideIcons();
        }
    };
    const hideCalModal = () => {
        if (calModal) {
            calModal.classList.remove('active');
            if (!document.querySelector('.modal.active')) {
                document.body.classList.remove('modal-open');
            }
        }
    };

    if (openCalBtn) openCalBtn.addEventListener('click', showCalModal);
    if (mobileCalBtn) mobileCalBtn.addEventListener('click', showCalModal);
    if (closeCalBtn) closeCalBtn.addEventListener('click', hideCalModal);
    if (cancelCalBtn) cancelCalBtn.addEventListener('click', hideCalModal);
    if (fillWeekdaysBtn) fillWeekdaysBtn.addEventListener('click', fillCalendarWeekdays);
    if (clearMonthBtn) clearMonthBtn.addEventListener('click', clearCalendarMonth);

    if (closeDayEditorBtn) {
        closeDayEditorBtn.addEventListener('click', () => {
            const editorEl = document.getElementById('calDayEditor');
            if (editorEl) editorEl.style.display = 'none';
            activeSelectedDateKey = null;
            renderCalendarModal();
        });
    }

    if (saveCalSyncBtn) {
        saveCalSyncBtn.addEventListener('click', () => {
            syncCalendarToSliders();
            hideCalModal();
        });
    }

    // Toggle button listeners in Day Editor
    const dayToggles = [
        { id: 'toggleDayWork', type: 'worked' },
        { id: 'toggleDayHalfDay', type: 'halfDay' },
        { id: 'toggleDayOt', type: 'ot' },
        { id: 'toggleDayShift', type: 'shift' },
        { id: 'toggleDayWeekend', type: 'weekend' }
    ];

    dayToggles.forEach(({ id, type }) => {
        const btn = document.getElementById(id);
        if (btn) {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                toggleCalendarType(type);
            });
        }
    });

    // 2. Savings Config in Settings
    const savingsInput = document.getElementById('setSavingsTargetValue');
    const pillPercent = document.getElementById('pillSavingsPercent');
    const pillFixed = document.getElementById('pillSavingsFixed');
    const inputPrefix = document.getElementById('savingsInputPrefix');

    if (!state.config.savings) {
        state.config.savings = { ...DEFAULT_SAVINGS_CONFIG };
    }

    if (savingsInput) {
        savingsInput.value = state.config.savings.targetValue;
        savingsInput.addEventListener('input', (e) => {
            state.config.savings.targetValue = Number(e.target.value) || 0;
            saveDataToLocalStorage();
            updateSavingsGoalUI();
        });
    }

    if (pillPercent && pillFixed) {
        pillPercent.addEventListener('click', () => {
            pillPercent.classList.add('active');
            pillFixed.classList.remove('active');
            state.config.savings.mode = 'percent';
            if (inputPrefix) inputPrefix.textContent = '%';
            saveDataToLocalStorage();
            updateSavingsGoalUI();
        });

        pillFixed.addEventListener('click', () => {
            pillFixed.classList.add('active');
            pillPercent.classList.remove('active');
            state.config.savings.mode = 'fixed';
            if (inputPrefix) inputPrefix.textContent = '฿';
            saveDataToLocalStorage();
            updateSavingsGoalUI();
        });
    }

    // 3. Tax Deductions Inputs
    if (!state.config.tax) {
        state.config.tax = { ...DEFAULT_TAX_CONFIG };
    }

    const pvdInp = document.getElementById('taxPvdInput');
    const insInp = document.getElementById('taxInsuranceInput');
    const homeInp = document.getElementById('taxHomeLoanInput');

    if (pvdInp) {
        pvdInp.value = state.config.tax.customPvd || 0;
        pvdInp.addEventListener('input', (e) => {
            state.config.tax.customPvd = Number(e.target.value) || 0;
            saveDataToLocalStorage();
            updateTaxEstimatorUI();
        });
    }
    if (insInp) {
        insInp.value = state.config.tax.lifeInsurance || 0;
        insInp.addEventListener('input', (e) => {
            state.config.tax.lifeInsurance = Number(e.target.value) || 0;
            saveDataToLocalStorage();
            updateTaxEstimatorUI();
        });
    }
    if (homeInp) {
        homeInp.value = state.config.tax.homeLoanInterest || 0;
        homeInp.addEventListener('input', (e) => {
            state.config.tax.homeLoanInterest = Number(e.target.value) || 0;
            saveDataToLocalStorage();
            updateTaxEstimatorUI();
        });
    }

    updateSavingsGoalUI();
    updateTaxEstimatorUI();
}

// ==========================================================================
// 14. Daily OT In-App Prompt System
// ==========================================================================

function getOtPromptLog() {
    try {
        const raw = localStorage.getItem(STORAGE_KEYS.otPromptLog);
        return raw ? JSON.parse(raw) : {};
    } catch (e) {
        return {};
    }
}

function saveOtPromptLog(log) {
    try {
        localStorage.setItem(STORAGE_KEYS.otPromptLog, JSON.stringify(log));
    } catch (e) {
        console.error('Error saving OT prompt log', e);
    }
}

function getPayPeriodMonthForDate(date = new Date()) {
    let m = date.getMonth();
    let y = date.getFullYear();
    // Cycle starts on 16th of previous month, so days 16-end belong to the next month's payroll
    if (date.getDate() >= 16) {
        m += 1;
        if (m > 11) {
            m = 0;
            y += 1;
        }
    }
    const thaiYear = y + 543;
    return `${THAI_MONTHS[m]} ${thaiYear}`;
}

function formatThaiDateDisplay(date = new Date()) {
    const daysThai = ['วันอาทิตย์', 'วันจันทร์', 'วันอังคาร', 'วันพุธ', 'วันพฤหัสบดี', 'วันศุกร์', 'วันเสาร์'];
    const dName = daysThai[date.getDay()];
    const d = date.getDate();
    const m = THAI_MONTHS_SHORT[date.getMonth()];
    const y = date.getFullYear() + 543;
    return `${dName}ที่ ${d} ${m} ${y}`;
}

const OT_PROMPT_VIBRATION_PATTERN = [200, 100, 200];

function vibrateOtPrompt() {
    if (typeof navigator === 'undefined' || !navigator || typeof navigator.vibrate !== 'function') return false;
    try {
        return navigator.vibrate(OT_PROMPT_VIBRATION_PATTERN);
    } catch {
        return false;
    }
}

function stopOtPromptVibration() {
    if (typeof navigator === 'undefined' || !navigator || typeof navigator.vibrate !== 'function') return false;
    try {
        return navigator.vibrate(0);
    } catch {
        return false;
    }
}

function shouldShowDailyOtPrompt() {
    if (!state.otPromptConfig || !state.otPromptConfig.enabled) return false;
    if (state.isLocked) return false;

    // Check if snooze is active
    if (state.otPromptSnoozeUntil && Date.now() < state.otPromptSnoozeUntil) {
        return false;
    }

    const now = new Date();
    const configTime = state.otPromptConfig.time || '17:00';
    const [targetH, targetM] = configTime.split(':').map(Number);
    const targetMinutes = (targetH || 0) * 60 + (targetM || 0);
    const currentMinutes = now.getHours() * 60 + now.getMinutes();

    if (currentMinutes < targetMinutes) return false;

    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const log = getOtPromptLog();

    if (log[todayKey] && log[todayKey].answered) {
        return false;
    }

    return true;
}

function checkDailyOtPrompt() {
    if (shouldShowDailyOtPrompt()) {
        openOtPromptModal();
    }
}

function openOtPromptModal(force = false) {
    if (state.isLocked && !force) return;

    const modal = document.getElementById('otPromptModal');
    if (!modal) return;

    const now = new Date();
    const dateBadge = document.getElementById('otPromptDateBadge');
    if (dateBadge) {
        dateBadge.textContent = formatThaiDateDisplay(now);
    }

    const otHrs = state.config.otHoursPerDay || 2.5;
    const hrsLabel = document.getElementById('otPromptHoursLabel');
    if (hrsLabel) {
        hrsLabel.textContent = otHrs;
    }

    const wasOpen = !!(modal.style.display && modal.style.display !== 'none');
    modal.style.display = 'flex';
    if (!wasOpen && !state.isLocked) vibrateOtPrompt();
    initLucideIcons();
}

function closeOtPromptModal() {
    stopOtPromptVibration();
    const modal = document.getElementById('otPromptModal');
    if (modal) {
        modal.style.display = 'none';
    }
}

function snoozeDailyOtPrompt() {
    // Snooze for 1 hour
    state.otPromptSnoozeUntil = Date.now() + 60 * 60 * 1000;
    closeOtPromptModal();
    showToast('จะเตือนถามอีกครั้งในอีก 1 ชั่วโมง', 'info');
}

function handleDailyOtPromptAnswer(didOt) {
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const isWeekend = (now.getDay() === 0 || now.getDay() === 6);

    const log = getOtPromptLog();
    log[todayKey] = {
        answered: true,
        didOt: !!didOt,
        timestamp: Date.now()
    };
    saveOtPromptLog(log);

    const targetMonth = getPayPeriodMonthForDate(now);
    const calData = getCalendarDataForMonth(targetMonth);
    const beforeRecord = calData[todayKey] || null;
    const before = beforeRecord
        ? { worked: !!beforeRecord.worked, halfDay: !!beforeRecord.halfDay, ot: !!beforeRecord.ot, weekend: !!beforeRecord.weekend }
        : { worked: false, halfDay: false, ot: false, weekend: false };

    if (didOt) {
        if (!calData[todayKey]) {
            calData[todayKey] = { worked: false, halfDay: false, ot: false, shift: false, weekend: false };
        }
        calData[todayKey].ot = true;
        if (isWeekend) {
            calData[todayKey].weekend = true;
        } else {
            calData[todayKey].worked = true;
            calData[todayKey].halfDay = false;
        }

        const hrs = state.config.otHoursPerDay || 2.5;
        showToast(`บันทึกทำโอทีวันนี้เรียบร้อย (+${hrs} ชม.)`, 'success');
    } else if (isWeekend) {
        // วันหยุด (ส.-อา.) เสมอ: เพิ่มวันนี้เป็นวันหยุดในปฏิทิน (weekend=true) แม้ตอบ "ไม่ทำโอที"
        if (!calData[todayKey]) {
            calData[todayKey] = { worked: false, halfDay: false, ot: false, shift: false, weekend: false };
        }
        calData[todayKey].ot = false;
        calData[todayKey].weekend = true;
        showToast('บันทึกวันหยุดวันนี้เรียบร้อย (ไม่มีโอที)', 'info');
    } else {
        // วันทำงานปกติ (จ.-ศ.) กด "ไม่ทำ": บันทึกว่าทำงานปกติ (worked=true, ไม่มีโอที) คง shift/weekend เดิมไว้
        if (!calData[todayKey]) {
            calData[todayKey] = { worked: false, halfDay: false, ot: false, shift: false, weekend: false };
        }
        calData[todayKey].worked = true;
        calData[todayKey].halfDay = false;
        calData[todayKey].ot = false;
        showToast('บันทึกทำงานปกติวันนี้เรียบร้อย (ไม่มีโอที)', 'info');
    }

    const afterRecord = calData[todayKey] || null;
    const after = afterRecord
        ? { worked: !!afterRecord.worked, halfDay: !!afterRecord.halfDay, ot: !!afterRecord.ot, weekend: !!afterRecord.weekend }
        : { worked: false, halfDay: false, ot: false, weekend: false };

    // อัปเดตตัวเลขเดือนเป้าหมายด้วย delta ของ todayKey (ก่อนแก้ vs หลังแก้) แทนการบวกเบิ้ล:
    // วันปกติเกี่ยวกับ worked/halfDay/ot ส่วนวันหยุดเกี่ยวกับ weekend เท่านั้น (โค้ดเดิมไม่เคยนับ otDays ในวันหยุด)
    const deltas = isWeekend
        ? { weekendDays: (after.weekend ? 1 : 0) - (before.weekend ? 1 : 0) }
        : {
            daysWorked: (after.worked ? 1 : 0) - (before.worked ? 1 : 0),
            halfDays: (after.halfDay ? 1 : 0) - (before.halfDay ? 1 : 0),
            otDays: (after.ot ? 1 : 0) - (before.ot ? 1 : 0)
        };

    const hasDelta = Object.values(deltas).some(v => v !== 0);
    if (hasDelta) {
        if (state.currentMonth === targetMonth) {
            applyOtPromptInputDeltas(state.inputs, deltas);
            syncSlidersToState();
            calculateAll();
            updateChart();
        } else if (state.monthlyData[targetMonth]) {
            // เดือนอื่น: อัปเดตเฉพาะ inputs ของ targetMonth ที่เก็บใน monthlyData โดยไม่แตะเดือนที่กำลังเปิดดู
            // ถ้า inputs หาย/ไม่มี (localStorage เก่าหรือเสียหาย) ให้ fallback ด้วย cloneInputs() ก่อนบวก/ลบ delta
            if (!state.monthlyData[targetMonth].inputs) {
                state.monthlyData[targetMonth].inputs = cloneInputs();
            }
            applyOtPromptInputDeltas(state.monthlyData[targetMonth].inputs, deltas);
        }
    }

    saveDataToLocalStorage();

    // รีเฟรชปฏิทิน/สรุปวันเฉพาะเมื่อ modal เปิดอยู่และกำลังดูเดือนเป้าหมาย (ห้ามสลับเดือนที่ผู้ใช้กำลังดูอยู่)
    const calModal = document.getElementById('calendarModal');
    const calModalOpen = !!(calModal && calModal.classList && typeof calModal.classList.contains === 'function' && calModal.classList.contains('active'));
    if (calModalOpen && modalActiveMonth === targetMonth) {
        if (activeSelectedDateKey === todayKey) {
            selectCalendarDateKey(todayKey);
        } else {
            renderCalendarModal(targetMonth);
        }
        initLucideIcons();
    }

    syncOtPromptSettingsUI();
    closeOtPromptModal();
}

function applyOtPromptInputDeltas(inputs, deltas) {
    if (!inputs) return;
    if (deltas.daysWorked) {
        // clamp ตามสไลเดอร์หน้าแอป (index.html) ซึ่งมีสูงสุด 31 วัน
        inputs.daysWorked = Math.min(31, Math.max(0, (Number(inputs.daysWorked) || 0) + deltas.daysWorked));
    }
    if (deltas.halfDays) {
        inputs.halfDays = Math.max(0, (Number(inputs.halfDays) || 0) + deltas.halfDays);
    }
    if (deltas.otDays) {
        inputs.otDays = Math.min(MAX_OT_DAYS, Math.max(0, (Number(inputs.otDays) || 0) + deltas.otDays));
    }
    if (deltas.weekendDays) {
        inputs.weekendDays = Math.min(MAX_WEEKEND_DAYS, Math.max(0, (Number(inputs.weekendDays) || 0) + deltas.weekendDays));
    }
}

function syncOtPromptSettingsUI() {
    const timeInput = document.getElementById('setOtPromptTime');
    const enabledInput = document.getElementById('setOtPromptEnabled');
    const toggleText = document.getElementById('toggleOtPromptText');
    const statusPill = document.getElementById('otPromptStatusPill');
    const statusLabel = document.getElementById('otPromptStatusLabel');
    const menuBadge = document.getElementById('otPromptMenuBadge');
    const configHours = document.getElementById('otPromptConfigHours');
    const todayDateLabel = document.getElementById('otPromptTodayDateLabel');
    const todayStatusText = document.getElementById('otPromptTodayStatusText');

    const config = state.otPromptConfig || DEFAULT_OT_PROMPT_CONFIG;

    if (timeInput) timeInput.value = config.time || '17:00';
    if (enabledInput) enabledInput.checked = !!config.enabled;
    if (toggleText) toggleText.textContent = config.enabled ? 'เปิดใช้งาน' : 'ปิดใช้งาน';

    if (statusPill && statusLabel) {
        if (config.enabled) {
            statusPill.className = 'pin-status-pill ot-header-pill active';
            statusLabel.textContent = 'เปิดใช้งาน';
        } else {
            statusPill.className = 'pin-status-pill ot-header-pill';
            statusLabel.textContent = 'ปิดใช้งาน';
        }
    }

    if (menuBadge) {
        menuBadge.textContent = config.enabled ? `${config.time || '17:00'} น.` : 'ปิด';
        menuBadge.className = config.enabled ? 'settings-row-badge active' : 'settings-row-badge';
    }

    const summaryAppStatus = document.getElementById('otSummaryAppStatus');
    if (summaryAppStatus) {
        summaryAppStatus.textContent = config.enabled
            ? `เปิดใช้งาน · ${config.time || '17:00'} น.`
            : 'ปิดใช้งาน';
    }
    const summaryNote = document.getElementById('otSummaryNote');
    if (summaryNote) {
        summaryNote.textContent = config.enabled
            ? `จะถามเมื่อเปิดแอปหลัง ${config.time || '17:00'} น.`
            : 'ปิดอยู่ — เปิด "เตือนในแอป" เพื่อเริ่มใช้งาน';
    }

    if (configHours) {
        configHours.textContent = state.config.otHoursPerDay || 2.5;
    }

    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const log = getOtPromptLog();

    if (todayDateLabel) {
        todayDateLabel.textContent = `วันนี้: ${formatThaiDateDisplay(now)}`;
    }

    if (todayStatusText) {
        if (log[todayKey] && log[todayKey].answered) {
            if (log[todayKey].didOt) {
                todayStatusText.innerHTML = '<span class="ot-today-answer is-yes">✓ ตอบแล้ว: ทำโอที</span>';
            } else {
                todayStatusText.innerHTML = '<span class="ot-today-answer is-no">✕ ตอบแล้ว: ไม่ทำโอที</span>';
            }
        } else {
            todayStatusText.innerHTML = '<span class="ot-today-answer is-waiting">⏳ ยังไม่ได้ตอบวันนี้</span>';
        }
    }

    syncPushSettingsUI();
}

// 14.1 Web Push (outside-app OT reminders)
function base64UrlToUint8Array(base64String) {
    const normalized = String(base64String || '').replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const rawData = atob(padded);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; i++) {
        outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
}

function getPushSupportInfo(nav, win) {
    const navObj = nav || (typeof navigator !== 'undefined' ? navigator : null);
    const winObj = win || (typeof window !== 'undefined' ? window : null);
    const notificationObj = (typeof Notification !== 'undefined' && Notification) || (winObj && winObj.Notification) || null;
    const pushManagerObj = (typeof PushManager !== 'undefined' && PushManager) || (winObj && winObj.PushManager) || null;
    const hasNotification = !!notificationObj;
    const hasPushManager = !!pushManagerObj;
    const hasServiceWorker = !!(navObj && 'serviceWorker' in navObj);
    const userAgent = (navObj && navObj.userAgent) || '';
    const isIOS = /iPad|iPhone|iPod/.test(userAgent) || !!(navObj && navObj.platform === 'MacIntel' && navObj.maxTouchPoints > 1);
    const standalone = !!(
        (navObj && navObj.standalone === true) ||
        (winObj && winObj.navigator && winObj.navigator.standalone === true) ||
        (winObj && typeof winObj.matchMedia === 'function' && winObj.matchMedia('(display-mode: standalone)').matches)
    );
    const permission = hasNotification && typeof notificationObj.permission === 'string' ? notificationObj.permission : 'default';
    let reason = '';
    if (isIOS && !standalone) reason = 'ios_install_required';
    else if (!hasNotification || !hasPushManager || !hasServiceWorker) reason = 'unsupported';
    else if (permission === 'denied') reason = 'denied';
    return {
        supported: hasNotification && hasPushManager && hasServiceWorker,
        hasNotification,
        hasPushManager,
        hasServiceWorker,
        isIOS,
        standalone,
        permission,
        canEnable: !reason,
        reason
    };
}

function buildPushSubscriptionPayload(subscription, reminderTime, timezone) {
    const data = subscription && typeof subscription.toJSON === 'function' ? subscription.toJSON() : subscription;
    if (!data || typeof data !== 'object') throw new Error('Invalid push subscription');
    const resolvedReminderTime = reminderTime || (state.otPromptConfig && state.otPromptConfig.time) || '17:00';
    const resolvedTimezone = timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    return {
        subscription: {
            endpoint: data.endpoint,
            expirationTime: data.expirationTime === undefined ? null : data.expirationTime,
            keys: {
                p256dh: data.keys && data.keys.p256dh,
                auth: data.keys && data.keys.auth
            }
        },
        reminderTime: resolvedReminderTime,
        timezone: resolvedTimezone,
        enabled: true
    };
}

let pushActionBusy = false;
let pushSyncPending = false;
let pushActionSeq = 0;
let pushPendingUnsubs = [];
let pushPendingFlushBusy = false;

const PUSH_FETCH_TIMEOUT_MS = 8000;
const PUSH_SW_READY_TIMEOUT_MS = 5000;
const PUSH_BROWSER_CLEANUP_TIMEOUT_MS = 1500;
const PUSH_PENDING_UNSUBS_MAX = 20;

function isPushEnabledLocally() {
    return !!(state.pushState && state.pushState.enabled);
}

function savePushLocalState(nextState) {
    state.pushState = {
        enabled: !!(nextState && nextState.enabled),
        endpoint: nextState && typeof nextState.endpoint === 'string' && nextState.endpoint ? nextState.endpoint : null
    };
    try {
        localStorage.setItem(STORAGE_KEYS.pushState, JSON.stringify(state.pushState));
        return true;
    } catch (e) {
        console.error('Error saving push state', e);
        return false;
    }
}

function normalizePendingPushEndpoint(endpoint) {
    return typeof endpoint === 'string' && endpoint.length > 0 && endpoint.length <= 2048 ? endpoint : null;
}

function loadPushPendingUnsubs() {
    pushPendingUnsubs = [];
    try {
        const raw = parseStoredJson(localStorage.getItem(STORAGE_KEYS.pushPendingUnsubs), null);
        if (Array.isArray(raw)) {
            const seen = new Set();
            for (const item of raw) {
                const endpoint = normalizePendingPushEndpoint(item);
                if (endpoint && !seen.has(endpoint) && pushPendingUnsubs.length < PUSH_PENDING_UNSUBS_MAX) {
                    seen.add(endpoint);
                    pushPendingUnsubs.push(endpoint);
                }
            }
        }
    } catch (e) {
        pushPendingUnsubs = [];
    }
    return pushPendingUnsubs.slice();
}

function persistPushPendingUnsubs() {
    try {
        if (pushPendingUnsubs.length === 0) {
            localStorage.removeItem(STORAGE_KEYS.pushPendingUnsubs);
        } else {
            localStorage.setItem(STORAGE_KEYS.pushPendingUnsubs, JSON.stringify(pushPendingUnsubs));
        }
        return true;
    } catch (e) {
        console.error('Error saving push pending unsubs', e);
        return false;
    }
}

function addPendingPushUnsubs(endpoints) {
    let changed = false;
    for (const raw of endpoints || []) {
        const endpoint = normalizePendingPushEndpoint(raw);
        if (!endpoint) continue;
        if (pushPendingUnsubs.includes(endpoint)) continue;
        if (pushPendingUnsubs.length >= PUSH_PENDING_UNSUBS_MAX) break;
        pushPendingUnsubs.push(endpoint);
        changed = true;
    }
    if (!changed) return true;
    return persistPushPendingUnsubs();
}

function removePendingPushUnsubs(endpoints) {
    const removeSet = new Set();
    for (const raw of endpoints || []) {
        const endpoint = normalizePendingPushEndpoint(raw);
        if (endpoint) removeSet.add(endpoint);
    }
    if (removeSet.size === 0) return true;
    const before = pushPendingUnsubs.length;
    pushPendingUnsubs = pushPendingUnsubs.filter((endpoint) => !removeSet.has(endpoint));
    if (pushPendingUnsubs.length === before) return true;
    return persistPushPendingUnsubs();
}

function schedulePushReconcile() {
    if (typeof setTimeout !== 'function') return;
    setTimeout(() => {
        if (isPushEnabledLocally() && !pushActionBusy) reconcilePushSubscription();
    }, 0);
}

function withPushTimeout(promise, timeoutMs, message, unrefTimer) {
    let timer = null;
    const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => {
            const err = new Error(message || 'push_timeout');
            err.code = 'ETIMEDOUT';
            reject(err);
        }, timeoutMs);
        if (unrefTimer && timer && typeof timer.unref === 'function') timer.unref();
    });
    return Promise.race([Promise.resolve(promise), timeoutPromise]).finally(() => clearTimeout(timer));
}

async function fetchWithTimeout(url, options, timeoutMs) {
    const effectiveTimeout = typeof timeoutMs === 'number' && timeoutMs > 0 ? timeoutMs : PUSH_FETCH_TIMEOUT_MS;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const fetchOptions = Object.assign({}, options || {});
    if (controller) fetchOptions.signal = controller.signal;
    let timer = null;
    const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => {
            if (controller) {
                try { controller.abort(); } catch (e) { /* ignore */ }
            }
            const err = new Error('push_request_timeout');
            err.code = 'ETIMEDOUT';
            reject(err);
        }, effectiveTimeout);
    });
    try {
        return await Promise.race([fetch(url, fetchOptions), timeoutPromise]);
    } finally {
        clearTimeout(timer);
    }
}

function getPushServiceWorkerRegistration() {
    if (typeof navigator === 'undefined' || !navigator.serviceWorker || !navigator.serviceWorker.ready) {
        return Promise.reject(new Error('service_worker_unavailable'));
    }
    return withPushTimeout(navigator.serviceWorker.ready, PUSH_SW_READY_TIMEOUT_MS, 'service_worker_timeout');
}

async function fetchPushPublicKey() {
    let response;
    try {
        response = await fetchWithTimeout(PUSH_API.publicKey, {
            method: 'GET',
            cache: 'no-store',
            headers: { 'Accept': 'application/json' }
        });
    } catch (e) {
        const err = new Error('public_key_unavailable');
        err.code = e && e.code ? e.code : 'network_error';
        err.status = 0;
        throw err;
    }
    if (!response || !response.ok) {
        const err = new Error('public_key_unavailable');
        err.status = response ? response.status : 0;
        throw err;
    }
    const data = await response.json();
    if (!data || typeof data.publicKey !== 'string' || !data.publicKey) throw new Error('public_key_missing');
    return data.publicKey;
}

async function postPushJson(url, payload) {
    let response;
    try {
        response = await fetchWithTimeout(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
    } catch (e) {
        const err = new Error(e && e.code === 'ETIMEDOUT' ? 'timeout' : 'network_error');
        err.code = e && e.code ? e.code : 'network_error';
        err.status = 0;
        throw err;
    }
    if (!response || !response.ok) {
        let code = 'push_api_error';
        if (response && typeof response.json === 'function') {
            try {
                const data = await response.json();
                if (data && typeof data.error === 'string') code = data.error;
            } catch (e) { /* ignore invalid error body */ }
        }
        const err = new Error(code);
        err.code = code;
        err.status = response ? response.status : 0;
        throw err;
    }
    return response;
}

let pushOperationTail = Promise.resolve();

async function withPushBusy(task) {
    if (pushActionBusy) return false;
    pushActionBusy = true;
    syncPushSettingsUI();
    const run = pushOperationTail.then(() => task());
    pushOperationTail = run.then(() => undefined, () => undefined);
    try {
        await run;
        return true;
    } finally {
        pushActionBusy = false;
        syncPushSettingsUI();
    }
}

async function requestServerUnsubscribe(endpoint) {
    if (!endpoint) return true;
    try {
        await postPushJson(PUSH_API.unsubscribe, { endpoint });
        return true;
    } catch (e) {
        if (e && e.status === 404) return true;
        return false;
    }
}

async function unsubscribeServerEndpoint(endpoint) {
    if (!endpoint) return true;
    return requestServerUnsubscribe(endpoint);
}

async function attemptUnsubscribeAndTrack(endpoint) {
    const normalized = normalizePendingPushEndpoint(endpoint);
    if (!normalized) return true;
    addPendingPushUnsubs([normalized]);
    const ok = await requestServerUnsubscribe(normalized);
    if (ok) removePendingPushUnsubs([normalized]);
    return ok;
}

async function flushPendingPushUnsubsLocked() {
    if (pushPendingFlushBusy) return pushPendingUnsubs.length === 0;
    if (pushPendingUnsubs.length === 0) return true;
    pushPendingFlushBusy = true;
    try {
        const endpoints = pushPendingUnsubs.slice();
        for (const endpoint of endpoints) {
            const ok = await requestServerUnsubscribe(endpoint);
            if (ok) removePendingPushUnsubs([endpoint]);
        }
    } finally {
        pushPendingFlushBusy = false;
        syncPushSettingsUI();
    }
    return pushPendingUnsubs.length === 0;
}

async function flushPendingPushUnsubs() {
    if (pushPendingUnsubs.length === 0) return true;
    if (pushActionBusy || pushPendingFlushBusy) return pushPendingUnsubs.length === 0;
    await withPushBusy(flushPendingPushUnsubsLocked);
    return pushPendingUnsubs.length === 0;
}

async function rollbackPushSubscription(subscription, endpoint, serverSubscribed) {
    const targetEndpoint = normalizePendingPushEndpoint((subscription && subscription.endpoint) || endpoint);
    if (serverSubscribed && targetEndpoint) {
        await attemptUnsubscribeAndTrack(targetEndpoint);
    }
    if (subscription && typeof subscription.unsubscribe === 'function') {
        try {
            await withPushTimeout(Promise.resolve(subscription.unsubscribe()), PUSH_SW_READY_TIMEOUT_MS, 'unsubscribe_timeout');
        } catch (e) { /* ignore rollback errors */ }
    }
    savePushLocalState({ enabled: false, endpoint: null });
    pushSyncPending = false;
}

async function enablePushNotifications() {
    return withPushBusy(async () => {
        const actionSeq = ++pushActionSeq;
        const hadPendingOptOut = pushPendingUnsubs.length > 0;
        const info = getPushSupportInfo();
        if (!info.canEnable) {
            if (info.reason === 'denied') {
                showToast('การแจ้งเตือนถูกปิดใน Settings ของอุปกรณ์ กรุณาเปิดก่อนแล้วลองอีกครั้ง', 'info');
            } else if (info.reason === 'ios_install_required') {
                showToast('กรุณาติดตั้งแอปที่หน้าจอโฮมก่อน (แชร์ → เพิ่มไปที่หน้าจอโฮม)', 'info');
            } else {
                showToast('อุปกรณ์หรือเบราว์เซอร์นี้ยังไม่รองรับการแจ้งเตือนนอกแอป', 'info');
            }
            return;
        }
        if (pushPendingUnsubs.length > 0) {
            const flushed = await flushPendingPushUnsubsLocked();
            if (actionSeq !== pushActionSeq) return;
            if (!flushed) {
                showToast('ยังแจ้งเซิร์ฟเวอร์ยกเลิกการแจ้งเตือนเดิมไม่สำเร็จ กรุณาลองใหม่อีกครั้ง', 'error');
                return;
            }
        }

        let permission = info.permission;
        if (permission !== 'granted') {
            try {
                permission = await Notification.requestPermission();
            } catch (e) {
                permission = info.permission;
            }
        }
        if (permission !== 'granted') {
            showToast(permission === 'denied'
                ? 'การแจ้งเตือนถูกปฏิเสธ กรุณาเปิดในการตั้งค่าเครื่องก่อน'
                : 'ยังไม่ได้อนุญาตการแจ้งเตือน กรุณากดอนุญาตเมื่อระบบถาม', 'error');
            return;
        }
        if (actionSeq !== pushActionSeq) return;

        let subscription = null;
        let serverSubscribed = false;
        try {
            const publicKey = await fetchPushPublicKey();
            const applicationServerKey = base64UrlToUint8Array(publicKey);
            const registration = await getPushServiceWorkerRegistration();
            subscription = await withPushTimeout(
                Promise.resolve(registration.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey
                })),
                PUSH_SW_READY_TIMEOUT_MS,
                'subscribe_timeout'
            );
            if (actionSeq !== pushActionSeq || !state.otPromptConfig || !state.otPromptConfig.enabled) {
                await rollbackPushSubscription(subscription, subscription && subscription.endpoint, false);
                showToast('ปิดการเตือนโอทีอยู่ ระบบจึงไม่เปิดแจ้งเตือนนอกแอป', 'info');
                return;
            }
            const payload = buildPushSubscriptionPayload(
                subscription,
                state.otPromptConfig.time,
                Intl.DateTimeFormat().resolvedOptions().timeZone
            );
            await postPushJson(PUSH_API.subscribe, payload);
            serverSubscribed = true;
            if (actionSeq !== pushActionSeq || !state.otPromptConfig.enabled) {
                await rollbackPushSubscription(subscription, subscription && subscription.endpoint, true);
                showToast('ปิดการเตือนโอทีอยู่ ระบบจึงไม่เปิดแจ้งเตือนนอกแอป', 'info');
                return;
            }
            const saved = savePushLocalState({ enabled: true, endpoint: subscription.endpoint });
            if (!saved) {
                await rollbackPushSubscription(subscription, subscription && subscription.endpoint, true);
                showToast('บันทึกสถานะในเครื่องไม่สำเร็จ ระบบยกเลิกการแจ้งเตือนนอกแอปแล้ว', 'error');
                return;
            }
            removePendingPushUnsubs([subscription.endpoint]);
            pushSyncPending = false;
            if (hadPendingOptOut) schedulePushReconcile();
            showToast('เปิดแจ้งเตือนนอกแอปแล้ว ต้องมีอินเทอร์เน็ตเพื่อรับการแจ้งเตือน', 'success');
        } catch (e) {
            await rollbackPushSubscription(
                subscription,
                subscription && subscription.endpoint,
                serverSubscribed
            );
            showToast('เปิดแจ้งเตือนนอกแอปไม่สำเร็จ กรุณาลองใหม่อีกครั้ง', 'error');
        }
    });
}

async function disablePushNotifications(options) {
    const withToast = !options || options.toast !== false;
    const force = !!(options && options.force);
    const run = async () => {
        ++pushActionSeq;
        let endpoints = new Set();
        const storedEndpoint = normalizePendingPushEndpoint(state.pushState && state.pushState.endpoint);
        if (storedEndpoint) endpoints.add(storedEndpoint);
        const localSaveOk = savePushLocalState({ enabled: false, endpoint: null });
        pushSyncPending = false;
        syncPushSettingsUI();

        // Await browser cleanup with a bounded timeout before server opt-out.
        try {
            if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
                const registration = await withPushTimeout(
                    navigator.serviceWorker.ready,
                    PUSH_BROWSER_CLEANUP_TIMEOUT_MS,
                    'service_worker_timeout'
                );
                const subscription = await withPushTimeout(
                    Promise.resolve(registration.pushManager.getSubscription()),
                    PUSH_BROWSER_CLEANUP_TIMEOUT_MS,
                    'get_subscription_timeout'
                );
                if (subscription) {
                    const browserEndpoint = normalizePendingPushEndpoint(subscription.endpoint);
                    if (browserEndpoint) endpoints.add(browserEndpoint);
                    try {
                        await withPushTimeout(
                            Promise.resolve(subscription.unsubscribe()),
                            PUSH_BROWSER_CLEANUP_TIMEOUT_MS,
                            'unsubscribe_timeout'
                        );
                    } catch (e) { /* browser cleanup best effort within timeout */ }
                }
            }
        } catch (e) {
            // SW cleanup timed out or unavailable; still opt out stored endpoints.
        }

        let persistOk = true;
        const endpointList = Array.from(endpoints);
        if (endpointList.length > 0) {
            if (!addPendingPushUnsubs(endpointList)) persistOk = false;
            for (const endpoint of endpointList) {
                const ok = await requestServerUnsubscribe(endpoint);
                if (ok && !removePendingPushUnsubs([endpoint])) persistOk = false;
            }
        }
        if (withToast) {
            if (!localSaveOk || !persistOk) {
                showToast('บันทึกสถานะในเครื่องไม่สำเร็จ ระบบจะลองซิงก์การปิดอีกครั้งในเซสชันนี้', 'error');
            } else if (pushPendingUnsubs.length === 0) showToast('ปิดแจ้งเตือนนอกแอปแล้ว', 'info');
            else showToast('ปิดในเครื่องแล้ว แต่ยังแจ้งเซิร์ฟเวอร์ไม่ได้ ระบบจะลองยกเลิกอีกครั้งอัตโนมัติ', 'info');
        }
    };
    if (force && pushActionBusy) {
        await run();
        syncPushSettingsUI();
        return true;
    }
    return withPushBusy(run);
}

async function requestPushEndpointSync(subscription, payload, options = {}) {
    const storedEndpoint = normalizePendingPushEndpoint(state.pushState && state.pushState.endpoint);
    const browserEndpoint = normalizePendingPushEndpoint(subscription && subscription.endpoint);
    let migrated = false;
    let scheduleUpdated = false;
    if (storedEndpoint && browserEndpoint && storedEndpoint !== browserEndpoint) {
        try {
            await postPushJson(PUSH_API.resubscribe, {
                oldEndpoint: storedEndpoint,
                subscription: payload.subscription
            });
            migrated = true;
        } catch (e) {
            const status = e && e.status;
            if (status === 409) {
                // Server already has the new endpoint too: refresh B first so lineage pointing into B
                // is cleared, then remove leftover A so unsubscribing A cannot revoke B via lineage.
                await postPushJson(PUSH_API.subscribe, payload);
                scheduleUpdated = true;
                migrated = true;
                try {
                    await postPushJson(PUSH_API.unsubscribe, { endpoint: storedEndpoint });
                } catch (cleanupErr) {
                    if (!(cleanupErr && cleanupErr.status === 404)) {
                        addPendingPushUnsubs([storedEndpoint]);
                    }
                }
            } else if (status === 404 || status === 410) {
                if (status === 410) {
                    // Old endpoint was revoked (or new one was tombstoned): clear any leftover old
                    // record before opting in again with the browser's current endpoint.
                    try {
                        await postPushJson(PUSH_API.unsubscribe, { endpoint: storedEndpoint });
                    } catch (cleanupErr) {
                        if (!(cleanupErr && cleanupErr.status === 404)) throw cleanupErr;
                    }
                }
            } else {
                throw e;
            }
        }
    }
    if (!migrated || (options.updateSchedule && !scheduleUpdated)) {
        await postPushJson(PUSH_API.subscribe, payload);
    }
}

async function syncPushSubscriptionTime() {
    if (!isPushEnabledLocally()) return false;
    return withPushBusy(async () => {
        const actionSeq = ++pushActionSeq;
        try {
            const registration = await getPushServiceWorkerRegistration();
            const subscription = await withPushTimeout(
                Promise.resolve(registration.pushManager.getSubscription()),
                PUSH_SW_READY_TIMEOUT_MS,
                'get_subscription_timeout'
            );
            if (actionSeq !== pushActionSeq) {
                if (isPushEnabledLocally()) schedulePushReconcile();
                return;
            }
            if (!subscription || !subscription.endpoint) {
                const oldEndpoint = state.pushState && state.pushState.endpoint ? state.pushState.endpoint : null;
                savePushLocalState({ enabled: false, endpoint: null });
                pushSyncPending = false;
                await attemptUnsubscribeAndTrack(oldEndpoint);
                showToast('ไม่พบการลงทะเบียนแจ้งเตือนนอกแอป กรุณาเปิดใหม่อีกครั้ง', 'error');
                return;
            }
            const payload = buildPushSubscriptionPayload(
                subscription,
                state.otPromptConfig.time,
                Intl.DateTimeFormat().resolvedOptions().timeZone
            );
            await requestPushEndpointSync(subscription, payload, { updateSchedule: true });
            if (actionSeq !== pushActionSeq) {
                if (isPushEnabledLocally()) schedulePushReconcile();
                return;
            }
            const saved = savePushLocalState({ enabled: true, endpoint: subscription.endpoint });
            pushSyncPending = !saved;
            if (saved) {
                removePendingPushUnsubs([subscription.endpoint]);
                showToast('อัปเดตเวลาแจ้งเตือนนอกแอปแล้ว', 'success');
            } else {
                showToast('อัปเดตเวลาแจ้งเตือนนอกแอปในเครื่องไม่สำเร็จ', 'error');
            }
        } catch (e) {
            if (actionSeq !== pushActionSeq) {
                if (isPushEnabledLocally()) schedulePushReconcile();
                return;
            }
            if (isPushEnabledLocally()) pushSyncPending = true;
            showToast('อัปเดตเวลาแจ้งเตือนนอกแอปไม่สำเร็จ ระบบจะลองซิงก์ใหม่เมื่อกลับเข้าแอป', 'error');
        }
    });
}

async function reconcilePushSubscription() {
    if (!isPushEnabledLocally()) return false;
    return withPushBusy(async () => {
        const actionSeq = ++pushActionSeq;
        try {
            const registration = await getPushServiceWorkerRegistration();
            const subscription = await withPushTimeout(
                Promise.resolve(registration.pushManager.getSubscription()),
                PUSH_SW_READY_TIMEOUT_MS,
                'get_subscription_timeout'
            );
            if (actionSeq !== pushActionSeq) {
                if (isPushEnabledLocally()) schedulePushReconcile();
                return;
            }
            if (!subscription || !subscription.endpoint) {
                const oldEndpoint = state.pushState && state.pushState.endpoint ? state.pushState.endpoint : null;
                savePushLocalState({ enabled: false, endpoint: null });
                pushSyncPending = false;
                await attemptUnsubscribeAndTrack(oldEndpoint);
                return;
            }
            const payload = buildPushSubscriptionPayload(
                subscription,
                state.otPromptConfig.time,
                Intl.DateTimeFormat().resolvedOptions().timeZone
            );
            await requestPushEndpointSync(subscription, payload);
            if (actionSeq !== pushActionSeq) {
                if (isPushEnabledLocally()) schedulePushReconcile();
                return;
            }
            const saved = savePushLocalState({ enabled: true, endpoint: subscription.endpoint });
            pushSyncPending = !saved;
            if (saved) removePendingPushUnsubs([subscription.endpoint]);
        } catch (e) {
            if (actionSeq !== pushActionSeq) {
                if (isPushEnabledLocally()) schedulePushReconcile();
                return;
            }
            if (isPushEnabledLocally()) pushSyncPending = true;
        }
    });
}

async function resyncPushAfterMissingRecord(currentSubscription, actionSeq) {
    const isStale = () => typeof actionSeq === 'number' && actionSeq !== pushActionSeq;
    const stopIfStale = () => {
        if (!isStale()) return false;
        if (isPushEnabledLocally()) schedulePushReconcile();
        return true;
    };
    try {
        let subscription = currentSubscription || null;
        if (!subscription) {
            const registration = await getPushServiceWorkerRegistration();
            subscription = await withPushTimeout(
                Promise.resolve(registration.pushManager.getSubscription()),
                PUSH_SW_READY_TIMEOUT_MS,
                'get_subscription_timeout'
            );
        }
        if (stopIfStale()) return false;
        if (!subscription || !subscription.endpoint) {
            if (!isPushEnabledLocally()) return false;
            savePushLocalState({ enabled: false, endpoint: null });
            pushSyncPending = false;
            return false;
        }
        const payload = buildPushSubscriptionPayload(
            subscription,
            state.otPromptConfig.time,
            Intl.DateTimeFormat().resolvedOptions().timeZone
        );
        await requestPushEndpointSync(subscription, payload, { updateSchedule: true });
        if (stopIfStale()) return false;
        const saved = savePushLocalState({ enabled: true, endpoint: subscription.endpoint });
        pushSyncPending = !saved;
        if (saved) removePendingPushUnsubs([subscription.endpoint]);
        return saved;
    } catch (e) {
        if (stopIfStale()) return false;
        pushSyncPending = true;
        return false;
    }
}

async function sendTestPushNotification() {
    if (!isPushEnabledLocally()) {
        showToast('กรุณาเปิดแจ้งเตือนนอกแอปก่อนทดสอบ', 'info');
        return false;
    }
    return withPushBusy(async () => {
        const actionSeq = ++pushActionSeq;
        let endpoint = state.pushState && state.pushState.endpoint ? state.pushState.endpoint : null;
        let subscription = null;
        try {
            const registration = await getPushServiceWorkerRegistration();
            subscription = await withPushTimeout(
                Promise.resolve(registration.pushManager.getSubscription()),
                PUSH_SW_READY_TIMEOUT_MS,
                'get_subscription_timeout'
            );
            if (subscription && subscription.endpoint) endpoint = subscription.endpoint;
        } catch (e) {
            // Fall back to the locally stored endpoint.
        }
        if (actionSeq !== pushActionSeq) return;
        if (!endpoint) {
            showToast('ไม่พบการลงทะเบียนแจ้งเตือนนอกแอป กรุณาเปิดใหม่อีกครั้ง', 'error');
            return;
        }
        const storedEndpoint = state.pushState && state.pushState.endpoint ? state.pushState.endpoint : null;
        if (endpoint !== storedEndpoint) {
            try {
                const payload = buildPushSubscriptionPayload(
                    subscription,
                    state.otPromptConfig.time,
                    Intl.DateTimeFormat().resolvedOptions().timeZone
                );
                await requestPushEndpointSync(subscription, payload, { updateSchedule: true });
                if (actionSeq !== pushActionSeq) return;
                if (!savePushLocalState({ enabled: true, endpoint })) {
                    pushSyncPending = true;
                    syncPushSettingsUI();
                    showToast('บันทึกสถานะในเครื่องไม่สำเร็จ', 'error');
                    return;
                }
                pushSyncPending = false;
            } catch (e) {
                if (actionSeq !== pushActionSeq) return;
                if (isPushEnabledLocally()) {
                    pushSyncPending = true;
                    syncPushSettingsUI();
                }
                showToast('ซิงก์อุปกรณ์ก่อนทดสอบแจ้งเตือนไม่สำเร็จ กรุณาลองใหม่อีกครั้ง', 'error');
                return;
            }
        }
        try {
            await postPushJson(PUSH_API.test, { endpoint });
            if (actionSeq === pushActionSeq && isPushEnabledLocally()) pushSyncPending = false;
            showToast('ส่งแจ้งเตือนทดสอบนอกแอปแล้ว', 'success');
        } catch (e) {
            if (actionSeq !== pushActionSeq) return;
            if (e && e.status === 404) {
                const resynced = await resyncPushAfterMissingRecord(subscription, actionSeq);
                if (resynced) {
                    showToast('เซิร์ฟเวอร์ไม่พบอุปกรณ์นี้ ระบบซิงก์การแจ้งเตือนใหม่แล้ว ลองกดทดสอบอีกครั้ง', 'info');
                } else {
                    showToast('เซิร์ฟเวอร์ไม่พบอุปกรณ์นี้และซิงก์ใหม่ไม่สำเร็จ กรุณาเปิดแจ้งเตือนนอกแอปใหม่อีกครั้ง', 'error');
                }
                return;
            }
            if (e && e.status === 429) {
                showToast('ส่งทดสอบบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่', 'info');
                return;
            }
            showToast('ส่งแจ้งเตือนทดสอบไม่สำเร็จ ต้องมีอินเทอร์เน็ตและเปิดแจ้งเตือนไว้', 'error');
        }
    });
}

function syncPushSettingsUI() {
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
    const statusPill = document.getElementById('pushStatusPill');
    const statusLabel = document.getElementById('pushStatusLabel');
    const statusText = document.getElementById('pushStatusText');
    const toggleBtn = document.getElementById('btnTogglePush');
    const toggleLabel = document.getElementById('pushToggleLabel');
    const testBtn = document.getElementById('btnTestPushNotification');
    const info = getPushSupportInfo();
    const otEnabled = !!(state.otPromptConfig && state.otPromptConfig.enabled);
    const enabled = isPushEnabledLocally();
    const busy = pushActionBusy;
    const pending = pushSyncPending && enabled;
    const pendingOptOut = !enabled && pushPendingUnsubs.length > 0;

    let label = 'ปิดอยู่';
    let guide = 'แจ้งเตือนนอกแอปจะส่งแม้ไม่ได้เปิดแอป แต่ต้องมีอินเทอร์เน็ตและอนุญาตการแจ้งเตือนบนอุปกรณ์นี้';

    if (pendingOptOut) {
        label = 'รอซิงก์การปิด';
        guide = 'ปิดแจ้งเตือนในเครื่องแล้ว แต่ยังแจ้งเซิร์ฟเวอร์ไม่สำเร็จ ระบบจะลองใหม่เมื่อออนไลน์หรือกลับเข้าแอป';
    } else if (!otEnabled) {
        label = 'ปิดอยู่';
        guide = 'เปิด "เตือนในแอป" ด้านบนก่อน จึงจะใช้แจ้งเตือนนอกแอปได้';
    } else if (info.reason === 'ios_install_required') {
        label = 'ต้องติดตั้งก่อน';
        guide = 'ติดตั้งแอปก่อน: แชร์ → เพิ่มไปที่หน้าจอโฮม แล้วเปิดจากไอคอน (ต้องใช้ iOS 16.4 ขึ้นไป)';
    } else if (info.reason === 'unsupported') {
        label = 'ไม่รองรับ';
        guide = 'อุปกรณ์หรือเบราว์เซอร์นี้ยังไม่รองรับการแจ้งเตือนนอกแอป';
    } else if (info.reason === 'denied') {
        label = 'ถูกปฏิเสธ';
        guide = 'การแจ้งเตือนถูกปิดใน Settings ของอุปกรณ์ กรุณาเปิดให้เว็บแอปนี้ก่อน';
    } else if (pending) {
        label = 'รอซิงก์';
        guide = 'บันทึกการเปิดไว้ในเครื่องแล้ว แต่ยังซิงก์กับเซิร์ฟเวอร์ไม่สำเร็จ ระบบจะลองใหม่เมื่อเปิดหรือกลับเข้าแอป';
    } else if (enabled) {
        label = 'เปิดใช้งาน';
        guide = `เปิดแจ้งเตือนนอกแอปแล้ว ระบบจะแจ้งเตือนเวลา ${state.otPromptConfig.time} น. แม้ไม่ได้เปิดแอป (ต้องมีอินเทอร์เน็ต)`;
    }

    if (statusPill && statusLabel) {
        statusPill.className = (enabled && !pending && !pendingOptOut && otEnabled && info.canEnable && info.permission === 'granted')
            ? 'pin-status-pill ot-status-pill active'
            : 'pin-status-pill ot-status-pill';
        statusLabel.textContent = label;
    }
    if (statusText) statusText.textContent = guide;
    const summaryPushStatus = document.getElementById('otSummaryPushStatus');
    if (summaryPushStatus) summaryPushStatus.textContent = label;

    const toggleDisabled = busy || (!enabled && !(otEnabled && info.canEnable));
    if (toggleBtn) {
        toggleBtn.disabled = toggleDisabled;
        toggleBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
        toggleBtn.setAttribute('aria-busy', busy ? 'true' : 'false');
        if (toggleBtn.classList) {
            toggleBtn.classList.toggle('btn-primary', !enabled);
            toggleBtn.classList.toggle('btn-secondary', enabled);
        }
    }
    if (toggleLabel) toggleLabel.textContent = enabled ? 'ปิดแจ้งเตือนนอกแอป' : 'เปิดแจ้งเตือนนอกแอป';
    const testDisabled = busy || pending || pendingOptOut || !(enabled && otEnabled && info.supported && info.canEnable);
    if (testBtn) testBtn.disabled = testDisabled;

    // Hint only when it adds information not already in the guide; bind it only to the button(s) actually disabled.
    let hintText = '';
    if (busy) {
        hintText = 'กำลังทำงาน กรุณารอสักครู่';
    } else if (pending) {
        hintText = 'รอซิงก์กับเซิร์ฟเวอร์ก่อน จึงจะทดสอบได้';
    } else if (!enabled && otEnabled && info.canEnable && !pendingOptOut) {
        hintText = 'เปิดแจ้งเตือนนอกแอปก่อน จึงจะทดสอบได้';
    }
    const hintForToggle = !!(hintText && toggleBtn && toggleBtn.disabled);
    const hintForTest = !!(hintText && testBtn && testBtn.disabled);
    const showHint = hintForToggle || hintForTest;
    if (toggleBtn) {
        toggleBtn.setAttribute('aria-describedby', hintForToggle ? 'pushStatusText pushDisabledHint' : 'pushStatusText');
    }
    if (testBtn) {
        testBtn.setAttribute('aria-describedby', hintForTest ? 'pushStatusText pushDisabledHint' : 'pushStatusText');
    }
    const disabledHint = document.getElementById('pushDisabledHint');
    if (disabledHint) {
        disabledHint.textContent = showHint ? hintText : '';
        disabledHint.hidden = !showHint;
    }
}

function handlePushEndpointChangedMessage(data) {
    if (!data || data.type !== 'salaryhub-push-endpoint-changed') return;
    const newEndpoint = normalizePendingPushEndpoint(data.endpoint);
    if (!newEndpoint) return;
    if (!isPushEnabledLocally()) return;
    const current = normalizePendingPushEndpoint(state.pushState && state.pushState.endpoint);
    if (data.oldEndpoint && current && current !== data.oldEndpoint && current !== newEndpoint) return;
    ++pushActionSeq;
    let persistOk = removePendingPushUnsubs([newEndpoint]);
    const saved = savePushLocalState({ enabled: true, endpoint: newEndpoint });
    if (saved) {
        pushSyncPending = false;
    } else {
        persistOk = false;
        pushSyncPending = true;
        showToast('บันทึกสถานะในเครื่องไม่สำเร็จ หากเปิดแอปใหม่สถานะอาจเป็นค่าเดิม ระบบจะลองซิงก์ใหม่', 'error');
    }
    syncPushSettingsUI();
    schedulePushReconcile();
    return persistOk;
}

function initPushNotificationListeners() {
    const toggleBtn = document.getElementById('btnTogglePush');
    const testBtn = document.getElementById('btnTestPushNotification');

    if (toggleBtn) {
        toggleBtn.addEventListener('click', () => {
            if (pushActionBusy) return;
            if (isPushEnabledLocally()) {
                disablePushNotifications();
            } else {
                enablePushNotifications();
            }
        });
    }
    if (testBtn) {
        testBtn.addEventListener('click', () => {
            if (pushActionBusy) return;
            sendTestPushNotification();
        });
    }
    if (typeof navigator !== 'undefined' && navigator.serviceWorker &&
        typeof navigator.serviceWorker.addEventListener === 'function') {
        navigator.serviceWorker.addEventListener('message', (event) => {
            handlePushEndpointChangedMessage(event && event.data);
        });
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('online', () => {
            flushPendingPushUnsubs();
        });
    }
    syncPushSettingsUI();
    flushPendingPushUnsubs().then(() => {
        if (isPushEnabledLocally()) reconcilePushSubscription();
    });
}

function initOtPromptListeners() {
    const btnYes = document.getElementById('btnOtPromptYes');
    const btnNo = document.getElementById('btnOtPromptNo');
    const btnLater = document.getElementById('btnOtPromptLater');
    const btnClose = document.getElementById('closeOtPromptModalBtn');
    const btnTest = document.getElementById('btnTestOtPrompt');
    const btnResetToday = document.getElementById('btnResetTodayOtPrompt');
    const timeInput = document.getElementById('setOtPromptTime');
    const enabledInput = document.getElementById('setOtPromptEnabled');

    if (btnYes) btnYes.addEventListener('click', () => handleDailyOtPromptAnswer(true));
    if (btnNo) btnNo.addEventListener('click', () => handleDailyOtPromptAnswer(false));
    if (btnLater) btnLater.addEventListener('click', snoozeDailyOtPrompt);
    if (btnClose) btnClose.addEventListener('click', snoozeDailyOtPrompt);

    if (btnTest) {
        btnTest.addEventListener('click', () => {
            openOtPromptModal(true);
        });
    }

    if (btnResetToday) {
        btnResetToday.addEventListener('click', () => {
            const now = new Date();
            const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
            const log = getOtPromptLog();
            delete log[todayKey];
            saveOtPromptLog(log);
            state.otPromptSnoozeUntil = 0;
            syncOtPromptSettingsUI();
            showToast('รีเซ็ตสถานะวันนี้เรียบร้อย สามารถทดสอบหรือรอเด้งเตือนใหม่ได้', 'info');
        });
    }

    if (timeInput) {
        timeInput.addEventListener('change', (e) => {
            state.otPromptConfig.time = e.target.value || '17:00';
            saveDataToLocalStorage();
            syncOtPromptSettingsUI();
            updateSettingsMenuPreviews();
            if (isPushEnabledLocally()) syncPushSubscriptionTime();
            showToast(`ตั้งเวลาเตือนโอทีเป็น ${state.otPromptConfig.time} น.`, 'success');
        });
    }

    if (enabledInput) {
        enabledInput.addEventListener('change', (e) => {
            state.otPromptConfig.enabled = e.target.checked;
            saveDataToLocalStorage();
            if (!state.otPromptConfig.enabled && isPushEnabledLocally()) {
                disablePushNotifications({ toast: false, force: true });
            }
            syncOtPromptSettingsUI();
            updateSettingsMenuPreviews();
            showToast(state.otPromptConfig.enabled ? 'เปิดการเตือนโอทีแล้ว' : 'ปิดการเตือนโอทีแล้ว', 'info');
        });
    }

    syncOtPromptSettingsUI();
    initPushNotificationListeners();

    // Check periodically every 30 seconds
    setInterval(() => {
        if (typeof document !== 'undefined' && !document.hidden && !state.isLocked) {
            checkDailyOtPrompt();
        }
    }, 30000);
}

if (typeof window !== 'undefined') {
    window.openOtPromptModal = openOtPromptModal;
    window.closeOtPromptModal = closeOtPromptModal;
    window.handleDailyOtPromptAnswer = handleDailyOtPromptAnswer;
    window.checkDailyOtPrompt = checkDailyOtPrompt;
    window.syncOtPromptSettingsUI = syncOtPromptSettingsUI;
    window.salaryHubPush = {
        base64UrlToUint8Array,
        buildPushSubscriptionPayload,
        getPushSupportInfo,
        savePushLocalState,
        isPushEnabledLocally,
        withPushTimeout,
        fetchWithTimeout,
        fetchPushPublicKey,
        postPushJson,
        enablePushNotifications,
        disablePushNotifications,
        syncPushSubscriptionTime,
        reconcilePushSubscription,
        sendTestPushNotification,
        flushPendingPushUnsubs,
        loadPushPendingUnsubs,
        getPushRuntimeState: () => ({
            busy: pushActionBusy,
            pending: pushSyncPending,
            enabled: !!(state.pushState && state.pushState.enabled),
            endpoint: state.pushState && state.pushState.endpoint ? state.pushState.endpoint : null,
            pendingUnsubs: pushPendingUnsubs.slice()
        })
    };
}
