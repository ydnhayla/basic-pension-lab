/*!
 * 기초연금·건보 피부양자 자격 진단소 — 계산 엔진
 * 기준: 2026년 1월 1일 시행 기준연금액·선정기준액 (2026년 12월 13일 확인)
 * 순수 함수만 두고 화면과 분리했습니다.
 *
 * 근거:
 *  - 기초연금법 제3조·제5조·제5조의2·제8조, 같은 법 시행령 제10조·제11조
 *  - 「기초연금 지급대상자 선정기준액, 기준연금액 및 소득인정액 산정 세부기준에
 *    관한 고시」(보건복지부고시 제2026-156호, 2026.7.30. 시행)
 *    제2조 선정기준액 단독 2,470,000원·부부 3,952,000원 / 제3조 기준연금액 349,700원
 *  - 「국민건강보험법」 제5조, 같은 법 시행령 제41조·제42조, 시행규칙 제2조 별표 1·1의2
 *  - 국민건강보험공단 「2026년도 보험료율 인상 안내」: 건강보험료율 7.19%,
 *    장기요양보험료율 0.9448%, 지역가입자 재산보험료부과점수당 211.5원
 *  - 2027년 기초연금법 일부개정안(2026.12.7. 국회 보건복지위 통과, 법사위·본회의 전)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.BasicPension = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ASOF = '2026년 기준 (2026.12.13. 확인)';

  /* ============================================================
     2026년 기준값
     ============================================================ */
  var RATES = {
    base: 349700,                 // 2026년 기준연금액
    single: 2470000,              // 단독가구 선정기준액
    couple: 3952000,              // 부부가구 선정기준액
    nps150: 524550,               // 기준연금액의 150% (연계감액 검토 시작)
    nps200: 699400,               // 기준연금액의 200%
    nps250: 874250,               // 기준연금액의 250%
    addon: 174850,                // 부가연금액 = 기준연금액의 1/2
    aBoundary: 262270,            // 사업안내상 A급여 경계(기준연금액의 75%)
    minPension: 34970,            // 기준연금액의 10% (소득역전방지 최소)
    coupleMin: 69940,             // 기준연금액의 20% (부부 소득역전방지 최소)
    coupleCut: 0.2,               // 부부 동시 수급 20% 감액
    workDeduct: 1160000,          // 근로소득 기본공제(월)
    workRate: 0.7,                // 근로소득 평가율
    interestDeduct: 40000,        // 이자소득 월 공제
    financialDeduct: 20000000,    // 금융재산 공제
    assetRate: 0.04,              // 재산의 소득환산율(연 4%)
    luxuryCar: 40000000,          // 고급자동차 기준(차량가액)
    healthRate: 0.0719,           // 2026년 건강보험료율
    ltcRate: 0.009448,            // 2026년 소득 대비 장기요양보험료율
    ltcFactor: 0.1314,            // 건강보험료 대비 장기요양보험료율
    pointValue: 211.5,            // 지역가입자 재산 점수당 금액
    depIncome: 20000000,          // 피부양자 소득 합계 기준(연)
    depIncomeHigh: 10000000,      // 재산과표 5.4억 초과~9억 이하 소득 기준(연)
    depBusiness: 5000000,         // 사업소득 500만원 예외
    depProperty: 540000000,       // 재산세 과표 5.4억
    depPropertyHigh: 900000000,   // 재산세 과표 9억
    depSibling: 180000000         // 형제자매 재산세 과표 1.8억
  };

  var AREA = {
    metro: { name: '대도시', base: 135000000 },
    city: { name: '중소도시', base: 85000000 },
    rural: { name: '농어촌', base: 72500000 }
  };

  // 2027년 4월 개편안(법안 통과 전). 2026.12.7. 복지위 의결 기준.
  var REFORM = {
    tier1: 380000,
    tier2: 358790,
    tier3: 349700,
    cutLow: 0.1,                  // 소득 하위 45% 이하 부부 감액 10%
    cutHigh: 0.2,
    b1: 512848,                   // 2026년 기준중위소득 20%(1인가구) — 2027년 경계 미고시
    b2: 1025695                   // 2026년 기준중위소득 40%
  };

  /* ============================================================
     숫자·표기 도구
     ============================================================ */
  function num(v) {
    if (typeof v === 'number') { return isFinite(v) ? v : 0; }
    if (v === null || v === undefined) { return 0; }
    var s = String(v).replace(/[^0-9.\-]/g, '');
    var n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, num(v))); }
  function round(n) { return Math.round(num(n)); }
  function floor10(n) { return Math.floor(num(n) / 10) * 10; }
  function comma(n) {
    var v = Math.floor(num(n));
    return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function won(n) { return comma(n) + '원'; }
  function manwon(n) {
    var v = round(num(n));
    if (Math.abs(v) >= 100000000) { return eok(v) + '원'; }
    return comma(Math.round(v / 10000)) + '만원';
  }
  function eok(n) {
    var v = round(num(n));
    var neg = v < 0;
    v = Math.abs(v);
    var e = Math.floor(v / 100000000);
    var man = Math.floor((v % 100000000) / 10000);
    var out = '';
    if (e) { out += e + '억'; }
    if (man) { out += (out ? ' ' : '') + comma(man) + '만'; }
    if (!out) { out = comma(v); }
    return (neg ? '-' : '') + out;
  }
  function pct(x, digits) {
    var d = digits === undefined ? 1 : digits;
    return String(Math.round(num(x) * Math.pow(10, d) * 100) / Math.pow(10, d)) + '%';
  }

  /* ============================================================
     ① 기초연금액 — 국민연금 연계감액
     ============================================================ */
  // A급여 산식: min(B, max(B - 2/3 × A급여, 0) + B/2)
  function aFormula(aPay) {
    var a = Math.max(0, num(aPay));
    var inner = Math.max(0, RATES.base - (2 / 3) * a);
    return Math.min(RATES.base, floor10(inner + RATES.addon));
  }

  /**
   * 한 사람의 감액 전 기초연금액
   * @param {Object} input { pension: 국민연금 월 급여액(부양가족연금 제외), aPay: A급여액 }
   */
  function personPension(input) {
    var i = input || {};
    var nps = Math.max(0, num(i.pension));
    var aPay = Math.max(0, num(i.aPay));
    var a = aFormula(aPay);
    var amount = RATES.base;
    var method = 'none';
    var capped = false;

    if (nps > RATES.nps200) {
      amount = a;
      method = 'aFormula';
    } else if (nps > RATES.nps150) {
      var calc250 = RATES.nps250 - nps;
      if (a > calc250) { amount = a; method = 'aFormula'; }
      else { amount = calc250; method = 'nps250'; }
    }

    amount = Math.max(RATES.addon, Math.min(RATES.base, floor10(amount)));
    var reducedByNps = amount < RATES.base;
    var aReductionActive = aPay > 0 && a < RATES.base;

    return {
      nps: nps,
      aPay: aPay,
      amount: amount,
      method: method,
      methodName: method === 'none' ? '감액 없음' : (method === 'nps250' ? '기준연금액 250% − 국민연금' : 'A급여 산식'),
      npsReduction: RATES.base - amount,
      reducedByNps: reducedByNps,
      aAmount: a,
      aReductionActive: aReductionActive,
      aBoundary: RATES.aBoundary,
      over150: nps > RATES.nps150,
      over200: nps > RATES.nps200,
      cappedAtBase: floor10(amount) >= RATES.base
    };
  }

  /* ============================================================
     소득역전방지 감액
     ============================================================ */
  function antiInversion(amount, income, limit, isCouple) {
    var p = Math.max(0, num(amount));
    var inc = Math.max(0, num(income));
    var l = Math.max(0, num(limit));
    var min = isCouple ? RATES.coupleMin : RATES.minPension;
    if (inc > l) {
      return { amount: 0, rule: 'notEligible', gap: 0, applied: false, minimumApplied: false };
    }
    var gap = l - inc;
    var ruleAmount = gap <= min ? min : gap;
    var final = Math.min(p, ruleAmount);
    return {
      amount: floor10(final),
      rule: 'antiInversion',
      gap: gap,
      ruleAmount: ruleAmount,
      applied: final < p,
      minimumApplied: gap <= min && final >= min,
      cappedAtPension: ruleAmount > p
    };
  }

  /* ============================================================
     ① 단독가구
     ============================================================ */
  function singlePension(input) {
    var i = input || {};
    var income = Math.max(0, num(i.income));
    var person = personPension({ pension: i.pension, aPay: i.aPay });
    var limit = RATES.single;
    var eligible = income <= limit;
    var after = eligible ? antiInversion(person.amount, income, limit, false) : { amount: 0, applied: false };
    var final = eligible ? after.amount : 0;
    return {
      type: 'single',
      typeName: '단독가구',
      limit: limit,
      income: income,
      eligible: eligible,
      person: person,
      baseAmount: person.amount,
      npsReduction: person.npsReduction,
      antiInversion: after,
      antiApplied: !!after.applied,
      final: final,
      finalMonthly: final,
      finalYearly: final * 12,
      totalWithIncome: income + final
    };
  }

  /* ============================================================
     ② 부부가구
     ============================================================ */
  function couplePerson(input) {
    var p = personPension(input);
    var cut = floor10(p.amount * (1 - RATES.coupleCut));
    return {
      person: p,
      baseAmount: p.amount,
      cutAmount: cut,
      cutOff: p.amount - cut
    };
  }

  function distribute(total, a1, a2) {
    var sum = a1 + a2;
    var s1 = sum ? a1 / sum : 0.5;
    var f1 = floor10(total * s1);
    var f2 = total - f1;
    var minApplied = false;
    if (f1 < RATES.minPension) { f1 = RATES.minPension; f2 = total - f1; minApplied = true; }
    if (f2 < RATES.minPension) { f2 = RATES.minPension; f1 = total - f2; minApplied = true; }
    return { p1: f1, p2: f2, minApplied: minApplied };
  }

  function couplePension(input) {
    var i = input || {};
    var income = Math.max(0, num(i.income));
    var h1 = couplePerson(i.h1 || {});
    var h2 = couplePerson(i.h2 || {});
    var sum = h1.cutAmount + h2.cutAmount;
    var limit = RATES.couple;
    var eligible = income <= limit;
    var gap = limit - income;
    var total = eligible ? sum : 0;
    var antiApplied = false;
    var minimumApplied = false;

    if (eligible && income + sum > limit) {
      antiApplied = true;
      if (gap <= RATES.coupleMin) {
        total = RATES.coupleMin;
        minimumApplied = true;
      } else {
        total = Math.min(sum, gap);
      }
    }
    total = Math.max(0, Math.min(total, sum));
    var split = total > 0 ? distribute(total, h1.cutAmount, h2.cutAmount) : { p1: 0, p2: 0, minApplied: false };

    return {
      type: 'couple',
      typeName: '부부가구',
      limit: limit,
      income: income,
      eligible: eligible,
      h1: h1,
      h2: h2,
      sumBeforeAnti: sum,
      antiApplied: antiApplied,
      minimumApplied: minimumApplied || split.minApplied,
      antiInversion: { amount: total, applied: antiApplied, gap: gap },
      final1: split.p1,
      final2: split.p2,
      final: split.p1 + split.p2,
      finalMonthly: split.p1 + split.p2,
      finalYearly: (split.p1 + split.p2) * 12,
      totalWithIncome: income + split.p1 + split.p2
    };
  }

  /* ============================================================
     ③ 소득인정액
     ============================================================ */
  function incomeRecognized(input) {
    var i = input || {};
    var work = Math.max(0, num(i.work));
    var business = Math.max(0, num(i.business));
    var publicPension = Math.max(0, num(i.publicPension));
    var other = Math.max(0, num(i.other));
    var interest = Math.max(0, num(i.interest));
    var general = Math.max(0, num(i.general));
    var financial = Math.max(0, num(i.financial));
    var debt = Math.max(0, num(i.debt));
    var luxury = Math.max(0, num(i.luxury));
    var membership = Math.max(0, num(i.membership));
    var areaKey = AREA[i.area] ? i.area : 'metro';
    var area = AREA[areaKey];

    var workEval = RATES.workRate * Math.max(0, work - RATES.workDeduct);
    var interestEval = Math.max(0, interest - RATES.interestDeduct);
    var incomeEval = workEval + business + publicPension + other + interestEval;

    var generalAfter = Math.max(0, general - area.base);
    var financialAfter = Math.max(0, financial - RATES.financialDeduct);
    var assetBase = Math.max(0, generalAfter + financialAfter - debt);
    var assetMonthly = assetBase * RATES.assetRate / 12;
    var assetEval = assetMonthly + luxury + membership;

    var total = incomeEval + assetEval;

    return {
      area: areaKey,
      areaName: area.name,
      areaBase: area.base,
      workEval: round(workEval),
      interestEval: round(interestEval),
      incomeEval: round(incomeEval),
      generalAfter: round(generalAfter),
      financialAfter: round(financialAfter),
      assetBase: round(assetBase),
      assetMonthly: round(assetMonthly),
      luxury: luxury,
      membership: membership,
      assetEval: round(assetEval),
      total: round(total),
      work: work,
      business: business,
      publicPension: publicPension,
      other: other,
      interest: interest,
      general: general,
      financial: financial,
      debt: debt
    };
  }

  function eligibility(income, type) {
    var inc = Math.max(0, num(income));
    var t = type === 'couple' ? 'couple' : 'single';
    var limit = RATES[t];
    var gap = limit - inc;
    return {
      type: t,
      typeName: t === 'couple' ? '부부가구' : '단독가구',
      limit: limit,
      income: inc,
      eligible: inc <= limit,
      gap: gap,
      ratio: limit ? inc / limit : 0,
      over: Math.max(0, inc - limit)
    };
  }

  /* ============================================================
     ④ 건강보험 피부양자
     ============================================================ */
  /**
   * @param {Object} input
   *  relation: 'spouse'|'parent'|'child'|'sibling'
   *  income: 연 소득 합계(이자·배당·사업·근로·연금·기타)
   *  businessRegistered: 사업자등록 여부
   *  businessIncome: 사업소득금액(연)
   *  rentalIncome: 주택임대소득 여부/금액
   *  property: 재산세 과세표준 합
   *  disabled: 장애인·국가유공자 등 상이등급 여부
   *  married: 기혼 여부
   *  spouseOk: 배우자도 소득·사업소득 요건 충족
   *  siblingOk: 형제자매 요건(미혼·65세 이상·30세 미만·장애인 등) 충족
   */
  function dependentCheck(input) {
    var i = input || {};
    var relation = ['spouse', 'parent', 'child', 'sibling'].indexOf(i.relation) > -1 ? i.relation : 'parent';
    var income = Math.max(0, num(i.income));
    var registered = !!i.businessRegistered;
    var business = Math.max(0, num(i.businessIncome));
    var rental = Math.max(0, num(i.rentalIncome));
    var property = Math.max(0, num(i.property));
    var disabled = !!i.disabled;
    var married = !!i.married;
    var spouseOk = !!i.spouseOk;
    var siblingOk = !!i.siblingOk;
    var checks = [];

    function add(key, label, status, detail) {
      checks.push({ key: key, label: label, status: status, detail: detail });
    }

    // 1) 소득 합계
    if (income <= RATES.depIncome) {
      add('income', '소득 합계 연 2,000만원 이하', 'pass', '연 ' + won(income) + ' (기준 2,000만원)');
    } else {
      add('income', '소득 합계 연 2,000만원 이하', 'fail', '연 ' + won(income) + ' — 기준을 ' + won(income - RATES.depIncome) + ' 초과');
    }

    // 2) 사업소득·주택임대소득
    if (rental > 0) {
      add('rental', '주택임대소득 없음', 'fail', '연 ' + won(rental) + ' — 주택임대소득이 있으면 사업자등록 여부와 관계없이 500만원 예외를 받지 못합니다');
    } else {
      add('rental', '주택임대소득 없음', 'pass', '주택임대소득 0원');
    }
    if (business <= 0) {
      add('business', '사업소득 없음', 'pass', '사업소득 0원');
    } else if (!registered && rental <= 0) {
      if (business <= RATES.depBusiness) {
        add('business', '사업소득 연 500만원 이하(미등록)', 'pass', '연 ' + won(business) + ' — 사업자등록이 없어 500만원까지 인정');
      } else {
        add('business', '사업소득 연 500만원 이하(미등록)', 'fail', '연 ' + won(business) + ' — 500만원 초과');
      }
    } else if (disabled && business <= RATES.depBusiness) {
      add('business', '사업소득 연 500만원 이하(장애인 등)', 'pass', '연 ' + won(business) + ' — 장애인·유공자 예외 적용');
    } else {
      add('business', '사업소득 없음', 'fail', registered
        ? '사업자등록이 있고 사업소득 ' + won(business) + ' — 원칙적으로 피부양자 불가'
        : '사업소득 ' + won(business) + ' — 주택임대소득은 500만원 예외를 받지 못합니다');
    }

    // 3) 재산
    if (relation === 'sibling') {
      if (property <= RATES.depSibling) {
        add('property', '형제자매 재산세 과표 1.8억원 이하', 'pass', won(property));
      } else {
        add('property', '형제자매 재산세 과표 1.8억원 이하', 'fail', won(property) + ' — 1.8억원 초과');
      }
      if (!siblingOk) {
        add('relation', '형제자매 부양요건', 'fail', '미혼이면서 65세 이상·30세 미만·장애인·국가유공자 등에 해당해야 합니다');
      } else {
        add('relation', '형제자매 부양요건', 'pass', '연령·장애·상이등급 요건 충족');
      }
    } else {
      if (property <= RATES.depProperty) {
        add('property', '재산세 과표 5.4억원 이하', 'pass', won(property));
      } else if (property <= RATES.depPropertyHigh) {
        if (income <= RATES.depIncomeHigh) {
          add('property', '재산세 과표 5.4억 초과~9억 이하 + 소득 1,000만원 이하', 'pass',
            won(property) + ' · 연 소득 ' + won(income));
        } else {
          add('property', '재산세 과표 5.4억 초과~9억 이하 + 소득 1,000만원 이하', 'fail',
            won(property) + ' · 연 소득 ' + won(income) + ' — 1,000만원 초과');
        }
      } else {
        add('property', '재산세 과표 9억원 이하', 'fail', won(property) + ' — 9억원 초과');
      }
    }

    // 4) 기혼자 — 부부 모두 충족
    if (married) {
      if (spouseOk) {
        add('spouse', '배우자도 소득·사업소득 요건 충족', 'pass', '부부 모두 기준 충족');
      } else {
        add('spouse', '배우자도 소득·사업소득 요건 충족', 'fail', '한 사람이 기준을 넘으면 부부 모두 피부양자 자격을 잃습니다');
      }
    }

    var fails = checks.filter(function (c) { return c.status === 'fail'; });
    var verdict = fails.length ? 'lose' : 'keep';
    var headline = verdict === 'lose'
      ? '피부양자 자격을 유지하기 어렵습니다'
      : '피부양자 자격 요건을 충족합니다';

    return {
      relation: relation,
      relationName: { spouse: '배우자', parent: '직계존속(부모)', child: '직계비속(자녀)', sibling: '형제·자매' }[relation],
      income: income,
      business: business,
      rental: rental,
      property: property,
      married: married,
      checks: checks,
      fails: fails,
      failCount: fails.length,
      verdict: verdict,
      headline: headline,
      incomeRoom: RATES.depIncome - income,
      propertyRoom: (relation === 'sibling' ? RATES.depSibling : RATES.depProperty) - property
    };
  }

  /* ============================================================
     ⑤ 2027년 4월 개편안 미리보기 (미확정)
     ============================================================ */
  function reform2027(input) {
    var i = input || {};
    var income = Math.max(0, num(i.income));
    var type = i.type === 'couple' ? 'couple' : 'single';
    var limit = RATES[type];
    var eligible = income <= limit;
    var tier = income <= REFORM.b1 ? 1 : (income <= REFORM.b2 ? 2 : 3);
    var base = tier === 1 ? REFORM.tier1 : (tier === 2 ? REFORM.tier2 : REFORM.tier3);
    var cut = type === 'couple' ? (tier <= 2 ? REFORM.cutLow : REFORM.cutHigh) : 0;
    var each = floor10(base * (1 - cut));
    var monthly = type === 'couple' ? each * 2 : each;
    return {
      type: type,
      typeName: type === 'couple' ? '부부가구' : '단독가구',
      income: income,
      limit: limit,
      eligible: eligible,
      tier: tier,
      tierName: tier === 1 ? '1구간 (소득 하위 30%)' : (tier === 2 ? '2구간 (30~45%)' : '3구간 (45~70%)'),
      base: base,
      coupleCut: cut,
      each: each,
      monthly: monthly,
      yearly: monthly * 12,
      gapToLimit: limit - income,
      confirmed: false
    };
  }

  function reformRows() {
    return [
      { tier: '1구간', range: '소득 하위 30% 이하', single: REFORM.tier1, couple: floor10(REFORM.tier1 * 0.9) * 2, cut: '20% → 10%' },
      { tier: '2구간', range: '30% 초과~45% 이하', single: REFORM.tier2, couple: floor10(REFORM.tier2 * 0.9) * 2, cut: '20% → 10%' },
      { tier: '3구간', range: '45% 초과~70% 이하', single: REFORM.tier3, couple: floor10(REFORM.tier3 * 0.8) * 2, cut: '20% 유지' }
    ];
  }

  return {
    ASOF: ASOF,
    RATES: RATES,
    AREA: AREA,
    REFORM: REFORM,
    num: num, round: round, floor10: floor10, comma: comma, won: won,
    manwon: manwon, eok: eok, pct: pct, clamp: clamp,
    aFormula: aFormula,
    personPension: personPension,
    antiInversion: antiInversion,
    singlePension: singlePension,
    couplePerson: couplePerson,
    couplePension: couplePension,
    incomeRecognized: incomeRecognized,
    eligibility: eligibility,
    dependentCheck: dependentCheck,
    reform2027: reform2027,
    reformRows: reformRows
  };
});
