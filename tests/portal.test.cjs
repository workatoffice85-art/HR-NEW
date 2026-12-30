const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function loadPortal(name) {
    const elements = new Map();
    const events = {};
    const storage = new Map();
    const node = () => ({
        style: {}, innerHTML: '', classList: { add() {}, remove() {}, toggle() {} },
        appendChild() {}, addEventListener() {}
    });
    const document = {
        head: node(), body: node(), createElement: node,
        addEventListener(type, fn) { events[type] = fn; },
        getElementById(id) {
            if (!elements.has(id)) elements.set(id, node());
            return elements.get(id);
        }
    };
    const context = vm.createContext({
        document, window: node(), navigator: {}, console,
        localStorage: {
            getItem: key => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, value),
            removeItem: key => storage.delete(key)
        }
    });
    const run = code => vm.runInContext(code, context);
    run(fs.readFileSync(name + '/app.js', 'utf8'));
    return { run, events, storage, element: document.getElementById };
}

for (const name of ['hr', 'employee']) {
    test(name + ' handles corrupted session data', () => {
        const { run, storage } = loadPortal(name);
        const key = name === 'hr' ? 'hrSession' : 'empSession';
        storage.set(key, '{');
        assert.equal(run('readSession()'), null);
        storage.set(key, '{"id":7}');
        assert.equal(run('readSession().id'), 7);
    });
}

test('HR starts reports on local day one and refreshes site requests', () => {
    const { run, events, element } = loadPortal('hr');
    run('Date = class extends Date { constructor() { super(2026, 11, 1, 0, 15); } }');
    events.DOMContentLoaded();
    for (const id of ['reportStartDate', 'employeeReportStartDate', 'attendanceDateFilter']) {
        assert.equal(element(id).value, '2026-12-01');
    }
    run("allSiteRequests = [{id: 1, suggestedName: 'Demo site', status: 'pending'}]; renderActiveTab('siteRequests')");
    assert.match(element('siteRequestsTableBody').innerHTML, /Demo site/);
});

test('offline cache includes the local portal scripts and styles with their versions', () => {
    const worker = fs.readFileSync('sw.js', 'utf8');
    const files = vm.runInNewContext(worker + '\nCRITICAL_ASSETS', { self: { addEventListener() {} }, setInterval() {} });
    for (const dir of ['employee', 'hr']) {
        const page = fs.readFileSync(dir + '/index.html', 'utf8');
        for (const [, path] of page.matchAll(/(?:src|href)="([^"]+\.(?:js|css)(?:\?[^"]*)?)"/g)) {
            const url = new URL(path, 'https://local.invalid/' + dir + '/');
            if (url.hostname === 'local.invalid') assert.ok(files.includes(url.pathname + url.search), path);
        }
    }
});

test('employee attendance includes regular, overtime and missing checkout records', () => {
    const { run, element } = loadPortal('employee');
    run(`currentUser = { id: 1, siteAllowances: [] };
        renderMyReports(['present','late','no_checkout'].map((status,i) => ({
            employeeId: 1, status, checkIn: '2026-12-0'+(i+1)+'T08:00:00Z',
            checkOut: i === 2 ? null : '2026-12-0'+(i+1)+'T'+(16+i)+':00:00Z'
        })), '2026-12')`);
    assert.equal(element('empTotalNoCheckout').innerText, 1);
    assert.equal(element('empTotalLates').innerText, 1);
    assert.equal(element('myReportsTableBody').innerHTML.split('نعم ✓').length, 2);
});

test('dashboard email includes only pending requests, without sending mail', async () => {
    const source = fs.readFileSync('api/exec.js', 'utf8');
    const start = source.indexOf('if (action === "sendEmailDashboard")');
    const end = source.indexOf('// --- EMPLOYEE DASHBOARD INIT ---', start);
    assert.ok(start > 0 && end > start);
    let mail;
    const rows = [{ id: 1, status: 'pending' }, { id: 2, status: 'approved' }];
    const result = await vm.runInNewContext('(async () => {' + source.slice(start, end) + '})()', {
        action: 'sendEmailDashboard', req: { headers: { host: 'localhost' } },
        res: { status: () => ({ json: value => value }) },
        supabase: {}, getNotificationSettings: () => ({ enabled: true, emails: ['test@example.invalid'] }),
        fetchAllRows: table => ['attendance','employees'].includes(table) ? [] : rows,
        getCairoDateString: () => '2026-12-01', generateSecureToken: () => 'mock',
        sendEmailNotification: message => { mail = message; return { success: true }; }
    });
    assert.equal(result.success, true);
    assert.match(mail.text, /الطلبات المعلقة: 4/);
});


test('optional scripts share downloads and retry after a connection error', async () => {
    const scripts = [];
    const context = vm.createContext({
        window: {}, setTimeout, clearTimeout,
        document: { createElement: () => ({ remove() {} }), head: { appendChild: s => scripts.push(s) } }
    });
    vm.runInContext(fs.readFileSync('assets/libraries.js', 'utf8'), context);
    const load = vm.runInContext('loadPortalLibrary', context);
    assert.equal(scripts.length, 0);
    const failed = load('XLSX');
    assert.equal(load('XLSX'), failed);
    scripts[0].onerror();
    await assert.rejects(failed);
    const retry = load('XLSX');
    context.window.XLSX = {};
    scripts[1].onload();
    assert.equal(await retry, context.window.XLSX);
    await load('XLSX');
    assert.equal(scripts.length, 2);
});

test('face models are loaded once on demand and never during installation', async () => {
    const worker = fs.readFileSync('sw.js', 'utf8');
    const files = vm.runInNewContext(worker + '\nCRITICAL_ASSETS', { self: { addEventListener() {} }, setInterval() {} });
    assert.ok(!files.some(path => path.includes('/models/')));
    let downloads = 0;
    const net = () => ({ loadFromUri() { downloads++; } });
    const nets = { ssdMobilenetv1: net(), faceLandmark68Net: net(), faceRecognitionNet: net() };
    const context = { window: {}, loadPortalLibrary: async () => ({ nets }) };
    vm.runInNewContext(fs.readFileSync('employee/biometric-manager.js', 'utf8'), context);
    const manager = context.window.biometricManager;
    assert.equal(downloads, 0);
    await Promise.all([manager.loadFaceModels(), manager.loadFaceModels()]);
    await manager.loadFaceModels();
    assert.equal(downloads, 3);
});
