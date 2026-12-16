const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');

console.log('--- Starting Salary UI Regression Test Suite (total card order, mobile card states/footer, CSS semantics/contrast, SW/www cache) ---');

// 1. Markup: total revenue card sits above the mobile cards and desktop table,
//    and #tableTotalRevenue exists exactly once in the page.
const salaryTab = html.slice(html.indexOf('id="salary-tab"'), html.indexOf('id="expenses-tab"'));
const totalCardIdx = salaryTab.indexOf('class="salary-total-card"');
const totalRevenueIdx = salaryTab.indexOf('id="tableTotalRevenue"');
const mobileCardsIdx = salaryTab.indexOf('id="salaryMobileCards"');
const salaryTableIdx = salaryTab.indexOf('id="salaryBreakdownTable"');

assert.ok(totalCardIdx !== -1, 'salary tab must contain .salary-total-card');
assert.ok(totalRevenueIdx !== -1, 'salary tab must contain #tableTotalRevenue');
assert.ok(mobileCardsIdx !== -1, 'salary tab must contain #salaryMobileCards');
assert.ok(salaryTableIdx !== -1, 'salary tab must contain #salaryBreakdownTable');
assert.ok(totalCardIdx < totalRevenueIdx, 'total revenue card must wrap #tableTotalRevenue');
assert.ok(totalRevenueIdx < mobileCardsIdx, '#tableTotalRevenue must appear before #salaryMobileCards');
assert.ok(mobileCardsIdx < salaryTableIdx, 'mobile cards must appear before desktop salary table');
assert.equal((html.match(/id="tableTotalRevenue"/g) || []).length, 1, '#tableTotalRevenue must exist exactly once');
assert.match(salaryTab.slice(totalCardIdx, mobileCardsIdx), /id="tableTotalRevenue"[^>]*class="amount-number"|class="amount-number"[^>]*id="tableTotalRevenue"/, 'total card must keep #tableTotalRevenue.amount-number');

const allIds = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
const duplicateIds = allIds.filter((id, i) => allIds.indexOf(id) !== i);
assert.deepEqual([...new Set(duplicateIds)], [], 'index.html must not contain duplicate ids');
console.log('✓ salary total card order and unique ids verified');

// 2. CSS semantics: parse rules and verify state/theme coverage, light override order,
//    wrapping, and computed contrast without pinning literal colors/shadows/pixels.
function splitSelectorList(prelude) {
    const parts = [];
    let current = '';
    let depth = 0;
    let quote = null;
    for (let i = 0; i < prelude.length; i++) {
        const ch = prelude[i];
        if (quote) {
            current += ch;
            if (ch === '\\' && i + 1 < prelude.length) {
                current += prelude[++i];
            } else if (ch === quote) {
                quote = null;
            }
            continue;
        }
        if (ch === '"' || ch === "'") {
            quote = ch;
            current += ch;
        } else if (ch === '(' || ch === '[') {
            depth++;
            current += ch;
        } else if (ch === ')' || ch === ']') {
            depth = Math.max(0, depth - 1);
            current += ch;
        } else if (ch === ',' && depth === 0) {
            parts.push(current);
            current = '';
        } else {
            current += ch;
        }
    }
    parts.push(current);
    return parts;
}

function normalizeSelector(selector) {
    return selector.replace(/'/g, '"').replace(/\s+/g, ' ').trim();
}

function parseDeclarations(body) {
    const declarations = {};
    let current = '';
    let depth = 0;
    let quote = null;
    const flush = () => {
        const part = current.trim();
        current = '';
        if (!part) return;
        const colon = part.indexOf(':');
        if (colon === -1) return;
        const prop = part.slice(0, colon).trim().toLowerCase();
        const value = part.slice(colon + 1).replace(/\s*!important\s*$/i, '').trim();
        if (prop && value) declarations[prop] = value;
    };
    for (let i = 0; i < body.length; i++) {
        const ch = body[i];
        if (quote) {
            current += ch;
            if (ch === '\\' && i + 1 < body.length) current += body[++i];
            else if (ch === quote) quote = null;
            continue;
        }
        if (ch === '"' || ch === "'") {
            quote = ch;
            current += ch;
        } else if (ch === '(') {
            depth++;
            current += ch;
        } else if (ch === ')') {
            depth = Math.max(0, depth - 1);
            current += ch;
        } else if (ch === ';' && depth === 0) {
            flush();
        } else {
            current += ch;
        }
    }
    flush();
    return declarations;
}

function parseCssRules(source) {
    const cssText = source.replace(/\/\*[\s\S]*?\*\//g, '');
    const parsed = [];
    const length = cssText.length;
    let i = 0;

    function parseBlock() {
        while (i < length) {
            while (i < length && /\s/.test(cssText[i])) i++;
            if (i >= length) return;
            if (cssText[i] === '}') {
                i++;
                return;
            }
            if (cssText[i] === ';') {
                i++;
                continue;
            }

            const start = i;
            let quote = null;
            let paren = 0;
            let bracket = 0;
            while (i < length) {
                const ch = cssText[i];
                if (quote) {
                    if (ch === '\\') i += 2;
                    else {
                        i++;
                        if (ch === quote) quote = null;
                    }
                    continue;
                }
                if (ch === '"' || ch === "'") {
                    quote = ch;
                    i++;
                    continue;
                }
                if (ch === '(') paren++;
                else if (ch === ')') paren = Math.max(0, paren - 1);
                else if (ch === '[') bracket++;
                else if (ch === ']') bracket = Math.max(0, bracket - 1);
                else if (paren === 0 && bracket === 0 && (ch === '{' || ch === ';')) break;
                i++;
            }
            const prelude = cssText.slice(start, i).trim();
            if (i >= length) return;
            if (cssText[i] === ';') {
                i++;
                continue;
            }

            i++; // skip '{'
            if (/^@(media|supports|layer|container)\b/i.test(prelude)) {
                parseBlock();
                continue;
            }

            const bodyStart = i;
            let depth = 1;
            quote = null;
            while (i < length && depth > 0) {
                const ch = cssText[i];
                if (quote) {
                    if (ch === '\\') i += 2;
                    else {
                        i++;
                        if (ch === quote) quote = null;
                    }
                    continue;
                }
                if (ch === '"' || ch === "'") {
                    quote = ch;
                    i++;
                    continue;
                }
                if (ch === '{') depth++;
                else if (ch === '}') depth--;
                i++;
            }
            const body = cssText.slice(bodyStart, i - 1);
            if (prelude.startsWith('@')) continue;
            const declarations = parseDeclarations(body);
            for (const selector of splitSelectorList(prelude)) {
                const normalized = normalizeSelector(selector);
                if (normalized) parsed.push({ selector: normalized, declarations, order: parsed.length });
            }
        }
    }

    parseBlock();
    return parsed;
}

const rules = parseCssRules(css);
const normalize = normalizeSelector;

function rulesFor(selector) {
    const wanted = normalize(selector);
    return rules.filter(rule => rule.selector === wanted);
}

function requireRule(selector) {
    const matched = rulesFor(selector);
    assert.ok(matched.length > 0, `style.css must define a rule for ${selector}`);
    return matched;
}

function getDecl(selector, prop) {
    const matched = rulesFor(selector);
    let value;
    for (const rule of matched) {
        if (Object.prototype.hasOwnProperty.call(rule.declarations, prop)) value = rule.declarations[prop];
    }
    return value;
}

function requireDecl(selector, prop) {
    requireRule(selector);
    const value = getDecl(selector, prop);
    assert.ok(value !== undefined, `style.css must set ${prop} on ${selector}`);
    return value;
}

function firstOrder(selector) {
    return Math.min(...requireRule(selector).map(rule => rule.order));
}

function lastOrder(selector) {
    return Math.max(...requireRule(selector).map(rule => rule.order));
}

function collectVars(selector) {
    const vars = {};
    for (const rule of rulesFor(selector)) {
        for (const [prop, value] of Object.entries(rule.declarations)) {
            if (prop.startsWith('--')) vars[prop] = value;
        }
    }
    return vars;
}

const rootVars = collectVars(':root');
const lightVars = { ...rootVars, ...collectVars('[data-theme="light"]') };

function resolveVars(value, vars) {
    let resolved = String(value || '');
    for (let pass = 0; pass < 6; pass++) {
        const next = resolved.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^)]+))?\)/g, (match, name, fallback) => {
            if (Object.prototype.hasOwnProperty.call(vars, name)) return vars[name];
            return fallback !== undefined ? fallback.trim() : '';
        });
        if (next === resolved) break;
        resolved = next;
    }
    return resolved.trim();
}

function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360;
    s /= 100;
    l /= 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs((h / 60) % 2 - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255, a: 1 };
}

function parseColorToken(token) {
    const value = token.trim().toLowerCase();
    if (value === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
    if (value === 'white') return { r: 255, g: 255, b: 255, a: 1 };
    if (value === 'black') return { r: 0, g: 0, b: 0, a: 1 };
    if (value.startsWith('#')) {
        let hex = value.slice(1);
        if (hex.length === 3 || hex.length === 4) hex = hex.split('').map(ch => ch + ch).join('');
        assert.ok(hex.length === 6 || hex.length === 8, `unsupported hex color in test helper: ${token}`);
        const channel = offset => parseInt(hex.slice(offset, offset + 2), 16);
        return { r: channel(0), g: channel(2), b: channel(4), a: hex.length === 8 ? channel(6) / 255 : 1 };
    }
    const rgbMatch = value.match(/^rgba?\(([^)]+)\)$/);
    if (rgbMatch) {
        const parts = rgbMatch[1].replace(/\//g, ' ').split(/[\s,]+/).filter(Boolean);
        const channel = part => part.endsWith('%') ? parseFloat(part) * 2.55 : parseFloat(part);
        let alpha = 1;
        if (parts.length >= 4) alpha = parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
        return { r: channel(parts[0]), g: channel(parts[1]), b: channel(parts[2]), a: alpha };
    }
    const hslMatch = value.match(/^hsla?\(([^)]+)\)$/);
    if (hslMatch) {
        const parts = hslMatch[1].replace(/\//g, ' ').split(/[\s,]+/).filter(Boolean);
        const color = hslToRgb(parseFloat(parts[0]), parseFloat(parts[1]), parseFloat(parts[2]));
        if (parts.length >= 4) color.a = parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
        return color;
    }
    throw new Error(`Unsupported CSS color token in test helper: ${token}`);
}

function extractColorTokens(value) {
    return String(value || '').match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)/g) || [];
}

function blendColor(foreground, background, alphaMultiplier = 1) {
    const alpha = Math.max(0, Math.min(1, (foreground.a === undefined ? 1 : foreground.a) * alphaMultiplier));
    return {
        r: foreground.r * alpha + background.r * (1 - alpha),
        g: foreground.g * alpha + background.g * (1 - alpha),
        b: foreground.b * alpha + background.b * (1 - alpha),
        a: 1
    };
}

function relativeLuminance(color) {
    const linear = channel => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * linear(color.r) + 0.7152 * linear(color.g) + 0.0722 * linear(color.b);
}

function contrastRatio(foreground, background) {
    const a = relativeLuminance(foreground);
    const b = relativeLuminance(background);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function sameColor(a, b) {
    return Math.abs(a.r - b.r) < 0.5 && Math.abs(a.g - b.g) < 0.5 && Math.abs(a.b - b.b) < 0.5 && Math.abs(a.a - b.a) < 0.01;
}

function zeroAmountContrast(theme) {
    const vars = theme === 'light' ? lightVars : rootVars;
    const appBackground = extractColorTokens(resolveVars(vars['--bg-app'], vars)).map(parseColorToken);
    assert.ok(appBackground.length > 0, `--bg-app must resolve to at least one color for ${theme} theme`);
    const panelValue = resolveVars(vars['--panel-bg'], vars);
    const panelColor = parseColorToken(extractColorTokens(panelValue)[0] || 'transparent');

    const themeCardSelector = theme === 'light' ? '[data-theme="light"] .salary-card-item' : '.salary-card-item';
    const zeroBackground = getDecl('.salary-card-item.is-zero', 'background');
    const cardBackgroundValue = zeroBackground || getDecl(themeCardSelector, 'background') || getDecl('.salary-card-item', 'background');
    assert.ok(cardBackgroundValue, `card background must be defined for ${theme} theme`);
    const cardColor = parseColorToken(extractColorTokens(resolveVars(cardBackgroundValue, vars))[0] || 'transparent');

    const zeroAmountSelector = '.salary-card-item.is-zero .salary-item-amount';
    const amountColorValue = getDecl(zeroAmountSelector, 'color') || getDecl('.salary-item-amount', 'color');
    assert.ok(amountColorValue, 'zero amount color must be defined');
    const amountColor = parseColorToken(extractColorTokens(resolveVars(amountColorValue, vars))[0]);
    const cardOpacity = parseFloat(getDecl('.salary-card-item.is-zero', 'opacity') || getDecl('.salary-card-item', 'opacity') || '1');
    const amountOpacity = parseFloat(getDecl(zeroAmountSelector, 'opacity') || getDecl('.salary-item-amount', 'opacity') || '1');

    const ratios = appBackground.map(body => {
        const panelOverBody = blendColor(panelColor, body);
        const cardOverPanel = blendColor(cardColor, panelOverBody);
        const amountInsideCard = blendColor(amountColor, cardOverPanel, amountOpacity);
        const renderedBackground = blendColor(cardOverPanel, panelOverBody, cardOpacity);
        const renderedText = blendColor(amountInsideCard, panelOverBody, cardOpacity);
        return contrastRatio(renderedText, renderedBackground);
    });
    return Math.min(...ratios);
}

// State/theme rules must exist, with light overrides after their dark/base rules.
['.salary-card-item.has-value', '[data-theme="light"] .salary-card-item.has-value',
 '.salary-item-icon', '.salary-card-item.has-value .salary-item-icon',
 '[data-theme="light"] .salary-card-item.has-value .salary-item-icon',
 '.salary-card-item.is-zero .salary-item-amount', '.salary-card-foot',
 '.salary-foot-label', '.salary-item-amount', '.salary-card-body', '.salary-item-badge'
].forEach(requireRule);

for (const prop of ['background', 'border-color']) {
    requireDecl('.salary-card-item.has-value', prop);
    requireDecl('[data-theme="light"] .salary-card-item.has-value', prop);
}
assert.ok(
    firstOrder('[data-theme="light"] .salary-card-item.has-value') > lastOrder('.salary-card-item.has-value'),
    'light .has-value override must come after the dark .has-value rule'
);
for (const prop of ['color', 'background', 'border-color']) {
    requireDecl('.salary-card-item.has-value .salary-item-icon', prop);
    requireDecl('[data-theme="light"] .salary-card-item.has-value .salary-item-icon', prop);
}
assert.ok(
    firstOrder('[data-theme="light"] .salary-card-item.has-value .salary-item-icon') > lastOrder('.salary-card-item.has-value .salary-item-icon') &&
    firstOrder('[data-theme="light"] .salary-card-item.has-value .salary-item-icon') > lastOrder('.salary-item-icon'),
    'light .has-value icon override must come after the dark icon rules'
);
if (rulesFor('[data-theme="light"] .salary-card-foot').length > 0) {
    assert.ok(
        firstOrder('[data-theme="light"] .salary-card-foot') > lastOrder('.salary-card-foot'),
        'light .salary-card-foot override must come after the base footer rule'
    );
}

// Footer and amount layout semantics.
assert.match(requireDecl('.salary-card-foot', 'display'), /flex/, 'card footer must use flex layout');
assert.match(requireDecl('.salary-card-foot', 'justify-content'), /space-between/, 'card footer must split label and amount');
assert.ok(getDecl('.salary-card-foot', 'border-top') || getDecl('.salary-card-foot', 'border'), 'card footer must keep a visible divider');
requireDecl('.salary-foot-label', 'color');
assert.ok(
    getDecl('.salary-item-amount', 'text-align') === 'right' || getDecl('.salary-item-amount', 'margin-left') === 'auto',
    'card amount must be pushed to the right side'
);

// Zero state: amount must remain visually distinct and meet WCAG AA contrast in both themes.
const zeroAmountSelector = '.salary-card-item.is-zero .salary-item-amount';
requireDecl(zeroAmountSelector, 'color');
const zeroColor = parseColorToken(extractColorTokens(resolveVars(getDecl(zeroAmountSelector, 'color'), lightVars))[0]);
const normalColor = parseColorToken(extractColorTokens(resolveVars(getDecl('.salary-item-amount', 'color'), lightVars))[0]);
const zeroWeight = getDecl(zeroAmountSelector, 'font-weight');
const normalWeight = getDecl('.salary-item-amount', 'font-weight');
assert.ok(
    !sameColor(zeroColor, normalColor) || zeroWeight !== normalWeight,
    'zero amount must stay visually distinct from normal amounts'
);
const lightZeroContrast = zeroAmountContrast('light');
const darkZeroContrast = zeroAmountContrast('dark');
assert.ok(lightZeroContrast >= 4.5, `light zero amount contrast must be >= 4.5:1, got ${lightZeroContrast.toFixed(2)}:1`);
assert.ok(darkZeroContrast >= 4.5, `dark zero amount contrast must be >= 4.5:1, got ${darkZeroContrast.toFixed(2)}:1`);
console.log(`✓ mobile card state/theme rules, override order, footer, and contrast verified (is-zero amount: light ${lightZeroContrast.toFixed(2)}:1, dark ${darkZeroContrast.toFixed(2)}:1)`);

// Badge must be able to wrap inside the 2-column mobile card instead of being truncated.
const badgeWhiteSpace = (getDecl('.salary-item-badge', 'white-space') || 'normal').toLowerCase();
assert.ok(
    ['normal', 'pre-wrap', 'pre-line', 'break-spaces'].includes(badgeWhiteSpace),
    `.salary-item-badge must allow wrapping, found white-space: ${badgeWhiteSpace}`
);
const badgeTextOverflow = (getDecl('.salary-item-badge', 'text-overflow') || '').toLowerCase();
const badgeOverflow = (getDecl('.salary-item-badge', 'overflow') || getDecl('.salary-item-badge', 'overflow-x') || '').toLowerCase();
assert.ok(
    !(badgeTextOverflow === 'ellipsis' && (badgeOverflow === 'hidden' || badgeWhiteSpace === 'nowrap')),
    '.salary-item-badge must not be forced into nowrap + ellipsis truncation'
);
const badgeWrapToken = `${getDecl('.salary-item-badge', 'overflow-wrap') || ''} ${getDecl('.salary-item-badge', 'word-break') || ''}`.toLowerCase();
const badgeCanShrink = getDecl('.salary-item-badge', 'min-width') === '0' || /^[01]/.test(getDecl('.salary-item-badge', 'flex-shrink') || '') || getDecl('.salary-item-badge', 'flex-shrink') === '0';
assert.ok(
    badgeWhiteSpace === 'normal' || /anywhere|break-word|break-all/.test(badgeWrapToken) || badgeCanShrink,
    'badge must be able to wrap long half-day deduction text inside the card'
);
const bodyFlexWrap = (getDecl('.salary-card-body', 'flex-wrap') || '').toLowerCase();
assert.ok(
    bodyFlexWrap === 'wrap' || badgeCanShrink,
    'mobile card body/badge must allow the badge to wrap without breaking the 2-column layout'
);
console.log('✓ mobile salary card badge wrapping verified (no nowrap + ellipsis truncation)');

// 3. Runtime renderSalaryTable: status classes, footer label, table rows, and total revenue updates.
const tbody = { innerHTML: '' };
const mobileContainer = { innerHTML: '' };
const totalEl = { textContent: '' };
const mockElements = {
    salaryMobileCards: mobileContainer,
    tableTotalRevenue: totalEl
};

const context = {
    console,
    document: {
        addEventListener: () => {},
        getElementById: (id) => mockElements[id] || null,
        querySelectorAll: () => [],
        querySelector: (selector) => selector === '#salaryBreakdownTable tbody' ? tbody : null,
        documentElement: { getAttribute: () => 'dark' }
    },
    window: { addEventListener: () => {} },
    localStorage: {
        getItem: () => null,
        setItem: () => {}
    },
    setTimeout: (fn) => fn(),
    clearTimeout: () => {},
    Date,
    Math,
    JSON
};

const appSource = app + `
globalThis.__salaryUiTest = {
    state,
    renderSalaryTable,
    applyPayroll(inputs, configPatch) {
        if (configPatch) Object.assign(state.config, configPatch);
        Object.assign(state.inputs, inputs);
        calculations = calculatePayroll(state.config, state.inputs, state.expenses);
        return calculations;
    }
};
`;

vm.createContext(context);
vm.runInContext(appSource, context);
const testApi = context.__salaryUiTest;

function expectedTotal(value) {
    return value.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function parseMobileCards(markup) {
    const cardRe = /<div class="salary-card-item (has-value|is-zero)">[\s\S]*?<span class="salary-item-title">([^<]+)<\/span>[\s\S]*?<div class="salary-card-foot">\s*<span class="salary-foot-label">([^<]+)<\/span>\s*<span class="salary-item-amount">([^<]+)<\/span>/g;
    return [...markup.matchAll(cardRe)].map(match => ({
        state: match[1],
        title: match[2],
        footLabel: match[3],
        amountText: match[4]
    }));
}

// 3a. Mixed values: positive rows get .has-value, zero rows get .is-zero.
const mixedCalc = testApi.applyPayroll({
    daysWorked: 20, halfDays: 0, otDays: 0, weekendDays: 0, shiftDays: 0, bonus: 0
});
testApi.renderSalaryTable();
const mixedCards = parseMobileCards(mobileContainer.innerHTML);
assert.ok(mixedCards.length >= 10, 'mobile cards must render all salary items');
assert.equal(
    (tbody.innerHTML.match(/<tr>/g) || []).length,
    mixedCards.length,
    'desktop table rows must match mobile card count'
);
assert.equal(totalEl.textContent, expectedTotal(mixedCalc.totalRevenue), '#tableTotalRevenue must show calculated total revenue');
assert.notEqual(totalEl.textContent, '0.00', 'mixed scenario must have a non-zero total revenue');

let positiveCards = 0;
let zeroCards = 0;
for (const card of mixedCards) {
    assert.equal(card.footLabel, 'รวม', `card "${card.title}" footer must use the รวม label`);
    const numeric = Number(card.amountText.replace(/[^\d.-]/g, ''));
    assert.ok(Number.isFinite(numeric), `card "${card.title}" amount must be numeric: ${card.amountText}`);
    if (numeric > 0) {
        assert.equal(card.state, 'has-value', `card "${card.title}" with ${numeric} must use .has-value`);
        positiveCards++;
    } else {
        assert.equal(card.state, 'is-zero', `card "${card.title}" with ${numeric} must use .is-zero`);
        zeroCards++;
    }
}
assert.ok(positiveCards > 0, 'mixed scenario must render at least one .has-value card');
assert.ok(zeroCards > 0, 'mixed scenario must render at least one .is-zero card');

// 3b. All-zero payroll: every card switches to .is-zero and total revenue resets to 0.00.
const zeroCalc = testApi.applyPayroll({
    daysWorked: 0, halfDays: 0, otDays: 0, weekendDays: 0, shiftDays: 0, bonus: 0
}, {
    baseSalary: 0, shiftRate: 0, breakfastRate: 0, otFoodRate: 0, travelRate: 0,
    targetRate: 0, rentRate: 0, diligenceRate: 0, incentiveRate: 0, socialSecurity: 0
});
testApi.renderSalaryTable();
const zeroRenderedCards = parseMobileCards(mobileContainer.innerHTML);
assert.equal(zeroRenderedCards.length, mixedCards.length, 'zero scenario must still render every mobile card');
assert.equal(zeroCalc.totalRevenue, 0, 'zero payroll must calculate zero total revenue');
assert.equal(totalEl.textContent, expectedTotal(0), '#tableTotalRevenue must reset when total revenue becomes zero');
assert.ok(zeroRenderedCards.every(card => card.state === 'is-zero'), 'every card must use .is-zero when all amounts are zero');
assert.ok(zeroRenderedCards.every(card => card.footLabel === 'รวม'), 'zero cards must keep the รวม footer label');
assert.doesNotMatch(mobileContainer.innerHTML, /class="salary-card-item has-value"/, 'no card may stay .has-value at zero');

// 3c. Half-day leave keeps the full deduction text in the mobile badge markup.
const halfDayCalc = testApi.applyPayroll({
    daysWorked: 20, halfDays: 2, otDays: 0, weekendDays: 0, shiftDays: 0, bonus: 0
}, {
    baseSalary: 30000, shiftRate: 0, breakfastRate: 0, otFoodRate: 0, travelRate: 0,
    targetRate: 0, rentRate: 0, diligenceRate: 0, incentiveRate: 0, socialSecurity: 0
});
testApi.renderSalaryTable();
const halfDayBadge = (mobileContainer.innerHTML.match(/<span class="salary-item-badge">([^<]+)<\/span>/) || [])[1] || '';
assert.match(halfDayBadge, /ลาครึ่งวัน 2 วัน/, 'half-day badge must contain the full leave day count');
assert.ok(
    halfDayBadge.includes(`฿${(halfDayCalc.halfDayDeduction || 0).toFixed(2)}`),
    `half-day badge must contain the full deduction amount, got: ${halfDayBadge}`
);
console.log('✓ runtime renderSalaryTable statuses, footers, rows, half-day badge text, and total revenue updates verified');

// 4. Service worker cache and assets: always verify root; verify www/ only when built.
function extractCacheName(source, label) {
    const match = source.match(/const CACHE_NAME\s*=\s*['"]([^'"]+)['"]/);
    assert.ok(match, `${label} must define CACHE_NAME`);
    return match[1];
}

const swCode = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const rootCache = extractCacheName(swCode, 'root sw.js');
assert.match(rootCache, /^salaryhub-v\d+$/, 'CACHE_NAME must keep the salaryhub-vN format');

const assetsMatch = swCode.match(/const STATIC_ASSETS\s*=\s*\[([\s\S]*?)\];/);
assert.ok(assetsMatch, 'sw.js must define STATIC_ASSETS');
const assets = [...assetsMatch[1].matchAll(/['"]([^'"]+)['"]/g)].map(match => match[1]);
for (const required of ['./index.html', './style.css', './app.js', './manifest.json', './manifest.webmanifest']) {
    assert.ok(assets.includes(required), `STATIC_ASSETS must include ${required}`);
}
const localAssets = assets
    .filter(asset => !/^https?:\/\//.test(asset))
    .map(asset => ({ asset, relative: asset.replace(/^\.\//, '').replace(/^\//, '').replace(/\/$/, '') }))
    .filter(entry => entry.relative);
for (const { asset, relative } of localAssets) {
    assert.ok(fs.existsSync(path.join(ROOT, relative)), `root asset must exist for ${asset}`);
}
console.log('✓ root sw.js CACHE_NAME and STATIC_ASSETS existence verified');

const wwwDir = path.join(ROOT, 'www');
if (!fs.existsSync(wwwDir) || !fs.statSync(wwwDir).isDirectory()) {
    console.log('⚠ SKIP www checks: www/ has not been built yet (run npm run build to enable them); root sw.js/cache/assets checks still ran');
} else {
    const wwwSwPath = path.join(wwwDir, 'sw.js');
    assert.ok(fs.existsSync(wwwSwPath), 'www/ exists but www/sw.js is missing; run npm run build');
    const wwwSwCode = fs.readFileSync(wwwSwPath, 'utf8');
    const wwwCache = extractCacheName(wwwSwCode, 'www/sw.js');
    assert.equal(rootCache, wwwCache, 'root sw.js and www/sw.js must use the same CACHE_NAME');
    for (const { asset, relative } of localAssets) {
        assert.ok(fs.existsSync(path.join(wwwDir, relative)), `www asset must exist for ${asset}`);
    }
    for (const file of ['index.html', 'app.js', 'style.css', 'sw.js', 'manifest.json', 'manifest.webmanifest']) {
        const rootFile = fs.readFileSync(path.join(ROOT, file));
        const wwwFile = fs.readFileSync(path.join(wwwDir, file));
        assert.ok(rootFile.equals(wwwFile), `www/${file} must match root ${file} (run npm run build)`);
    }
    console.log('✓ root/www CACHE_NAME, STATIC_ASSETS existence, and build sync verified');
}

console.log('\nAll Salary UI regression assertions PASSED successfully!');
