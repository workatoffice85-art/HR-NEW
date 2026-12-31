// Premium Custom Toast Notifications override for window.alert
(function () {
    const style = document.createElement('style');
    style.innerHTML = `
        #custom-toast-container {
            position: fixed;
            top: 20px;
            left: 50%;
            transform: translateX(-50%);
            z-index: 999999;
            display: flex;
            flex-direction: column;
            gap: 10px;
            pointer-events: none;
            width: 90%;
            max-width: 400px;
            font-family: 'Tajawal', sans-serif;
        }
        .custom-toast {
            background: rgba(30, 41, 59, 0.95);
            backdrop-filter: blur(12px);
            -webkit-backdrop-filter: blur(12px);
            border: 1px solid rgba(255, 255, 255, 0.08);
            color: #f8fafc;
            padding: 14px 20px;
            border-radius: 12px;
            font-size: 0.9rem;
            font-weight: bold;
            box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.5);
            display: flex;
            align-items: center;
            gap: 12px;
            pointer-events: auto;
            direction: rtl;
            transform: translateY(-20px);
            opacity: 0;
            transition: all 0.4s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .custom-toast.show {
            transform: translateY(0);
            opacity: 1;
        }
        .custom-toast.success {
            border-color: rgba(94, 173, 50, 0.45);
            box-shadow: 0 10px 25px -5px rgba(94, 173, 50, 0.2);
        }
        .custom-toast.error {
            border-color: rgba(239, 68, 68, 0.45);
            box-shadow: 0 10px 25px -5px rgba(239, 68, 68, 0.2);
        }
        .custom-toast.info {
            border-color: rgba(99, 102, 241, 0.45);
            box-shadow: 0 10px 25px -5px rgba(99, 102, 241, 0.2);
        }
        .custom-toast-icon {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 24px;
            height: 24px;
            border-radius: 50%;
            font-size: 0.8rem;
            font-weight: bold;
            flex-shrink: 0;
        }
        .custom-toast-icon.success {
            background: rgba(94, 173, 50, 0.2);
            color: #a3e635;
        }
        .custom-toast-icon.error {
            background: rgba(239, 68, 68, 0.2);
            color: #f87171;
        }
        .custom-toast-icon.info {
            background: rgba(99, 102, 241, 0.2);
            color: #818cf8;
        }
    `;
    document.head.appendChild(style);

    let container = document.getElementById('custom-toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'custom-toast-container';
        document.body.appendChild(container);
    }

    window.alert = function (message) {
        if (!message) return;
        const msgStr = String(message).trim();

        let type = 'info';
        let icon = 'ℹ️';
        let cleanMsg = msgStr;

        if (msgStr.startsWith('✅') || msgStr.includes('نجاح') || msgStr.includes('تم ')) {
            type = 'success';
            icon = '✓';
            cleanMsg = msgStr.replace(/^[✅\s]+/, '');
        } else if (msgStr.startsWith('❌') || msgStr.includes('خطأ') || msgStr.includes('فشل') || msgStr.includes('عذراً') || msgStr.includes('الرجاء') || msgStr.includes('يرجى')) {
            type = 'error';
            icon = '✕';
            cleanMsg = msgStr.replace(/^[❌\s]+/, '');
        }

        const toast = document.createElement('div');
        toast.className = `custom-toast ${type}`;

        toast.innerHTML = `
            <span class="custom-toast-icon ${type}">${icon}</span>
            <span style="flex: 1; line-height: 1.4;">${cleanMsg}</span>
        `;

        container.appendChild(toast);

        setTimeout(() => toast.classList.add('show'), 10);

        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 400);
        }, 3500);
    };
})();

const API_URL = '/api/exec';
// const OLD_BACKUP_API = 'https://script.google.com/macros/s/AKfycbwNhaRKDP-7M4dXSQend8RbYPkXRgs5nzN0-BmNzxEO8IkBN9lt6KDtJCdOqpovhJEY1Q/exec';

// Local Cache Helper for HR Portal (SWR - Stale-While-Revalidate)
const HrCache = {
    get: (key) => {
        try {
            const cached = localStorage.getItem(key);
            if (cached) {
                const parsed = JSON.parse(cached);
                // Cache valid if under 24 hours
                if (Date.now() - parsed.timestamp < 24 * 60 * 60 * 1000) {
                    return parsed.data;
                }
            }
        } catch (e) {
            console.error('Error reading from HrCache:', e);
        }
        return null;
    },
    set: (key, data) => {
        try {
            localStorage.setItem(key, JSON.stringify({
                timestamp: Date.now(),
                data: data
            }));
        } catch (e) {
            console.error('Error writing to HrCache:', e);
        }
    },
    clearAll: () => {
        try {
            localStorage.removeItem('hr_dashboard_data');
            localStorage.removeItem('hr_dashboard_data_v2');
            localStorage.removeItem('hr_official_holidays');
        } catch (e) {
            console.error('Error clearing HrCache:', e);
        }
    }
};

let hrSession = null;
let allAttendanceData = [];
let allEmployees = [];
let allSites = [];
let currentSiteAllowances = [];
let allSiteRequests = [];
let allAllowanceRequests = [];
let approvedAllowanceExtraMap = null;
let allLeaveRequests = [];
let appSettings = {};
let allOfficialHolidays = [];
let latesChartInstance = null;
let attendanceViewMode = 'present'; // 'present' or 'absent'
let parseMapLinkTimer = null;
let parseMapLinkRequestId = 0;
let isInitialDataLoaded = false;

document.addEventListener('DOMContentLoaded', () => {
    // Set default dates
    const now = new Date();
    const todayStr = getLocalDateKey(now);
    const firstDayOfMonth = todayStr.slice(0, 7) + '-01';

    document.getElementById('attendanceDateFilter').value = todayStr;
    document.getElementById('reportStartDate').value = firstDayOfMonth;
    document.getElementById('reportEndDate').value = todayStr;
    document.getElementById('employeeReportStartDate').value = firstDayOfMonth;
    document.getElementById('employeeReportEndDate').value = todayStr;

    checkSession();
});

function readSession() {
    try {
        const session = JSON.parse(localStorage.getItem('hrSession'));
        return session && typeof session === 'object' && !Array.isArray(session) ? session : null;
    } catch (error) {
        return null;
    }
}

function checkSession() {
    const session = readSession();
    if (session) {
        hrSession = session;
        document.getElementById('hrNameDisplay').innerText = session.name || 'مدير النظام';
        document.getElementById('hrLoginSection').classList.add('hidden');
        document.getElementById('dashboardSection').classList.remove('hidden');
        initDashboard();

        // Restore active tab
        const savedTab = localStorage.getItem('hrActiveTab');
        if (savedTab && document.getElementById('tab-' + savedTab)) {
            showTab(savedTab);
        }
    }
}

async function loginHR() {
    const email = document.getElementById('hrIdentifier').value.trim();
    const pass = document.getElementById('hrPass').value.trim();
    if (!email || !pass) return;

    const btn = document.getElementById('loginSubmit');
    if (btn) btn.innerText = 'جاري التحقق...';

    try {
        const response = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({ action: 'login', identifier: email, password: pass, role: 'hr' }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await response.json();

        if (result.success) {
            localStorage.setItem('hrSession', JSON.stringify(result.data));
            checkSession();
        } else {
            document.getElementById('loginError').innerText = result.message || 'خطأ في بيانات الدخول أو لا تملك صلاحيات HR';
            document.getElementById('loginError').classList.remove('hidden');
        }
    } catch (e) {
        document.getElementById('loginError').innerText = 'فشل الاتصال بالخادم: ' + e.message;
        document.getElementById('loginError').classList.remove('hidden');
        console.error(e);
    }
    if (btn) btn.innerText = 'تسجيل الدخول';
}

function logout() {
    HrCache.clearAll();
    localStorage.removeItem('hrSession');
    location.reload();
}

function showTab(tabName) {
    // Hide all tabs and reset active states
    document.querySelectorAll('.tab-content').forEach(el => el.classList.add('hidden'));
    document.querySelectorAll('.nav-link').forEach(el => el.classList.remove('active'));

    // Show target tab
    const targetTab = document.getElementById('tab-' + tabName);
    if (targetTab) {
        targetTab.classList.remove('hidden');
        // Scroll to top of main content
        const mainContent = document.querySelector('.main-content');
        if (mainContent) mainContent.scrollTop = 0;
    }

    // Highlight the active nav link
    document.querySelectorAll('.nav-link').forEach(link => {
        const onclickAttr = link.getAttribute('onclick');
        if (onclickAttr && onclickAttr.includes(`'${tabName}'`)) {
            link.classList.add('active');
        }
    });

    // Save active tab
    localStorage.setItem('hrActiveTab', tabName);

    // Reset loader state before fetching new data
    const loader = document.getElementById('loader');
    if (loader) loader.classList.add('hidden');

    // Fetch data for the active tab
    if (tabName === 'attendance') fetchAttendance();
    if (tabName === 'employees') fetchEmployees();
    if (tabName === 'sites') fetchSites();
    if (tabName === 'siteRequests') fetchSiteRequests();
    if (tabName === 'allowanceRequests') fetchAllowanceRequests();
    if (tabName === 'reports') generateReport();
    if (tabName === 'employeeDetails') initEmployeeDetailedTab();
    if (tabName === 'settings') {
        fetchSettings();
        loadBackupStatus();
    }
    if (tabName === 'officialHolidays') fetchOfficialHolidays();
    if (tabName === 'leaveRequests') fetchLeaveRequests();
    if (tabName === 'deviceManagement') {
        // Non-blocking fetch to improve INP
        setTimeout(() => {
            Promise.all([fetchDeviceChangeRequests(), fetchAllDevices()]);
        }, 0);
    }

    // Close sidebar on mobile after clicking a link
    const sidebar = document.querySelector('.sidebar');
    if (window.innerWidth <= 768 && sidebar && sidebar.classList.contains('active')) {
        toggleSidebar();
    }
}

async function initDashboard(forceRefresh = false) {
    if (isInitialDataLoaded && !forceRefresh) return;

    // Try loading from cache for instant rendering
    const cachedData = HrCache.get('hr_dashboard_data_v2');
    const cachedHolidays = HrCache.get('hr_official_holidays');

    let hasCache = false;
    if (cachedData && cachedHolidays && !forceRefresh) {
        allAttendanceData = cachedData.attendance || [];
        allEmployees = cachedData.employees || [];
        allSites = cachedData.sites || [];
        allSiteRequests = cachedData.siteRequests || [];
        allAllowanceRequests = cachedData.allowanceRequests || [];
        approvedAllowanceExtraMap = null;
        allLeaveRequests = cachedData.leaveRequests || [];
        appSettings = cachedData.settings || {};
        allOfficialHolidays = cachedHolidays || [];

        isInitialDataLoaded = true;

        // Render the current active tab instantly
        const activeTab = localStorage.getItem('hrActiveTab') || 'attendance';
        renderActiveTab(activeTab);

        // Initialize notifications
        initNotifications();
        hasCache = true;
    }

    // If no cache or if we are forcing refresh, show loader. Otherwise, perform a silent update in the background.
    if (!hasCache || forceRefresh) {
        const loader = document.getElementById('loader');
        if (loader) loader.classList.remove('hidden');
    }

    try {
        // Fetch dashboard data and official holidays in parallel
        const [dashboardRes, holidaysRes] = await Promise.all([
            fetch(`${API_URL}?action=getDashboardData`),
            fetch(`${API_URL}?action=getOfficialHolidays`)
        ]);

        const result = await dashboardRes.json();
        const holidaysResult = await holidaysRes.json();

        if (result.success) {
            allAttendanceData = result.attendance || [];
            allEmployees = result.employees || [];
            allSites = result.sites || [];
            allSiteRequests = result.siteRequests || [];
            allAllowanceRequests = result.allowanceRequests || [];
            approvedAllowanceExtraMap = null;
            allLeaveRequests = result.leaveRequests || [];
            appSettings = result.settings || {};

            if (holidaysResult.success) {
                allOfficialHolidays = holidaysResult.data || [];
            }

            // Save to cache for future instant loading
            HrCache.set('hr_dashboard_data_v2', result);
            HrCache.set('hr_official_holidays', allOfficialHolidays);

            isInitialDataLoaded = true;

            // Render the active tab with fresh data
            const activeTab = localStorage.getItem('hrActiveTab') || 'attendance';
            renderActiveTab(activeTab);

            // Initialize notifications
            initNotifications();
        }
    } catch (e) {
        console.error("Initial load failed", e);
    }

    const loader = document.getElementById('loader');
    if (loader) loader.classList.add('hidden');
}

function renderActiveTab(tabName) {
    if (tabName === 'attendance') renderAttendanceTable(allAttendanceData);
    if (tabName === 'employees') renderEmployeesTable(allEmployees);
    if (tabName === 'sites') renderSitesTable(allSites);
    if (tabName === 'siteRequests') renderSiteRequestsTable(allSiteRequests);
    if (tabName === 'allowanceRequests') renderAllowanceRequestsTable(allAllowanceRequests);
    if (tabName === 'leaveRequests') renderLeaveRequestsTable(allLeaveRequests);
    if (tabName === 'settings') renderSettings(appSettings);
    if (tabName === 'deviceManagement') {
        setTimeout(() => {
            Promise.all([fetchDeviceChangeRequests(), fetchAllDevices()]);
        }, 0);
    }
}

async function fetchAttendance(force = false) {
    if (!force && allAttendanceData.length) {
        renderAttendanceTable(allAttendanceData);
        return;
    }
    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(`${API_URL}?action=getAttendance`);
        const result = await res.json();
        if (result.success) {
            allAttendanceData = result.data;
            renderAttendanceTable(allAttendanceData);
        }
    } catch (e) { console.error(e); }
    document.getElementById('loader').classList.add('hidden');
}

async function refreshData() {
    await initDashboard(true);
}

async function sendEmailDashboard() {
    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({ action: 'sendEmailDashboard' }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();
        if (result.success) {
            alert("✅ " + (result.message || "تم إرسال ملخص لوحة التحكم للبريد الإلكتروني بنجاح."));
        } else {
            alert("❌ فشل الإرسال: " + result.message);
        }
    } catch (e) {
        console.error(e);
        alert("❌ خطأ في الاتصال بالخادم.");
    }
    document.getElementById('loader').classList.add('hidden');
}

// Helper: Extract Cairo time from ISO string (format: 2026-04-26T09:34:48+02:00)
// Returns time in format "9:34:48 ص" without any timezone conversion
function formatCairoTime(isoString) {
    if (!isoString) return '-';
    // Match the time part before the timezone offset: T09:34:48+02:00 -> 09:34:48
    const match = isoString.match(/T(\d{2}):(\d{2}):(\d{2})/);
    if (!match) return isoString;

    let hours = parseInt(match[1], 10);
    const minutes = match[2];
    const seconds = match[3];

    // Convert to 12-hour format with AM/PM
    const period = hours >= 12 ? 'م' : 'ص';
    if (hours > 12) hours -= 12;
    if (hours === 0) hours = 12;

    return `${hours}:${minutes}:${seconds} ${period}`;
}

// Helper: Extract Cairo date from ISO string
function formatCairoDate(isoString) {
    if (!isoString) return '-';
    const match = isoString.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return isoString;
    return `${parseInt(match[3], 10)}/${parseInt(match[2], 10)}/${match[1]}`;
}

function formatDate(isoString) {
    return formatCairoDate(isoString);
}

// Helper: Calculate overtime hours after employee exceeds regularHours (default: 8 hours from check-in)
function calculateOvertimeHours(checkIn, checkOut, regularHours = 8) {
    if (!checkIn || !checkOut) return 0;
    try {
        const checkInDate = new Date(checkIn);
        const checkOutDate = new Date(checkOut);
        if (isNaN(checkInDate.getTime()) || isNaN(checkOutDate.getTime())) return 0;

        const workedMs = checkOutDate.getTime() - checkInDate.getTime();
        const parsedRegular = parseFloat(regularHours);
        const thresholdMs = (parsedRegular > 0 ? parsedRegular : 8) * 36e5;

        if (workedMs > thresholdMs) {
            const overtimeHours = parseFloat(((workedMs - thresholdMs) / 36e5).toFixed(2));
            return overtimeHours > 0 ? overtimeHours : 0;
        }
    } catch (e) {
        console.error("calculateOvertimeHours error:", e);
    }
    return 0;
}

// Helper: Format accumulated after-work overtime hours into 8-hour days + remaining hours
function formatAfterWorkOvertime(totalHours) {
    const hours = Math.round((parseFloat(totalHours) || 0) * 100) / 100;
    if (hours <= 0) return '0 أيام';
    const days = Math.floor(hours / 8);
    const remHours = Math.round((hours - days * 8) * 100) / 100;
    if (days > 0 && remHours > 0) {
        return `${days} يوم و ${remHours} ساعة`;
    }
    if (days > 0) {
        return `${days} يوم`;
    }
    return `${remHours} ساعة`;
}

function fieldValue(id) {
    const field = document.getElementById(id);
    return field ? field.value : undefined;
}

function getLocalDateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function canEditAttendance() {
    if (!hrSession) return true;
    const role = String(hrSession.role || '').toLowerCase();
    if (role === 'hr_viewer' || role === 'viewer' || role === 'readonly') {
        return false;
    }
    return true;
}

function canManageEmployees() {
    if (!hrSession) return true;
    const role = String(hrSession.role || '').toLowerCase();
    if (role === 'hr_viewer' || role === 'viewer' || role === 'readonly') {
        return false;
    }
    return true;
}

function canManageSitesAndRequests() {
    // Both full HR admins and hr_viewer can manage sites and approve/reject all requests
    return true;
}

function renderAttendanceTable(data) {
    const canEdit = canEditAttendance();
    const btnAddManual = document.getElementById('btnAddManualAttendance');
    if (btnAddManual) btnAddManual.style.display = canEdit ? 'inline-block' : 'none';

    const thActions = document.getElementById('thAttendanceActions');
    if (thActions) thActions.style.display = canEdit ? 'table-cell' : 'none';

    const filterDate = document.getElementById('attendanceDateFilter').value;
    const tbody = document.getElementById('attendanceTableBody');
    tbody.innerHTML = '';

    // Filter by date if selected
    let filtered = data;
    if (filterDate) {
        filtered = data.filter(record => {
            const recordDate = record.checkIn ? record.checkIn.slice(0, 10) : '';
            return recordDate === filterDate;
        });
    }

    // Calculate attendance stats (excluding HR employees)
    const employeeOnlyList = allEmployees.filter(e => !String(e.role).startsWith('hr'));
    const employeeOnlyIds = new Set(employeeOnlyList.map(e => String(e.id)));

    const filterDateStr = filterDate || getLocalDateKey(new Date());
    const approvedLeaveEmployeeIds = new Set(
        allLeaveRequests.filter(req => req.leaveDate === filterDateStr && req.status === 'approved')
            .map(req => String(req.employeeId))
    );

    const presentEmployeeIds = new Set();
    filtered.forEach(record => {
        if (record.employeeId && employeeOnlyIds.has(String(record.employeeId))) {
            presentEmployeeIds.add(String(record.employeeId));
        }
    });
    const presentCount = presentEmployeeIds.size;

    // Absent means: not present AND not on approved leave
    const absentEmployeeIds = employeeOnlyList
        .filter(emp => !presentEmployeeIds.has(String(emp.id)) && !approvedLeaveEmployeeIds.has(String(emp.id)))
        .map(emp => String(emp.id));

    const absentCount = absentEmployeeIds.length;

    // Update stats display
    const statPresent = document.getElementById('statPresent');
    const statAbsent = document.getElementById('statAbsent');
    if (statPresent) statPresent.innerText = presentCount;
    if (statAbsent) statAbsent.innerText = absentCount;

    // Show absent employees view
    if (attendanceViewMode === 'absent') {
        const html = [];
        employeeOnlyList.filter(emp => absentEmployeeIds.includes(String(emp.id))).forEach(emp => {
            html.push(`
                <tr style="background:rgba(239,68,68,0.05);">
                    <td data-label="الموظف">${emp.name}</td>
                    <td data-label="الموقع">-</td>
                    <td data-label="وقت الحضور" dir="ltr">-</td>
                    <td data-label="وقت الانصراف" dir="ltr">-</td>
                    <td data-label="بدل الانتقال">-</td>
                    <td data-label="الحالة"><span style="color:var(--danger)">غائب</span></td>
                    ${canEdit ? '<td data-label="الإجراءات">-</td>' : ''}
                </tr>
            `);
        });

        // Also show employees on approved leave as a separate group or just informational?
        employeeOnlyList.filter(emp => approvedLeaveEmployeeIds.has(String(emp.id)) && !presentEmployeeIds.has(String(emp.id))).forEach(emp => {
            html.push(`
                <tr style="background:rgba(59,130,246,0.05);">
                    <td data-label="الموظف">${emp.name}</td>
                    <td data-label="الموقع">-</td>
                    <td data-label="وقت الحضور" dir="ltr">-</td>
                    <td data-label="وقت الانصراف" dir="ltr">-</td>
                    <td data-label="بدل الانتقال">-</td>
                    <td data-label="الحالة"><span style="color:#3b82f6">إجازة معتمدة</span></td>
                    ${canEdit ? '<td data-label="الإجراءات">-</td>' : ''}
                </tr>
            `);
        });
        tbody.innerHTML = html.join('');
        return;
    }

    // Show present employees (default view)
    const html = [];
    [...filtered].reverse().forEach(record => {
        // Display time as-is (server sends Cairo time with offset)
        const checkInTime = formatCairoTime(record.checkIn);
        const checkInDate = formatCairoDate(record.checkIn);

        let checkOutTime = 'لم ينصرف بعد';
        if (record.status === 'no_checkout') {
            checkOutTime = 'لم يتم الانصراف';
        } else if (record.checkOut) {
            checkOutTime = formatCairoTime(record.checkOut);
        }

        const statusMeta = getStatusMeta(record.status, record.checkIn ? record.checkIn.slice(0, 10) : null);

        let actionBtn = `<button class="btn-primary" style="padding: 4px 10px; font-size: 0.75rem; width: auto; background-color: #3b82f6; border-radius: 6px;" onclick="editAttendanceRecord('${record.id}')" title="تعديل تفاصيل السجل والموقع والوقت">تعديل ✏️</button>`;
        if (!record.checkOut || record.status === 'no_checkout') {
            actionBtn = `<button class="btn-primary" style="padding: 4px 10px; font-size: 0.75rem; width: auto; background-color: #8b5cf6; border-radius: 6px; margin-left: 5px;" onclick="adminCheckout('${record.id}', '${record.employeeName}', '${record.checkIn}')" title="تسجيل انصراف عاجل للموظف">انصراف ⏱️</button>` + actionBtn;
        }

        html.push(`
            <tr>
                <td data-label="الموظف">${record.employeeName}</td>
                <td data-label="الموقع">${record.siteName}</td>
                <td data-label="وقت الحضور" dir="ltr">${checkInDate} ${checkInTime}</td>
                <td data-label="وقت الانصراف" dir="ltr">${checkOutTime}</td>
                <td data-label="بدل الانتقال">${getCurrentTransportPrice(record) || 0} ج.م</td>
                <td data-label="الحالة"><span style="color:${statusMeta.color}">${statusMeta.text}</span></td>
                ${canEdit ? `<td data-label="الإجراءات">${actionBtn}</td>` : ''}
            </tr>
        `);
    });
    tbody.innerHTML = html.join('');
}

function toggleAttendanceView() {
    attendanceViewMode = attendanceViewMode === 'present' ? 'absent' : 'present';
    const btn = document.getElementById('viewToggleBtn');
    if (attendanceViewMode === 'absent') {
        btn.innerText = '👁️ عرض الحاضرين';
        btn.style.background = 'var(--secondary)';
    } else {
        btn.innerText = '👁️ عرض الغائبين';
        btn.style.background = 'var(--danger)';
    }
    renderAttendanceTable(allAttendanceData);
}

function getWeekendDaysFromSettings() {
    // Default: Friday (5) and Saturday (6)
    const weekendDaysStr = appSettings.weekendDays || "5,6";
    return weekendDaysStr.split(',').map(d => parseInt(d.trim())).filter(d => !isNaN(d));
}

function getWorkingDaysCount(startDate, endDate) {
    let workingDaysCount = 0;
    const tempDate = new Date(startDate);
    tempDate.setHours(0, 0, 0, 0);

    const finalDate = new Date(endDate);
    finalDate.setHours(23, 59, 59, 999);

    const weekendDays = getWeekendDaysFromSettings();

    // Build a Set of official holiday dates for quick lookup
    const holidayDates = new Set();
    allOfficialHolidays.forEach(h => {
        if (h.holidayDate) {
            const d = new Date(h.holidayDate);
            if (!isNaN(d)) {
                const dateKey = getLocalDateKey(d);
                holidayDates.add(dateKey);
            }
        }
    });

    while (tempDate <= finalDate) {
        const currentDateKey = getLocalDateKey(tempDate);
        const isWeekend = weekendDays.includes(tempDate.getDay());
        const isHoliday = holidayDates.has(currentDateKey);

        if (!isWeekend && !isHoliday) {
            workingDaysCount += 1;
        }
        tempDate.setDate(tempDate.getDate() + 1);
    }
    return workingDaysCount;
}

function toTransportNumber(value) {
    const parsed = parseFloat(value || 0);
    return Number.isNaN(parsed) ? 0 : parsed;
}

function isRequestSiteId(siteId) {
    return /^REQ/i.test(String(siteId || ''));
}

function getApprovedAllowanceExtra(employeeId, siteId, dateKey) {
    const empIdStr = String(employeeId || '');
    const siteIdStr = String(siteId || '');
    const dateStr = String(dateKey || '').slice(0, 10);
    if (!empIdStr || !siteIdStr || !dateStr) return 0;

    if (!approvedAllowanceExtraMap) {
        approvedAllowanceExtraMap = {};
        (allAllowanceRequests || []).forEach(req => {
            if (!req) return;
            if (String(req.status || '').toLowerCase() !== 'approved') return;

            const reqDate = String(req.requestDate || '').slice(0, 10);
            if (!reqDate) return;

            const key = `${String(req.employeeId || '')}|${String(req.siteId || '')}|${reqDate}`;
            approvedAllowanceExtraMap[key] = (approvedAllowanceExtraMap[key] || 0) + toTransportNumber(req.amount);
        });
    }

    const lookupKey = `${empIdStr}|${siteIdStr}|${dateStr}`;
    return approvedAllowanceExtraMap[lookupKey] || 0;
}

function getCurrentTransportPrice(record) {
    const employee = allEmployees.find(e => String(e.id) === String(record.employeeId));
    const allowance = employee && employee.siteAllowances ?
        employee.siteAllowances.find(a => String(a.siteId) === String(record.siteId)) : null;

    const recordPrice = toTransportNumber(record.transportPrice);

    // If no site override, keep stored value (already includes any approved increases).
    if (!allowance) return Math.max(recordPrice - toTransportNumber(record.penaltyAmount), 0);

    const basePrice = toTransportNumber(allowance.transportPrice);
    const dateKey = record && record.checkIn ? String(record.checkIn).slice(0, 10) : '';
    const extra = isRequestSiteId(record.siteId) ? 0 : getApprovedAllowanceExtra(record.employeeId, record.siteId, dateKey);
    return Math.max(basePrice + extra - toTransportNumber(record.penaltyAmount), 0);
}


function getStatusMeta(status, dateKey) {
    // Check if it's a holiday or weekend for effective status
    let isHolidayOrWeekend = false;
    if (dateKey) {
        const dateObj = new Date(dateKey);
        const dayOfWeek = dateObj.getDay();
        const weekendDays = getWeekendDaysFromSettings();
        const isWeekend = weekendDays.includes(dayOfWeek);
        const isOfficialHoliday = allOfficialHolidays.some(h => {
            if (!h.holidayDate) return false;
            const holidayDate = new Date(h.holidayDate);
            return holidayDate.toISOString().split('T')[0] === dateKey;
        });
        isHolidayOrWeekend = isWeekend || isOfficialHoliday;
    }

    if (status === 'overtime' || isHolidayOrWeekend) return { text: 'عمل إضافي', color: '#3b82f6' };
    if (status === 'late') return { text: 'متأخر', color: 'var(--danger)' };
    if (status === 'no_checkout') return { text: 'لم يتم الانصراف', color: '#f59e0b' };
    return { text: 'حاضر', color: 'var(--secondary)' };
}

let detailBalance = null;
let generalBalance = null;

function resetEmployeeDetailedReportView(message) {
    detailBalance = null;
    document.getElementById('employeeOvertimeBalance').hidden = true;
    document.getElementById('employeeDetailPresent').innerText = '0';
    document.getElementById('employeeDetailAbsent').innerText = '0';
    document.getElementById('employeeDetailLate').innerText = '0';
    document.getElementById('employeeDetailOvertime').innerText = '0';
    const elAfterWorkOt = document.getElementById('employeeDetailAfterWorkOvertime');
    if (elAfterWorkOt) elAfterWorkOt.innerText = '0';
    document.getElementById('employeeDetailLeaveRequests').innerText = '0';
    document.getElementById('employeeDetailNoCheckout').innerText = '0';
    document.getElementById('employeeDetailOvertimePay').innerText = '0.00';
    document.getElementById('employeeDetailTransport').innerText = '0.00';
    document.getElementById('employeeDetailMeta').innerText = message || 'اختر موظفًا وحدد الفترة الزمنية ثم اضغط "عرض التقرير".';

    const tbody = document.getElementById('employeeDetailTableBody');
    if (tbody) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="employee-report-empty">لا توجد بيانات معروضة بعد.</td>
            </tr>
        `;
    }

    const leaveTbody = document.getElementById('employeeLeaveRequestsTableBody');
    if (leaveTbody) {
        leaveTbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:var(--text-muted);">لا توجد طلبات إجازة</td></tr>';
    }
}

function populateEmployeeDetailEmployees() {
    const select = document.getElementById('employeeDetailEmployee');
    if (!select) return;

    const canManageEmp = canManageEmployees();
    const currentValue = select.value;
    const baseList = canManageEmp ? allEmployees : allEmployees.filter(e => e.role !== 'hr');
    const sortedEmployees = [...baseList].sort((a, b) =>
        String(a.name || '').localeCompare(String(b.name || ''), 'ar')
    );

    select.innerHTML = '<option value="">اختر موظف</option>';
    sortedEmployees.forEach(emp => {
        const option = document.createElement('option');
        option.value = emp.id;
        option.textContent = `${emp.name} (${emp.id})`;
        select.appendChild(option);
    });

    if (currentValue && sortedEmployees.some(emp => String(emp.id) === String(currentValue))) {
        select.value = currentValue;
    }
}

async function initEmployeeDetailedTab() {
    if (!allEmployees.length) await fetchEmployees();
    if (!allAttendanceData.length) await fetchAttendance();
    populateEmployeeDetailEmployees();

    const selectedEmployee = document.getElementById('employeeDetailEmployee').value;
    if (selectedEmployee) {
        await generateEmployeeDetailedReport();
    } else {
        resetEmployeeDetailedReportView();
    }
}

async function settleSingleAllowance(attendanceId, amount) {
    if (!confirm("هل أنت متأكد من تسجيل سداد هذا البدل؟")) return;
    try {
        const adminName = hrSession ? hrSession.name : 'HR Admin';
        const response = await fetch('/api/exec', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'payAttendanceAllowance',
                attendanceId,
                amount,
                adminName
            })
        });
        const result = await response.json();
        if (result.success) {
            alert("تم تسجيل سداد البدل بنجاح");
            await fetchAttendance(true); // force reload
            await generateEmployeeDetailedReport();
        } else {
            alert("فشل تسجيل السداد: " + result.message);
        }
    } catch (err) {
        console.error(err);
        alert("حدث خطأ أثناء الاتصال بالخادم");
    }
}

async function rollbackSingleAllowance(attendanceId) {
    if (!confirm("هل أنت متأكد من إلغاء تسجيل سداد هذا البدل وإعادته للحالة غير المسددة؟")) return;
    try {
        const response = await fetch('/api/exec', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'rollbackAttendanceAllowance',
                attendanceId
            })
        });
        const result = await response.json();
        if (result.success) {
            alert("تم إلغاء سداد البدل بنجاح");
            await fetchAttendance(true); // force reload
            await generateEmployeeDetailedReport();
        } else {
            alert("فشل إلغاء السداد: " + result.message);
        }
    } catch (err) {
        console.error(err);
        alert("حدث خطأ أثناء الاتصال بالخادم");
    }
}

async function adminCheckout(attendanceId, employeeName, checkInISO) {
    if (!canEditAttendance()) {
        alert("عذراً، حسابك لا يملك صلاحية إدخال أو تعديل انصراف الموظف");
        return;
    }
    let defaultStr = '';
    if (checkInISO) {
        const checkInDate = new Date(checkInISO);
        // Default to check-in time + 8 hours
        const defaultCheckout = new Date(checkInDate.getTime() + 8 * 60 * 60 * 1000);
        
        const y = defaultCheckout.getFullYear();
        const m = String(defaultCheckout.getMonth() + 1).padStart(2, '0');
        const d = String(defaultCheckout.getDate()).padStart(2, '0');
        const hr = String(defaultCheckout.getHours()).padStart(2, '0');
        const min = String(defaultCheckout.getMinutes()).padStart(2, '0');
        defaultStr = `${y}-${m}-${d} ${hr}:${min}`;
    } else {
        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, '0');
        const d = String(now.getDate()).padStart(2, '0');
        const hr = String(now.getHours()).padStart(2, '0');
        const min = String(now.getMinutes()).padStart(2, '0');
        defaultStr = `${y}-${m}-${d} ${hr}:${min}`;
    }

    const userInput = prompt(`تسجيل انصراف للموظف: ${employeeName}\nالرجاء تحديد تاريخ ووقت الانصراف (السنة-الشهر-اليوم ساعة:دقيقة):`, defaultStr);
    if (userInput === null) return; // Cancelled
    
    try {
        const cleanedInput = userInput.trim();
        const parts = cleanedInput.split(/[\sT]+/);
        if (parts.length < 2) throw new Error("تنسيق غير صحيح");
        
        const dateParts = parts[0].split('-');
        const timeParts = parts[1].split(':');
        
        if (dateParts.length < 3 || timeParts.length < 2) throw new Error("تنسيق غير صحيح");
        
        const year = parseInt(dateParts[0], 10);
        const month = parseInt(dateParts[1], 10) - 1;
        const day = parseInt(dateParts[2], 10);
        const hours = parseInt(timeParts[0], 10);
        const minutes = parseInt(timeParts[1], 10);
        
        const customDate = new Date(year, month, day, hours, minutes);
        if (isNaN(customDate.getTime())) throw new Error("التاريخ غير صالح");
        
        const checkOutTimeISO = customDate.toISOString();
        
        const adminName = hrSession ? hrSession.name : 'HR Admin';
        const response = await fetch('/api/exec', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'adminCheckoutAttendance',
                attendanceId,
                checkOutTime: checkOutTimeISO,
                adminName
            })
        });
        const result = await response.json();
        if (result.success) {
            alert("تم تسجيل انصراف الموظف بنجاح");
            await fetchAttendance(true); // force reload
            const empSel = document.getElementById('employeeDetailEmployee');
            if (empSel && empSel.value) {
                try {
                    await generateEmployeeDetailedReport();
                } catch (e) { console.error(e); }
            }
        } else {
            alert("فشل تسجيل الانصراف: " + result.message);
        }
    } catch (err) {
        alert("الرجاء إدخال التاريخ والوقت بشكل صحيح. مثال: 2026-06-09 17:30");
    }
}

function promptPenalty(attendanceId) {
    const amount = prompt("أدخل قيمة الخصم / الجزاء بالجنيه المصري لهذا اليوم:");
    if (amount === null) return; // cancelled
    const penaltyVal = parseFloat(amount);
    if (isNaN(penaltyVal) || penaltyVal < 0) {
        alert("الرجاء إدخال رقم صحيح أكبر من أو يساوي الصفر");
        return;
    }
    applyPenalty(attendanceId, penaltyVal);
}

async function applyPenalty(attendanceId, penaltyAmount) {
    const isReset = penaltyAmount === 0;
    if (!isReset && !confirm(`هل أنت متأكد من تطبيق خصم بقيمة ${penaltyAmount} ج.م على هذا اليوم؟`)) return;
    if (isReset && !confirm("هل أنت متأكد من إلغاء هذا الجزاء؟")) return;
    
    try {
        const adminName = hrSession ? hrSession.name : 'HR Admin';
        const response = await fetch('/api/exec', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'applyAttendancePenalty',
                attendanceId,
                penaltyAmount,
                adminName
            })
        });
        const result = await response.json();
        if (result.success) {
            alert(isReset ? "تم إلغاء الجزاء بنجاح" : "تم تسجيل الخصم بنجاح");
            await fetchAttendance(true); // force reload
            await generateEmployeeDetailedReport();
        } else {
            alert("فشل العملية: " + result.message);
        }
    } catch (err) {
        console.error(err);
        alert("حدث خطأ أثناء الاتصال بالخادم");
    }
}

function getCurrentTransportPriceBeforePenalty(record) {
    const employee = allEmployees.find(e => String(e.id) === String(record.employeeId));
    const allowance = employee && employee.siteAllowances ?
        employee.siteAllowances.find(a => String(a.siteId) === String(record.siteId)) : null;

    const recordPrice = toTransportNumber(record.transportPrice);

    if (!allowance) return recordPrice;

    const basePrice = toTransportNumber(allowance.transportPrice);
    const dateKey = record && record.checkIn ? String(record.checkIn).slice(0, 10) : '';
    const extra = isRequestSiteId(record.siteId) ? 0 : getApprovedAllowanceExtra(record.employeeId, record.siteId, dateKey);
    return basePrice + extra;
}

async function settleEmployeeAllowancesForPeriod() {
    const employeeSelect = document.getElementById('employeeDetailEmployee');
    const employeeId = employeeSelect.value;
    const startStr = document.getElementById('employeeReportStartDate').value;
    const endStr = document.getElementById('employeeReportEndDate').value;

    if (!employeeId || !startStr || !endStr) {
        return alert("الرجاء تحديد الموظف والفترة الزمنية أولاً");
    }

    if (!confirm(`هل أنت متأكد من تسجيل سداد كافة البدلات غير المسددة لهذا الموظف خلال الفترة من ${startStr} إلى ${endStr}؟`)) {
        return;
    }

    try {
        const adminName = hrSession ? hrSession.name : 'HR Admin';
        const response = await fetch('/api/exec', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'payAttendanceAllowancePeriod',
                employeeId,
                startDate: startStr,
                endDate: endStr,
                adminName
            })
        });
        const result = await response.json();
        if (result.success) {
            alert(result.message);
            await fetchAttendance(true); // force reload
            await generateEmployeeDetailedReport();
        } else {
            alert("فشل تسجيل السداد: " + result.message);
        }
    } catch (err) {
        console.error(err);
        alert("حدث خطأ أثناء الاتصال بالخادم");
    }
}

async function rollbackEmployeeAllowancesForPeriod() {
    const employeeSelect = document.getElementById('employeeDetailEmployee');
    const employeeId = employeeSelect.value;
    const startStr = document.getElementById('employeeReportStartDate').value;
    const endStr = document.getElementById('employeeReportEndDate').value;

    if (!employeeId || !startStr || !endStr) {
        return alert("الرجاء تحديد الموظف والفترة الزمنية أولاً");
    }

    if (!confirm(`هل أنت متأكد من إلغاء تسجيل سداد كافة البدلات المسددة لهذا الموظف خلال الفترة من ${startStr} إلى ${endStr} وإعادتها للحالة غير المسددة؟`)) {
        return;
    }

    try {
        const response = await fetch('/api/exec', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'rollbackAttendanceAllowancePeriod',
                employeeId,
                startDate: startStr,
                endDate: endStr
            })
        });
        const result = await response.json();
        if (result.success) {
            alert(result.message);
            await fetchAttendance(true); // force reload
            await generateEmployeeDetailedReport();
        } else {
            alert("فشل إلغاء السداد: " + result.message);
        }
    } catch (err) {
        console.error(err);
        alert("حدث خطأ أثناء الاتصال بالخادم");
    }
}

async function loadReportHistory(start, end, employeeId) {
    const historyStart = AfterWork.historyStart(start, end);
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 365);
    if (new Date(historyStart) >= cutoff) return true;
    const loader = document.getElementById('loader');
    const wasHidden = loader && loader.classList.contains('hidden');
    if (wasHidden) loader.classList.remove('hidden');
    const reportHistory = end >= AfterWork.FIRST;
    try {
        const response = await fetch(API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'getAttendance', employeeId, startDate: historyStart, endDate: end,
                includeArchive: true, reportHistory
            })
        });
        const result = await response.json();
        if (!result.success || !Array.isArray(result.data)) throw new Error('Archive unavailable');
        const records = new Map();
        const add = r => records.set(r.id || r.employeeId + '_' + r.checkIn, r);
        allAttendanceData.forEach(add);
        result.data.forEach(add);
        allAttendanceData = Array.from(records.values());
        return true;
    } catch (error) {
        console.error('Attendance archive unavailable', error);
        if (reportHistory) alert('تعذّر تحميل الأرشيف لحساب الرصيد. أعد المحاولة قبل اعتماد التقرير.');
        return !reportHistory;
    } finally {
        if (wasHidden) loader.classList.add('hidden');
    }
}

async function generateEmployeeDetailedReport() {
    const employeeSelect = document.getElementById('employeeDetailEmployee');
    const employeeId = employeeSelect.value;
    const startStr = document.getElementById('employeeReportStartDate').value;
    const endStr = document.getElementById('employeeReportEndDate').value;

    if (!employeeId) return alert('يرجى اختيار الموظف أولًا');
    if (!startStr || !endStr) return alert('يرجى اختيار الفترة الزمنية أولًا');

    const startDate = new Date(startStr);
    startDate.setHours(0, 0, 0, 0);
    const endDate = new Date(endStr);
    endDate.setHours(23, 59, 59, 999);

    if (startDate > endDate) return alert('تاريخ البداية يجب أن يكون قبل تاريخ النهاية');

    if (!allAttendanceData.length) {
        await fetchAttendance();
    }

    if (!await loadReportHistory(startStr, endStr, employeeId)) {
        resetEmployeeDetailedReportView('تعذّر استرجاع الأرشيف لحساب الرصيد.');
        return;
    }

    const employeeRecords = allAttendanceData.filter(record => {
        const recordDateStr = record.checkIn ? record.checkIn.slice(0, 10) : '';
        if (!recordDateStr) return false;
        return String(record.employeeId) === String(employeeId) && recordDateStr >= startStr && recordDateStr <= endStr;
    });

    const sortedRecords = [...employeeRecords].sort((a, b) => new Date(b.checkIn) - new Date(a.checkIn));
    const presentDates = new Set();
    const lateDates = new Set();
    const overtimeDates = new Set();
    const noCheckoutDates = new Set();

    sortedRecords.forEach(record => {
        const dateKey = record.checkIn ? record.checkIn.slice(0, 10) : null;
        if (dateKey) {
            // Determine if this is an overtime day (weekend/holiday work)
            const recordDateObj = new Date(dateKey);
            const dayOfWeek = recordDateObj.getDay();
            const weekendDays = getWeekendDaysFromSettings();
            const isWeekend = weekendDays.includes(dayOfWeek);
            const isOfficialHoliday = allOfficialHolidays.some(h => {
                if (!h.holidayDate) return false;
                const holidayDate = new Date(h.holidayDate);
                return holidayDate.toISOString().split('T')[0] === dateKey;
            });
            const isOvertimeDay = record.status === 'overtime' || ((isWeekend || isOfficialHoliday) && record.status !== 'late' && record.status !== 'present');

            // Count as present if not overtime
            if (!isOvertimeDay) {
                presentDates.add(dateKey);
            }
            if (record.status === 'late') lateDates.add(dateKey);
            if (isOvertimeDay) overtimeDates.add(dateKey);
            if (record.status === 'no_checkout') noCheckoutDates.add(dateKey);
        }
    });


    const workingDaysCount = getWorkingDaysCount(startDate, endDate);
    const daysPresent = presentDates.size;

    // Calculate approved leaves on working days to subtract from absence
    const weekendDays = getWeekendDaysFromSettings();
    const holidayDatesSet = new Set(allOfficialHolidays.map(h => h.holidayDate ? h.holidayDate.split('T')[0] : null).filter(Boolean));

    const approvedLeavesOnWorkingDaysCount = allLeaveRequests.filter(req => {
        return String(req.employeeId) === String(employeeId) &&
            req.leaveDate >= startStr && req.leaveDate <= endStr &&
            req.status === 'approved' &&
            !weekendDays.includes(new Date(req.leaveDate).getDay()) &&
            !holidayDatesSet.has(req.leaveDate) &&
            !presentDates.has(req.leaveDate);
    }).length;

    const daysAbsent = Math.max(workingDaysCount - daysPresent - approvedLeavesOnWorkingDaysCount, 0);

    // Calculate overtime pay based on employee salary
    const employee = allEmployees.find(e => String(e.id) === String(employeeId));
    const salary = employee ? parseFloat(employee.salary || 0) : 0;
    const overtimeDays = overtimeDates.size;
    const dailyRate = salary / 30;
    const overtimePay = dailyRate * overtimeDays;

    // Calculate leave requests for this employee in the date range
    const employeeLeaveRequests = allLeaveRequests.filter(req => {
        return String(req.employeeId) === String(employeeId) &&
            req.leaveDate >= startStr && req.leaveDate <= endStr;
    });
    const leaveRequestsCount = employeeLeaveRequests.length;

    // Calculate paid allowances per unique day (maximum paidAmount/transportPrice for the day if isPaid is true)
    const dailyPaidTransport = {};
    const dailyTotalTransport = {};

    sortedRecords.forEach(record => {
        const dateStr = record.checkIn ? record.checkIn.slice(0, 10) : '';
        if (!dateStr) return;

        const dayKey = `${String(record.employeeId || '')}|${dateStr}`;
        const transportValue = getCurrentTransportPrice(record);

        if (!(dayKey in dailyTotalTransport) || transportValue > dailyTotalTransport[dayKey]) {
            dailyTotalTransport[dayKey] = transportValue;
        }

        if (record.isPaid) {
            const paidValue = parseFloat(record.paidAmount || record.transportPrice || 0);
            if (!(dayKey in dailyPaidTransport) || paidValue > dailyPaidTransport[dayKey]) {
                dailyPaidTransport[dayKey] = paidValue;
            }
        }
    });

    const paidAllowances = Object.values(dailyPaidTransport).reduce((sum, val) => sum + val, 0);
    const calculatedTotalTransport = Object.values(dailyTotalTransport).reduce((sum, val) => sum + val, 0);
    const remainingAllowances = Math.max(calculatedTotalTransport - paidAllowances, 0);

    const balance = AfterWork.calculate(allAttendanceData, startStr, endStr);
    detailBalance = { balance, employeeId };
    AfterWork.display(document.getElementById('employeeOvertimeBalance'), balance, employeeId);
    let totalAfterWorkHours = 0;
    sortedRecords.forEach(record => {
        const dateKey = record.checkIn ? record.checkIn.slice(0, 10) : '';
        if (dateKey && dateKey < AfterWork.FIRST && record.status !== 'no_checkout') {
            totalAfterWorkHours += calculateOvertimeHours(record.checkIn, record.checkOut);
        }
    });

    document.getElementById('employeeDetailPresent').innerText = String(daysPresent);
    document.getElementById('employeeDetailAbsent').innerText = String(daysAbsent);
    document.getElementById('employeeDetailLate').innerText = String(lateDates.size);
    document.getElementById('employeeDetailOvertime').innerText = String(overtimeDays);
    const elAfterWorkOt = document.getElementById('employeeDetailAfterWorkOvertime');
    if (elAfterWorkOt) elAfterWorkOt.innerText = balance.summary(employeeId, totalAfterWorkHours);
    document.getElementById('employeeDetailNoCheckout').innerText = String(noCheckoutDates.size);
    document.getElementById('employeeDetailLeaveRequests').innerText = String(leaveRequestsCount);
    document.getElementById('employeeDetailOvertimePay').innerText = overtimePay.toFixed(2);
    document.getElementById('employeeDetailTransport').innerText = calculatedTotalTransport.toFixed(2);
    document.getElementById('employeeDetailPaidAllowances').innerText = paidAllowances.toFixed(2);
    document.getElementById('employeeDetailRemainingAllowances').innerText = remainingAllowances.toFixed(2);

    const btnSettlePeriod = document.getElementById('btnSettlePeriod');
    if (btnSettlePeriod) {
        if (remainingAllowances > 0) {
            btnSettlePeriod.style.display = 'inline-block';
        } else {
            btnSettlePeriod.style.display = 'none';
        }
    }

    const btnRollbackPeriod = document.getElementById('btnRollbackPeriod');
    if (btnRollbackPeriod) {
        if (paidAllowances > 0) {
            btnRollbackPeriod.style.display = 'inline-block';
        } else {
            btnRollbackPeriod.style.display = 'none';
        }
    }

    const selectedLabel = employeeSelect.options[employeeSelect.selectedIndex]
        ? employeeSelect.options[employeeSelect.selectedIndex].textContent
        : employeeId;
    const employeeName = selectedLabel.replace(/\s*\(.+\)\s*$/, '').trim() || selectedLabel;
    const startDateStr = formatCairoDate(startStr + 'T00:00:00+02:00');
    const endDateStr = formatCairoDate(endStr + 'T00:00:00+02:00');
    document.getElementById('employeeDetailMeta').innerText =
        `الموظف: ${employeeName} | الفترة: ${startDateStr} - ${endDateStr} | عدد العمليات: ${sortedRecords.length}`;

    const tbody = document.getElementById('employeeDetailTableBody');
    if (sortedRecords.length === 0 && daysAbsent === 0 && leaveRequestsCount === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="employee-report-empty">لا توجد عمليات لهذا الموظف خلال الفترة المحددة.</td>
            </tr>
        `;
        return;
    }

    // Map attendance records by date for easy lookup
    const attendanceByDate = {};
    sortedRecords.forEach(record => {
        const dateKey = record.checkIn ? record.checkIn.slice(0, 10) : '';
        if (dateKey) {
            if (!attendanceByDate[dateKey]) attendanceByDate[dateKey] = [];
            attendanceByDate[dateKey].push(record);
        }
    });

    // Map approved leave requests by date
    const approvedLeavesByDate = {};
    allLeaveRequests.filter(req =>
        String(req.employeeId) === String(employeeId) &&
        req.status === 'approved'
    ).forEach(req => {
        approvedLeavesByDate[req.leaveDate] = req;
    });

    const holidayDates = new Set();
    allOfficialHolidays.forEach(h => {
        if (h.holidayDate) {
            const d = new Date(h.holidayDate);
            if (!isNaN(d)) holidayDates.add(getLocalDateKey(d));
        }
    });

    const detailedHtml = [];

    // Iterate from End Date back to Start Date
    let currentLoopDate = new Date(endDate);
    currentLoopDate.setHours(0, 0, 0, 0);
    const stopLoopDate = new Date(startDate);
    stopLoopDate.setHours(0, 0, 0, 0);

    while (currentLoopDate >= stopLoopDate) {
        const dateKey = getLocalDateKey(currentLoopDate);
        const displayDate = formatCairoDate(dateKey);

        if (attendanceByDate[dateKey]) {
            // Show attendance records (present, late, overtime, etc.)
            attendanceByDate[dateKey].forEach(record => {
                const checkInText = formatCairoTime(record.checkIn);
                let checkOutText = 'لم ينصرف بعد';
                if (record.status === 'no_checkout') {
                    checkOutText = 'لم يتم الانصراف';
                } else if (record.checkOut) {
                    checkOutText = formatCairoTime(record.checkOut);
                }
                const statusMeta = getStatusMeta(record.status, dateKey);
                const currentTransport = getCurrentTransportPrice(record);
                const originalTransport = getCurrentTransportPriceBeforePenalty(record);

                let actionsHtml = `<div style="display: flex; flex-direction: column; gap: 6px; align-items: center; justify-content: center;">`;

                // 1. Payment Action
                let paymentHtml = '';
                if (record.isPaid) {
                    paymentHtml = `
                        <div style="display: flex; align-items: center; gap: 4px;">
                            <span class="badge" style="background-color: var(--secondary); color: white; padding: 4px 8px; border-radius: 4px; font-weight: bold; font-size: 0.75rem;">تم السداد ✓</span>
                            <button class="btn-primary" style="padding: 4px 6px; font-size: 0.7rem; width: auto; background-color: var(--danger);" onclick="rollbackSingleAllowance('${record.id}')" title="إلغاء السداد">تراجع ↩</button>
                        </div>
                    `;
                } else if (currentTransport > 0 || (originalTransport > 0 && record.penaltyAmount > 0)) {
                    paymentHtml = `<button class="btn-primary" style="padding: 4px 8px; font-size: 0.75rem; width: auto; background-color: var(--secondary);" onclick="settleSingleAllowance('${record.id}', ${currentTransport})">سداد 💸</button>`;
                } else {
                    paymentHtml = `<span style="color: var(--text-muted); font-size: 0.75rem;">-</span>`;
                }
                actionsHtml += `<div style="margin-bottom: 2px;">${paymentHtml}</div>`;

                // 2. Extra actions row (Checkout / Penalty)
                let extraActions = [];
                
                // Checkout button (only if not checked out and user can edit attendance)
                if ((!record.checkOut || record.status === 'no_checkout') && canEditAttendance()) {
                    extraActions.push(`<button class="btn-primary" style="padding: 4px 8px; font-size: 0.75rem; width: auto; background-color: #8b5cf6;" onclick="adminCheckout('${record.id}', '${record.employeeName}', '${record.checkIn}')" title="تسجيل انصراف للموظف">انصراف ⏱️</button>`);
                }

                // Penalty button / status
                if (record.penaltyAmount > 0) {
                    extraActions.push(`
                        <div style="display: flex; align-items: center; gap: 4px; background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.3); padding: 2px 6px; border-radius: 4px;">
                            <span style="color: var(--danger); font-size: 0.75rem; font-weight: bold;">خصم: ${record.penaltyAmount} ج.م</span>
                            <button style="background: none; border: none; color: var(--danger); cursor: pointer; font-size: 0.8rem; padding: 0 2px;" onclick="applyPenalty('${record.id}', 0)" title="إلغاء الخصم">❌</button>
                        </div>
                    `);
                } else {
                    extraActions.push(`<button class="btn-primary" style="padding: 4px 8px; font-size: 0.75rem; width: auto; background-color: var(--danger);" onclick="promptPenalty('${record.id}')" title="تسجيل جزاء مالي">جزاء ⚠️</button>`);
                }

                if (extraActions.length > 0) {
                    actionsHtml += `<div style="display: flex; gap: 6px; align-items: center; justify-content: center; flex-wrap: wrap;">${extraActions.join('')}</div>`;
                }

                actionsHtml += `</div>`;

                let transportDisplay = `${currentTransport.toFixed(2)} ج.م`;
                if (record.penaltyAmount > 0) {
                    transportDisplay = `<span style="text-decoration: line-through; color: var(--text-muted); font-size: 0.8rem;">${originalTransport.toFixed(2)}</span> <span style="color: var(--danger); font-weight: bold;">${currentTransport.toFixed(2)} ج.م</span>`;
                }

                const afterWorkDisplay = balance.label(record);

                detailedHtml.push(`
                    <tr>
                        <td data-label="التاريخ">${displayDate}</td>
                        <td data-label="الموقع">${record.siteName || '-'}</td>
                        <td data-label="وقت الحضور" dir="ltr">${checkInText}</td>
                        <td data-label="وقت الانصراف" dir="ltr">${checkOutText}</td>
                        <td data-label="الحالة"><span style="color:${statusMeta.color}">${statusMeta.text}</span></td>
                        <td data-label="إضافي بعد ساعات العمل">${afterWorkDisplay}</td>
                        <td data-label="البدل">${transportDisplay}</td>
                        <td data-label="حالة السداد">${actionsHtml}</td>
                    </tr>
                `);
            });
        } else {
            // No attendance record for this day
            const isWeekend = weekendDays.includes(currentLoopDate.getDay());
            const isHoliday = holidayDates.has(dateKey);
            const leaveReq = approvedLeavesByDate[dateKey];

            if (leaveReq) {
                // Approved Leave
                detailedHtml.push(`
                    <tr style="background:rgba(16,185,129,0.05);">
                        <td data-label="التاريخ">${displayDate}</td>
                        <td data-label="الموقع">-</td>
                        <td data-label="وقت الحضور">-</td>
                        <td data-label="وقت الانصراف">-</td>
                        <td data-label="الحالة"><span style="color:#10b981; font-weight:bold;">إجازة معتمدة</span></td>
                        <td data-label="إضافي بعد ساعات العمل">-</td>
                        <td data-label="البدل">0.00 ج.م</td>
                        <td data-label="حالة السداد">-</td>
                    </tr>
                `);
            } else if (!isWeekend && !isHoliday) {
                // Working day with no attendance and no leave -> Absent
                detailedHtml.push(`
                    <tr style="background:rgba(239,68,68,0.05);">
                        <td data-label="التاريخ">${displayDate}</td>
                        <td data-label="الموقع">-</td>
                        <td data-label="وقت الحضور">-</td>
                        <td data-label="وقت الانصراف">-</td>
                        <td data-label="الحالة"><span style="color:var(--danger); font-weight:bold;">غائب</span></td>
                        <td data-label="إضافي بعد ساعات العمل">-</td>
                        <td data-label="البدل">0.00 ج.م</td>
                        <td data-label="حالة السداد">-</td>
                    </tr>
                `);
            }
            // Weekends and Holidays without attendance are not shown to keep the table clean
        }

        currentLoopDate.setDate(currentLoopDate.getDate() - 1);
    }
    tbody.innerHTML = detailedHtml.join('');

    // Render leave requests table
    const leaveTbody = document.getElementById('employeeLeaveRequestsTableBody');
    if (leaveTbody) {
        if (employeeLeaveRequests.length === 0) {
            leaveTbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:var(--text-muted);">لا توجد طلبات إجازة</td></tr>';
        } else {
            const leavesHtml = [];
            // Sort by leave date
            const sortedLeaves = [...employeeLeaveRequests].sort((a, b) => new Date(a.leaveDate) - new Date(b.leaveDate));
            sortedLeaves.forEach(req => {
                let statusText = '';
                let statusColor = '';
                if (req.status === 'pending') {
                    statusText = 'قيد الانتظار';
                    statusColor = '#f59e0b';
                } else if (req.status === 'approved') {
                    statusText = 'تمت الموافقة';
                    statusColor = '#10b981';
                } else if (req.status === 'rejected') {
                    statusText = 'مرفوض';
                    statusColor = '#ef4444';
                    if (req.rejectionReason) {
                        statusText += `<br><small style="color:var(--danger); font-weight:normal; font-size:0.75rem;">(${req.rejectionReason})</small>`;
                    }
                }

                leavesHtml.push(`
                    <tr>
                        <td>${req.leaveDate}</td>
                        <td>${req.reason}</td>
                        <td>${formatDate(req.createdAt)}</td>
                        <td><span style="color:${statusColor}; font-weight:bold;">${statusText}</span></td>
                        <td>
                            ${req.approvedAt ? formatDate(req.approvedAt) : '-'}
                            ${req.approvedBy ? `<br><small style="color:var(--primary); font-weight:normal; font-size:0.75rem;">(${req.approvedBy})</small>` : ''}
                        </td>
                    </tr>
                `);
            });
            leaveTbody.innerHTML = leavesHtml.join('');
        }
    }
}

async function sendEmployeeDetailedReport() {
    const employeeSelect = document.getElementById('employeeDetailEmployee');
    const employeeId = employeeSelect.value;
    const startStr = document.getElementById('employeeReportStartDate').value;
    const endStr = document.getElementById('employeeReportEndDate').value;
    const customEmail = document.getElementById('employeeReportEmail').value.trim();

    if (!employeeId) return alert('يرجى اختيار الموظف أولًا');
    if (!startStr || !endStr) return alert('يرجى اختيار الفترة الزمنية أولًا');

    const startDate = new Date(startStr);
    const endDate = new Date(endStr);
    if (startDate > endDate) return alert('تاريخ البداية يجب أن يكون قبل تاريخ النهاية');

    const selectedLabel = employeeSelect.options[employeeSelect.selectedIndex]
        ? employeeSelect.options[employeeSelect.selectedIndex].textContent
        : employeeId;
    const employeeName = selectedLabel.replace(/\s*\(.+\)\s*$/, '').trim() || selectedLabel;

    const receiverText = customEmail ? `إلى: ${customEmail}` : 'إلى الإيميلات المسجلة في الإعدادات';
    if (!confirm(`هل تريد إرسال التقرير التفصيلي للموظف "${employeeName}" ${receiverText}؟`)) return;

    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({
                action: 'sendEmployeeDetailedReport',
                employeeId: employeeId,
                employeeName: employeeName,
                startDate: startStr,
                endDate: endStr,
                email: customEmail
            }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();
        alert(result.success ? (result.message || '✅ تم إرسال التقرير بنجاح') : `❌ فشل الإرسال: ${result.message}`);
    } catch (e) {
        console.error(e);
        alert('حدث خطأ في الاتصال أثناء إرسال التقرير');
    }
    document.getElementById('loader').classList.add('hidden');
}

// Reports Logic
async function generateReport() {
    const startStr = document.getElementById('reportStartDate').value;
    const endStr = document.getElementById('reportEndDate').value;

    if (!startStr || !endStr) return;

    const startDate = new Date(startStr);
    startDate.setHours(0, 0, 0, 0);
    const endDate = new Date(endStr);
    endDate.setHours(23, 59, 59, 999);

    if (!await loadReportHistory(startStr, endStr)) {
        generalBalance = null;
        document.getElementById('overtimeLedger').hidden = true;
        document.getElementById('reportsTableBody').textContent = '';
        return;
    }

    if (allAttendanceData.length === 0) return;


    // Filter records for the range (using Cairo-normalized dates)
    const filtered = allAttendanceData.filter(record => {
        const recordDateStr = record.checkIn ? record.checkIn.slice(0, 10) : '';
        return recordDateStr >= startStr && recordDateStr <= endStr;
    });

    const balance = AfterWork.calculate(allAttendanceData, startStr, endStr);
    generalBalance = balance;
    const reportAcc = {};
    const employeesById = new Map();
    for (const employee of allEmployees) {
        const key = String(employee.id);
        if (!employeesById.has(key)) employeesById.set(key, employee);
    }
    const weekendDays = getWeekendDaysFromSettings();
    const holidayDatesSet = new Set();
    const holidayUtcDates = new Set();
    for (const holiday of allOfficialHolidays) {
        if (!holiday.holidayDate) continue;
        holidayDatesSet.add(holiday.holidayDate.split('T')[0]);
        const date = new Date(holiday.holidayDate);
        if (!isNaN(date)) holidayUtcDates.add(date.toISOString().slice(0, 10));
    }

    filtered.forEach(record => {
        const empId = record.employeeId;
        const recordDate = record.checkIn ? record.checkIn.slice(0, 10) : '';

        if (!reportAcc[empId]) {
            reportAcc[empId] = {
                name: record.employeeName,
                uniqueDates: new Set(),
                lateDates: new Set(),
                overtimeDates: new Set(),
                afterWorkOvertimeHours: 0,
                noCheckoutDates: new Set(),
                transportByDate: {},
                daysPresent: 0,
                lates: 0,
                overtime: 0,
                noCheckout: 0,
                totalTransport: 0
            };
        }

        const empStats = reportAcc[empId];

        // Accumulate overtime hours worked beyond 8 regular hours
        if (recordDate && recordDate < AfterWork.FIRST && record.status !== 'no_checkout') {
            empStats.afterWorkOvertimeHours += calculateOvertimeHours(record.checkIn, record.checkOut);
        }

        // Determine if this is an overtime day (weekend/holiday work)
        // A day is overtime if: status is 'overtime', OR it's a weekend/holiday with any attendance
        const recordDateObj = new Date(recordDate);
        const dayOfWeek = recordDateObj.getDay();
        const isWeekend = weekendDays.includes(dayOfWeek);
        const isOfficialHoliday = holidayUtcDates.has(recordDate);
        const isOvertimeDay = record.status === 'overtime' || ((isWeekend || isOfficialHoliday) && record.status !== 'late' && record.status !== 'present');

        // Only count as regular attendance if not overtime
        if (!isOvertimeDay) {
            if (!empStats.uniqueDates.has(recordDate)) {
                empStats.uniqueDates.add(recordDate);
                empStats.daysPresent += 1;
            }
        }

        if (record.status === 'late') {
            if (!empStats.lateDates.has(recordDate)) {
                empStats.lateDates.add(recordDate);
                empStats.lates += 1;
            }
        }
        if (isOvertimeDay) {
            if (!empStats.overtimeDates.has(recordDate)) {
                empStats.overtimeDates.add(recordDate);
                empStats.overtime += 1;
            }
        }
        if (record.status === 'no_checkout') {
            if (!empStats.noCheckoutDates.has(recordDate)) {
                empStats.noCheckoutDates.add(recordDate);
                empStats.noCheckout += 1;
            }
        }
        // Get current transport price from siteAllowances (reflects latest changes)
        const employee = employeesById.get(String(empId));
        const allowance = employee && employee.siteAllowances ?
            employee.siteAllowances.find(a => String(a.siteId) === String(record.siteId)) : null;
        const transportValue = allowance ? parseFloat(allowance.transportPrice || 0) :
            toTransportNumber(record.transportPrice);

        if (!(recordDate in empStats.transportByDate)) {
            empStats.transportByDate[recordDate] = transportValue;
        } else if (transportValue > empStats.transportByDate[recordDate]) {
            empStats.transportByDate[recordDate] = transportValue;
        }
    });

    Object.keys(reportAcc).forEach(empId => {
        const map = reportAcc[empId].transportByDate;
        reportAcc[empId].totalTransport = Object.values(map).reduce((sum, value) => sum + value, 0);

        // Calculate overtime pay based on employee salary
        const employee = employeesById.get(String(empId));
        const salary = employee ? parseFloat(employee.salary || 0) : 0;
        const dailyRate = salary / 30;
        reportAcc[empId].overtimePay = dailyRate * reportAcc[empId].overtime;
    });

    // Calculate working days passed in the selected range
    const workingDaysCount = getWorkingDaysCount(startDate, endDate);

    let kpiTotalLates = 0;
    let kpiActiveEmp = Object.keys(reportAcc).length;

    const names = [];
    const lates = [];

    const tbody = document.getElementById('reportsTableBody');
    tbody.innerHTML = '';

    const kpiHtml = [];

    for (let empId in reportAcc) {
        const data = reportAcc[empId];
        kpiTotalLates += data.lates;

        // Calculate approved leaves for this employee in the selected range to subtract from absence

        const approvedLeavesCount = allLeaveRequests.filter(req => {
            return String(req.employeeId) === String(empId) &&
                req.leaveDate >= startStr && req.leaveDate <= endStr &&
                req.status === 'approved' &&
                !weekendDays.includes(new Date(req.leaveDate).getDay()) &&
                !holidayDatesSet.has(req.leaveDate) &&
                !data.uniqueDates.has(req.leaveDate); // Only if not already present
        }).length;

        const absentDays = Math.max(workingDaysCount - data.daysPresent - approvedLeavesCount, 0);

        names.push(data.name);
        lates.push(data.lates);

        kpiHtml.push(`
            <tr>
                <td data-label="ID الموظف">${empId}</td>
                <td data-label="اسم الموظف">${data.name}</td>
                <td data-label="أيام الحضور">${data.daysPresent} أيام</td>
                <td data-label="أيام الغياب"><span style="color:${absentDays > 0 ? 'var(--danger)' : 'inherit'}">${absentDays > 0 ? absentDays : 0} أيام</span></td>
                <td data-label="التأخير"><span style="color:${data.lates > 0 ? 'var(--danger)' : 'inherit'}">${data.lates} مرات</span></td>
                <td data-label="أيام العمل الإضافي"><span style="color:#3b82f6">${data.overtime || 0} أيام</span></td>
                <td data-label="أيام العمل الإضافي بعد ساعات العمل" data-after-work-hours="${data.afterWorkOvertimeHours.toFixed(2)}"><span style="color:#3b82f6; font-weight:bold;">${balance.summary(empId, data.afterWorkOvertimeHours)}</span></td>
                <td data-label="لم يتم الانصراف"><span style="color:${data.noCheckout > 0 ? '#f59e0b' : 'inherit'}">${data.noCheckout || 0} أيام</span></td>
                <td data-label="مبلغ العمل الإضافي"><span style="color:#3b82f6">${data.overtimePay.toFixed(2)} ج.م</span></td>
                <td data-label="بدل الانتقال">${data.totalTransport.toFixed(2)} ج.م</td>
            </tr>
        `);
    }

    tbody.innerHTML = kpiHtml.join('');
    renderOvertimeLedger(balance, employeesById, Object.keys(reportAcc));

    document.getElementById('kpiTotalLates').innerText = kpiTotalLates;
    document.getElementById('kpiActiveEmp').innerText = kpiActiveEmp;

    updateCharts(names, lates);
}

async function sendCustomReport() {
    const startStr = document.getElementById('reportStartDate').value;
    const endStr = document.getElementById('reportEndDate').value;

    if (!startStr || !endStr) return alert("يرجى اختيار الفترة الزمنية أولاً");

    if (!confirm("هل تريد إرسال هذا التقرير للإيميلات المسجلة في الإعدادات؟")) return;

    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({
                action: 'sendManualReport',
                startDate: startStr,
                endDate: endStr
            }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();
        alert(result.success ? "✅ تم إرسال التقرير بنجاح" : "❌ فشل الإرسال: " + result.message);
    } catch (e) { alert("خطأ في الاتصال"); }
    document.getElementById('loader').classList.add('hidden');
}

// Export Report to Excel - Professional HR Report with Advanced Styling
async function runExcelExport(button, exportFile) {
    if (button.disabled) return;
    const label = button.textContent;
    button.disabled = true;
    try {
        if (typeof XLSX === 'undefined') {
            button.textContent = 'جارٍ تحميل أداة التصدير…';
            await loadPortalLibrary('XLSX');
        }
        await exportFile();
    } catch (error) {
        console.error('Excel export failed', error);
        alert('تعذّر تصدير الملف. تحقق من الاتصال وأعد المحاولة.');
    } finally {
        button.textContent = label;
        button.disabled = false;
    }
}

function exportReportToExcel() {
    const startStr = document.getElementById('reportStartDate').value;
    const endStr = document.getElementById('reportEndDate').value;
    const tbody = document.getElementById('reportsTableBody');
    if (!generalBalance || generalBalance.start !== startStr || generalBalance.end !== endStr) {
        return alert('أعد توليد التقرير للفترة المحددة قبل التصدير.');
    }

    if (!tbody || tbody.children.length === 0) {
        alert('لا يوجد بيانات للتصدير. قم بتوليد التقرير أولاً.');
        return;
    }

    // Extract data from the table
    const data = [];
    const rows = tbody.querySelectorAll('tr');

    rows.forEach(row => {
        const cells = row.querySelectorAll('td');
        if (cells.length >= 10) {
            data.push({
                'ID الموظف': cells[0].textContent.trim(),
                'اسم الموظف': cells[1].textContent.trim(),
                'أيام الحضور': cells[2].textContent.trim(),
                'أيام الغياب': cells[3].textContent.trim(),
                'التأخير': cells[4].textContent.trim(),
                'أيام العمل الإضافي': cells[5].textContent.trim(),
                'أيام العمل الإضافي بعد ساعات العمل': cells[6].textContent.trim(),
                _afterWorkHours: parseFloat(cells[6].dataset.afterWorkHours) || 0,
                'لم يتم الانصراف': cells[7].textContent.trim(),
                'مبلغ العمل الإضافي': cells[8].textContent.trim(),
                'بدل الانتقال': cells[9].textContent.trim()
            });
        }
    });

    if (data.length === 0) {
        alert('لا يوجد بيانات للتصدير');
        return;
    }

    // Calculate totals for summary row
    const totals = {
        daysPresent: 0,
        daysAbsent: 0,
        lates: 0,
        overtime: 0,
        afterWorkOvertimeHours: 0,
        noCheckout: 0,
        overtimePay: 0,
        transport: 0
    };

    data.forEach(row => {
        totals.daysPresent += parseInt(row['أيام الحضور']) || 0;
        totals.daysAbsent += parseInt(row['أيام الغياب']) || 0;
        totals.lates += parseInt(row['التأخير']) || 0;
        totals.overtime += parseInt(row['أيام العمل الإضافي']) || 0;
        totals.afterWorkOvertimeHours += row._afterWorkHours || 0;
        totals.noCheckout += parseInt(row['لم يتم الانصراف']) || 0;
        totals.overtimePay += parseFloat(row['مبلغ العمل الإضافي'].replace(/[^0-9.]/g, '')) || 0;
        totals.transport += parseFloat(row['بدل الانتقال'].replace(/[^0-9.]/g, '')) || 0;
    });

    // Build sheet data
    const headers = ['ID الموظف', 'اسم الموظف', 'أيام الحضور', 'أيام الغياب', 'التأخير', 'أيام العمل الإضافي', 'أيام العمل الإضافي بعد ساعات العمل', 'لم يتم الانصراف', 'مبلغ العمل الإضافي', 'بدل الانتقال'];

    const finalData = [
        ['تقرير الحضور والبدلات - نظام HR'],
        [`الفترة: ${startStr} إلى ${endStr} | إجمالي الموظفين: ${data.length}`],
        [''],
        headers,
        ...data.map(row => [
            row['ID الموظف'],
            row['اسم الموظف'],
            parseInt(row['أيام الحضور']) || 0,
            parseInt(row['أيام الغياب']) || 0,
            parseInt(row['التأخير']) || 0,
            parseInt(row['أيام العمل الإضافي']) || 0,
            row['أيام العمل الإضافي بعد ساعات العمل'],
            parseInt(row['لم يتم الانصراف']) || 0,
            parseFloat(row['مبلغ العمل الإضافي'].replace(/[^0-9.]/g, '')) || 0,
            parseFloat(row['بدل الانتقال'].replace(/[^0-9.]/g, '')) || 0
        ]),
        [''], // Empty row before totals
        ['الإجمالي', '', totals.daysPresent, totals.daysAbsent, totals.lates, totals.overtime, generalBalance.active ? data.reduce((sum, row) => sum + generalBalance.get(row['ID الموظف']).due, 0) + ' يوم (من ٢٠٢٧)' : formatAfterWorkOvertime(totals.afterWorkOvertimeHours), totals.noCheckout, totals.overtimePay, totals.transport]
    ];

    const ws = XLSX.utils.aoa_to_sheet(finalData);

    // Column widths optimized for content
    ws['!cols'] = [
        { wch: 14 }, // ID
        { wch: 28 }, // Name (wider for Arabic names)
        { wch: 14 }, // Present
        { wch: 14 }, // Absent
        { wch: 12 }, // Late
        { wch: 16 }, // Overtime Days
        { wch: 24 }, // After Work Overtime Days
        { wch: 16 }, // No Checkout
        { wch: 20 }, // Overtime Pay
        { wch: 16 }  // Transport
    ];

    // Freeze panes: freeze header row (row 4)
    ws['!freeze'] = { xSplit: 0, ySplit: 4 };

    // Style definitions
    const borderStyle = {
        top: { style: "thin", color: { rgb: "B4B4B4" } },
        bottom: { style: "thin", color: { rgb: "B4B4B4" } },
        left: { style: "thin", color: { rgb: "B4B4B4" } },
        right: { style: "thin", color: { rgb: "B4B4B4" } }
    };

    const headerStyle = {
        font: { bold: true, color: { rgb: "FFFFFF" }, size: 11, name: "Arial" },
        fill: { fgColor: { rgb: "1F4E79" }, patternType: "solid" },
        alignment: { horizontal: "center", vertical: "center", wrapText: true },
        border: borderStyle
    };

    const dataCellStyle = {
        alignment: { horizontal: "right", vertical: "center" },
        border: borderStyle,
        font: { name: "Arial", size: 10 }
    };

    const numberStyle = {
        alignment: { horizontal: "center", vertical: "center" },
        border: borderStyle,
        font: { name: "Arial", size: 10 }
    };

    const currencyStyle = {
        alignment: { horizontal: "right", vertical: "center" },
        border: borderStyle,
        font: { name: "Arial", size: 10 },
        numFmt: '"ج.م "#,##0.00'
    };

    const zebraStyle = {
        fill: { fgColor: { rgb: "F2F2F2" }, patternType: "solid" }
    };

    const totalRowStyle = {
        font: { bold: true, color: { rgb: "FFFFFF" }, size: 11, name: "Arial" },
        fill: { fgColor: { rgb: "217346" }, patternType: "solid" },
        alignment: { horizontal: "right", vertical: "center" },
        border: borderStyle
    };

    const totalNumberStyle = {
        font: { bold: true, color: { rgb: "FFFFFF" }, size: 11, name: "Arial" },
        fill: { fgColor: { rgb: "217346" }, patternType: "solid" },
        alignment: { horizontal: "center", vertical: "center" },
        border: borderStyle
    };

    const totalCurrencyStyle = {
        font: { bold: true, color: { rgb: "FFFFFF" }, size: 11, name: "Arial" },
        fill: { fgColor: { rgb: "217346" }, patternType: "solid" },
        alignment: { horizontal: "right", vertical: "center" },
        border: borderStyle,
        numFmt: '"ج.م "#,##0.00'
    };

    const titleStyle = {
        font: { bold: true, size: 18, color: { rgb: "1F4E79" }, name: "Arial" },
        alignment: { horizontal: "center", vertical: "center" }
    };

    const subtitleStyle = {
        font: { italic: true, size: 11, color: { rgb: "666666" }, name: "Arial" },
        alignment: { horizontal: "center", vertical: "center" }
    };

    // Apply styles to all cells
    const range = XLSX.utils.decode_range(ws['!ref']);

    for (let R = range.s.r; R <= range.e.r; ++R) {
        for (let C = range.s.c; C <= range.e.c; ++C) {
            const cellAddress = XLSX.utils.encode_cell({ r: R, c: C });
            if (!ws[cellAddress]) continue;

            // Title row (row 1)
            if (R === 0) {
                ws[cellAddress].s = titleStyle;
            }
            // Subtitle row (row 2)
            else if (R === 1) {
                ws[cellAddress].s = subtitleStyle;
            }
            // Header row (row 4 - index 3)
            else if (R === 3) {
                ws[cellAddress].s = headerStyle;
            }
            // Total row (last row)
            else if (R === range.e.r) {
                if (C === 0) {
                    ws[cellAddress].s = totalRowStyle;
                } else if (C === 1) {
                    ws[cellAddress].s = totalRowStyle;
                } else if (C >= 7) {
                    ws[cellAddress].s = totalCurrencyStyle;
                    ws[cellAddress].z = '"ج.م "#,##0.00';
                } else {
                    ws[cellAddress].s = totalNumberStyle;
                }
            }
            // Data rows
            else if (R > 3 && R < range.e.r - 1) {
                const isEven = (R - 4) % 2 === 0;
                const baseStyle = isEven ? { ...dataCellStyle, ...zebraStyle } : dataCellStyle;

                if (C === 0) { // ID - center aligned
                    ws[cellAddress].s = { ...baseStyle, alignment: { horizontal: "center", vertical: "center" } };
                } else if (C === 1) { // Name - right aligned
                    ws[cellAddress].s = baseStyle;
                } else if (C >= 7) { // Currency columns
                    ws[cellAddress].s = { ...baseStyle, ...currencyStyle };
                    ws[cellAddress].z = '"ج.م "#,##0.00';
                } else { // Number columns
                    ws[cellAddress].s = { ...baseStyle, ...numberStyle };
                }
            }
        }
    }

    // Merge title cells
    ws['!merges'] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 8 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: 8 } }
    ];

    // Set row heights
    ws['!rows'] = [
        { hpt: 30 }, // Title
        { hpt: 20 }, // Subtitle
        { hpt: 10 }, // Empty
        { hpt: 35 }, // Header
        ...data.map(() => ({ hpt: 22 })),
        { hpt: 10 }, // Empty before totals
        { hpt: 28 }  // Totals
    ];

    // Create workbook
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'تقرير الحضور');
    appendOvertimeSheet(wb, generalBalance, generalBalance.employees);

    // Generate filename with date
    const today = getLocalDateKey(new Date());
    const filename = `HR_Attendance_Report_${today}.xlsx`;

    // Download
    XLSX.writeFile(wb, filename);
}

// Export Daily Attendance Records to Excel
function exportAttendanceToExcel() {
    const tbody = document.getElementById('attendanceTableBody');
    const filterDate = document.getElementById('attendanceDateFilter').value;
    const presentCount = document.getElementById('statPresent').textContent;
    const absentCount = document.getElementById('statAbsent').textContent;

    if (!tbody || tbody.children.length === 0) {
        alert('لا يوجد بيانات للتصدير');
        return;
    }

    // Extract data from table
    const data = [];
    const rows = tbody.querySelectorAll('tr');

    rows.forEach(row => {
        const cells = row.querySelectorAll('td');
        if (cells.length >= 6) {
            data.push({
                'الموظف': cells[0].textContent.trim(),
                'الموقع': cells[1].textContent.trim(),
                'وقت الحضور': cells[2].textContent.trim(),
                'وقت الانصراف': cells[3].textContent.trim(),
                'بدل الانتقال': cells[4].textContent.trim(),
                'الحالة': cells[5].textContent.trim()
            });
        }
    });

    if (data.length === 0) {
        alert('لا يوجد بيانات للتصدير');
        return;
    }

    const headers = ['الموظف', 'الموقع', 'وقت الحضور', 'وقت الانصراف', 'بدل الانتقال', 'الحالة'];

    const finalData = [
        ['سجلات العمليات الشاملة - نظام HR'],
        [`التاريخ: ${filterDate || 'جميع التواريخ'} | الحاضرين: ${presentCount} | الغائبين: ${absentCount}`],
        [''],
        headers,
        ...data.map(row => [
            row['الموظف'],
            row['الموقع'],
            row['وقت الحضور'],
            row['وقت الانصراف'],
            row['بدل الانتقال'],
            row['الحالة']
        ])
    ];

    const ws = XLSX.utils.aoa_to_sheet(finalData);

    ws['!cols'] = [
        { wch: 25 }, // Employee
        { wch: 20 }, // Site
        { wch: 18 }, // Check In
        { wch: 18 }, // Check Out
        { wch: 15 }, // Transport
        { wch: 12 }  // Status
    ];

    ws['!freeze'] = { xSplit: 0, ySplit: 4 };

    const borderStyle = {
        top: { style: "thin", color: { rgb: "B4B4B4" } },
        bottom: { style: "thin", color: { rgb: "B4B4B4" } },
        left: { style: "thin", color: { rgb: "B4B4B4" } },
        right: { style: "thin", color: { rgb: "B4B4B4" } }
    };

    const headerStyle = {
        font: { bold: true, color: { rgb: "FFFFFF" }, size: 11, name: "Arial" },
        fill: { fgColor: { rgb: "1F4E79" }, patternType: "solid" },
        alignment: { horizontal: "center", vertical: "center" },
        border: borderStyle
    };

    const cellStyle = {
        alignment: { horizontal: "right", vertical: "center" },
        border: borderStyle,
        font: { name: "Arial", size: 10 }
    };

    const zebraStyle = {
        fill: { fgColor: { rgb: "F2F2F2" }, patternType: "solid" }
    };

    const titleStyle = {
        font: { bold: true, size: 16, color: { rgb: "1F4E79" }, name: "Arial" },
        alignment: { horizontal: "center", vertical: "center" }
    };

    const subtitleStyle = {
        font: { italic: true, size: 10, color: { rgb: "666666" }, name: "Arial" },
        alignment: { horizontal: "center", vertical: "center" }
    };

    const range = XLSX.utils.decode_range(ws['!ref']);

    for (let R = range.s.r; R <= range.e.r; ++R) {
        for (let C = range.s.c; C <= range.e.c; ++C) {
            const cellAddress = XLSX.utils.encode_cell({ r: R, c: C });
            if (!ws[cellAddress]) continue;

            if (R === 0) ws[cellAddress].s = titleStyle;
            else if (R === 1) ws[cellAddress].s = subtitleStyle;
            else if (R === 3) ws[cellAddress].s = headerStyle;
            else if (R > 3) {
                const isEven = (R - 4) % 2 === 0;
                ws[cellAddress].s = isEven ? { ...cellStyle, ...zebraStyle } : cellStyle;
            }
        }
    }

    ws['!merges'] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 5 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: 5 } }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'سجلات الحضور');

    const today = getLocalDateKey(new Date());
    const filename = `Daily_Attendance_${filterDate || today}.xlsx`;

    XLSX.writeFile(wb, filename);
}

// Export Employee Detailed Report to Excel
function exportEmployeeDetailedToExcel() {
    const employeeSelect = document.getElementById('employeeDetailEmployee');
    const employeeName = (employeeSelect.options[employeeSelect.selectedIndex] || {}).text || 'غير محدد';
    const startStr = document.getElementById('employeeReportStartDate').value;
    const endStr = document.getElementById('employeeReportEndDate').value;

    if (!detailBalance || detailBalance.employeeId !== employeeSelect.value ||
        detailBalance.balance.start !== startStr || detailBalance.balance.end !== endStr) {
        return alert('أعد عرض تقرير الموظف للفترة المحددة قبل التصدير.');
    }
    const tbody = document.getElementById('employeeDetailTableBody');
    if (!tbody || tbody.children.length === 0 || tbody.querySelector('.employee-report-empty')) {
        alert('لا يوجد بيانات للتصدير. قم بعرض التقرير أولاً.');
        return;
    }

    // Get KPI values
    const present = document.getElementById('employeeDetailPresent').textContent;
    const absent = document.getElementById('employeeDetailAbsent').textContent;
    const late = document.getElementById('employeeDetailLate').textContent;
    const overtime = document.getElementById('employeeDetailOvertime').textContent;
    const afterWorkOvertime = (document.getElementById('employeeDetailAfterWorkOvertime') || {}).textContent || '0 أيام';
    const overtimePay = document.getElementById('employeeDetailOvertimePay').textContent;
    const transport = document.getElementById('employeeDetailTransport').textContent;

    // Extract data from table
    const data = [];
    const rows = tbody.querySelectorAll('tr');

    rows.forEach(row => {
        const cells = row.querySelectorAll('td');
        if (cells.length >= 7) {
            data.push({
                'التاريخ': cells[0].textContent.trim(),
                'الموقع': cells[1].textContent.trim(),
                'وقت الحضور': cells[2].textContent.trim(),
                'وقت الانصراف': cells[3].textContent.trim(),
                'الحالة': cells[4].textContent.trim(),
                'إضافي بعد ساعات العمل': cells[5].textContent.trim(),
                'البدل': cells[6].textContent.trim()
            });
        }
    });

    const headers = ['التاريخ', 'الموقع', 'وقت الحضور', 'وقت الانصراف', 'الحالة', 'إضافي بعد ساعات العمل', 'البدل'];

    const finalData = [
        ['التقرير التفصيلي للموظف - نظام HR'],
        [`الموظف: ${employeeName} | الفترة: ${startStr} إلى ${endStr}`],
        [`أيام الحضور: ${present}  |  أيام الغياب: ${absent}  |  أيام التأخير: ${late}  |  أيام العمل الإضافي بعد ساعات العمل: ${afterWorkOvertime}`, '', '', '', '', '', ''],
        [`أيام العمل الإضافي: ${overtime}  |  مبلغ العمل الإضافي: ${overtimePay} ج.م  |  إجمالي البدلات: ${transport} ج.م`, '', '', '', '', '', ''],
        [''],
        headers,
        ...data.map(row => [
            row['التاريخ'],
            row['الموقع'],
            row['وقت الحضور'],
            row['وقت الانصراف'],
            row['الحالة'],
            row['إضافي بعد ساعات العمل'],
            row['البدل']
        ])
    ];

    const ws = XLSX.utils.aoa_to_sheet(finalData);

    ws['!cols'] = [
        { wch: 15 }, // Date
        { wch: 22 }, // Site
        { wch: 18 }, // Check In
        { wch: 18 }, // Check Out
        { wch: 14 }, // Status
        { wch: 22 }, // After Work Overtime
        { wch: 15 }  // Allowance
    ];

    ws['!freeze'] = { xSplit: 0, ySplit: 6 };

    const borderStyle = {
        top: { style: "thin", color: { rgb: "B4B4B4" } },
        bottom: { style: "thin", color: { rgb: "B4B4B4" } },
        left: { style: "thin", color: { rgb: "B4B4B4" } },
        right: { style: "thin", color: { rgb: "B4B4B4" } }
    };

    const headerStyle = {
        font: { bold: true, color: { rgb: "FFFFFF" }, size: 11, name: "Arial" },
        fill: { fgColor: { rgb: "1F4E79" }, patternType: "solid" },
        alignment: { horizontal: "center", vertical: "center" },
        border: borderStyle
    };

    const summaryStyle = {
        font: { bold: true, size: 10, color: { rgb: "217346" }, name: "Arial" },
        fill: { fgColor: { rgb: "E8F5E9" }, patternType: "solid" },
        alignment: { horizontal: "center", vertical: "center" },
        border: borderStyle
    };

    const cellStyle = {
        alignment: { horizontal: "right", vertical: "center" },
        border: borderStyle,
        font: { name: "Arial", size: 10 }
    };

    const zebraStyle = {
        fill: { fgColor: { rgb: "F2F2F2" }, patternType: "solid" }
    };

    const titleStyle = {
        font: { bold: true, size: 16, color: { rgb: "1F4E79" }, name: "Arial" },
        alignment: { horizontal: "center", vertical: "center" }
    };

    const subtitleStyle = {
        font: { italic: true, size: 11, color: { rgb: "666666" }, name: "Arial" },
        alignment: { horizontal: "center", vertical: "center" }
    };

    const range = XLSX.utils.decode_range(ws['!ref']);

    for (let R = range.s.r; R <= range.e.r; ++R) {
        for (let C = range.s.c; C <= range.e.c; ++C) {
            const cellAddress = XLSX.utils.encode_cell({ r: R, c: C });
            if (!ws[cellAddress]) continue;

            if (R === 0) ws[cellAddress].s = titleStyle;
            else if (R === 1) ws[cellAddress].s = subtitleStyle;
            else if (R === 2 || R === 3) ws[cellAddress].s = summaryStyle;
            else if (R === 5) ws[cellAddress].s = headerStyle;
            else if (R > 5) {
                const isEven = (R - 6) % 2 === 0;
                ws[cellAddress].s = isEven ? { ...cellStyle, ...zebraStyle } : cellStyle;
            }
        }
    }

    ws['!merges'] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 5 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: 5 } },
        { s: { r: 2, c: 0 }, e: { r: 2, c: 5 } },
        { s: { r: 3, c: 0 }, e: { r: 3, c: 5 } }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'تقرير الموظف');
    appendOvertimeSheet(wb, detailBalance.balance, [{ id: employeeSelect.value, name: employeeName }]);

    const today = getLocalDateKey(new Date());
    const safeName = employeeName.replace(/[^a-zA-Z0-9\u0600-\u06FF]/g, '_');
    const filename = `Employee_Report_${safeName}_${today}.xlsx`;

    XLSX.writeFile(wb, filename);
}

// Helper: Build a valid, unique Excel sheet name (max 31 chars, no forbidden characters)
function buildUniqueExcelSheetName(rawName, usedNamesLower) {
    const cleaned = String(rawName || 'موظف')
        .replace(/[\\/*?:\[\]]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim() || 'موظف';

    const maxLen = 31;
    let candidate = cleaned.slice(0, maxLen).trim() || 'موظف';
    let counter = 2;

    while (usedNamesLower.has(candidate.toLowerCase())) {
        const suffix = `_${counter}`;
        candidate = `${cleaned.slice(0, maxLen - suffix.length).trim()}${suffix}`;
        counter += 1;
    }

    usedNamesLower.add(candidate.toLowerCase());
    return candidate;
}

// Helper: Apply consistent styling to an Excel worksheet
function applyExcelSheetStyles(ws, lastColIndex, headerRowIndex, summaryRowIndices = []) {
    const borderStyle = {
        top: { style: "thin", color: { rgb: "B4B4B4" } },
        bottom: { style: "thin", color: { rgb: "B4B4B4" } },
        left: { style: "thin", color: { rgb: "B4B4B4" } },
        right: { style: "thin", color: { rgb: "B4B4B4" } }
    };
    const headerStyle = {
        font: { bold: true, color: { rgb: "FFFFFF" }, size: 11, name: "Arial" },
        fill: { fgColor: { rgb: "1F4E79" }, patternType: "solid" },
        alignment: { horizontal: "center", vertical: "center" },
        border: borderStyle
    };
    const summaryStyle = {
        font: { bold: true, size: 10, color: { rgb: "217346" }, name: "Arial" },
        fill: { fgColor: { rgb: "E8F5E9" }, patternType: "solid" },
        alignment: { horizontal: "center", vertical: "center" },
        border: borderStyle
    };
    const cellStyle = {
        alignment: { horizontal: "right", vertical: "center" },
        border: borderStyle,
        font: { name: "Arial", size: 10 }
    };
    const zebraStyle = { fill: { fgColor: { rgb: "F2F2F2" }, patternType: "solid" } };
    const titleStyle = {
        font: { bold: true, size: 16, color: { rgb: "1F4E79" }, name: "Arial" },
        alignment: { horizontal: "center", vertical: "center" }
    };
    const subtitleStyle = {
        font: { italic: true, size: 11, color: { rgb: "666666" }, name: "Arial" },
        alignment: { horizontal: "center", vertical: "center" }
    };

    const summarySet = new Set(summaryRowIndices);
    const range = XLSX.utils.decode_range(ws['!ref']);

    for (let R = range.s.r; R <= range.e.r; ++R) {
        for (let C = range.s.c; C <= range.e.c; ++C) {
            const cellAddress = XLSX.utils.encode_cell({ r: R, c: C });
            if (!ws[cellAddress]) continue;

            if (R === 0) ws[cellAddress].s = titleStyle;
            else if (R === 1) ws[cellAddress].s = subtitleStyle;
            else if (summarySet.has(R)) ws[cellAddress].s = summaryStyle;
            else if (R === headerRowIndex) ws[cellAddress].s = headerStyle;
            else if (R > headerRowIndex) {
                const isEven = (R - headerRowIndex - 1) % 2 === 0;
                ws[cellAddress].s = isEven ? { ...cellStyle, ...zebraStyle } : cellStyle;
            }
        }
    }

    ws['!merges'] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: lastColIndex } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: lastColIndex } },
        ...summaryRowIndices.map(r => ({ s: { r, c: 0 }, e: { r, c: lastColIndex } }))
    ];
}

// Helper: Compute detailed KPIs and day-by-day rows for one employee
function computeEmployeeDetailedExportData(employee, recordsForEmp, leavesForEmp, startDate, endDate, startStr, endStr, weekendDays, holidayDatesSet, workingDaysCount, balance) {
    const sortedRecords = [...recordsForEmp].sort((a, b) => new Date(b.checkIn) - new Date(a.checkIn));
    const presentDates = new Set();
    const lateDates = new Set();
    const overtimeDates = new Set();
    let afterWorkOvertimeHours = 0;
    const noCheckoutDates = new Set();
    const attendanceByDate = {};
    const dailyPaidTransport = {};
    const dailyTotalTransport = {};

    sortedRecords.forEach(record => {
        const dateKey = record.checkIn ? record.checkIn.slice(0, 10) : '';
        if (!dateKey) return;

        if (!attendanceByDate[dateKey]) attendanceByDate[dateKey] = [];
        attendanceByDate[dateKey].push(record);

        const isWeekend = weekendDays.includes(new Date(dateKey).getDay());
        const isHoliday = holidayDatesSet.has(dateKey);
        const isOvertimeDay = record.status === 'overtime' || ((isWeekend || isHoliday) && record.status !== 'late' && record.status !== 'present');

        if (!isOvertimeDay) presentDates.add(dateKey);
        if (record.status === 'late') lateDates.add(dateKey);
        if (isOvertimeDay) overtimeDates.add(dateKey);
        if (record.status === 'no_checkout') noCheckoutDates.add(dateKey);
        if (dateKey < AfterWork.FIRST && record.status !== 'no_checkout') {
            afterWorkOvertimeHours += calculateOvertimeHours(record.checkIn, record.checkOut);
        }

        const transportValue = getCurrentTransportPrice(record);
        if (!(dateKey in dailyTotalTransport) || transportValue > dailyTotalTransport[dateKey]) {
            dailyTotalTransport[dateKey] = transportValue;
        }
        if (record.isPaid) {
            const paidValue = parseFloat(record.paidAmount || record.transportPrice || 0);
            if (!(dateKey in dailyPaidTransport) || paidValue > dailyPaidTransport[dateKey]) {
                dailyPaidTransport[dateKey] = paidValue;
            }
        }
    });

    const approvedLeavesByDate = {};
    let approvedLeavesOnWorkingDaysCount = 0;
    leavesForEmp.forEach(req => {
        if (req.status === 'approved') {
            approvedLeavesByDate[req.leaveDate] = req;
            const isWorkingDay = !weekendDays.includes(new Date(req.leaveDate).getDay()) && !holidayDatesSet.has(req.leaveDate);
            if (isWorkingDay && !presentDates.has(req.leaveDate)) {
                approvedLeavesOnWorkingDaysCount += 1;
            }
        }
    });

    const daysPresent = presentDates.size;
    const daysAbsent = Math.max(workingDaysCount - daysPresent - approvedLeavesOnWorkingDaysCount, 0);
    const overtimeDays = overtimeDates.size;
    const salary = parseFloat(employee.salary || 0);
    const overtimePay = (salary / 30) * overtimeDays;
    const totalTransport = Object.values(dailyTotalTransport).reduce((sum, val) => sum + val, 0);
    const paidAllowances = Object.values(dailyPaidTransport).reduce((sum, val) => sum + val, 0);
    const remainingAllowances = Math.max(totalTransport - paidAllowances, 0);

    const rows = [];
    if (sortedRecords.length === 0) {
        rows.push(['لا توجد سجلات حضور خلال الفترة المحددة', '-', '-', '-', '-', '-', '-']);
    } else {
        const currentLoopDate = new Date(endDate);
        currentLoopDate.setHours(0, 0, 0, 0);
        const stopLoopDate = new Date(startDate);
        stopLoopDate.setHours(0, 0, 0, 0);

        while (currentLoopDate >= stopLoopDate) {
            const dateKey = getLocalDateKey(currentLoopDate);
            const displayDate = formatCairoDate(dateKey);

            if (attendanceByDate[dateKey]) {
                attendanceByDate[dateKey].forEach(record => {
                    const checkInText = formatCairoTime(record.checkIn);
                    let checkOutText = 'لم ينصرف بعد';
                    if (record.status === 'no_checkout') checkOutText = 'لم يتم الانصراف';
                    else if (record.checkOut) checkOutText = formatCairoTime(record.checkOut);

                    const statusMeta = getStatusMeta(record.status, dateKey);
                    const currentTransport = getCurrentTransportPrice(record);

                    rows.push([
                        displayDate,
                        record.siteName || '-',
                        checkInText,
                        checkOutText,
                        statusMeta.text,
                        balance.label(record),
                        `${currentTransport.toFixed(2)} ج.م`
                    ]);
                });
            } else {
                const isWeekend = weekendDays.includes(currentLoopDate.getDay());
                const isHoliday = holidayDatesSet.has(dateKey);
                if (approvedLeavesByDate[dateKey]) {
                    rows.push([displayDate, '-', '-', '-', 'إجازة معتمدة', '-', '0.00 ج.م']);
                } else if (!isWeekend && !isHoliday) {
                    rows.push([displayDate, '-', '-', '-', 'غائب', '-', '0.00 ج.م']);
                }
            }

            currentLoopDate.setDate(currentLoopDate.getDate() - 1);
        }
    }

    return {
        daysPresent,
        daysAbsent,
        lateCount: lateDates.size,
        overtimeDays,
        afterWorkOvertimeDays: balance.summary(employee.id, afterWorkOvertimeHours),
        noCheckoutCount: noCheckoutDates.size,
        leaveRequestsCount: leavesForEmp.length,
        overtimePay,
        totalTransport,
        paidAllowances,
        remainingAllowances,
        rows
    };
}

// Export ALL Employees Detailed Reports to a single Excel file with one sheet per employee
async function exportAllEmployeesDetailedToExcel() {
    if (typeof XLSX === 'undefined') {
        alert('❌ مكتبة تصدير Excel غير محملة. يرجى تحديث الصفحة والمحاولة مرة أخرى.');
        return;
    }

    const startStr = fieldValue('employeeReportStartDate');
    const endStr = fieldValue('employeeReportEndDate');

    if (!startStr || !endStr) {
        alert('يرجى تحديد الفترة الزمنية (من - إلى) أولاً.');
        return;
    }

    const startDate = new Date(startStr + 'T00:00:00');
    const endDate = new Date(endStr + 'T00:00:00');
    if (isNaN(startDate) || isNaN(endDate) || startDate > endDate) {
        alert('الفترة الزمنية غير صحيحة.');
        return;
    }

    if (!allEmployees || allEmployees.length === 0) {
        alert('لا توجد بيانات موظفين للتصدير.');
        return;
    }

    const loader = document.getElementById('loader');
    if (loader) loader.classList.remove('hidden');

    try {
        if (!await loadReportHistory(startStr, endStr)) return;
        const weekendDays = getWeekendDaysFromSettings();
        const holidayDatesSet = new Set();
        allOfficialHolidays.forEach(h => {
            if (h.holidayDate) {
                const d = new Date(h.holidayDate);
                if (!isNaN(d)) holidayDatesSet.add(getLocalDateKey(d));
            }
        });
        const workingDaysCount = getWorkingDaysCount(startDate, endDate);

        // Pre-group attendance records and leave requests by employeeId for speed
        const recordsByEmp = {};
        allAttendanceData.forEach(record => {
            const dateStr = record.checkIn ? record.checkIn.slice(0, 10) : '';
            if (!dateStr || dateStr < startStr || dateStr > endStr) return;
            const key = String(record.employeeId);
            if (!recordsByEmp[key]) recordsByEmp[key] = [];
            recordsByEmp[key].push(record);
        });

        const leavesByEmp = {};
        allLeaveRequests.forEach(req => {
            if (!req.leaveDate || req.leaveDate < startStr || req.leaveDate > endStr) return;
            const key = String(req.employeeId);
            if (!leavesByEmp[key]) leavesByEmp[key] = [];
            leavesByEmp[key].push(req);
        });

        const sortedEmployees = [...allEmployees].sort((a, b) =>
            String(a.name || '').localeCompare(String(b.name || ''), 'ar')
        );

        const wb = XLSX.utils.book_new();
        const balance = AfterWork.calculate(allAttendanceData, startStr, endStr);
        const usedSheetNames = new Set(['رصيد الإضافي']);
        const summaryHeaders = [
            'ID الموظف', 'اسم الموظف', 'أيام الحضور', 'أيام الغياب', 'أيام التأخير',
            'أيام العمل الإضافي', 'إضافي بعد ساعات العمل', 'لم يتم الانصراف',
            'طلبات الإجازة', 'مبلغ العمل الإضافي', 'إجمالي البدلات', 'المسدد', 'المتبقي'
        ];
        const summaryRows = [];
        const employeeSheets = [];

        sortedEmployees.forEach(emp => {
            const empId = String(emp.id);
            const stats = computeEmployeeDetailedExportData(
                emp,
                recordsByEmp[empId] || [],
                leavesByEmp[empId] || [],
                startDate,
                endDate,
                startStr,
                endStr,
                weekendDays,
                holidayDatesSet,
                workingDaysCount, balance
            );

            summaryRows.push([
                emp.id,
                emp.name || 'غير محدد',
                stats.daysPresent,
                stats.daysAbsent,
                stats.lateCount,
                stats.overtimeDays,
                stats.afterWorkOvertimeDays,
                stats.noCheckoutCount,
                stats.leaveRequestsCount,
                parseFloat(stats.overtimePay.toFixed(2)),
                parseFloat(stats.totalTransport.toFixed(2)),
                parseFloat(stats.paidAllowances.toFixed(2)),
                parseFloat(stats.remainingAllowances.toFixed(2))
            ]);

            const empHeaders = ['التاريخ', 'الموقع', 'وقت الحضور', 'وقت الانصراف', 'الحالة', 'إضافي بعد ساعات العمل', 'البدل'];
            const empSheetData = [
                ['التقرير التفصيلي للموظف - نظام HR'],
                [`الموظف: ${emp.name || 'غير محدد'} (${emp.id}) | الفترة: ${startStr} إلى ${endStr}`],
                [`أيام الحضور: ${stats.daysPresent}  |  أيام الغياب: ${stats.daysAbsent}  |  أيام التأخير: ${stats.lateCount}  |  إضافي بعد ساعات العمل: ${stats.afterWorkOvertimeDays}`],
                [`أيام العمل الإضافي: ${stats.overtimeDays}  |  مبلغ الإضافي: ${stats.overtimePay.toFixed(2)} ج.م  |  إجمالي البدلات: ${stats.totalTransport.toFixed(2)} ج.م  |  المسدد: ${stats.paidAllowances.toFixed(2)} ج.م  |  المتبقي: ${stats.remainingAllowances.toFixed(2)} ج.م`],
                [''],
                empHeaders,
                ...stats.rows
            ];

            const empWs = XLSX.utils.aoa_to_sheet(empSheetData);
            empWs['!cols'] = [
                { wch: 15 }, { wch: 22 }, { wch: 18 }, { wch: 18 },
                { wch: 15 }, { wch: 22 }, { wch: 15 }
            ];
            empWs['!freeze'] = { xSplit: 0, ySplit: 6 };
            applyExcelSheetStyles(empWs, empHeaders.length - 1, 5, [2, 3]);

            const sheetName = buildUniqueExcelSheetName(emp.name || emp.id, usedSheetNames);
            employeeSheets.push({ name: sheetName, ws: empWs });
        });

        // First sheet: Summary across all employees
        const summarySheetName = buildUniqueExcelSheetName('ملخص جميع الموظفين', usedSheetNames);
        const summarySheetData = [
            ['ملخص تقارير جميع الموظفين - نظام HR'],
            [`الفترة: ${startStr} إلى ${endStr} | عدد الموظفين: ${sortedEmployees.length}`],
            [''],
            summaryHeaders,
            ...summaryRows
        ];
        const summaryWs = XLSX.utils.aoa_to_sheet(summarySheetData);
        summaryWs['!cols'] = [
            { wch: 12 }, { wch: 24 }, { wch: 12 }, { wch: 12 }, { wch: 12 },
            { wch: 16 }, { wch: 22 }, { wch: 14 }, { wch: 14 }, { wch: 16 },
            { wch: 14 }, { wch: 14 }, { wch: 14 }
        ];
        summaryWs['!freeze'] = { xSplit: 0, ySplit: 4 };
        applyExcelSheetStyles(summaryWs, summaryHeaders.length - 1, 3, []);

        XLSX.utils.book_append_sheet(wb, summaryWs, summarySheetName);
        appendOvertimeSheet(wb, balance, sortedEmployees);
        employeeSheets.forEach(({ name, ws }) => {
            XLSX.utils.book_append_sheet(wb, ws, name);
        });

        const filename = `All_Employees_Detailed_${startStr}_to_${endStr}.xlsx`;
        XLSX.writeFile(wb, filename);
    } catch (e) {
        console.error('Export all employees Excel error:', e);
        alert('❌ حدث خطأ أثناء تصدير ملف Excel: ' + (e.message || e));
    } finally {
        if (loader) loader.classList.add('hidden');
    }
}

let chartRequest = 0;
async function updateCharts(labels, latesData) {
    const request = ++chartRequest;
    const canvas = document.getElementById('latesChart');
    if (!canvas) return;
    if (typeof Chart === 'undefined') {
        canvas.hidden = true;
        try {
            await loadPortalLibrary('Chart');
        } catch (error) {
            console.warn('Chart unavailable', error);
            return;
        }
        if (request !== chartRequest) return;
    }
    canvas.hidden = false;
    const ctxLates = canvas.getContext('2d');

    if (latesChartInstance) latesChartInstance.destroy();

    latesChartInstance = new Chart(ctxLates, {
        type: 'doughnut',
        data: {
            labels: labels,
            datasets: [{
                label: 'مرات التأخير',
                data: latesData,
                backgroundColor: [
                    '#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#8b5cf6', '#d946ef'
                ],
                borderWidth: 0
            }]
        },
        options: {
            responsive: true,
            plugins: { title: { display: true, text: 'نسبة التأخير بين الموظفين' } }
        }
    });
}

async function fetchEmployees(force = false) {
    if (!force && allEmployees.length) {
        renderEmployeesTable(allEmployees);
        return;
    }
    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(`${API_URL}?action=getEmployees`);
        const result = await res.json();
        if (result.success) {
            allEmployees = result.data;
            populateEmployeeDetailEmployees();
            renderEmployeesTable(allEmployees);
        }
    } catch (e) { console.error(e); }
    document.getElementById('loader').classList.add('hidden');
}

let currentEmployeeFilter = 'all'; // 'all', 'inactive', 'never', 'long_inactive', 'active'
let currentEmployeeSearchQuery = '';

// Helper: Calculate employee last attendance date and activity status
function getEmployeeActivityStatus(latestCheckIn) {
    if (!latestCheckIn) {
        return {
            status: 'never',
            label: 'لم يحضر أبداً ⚠️',
            color: '#ef4444',
            bg: 'rgba(239, 68, 68, 0.12)',
            diffDays: Infinity,
            lastDateStr: null,
            isInactive: true
        };
    }

    const lastDate = new Date(latestCheckIn);
    const now = new Date();
    const diffMs = now - lastDate;
    const diffDays = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
    const dateFormatted = formatCairoDate(latestCheckIn);

    if (diffDays >= 30) {
        return {
            status: 'long_inactive',
            label: `${dateFormatted} (منذ ${diffDays} يوم) ⚠️`,
            color: '#f59e0b',
            bg: 'rgba(245, 158, 11, 0.12)',
            diffDays: diffDays,
            lastDateStr: dateFormatted,
            isInactive: true
        };
    } else {
        const timeLabel = diffDays === 0 ? 'اليوم' : diffDays === 1 ? 'أمس' : `منذ ${diffDays} يوم`;
        return {
            status: 'active',
            label: `${dateFormatted} (${timeLabel})`,
            color: '#10b981',
            bg: 'rgba(16, 185, 129, 0.12)',
            diffDays: diffDays,
            lastDateStr: dateFormatted,
            isInactive: false
        };
    }
}

function setEmployeeFilter(filter) {
    currentEmployeeFilter = filter;
    document.querySelectorAll('.btn-filter').forEach(btn => btn.classList.remove('active'));
    const buttons = {
        all: 'btnFilterAll', inactive: 'btnFilterInactive', never: 'btnFilterNever',
        long_inactive: 'btnFilterLongInactive', active: 'btnFilterActive'
    };
    const button = document.getElementById(buttons[filter]);
    if (button) button.classList.add('active');
    filterEmployeesList();
}

function filterEmployeesList() {
    const input = document.getElementById('employeeSearchInput');
    currentEmployeeSearchQuery = ((input && input.value) || '').toLowerCase().trim();
    renderEmployeesTable(allEmployees);
}

function toggleSelectAllEmployees(checked) {
    document.querySelectorAll('.emp-checkbox').forEach(cb => {
        cb.checked = checked;
    });
    updateSelectedEmployeesCount();
}

function updateSelectedEmployeesCount() {
    const selected = document.querySelectorAll('.emp-checkbox:checked').length;
    const container = document.getElementById('bulkDeleteContainer');
    const badge = document.getElementById('selectedCountBadge');
    if (badge) badge.innerText = String(selected);
    if (container) container.style.display = selected > 0 ? 'flex' : 'none';
}

async function bulkDeleteSelectedEmployees() {
    const selectedBoxes = Array.from(document.querySelectorAll('.emp-checkbox:checked'));
    if (selectedBoxes.length === 0) return alert('يرجى تحديد موظف واحد على الأقل للحذف.');

    const count = selectedBoxes.length;
    const names = selectedBoxes.slice(0, 5).map(cb => cb.dataset.name).join('، ');
    const moreText = count > 5 ? ` و ${count - 5} موظفين آخرين` : '';

    if (!confirm(`⚠️ تحذير: هل أنت متأكد من حذف ${count} حساب موظف (${names}${moreText}) نهائياً؟\nسيتم حذف جميع سجلاتهم وحساباتهم ولا يمكن التراجع عن هذا الإجراء.`)) {
        return;
    }

    document.getElementById('loader').classList.remove('hidden');
    let successCount = 0;
    try {
        for (const cb of selectedBoxes) {
            const empId = cb.value;
            const res = await fetch(API_URL, {
                method: 'POST',
                body: JSON.stringify({ action: 'deleteEmployee', id: empId }),
                headers: { 'Content-Type': 'text/plain' }
            });
            const result = await res.json();
            if (result.success) successCount++;
        }
        alert(`✅ تم حذف ${successCount} موظف بنجاح.`);
        fetchEmployees(true);
    } catch (e) {
        console.error("Bulk delete error:", e);
        alert("حدث خطأ أثناء الحذف: " + e.message);
        fetchEmployees(true);
    }
    document.getElementById('loader').classList.add('hidden');
}

function renderEmployeesTable(data) {
    const canManageEmp = canManageEmployees();
    const btnAddEmp = document.getElementById('btnAddEmployee');
    if (btnAddEmp) btnAddEmp.style.display = canManageEmp ? 'inline-block' : 'none';

    const thEmpActions = document.getElementById('thEmployeeActions');
    if (thEmpActions) thEmpActions.style.display = canManageEmp ? 'table-cell' : 'none';

    const thCheckbox = document.getElementById('thEmployeeCheckbox');
    if (thCheckbox) thCheckbox.style.display = canManageEmp ? 'table-cell' : 'none';

    const selectAllCheckbox = document.getElementById('selectAllEmployeesCheckbox');
    if (selectAllCheckbox) selectAllCheckbox.checked = false;
    updateSelectedEmployeesCount();

    const tbody = document.getElementById('employeesTableBody');
    tbody.innerHTML = '';

    // Hide full HR admins (role === 'hr') from hr_viewer accounts
    const baseList = canManageEmp ? data : data.filter(record => record.role !== 'hr');

    // One attendance scan per refresh, shared by counters, filtering and rows.
    const latestByEmployee = new Map();
    for (const record of allAttendanceData || []) {
        if (!record.checkIn) continue;
        const key = String(record.employeeId);
        const previous = latestByEmployee.get(key);
        if (!previous || record.checkIn > previous) latestByEmployee.set(key, record.checkIn);
    }
    const activity = new Map();
    // Calculate counts for the filter tabs
    let countAll = 0, countInactive = 0, countNever = 0, countLongInactive = 0, countActive = 0;
    baseList.forEach(record => {
        countAll++;
        const act = getEmployeeActivityStatus(latestByEmployee.get(String(record.id)));
        activity.set(record, act);
        if (act.isInactive) countInactive++;
        if (act.status === 'never') countNever++;
        if (act.status === 'long_inactive') countLongInactive++;
        if (act.status === 'active') countActive++;
    });

    if (document.getElementById('countEmpAll')) document.getElementById('countEmpAll').innerText = `(${countAll})`;
    if (document.getElementById('countEmpInactive')) document.getElementById('countEmpInactive').innerText = `(${countInactive})`;
    if (document.getElementById('countEmpNever')) document.getElementById('countEmpNever').innerText = `(${countNever})`;
    if (document.getElementById('countEmpLongInactive')) document.getElementById('countEmpLongInactive').innerText = `(${countLongInactive})`;
    if (document.getElementById('countEmpActive')) document.getElementById('countEmpActive').innerText = `(${countActive})`;

    // Filter display list
    const filteredData = baseList.filter(record => {
        const act = activity.get(record);
        if (currentEmployeeFilter === 'inactive' && !act.isInactive) return false;
        if (currentEmployeeFilter === 'never' && act.status !== 'never') return false;
        if (currentEmployeeFilter === 'long_inactive' && act.status !== 'long_inactive') return false;
        if (currentEmployeeFilter === 'active' && act.status !== 'active') return false;

        if (currentEmployeeSearchQuery) {
            const name = (record.name || '').toLowerCase();
            const email = (record.email || '').toLowerCase();
            const phone = (record.phone || '').toLowerCase();
            if (!name.includes(currentEmployeeSearchQuery) &&
                !email.includes(currentEmployeeSearchQuery) &&
                !phone.includes(currentEmployeeSearchQuery)) {
                return false;
            }
        }
        return true;
    });

    if (filteredData.length === 0) {
        const colSpanCount = canManageEmp ? 9 : 8;
        tbody.innerHTML = `
            <tr>
                <td colspan="${colSpanCount}" style="text-align:center; padding:30px; color:var(--text-muted); font-size:0.95rem;">
                    لا يوجد موظفون يطابقون خيارات الفرز الحالية.
                </td>
            </tr>
        `;
        return;
    }

    const fragment = document.createDocumentFragment();
    filteredData.forEach(record => {
        let roleText = 'موظف (Employee)';
        if (record.role === 'hr') roleText = 'إدارة HR (كاملة)';
        else if (record.role === 'hr_viewer') roleText = 'مسؤول HR (عرض واطلاع)';

        const act = activity.get(record);

        const row = document.createElement('tr');
        row.innerHTML = `
            ${canManageEmp ? `
            <td style="text-align: center; vertical-align: middle;">
                <input type="checkbox" class="emp-checkbox" value="${record.id}" data-name="${record.name}" onchange="updateSelectedEmployeesCount()">
            </td>` : ''}
            <td data-label="الاسم" style="font-weight: bold;">${record.name}</td>
            <td data-label="البريد">${record.email}</td>
            <td data-label="الهاتف" dir="ltr" style="text-align: right;">${record.phone || '-'}</td>
            <td data-label="المرتب">${record.salary ? parseFloat(record.salary).toFixed(0) + ' ج.م' : '-'}</td>
            <td data-label="الصلاحية">${roleText}</td>
            <td data-label="البصمة">${record.faceDescriptor ? '✅ مسجل' : '❌ لا يوجد'}</td>
            <td data-label="آخر حضور / النشاط">
                <span style="color:${act.color}; background:${act.bg}; padding: 4px 10px; border-radius: 6px; font-weight: bold; font-size: 0.8rem; display: inline-block;">
                    ${act.label}
                </span>
            </td>
            ${canManageEmp ? `
            <td data-label="الإجراءات" style="display:flex; gap:8px; justify-content:center; padding:10px;">
                <button class="btn-primary" style="padding:5px 12px; font-size:0.85rem; width:auto;" onclick="editEmployee('${record.id}')">تعديل ✏️</button>
                <button class="btn-danger" style="padding:5px 12px; font-size:0.85rem; width:auto; background:rgba(239,68,68,0.1); border:1px solid var(--danger); color:var(--danger);" onclick="deleteEntity('deleteEmployee', '${record.id}', '${record.name}')">حذف 🗑️</button>
            </td>` : ''}
        `;
        fragment.appendChild(row);
    });
    tbody.appendChild(fragment);
}

async function fetchSites(force = false) {
    if (!force && allSites.length) {
        renderSitesTable(allSites);
        return;
    }
    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(`${API_URL}?action=getSites`);
        const result = await res.json();
        if (result.success) {
            allSites = result.data;
            renderSitesTable(allSites);
        }
    } catch (e) { console.error("Fetch Sites Error:", e); }
    document.getElementById('loader').classList.add('hidden');
}

function renderSitesTable(data) {
    const canManageSites = canManageSitesAndRequests();
    const btnAddSite = document.getElementById('btnAddSite');
    if (btnAddSite) btnAddSite.style.display = canManageSites ? 'inline-block' : 'none';

    const thSiteActions = document.getElementById('thSiteActions');
    if (thSiteActions) thSiteActions.style.display = canManageSites ? 'table-cell' : 'none';

    const tbody = document.getElementById('sitesTableBody');
    tbody.innerHTML = '';
    data.forEach(record => {
        const isTemporary = Boolean(record.isTemporary);
        const siteName = isTemporary
            ? `${record.name} <small style="color:#f59e0b;">(مؤقت - اليوم فقط)</small>`
            : record.name;
        const actions = isTemporary
            ? '<span style="color:var(--text-muted);">-</span>'
            : `
                <button class="btn-primary" style="padding:5px 12px; font-size:0.85rem; width:auto;" onclick="editSite('${record.id}')">تعديل ✏️</button>
                <button class="btn-danger" style="padding:5px 12px; font-size:0.85rem; width:auto; background:rgba(239,68,68,0.1); border:1px solid var(--danger); color:var(--danger);" onclick="deleteEntity('deleteSite', '${record.id}', '${record.name}')">حذف 🗑️</button>
            `;
        const row = document.createElement('tr');
        row.innerHTML = `
            <td data-label="اسم الموقع">${siteName}</td>
            <td data-label="خط العرض">${record.latitude}</td>
            <td data-label="خط الطول">${record.longitude}</td>
            <td data-label="النطاق">${record.radius} متر</td>
            <td data-label="رابط الموقع">${record.mapLink ? `<a href="${record.mapLink}" target="_blank" style="color:var(--primary); text-decoration:underline;">فتح الرابط 📍</a>` : '-'}</td>
            ${canManageSites ? `
            <td data-label="الإجراءات" style="display:flex; gap:8px; justify-content:center; padding:10px;">
                ${actions}
            </td>` : ''}
        `;
        tbody.appendChild(row);
    });
}

async function editEmployee(id) {
    const emp = allEmployees.find(e => String(e.id) === String(id));
    if (!emp) return;
    document.getElementById('editEmpId').value = emp.id;
    document.getElementById('empModalTitle').innerText = 'تعديل بيانات موظف';
    document.getElementById('empName').value = emp.name;
    document.getElementById('empEmail').value = emp.email;
    document.getElementById('empPhone').value = emp.phone || '';
    document.getElementById('empPass').value = ''; // Don't show password for security
    document.getElementById('empPass').placeholder = 'اتركها فارغة للاحتفاظ بكلمة المرور الحالية';
    document.getElementById('empRole').value = emp.role;
    document.getElementById('empSalary').value = emp.salary || 0;
    document.getElementById('empTransportPrice').value = emp.transportPrice || 0;

    // Assigned sites - normalize to array for openEmployeeModal
    const assigned = Array.isArray(emp.assignedSites) ? emp.assignedSites : (emp.assignedSites ? String(emp.assignedSites).split(',').map(s => s.trim()).filter(Boolean) : []);
    document.getElementById('empSites').value = assigned.join(',');

    // Create a normalized emp object with array assignedSites for openEmployeeModal
    const normalizedEmp = {
        ...emp,
        assignedSites: assigned
    };

    await openEmployeeModal('edit', normalizedEmp);
}

function editSite(id) {
    const site = allSites.find(s => String(s.id) === String(id));
    if (!site) return;
    if (site.isTemporary) {
        alert('هذا موقع مؤقت (موافقة اليوم فقط) ولا يمكن تعديله من إدارة المواقع.');
        return;
    }
    document.getElementById('editSiteId').value = site.id;
    document.getElementById('siteModalTitle').innerText = 'تعديل بيانات الموقع';
    document.getElementById('siteName').value = site.name;
    document.getElementById('siteMapLink').value = site.mapLink || '';
    document.getElementById('siteLat').value = site.latitude;
    document.getElementById('siteLng').value = site.longitude;
    document.getElementById('siteRadius').value = site.radius;

    // Initialize currentSiteAllowances for this site
    currentSiteAllowances = [];
    const allowancesMap = {}; // price -> array of employeeIds
    allEmployees.forEach(emp => {
        const allowance = (emp.siteAllowances || []).find(a => String(a.siteId) === String(site.id));
        if (allowance) {
            const price = parseFloat(allowance.transportPrice);
            if (!allowancesMap[price]) {
                allowancesMap[price] = [];
            }
            allowancesMap[price].push(emp.id);
        }
    });
    Object.keys(allowancesMap).forEach(price => {
        currentSiteAllowances.push({
            tempId: 'tier_' + Math.random().toString(36).substr(2, 9),
            price: parseFloat(price),
            employeeIds: allowancesMap[price]
        });
    });

    openSiteModal();
}

function toggleAdvancedEmpOptions() {
    const el = document.getElementById('advancedEmpOptions');
    el.classList.toggle('hidden');
}

async function deleteEntity(action, id, name) {
    if (!confirm(`هل أنت متأكد من حذف "${name}"؟ لا يمكن التراجع عن هذا الإجراء.`)) return;

    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, { method: 'POST', body: JSON.stringify({ action, id }), headers: { 'Content-Type': 'text/plain' } });
        const result = await res.json();
        if (result.success) {
            if (action === 'deleteEmployee') fetchEmployees();
            else fetchSites();
        } else alert("خطأ في الحذف: " + result.message);
    } catch (e) { console.error(e); alert("خطأ في الاتصال"); }
    document.getElementById('loader').classList.add('hidden');
}

async function openEmployeeModal(mode = 'add', emp = null) {
    if (mode !== 'edit') {
        document.getElementById('editEmpId').value = '';
        document.getElementById('empModalTitle').innerText = 'إضافة موظف جديد';
        document.getElementById('empName').value = '';
        document.getElementById('empEmail').value = '';
        document.getElementById('empPhone').value = '';
        document.getElementById('empPass').value = '';
        document.getElementById('empPass').placeholder = 'اختياري: سيتم توليد كلمة مرور مؤقتة تلقائيًا';
        document.getElementById('empRole').value = 'employee';
        document.getElementById('empSalary').value = 0;
        document.getElementById('empTransportPrice').value = 0;
        document.getElementById('empSites').value = '';
        document.getElementById('advancedEmpOptions').classList.add('hidden');
    }

    const canManageEmp = canManageEmployees();
    const optHr = document.querySelector('#empRole option[value="hr"]');
    if (optHr) {
        optHr.style.display = canManageEmp ? 'block' : 'none';
        optHr.disabled = !canManageEmp;
    }

    // Render Sites List
    const container = document.getElementById('empSitesContainer');
    container.innerHTML = '<div style="color: var(--text-muted); font-size: 0.85rem; text-align: center;">جاري تحميل المواقع...</div>';

    if (!allSites.length) {
        await fetchSites();
    }

    container.innerHTML = '';
    allSites.filter(s => !s.isTemporary).forEach(site => {
        const isAssigned = emp && emp.assignedSites && emp.assignedSites.includes(String(site.id));
        const allowance = emp && emp.siteAllowances ? emp.siteAllowances.find(a => String(a.siteId) === String(site.id)) : null;
        const price = allowance ? allowance.transportPrice : (site.transportPrice || 0);

        const div = document.createElement('div');
        div.style.display = 'flex';
        div.style.alignItems = 'center';
        div.style.gap = '10px';
        div.style.marginBottom = '8px';
        div.style.padding = '5px';
        div.style.borderBottom = '1px solid rgba(255,255,255,0.05)';

        div.innerHTML = `
            <input type="checkbox" class="site-checkbox" value="${site.id}" ${isAssigned ? 'checked' : ''} style="width:18px; height:18px;">
            <span style="flex:1; font-size:0.9rem;">${site.name}</span>
            <div style="display:flex; align-items:center; gap:5px;">
                <input type="number" class="site-price-input" data-site-id="${site.id}" value="${price}" 
                    style="width:70px; padding:4px; border-radius:4px; background:rgba(0,0,0,0.3); border:1px solid var(--card-border); color:white; font-size:0.85rem;"
                    ${!isAssigned ? 'disabled' : ''}>
                <span style="font-size:0.75rem; color:var(--text-muted);">ج.م</span>
            </div>
        `;

        // Toggle price input based on checkbox
        const checkbox = div.querySelector('.site-checkbox');
        const priceInput = div.querySelector('.site-price-input');
        checkbox.addEventListener('change', () => {
            priceInput.disabled = !checkbox.checked;
        });

        container.appendChild(div);
    });

    if (!allSites.length) {
        container.innerHTML = '<div style="color: var(--danger); font-size: 0.85rem; text-align: center;">لم يتم العثور على مواقع.</div>';
    }

    document.getElementById('employeeModal').classList.remove('hidden');
}
function closeEmployeeModal() { document.getElementById('employeeModal').classList.add('hidden'); }

async function saveEmployee() {
    const editId = document.getElementById('editEmpId').value;
    const name = document.getElementById('empName').value.trim();
    const email = document.getElementById('empEmail').value.trim();
    const phone = document.getElementById('empPhone').value.trim();
    const pass = document.getElementById('empPass').value.trim();
    const role = document.getElementById('empRole').value;

    // Collect sites and allowances
    const selectedSites = [];
    const siteAllowances = [];

    document.querySelectorAll('#empSitesContainer > div').forEach(div => {
        const checkbox = div.querySelector('.site-checkbox');
        const priceInput = div.querySelector('.site-price-input');
        if (checkbox.checked) {
            const siteId = checkbox.value;
            const price = parseFloat(priceInput.value) || 0;
            selectedSites.push(siteId);
            siteAllowances.push({ siteId, transportPrice: price });
        }
    });

    if (!phone) return alert("أدخل رقم الهاتف");
    if (!name || !email) return alert("أكمل البيانات");

    const autoGeneratedPassword = (!editId && !pass)
        ? ('TMP' + Math.floor(100000 + Math.random() * 900000))
        : '';

    const payload = {
        action: editId ? 'updateEmployee' : 'saveEmployee',
        id: editId || ('EMP' + Math.floor(1000 + Math.random() * 9000)),
        name: name,
        email: email,
        password: pass || autoGeneratedPassword,
        phone: phone,
        role: role,
        assignedSites: selectedSites.join(','),
        siteAllowances: siteAllowances,
        salary: document.getElementById('empSalary').value || 0,
        transportPrice: document.getElementById('empTransportPrice').value || 0
    };

    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, { method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'text/plain' } });
        const result = await res.json();
        if (result.success) {
            if (autoGeneratedPassword) {
                alert(`تم إنشاء كلمة مرور مؤقتة تلقائيًا: ${autoGeneratedPassword}`);
            }
            closeEmployeeModal();
            fetchEmployees(true); // Force refresh to get updated siteAllowances
            // Refresh report if reports tab is active
            if (localStorage.getItem('hrActiveTab') === 'reports') {
                generateReport();
            }
        } else alert("خطأ في الحفظ: " + result.message);
    } catch (e) {
        console.error(e);
        alert("خطأ في الاتصال: " + e.message);
    }
    document.getElementById('loader').classList.add('hidden');
}

function openSiteModal() {
    document.getElementById('siteModal').classList.remove('hidden');
    renderSiteAllowancesTiers();
}
function closeSiteModal() {
    document.getElementById('siteModal').classList.add('hidden');
    currentSiteAllowances = [];
}

function showLoader() {
    const l = document.getElementById('loader');
    if (l) l.classList.remove('hidden');
}

function hideLoader() {
    const l = document.getElementById('loader');
    if (l) l.classList.add('hidden');
}

async function openManualAttendanceModal() {
    if (!allEmployees.length) {
        showLoader();
        await fetchEmployees();
        hideLoader();
    }
    if (!allSites.length) {
        showLoader();
        await fetchSites();
        hideLoader();
    }

    const attIdInput = document.getElementById('manualAttendanceId');
    if (attIdInput) attIdInput.value = '';

    const titleEl = document.getElementById('manualAttendanceModalTitle');
    if (titleEl) titleEl.innerText = '➕ تسجيل حضور يدوي';

    const empSelect = document.getElementById('manualEmpId');
    if (empSelect) {
        empSelect.innerHTML = '<option value="">-- اختر الموظف --</option>';
        allEmployees.forEach(emp => {
            const opt = document.createElement('option');
            opt.value = emp.id;
            opt.textContent = `${emp.name} (${emp.id})`;
            empSelect.appendChild(opt);
        });
    }

    const siteSelect = document.getElementById('manualSiteId');
    if (siteSelect) {
        siteSelect.innerHTML = '<option value="">-- اختر الموقع --</option>';
        allSites.forEach(site => {
            const opt = document.createElement('option');
            opt.value = site.id;
            opt.textContent = site.name;
            siteSelect.appendChild(opt);
        });
    }

    const filterDate = fieldValue('attendanceDateFilter');
    const todayStr = getLocalDateKey(new Date());
    const dateInput = document.getElementById('manualDate');
    if (dateInput) dateInput.value = filterDate || todayStr;

    const checkInInput = document.getElementById('manualCheckIn');
    if (checkInInput) checkInInput.value = '09:00';

    const checkOutInput = document.getElementById('manualCheckOut');
    if (checkOutInput) checkOutInput.value = '';

    const modal = document.getElementById('manualAttendanceModal');
    if (modal) modal.classList.remove('hidden');
}

async function editAttendanceRecord(attendanceId) {
    let record = allAttendanceData.find(r => String(r.id) === String(attendanceId));
    if (!record) {
        showLoader();
        await fetchAttendance(true);
        hideLoader();
        record = allAttendanceData.find(r => String(r.id) === String(attendanceId));
    }
    if (!record) {
        alert("لم يتم العثور على سجل الحضور");
        return;
    }

    if (!allEmployees.length) {
        showLoader();
        await fetchEmployees();
        hideLoader();
    }
    if (!allSites.length) {
        showLoader();
        await fetchSites();
        hideLoader();
    }

    const attIdInput = document.getElementById('manualAttendanceId');
    if (attIdInput) attIdInput.value = record.id;

    const titleEl = document.getElementById('manualAttendanceModalTitle');
    if (titleEl) titleEl.innerText = '✏️ تعديل سجل الحضور والانصراف والموقع';

    const empSelect = document.getElementById('manualEmpId');
    if (empSelect) {
        empSelect.innerHTML = '<option value="">-- اختر الموظف --</option>';
        allEmployees.forEach(emp => {
            const opt = document.createElement('option');
            opt.value = emp.id;
            opt.textContent = `${emp.name} (${emp.id})`;
            if (String(emp.id) === String(record.employeeId)) opt.selected = true;
            empSelect.appendChild(opt);
        });
    }

    const siteSelect = document.getElementById('manualSiteId');
    if (siteSelect) {
        siteSelect.innerHTML = '<option value="">-- اختر الموقع --</option>';
        allSites.forEach(site => {
            const opt = document.createElement('option');
            opt.value = site.id;
            opt.textContent = site.name;
            if (String(site.id) === String(record.siteId)) opt.selected = true;
            siteSelect.appendChild(opt);
        });
    }

    const parseTimeFromISO = (isoStr) => {
        if (!isoStr) return '';
        const match = String(isoStr).match(/T(\d{2}:\d{2})/);
        if (match) return match[1];
        try {
            const d = new Date(isoStr);
            const hr = String(d.getHours()).padStart(2, '0');
            const min = String(d.getMinutes()).padStart(2, '0');
            return `${hr}:${min}`;
        } catch (e) { return ''; }
    };

    const dateInput = document.getElementById('manualDate');
    if (dateInput && record.checkIn) {
        dateInput.value = String(record.checkIn).slice(0, 10);
    }

    const checkInInput = document.getElementById('manualCheckIn');
    if (checkInInput && record.checkIn) {
        checkInInput.value = parseTimeFromISO(record.checkIn) || '09:00';
    }

    const checkOutInput = document.getElementById('manualCheckOut');
    if (checkOutInput) {
        checkOutInput.value = parseTimeFromISO(record.checkOut);
    }

    const modal = document.getElementById('manualAttendanceModal');
    if (modal) modal.classList.remove('hidden');
}

function closeManualAttendanceModal() {
    const modal = document.getElementById('manualAttendanceModal');
    if (modal) modal.classList.add('hidden');
}

async function submitManualAttendance() {
    const attendanceId = fieldValue('manualAttendanceId');
    const employeeId = fieldValue('manualEmpId');
    const siteId = fieldValue('manualSiteId');
    const date = fieldValue('manualDate');
    const checkInTime = fieldValue('manualCheckIn');
    const checkOutTime = fieldValue('manualCheckOut');

    if (!employeeId || !date || !checkInTime) {
        alert('يرجى ملء كافة الحقول المطلوبة: الموظف والتاريخ ووقت الحضور');
        return;
    }

    const action = attendanceId ? 'adminUpdateAttendance' : 'adminAddAttendance';

    showLoader();
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action,
                attendanceId,
                employeeId,
                siteId,
                date,
                checkInTime,
                checkOutTime
            })
        });

        const result = await res.json();
        hideLoader();

        if (result.success) {
            alert(result.message || 'تم حفظ سجل الحضور بنجاح');
            closeManualAttendanceModal();
            refreshData(true);
        } else {
            alert(result.message || 'فشل حفظ سجل الحضور');
        }
    } catch (err) {
        hideLoader();
        console.error("submitManualAttendance error:", err);
        alert('حدث خطأ في الاتصال بالخادم');
    }
}

function addSiteOpenModal() {
    document.getElementById('editSiteId').value = '';
    document.getElementById('siteModalTitle').innerText = 'إضافة موقع عمل جديد';
    document.getElementById('siteName').value = '';
    document.getElementById('siteMapLink').value = '';
    document.getElementById('siteLat').value = '';
    document.getElementById('siteLng').value = '';
    document.getElementById('siteRadius').value = '20';
    currentSiteAllowances = [];
    openSiteModal();
}

function addSiteAllowanceTier() {
    currentSiteAllowances.push({
        tempId: 'tier_' + Math.random().toString(36).substr(2, 9),
        price: 0,
        employeeIds: []
    });
    renderSiteAllowancesTiers();
}

function renderSiteAllowancesTiers() {
    const container = document.getElementById('siteAllowancesContainer');
    if (!container) return;
    container.innerHTML = '';

    if (currentSiteAllowances.length === 0) {
        container.innerHTML = `
            <div style="text-align: center; color: var(--text-muted); padding: 15px 10px; font-size: 0.85rem;">
                لا توجد بدلات مخصصة مضافة لهذا الموقع بعد.
            </div>
        `;
        return;
    }

    currentSiteAllowances.forEach((tier, index) => {
        const tierEl = document.createElement('div');
        tierEl.style.cssText = 'background: rgba(255, 255, 255, 0.02); border: 1px solid rgba(255, 255, 255, 0.05); padding: 12px; border-radius: 10px; display: flex; flex-direction: column; gap: 10px;';

        const headerRow = document.createElement('div');
        headerRow.style.cssText = 'display: flex; justify-content: space-between; align-items: center; gap: 10px;';

        const inputGroup = document.createElement('div');
        inputGroup.style.cssText = 'display: flex; align-items: center; gap: 8px;';

        const priceInput = document.createElement('input');
        priceInput.type = 'number';
        priceInput.value = tier.price;
        priceInput.style.cssText = 'width: 80px; padding: 4px 8px; background: rgba(0,0,0,0.3); border: 1px solid var(--card-border); color: #fff; border-radius: 6px; text-align: center;';
        priceInput.onchange = (e) => {
            const val = parseFloat(e.target.value) || 0;
            tier.price = val;
        };

        const priceLabel = document.createElement('span');
        priceLabel.innerText = 'ج.م بدل انتقال لـ:';
        priceLabel.style.cssText = 'color: #cbd5e1; font-size: 0.85rem; font-weight: bold;';

        inputGroup.appendChild(priceInput);
        inputGroup.appendChild(priceLabel);

        const deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.innerText = '🗑️';
        deleteBtn.style.cssText = 'background: transparent; border: none; cursor: pointer; font-size: 1.1rem;';
        deleteBtn.onclick = () => {
            currentSiteAllowances.splice(index, 1);
            renderSiteAllowancesTiers();
        };

        headerRow.appendChild(inputGroup);
        headerRow.appendChild(deleteBtn);

        const badgesContainer = document.createElement('div');
        badgesContainer.style.cssText = 'display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px;';

        allEmployees.forEach(emp => {
            const isSelected = tier.employeeIds.includes(emp.id);
            const badge = document.createElement('span');
            badge.innerText = emp.name;

            if (isSelected) {
                badge.style.cssText = 'background: rgba(16, 185, 129, 0.12); border: 1px solid rgba(16, 185, 129, 0.35); color: #10b981; cursor: pointer; padding: 4px 10px; border-radius: 20px; font-size: 0.75rem; font-weight: bold; transition: all 0.2s;';
            } else {
                badge.style.cssText = 'background: rgba(255, 255, 255, 0.03); border: 1px solid rgba(255, 255, 255, 0.08); color: var(--text-muted); cursor: pointer; padding: 4px 10px; border-radius: 20px; font-size: 0.75rem; transition: all 0.2s;';
            }

            badge.onclick = () => {
                if (isSelected) {
                    tier.employeeIds = tier.employeeIds.filter(id => id !== emp.id);
                } else {
                    currentSiteAllowances.forEach(t => {
                        t.employeeIds = t.employeeIds.filter(id => id !== emp.id);
                    });
                    tier.employeeIds.push(emp.id);
                }
                renderSiteAllowancesTiers();
            };

            badgesContainer.appendChild(badge);
        });

        tierEl.appendChild(headerRow);
        tierEl.appendChild(badgesContainer);
        container.appendChild(tierEl);
    });
}

function parseMapLink() {
    if (parseMapLinkTimer) clearTimeout(parseMapLinkTimer);
    parseMapLinkTimer = setTimeout(runParseMapLink, 300);
}

async function runParseMapLink() {
    const link = document.getElementById('siteMapLink').value.trim();
    const latInput = document.getElementById('siteLat');
    const lngInput = document.getElementById('siteLng');

    if (!link) {
        latInput.placeholder = 'تلقائي عبر الرابط';
        lngInput.placeholder = 'تلقائي عبر الرابط';
        return;
    }

    const currentRequestId = ++parseMapLinkRequestId;
    latInput.value = '';
    lngInput.value = '';
    latInput.placeholder = 'جاري استخراج البيانات...';
    lngInput.placeholder = 'جاري استخراج البيانات...';

    let extracted = extractLatLngFromUrl(link);
    const shouldAskBackend = link.includes('maps.app.goo.gl') || link.includes('goo.gl') || link.includes('google.com/maps');

    if (!extracted && shouldAskBackend) {
        try {
            const res = await fetch(API_URL, {
                method: 'POST', body: JSON.stringify({ action: 'resolveMapLink', link: link }), headers: { 'Content-Type': 'text/plain' }
            });
            const result = await res.json();
            if (currentRequestId !== parseMapLinkRequestId) return;

            if (result.success) {
                if (result.lat && result.lng) {
                    extracted = { lat: String(result.lat), lng: String(result.lng) };
                } else if (result.url) {
                    extracted = extractLatLngFromUrl(result.url);
                }
            } else {
                throw new Error('Backend Error: ' + result.message);
            }
        } catch (e) {
            console.error('Failed to resolve link', e);
        }
    }

    if (currentRequestId !== parseMapLinkRequestId) return;

    if (extracted) {
        latInput.value = extracted.lat;
        lngInput.value = extracted.lng;
        latInput.placeholder = 'تلقائي عبر الرابط';
        lngInput.placeholder = 'تلقائي عبر الرابط';
        return;
    }

    latInput.placeholder = 'فشل الاستخراج (انسخ الأرقام يدوياً)';
    lngInput.placeholder = 'فشل الاستخراج (انسخ الأرقام يدوياً)';
}

function extractLatLngFromUrl(url) {
    if (!url) return null;

    const candidates = [String(url)];
    try {
        const decoded = decodeURIComponent(String(url));
        if (decoded !== url) candidates.push(decoded);
        const decodedTwice = decodeURIComponent(decoded);
        if (decodedTwice !== decoded && decodedTwice !== url) candidates.push(decodedTwice);
    } catch (e) { }

    const patterns = [
        /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
        /[?&]q=(-?\d+(?:\.\d+)?)(?:%2C|,)(-?\d+(?:\.\d+)?)/i,
        /[?&]query=(-?\d+(?:\.\d+)?)(?:%2C|,)(-?\d+(?:\.\d+)?)/i,
        /center=(-?\d+(?:\.\d+)?)(?:%2C|,)(-?\d+(?:\.\d+)?)/i,
        /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
        /place\/[^\/]+\/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i
    ];

    for (const candidate of candidates) {
        for (const pattern of patterns) {
            const match = candidate.match(pattern);
            if (!match) continue;
            const lat = parseFloat(match[1]);
            const lng = parseFloat(match[2]);
            if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
                return { lat: String(lat), lng: String(lng) };
            }
        }
    }

    return null;
}
async function saveSite() {
    const editId = document.getElementById('editSiteId').value;
    const name = document.getElementById('siteName').value.trim();
    const lat = document.getElementById('siteLat').value.trim();
    const lng = document.getElementById('siteLng').value.trim();
    const radius = document.getElementById('siteRadius').value.trim();

    if (!name || !lat || !lng || !radius) return alert("الرجاء إكمال كافة البيانات");

    const siteId = editId || Math.floor(10000 + Math.random() * 90000);
    const allowancesToSave = [];
    currentSiteAllowances.forEach(tier => {
        const price = parseFloat(tier.price) || 0;
        tier.employeeIds.forEach(empId => {
            allowancesToSave.push({
                employeeId: empId,
                siteId: String(siteId),
                transportPrice: price
            });
        });
    });

    const payload = {
        action: editId ? 'updateSite' : 'saveSite',
        id: siteId,
        name: name, latitude: lat, longitude: lng, radius: radius,
        mapLink: document.getElementById('siteMapLink').value.trim(),
        siteAllowances: allowancesToSave
    };

    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, { method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'text/plain' } });
        const result = await res.json();
        if (result.success) {
            closeSiteModal();
            fetchSites();
            fetchEmployees(true);
            // Clear inputs
            document.getElementById('siteName').value = '';
            document.getElementById('siteMapLink').value = '';
            document.getElementById('siteLat').value = '';
            document.getElementById('siteLng').value = '';
            document.getElementById('siteRadius').value = '20';
        } else { alert("خطأ في الحفظ: " + (result.message || '')); }
    } catch (e) { console.error(e); alert("خطأ في الاتصال: " + e.message); }
    document.getElementById('loader').classList.add('hidden');
}

// Sidebar Toggle Logic
function toggleSidebar() {
    const sidebar = document.querySelector('.sidebar');
    const overlay = document.getElementById('sidebarOverlay');
    sidebar.classList.toggle('active');
    overlay.classList.toggle('show');
}

async function fetchSettings(force = false) {
    if (!force && Object.keys(appSettings).length) {
        renderSettings(appSettings);
        return;
    }
    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(`${API_URL}?action=getSettings`);
        const result = await res.json();
        if (result.success) {
            appSettings = result.data;
            renderSettings(appSettings);
        }
    } catch (e) { console.error("Fetch Settings error", e); }
    document.getElementById('loader').classList.add('hidden');
}

function renderSettings(data) {
    // Ensure time values are in HH:mm format for input[type="time"]
    let start = data.workStartTime || "09:00";
    let end = data.workEndTime || "17:00";

    // Basic normalization just in case
    if (start.match(/^\d:\d\d$/)) start = "0" + start;
    if (end.match(/^\d:\d\d$/)) end = "0" + end;

    document.getElementById('setWorkStartTime').value = start;
    document.getElementById('setWorkEndTime').value = end;

    // Email Dashboard settings
    document.getElementById('setEmailDashboardEmails').value = data.emailDashboardEmails || "";
    document.getElementById('setEmailDashboardTime').value = data.emailDashboardTime || "17:00";
    document.getElementById('setEmailDashboardEnabled').checked = data.emailDashboardEnabled === "true";

    // Notification settings
    document.getElementById('setNotificationEmails').value = data.notificationEmails || "";
    document.getElementById('setRequestNotificationsEnabled').checked = data.requestNotificationsEnabled === "true";

    // Weekend days (default: Friday=5, Saturday=6)
    const weekendDays = data.weekendDays || "5,6";
    const weekendArray = weekendDays.split(',').map(d => parseInt(d.trim()));
    document.getElementById('weekendFri').checked = weekendArray.includes(5);
    document.getElementById('weekendSat').checked = weekendArray.includes(6);
    document.getElementById('weekendSun').checked = weekendArray.includes(0);
    document.getElementById('weekendMon').checked = weekendArray.includes(1);
    document.getElementById('weekendTue').checked = weekendArray.includes(2);
    document.getElementById('weekendWed').checked = weekendArray.includes(3);
    document.getElementById('weekendThu').checked = weekendArray.includes(4);
}

function getWeekendDaysFromUI() {
    const days = [];
    if (document.getElementById('weekendFri').checked) days.push(5);
    if (document.getElementById('weekendSat').checked) days.push(6);
    if (document.getElementById('weekendSun').checked) days.push(0);
    if (document.getElementById('weekendMon').checked) days.push(1);
    if (document.getElementById('weekendTue').checked) days.push(2);
    if (document.getElementById('weekendWed').checked) days.push(3);
    if (document.getElementById('weekendThu').checked) days.push(4);
    return days.join(',');
}

async function saveSettings() {
    const workStartTime = document.getElementById('setWorkStartTime').value;
    const workEndTime = document.getElementById('setWorkEndTime').value;
    const emailDashboardEmails = document.getElementById('setEmailDashboardEmails').value;
    const emailDashboardTime = document.getElementById('setEmailDashboardTime').value;
    const emailDashboardEnabled = document.getElementById('setEmailDashboardEnabled').checked;
    const notificationEmails = document.getElementById('setNotificationEmails').value;
    const requestNotificationsEnabled = document.getElementById('setRequestNotificationsEnabled').checked;
    const weekendDays = getWeekendDaysFromUI();

    document.getElementById('loader').classList.remove('hidden');
    try {
        const payload = {
            action: 'updateSettings',
            settings: {
                workStartTime: workStartTime,
                workEndTime: workEndTime,
                emailDashboardEmails: emailDashboardEmails,
                emailDashboardTime: emailDashboardTime,
                emailDashboardEnabled: emailDashboardEnabled ? "true" : "false",
                notificationEmails: notificationEmails,
                requestNotificationsEnabled: requestNotificationsEnabled ? "true" : "false",
                weekendDays: weekendDays
            }
        };

        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify(payload),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();

        if (result.success) {
            appSettings.workStartTime = workStartTime;
            appSettings.workEndTime = workEndTime;
            appSettings.weekendDays = weekendDays;
            alert("✅ تم حفظ الإعدادات بنجاح");
        } else {
            alert("❌ خطأ: " + result.message);
        }
    } catch (e) {
        console.error("Save settings error", e);
        alert("حدث خطأ في الاتصال");
    }
    document.getElementById('loader').classList.add('hidden');
}

async function triggerSmartSync() {
    const syncBtn = document.getElementById('btnSyncDB');
    const loader = document.getElementById('loader');

    if (!syncBtn) return;

    const originalText = syncBtn.innerText;
    syncBtn.disabled = true;
    syncBtn.innerText = "Syncing...";
    if (loader) loader.classList.remove('hidden');

    try {
        const res = await fetch('/api/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });

        let result = {};
        try {
            result = await res.json();
        } catch (_) {
            result = {};
        }

        if (!res.ok || !result.success) {
            throw new Error(result.message || "Smart sync failed");
        }

        const stats = result.stats || {};
        const issues = Array.isArray(result.issues) ? result.issues : [];
        const warningPreview = issues.slice(0, 3);
        alert(
            `Smart sync completed.\n` +
            `Employees added: ${stats.employeesAdded || 0} | skipped: ${stats.employeesSkipped || 0}\n` +
            `Sites added: ${stats.sitesAdded || 0} | skipped: ${stats.sitesSkipped || 0}\n` +
            `Attendance added: ${stats.attendanceAdded || 0} | updated: ${stats.attendanceUpdated || 0} | skipped: ${stats.attendanceSkipped || 0}\n` +
            `Warnings: ${issues.length}` +
            (warningPreview.length ? `\n${warningPreview.map((item, idx) => `${idx + 1}. ${item}`).join('\n')}` : '')
        );

        await initDashboard(true);
    } catch (e) {
        console.error("Smart sync error:", e);
        alert("Smart sync failed: " + (e.message || "Unexpected error"));
    } finally {
        syncBtn.disabled = false;
        syncBtn.innerText = originalText;
        if (loader) loader.classList.add('hidden');
    }
}

// ====== BACKUP & DATA RECOVERY MODULE ====== //

async function loadBackupStatus() {
    const badge = document.getElementById('backupSyncBadge');
    const sbCountEl = document.getElementById('backupSbEmpCount');
    const gsCountEl = document.getElementById('backupGsEmpCount');
    const statusEl = document.getElementById('backupGsStatus');
    const textEl = document.getElementById('backupStatusText');

    if (!badge || !sbCountEl) return;

    badge.innerText = "جاري الفحص...";
    badge.style.background = "rgba(59, 130, 246, 0.15)";
    badge.style.color = "#60a5fa";
    badge.style.borderColor = "rgba(59, 130, 246, 0.3)";

    try {
        const res = await fetch(`${API_URL}?action=getBackupStatus`);
        const json = await res.json();

        if (json.success) {
            sbCountEl.innerText = json.supabase && json.supabase.employees != null ? json.supabase.employees : "-";
            gsCountEl.innerText = json.googleSheets && json.googleSheets.employees != null ? json.googleSheets.employees : "-";
            
            if (json.googleSheets && json.googleSheets.online) {
                statusEl.innerText = "متصل 🟢";
                statusEl.style.color = "#10b981";
            } else {
                statusEl.innerText = "غير متاح 🔴";
                statusEl.style.color = "#ef4444";
            }

            if (json.isSynced) {
                badge.innerText = "متطابق 100% ✅";
                badge.style.background = "rgba(16, 185, 129, 0.15)";
                badge.style.color = "#34d399";
                badge.style.borderColor = "rgba(16, 185, 129, 0.3)";
                textEl.innerText = "النسخة الاحتياطية على Google Sheets مطابقة تماماً لقاعدة بيانات Supabase الحية.";
                textEl.style.color = "#34d399";
            } else {
                badge.innerText = "يحتاج مزامنة ⚠️";
                badge.style.background = "rgba(245, 158, 11, 0.15)";
                badge.style.color = "#fbbf24";
                badge.style.borderColor = "rgba(245, 158, 11, 0.3)";
                textEl.innerText = json.message || "يوجد تباين بين السجلات، يرجى الضغط على زر المزامنة الآن.";
                textEl.style.color = "#fbbf24";
            }
        }
    } catch (e) {
        console.error("Backup status check error:", e);
        badge.innerText = "خطأ في الاتصال ❌";
        badge.style.color = "#ef4444";
        textEl.innerText = "تعذر التحقق من حالة النسخ الاحتياطي: " + e.message;
    }
}

async function triggerManualBackup() {
    const btn = document.getElementById('btnTriggerBackup');
    const loader = document.getElementById('loader');
    if (!confirm("هل تريد مزامنة وتحديث كافة بيانات الموظفين والمواقع والإعدادات إلى Google Sheets الآن؟")) return;

    if (btn) {
        btn.disabled = true;
        btn.innerText = "جاري المزامنة... ⏳";
    }
    if (loader) loader.classList.remove('hidden');

    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({ action: 'triggerFullBackup' }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();

        if (result.success) {
            alert("✅ " + (result.message || "تمت المزامنة بنجاح"));
            await loadBackupStatus();
        } else {
            alert("❌ فشلت المزامنة: " + (result.message || "خطأ غير معروف"));
        }
    } catch (e) {
        console.error("Trigger backup error:", e);
        alert("حدث خطأ أثناء المزامنة: " + (e.message || "خطأ اتصال"));
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerText = "⚡ مزامنة وتحديث Google Sheets الآن";
        }
        if (loader) loader.classList.add('hidden');
    }
}

async function downloadFullBackupJson() {
    const loader = document.getElementById('loader');
    if (loader) loader.classList.remove('hidden');

    try {
        const res = await fetch(`${API_URL}?action=exportFullBackup`);
        const result = await res.json();

        if (!result.success || !result.data) {
            throw new Error(result.message || "فشل تصدير البيانات");
        }

        const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(result, null, 2));
        const downloadAnchor = document.createElement('a');
        const dateStr = new Date().toISOString().slice(0, 10);
        downloadAnchor.setAttribute("href", dataStr);
        downloadAnchor.setAttribute("download", `HR_Full_Backup_${dateStr}.json`);
        document.body.appendChild(downloadAnchor);
        downloadAnchor.click();
        downloadAnchor.remove();

        alert(`✅ تم تحميل ملف النسخة الاحتياطية بنجاح!\nعدد الموظفين: ${(result.counts || {}).employees || 0}\nعدد المواقع: ${(result.counts || {}).sites || 0}\nسجلات الحضور: ${(result.counts || {}).attendance || 0}`);
    } catch (e) {
        console.error("Export backup error:", e);
        alert("تعذر تنزيل النسخة الاحتياطية: " + e.message);
    } finally {
        if (loader) loader.classList.add('hidden');
    }
}

async function setupTriggers() {
    if (!confirm("سيتم الآن تفعيل مواعيد إرسال التقارير التلقائية. هل أنت متأكد؟")) return;
    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({ action: 'createTriggers' }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();
        alert(result.success ? "✅ تم تفعيل المواعيد بنجاح" : "❌ فشل التفعيل");
    } catch (e) { alert("خطأ في الاتصال"); }
    document.getElementById('loader').classList.add('hidden');
}

// ------ OFFICIAL HOLIDAYS LOGIC ------ //
async function fetchOfficialHolidays(force = false) {
    if (!force && allOfficialHolidays.length) {
        renderOfficialHolidaysTable(allOfficialHolidays);
        return;
    }
    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(`${API_URL}?action=getOfficialHolidays`);
        const result = await res.json();
        if (result.success) {
            allOfficialHolidays = result.data || [];
            renderOfficialHolidaysTable(allOfficialHolidays);
        }
    } catch (e) {
        console.error("Fetch Official Holidays Error:", e);
    }
    document.getElementById('loader').classList.add('hidden');
}

function renderOfficialHolidaysTable(data) {
    const tbody = document.getElementById('officialHolidaysTableBody');
    tbody.innerHTML = '';

    if (data.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="4" style="text-align:center; color:var(--text-muted);">لا توجد إجازات رسمية مسجلة</td>
            </tr>
        `;
        return;
    }

    // Sort by date (newest first)
    const sorted = [...data].sort((a, b) => new Date(b.holidayDate) - new Date(a.holidayDate));

    const dayNames = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

    sorted.forEach(holiday => {
        const dateStr = formatCairoDate(holiday.holidayDate);
        const dayName = dayNames[new Date(holiday.holidayDate).getDay()] || '-';

        const row = document.createElement('tr');
        row.innerHTML = `
            <td data-label="التاريخ" dir="ltr">${dateStr}</td>
            <td data-label="اليوم">${dayName}</td>
            <td data-label="اسم الإجازة">${holiday.holidayName}</td>
            <td data-label="الإجراءات">
                <button class="btn-danger" style="padding:5px 12px; font-size:0.85rem; width:auto; background:rgba(239,68,68,0.1); border:1px solid var(--danger); color:var(--danger);" 
                    onclick="deleteOfficialHoliday('${holiday.id}', '${holiday.holidayName}')">حذف 🗑️</button>
            </td>
        `;
        tbody.appendChild(row);
    });
}

async function addOfficialHoliday() {
    const dateInput = document.getElementById('holidayDate');
    const nameInput = document.getElementById('holidayName');

    const holidayDate = dateInput.value;
    const holidayName = nameInput.value.trim();

    if (!holidayDate || !holidayName) {
        alert('يرجى إدخال تاريخ واسم الإجازة');
        return;
    }

    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({
                action: 'addOfficialHoliday',
                holidayDate: holidayDate,
                holidayName: holidayName
            }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();

        if (result.success) {
            alert('✅ ' + result.message);
            dateInput.value = '';
            nameInput.value = '';
            await fetchOfficialHolidays(true);
            // Refresh dashboard data to update allOfficialHolidays
            await initDashboard(true);
            // Regenerate reports if tabs are active
            if (localStorage.getItem('hrActiveTab') === 'reports') {
                generateReport();
            }
            if (localStorage.getItem('hrActiveTab') === 'employeeDetails') {
                await generateEmployeeDetailedReport();
            }
        } else {
            alert('❌ ' + result.message);
        }
    } catch (e) {
        console.error(e);
        alert('حدث خطأ في الاتصال');
    }
    document.getElementById('loader').classList.add('hidden');
}

async function deleteOfficialHoliday(id, name) {
    if (!confirm(`هل أنت متأكد من حذف إجازة "${name}"؟`)) return;

    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({
                action: 'deleteOfficialHoliday',
                id: id
            }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();

        if (result.success) {
            alert('✅ ' + result.message);
            await fetchOfficialHolidays(true);
            // Refresh dashboard data to update allOfficialHolidays
            await initDashboard(true);
            // Regenerate reports if tabs are active
            if (localStorage.getItem('hrActiveTab') === 'reports') {
                generateReport();
            }
            if (localStorage.getItem('hrActiveTab') === 'employeeDetails') {
                await generateEmployeeDetailedReport();
            }
        } else {
            alert('❌ ' + result.message);
        }
    } catch (e) {
        console.error(e);
        alert('حدث خطأ في الاتصال');
    }
    document.getElementById('loader').classList.add('hidden');
}

// ------ SITE REQUESTS LOGIC ------ //
async function fetchSiteRequests(force = false) {
    if (!force && allSiteRequests.length) {
        renderSiteRequestsTable(allSiteRequests);
        return;
    }
    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(`${API_URL}?action=getSiteRequests`);
        const result = await res.json();
        if (result.success) {
            allSiteRequests = result.data;
            renderSiteRequestsTable(allSiteRequests);
        }
    } catch (e) { console.error("Fetch Site Requests error:", e); }
    document.getElementById('loader').classList.add('hidden');
}

function renderSiteRequestsTable(data) {
    const tbody = document.getElementById('siteRequestsTableBody');
    tbody.innerHTML = '';

    const html = [];
    [...data].reverse().forEach(req => {
        let statusText = 'قيد الانتظار';
        let statusColor = 'var(--warning)';

        if (req.status === 'approved') {
            statusText = 'تمت الموافقة (دائم)';
            statusColor = 'var(--secondary)';
        } else if (req.status === 'approved_today') {
            statusText = req.isActiveToday ? 'موافقة اليوم فقط (نشط)' : 'موافقة اليوم فقط (انتهت)';
            statusColor = req.isActiveToday ? '#22c55e' : 'var(--text-muted)';
        } else if (req.status === 'rejected') {
            statusText = 'مرفوض';
            statusColor = 'var(--danger)';
        }

        let statusHtml = `<span style="color:${statusColor}">${statusText}</span>`;
        if (req.status !== 'pending' && req.autoMeta) {
            statusHtml += `<br><small style="color:var(--text-muted); font-size:0.8rem;">بواسطة: ${req.autoMeta}</small>`;
        }

        const canOverrideAutoApprovedToday = req.status === 'approved_today' && req.isAutoApproved && req.isActiveToday;
        const canManageRequest = req.status === 'pending' || canOverrideAutoApprovedToday;
        const actions = canManageRequest ? `
            <div style="display:flex; gap:8px;">
                <button class="btn-primary" style="padding:5px 12px; font-size:0.85rem; width:auto; background:var(--secondary);" onclick="approveRequest('${req.id}', '${req.suggestedName}')">موافقة ✓</button>
                <button class="btn-danger" style="padding:5px 12px; font-size:0.85rem; width:auto;" onclick="rejectRequest('${req.id}')">رفض ✕</button>
            </div>
        ` : '-';

        const mapLinkHtml = req.mapLink
            ? `<a href="${req.mapLink}" target="_blank" style="color:var(--primary); text-decoration:underline;">فتح الرابط 📍</a>`
            : 'لا يوجد';
        const noteText = (req.note || '').trim() || '-';
        const receiptHtml = req.receiptUrl
            ? `<a href="${req.receiptUrl}" target="_blank" style="color:var(--secondary); text-decoration:underline;">${req.receiptName || 'عرض المرفق'}</a>`
            : '-';

        const createdStr = req.timestamp ? formatCairoDate(req.timestamp) + ' ' + formatCairoTime(req.timestamp) : (req.timestamp || '-');
        const approvedStr = req.approvedAt ? formatCairoDate(req.approvedAt) + ' ' + formatCairoTime(req.approvedAt) : '';
        const dateStr = approvedStr ? `${createdStr}<br><small style="color:var(--text-muted);">اعتماد: ${approvedStr}</small>` : createdStr;

        html.push(`
            <tr>
                <td data-label="الموظف">${req.employeeName}</td>
                <td data-label="اسم الموقع المقترح">${req.suggestedName}</td>
                <td data-label="رابط الخريطة">${mapLinkHtml}</td>
                <td data-label="ملاحظة الانتقالات">${noteText}</td>
                <td data-label="مرفق">${receiptHtml}</td>
                <td data-label="الإحداثيات" dir="ltr">${req.latitude}, ${req.longitude}</td>
                <td data-label="التاريخ">${dateStr}</td>
                <td data-label="الحالة">${statusHtml}</td>
                <td data-label="الإجراءات">${actions}</td>
            </tr>
        `);
    });
    tbody.innerHTML = html.join('');
}
async function approveRequest(id, suggestedName) {
    const matchedRequest = allSiteRequests.find(req => String(req.id) === String(id));
    const currentTransportPrice = matchedRequest ? parseFloat(matchedRequest.transportPrice) : NaN;
    const currentRadius = matchedRequest ? parseFloat(matchedRequest.tempRadius) : NaN;

    document.getElementById('approveReqId').value = id;
    document.getElementById('approveSiteName').value = suggestedName;
    document.getElementById('approveTransportPrice').value = Number.isFinite(currentTransportPrice) ? currentTransportPrice : 0;
    document.getElementById('approveRadius').value = Number.isFinite(currentRadius) ? currentRadius : 100;
    document.getElementById('approveRequestModal').classList.remove('hidden');
}

function closeApproveModal() {
    document.getElementById('approveRequestModal').classList.add('hidden');
}

async function confirmApproval(mode) {
    const id = document.getElementById('approveReqId').value;
    const name = document.getElementById('approveSiteName').value;
    const transportPrice = document.getElementById('approveTransportPrice').value;
    const radius = document.getElementById('approveRadius').value;

    const matchedRequest = allSiteRequests.find(req => String(req.id) === String(id));
    const mapLink = matchedRequest ? matchedRequest.mapLink : '';

    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({
                action: 'approveSiteRequest',
                id: id,
                name: name,
                transportPrice: transportPrice,
                radius: radius,
                mode: mode,
                mapLink: mapLink,
                approvedBy: hrSession ? hrSession.name : 'HR Admin'
            }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();
        if (result.success) {
            alert(result.message);
            closeApproveModal();
            await Promise.all([fetchSiteRequests(true), fetchSites(true)]);
        } else alert("خطأ: " + result.message);
    } catch (e) { console.error(e); alert("خطأ في الاتصال"); }
    document.getElementById('loader').classList.add('hidden');
}

async function rejectRequest(id) {
    if (!confirm("هل أنت متأكد من رفض هذا الموقع؟")) return;

    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({
                action: 'rejectSiteRequest',
                id: id,
                approvedBy: hrSession ? hrSession.name : 'HR Admin'
            }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();
        if (result.success) {
            alert(result.message);
            await fetchSiteRequests(true);
        } else alert("خطأ: " + result.message);
    } catch (e) { console.error(e); alert("خطأ في الاتصال"); }
    document.getElementById('loader').classList.add('hidden');
}

async function clearProcessedRequests() {
    if (!confirm("هل أنت متأكد من مسح جميع الطلبات التي تمت الموافقة عليها أو رفضها أو انتهت صلاحتها؟ هذا الإجراء لا يمكن التراجع عنه.")) return;

    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({ action: 'clearProcessedRequests' }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();
        if (result.success) {
            alert(result.message);
            await initDashboard(true); // Refresh all data to sync
        } else alert("خطأ: " + result.message);
    } catch (e) { console.error(e); alert("خطأ في الاتصال"); }
    document.getElementById('loader').classList.add('hidden');
}

// ------ ALLOWANCE UPGRADE SYSTEM ------ //
async function fetchAllowanceRequests(force = false) {
    if (!force && typeof allAllowanceRequests !== 'undefined' && allAllowanceRequests.length > 0) {
        renderAllowanceRequestsTable(allAllowanceRequests);
        return;
    }
    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(`${API_URL}?action=getAllowanceRequests`);
        const result = await res.json();
        if (result.success) {
            allAllowanceRequests = result.data || [];
            approvedAllowanceExtraMap = null;
            renderAllowanceRequestsTable(allAllowanceRequests);
        }
    } catch (e) { console.error(e); }
    document.getElementById('loader').classList.add('hidden');
}

function renderAllowanceRequestsTable(data) {
    const tbody = document.getElementById('allowanceRequestsTableBody');
    if (!tbody) return;
    tbody.innerHTML = '';

    const html = [];
    [...data].forEach(req => {
        let statusText = 'قيد الانتظار';
        let statusColor = 'var(--warning)';
        let actions = `
            <button class="btn-primary" style="padding:5px 10px; font-size:0.8rem; width:auto; background:#22c55e;" onclick="handleAllowanceUpgrade('${req.id}', 'approved')">موافقة</button>
            <button class="btn-danger" style="padding:5px 10px; font-size:0.8rem; width:auto; background:transparent; border:1px solid var(--danger); color:var(--danger);" onclick="handleAllowanceUpgrade('${req.id}', 'rejected')">رفض</button>
        `;

        if (req.status === 'approved') {
            statusText = 'تمت الموافقة ✓';
            statusColor = 'var(--secondary)';
            actions = `
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    <span style="color:var(--text-muted); font-size:0.8rem;">تمت المعالجة</span>
                    <button class="btn-danger" style="width:auto; padding:2px 8px; font-size:0.75rem; background:rgba(239,68,68,0.1); border:1px solid var(--danger); color:var(--danger);" onclick="deleteAllowanceRequest('${req.id}', '${req.employeeName}')">حذف 🗑️</button>
                </div>
            `;
        } else if (req.status === 'rejected') {
            statusText = 'مرفوض ❌';
            statusColor = 'var(--danger)';
            actions = `
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    <span style="color:var(--text-muted); font-size:0.8rem;">تمت المعالجة</span>
                    <button class="btn-danger" style="width:auto; padding:2px 8px; font-size:0.75rem; background:rgba(239,68,68,0.1); border:1px solid var(--danger); color:var(--danger);" onclick="deleteAllowanceRequest('${req.id}', '${req.employeeName}')">حذف 🗑️</button>
                </div>
            `;
        }

        let statusHtml = `<span style="color:${statusColor}">${statusText}</span>`;
        if (req.status === 'approved' && req.approvedBy) {
            statusHtml += `<br><small style="color:var(--text-muted); font-size:0.8rem;">بواسطة: ${req.approvedBy}</small>`;
        } else if (req.status === 'rejected') {
            const approver = req.approvedBy || (req.rejectionReason && req.rejectionReason.includes('البريد') ? req.rejectionReason : '');
            if (approver) {
                statusHtml += `<br><small style="color:var(--text-muted); font-size:0.8rem;">بواسطة: ${approver}</small>`;
            }
            if (req.adminNote && !req.adminNote.includes('تمت المعالجة')) {
                statusHtml += `<br><small style="color:var(--text-muted); font-size:0.75rem;">ملاحظة: ${req.adminNote}</small>`;
            } else if (req.rejectionReason && !req.rejectionReason.includes('البريد') && req.rejectionReason !== 'تم الرفض بواسطة الإدارة') {
                statusHtml += `<br><small style="color:var(--text-muted); font-size:0.75rem;">السبب: ${req.rejectionReason}</small>`;
            }
        }

        const createdAt = formatCairoDate(req.createdAt) + ' ' + formatCairoTime(req.createdAt);

        html.push(`
            <tr>
                <td data-label="الموظف">${req.employeeName}</td>
                <td data-label="اليوم">${req.requestDate}</td>
                <td data-label="الموقع">${req.siteName}</td>
                <td data-label="المبلغ">${req.amount} ج.م</td>
                <td data-label="الملاحظة">${req.note || '-'}</td>
                <td data-label="التاريخ">${createdAt}</td>
                <td data-label="الحالة">${statusHtml}</td>
                <td data-label="الإجراءات" style="display:flex; gap:5px;">${actions}</td>
            </tr>
        `);
    });
    tbody.innerHTML = html.join('');
}

async function handleAllowanceUpgrade(requestId, status) {
    const note = prompt(status === 'approved' ? "ملاحظة الموافقة (اختياري):" : "سبب الرفض:");
    if (status === 'rejected' && note === null) return;

    document.getElementById('loader').classList.remove('hidden');
    try {
        const payload = {
            action: 'handleAllowanceRequest',
            requestId: requestId,
            status: status,
            adminId: hrSession.id,
            adminName: hrSession.name,
            adminNote: note || ''
        };

        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify(payload),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();
        if (result.success) {
            alert(result.message);
            fetchAllowanceRequests(true);
        } else {
            alert("خطأ: " + result.message);
        }
    } catch (e) {
        console.error(e);
        alert("فشل الاتصال بالسيرفر");
    }
    document.getElementById('loader').classList.add('hidden');
}

async function deleteAllowanceRequest(id, employeeName) {
    if (!confirm(`هل أنت متأكد من حذف طلب بدل الموظف "${employeeName}"؟\nهذا الإجراء سيقوم بمسح الطلب نهائياً من النظام.`)) return;

    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({ action: 'deleteAllowanceRequest', id: id }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();
        if (result.success) {
            alert(result.message);
            approvedAllowanceExtraMap = null;
            await fetchAllowanceRequests(true);
            await initDashboard(true);
        } else {
            alert('خطأ: ' + result.message);
        }
    } catch (e) {
        console.error(e);
        alert('خطأ في الاتصال');
    }
    document.getElementById('loader').classList.add('hidden');
}

async function clearProcessedAllowances() {
    if (!confirm("هل أنت متأكد من مسح جميع طلبات زيادة البدلات التي تمت الموافقة عليها أو رفضها؟ هذا الإجراء لا يمكن التراجع عنه.")) return;

    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({ action: 'clearProcessedAllowances' }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();
        if (result.success) {
            alert(result.message);
            await fetchAllowanceRequests(true); // Refresh data
        } else alert("خطأ: " + result.message);
    } catch (e) { console.error(e); alert("خطأ في الاتصال"); }
    document.getElementById('loader').classList.add('hidden');
}

// ============================================
// LEAVE REQUESTS SYSTEM
// ============================================

async function fetchLeaveRequests(force = false) {
    if (!force && typeof allLeaveRequests !== 'undefined' && allLeaveRequests.length > 0) {
        renderLeaveRequestsTable(allLeaveRequests);
        return;
    }
    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(`${API_URL}?action=getLeaveRequests`);
        const result = await res.json();
        if (result.success) {
            allLeaveRequests = result.data || [];
            renderLeaveRequestsTable(allLeaveRequests);
        }
    } catch (e) {
        console.error("Fetch Leave Requests error:", e);
    }
    document.getElementById('loader').classList.add('hidden');
}

function renderLeaveRequestsTable(data) {
    const tbody = document.getElementById('leaveRequestsTableBody');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (!data || data.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:var(--text-muted);">لا توجد طلبات إجازة</td></tr>';
        return;
    }

    // Sort by status (pending first) then by date
    const sorted = [...data].sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (a.status !== 'pending' && b.status === 'pending') return 1;
        return new Date(b.createdAt) - new Date(a.createdAt);
    });

    const html = [];
    sorted.forEach(req => {
        let statusText = '';
        let statusColor = '';
        let actions = '';

        if (req.status === 'pending') {
            statusText = 'قيد الانتظار';
            statusColor = '#f59e0b';
            actions = `
                <button class="btn-primary" style="width:auto; padding:5px 10px; background:var(--secondary);" onclick="approveLeaveRequest('${req.id}')">موافقة</button>
                <button class="btn-danger" style="width:auto; padding:5px 10px; margin-right:5px;" onclick="rejectLeaveRequest('${req.id}')">رفض</button>
            `;
        } else if (req.status === 'approved') {
            statusText = 'تمت الموافقة';
            statusColor = '#10b981';
            const approvedByText = req.approvedBy ? `<br><small style="color:var(--primary); font-weight:normal; font-size:0.75rem;">بواسطة: ${req.approvedBy}</small>` : '';
            actions = `
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    <span style="color:var(--text-muted); font-size:0.85rem;">تمت الموافقة بتاريخ ${formatDate(req.approvedAt)}${approvedByText}</span>
                    <button class="btn-danger" style="width:auto; padding:2px 8px; font-size:0.75rem; background:rgba(239,68,68,0.1); border:1px solid var(--danger); color:var(--danger);" onclick="deleteLeaveRequest('${req.id}', '${req.employeeName}')">حذف 🗑️</button>
                </div>
            `;
        } else if (req.status === 'rejected') {
            statusText = 'مرفوض';
            statusColor = '#ef4444';
            const rejectedByText = req.rejectionReason ? `<br><small style="color:var(--danger); font-weight:normal; font-size:0.75rem;">${req.rejectionReason}</small>` : '';
            actions = `
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    <span style="color:var(--text-muted); font-size:0.85rem;">تم الرفض${rejectedByText}</span>
                    <button class="btn-danger" style="width:auto; padding:2px 8px; font-size:0.75rem; background:rgba(239,68,68,0.1); border:1px solid var(--danger); color:var(--danger);" onclick="deleteLeaveRequest('${req.id}', '${req.employeeName}')">حذف 🗑️</button>
                </div>
            `;
        }

        html.push(`
            <tr>
                <td><strong>${req.employeeName}</strong></td>
                <td>${req.leaveDate}</td>
                <td>${req.reason}</td>
                <td>${formatDate(req.createdAt)}</td>
                <td><span style="color:${statusColor}; font-weight:bold;">${statusText}</span></td>
                <td>${actions}</td>
            </tr>
        `);
    });
    tbody.innerHTML = html.join('');
}

async function deleteLeaveRequest(id, employeeName) {
    if (!confirm(`هل أنت متأكد من حذف طلب إجازة الموظف "${employeeName}"؟\nهذا الإجراء سيقوم بمسح الطلب نهائياً من النظام.`)) return;

    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({ action: 'deleteLeaveRequest', id: id }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();
        if (result.success) {
            alert(result.message);
            await fetchLeaveRequests(true); // Refresh table
            await initDashboard(true);      // Sync dashboard data
        } else {
            alert('خطأ: ' + result.message);
        }
    } catch (e) {
        console.error(e);
        alert('خطأ في الاتصال');
    }
    document.getElementById('loader').classList.add('hidden');
}

async function approveLeaveRequest(id) {
    if (!confirm('هل أنت متأكد من الموافقة على طلب الإجازة هذا؟')) return;

    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({ action: 'approveLeaveRequest', id: id, approvedBy: (hrSession && hrSession.name) || 'HR' }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();
        if (result.success) {
            alert(result.message);
            await initDashboard(true);
        } else {
            alert('خطأ: ' + result.message);
        }
    } catch (e) {
        console.error(e);
        alert('خطأ في الاتصال');
    }
    document.getElementById('loader').classList.add('hidden');
}

async function rejectLeaveRequest(id) {
    const reason = prompt('سبب الرفض (اختياري):');
    if (reason === null) return; // User cancelled

    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({ action: 'rejectLeaveRequest', id: id, rejectionReason: reason }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();
        if (result.success) {
            alert(result.message);
            await initDashboard(true);
        } else {
            alert('خطأ: ' + result.message);
        }
    } catch (e) {
        console.error(e);
        alert('خطأ في الاتصال');
    }
    document.getElementById('loader').classList.add('hidden');
}

async function clearProcessedLeaveRequests() {
    if (!confirm('هل أنت متأكد من مسح جميع طلبات الإجازة التي تمت الموافقة عليها أو رفضها؟ هذا الإجراء لا يمكن التراجع عنه.')) return;

    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({ action: 'clearProcessedLeaveRequests' }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();
        if (result.success) {
            alert(result.message);
            await initDashboard(true);
        } else {
            alert('خطأ: ' + result.message);
        }
    } catch (e) {
        console.error(e);
        alert('خطأ في الاتصال');
    }
    document.getElementById('loader').classList.add('hidden');
}

// ============================================
// DEVICE MANAGEMENT FUNCTIONS
// ============================================

async function fetchDeviceChangeRequests() {
    const filter = fieldValue('deviceRequestFilter') || '';
    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({ action: 'getDeviceChangeRequests', status: filter }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();
        if (result.success) {
            renderDeviceChangeRequests(result.data || []);
        }
    } catch (e) {
        console.error('Error fetching device change requests:', e);
    }
    document.getElementById('loader').classList.add('hidden');
}

function renderDeviceChangeRequests(requests) {
    const tbody = document.getElementById('deviceRequestsTableBody');
    tbody.innerHTML = '';

    if (requests.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:var(--text-muted);">لا توجد طلبات</td></tr>`;
        return;
    }

    const html = [];
    requests.forEach(req => {
        let statusText = '';
        let statusColor = '';
        let actions = '';

        if (req.status === 'pending') {
            statusText = 'قيد الانتظار';
            statusColor = '#f59e0b';
            actions = `
                <button class="btn-primary" style="width:auto; padding:5px 10px; font-size:0.8rem; background:var(--secondary);" onclick="approveDeviceChangeRequest('${req.id}')">موافقة</button>
                <button class="btn-danger" style="width:auto; padding:5px 10px; font-size:0.8rem;" onclick="rejectDeviceChangeRequest('${req.id}')">رفض</button>
            `;
        } else if (req.status === 'approved') {
            statusText = 'مقبول';
            statusColor = 'var(--secondary)';
            actions = '<span style="color:var(--text-muted); font-size:0.8rem;">تمت الموافقة</span>';
        } else if (req.status === 'rejected') {
            statusText = 'مرفوض';
            statusColor = 'var(--danger)';
            actions = '<span style="color:var(--text-muted); font-size:0.8rem;">تم الرفض</span>';
        }

        let statusHtml = `<span style="color:${statusColor}">${statusText}</span>`;
        if (req.status !== 'pending' && req.processed_by) {
            statusHtml += `<br><small style="color:var(--text-muted); font-size:0.8rem;">بواسطة: ${req.processed_by}</small>`;
        }
        if (req.status === 'rejected' && req.admin_note) {
            statusHtml += `<br><small style="color:var(--text-muted); font-size:0.75rem;">ملاحظة: ${req.admin_note}</small>`;
        }

        const createdAt = formatCairoDate(req.created_at) + ' ' + formatCairoTime(req.created_at);
        const oldDeviceVal = req.old_device_id || 'لا يوجد';
        const newDeviceVal = req.new_device_id || 'غير معروف';

        html.push(`
            <tr>
                <td data-label="الموظف">${req.user_name || req.user_id}</td>
                <td data-label="الجهاز القديم" title="${req.old_device_id || ''}" style="max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${oldDeviceVal}</td>
                <td data-label="الجهاز الجديد" title="${req.new_device_id || ''}" style="max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${newDeviceVal}</td>
                <td data-label="نظام التشغيل">${req.new_os_type || '-'}</td>
                <td data-label="التاريخ">${createdAt}</td>
                <td data-label="الحالة">${statusHtml}</td>
                <td data-label="الإجراءات" style="display:flex; gap:5px;">${actions}</td>
            </tr>
        `);
    });
    tbody.innerHTML = html.join('');
}

async function approveDeviceChangeRequest(requestId) {
    if (!confirm('هل أنت متأكد من الموافقة على تغيير الجهاز؟ سيتم إلغاء تفعيل الجهاز القديم وتفعيل الجهاز الجديد.')) return;

    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({
                action: 'approveDeviceChangeRequest',
                requestId: requestId,
                adminId: hrSession.id,
                adminName: hrSession.name
            }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();
        if (result.success) {
            alert('✅ ' + result.message);
            fetchDeviceChangeRequests();
            fetchAllDevices();
        } else {
            alert('❌ ' + result.message);
        }
    } catch (e) {
        console.error('Error approving device change:', e);
        alert('حدث خطأ في الاتصال');
    }
    document.getElementById('loader').classList.add('hidden');
}

async function rejectDeviceChangeRequest(requestId) {
    const adminNote = prompt('سبب الرفض (اختياري):');
    if (adminNote === null) return; // Cancelled

    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({
                action: 'rejectDeviceChangeRequest',
                requestId: requestId,
                adminNote: adminNote,
                adminId: hrSession.id,
                adminName: hrSession.name
            }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();
        if (result.success) {
            alert('✅ ' + result.message);
            fetchDeviceChangeRequests();
        } else {
            alert('❌ ' + result.message);
        }
    } catch (e) {
        console.error('Error rejecting device change:', e);
        alert('حدث خطأ في الاتصال');
    }
    document.getElementById('loader').classList.add('hidden');
}

async function fetchAllDevices() {
    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({ action: 'getAllDevices' }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();
        if (result.success) {
            renderDevicesTable(result.data || []);
        }
    } catch (e) {
        console.error('Error fetching devices:', e);
    }
    document.getElementById('loader').classList.add('hidden');
}

function renderDevicesTable(devices) {
    const tbody = document.getElementById('devicesTableBody');
    tbody.innerHTML = '';

    if (devices.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:var(--text-muted);">لا توجد أجهزة مسجلة</td></tr>`;
        return;
    }

    const html = [];
    devices.forEach(device => {
        const statusText = device.is_active ? 'نشط' : 'غير نشط';
        const statusColor = device.is_active ? 'var(--secondary)' : 'var(--text-muted)';
        const createdAt = formatCairoDate(device.created_at) + ' ' + formatCairoTime(device.created_at);
        const deviceIdVal = device.device_id || '-';

        html.push(`
            <tr>
                <td data-label="الموظف">${device.userName || device.user_id}</td>
                <td data-label="معرف الجهاز" title="${device.device_id || ''}" style="max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${deviceIdVal}</td>
                <td data-label="الطراز">${device.device_model || '-'}</td>
                <td data-label="نظام التشغيل">${device.os_type || '-'}</td>
                <td data-label="تاريخ التسجيل">${createdAt}</td>
                <td data-label="الحالة"><span style="color:${statusColor}">${statusText}</span></td>
                <td data-label="الإجراءات">
                    <button class="btn-danger" style="width:auto; padding:5px 10px; font-size:0.8rem;" onclick="deleteDevice('${device.id}', '${device.user_id}', '${device.device_id}')">حذف</button>
                </td>
            </tr>
        `);
    });
    tbody.innerHTML = html.join('');
}

async function deleteDevice(deviceId, userId, deviceIdString) {
    if (!confirm('⚠️ هل أنت متأكد من حذف هذا الجهاز؟\n\nسيتم أيضاً حذف جميع سجلات الحضور المرتبطة بهذا الجهاز.\n\nهذا الإجراء لا يمكن التراجع عنه!')) return;

    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({
                action: 'deleteDevice',
                deviceId: deviceId,
                userId: userId,
                deviceIdString: deviceIdString
            }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();
        if (result.success) {
            alert('✅ ' + result.message);
            fetchAllDevices();
        } else {
            alert('❌ ' + result.message);
        }
    } catch (e) {
        console.error('Error deleting device:', e);
        alert('حدث خطأ في الاتصال');
    }
    document.getElementById('loader').classList.add('hidden');
}

async function clearProcessedDeviceRequests() {
    if (!confirm('هل أنت متأكد من مسح جميع طلبات تغيير الجهاز التي تمت الموافقة عليها أو رفضها؟ هذا الإجراء لا يمكن التراجع عنه.')) return;

    document.getElementById('loader').classList.remove('hidden');
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({ action: 'clearProcessedDeviceRequests' }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();
        if (result.success) {
            alert('✅ ' + result.message);
            await fetchDeviceChangeRequests();
        } else {
            alert('❌ ' + result.message);
        }
    } catch (e) {
        console.error('Error clearing processed device requests:', e);
        alert('حدث خطأ في الاتصال');
    }
    document.getElementById('loader').classList.add('hidden');
}

// ------ NOTIFICATIONS SYSTEM ------ //
let notificationsData = [];
let notificationsInterval = null;

function initNotifications() {
    // Fetch notifications immediately
    fetchNotifications();

    // Set up periodic fetching every 2 minutes
    if (notificationsInterval) clearInterval(notificationsInterval);
    notificationsInterval = setInterval(fetchNotifications, 2 * 60 * 1000);
}

async function fetchNotifications() {
    if (!hrSession) return;

    try {
        const res = await fetch(`${API_URL}?action=getNotifications&userRole=hr`);
        const result = await res.json();

        if (result.success) {
            notificationsData = result.notifications || [];
            updateNotificationBadge();
        }
    } catch (e) {
        console.error('Error fetching notifications:', e);
    }
}

function updateNotificationBadge() {
    const badgePC = document.getElementById('notificationBadgePC');
    const badgeMobile = document.getElementById('notificationBadgeMobile');
    const count = notificationsData.length;

    if (badgePC) {
        if (count > 0) {
            badgePC.innerText = count > 99 ? '99+' : count;
            badgePC.classList.remove('hidden');
        } else {
            badgePC.classList.add('hidden');
        }
    }
    if (badgeMobile) {
        if (count > 0) {
            badgeMobile.classList.remove('hidden');
        } else {
            badgeMobile.classList.add('hidden');
        }
    }
}

function toggleNotifications(type = 'pc') {
    const id = type === 'pc' ? 'notificationDropdownPC' : 'notificationDropdownMobile';
    const dropdown = document.getElementById(id);
    if (!dropdown) return;

    const isHidden = dropdown.classList.contains('hidden');

    // Close other dropdown if open
    const otherId = type === 'pc' ? 'notificationDropdownMobile' : 'notificationDropdownPC';
    const other = document.getElementById(otherId);
    if (other) other.classList.add('hidden');

    if (isHidden) {
        renderNotificationsList(type);
        dropdown.classList.remove('hidden');
    } else {
        dropdown.classList.add('hidden');
    }
}

function renderNotificationsList(type = 'pc') {
    const listId = type === 'pc' ? 'notificationListPC' : 'notificationListMobile';
    const list = document.getElementById(listId);
    if (!list) return;

    if (notificationsData.length === 0) {
        list.innerHTML = '<p style="text-align:center; color:var(--text-muted); padding:20px;">لا توجد إشعارات جديدة</p>';
        return;
    }

    list.innerHTML = '';
    notificationsData.forEach(notif => {
        const item = document.createElement('div');
        item.style.cssText = 'padding:12px; border-bottom:1px solid var(--card-border); cursor:pointer; transition:background 0.2s;';
        item.onmouseover = () => item.style.background = 'rgba(255,255,255,0.05)';
        item.onmouseout = () => item.style.background = 'transparent';
        item.onclick = () => {
            markNotificationAsRead(notif.id);
            const prefix = String(notif.relatedId || '');
            if (notif.type === 'leave_request' || prefix.startsWith('LEAVE')) showTab('leaveRequests');
            else if (notif.type === 'site_request' || prefix.startsWith('REQ')) showTab('siteRequests');
            else if (notif.type === 'allowance_request' || prefix.startsWith('ALLOW')) showTab('allowanceRequests');
            else if (notif.type === 'device_change_request' || prefix.startsWith('DEV')) showTab('deviceManagement');
            const dropId = type === 'pc' ? 'notificationDropdownPC' : 'notificationDropdownMobile';
            document.getElementById(dropId).classList.add('hidden');
        };

        const icon = getNotificationIcon(notif.type);
        const timeAgo = formatTimeAgo(notif.createdAt);

        item.innerHTML = `
            <div style="display:flex; align-items:flex-start; gap:10px;">
                <span style="font-size:20px;">${icon}</span>
                <div style="flex:1;">
                    <div style="font-weight:bold; font-size:13px; margin-bottom:2px;" data-notice-title></div>
                    <div style="font-size:12px; color:var(--text-muted); margin-bottom:4px;" data-notice-message></div>
                    <div style="font-size:10px; color:var(--secondary);">${timeAgo}</div>
                </div>
                <span style="width:6px; height:6px; background:var(--secondary); border-radius:50%; margin-top:5px;"></span>
            </div>
        `;
        item.querySelector('[data-notice-title]').textContent = notif.title || '';
        item.querySelector('[data-notice-message]').textContent = notif.message || '';
        list.appendChild(item);
    });
}

function getNotificationIcon(type) {
    const icons = {
        'leave_request': '📅',
        'site_request': '📍',
        'allowance_request': '💰',
        'request_reminder': '⏰',
        'default': '📢'
    };
    return icons[type] || icons['default'];
}

function formatTimeAgo(dateString) {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'الآن';
    if (diffMins < 60) return `منذ ${diffMins} دقيقة`;
    if (diffHours < 24) return `منذ ${diffHours} ساعة`;
    if (diffDays === 1) return 'أمس';
    return `منذ ${diffDays} يوم`;
}

async function markNotificationAsRead(notificationId) {
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({ action: 'markNotificationAsRead', notificationId: notificationId }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();

        if (result.success) {
            // Remove from local data
            notificationsData = notificationsData.filter(n => n.id !== notificationId);
            updateNotificationBadge();
            renderNotificationsList();
        }
    } catch (e) {
        console.error('Error marking notification as read:', e);
    }
}

async function markAllNotificationsAsRead() {
    try {
        const res = await fetch(API_URL, {
            method: 'POST',
            body: JSON.stringify({ action: 'markAllNotificationsAsRead', userRole: 'hr' }),
            headers: { 'Content-Type': 'text/plain' }
        });
        const result = await res.json();

        if (result.success) {
            notificationsData = [];
            updateNotificationBadge();
            renderNotificationsList();
        }
    } catch (e) {
        console.error('Error marking all notifications as read:', e);
    }
}

// Close notifications dropdown when clicking outside
document.addEventListener('click', (e) => {
    for (const suffix of ['PC', 'Mobile']) {
        const container = document.getElementById('notificationContainer' + suffix);
        if (container && !container.contains(e.target)) {
            const dropdown = document.getElementById('notificationDropdown' + suffix);
            if (dropdown) dropdown.classList.add('hidden');
        }
    }
});
function renderOvertimeLedger(balance, employeesById, ids) {
    const panel = document.getElementById('overtimeLedger');
    const list = document.getElementById('overtimeBalances');
    list.textContent = '';
    panel.hidden = !balance.active;
    if (!balance.active) return;

    // Keep balances visible even when the employee has no attendance this month.
    const selected = new Set(ids);
    for (const [id, value] of balance.summaries) {
        if (value.opening) selected.add(id);
    }
    balance.employees = Array.from(selected, id => ({ id, name: (employeesById.get(id) || {}).name || id }));
    const render = () => {
        if (list.childElementCount || !panel.open) return;
        const fragment = document.createDocumentFragment();
        for (const employee of balance.employees) {
            const card = document.createElement('section');
            card.className = 'ot-balance';
            AfterWork.display(card, balance, employee.id);
            card.querySelector('h3').textContent = employee.name + ' · ' + employee.id;
            fragment.appendChild(card);
        }
        list.appendChild(fragment);
    };
    panel.ontoggle = render;
    render();
}

function appendOvertimeSheet(workbook, balance, employees) {
    if (!balance.active) return;
    const rows = [
        ['الإضافي بعد ساعات العمل | ' + balance.from + ' — ' + balance.end],
        ['رقم الموظف', 'اسم الموظف', ...AfterWork.headers],
        ...employees.map(emp => [emp.id, emp.name, ...AfterWork.values(balance.get(emp.id))])
    ];
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    sheet['!cols'] = [18, 30, 22, 26, 26, 20, 26, 22].map(wch => ({ wch }));
    sheet['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 7 } }];
    sheet['!freeze'] = { xSplit: 0, ySplit: 2 };
    XLSX.utils.book_append_sheet(workbook, sheet, 'رصيد الإضافي');
}
