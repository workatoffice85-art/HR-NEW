// The attendance API stores Cairo clock text (including manual entries with a Z
// suffix). Use the same wall clock as the attendance tables, not the viewer's zone.
const AfterWork = (() => {
    const FIRST = '2027-01-01';
    const SEED = '2026-12-01';
    const DAY = 8 * 3600;
    const EXCEPTION = 21 * 3600 + 60;

    function clock(value) {
        const match = typeof value === 'string' && value.match(/^(\d{4}-\d\d-\d\d)[T ](\d\d):(\d\d)(?::(\d\d))?/);
        if (!match) return null;
        const date = Date.parse(match[1] + 'T00:00:00Z');
        const h = Number(match[2]), m = Number(match[3]), s = Number(match[4] || 0);
        if (!Number.isFinite(date) || h > 24 || m > 59 || s > 59) return null;
        // Some Intl implementations use 24:xx for local midnight.
        return date / 1000 + (h % 24) * 3600 + m * 60 + s;
    }

    function shift(record) {
        if (record.status === 'no_checkout' || !record.checkOut) return null;
        // Auto-closed holiday shifts retain "overtime" but have no real checkout.
        if (record.status === 'overtime' && Number(record.totalHours) === 0 &&
            record.checkOut.includes('T23:59:59.999')) return null;
        const start = clock(record.checkIn);
        const finish = clock(record.checkOut);
        if (start === null || finish === null || finish - start < DAY ||
            record.checkIn.slice(0, 10) !== record.checkOut.slice(0, 10)) return null;
        const date = record.checkIn.slice(0, 10);
        const cutoff = Math.floor(start / 86400) * 86400 + EXCEPTION;
        return { date, special: date >= FIRST && finish >= cutoff, extra: finish - start - DAY };
    }

    function duration(seconds) {
        const h = Math.floor(seconds / 3600);
        const m = Math.floor(seconds / 60) % 60;
        const s = seconds % 60;
        return [h && h + ' س', m && m + ' د', s && s + ' ث'].filter(Boolean).join(' ') || '0 س';
    }

    // Only the remainder crosses a period boundary. Completed days and special
    // days are never re-issued. No database writes or dependence on report order.
    function calculate(records, start, end) {
        const summaries = new Map();
        const specialRows = new Set();
        const excludedRows = new Set();
        const active = end >= FIRST;
        const from = start < FIRST ? FIRST : start;
        if (active) {
            const byEmployee = new Map();
            const december = new Map();
            const seen = new Set();
            for (const record of records) {
                if (!record.checkIn || record.checkIn < SEED || record.checkIn.slice(0, 10) > end) continue;
                const id = String(record.employeeId);
                const key = id + ':' + (record.id || record.checkIn);
                if (seen.has(key)) {
                    excludedRows.add(record);
                    continue;
                }
                seen.add(key);
                const item = shift(record);
                if (!item || (!item.special && !item.extra)) continue;
                if (!byEmployee.has(id)) byEmployee.set(id, new Map());
                if (item.date < FIRST) {
                    // December was closed using rounded hundredths of an hour.
                    // Keep exact time unless rounding changes the number of paid days.
                    const seed = december.get(id) || { seconds: 0, hundredths: 0 };
                    seed.seconds += item.extra;
                    seed.hundredths += Math.round(100 * calculateOvertimeHours(record.checkIn, record.checkOut));
                    december.set(id, seed);
                    continue;
                }
                const dates = byEmployee.get(id);
                if (!dates.has(item.date)) dates.set(item.date, { seconds: 0, special: null, rows: [] });
                const day = dates.get(item.date);
                if (item.special && (!day.special || record.checkIn < day.special.checkIn)) day.special = record;
                day.seconds += item.extra;
                if (item.date >= from) day.rows.push(record);
            }
            for (const [id, dates] of byEmployee) {
                const seed = december.get(id) || { seconds: 0, hundredths: 0 };
                const paid = Math.floor(seed.hundredths / 800);
                let previous = paid === Math.floor(seed.seconds / DAY)
                    ? seed.seconds % DAY : (seed.hundredths % 800) * 36;
                let earned = 0, special = 0;
                for (const [date, day] of dates) {
                    if (day.special) {
                        if (date >= from) {
                            special++;
                            specialRows.add(day.special);
                            for (const row of day.rows) if (row !== day.special) excludedRows.add(row);
                        }
                    } else if (date < from) previous += day.seconds;
                    else earned += day.seconds;
                }
                const opening = previous % DAY;
                const whole = Math.floor((opening + earned) / DAY);
                summaries.set(id, { opening, earned, whole, special, due: whole + special, closing: (opening + earned) % DAY });
            }
        }
        function get(id) {
            return summaries.get(String(id)) || { opening: 0, earned: 0, whole: 0, special: 0, due: 0, closing: 0 };
        }
        function label(record) {
            if (record.checkIn < FIRST) {
                return record.status !== 'no_checkout' && calculateOvertimeHours(record.checkIn, record.checkOut) > 0 ? 'نعم ✓' : '-';
            }
            if (specialRows.has(record)) return 'يوم استثنائي بعد ٩ مساءً';
            if (excludedRows.has(record)) return 'محسوب بالفعل';
            const item = shift(record);
            return item && item.extra ? duration(item.extra) : '-';
        }
        function summary(id, legacyHours) {
            if (!active) return formatAfterWorkOvertime(legacyHours);
            const value = get(id);
            const legacy = start < FIRST ? 'قبل ٢٠٢٧: ' + formatAfterWorkOvertime(legacyHours) + ' | من ٢٠٢٧: ' : '';
            return legacy + value.due + ' يوم';
        }
        return { active, start, end, from, summaries, get, label, summary };
    }

    const headers = ['رصيد أول الفترة', 'إضافي عادي خلال الفترة', 'أيام مكتملة من الساعات', 'أيام استثنائية', 'إجمالي الأيام المستحقة', 'رصيد آخر الفترة'];
    function values(value) {
        return [duration(value.opening), duration(value.earned), value.whole, value.special, value.due, duration(value.closing)];
    }
    function display(element, report, id) {
        element.hidden = !report || !report.active;
        element.textContent = '';
        if (element.hidden) return;
        const row = values(report.get(id));
        element.innerHTML = '<h3>الإضافي بعد ساعات العمل</h3>' +
            (report.start < FIRST ? '<small>اعتبارًا من ١ يناير ٢٠٢٧</small>' : '') +
            headers.map((name, i) => '<div><span>' + name + '</span><strong>' + row[i] + '</strong></div>').join('') +
            '<small>كل ٨ ساعات تساوي يومًا. يُرحّل الباقي، واليوم الاستثنائي يُحتسب مرة واحدة دون إضافة ساعاته.</small>';
    }
    function historyStart(start, end) {
        return end >= FIRST && start > SEED ? SEED : start;
    }
    return { FIRST, calculate, display, headers, values, historyStart };
})();
