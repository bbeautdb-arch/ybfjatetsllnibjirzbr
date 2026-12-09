/* Read-only view of the dated Aging mail. Neither the post-transfer Physical
   quantity nor an allocation-equivalent size is a substitute for a mail row. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AAFStockMailPriceRows = factory();
})(typeof window === 'undefined' ? null : window, function () {
  'use strict';
  const grades = ['AV', 'AAA', 'A', 'B', 'F', 'REJ', 'C', 'UN', 'CTS'];
  const count = value => Number.isSafeInteger(value) && value >= 0;
  const dimension = value => {
    if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+(?:\.\d+)?$/.test(value))) return null;
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const date = value => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const parsed = new Date(value + 'T00:00:00Z');
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : null;
  };
  // Same native, orientation-preserving row key and axis-invariant price key
  // used by the warehouse and the existing catalog service respectively.
  function identity(w, l, t, grade, unit, key) {
    if (!w || !l || !t || !grade || !unit || key !== 'w' + w + '_l' + l + '_t' + t + '_g' + grade) return null;
    return [t, grade, Math.min(w, l), Math.max(w, l), unit].join('|');
  }
  function build(data) {
    const r = data?.report;
    const reportDate = date(r?.reportDate), revision = count(data?.revision) ? data.revision : null;
    const expectedCount = count(r?.sourceRowCount) ? r.sourceRowCount : null;
    const base = {reportDate, revision, expectedCount};
    const pending = reason => ({...base, status:'unavailable', complete:false, rows:[], reason, issues:[reason]});
    if (data?.ok !== true || !reportDate || revision === null || !Array.isArray(data.rows))
      return pending('ยังไม่มีรายงานเมล Aging ที่ยืนยันวันที่และรุ่นข้อมูลได้');
    if (r.source?.type !== 'outlook-auto-mail') return pending('ชุดนี้ไม่ได้ยืนยันว่ามาจากเมล Aging');
    const issues = new Set(), keys = new Map(), rows = [];
    let ambiguous = false, combined = false;
    for (const source of data.rows) {
      if (!source || source.rawSource !== true || source.presentInReport !== true || source.retained === true) {
        if (source?.rawSource === true || source?.presentInReport === true) ambiguous = true;
        continue;
      }
      const w = dimension(source.w), l = dimension(source.l), t = dimension(source.t);
      const grade = grades.includes(source.grade) ? source.grade : null;
      const unit = ['sheet','strip'].includes(source.unit) ? source.unit : null;
      const key = typeof source.key === 'string' ? source.key : null;
      const priceKey = identity(w, l, t, grade, unit, key);
      const multiple = typeof source.rawSku === 'string' && source.rawSku.split(',').filter(v => v.trim()).length > 1;
      if (multiple) combined = true;
      const qty = !multiple && count(source.baseQty) ? source.baseQty : null;
      if (!priceKey || (!multiple && qty === null)) issues.add('บางแถวขาดขนาด เกรด หน่วย จำนวน หรือรหัสสเปกที่ตรงกัน');
      const ordinal = count(source.mailRowIndex) ? source.mailRowIndex : null;
      rows.push({id:'mail:' + reportDate + ':' + rows.length, key:priceKey ? key : null, priceKey,
        w,l,t,grade,unit,qty,ordinal,canPrice:!!priceKey && qty !== null});
      if (key) keys.set(key, (keys.get(key) || 0) + 1);
    }
    if (!rows.length) return pending('ไม่พบแถวที่ยืนยันว่าอยู่ในเมล Aging ฉบับนี้');
    if (ambiguous) issues.add('ไม่แสดงแถวที่สถานะอยู่ในเมลขัดกัน');
    if (combined || (expectedCount !== null && rows.length < expectedCount))
      issues.add('จำนวนแถวไม่ครบหรือสเปกเคยถูกรวมตอนนำเข้า ไม่สร้างยอดรายบรรทัดขึ้นแทน');
    if (expectedCount === null || rows.length > expectedCount) issues.add('จำนวนแถวไม่ตรงกับจำนวนที่ยืนยันในเมล');
    for (const row of rows) if (row.key && keys.get(row.key) !== 1) {
      issues.add('พบรหัสแถวสต๊อกซ้ำ ยังไม่ผูกราคาแถวดังกล่าว');
      row.key = row.priceKey = null; row.canPrice = false;
    }
    const inMailOrder = !combined && rows.length === expectedCount &&
      rows.every(x => x.ordinal !== null && x.ordinal < rows.length) && new Set(rows.map(x => x.ordinal)).size === rows.length;
    if (!inMailOrder) issues.add('เรียงตามความหนาได้ แต่ยังยืนยันลำดับต้นฉบับภายในความหนาไม่ได้');
    // Reconcile against the native report control totals, not adjusted Physical.
    // This is a source checksum control only; never display sheet + strip as one quantity.
    if (!combined && rows.every(x => x.qty !== null)) {
      const sum = rows.reduce((n,x) => n + x.qty, 0);
      if (!count(sum) || !count(r.expectedTotal) || sum !== r.expectedTotal) issues.add('ยอดแถวไม่ตรงหรือยังเทียบยอดรวมเมลไม่ได้');
      if (!r.expectedGradeTotals || !grades.every(g => count(r.expectedGradeTotals[g]) &&
          rows.filter(x => x.grade === g).reduce((n,x) => n + x.qty, 0) === r.expectedGradeTotals[g]))
        issues.add('ยอดรายเกรดยังเทียบกับท้ายเมลไม่ครบ');
    }
    rows.sort((a,b) => (a.t ?? Infinity) - (b.t ?? Infinity) || (inMailOrder ? a.ordinal - b.ordinal : 0));
    const warnings = [...issues];
    return {...base, status:warnings.length ? 'partial' : 'ready', complete:!warnings.length, rows, reason:warnings.join(' · '), issues:warnings};
  }
  const fmt = new Intl.NumberFormat('en-US', {maximumFractionDigits:12});
  const display = n => typeof n === 'number' && Number.isFinite(n) ? fmt.format(n) : '—';
  // Only validated numbers/enumerated labels reach markup. Never embed native
  // descriptions, SKU text, or customer strings here.
  function renderCells(row) {
    const unit = row?.unit === 'sheet' ? 'แผ่น' : row?.unit === 'strip' ? 'ชิ้น' : 'ไม่ทราบหน่วย';
    return '<td>' + display(row?.w) + ' × ' + display(row?.l) + ' มม.</td><td>' + display(row?.t) +
      ' มม.</td><td>' + (grades.includes(row?.grade) ? row.grade : '—') + '</td><td>' + display(row?.qty) + ' ' + unit + '</td>';
  }
  return Object.freeze({build, renderCells});
});
