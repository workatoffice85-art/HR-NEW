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
    run(fs.readFileSync('assets/after-work.js', 'utf8'));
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

function attendance(day, from, to, employeeId = 'a', status = 'present') {
    return { employeeId, status, checkIn: day + 'T' + from + '+02:00',
        checkOut: to && day + 'T' + to + '+02:00' };
}

function overtime(records, from = '2027-01-01', to = '2027-01-31', id = 'a') {
    const { run } = loadPortal('hr');
    const report = run('AfterWork.calculate(' + JSON.stringify(records) + ', "' + from + '", "' + to + '")');
    return { ...report.get(id) };
}

test('21:01 is inclusive and requires eight completed hours', () => {
    for (const [from, to, special, earned] of [
        ['08:00', '20:59', 0, 17940], ['08:00', '21:00:59', 0, 18059],
        ['08:00', '21:01', 1, 0], ['08:00', '23:00', 1, 0],
        ['14:00', '21:30', 0, 0], ['14:00', '22:00', 1, 0],
        ['14:00', '22:01', 1, 0], ['08:00', null, 0, 0]
    ]) {
        const result = overtime([attendance('2027-01-03', from, to)]);
        assert.equal(result.special, special, from + ' to ' + to);
        assert.equal(result.earned, earned);
    }
    assert.equal(overtime([attendance('2027-01-03','08:00','23:00','a','no_checkout')]).due, 0);
});

test('only the December remainder is carried, with January special days kept separate', () => {
    const records = [
        attendance('2026-11-03','08:00','18:00'),
        attendance('2026-12-03','08:00','23:00'),
        attendance('2026-12-04','08:00','23:00'),
        attendance('2026-12-05','08:00','17:00'),
        attendance('2027-01-03','08:00','17:00'),
        attendance('2027-01-04','08:00','23:00'),
        attendance('2027-01-05','08:00','19:00'),
        attendance('2027-01-05','08:00','20:00','b')
    ];
    assert.deepEqual(overtime(records), { opening:25200, earned:14400, whole:1, special:1, due:2, closing:10800 });
    assert.equal(overtime(records,'2027-02-01','2027-02-28').opening, 10800);
    assert.equal(overtime(records,'2028-01-01','2028-01-31').opening, 10800);
    assert.equal(overtime(records,'2027-01-04','2027-01-05').due, 1);
    assert.equal(overtime(records,'2027-01-01','2027-01-31','b').closing, 14400);
    const { run, element } = loadPortal('employee');
    run("currentUser = {id:'a'}; renderMyReports(" + JSON.stringify(records.slice(0,-1)) + ", '2026-12')");
    assert.equal(element('empTotalAfterWorkOvertimeDays').innerText, '1 يوم و 7 ساعة');
    run("renderMyReports(" + JSON.stringify(records.slice(0,-1)) + ", '2027-01')");
    assert.equal(element('empTotalAfterWorkOvertimeDays').innerText, '2 يوم');
    assert.match(element('myReportsTableBody').innerHTML, /يوم استثنائي/);
});

test('no duplicate special days or double counting of the same shift', () => {
    const a = attendance('2027-01-03','08:00','23:00');
    const b = attendance('2027-01-03','10:00','21:45');
    const c = attendance('2027-01-04','08:00','16:01');
    const records = [a,b,c,{...a},{...c}];
    assert.deepEqual(overtime(records), { opening:0, earned:60, whole:0, special:1, due:1, closing:60 });
});

test('an ordinary full day plus precise minutes crosses the year boundary once', () => {
    const records = [attendance('2027-12-02','05:00','20:59'), attendance('2028-01-02','08:00','16:01')];
    assert.deepEqual(overtime(records, '2028-01-01','2028-01-31'),
        { opening:28740, earned:60, whole:1, special:0, due:1, closing:0 });
});

test('December rounding cannot reissue a day already credited, and automatic closing is excluded', () => {
    const december = attendance('2026-12-07','08:00','23:59:59');
    const auto = { ...attendance('2027-01-01','08:00','23:59:59.999','a','overtime'), totalHours:0 };
    assert.deepEqual(overtime([december,auto]), { opening:0, earned:0, whole:0, special:0, due:0, closing:0 });
});

test('custom dates use earlier hours without reissuing completed days', () => {
    const records = [
        attendance('2026-12-07','08:00','23:00'),
        attendance('2027-01-03','08:00','18:00'),
        attendance('2027-01-04','08:00','21:01'),
        attendance('2027-01-05','08:00','19:00')
    ];
    assert.deepEqual(overtime(records, '2027-01-04','2027-01-05'),
        { opening:3600, earned:10800, whole:0, special:1, due:1, closing:14400 });
    assert.deepEqual(overtime(records.reverse(),'2027-01-01','2027-01-31'),
        { opening:25200, earned:18000, whole:1, special:1, due:2, closing:14400 });
});

test('report archive queries include the December seed even years later', () => {
    const { run } = loadPortal('hr');
    assert.equal(run("AfterWork.historyStart('2029-02-01','2029-02-28')"), '2026-12-01');
    assert.equal(run("AfterWork.historyStart('2026-09-01','2026-09-30')"), '2026-09-01');
});
