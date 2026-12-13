/*!
 * 기초연금·건보 피부양자 자격 진단소 — 화면 조작
 * 입력 → 계산 → 결과·표·요약 카드. 모든 값은 브라우저 안에서만 다룹니다.
 */
(function () {
  'use strict';

  var L = window.BasicPension;
  var $ = function (id) { return document.getElementById(id); };
  var STORE_KEY = 'basicPensionLab.v1';
  var current = { 1: null, 2: null, 3: null, 4: null };
  var TAB = '1';

  function toast(msg) {
    var t = $('toast');
    if (!t) { return; }
    t.textContent = msg;
    t.classList.add('is-on');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('is-on'); }, 2400);
  }

  function digitsBefore(el) {
    var raw = el.value.slice(0, el.selectionStart || 0);
    return (raw.match(/\d/g) || []).length;
  }

  function placeCaret(el, count) {
    if (document.activeElement !== el) { return; }
    var seen = 0;
    var pos = el.value.length;
    for (var i = 0; i < el.value.length; i++) {
      if (/\d/.test(el.value[i])) {
        seen++;
        if (seen === count) { pos = i + 1; break; }
      }
    }
    try { el.setSelectionRange(pos, pos); } catch (e) { /* noop */ }
  }

  function bindMoneyInputs(root) {
    Array.prototype.forEach.call(root.querySelectorAll('input.money'), function (el) {
      el.addEventListener('input', function () {
        var caret = digitsBefore(el);
        var digits = el.value.replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '').slice(0, 12);
        el.value = digits ? L.comma(digits) : '';
        placeCaret(el, caret);
        schedule();
      });
      el.addEventListener('blur', function () { schedule(); });
    });
  }

  function readNum(id) { var el = $(id); return el ? L.num(el.value) : 0; }
  function readRaw(id) { var el = $(id); return el ? el.value : ''; }
  function readChecked(id) { var el = $(id); return !!(el && el.checked); }
  function setText(id, html) { var el = $(id); if (el) { el.innerHTML = html; } }
  function show(el, on) {
    if (!el) { return; }
    if (on) { el.removeAttribute('hidden'); } else { el.setAttribute('hidden', ''); }
  }
  function filled(id) { var el = $(id); return !!(el && el.value.replace(/[^0-9]/g, '') !== ''); }

  function kvRows(rows) {
    return rows.map(function (r) {
      var cls = r.cls ? ' ' + r.cls : '';
      return '<div class="kv-row' + cls + '"><dt>' + r.k + '</dt><dd>' + r.v + '</dd></div>';
    }).join('');
  }

  function adviceList(items) {
    if (!items.length) { return ''; }
    return items.map(function (it) {
      return '<li class="adv' + (it.kind ? ' ' + it.kind : '') + '">' + it.text + '</li>';
    }).join('');
  }

  function metersHtml(items) {
    return items.map(function (m) {
      var width = Math.max(0, Math.min(100, Math.round(m.ratio * 1000) / 10));
      var full = m.ratio >= 0.999 ? ' is-full' : '';
      return '<div class="meter"><div class="meter__top"><span class="meter__label">' + m.label +
        '</span><span class="meter__val">' + m.value + '</span></div>' +
        '<div class="meter__track"><span class="meter__fill' + full + '" style="width:' + width + '%"></span></div>' +
        (m.hint ? '<p class="meter__hint">' + m.hint + '</p>' : '') + '</div>';
    }).join('');
  }

  function tableHtml(headers, rows, highlightLast) {
    return '<thead><tr>' + headers.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (row, idx) {
        var cls = (highlightLast && idx === rows.length - 1) ? ' class="hl"' : '';
        return '<tr' + cls + '>' + row.map(function (c, i) {
          return i === 0 ? '<th>' + c + '</th>' : '<td class="num">' + c + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody>';
  }

  function emptyState(n, msg) {
    var big = $('r' + n + '-big');
    if (!big) { return; }
    big.textContent = msg;
    big.style.color = 'var(--ink-2)';
    big.style.fontSize = '26px';
    $('r' + n + '-sub').textContent = '';
    var tag = $('r' + n + '-tag');
    tag.textContent = '대기 중';
    tag.className = 'res-tag';
    setText('r' + n + '-k', '');
    setText('r' + n + '-kv', '');
    setText('r' + n + '-meters', '');
    show($('r' + n + '-meters'), false);
    setText('r' + n + '-notes', '');
    var tw = $('r' + n + '-table-wrap');
    if (tw) { show(tw, false); }
    show($('r' + n + '-actions'), false);
    current[n] = null;
  }

  /* ------------------------------------------------------------
     탭
     ------------------------------------------------------------ */
  function showTab(id, focus) {
    TAB = String(id);
    ['1', '2', '3', '4'].forEach(function (n) {
      var tab = $('tab-' + n), panel = $('panel-' + n);
      var on = n === TAB;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.setAttribute('tabindex', on ? '0' : '-1');
      tab.classList.toggle('is-on', on);
      panel.hidden = !on;
    });
    if (focus) { $('tab-' + TAB).focus(); }
    save();
    render(TAB);
  }

  function bindTabs() {
    Array.prototype.forEach.call(document.querySelectorAll('[role=tab]'), function (tab) {
      tab.addEventListener('click', function () { showTab(tab.getAttribute('data-tab')); });
      tab.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') { return; }
        e.preventDefault();
        var n = Number(TAB);
        if (e.key === 'ArrowRight') { n = n % 4 + 1; }
        else if (e.key === 'ArrowLeft') { n = (n + 2) % 4 + 1; }
        else if (e.key === 'Home') { n = 1; }
        else { n = 4; }
        showTab(n, true);
      });
    });
  }

  /* ------------------------------------------------------------
     저장·복원
     ------------------------------------------------------------ */
  var FIELDS = {
    1: ['f1-type', 'f1-income', 'f1-p1', 'f1-a1', 'f1-p2', 'f1-a2'],
    2: ['f2-type', 'f2-area', 'f2-work', 'f2-business', 'f2-pension', 'f2-other', 'f2-interest',
        'f2-general', 'f2-financial', 'f2-debt', 'f2-luxury', 'f2-membership'],
    3: ['f3-relation', 'f3-property', 'f3-married', 'f3-spouse-ok', 'f3-sibling-ok', 'f3-income',
        'f3-registered', 'f3-business', 'f3-rental', 'f3-disabled'],
    4: ['f4-type', 'f4-income']
  };

  function save() {
    try {
      var data = { tab: TAB };
      Object.keys(FIELDS).forEach(function (t) {
        data[t] = FIELDS[t].map(function (id) {
          var el = $(id);
          if (!el) { return [id, '']; }
          return [id, el.type === 'checkbox' ? (el.checked ? '1' : '0') : el.value];
        });
      });
      localStorage.setItem(STORE_KEY, JSON.stringify(data));
    } catch (e) { /* 저장이 막혀도 계산은 계속 */ }
  }

  function restore() {
    var data;
    try { data = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { data = null; }
    if (!data) { return false; }
    Object.keys(FIELDS).forEach(function (t) {
      (data[t] || []).forEach(function (pair) {
        var el = $(pair[0]);
        if (!el || pair[1] === undefined || pair[1] === '') { return; }
        if (el.type === 'checkbox') { el.checked = pair[1] === '1'; }
        else { el.value = pair[1]; }
      });
    });
    if (data.tab) { TAB = data.tab; }
    return true;
  }

  /* ------------------------------------------------------------
     가구·관계에 따른 입력 칸
     ------------------------------------------------------------ */
  function sync1() {
    var couple = readRaw('f1-type') === 'couple';
    show($('f1-couple-block'), couple);
  }

  function sync3() {
    var married = readChecked('f3-married');
    var sibling = readRaw('f3-relation') === 'sibling';
    show($('f3-spouse-line'), married);
    show($('f3-sibling-line'), sibling);
    var prop = $('f3-property');
    if (prop) {
      prop.closest('.field').querySelector('.sub').innerHTML = sibling
        ? '형제·자매는 재산세 과세표준 합 1억 8,000만원 이하이어야 합니다.'
        : '집값·공시가격이 아니라 재산세 고지서의 과세표준입니다. 주택은 공시가격 × 공정시장가액비율(60%, 1주택 43~45%)로 계산됩니다.';
    }
  }

  /* ------------------------------------------------------------
     ① 기초연금 수급액
     ------------------------------------------------------------ */
  function render1() {
    sync1();
    var type = readRaw('f1-type') || 'single';
    if (!filled('f1-income')) { emptyState(1, '소득인정액을 넣어 주세요'); return; }
    var income = readNum('f1-income');
    var p1 = readNum('f1-p1'), a1 = readNum('f1-a1');

    if (type === 'couple') {
      var c = L.couplePension({
        income: income,
        h1: { pension: p1, aPay: a1 },
        h2: { pension: readNum('f1-p2'), aPay: readNum('f1-a2') }
      });
      current[1] = c;
      var big = $('r1-big'), tag = $('r1-tag'), sub = $('r1-sub');
      big.style.color = '';
      big.style.fontSize = '';
      big.innerHTML = L.won(c.final) + '<span class="won-unit">/ 월 합계</span>';
      if (!c.eligible) {
        tag.textContent = '수급 불가';
        tag.className = 'res-tag warn';
        sub.textContent = '부부가구 선정기준액 ' + L.won(c.limit) + '를 ' + L.won(c.income - c.limit) + ' 넘었습니다.';
      } else if (c.antiApplied) {
        tag.textContent = '소득역전방지';
        tag.className = 'res-tag warn';
        sub.textContent = '본인 ' + L.won(c.final1) + ' · 배우자 ' + L.won(c.final2) + ' — 합계가 선정기준액을 넘지 않도록 조정했습니다.';
      } else if (c.h1.person.reducedByNps || c.h2.person.reducedByNps) {
        tag.textContent = '부부감액·연계감액';
        tag.className = 'res-tag';
        sub.textContent = '본인 ' + L.won(c.final1) + ' · 배우자 ' + L.won(c.final2) + ' (20% 감액 반영)';
      } else {
        tag.textContent = '부부감액';
        tag.className = 'res-tag';
        sub.textContent = '본인 ' + L.won(c.final1) + ' · 배우자 ' + L.won(c.final2) + ' — 기준연금액의 20%씩 감액';
      }

      setText('r1-meters', metersHtml([
        { label: '소득인정액 / 선정기준액', value: L.pct(c.income / c.limit), ratio: c.income / c.limit,
          hint: '선정기준액 ' + L.won(c.limit) + ' · 소득인정액 ' + L.won(c.income) },
        { label: '부부감액·연계감액 반영률', value: L.pct(c.sumBeforeAnti ? (c.sumBeforeAnti / (L.RATES.base * 2)) : 0),
          ratio: c.sumBeforeAnti / (L.RATES.base * 2),
          hint: '감액 후 합계 ' + L.won(c.sumBeforeAnti) + ' / 감액 전 699,400원' }
      ]));
      show($('r1-meters'), true);

      setText('r1-kv', kvRows([
        { k: '부부가구 선정기준액', v: L.won(c.limit) },
        { k: '소득인정액', v: L.won(c.income) },
        { k: '기준연금액(1인)', v: L.won(L.RATES.base) },
        { k: '본인 연계감액 후', v: L.won(c.h1.baseAmount) + (c.h1.person.reducedByNps ? ' (−' + L.won(c.h1.person.npsReduction) + ')' : ''), cls: 'minor' },
        { k: '배우자 연계감액 후', v: L.won(c.h2.baseAmount) + (c.h2.person.reducedByNps ? ' (−' + L.won(c.h2.person.npsReduction) + ')' : ''), cls: 'minor' },
        { k: '20% 감액 후 (본인)', v: L.won(c.h1.cutAmount), cls: 'minor' },
        { k: '20% 감액 후 (배우자)', v: L.won(c.h2.cutAmount), cls: 'minor' },
        { k: '소득역전방지 조정', v: c.antiApplied ? '−' + L.won(c.sumBeforeAnti - c.final) : '—', cls: c.antiApplied ? 'total' : 'minor' },
        { k: '최종 월 수령액 (본인)', v: L.won(c.final1), cls: 'em' },
        { k: '최종 월 수령액 (배우자)', v: L.won(c.final2), cls: 'em' },
        { k: '부부 합계 (월)', v: L.won(c.final), cls: 'total' },
        { k: '부부 합계 (연)', v: L.won(c.finalYearly), cls: 'minor' }
      ]));

      setText('r1-table', tableHtml(['계산 단계', '본인', '배우자', '합계'], [
        ['기준연금액', L.won(L.RATES.base), L.won(L.RATES.base), L.won(L.RATES.base * 2)],
        ['국민연금 연계감액', L.won(c.h1.person.npsReduction), L.won(c.h2.person.npsReduction), L.won(c.h1.person.npsReduction + c.h2.person.npsReduction)],
        ['국민연금 연계감액', L.won(c.h1.person.npsReduction), L.won(c.h2.person.npsReduction), L.won(c.h1.person.npsReduction + c.h2.person.npsReduction)],
        ['20% 부부감액', '−' + L.won(c.h1.baseAmount - c.h1.cutAmount), '−' + L.won(c.h2.baseAmount - c.h2.cutAmount), '−' + L.won((c.h1.baseAmount - c.h1.cutAmount) + (c.h2.baseAmount - c.h2.cutAmount))],
        ['소득역전방지', '—', '—', c.antiApplied ? '−' + L.won(c.sumBeforeAnti - c.final) : '—'],
        ['최종 수령액', L.won(c.final1), L.won(c.final2), L.won(c.final)]
      ], true));
      show($('r1-table-wrap'), true);

      var notes = [];
      if (!c.eligible) {
        notes.push({ kind: 'risk', text: '소득인정액이 부부가구 선정기준액을 넘으면 기초연금을 받을 수 없습니다. 다만 소득·재산 자료는 매년 바뀌므로 다음 연도에 다시 확인할 수 있습니다.' });
      }
      if (c.antiApplied) {
        notes.push({ kind: 'risk', text: '소득인정액과 기초연금을 합한 금액이 선정기준액을 넘지 않도록 ' + L.won(c.sumBeforeAnti - c.final) + '을 조정했습니다. 남은 기준이 기준연금액의 20%(69,940원) 이하이면 69,940원이 최소로 지급됩니다.' });
      }
      if (c.h1.person.over150 || c.h2.person.over150) {
        notes.push({ text: '국민연금 급여액이 52만 4,550원을 넘어 연계감액이 적용됐습니다. A급여액을 0으로 두면 감액이 계산되지 않으니 국민연금공단에서 확인하세요.' });
      }
      notes.push({ text: '부부가 모두 수급자이면 각각 20%가 감액됩니다. 한 명만 수급자이면 감액이 없고, 단독가구 기준(247만원)을 적용합니다.' });
      setText('r1-notes', adviceList(notes));
      show($('r1-actions'), true);
      return;
    }

    var r = L.singlePension({ income: income, pension: p1, aPay: a1 });
    current[1] = r;
    var bigS = $('r1-big'), tagS = $('r1-tag'), subS = $('r1-sub');
    bigS.style.color = '';
    bigS.style.fontSize = '';
    bigS.innerHTML = L.won(r.final) + '<span class="won-unit">/ 월</span>';
    if (!r.eligible) {
      tagS.textContent = '수급 불가';
      tagS.className = 'res-tag warn';
      subS.textContent = '단독가구 선정기준액 ' + L.won(r.limit) + '를 ' + L.won(r.income - r.limit) + ' 넘었습니다.';
    } else if (r.antiApplied) {
      tagS.textContent = '소득역전방지';
      tagS.className = 'res-tag warn';
      subS.textContent = '선정기준액까지 남은 ' + L.won(r.antiInversion.gap) + '만큼만 지급됩니다.';
    } else if (r.person.reducedByNps) {
      tagS.textContent = '국민연금 연계감액';
      tagS.className = 'res-tag';
      subS.textContent = '기준연금액 ' + L.won(L.RATES.base) + ' − 연계감액 ' + L.won(r.npsReduction) + ' = ' + L.won(r.final);
    } else {
      tagS.textContent = '감액 없음';
      tagS.className = 'res-tag green';
      subS.textContent = '기준연금액 ' + L.won(L.RATES.base) + ' 전액을 받습니다.';
    }

    setText('r1-meters', metersHtml([
      { label: '소득인정액 / 선정기준액', value: L.pct(r.income / r.limit), ratio: r.income / r.limit,
        hint: '선정기준액 ' + L.won(r.limit) + ' · 소득인정액 ' + L.won(r.income) },
      { label: '국민연금 연계감액', value: r.npsReduction ? '−' + L.won(r.npsReduction) : '없음',
        ratio: r.npsReduction / L.RATES.base,
        hint: r.person.methodName + (r.person.aPay ? ' · A급여 ' + L.won(r.person.aPay) : ' · A급여 0원') }
    ]));
    show($('r1-meters'), true);

    var antiCut = Math.max(0, r.person.amount - r.final);
    setText('r1-kv', kvRows([
      { k: '단독가구 선정기준액', v: L.won(r.limit) },
      { k: '소득인정액', v: L.won(r.income) },
      { k: '기준연금액', v: L.won(L.RATES.base) },
      { k: '국민연금 연계감액', v: r.npsReduction ? '−' + L.won(r.npsReduction) : '—', cls: r.npsReduction ? 'total' : 'minor' },
      { k: '소득역전방지 감액', v: antiCut ? '−' + L.won(antiCut) : '—', cls: antiCut ? 'total' : 'minor' },
      { k: '월 수령액', v: L.won(r.final), cls: 'em' },
      { k: '연 수령액', v: L.won(r.finalYearly) },
      { k: '소득인정액 + 기초연금', v: L.won(r.totalWithIncome), cls: 'minor' }
    ]));

    setText('r1-table', tableHtml(['계산 단계', '금액'], [
      ['기준연금액', L.won(L.RATES.base)],
      ['국민연금 연계감액', r.npsReduction ? '−' + L.won(r.npsReduction) : '0원'],
      ['소득역전방지 감액', antiCut ? '−' + L.won(antiCut) : '0원'],
      ['월 수령액', L.won(r.final)]
    ], true));
    show($('r1-table-wrap'), true);

    var notes1 = [];
    if (!r.eligible) {
      notes1.push({ kind: 'risk', text: '소득인정액이 선정기준액을 넘으면 지급 대상이 아닙니다. 재산·소득이 줄면 다음 조사에서 다시 판정받을 수 있습니다.' });
    }
    if (r.antiApplied) {
      notes1.push({ kind: 'risk', text: '소득인정액과 기초연금을 합해 선정기준액을 넘지 않도록 조정했습니다. 남은 기준이 34,970원 이하이면 34,970원이 최소로 지급됩니다.' });
    }
    if (p1 > L.RATES.nps150 && a1 === 0) {
      notes1.push({ kind: 'risk', text: '국민연금이 52만 4,550원을 넘는데 A급여액이 0원이면 실제보다 많이 나옵니다. 국민연금공단(1355)의 A급여액을 넣어 다시 계산하세요.' });
    }
    if (p1 > L.RATES.nps200) {
      notes1.push({ text: '국민연금이 69만 9,400원을 넘어 A급여 산식만 적용됩니다. A급여가 262,270원 이하이면 감액이 없습니다.' });
    } else if (p1 > L.RATES.nps150) {
      notes1.push({ text: '국민연금 52만 4,550원 초과~69만 9,400원 이하 구간은 「기준연금액의 250% − 국민연금」과 A급여 산식 중 큰 금액을 적용합니다.' });
    }
    notes1.push({ text: '기초연금액의 10원 미만은 절사합니다. 실제 결정액과 10원 단위에서 차이가 날 수 있습니다.' });
    setText('r1-notes', adviceList(notes1));
    show($('r1-actions'), true);
  }

  /* ------------------------------------------------------------
     ② 소득인정액
     ------------------------------------------------------------ */
  function render2() {
    var any = ['f2-work', 'f2-business', 'f2-pension', 'f2-other', 'f2-interest',
      'f2-general', 'f2-financial', 'f2-debt', 'f2-luxury', 'f2-membership'].some(filled);
    if (!any) { emptyState(2, '소득과 재산을 넣어 주세요'); return; }

    var r = L.incomeRecognized({
      work: readNum('f2-work'), business: readNum('f2-business'), publicPension: readNum('f2-pension'),
      other: readNum('f2-other'), interest: readNum('f2-interest'), general: readNum('f2-general'),
      financial: readNum('f2-financial'), debt: readNum('f2-debt'), luxury: readNum('f2-luxury'),
      membership: readNum('f2-membership'), area: readRaw('f2-area')
    });
    var e = L.eligibility(r.total, readRaw('f2-type'));
    current[2] = { r: r, e: e };

    var big = $('r2-big'), tag = $('r2-tag'), sub = $('r2-sub');
    big.style.color = '';
    big.style.fontSize = '';
    big.innerHTML = L.won(r.total) + '<span class="won-unit">/ 월</span>';
    tag.textContent = e.eligible ? '수급 가능' : '기준 초과';
    tag.className = 'res-tag ' + (e.eligible ? 'green' : 'warn');
    sub.textContent = e.typeName + ' 선정기준액 ' + L.won(e.limit) + ' 대비 ' + L.pct(e.ratio) +
      (e.eligible ? ' · 남은 여유 ' + L.won(e.gap) : ' · ' + L.won(e.over) + ' 초과');

    setText('r2-meters', metersHtml([{
      label: '소득인정액 / 선정기준액',
      value: L.pct(e.ratio),
      ratio: e.ratio,
      hint: e.eligible ? '기준 안에 들어옵니다' : '기준을 ' + L.won(e.over) + ' 넘습니다'
    }]));
    show($('r2-meters'), true);

    setText('r2-kv', kvRows([
      { k: '월 소득평가액', v: L.won(r.incomeEval) },
      { k: '재산의 월 소득환산액', v: L.won(r.assetEval) },
      { k: '월 소득인정액', v: L.won(r.total), cls: 'total' },
      { k: '선정기준액', v: L.won(e.limit) },
      { k: '판정', v: e.eligible ? '수급 가능' : '기준 초과', cls: 'em' },
      { k: e.eligible ? '남은 여유' : '초과액', v: L.won(Math.abs(e.gap)), cls: 'minor' }
    ]));

    setText('r2-table', tableHtml(['항목', '금액'], [
      ['근로소득 평가 (116만원 공제 후 70%)', L.won(r.workEval)],
      ['사업소득', L.won(r.business)],
      ['공적연금', L.won(r.publicPension)],
      ['기타소득', L.won(r.other)],
      ['이자소득 평가 (월 4만원 공제)', L.won(r.interestEval)],
      ['일반재산 − 기본재산액', L.won(r.generalAfter)],
      ['금융재산 − 2,000만원', L.won(r.financialAfter)],
      ['부채 차감 후 재산', L.won(r.assetBase)],
      ['재산 × 4% ÷ 12', L.won(r.assetMonthly)],
      ['고급자동차·회원권', L.won(r.luxury + r.membership)],
      ['월 소득인정액', L.won(r.total)]
    ], true));
    show($('r2-table-wrap'), true);

    var notes = [];
    if (!e.eligible) {
      notes.push({ kind: 'risk', text: '선정기준액을 ' + L.won(e.over) + ' 넘습니다. 재산을 소득으로 환산한 금액이 크다면 부채·기본재산 공제가 제대로 반영됐는지 확인하세요.' });
    } else {
      notes.push({ kind: 'good', text: '선정기준액 안에 들어옵니다. 실제 결정은 공단의 금융정보 조회와 재산 시가표준액 확인을 거칩니다.' });
    }
    if (r.luxury > 0) {
      notes.push({ kind: 'risk', text: '차량가액 4,000만원 이상 고급자동차는 기본재산 공제 없이 가액 전액이 월 소득인정액에 더해집니다. 차령 10년 이상·생업용·압류 차량은 예외입니다.' });
    }
    if (readNum('f2-work') > 0) {
      notes.push({ text: '근로소득은 월 116만원을 공제한 뒤 70%만 반영합니다. 116만원 이하이면 근로소득 평가액이 0원입니다.' });
    }
    notes.push({ text: '재산의 소득환산율은 연 4%입니다. 같은 재산이라도 대도시·중소도시·농어촌의 기본재산 공제액에 따라 결과가 달라집니다.' });
    setText('r2-notes', adviceList(notes));
    show($('r2-actions'), true);
  }

  /* ------------------------------------------------------------
     ③ 피부양자
     ------------------------------------------------------------ */
  function render3() {
    sync3();
    if (!filled('f3-income') && !filled('f3-property')) { emptyState(3, '소득과 재산을 넣어 주세요'); return; }
    var r = L.dependentCheck({
      relation: readRaw('f3-relation'), income: readNum('f3-income'), property: readNum('f3-property'),
      businessRegistered: readRaw('f3-registered') === 'yes', businessIncome: readNum('f3-business'),
      rentalIncome: readNum('f3-rental'), married: readChecked('f3-married'),
      spouseOk: readChecked('f3-spouse-ok'), siblingOk: readChecked('f3-sibling-ok'),
      disabled: readChecked('f3-disabled')
    });
    current[3] = r;

    var big = $('r3-big'), tag = $('r3-tag'), sub = $('r3-sub');
    big.style.color = r.verdict === 'lose' ? 'var(--warn)' : '';
    big.style.fontSize = '28px';
    big.textContent = r.verdict === 'lose' ? '탈락 위험 ' + r.failCount + '가지' : '유지 가능';
    tag.textContent = r.verdict === 'lose' ? '기준 미충족' : '요건 충족';
    tag.className = 'res-tag ' + (r.verdict === 'lose' ? 'warn' : 'green');
    sub.textContent = r.relationName + ' · 연 소득 ' + L.won(r.income) + ' · 재산세 과표 ' + L.won(r.property);

    setText('r3-kv', kvRows([
      { k: '소득 기준 (연 2,000만원)', v: L.won(r.income) + (r.incomeRoom >= 0 ? ' · 여유 ' + L.won(r.incomeRoom) : ' · 초과 ' + L.won(-r.incomeRoom)), cls: r.incomeRoom >= 0 ? 'minor' : 'total' },
      { k: r.relation === 'sibling' ? '재산 기준 (1.8억원)' : '재산 기준 (5.4억·9억원)', v: L.won(r.property) + (r.propertyRoom >= 0 ? ' · 여유 ' + L.won(r.propertyRoom) : ' · 초과 ' + L.won(-r.propertyRoom)), cls: r.propertyRoom >= 0 ? 'minor' : 'total' },
      { k: '사업소득', v: L.won(r.business) + (r.rental ? ' (주택임대 ' + L.won(r.rental) + ')' : ''), cls: 'minor' },
      { k: '판정', v: r.verdict === 'lose' ? '탈락 위험' : '유지 가능', cls: 'em' }
    ]));

    var items = r.checks.map(function (c) {
      return { kind: c.status === 'fail' ? 'risk' : 'good', text: (c.status === 'fail' ? '✗ ' : '✓ ') + c.label + ' — ' + c.detail };
    });
    setText('r3-notes', adviceList(items));
    show($('r3-actions'), true);
  }

  /* ------------------------------------------------------------
     ④ 2027 개편
     ------------------------------------------------------------ */
  function render4() {
    if (!filled('f4-income')) { emptyState(4, '소득인정액을 넣어 주세요'); return; }
    var r = L.reform2027({ income: readNum('f4-income'), type: readRaw('f4-type') });
    current[4] = r;

    var big = $('r4-big'), tag = $('r4-tag'), sub = $('r4-sub');
    big.style.color = '';
    big.style.fontSize = '';
    big.innerHTML = L.won(r.monthly) + '<span class="won-unit">/ 월' + (r.type === 'couple' ? ' 합계' : '') + '</span>';
    tag.textContent = '미확정 · ' + r.tier + '구간';
    tag.className = 'res-tag warn';
    sub.textContent = '기준연금액 ' + L.won(r.base) + (r.type === 'couple'
      ? ' × 2명 × ' + L.pct(1 - r.coupleCut) + ' = ' + L.won(r.monthly)
      : ' (감액 없음)') + ' · 2027년 4월부터(개편안)';

    setText('r4-kv', kvRows([
      { k: '소득 구간', v: r.tierName, cls: 'em' },
      { k: '구간별 기준연금액', v: L.won(r.base) },
      { k: '부부 감액률', v: r.type === 'couple' ? L.pct(r.coupleCut) : '—', cls: 'minor' },
      { k: '1인당 월 예상액', v: L.won(r.each) },
      { k: '월 예상액' + (r.type === 'couple' ? ' (합계)' : ''), v: L.won(r.monthly), cls: 'total' },
      { k: '연 예상액', v: L.won(r.yearly) },
      { k: '2026년 선정기준액', v: L.won(r.limit) + ' (' + (r.eligible ? '기준 안' : '기준 초과') + ')', cls: 'minor' }
    ]));

    setText('r4-table', tableHtml(['구간', '기준연금액(단독)', '부부 합계(예상)'], L.reformRows().map(function (row) {
      return [row.tier + ' · ' + row.range, L.won(row.single), L.won(row.couple) + ' (' + row.cut + ')'];
    }), false));
    show($('r4-table-wrap'), true);

    var notes = [];
    notes.push({ kind: 'risk', text: '2026년 12월 7일 국회 보건복지위를 통과한 개정안 기준입니다. 법제사법위원회·본회의 의결과 2027년 선정기준액·구간 경계 고시 전까지는 확정된 금액이 아닙니다.' });
    notes.push({ text: '2027년 1~3월은 2026년과 같은 34만 9,700원으로 지급하고, 소득 하위 45%에는 물가 인상분(월 9,090원 추정)을 소급합니다.' });
    if (r.type === 'couple' && r.tier <= 2) {
      notes.push({ kind: 'good', text: '소득 하위 45% 이하 부부는 감액률이 20%에서 10%로 낮아져 1구간은 월 68만 4,000원, 2구간은 약 64만 5,800원이 됩니다.' });
    }
    notes.push({ text: '국민연금 연계감액과 소득역전방지 감액은 2027년에도 별도로 적용됩니다. 이 미리보기는 구간별 기준연금액과 부부감액만 반영했습니다.' });
    setText('r4-notes', adviceList(notes));
    show($('r4-actions'), true);
  }

  function render(tab) {
    tab = String(tab);
    if (tab === '1') { render1(); }
    else if (tab === '2') { render2(); }
    else if (tab === '3') { render3(); }
    else if (tab === '4') { render4(); }
  }

  var timer = null;
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(function () {
      save();
      render(TAB);
    }, 120);
  }

  /* ------------------------------------------------------------
     결과 복사·요약 카드
     ------------------------------------------------------------ */
  function copyResult(tab) {
    var r = current[tab];
    if (!r) { toast('먼저 값을 넣어 주세요'); return; }
    var lines = [];
    if (tab === '1') {
      if (r.type === 'couple') {
        lines = [
          '[기초연금·건보 피부양자 진단소] 부부가구',
          '소득인정액: ' + L.won(r.income) + ' / 선정기준액 ' + L.won(r.limit),
          '본인: ' + L.won(r.final1) + ' · 배우자: ' + L.won(r.final2),
          '부부 합계: ' + L.won(r.final) + ' / 연 ' + L.won(r.finalYearly),
          '2026년 기준 참고용 · ydnhayla.github.io/basic-pension-lab'
        ];
      } else {
        lines = [
          '[기초연금·건보 피부양자 진단소] 단독가구',
          '소득인정액: ' + L.won(r.income) + ' / 선정기준액 ' + L.won(r.limit),
          '기준연금액: ' + L.won(L.RATES.base),
          '국민연금 연계감액: ' + L.won(r.npsReduction),
          '소득역전방지 감액: ' + L.won(Math.max(0, r.person.amount - r.final)),
          '월 수령액: ' + L.won(r.final) + ' / 연 ' + L.won(r.finalYearly),
          '2026년 기준 참고용 · ydnhayla.github.io/basic-pension-lab'
        ];
      }
    } else if (tab === '2') {
      lines = [
        '[기초연금·건보 피부양자 진단소] 소득인정액',
        '소득평가액: ' + L.won(r.r.incomeEval),
        '재산의 월 소득환산액: ' + L.won(r.r.assetEval),
        '월 소득인정액: ' + L.won(r.r.total),
        '선정기준액: ' + L.won(r.e.limit) + ' (' + (r.e.eligible ? '수급 가능' : '기준 초과') + ')',
        '2026년 기준 참고용 · ydnhayla.github.io/basic-pension-lab'
      ];
    } else if (tab === '3') {
      lines = [
        '[기초연금·건보 피부양자 진단소] 피부양자 자격',
        '관계: ' + r.relationName + ' / 연 소득 ' + L.won(r.income) + ' / 재산세 과표 ' + L.won(r.property),
        '판정: ' + (r.verdict === 'lose' ? '탈락 위험 ' + r.failCount + '가지' : '유지 가능')
      ].concat(r.checks.map(function (c) {
        return (c.status === 'fail' ? '✗ ' : '✓ ') + c.label + ' — ' + c.detail;
      }), ['2026년 기준 참고용 · ydnhayla.github.io/basic-pension-lab']);
    } else {
      lines = [
        '[기초연금·건보 피부양자 진단소] 2027년 4월 개편안 미리보기(미확정)',
        '구간: ' + r.tierName + ' / 소득인정액 ' + L.won(r.income),
        '기준연금액: ' + L.won(r.base) + ' / 부부감액 ' + L.pct(r.coupleCut),
        '월 예상액: ' + L.won(r.monthly) + ' / 연 ' + L.won(r.yearly),
        '2026.12.7. 복지위 통과안 · ydnhayla.github.io/basic-pension-lab'
      ];
    }
    var text = lines.join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('결과를 복사했습니다'); },
        function () { fallbackCopy(text); });
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast('결과를 복사했습니다'); }
    catch (e) { toast('복사가 막혔습니다. 화면에서 직접 선택해 주세요'); }
    document.body.removeChild(ta);
  }

  function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
    var words = String(text).split(' ');
    var line = '';
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, y);
        line = words[i];
        y += lineHeight;
      } else {
        line = test;
      }
    }
    if (line) { ctx.fillText(line, x, y); }
    return y;
  }

  function cardContent(tab) {
    var r = current[tab];
    if (tab === '1') {
      if (r.type === 'couple') {
        return {
          title: '부부 기초연금', sub: '2026년 기준 · 부부가구',
          head: '소득인정액 ' + L.won(r.income) + ' · 선정기준액 ' + L.won(r.limit),
          big: '월 ' + L.won(r.final),
          lines: [['본인', L.won(r.final1)], ['배우자', L.won(r.final2)], ['부부 합계', L.won(r.final)], ['연 수령액', L.won(r.finalYearly)]]
        };
      }
      return {
        title: '기초연금 수급액', sub: '2026년 기준 · 단독가구',
        head: '소득인정액 ' + L.won(r.income) + ' · 선정기준액 ' + L.won(r.limit),
        big: '월 ' + L.won(r.final),
        lines: [['기준연금액', L.won(L.RATES.base)], ['국민연금 연계감액', '−' + L.won(r.npsReduction)], ['소득역전방지 감액', '−' + L.won(Math.max(0, r.person.amount - r.final))], ['연 수령액', L.won(r.finalYearly)]]
      };
    }
    if (tab === '2') {
      return {
        title: '소득인정액 진단', sub: '2026년 기준 · ' + (r.e.type === 'couple' ? '부부가구' : '단독가구'),
        head: r.r.areaName + ' · 선정기준액 ' + L.won(r.e.limit),
        big: '월 ' + L.won(r.r.total),
        lines: [['소득평가액', L.won(r.r.incomeEval)], ['재산 환산액', L.won(r.r.assetEval)], ['판정', r.e.eligible ? '수급 가능' : '기준 초과'], [r.e.eligible ? '남은 여유' : '초과액', L.won(Math.abs(r.e.gap))]]
      };
    }
    if (tab === '3') {
      return {
        title: '건보 피부양자', sub: '2026년 기준 · ' + r.relationName,
        head: '연 소득 ' + L.won(r.income) + ' · 재산세 과표 ' + L.won(r.property),
        big: r.verdict === 'lose' ? '탈락 위험 ' + r.failCount + '가지' : '유지 가능',
        lines: r.checks.slice(0, 4).map(function (c) { return [(c.status === 'fail' ? '✗ ' : '✓ ') + c.label, c.detail]; })
      };
    }
    return {
      title: '2027년 개편 미리보기', sub: '미확정 · 2026.12.7. 복지위 통과안',
      head: r.tierName + ' · 소득인정액 ' + L.won(r.income),
      big: '월 ' + L.won(r.monthly),
      lines: [['기준연금액', L.won(r.base)], ['부부 감액률', r.type === 'couple' ? L.pct(r.coupleCut) : '—'], ['1인당', L.won(r.each)], ['연 예상액', L.won(r.yearly)]]
    };
  }

  function saveCard(tab) {
    tab = String(tab);
    var r = current[tab];
    if (!r) { toast('먼저 값을 넣어 주세요'); return; }
    var canvas = $('canvas-' + tab);
    if (!canvas) { return; }
    var W = 1080, H = 1350;
    var ctx = canvas.getContext('2d');
    var grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#f9f4e8');
    grad.addColorStop(1, '#f5efe1');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#234b5e';
    ctx.fillRect(0, 0, W, 18);
    ctx.fillStyle = '#1e2434';
    ctx.fillRect(0, 18, W, 10);
    ctx.fillStyle = '#c1913a';
    ctx.fillRect(0, 28, W, 4);

    ctx.fillStyle = '#c1913a';
    ctx.fillRect(72, 96, 16, 16);
    ctx.font = '700 26px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    ctx.fillText('BASIC PENSION LAB · 2026', 106, 112);

    var c = cardContent(tab);
    ctx.fillStyle = '#1e2434';
    ctx.font = '800 58px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    ctx.fillText(c.title, 72, 206);
    ctx.fillStyle = '#234b5e';
    ctx.font = '700 36px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    ctx.fillText(c.sub, 72, 260);

    ctx.fillStyle = '#4d566c';
    ctx.font = '700 27px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    ctx.fillText(c.head, 72, 336);

    ctx.fillStyle = '#234b5e';
    var bigSize = 78;
    ctx.font = '800 ' + bigSize + 'px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    while (ctx.measureText(c.big).width > W - 144 && bigSize > 36) {
      bigSize -= 4;
      ctx.font = '800 ' + bigSize + 'px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    }
    ctx.fillText(c.big, 72, 424);

    ctx.strokeStyle = 'rgba(30,36,52,.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(72, 472);
    ctx.lineTo(W - 72, 472);
    ctx.stroke();

    var y = 536;
    c.lines.forEach(function (row, i) {
      ctx.fillStyle = i === c.lines.length - 1 ? '#1e2434' : '#4d566c';
      ctx.font = '600 29px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
      var label = row[0];
      if (ctx.measureText(label).width > W - 430) {
        label = label.slice(0, 16) + '…';
      }
      ctx.fillText(label, 72, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = i === c.lines.length - 1 ? '#a83f2c' : '#1e2434';
      ctx.font = '800 31px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
      var val = row[1];
      while (ctx.measureText(val).width > 360 && val.length > 4) {
        val = val.slice(0, -2);
      }
      ctx.fillText(val, W - 72, y);
      ctx.textAlign = 'left';
      ctx.strokeStyle = 'rgba(30,36,52,.08)';
      ctx.beginPath();
      ctx.moveTo(72, y + 24);
      ctx.lineTo(W - 72, y + 24);
      ctx.stroke();
      y += 88;
    });

    ctx.fillStyle = '#fdf4e2';
    ctx.fillRect(72, y + 18, W - 144, 150);
    ctx.strokeStyle = 'rgba(193,145,58,.4)';
    ctx.lineWidth = 2;
    ctx.strokeRect(72, y + 18, W - 144, 150);
    ctx.fillStyle = '#6a4d1c';
    ctx.font = '600 23px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    wrapText(ctx, '2026년 기준 참고용 시뮬레이션입니다. 실제 결정은 국민연금공단·국민건강보험공단이 소득·재산을 조회해 하며, 이 도구는 행정·법률 자문이 아닙니다.', 96, y + 66, W - 192, 32);

    ctx.fillStyle = '#4d566c';
    ctx.font = '600 23px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    ctx.fillText('ydnhayla.github.io/basic-pension-lab', 72, H - 96);
    ctx.textAlign = 'right';
    ctx.fillText('무료 · 서버 전송 0건', W - 72, H - 96);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6f7789';
    ctx.font = '500 20px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    ctx.fillText('입력값은 브라우저 밖으로 나가지 않습니다.', 72, H - 54);

    try {
      var url = canvas.toDataURL('image/png');
      var a = document.createElement('a');
      a.href = url;
      a.download = 'basic-pension-' + tab + '.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast('요약 카드를 저장했습니다');
    } catch (e) {
      toast('이미지를 저장하지 못했습니다');
    }
  }

  /* ------------------------------------------------------------
     초기화·예시
     ------------------------------------------------------------ */
  var DEFAULTS = {
    1: { 'f1-type': 'single', 'f1-income': '', 'f1-p1': '', 'f1-a1': '', 'f1-p2': '', 'f1-a2': '' },
    2: { 'f2-type': 'single', 'f2-area': 'metro', 'f2-work': '', 'f2-business': '', 'f2-pension': '',
         'f2-other': '', 'f2-interest': '', 'f2-general': '', 'f2-financial': '', 'f2-debt': '',
         'f2-luxury': '', 'f2-membership': '' },
    3: { 'f3-relation': 'parent', 'f3-property': '', 'f3-married': false, 'f3-spouse-ok': false,
         'f3-sibling-ok': false, 'f3-income': '', 'f3-registered': 'none', 'f3-business': '',
         'f3-rental': '', 'f3-disabled': false },
    4: { 'f4-type': 'single', 'f4-income': '' }
  };

  var DEMO = {
    1: { 'f1-type': 'single', 'f1-income': 1400000, 'f1-p1': 600000, 'f1-a1': 300000, 'f1-p2': '', 'f1-a2': '' },
    2: { 'f2-type': 'single', 'f2-area': 'metro', 'f2-work': 2000000, 'f2-business': '',
         'f2-pension': 400000, 'f2-other': '', 'f2-interest': 50000, 'f2-general': 300000000,
         'f2-financial': 50000000, 'f2-debt': 50000000, 'f2-luxury': '', 'f2-membership': '' },
    3: { 'f3-relation': 'parent', 'f3-property': 500000000, 'f3-married': false, 'f3-spouse-ok': false,
         'f3-sibling-ok': false, 'f3-income': 18000000, 'f3-registered': 'none', 'f3-business': '',
         'f3-rental': '', 'f3-disabled': false },
    4: { 'f4-type': 'single', 'f4-income': 400000 }
  };

  function applyValues(map) {
    Object.keys(map).forEach(function (id) {
      var el = $(id);
      if (!el) { return; }
      var v = map[id];
      if (el.type === 'checkbox') { el.checked = !!v; return; }
      el.value = (v === '' || v === null || v === undefined) ? '' : (typeof v === 'number' ? L.comma(v) : v);
    });
    sync1();
    sync3();
    schedule();
  }

  function bindActions() {
    ['1', '2', '3', '4'].forEach(function (n) {
      var demoBtn = $('demo-' + n), resetBtn = $('reset-' + n), printBtn = $('print-' + n);
      var copyBtn = $('copy-' + n), cardBtn = $('card-' + n);
      if (demoBtn) { demoBtn.addEventListener('click', function () { applyValues(DEMO[n]); toast('예시 값을 넣었습니다'); }); }
      if (resetBtn) {
        resetBtn.addEventListener('click', function () {
          applyValues(DEFAULTS[n]);
          current[n] = null;
          render(n);
          toast('입력값을 지웠습니다');
        });
      }
      if (printBtn) { printBtn.addEventListener('click', function () { window.print(); }); }
      if (copyBtn) { copyBtn.addEventListener('click', function () { copyResult(n); }); }
      if (cardBtn) { cardBtn.addEventListener('click', function () { saveCard(n); }); }
    });
  }

  /* ------------------------------------------------------------
     시작
     ------------------------------------------------------------ */
  function init() {
    if (!L) { return; }
    var had = restore();
    bindTabs();
    bindMoneyInputs(document);
    bindActions();
    Array.prototype.forEach.call(document.querySelectorAll('select'), function (n) {
      n.addEventListener('change', function () {
        if (n.id === 'f1-type') { sync1(); }
        if (n.id === 'f3-relation') { sync3(); }
        schedule();
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll('input[type=checkbox]'), function (n) {
      n.addEventListener('change', function () { sync3(); schedule(); });
    });
    sync1();
    sync3();
    if (!had) {
      applyValues(DEFAULTS[1]);
      applyValues(DEFAULTS[2]);
      applyValues(DEFAULTS[3]);
      applyValues(DEFAULTS[4]);
    }
    showTab(TAB, false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
