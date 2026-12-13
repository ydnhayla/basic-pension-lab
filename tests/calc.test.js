var assert = require('assert');
var C = require('../assets/js/calc.js');

function t(name, fn) {
  try { fn(); } catch (e) { throw new Error(name + ' :: ' + e.message); }
}

t('2026년 기준값', function () {
  assert.strictEqual(C.RATES.base, 349700);
  assert.strictEqual(C.RATES.single, 2470000);
  assert.strictEqual(C.RATES.couple, 3952000);
  assert.strictEqual(C.RATES.nps150, 524550);
  assert.strictEqual(C.RATES.nps200, 699400);
  assert.strictEqual(C.RATES.nps250, 874250);
  assert.strictEqual(C.RATES.addon, 174850);
  assert.strictEqual(C.RATES.minPension, 34970);
  assert.strictEqual(C.RATES.coupleMin, 69940);
});

t('A급여 산식 — 0원은 기준연금액', function () {
  assert.strictEqual(C.aFormula(0), 349700);
});

t('A급여 산식 — 30만원은 324,550원', function () {
  assert.strictEqual(C.aFormula(300000), 324550);
});

t('A급여 산식 — 45만원은 224,550원', function () {
  assert.strictEqual(C.aFormula(450000), 224550);
});

t('A급여 산식 — 52만4,550원 이상은 부가연금액 174,850원', function () {
  assert.strictEqual(C.aFormula(530000), 174850);
  assert.strictEqual(C.aFormula(900000), 174850);
});

t('국민연금 52만4,550원 이하는 감액 없음', function () {
  var r = C.personPension({ pension: 524550, aPay: 900000 });
  assert.strictEqual(r.amount, 349700);
  assert.strictEqual(r.reducedByNps, false);
});

t('국민연금 60만원·A급여 30만원 → 324,550원', function () {
  var r = C.personPension({ pension: 600000, aPay: 300000 });
  assert.strictEqual(r.amount, 324550);
  assert.strictEqual(r.method, 'aFormula');
  assert.strictEqual(r.npsReduction, 25150);
});

t('국민연금 60만원·A급여 20만원 → 두 산식 중 큰 349,700원', function () {
  var r = C.personPension({ pension: 600000, aPay: 200000 });
  assert.strictEqual(r.aAmount, 349700);
  assert.strictEqual(r.amount, 349700);
  assert.strictEqual(r.reducedByNps, false);
});

t('국민연금 60만원·A급여 40만원 → 250% 산식 274,250원', function () {
  var r = C.personPension({ pension: 600000, aPay: 400000 });
  assert.strictEqual(r.aAmount, 257880);
  assert.strictEqual(r.amount, 274250);
  assert.strictEqual(r.method, 'nps250');
});

t('국민연금 70만원 초과 → A급여 산식', function () {
  var r = C.personPension({ pension: 800000, aPay: 300000 });
  assert.strictEqual(r.amount, 324550);
  assert.strictEqual(r.method, 'aFormula');
  assert.strictEqual(r.over200, true);
});

t('단독 — 소득인정액 120만원·국민연금 없음 → 349,700원', function () {
  var r = C.singlePension({ income: 1200000 });
  assert.strictEqual(r.eligible, true);
  assert.strictEqual(r.final, 349700);
  assert.strictEqual(r.finalYearly, 4196400);
  assert.strictEqual(r.antiApplied, false);
});

t('단독 — 소득역전방지 10% 최소 34,970원', function () {
  var r = C.singlePension({ income: 2450000 });
  assert.strictEqual(r.antiApplied, true);
  assert.strictEqual(r.final, 34970);
});

t('단독 — 소득역전방지 gap 70,000원', function () {
  var r = C.singlePension({ income: 2400000 });
  assert.strictEqual(r.final, 70000);
});

t('단독 — 선정기준액 초과는 지급 없음', function () {
  var r = C.singlePension({ income: 2500000 });
  assert.strictEqual(r.eligible, false);
  assert.strictEqual(r.final, 0);
});

t('부부 — 둘 다 국민연금 없음 → 각 279,760원', function () {
  var r = C.couplePension({ income: 2000000, h1: {}, h2: {} });
  assert.strictEqual(r.h1.cutAmount, 279760);
  assert.strictEqual(r.h2.cutAmount, 279760);
  assert.strictEqual(r.final1, 279760);
  assert.strictEqual(r.final2, 279760);
  assert.strictEqual(r.final, 559520);
  assert.strictEqual(r.antiApplied, false);
});

t('부부 — 소득 360만원이면 합계 352,000원으로 조정', function () {
  var r = C.couplePension({ income: 3600000, h1: {}, h2: {} });
  assert.strictEqual(r.antiApplied, true);
  assert.strictEqual(r.final, 352000);
  assert.strictEqual(r.final1, 176000);
  assert.strictEqual(r.final2, 176000);
});

t('부부 — 남은 기준 5만원이면 10% 최소 69,940원', function () {
  var r = C.couplePension({ income: 3902000, h1: {}, h2: {} });
  assert.strictEqual(r.minimumApplied, true);
  assert.strictEqual(r.final, 69940);
});

t('부부 — 1인 최소 34,970원 보장', function () {
  var r = C.couplePension({ income: 3900000, h1: {}, h2: { pension: 800000, aPay: 300000 } });
  assert.strictEqual(r.final, 69940);
  assert.strictEqual(r.final1, 34970);
  assert.strictEqual(r.final2, 34970);
});

t('부부 — 한 명만 국민연금 연계감액', function () {
  var r = C.couplePension({ income: 3000000, h1: {}, h2: { pension: 800000, aPay: 300000 } });
  assert.strictEqual(r.h1.cutAmount, 279760);
  assert.strictEqual(r.h2.cutAmount, 259640);
  assert.strictEqual(r.final, 539400);
});

t('부부 — 선정기준액 초과는 지급 없음', function () {
  var r = C.couplePension({ income: 4000000, h1: {}, h2: {} });
  assert.strictEqual(r.eligible, false);
  assert.strictEqual(r.final, 0);
});

t('소득인정액 — 대도시 근로 200만·연금 40만·재산 3억', function () {
  var r = C.incomeRecognized({
    work: 2000000, publicPension: 400000, general: 300000000,
    financial: 50000000, debt: 50000000, area: 'metro'
  });
  assert.strictEqual(r.workEval, 588000);
  assert.strictEqual(r.incomeEval, 988000);
  assert.strictEqual(r.assetBase, 145000000);
  assert.strictEqual(r.assetMonthly, 483333);
  assert.strictEqual(r.total, 1471333);
});

t('소득인정액 — 이자 월 4만원 공제', function () {
  var r = C.incomeRecognized({ interest: 100000, area: 'metro' });
  assert.strictEqual(r.interestEval, 60000);
});

t('소득인정액 — 부채가 많으면 재산 환산 0원', function () {
  var r = C.incomeRecognized({ general: 100000000, financial: 10000000, debt: 200000000 });
  assert.strictEqual(r.assetBase, 0);
  assert.strictEqual(r.assetMonthly, 0);
});

t('소득인정액 — 지역별 기본재산액', function () {
  assert.strictEqual(C.incomeRecognized({ general: 200000000, area: 'metro' }).assetBase, 65000000);
  assert.strictEqual(C.incomeRecognized({ general: 200000000, area: 'city' }).assetBase, 115000000);
  assert.strictEqual(C.incomeRecognized({ general: 200000000, area: 'rural' }).assetBase, 127500000);
});

t('자격 판정 — 단독·부부 경계', function () {
  assert.strictEqual(C.eligibility(2470000, 'single').eligible, true);
  assert.strictEqual(C.eligibility(2470010, 'single').eligible, false);
  assert.strictEqual(C.eligibility(3952000, 'couple').eligible, true);
  assert.strictEqual(C.eligibility(3952010, 'couple').eligible, false);
});

t('피부양자 — 소득 1,800만·재산 5억은 유지', function () {
  var r = C.dependentCheck({ relation: 'parent', income: 18000000, property: 500000000 });
  assert.strictEqual(r.verdict, 'keep');
  assert.strictEqual(r.failCount, 0);
});

t('피부양자 — 사업자등록 사업소득 100만은 탈락', function () {
  var r = C.dependentCheck({ relation: 'parent', income: 18000000, businessRegistered: true, businessIncome: 1000000, property: 300000000 });
  assert.strictEqual(r.verdict, 'lose');
  assert.strictEqual(r.fails[0].key, 'business');
});

t('피부양자 — 미등록 사업소득 400만은 유지', function () {
  var r = C.dependentCheck({ relation: 'parent', income: 18000000, businessRegistered: false, businessIncome: 4000000, property: 300000000 });
  assert.strictEqual(r.verdict, 'keep');
});

t('피부양자 — 미등록 사업소득 600만은 탈락', function () {
  var r = C.dependentCheck({ relation: 'parent', income: 18000000, businessRegistered: false, businessIncome: 6000000, property: 300000000 });
  assert.strictEqual(r.verdict, 'lose');
});

t('피부양자 — 주택임대소득이 있으면 탈락', function () {
  var r = C.dependentCheck({ relation: 'parent', income: 18000000, rentalIncome: 3000000, property: 300000000 });
  assert.strictEqual(r.verdict, 'lose');
  assert.strictEqual(r.fails[0].key, 'rental');
});

t('피부양자 — 과표 5.4억 이하는 소득 2,000만까지', function () {
  var r = C.dependentCheck({ relation: 'parent', income: 19500000, property: 540000000 });
  assert.strictEqual(r.verdict, 'keep');
});

t('피부양자 — 과표 5.4억 초과는 소득 1,000만 이하', function () {
  assert.strictEqual(C.dependentCheck({ relation: 'parent', income: 9000000, property: 550000000 }).verdict, 'keep');
  assert.strictEqual(C.dependentCheck({ relation: 'parent', income: 11000000, property: 550000000 }).verdict, 'lose');
});

t('피부양자 — 과표 9억 초과는 탈락', function () {
  var r = C.dependentCheck({ relation: 'parent', income: 5000000, property: 950000000 });
  assert.strictEqual(r.verdict, 'lose');
});

t('피부양자 — 형제자매 1.8억 기준', function () {
  assert.strictEqual(C.dependentCheck({ relation: 'sibling', income: 5000000, property: 150000000, siblingOk: true }).verdict, 'keep');
  assert.strictEqual(C.dependentCheck({ relation: 'sibling', income: 5000000, property: 200000000, siblingOk: true }).verdict, 'lose');
  assert.strictEqual(C.dependentCheck({ relation: 'sibling', income: 5000000, property: 150000000, siblingOk: false }).verdict, 'lose');
});

t('피부양자 — 기혼자는 배우자도 충족해야 유지', function () {
  var r = C.dependentCheck({ relation: 'parent', income: 8000000, property: 300000000, married: true, spouseOk: false });
  assert.strictEqual(r.verdict, 'lose');
  assert.strictEqual(r.fails[0].key, 'spouse');
});

t('2027 개편안 — 1구간 38만·부부 68만4천', function () {
  var r = C.reform2027({ income: 400000, type: 'single' });
  assert.strictEqual(r.tier, 1);
  assert.strictEqual(r.each, 380000);
  var c = C.reform2027({ income: 400000, type: 'couple' });
  assert.strictEqual(c.each, 342000);
  assert.strictEqual(c.monthly, 684000);
});

t('2027 개편안 — 2구간 358,790·부부 645,820(10원 절사)', function () {
  var r = C.reform2027({ income: 800000, type: 'single' });
  assert.strictEqual(r.tier, 2);
  assert.strictEqual(r.each, 358790);
  var c = C.reform2027({ income: 800000, type: 'couple' });
  assert.strictEqual(c.each, 322910);
  assert.strictEqual(c.monthly, 645820);
});

t('2027 개편안 — 3구간 34만9,700·부부 20% 유지', function () {
  var r = C.reform2027({ income: 1500000, type: 'single' });
  assert.strictEqual(r.tier, 3);
  assert.strictEqual(r.each, 349700);
  var c = C.reform2027({ income: 1500000, type: 'couple' });
  assert.strictEqual(c.each, 279760);
  assert.strictEqual(c.monthly, 559520);
});

t('표기 도구', function () {
  assert.strictEqual(C.won(349700), '349,700원');
  assert.strictEqual(C.pct(0.083), '8.3%');
  assert.strictEqual(C.eok(135000000), '1억 3,500만');
});
