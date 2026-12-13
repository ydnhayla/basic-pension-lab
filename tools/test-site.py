#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""기초연금·건보 피부양자 자격 진단소 로컬 QA (Playwright).

정적 파일을 가상 오리진(https://local.test/basic-pension-lab/)으로 서빙해 서버 없이 검사합니다.
"""
import json
import mimetypes
import pathlib

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "screenshots"
SHOTS.mkdir(exist_ok=True)
BASE = "https://local.test/basic-pension-lab/"
PREFIX = "basic-pension-lab/"
report = {"checks": [], "errors": [], "console": [], "requests": []}


def check(name, ok, detail=""):
    report["checks"].append({"name": name, "ok": bool(ok), "detail": str(detail)})
    if not ok:
        report["errors"].append(f"{name}: {detail}")
    print(("  ok   " if ok else "  FAIL ") + name + ((" :: " + str(detail)) if detail and not ok else ""))


def serve(route):
    url = route.request.url
    path = url[len(BASE):].split("?")[0].split("#")[0]
    if path == "":
        path = "index.html"
    target = (ROOT / path).resolve()
    if not str(target).startswith(str(ROOT)) or not target.exists() or target.is_dir():
        route.fulfill(status=404, body=(ROOT / "404.html").read_bytes(), content_type="text/html")
        return
    ctype = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
    route.fulfill(status=200, body=target.read_bytes(), content_type=ctype,
                  headers={"cache-control": "no-store"})


def set_field(page, sel, value):
    page.fill(sel, "")
    page.type(sel, value)
    page.wait_for_timeout(180)


with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 1440, "height": 1000}, locale="ko-KR",
                              accept_downloads=True, permissions=["clipboard-read", "clipboard-write"])
    ctx.route(BASE + "**", serve)
    page = ctx.new_page()
    page.on("console", lambda m: (report["console"].append({"type": m.type, "text": m.text}),
                                  report["errors"].append("console:" + m.text) if m.type == "error" else None))
    page.on("pageerror", lambda e: report["errors"].append("pageerror:" + str(e)))
    page.on("request", lambda r: report["requests"].append(r.url))
    page.on("requestfailed", lambda r: report["errors"].append("requestfailed:" + r.url))

    print("\n[1] 첫 화면")
    page.goto(BASE, wait_until="load")
    page.wait_for_timeout(400)
    check("제목", "기초연금" in page.title(), page.title())
    check("h1 하나", page.locator("h1").count() == 1, page.locator("h1").count())
    check("탭 4개", page.locator("[role=tab]").count() == 4, page.locator("[role=tab]").count())
    check("첫 탭 선택", page.get_attribute("#tab-1", "aria-selected") == "true")
    check("1번 패널 보임", page.locator("#panel-1").is_visible())
    check("2·3·4번 패널 숨김", page.locator("#panel-2").is_hidden() and page.locator("#panel-3").is_hidden()
          and page.locator("#panel-4").is_hidden())
    check("빈 상태 안내", "소득인정액을 넣어" in page.inner_text("#r1"), page.inner_text("#r1")[:80])
    labels = page.evaluate("""() => {
      const inputs = [...document.querySelectorAll('input.money, select, input[type=checkbox]')];
      return inputs.filter(el => !document.querySelector('label[for="' + el.id + '"]')
        && !el.closest('label')).map(el => el.id);
    }""")
    check("모든 입력에 라벨", len(labels) == 0, labels)
    check("외부 도메인 요청 0건", all(u.startswith(BASE) for u in report["requests"]),
          [u for u in report["requests"] if not u.startswith(BASE)])
    check("자원 4개 이상 로드", len(report["requests"]) >= 4, len(report["requests"]))
    check("JS 오류 0건", not [e for e in report["errors"] if e.startswith(("pageerror", "console:"))], report["errors"])
    check("유니버스 15종", page.locator(".rv-verse__grid li").count() == 15,
          page.locator(".rv-verse__grid li").count())
    check("현재 도구 표시", page.locator(".rv-verse__now").count() == 1)
    page.screenshot(path=str(SHOTS / "01-empty-desktop.png"), full_page=True)

    print("\n[2] ① 단독 예시 — 국민연금 연계감액")
    page.click("#demo-1")
    page.wait_for_timeout(400)
    r1 = page.inner_text("#r1")
    check("소득인정액 1,400,000", "1,400,000" in r1, r1[:300])
    check("월 324,550원", "324,550" in page.inner_text("#r1-big"), page.inner_text("#r1-big"))
    check("연계감액 태그", "국민연금 연계감액" in page.inner_text("#r1-tag"), page.inner_text("#r1-tag"))
    check("연계감액 25,150", "25,150" in r1, r1[:600])
    check("연 수령액 3,894,600", "3,894,600" in r1, r1[:800])
    check("미터 2개", page.locator("#r1-meters .meter").count() == 2)
    check("계산 표 4행", page.locator("#r1-table tbody tr").count() == 4,
          page.locator("#r1-table tbody tr").count())
    page.screenshot(path=str(SHOTS / "02-single-nps.png"), full_page=True)

    print("\n[3] ① 소득역전방지·수급 불가·복사")
    set_field(page, "#f1-income", "2450000")
    set_field(page, "#f1-p1", "")
    set_field(page, "#f1-a1", "")
    page.wait_for_timeout(420)
    check("소득역전방지 태그", "소득역전방지" in page.inner_text("#r1-tag"), page.inner_text("#r1-tag"))
    check("최소 34,970", "34,970" in page.inner_text("#r1-big"), page.inner_text("#r1-big"))
    page.click("#copy-1")
    page.wait_for_timeout(300)
    clip = page.evaluate("navigator.clipboard.readText()")
    check("복사 내용", "단독가구" in clip and "34,970" in clip, clip[:200])
    set_field(page, "#f1-income", "2500000")
    page.wait_for_timeout(400)
    check("수급 불가 태그", "수급 불가" in page.inner_text("#r1-tag"), page.inner_text("#r1-tag"))
    check("수급 불가 0원", "0원" in page.inner_text("#r1-big"), page.inner_text("#r1-big"))
    page.click("#reset-1")
    page.wait_for_timeout(300)
    check("초기화 후 빈 상태", "소득인정액을 넣어" in page.inner_text("#r1"), page.inner_text("#r1")[:80])

    print("\n[4] ① 부부 — 20% 감액·소득역전방지")
    page.select_option("#f1-type", "couple")
    page.wait_for_timeout(250)
    check("배우자 입력 보임", page.locator("#f1-couple-block").is_visible())
    set_field(page, "#f1-income", "2000000")
    page.wait_for_timeout(420)
    r1 = page.inner_text("#r1")
    check("부부 합계 559,520", "559,520" in page.inner_text("#r1-big"), page.inner_text("#r1-big"))
    check("본인 279,760", "279,760" in r1, r1[:400])
    check("부부감액 태그", "부부감액" in page.inner_text("#r1-tag"), page.inner_text("#r1-tag"))
    set_field(page, "#f1-income", "3600000")
    page.wait_for_timeout(420)
    check("소득역전 352,000", "352,000" in page.inner_text("#r1-big"), page.inner_text("#r1-big"))
    check("각 176,000", "176,000" in page.inner_text("#r1-kv"), page.inner_text("#r1-kv")[:400])
    page.screenshot(path=str(SHOTS / "03-couple.png"), full_page=True)
    set_field(page, "#f1-income", "4000000")
    page.wait_for_timeout(400)
    check("부부 수급 불가", "수급 불가" in page.inner_text("#r1-tag"), page.inner_text("#r1-tag"))

    print("\n[5] ② 소득인정액 예시")
    page.click("#tab-2")
    page.wait_for_timeout(300)
    page.click("#demo-2")
    page.wait_for_timeout(450)
    r2 = page.inner_text("#r2")
    check("소득인정액 1,481,333", "1,481,333" in page.inner_text("#r2-big"), page.inner_text("#r2-big"))
    check("수급 가능", "수급 가능" in page.inner_text("#r2-tag"), page.inner_text("#r2-tag"))
    check("소득평가액 998,000", "998,000" in r2, r2[:500])
    check("재산 환산 483,333", "483,333" in r2, r2[:700])
    check("기본재산 공제 후 1억 6,500만", "165,000,000" in r2, r2[:900])
    check("계산 표 11행", page.locator("#r2-table tbody tr").count() == 11,
          page.locator("#r2-table tbody tr").count())
    page.screenshot(path=str(SHOTS / "04-income.png"), full_page=True)

    print("\n[6] ② 기준 초과·고급자동차")
    set_field(page, "#f2-general", "1000000000")
    page.wait_for_timeout(450)
    check("기준 초과 태그", "기준 초과" in page.inner_text("#r2-tag"), page.inner_text("#r2-tag"))
    check("초과 안내", "넘습니다" in page.inner_text("#r2-notes"), page.inner_text("#r2-notes")[:200])
    set_field(page, "#f2-general", "")
    set_field(page, "#f2-luxury", "50000000")
    page.wait_for_timeout(450)
    check("고급차 안내", "고급자동차" in page.inner_text("#r2-notes"), page.inner_text("#r2-notes")[:300])
    page.click("#reset-2")
    page.wait_for_timeout(300)

    print("\n[7] ③ 피부양자 — 유지·탈락")
    page.click("#tab-3")
    page.wait_for_timeout(300)
    page.click("#demo-3")
    page.wait_for_timeout(420)
    r3 = page.inner_text("#r3")
    check("유지 가능", "유지 가능" in page.inner_text("#r3-big"), page.inner_text("#r3-big"))
    check("체크 3항목", "✓" in r3 and r3.count("✓") >= 3, r3[:400])
    page.select_option("#f3-registered", "yes")
    set_field(page, "#f3-business", "1000000")
    page.wait_for_timeout(450)
    check("사업자등록 사업소득 탈락", "탈락 위험" in page.inner_text("#r3-big"), page.inner_text("#r3-big"))
    check("사업소득 실패 표시", "✗ 사업소득" in page.inner_text("#r3-notes"), page.inner_text("#r3-notes")[:300])
    page.screenshot(path=str(SHOTS / "05-dependent-lose.png"), full_page=True)
    page.click("#reset-3")
    page.wait_for_timeout(300)
    page.click("#demo-3")
    page.wait_for_timeout(350)
    page.check("#f3-married")
    page.wait_for_timeout(400)
    check("배우자 요건 보임", page.locator("#f3-spouse-line").is_visible())
    check("기혼자 배우자 미충족 탈락", "탈락 위험" in page.inner_text("#r3-big"), page.inner_text("#r3-big"))
    page.uncheck("#f3-married")
    page.select_option("#f3-relation", "sibling")
    set_field(page, "#f3-property", "200000000")
    page.wait_for_timeout(450)
    check("형제자매 1.8억 초과 탈락", "탈락 위험" in page.inner_text("#r3-big"), page.inner_text("#r3-big"))
    check("형제자매 기준 표시", "1.8억원" in page.inner_text("#r3-notes"), page.inner_text("#r3-notes")[:300])

    print("\n[8] ④ 2027 개편 미리보기")
    page.click("#tab-4")
    page.wait_for_timeout(300)
    page.click("#demo-4")
    page.wait_for_timeout(420)
    check("380,000원", "380,000" in page.inner_text("#r4-big"), page.inner_text("#r4-big"))
    check("1구간 태그", "1구간" in page.inner_text("#r4-tag"), page.inner_text("#r4-tag"))
    page.select_option("#f4-type", "couple")
    page.wait_for_timeout(420)
    check("부부 684,000", "684,000" in page.inner_text("#r4-big"), page.inner_text("#r4-big"))
    check("1인 342,000", "342,000" in page.inner_text("#r4-kv"), page.inner_text("#r4-kv")[:400])
    set_field(page, "#f4-income", "800000")
    page.wait_for_timeout(420)
    check("2구간 358,790", "358,790" in page.inner_text("#r4-big") or "645,820" in page.inner_text("#r4-big"),
          page.inner_text("#r4-big"))
    set_field(page, "#f4-income", "1500000")
    page.wait_for_timeout(420)
    check("3구간 559,520", "559,520" in page.inner_text("#r4-big"), page.inner_text("#r4-big"))
    check("미확정 안내", "확정된 금액이 아닙니다" in page.inner_text("#r4-notes"), page.inner_text("#r4-notes")[:300])
    page.screenshot(path=str(SHOTS / "06-reform.png"), full_page=True)

    print("\n[9] PNG 카드 저장")
    for tab in ("1", "2", "3", "4"):
        page.click("#tab-" + tab)
        page.wait_for_timeout(220)
        page.click("#demo-" + tab)
        page.wait_for_timeout(420)
        with page.expect_download() as dl_info:
            page.click("#card-" + tab)
        dl = dl_info.value
        path = SHOTS / ("download-" + tab + ".png")
        dl.save_as(str(path))
        check(f"{tab}번 PNG 저장", path.exists() and path.stat().st_size > 20000,
              path.stat().st_size if path.exists() else 0)
        check(f"{tab}번 파일명", dl.suggested_filename == "basic-pension-" + tab + ".png", dl.suggested_filename)

    print("\n[10] 새로고침 복원·키보드 탭")
    page.reload(wait_until="load")
    page.wait_for_timeout(500)
    check("새로고침 후 4번 탭 유지", page.get_attribute("#tab-4", "aria-selected") == "true")
    check("새로고침 후 결과 복원", "380,000" in page.inner_text("#r4-big"), page.inner_text("#r4-big")[:80])
    page.focus("#tab-4")
    page.keyboard.press("ArrowRight")
    page.wait_for_timeout(250)
    check("키보드 → 첫 탭", page.get_attribute("#tab-1", "aria-selected") == "true")
    check("키보드 이동 후 패널", page.locator("#panel-1").is_visible())

    print("\n[11] 인쇄용 PDF")
    page.emulate_media(media="print")
    page.pdf(path=str(SHOTS / "print.pdf"), format="A4", print_background=True)
    page.emulate_media(media="screen")
    check("인쇄 PDF 생성", (SHOTS / "print.pdf").stat().st_size > 20000)

    print("\n[12] 다크 모드")
    dark = browser.new_context(viewport={"width": 1280, "height": 900}, locale="ko-KR", color_scheme="dark")
    dark.route(BASE + "**", serve)
    dp = dark.new_page()
    dp.goto(BASE)
    dp.click("#demo-1")
    dp.wait_for_timeout(420)
    check("다크: 결과 표시", "324,550" in dp.inner_text("#r1-big"), dp.inner_text("#r1-big"))
    dp.screenshot(path=str(SHOTS / "07-dark.png"), full_page=True)
    dark.close()

    print("\n[13] 모바일 390px")
    m = browser.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR", is_mobile=True,
                            has_touch=True, device_scale_factor=2, accept_downloads=True,
                            permissions=["clipboard-read", "clipboard-write"])
    m.route(BASE + "**", serve)
    mp = m.new_page()
    m_errs = []
    mp.on("pageerror", lambda e: m_errs.append(str(e)))
    mp.goto(BASE, wait_until="load")
    mp.wait_for_timeout(350)
    sw = mp.evaluate("document.documentElement.scrollWidth")
    check("모바일 가로스크롤 없음", sw <= 391, sw)
    mp.screenshot(path=str(SHOTS / "08-mobile-top.png"))
    for tab in ("1", "2", "3", "4"):
        mp.click("#tab-" + tab)
        mp.wait_for_timeout(220)
        mp.click("#demo-" + tab)
        mp.wait_for_timeout(450)
        sw2 = mp.evaluate("document.documentElement.scrollWidth")
        check(f"모바일 {tab}번 가로스크롤 없음", sw2 <= 391, sw2)
    mp.evaluate("document.querySelector('#r1').scrollIntoView({block:'start'})")
    mp.wait_for_timeout(200)
    mp.screenshot(path=str(SHOTS / "09-mobile-result.png"))
    check("모바일 JS 오류 0건", not m_errs, m_errs)
    m.close()

    print("\n[14] 기준·소개·개인정보·404")
    for path, word in (("guide.html", "계산 기준"), ("about.html", "소개"), ("privacy.html", "개인정보처리방침")):
        before = len(report["requests"])
        page.goto(BASE + path, wait_until="load")
        page.wait_for_timeout(300)
        check(path + " 제목", word in page.title() or word in page.inner_text("h1"), page.title())
        check(path + " JS 오류 없음", not [e for e in report["errors"] if e.startswith("pageerror")], report["errors"])
        new_reqs = report["requests"][before:]
        check(path + " 외부 요청 0건", all(u.startswith(BASE) for u in new_reqs),
              [u for u in new_reqs if not u.startswith(BASE)])
    page.goto(BASE + "guide.html")
    page.wait_for_timeout(300)
    check("기준 페이지 표 8개", page.locator("table.tbl").count() >= 8, page.locator("table.tbl").count())
    check("확인일 표기", "확인일 2026년 12월 13일" in page.inner_text("main"), page.inner_text("main")[-300:])
    check("A급여 산식 표기", "2/3 × A급여액" in page.inner_text("main"))
    page.screenshot(path=str(SHOTS / "10-guide.png"), full_page=True)
    page.goto(BASE + "없는페이지.html")
    page.wait_for_timeout(300)
    check("404 안내", "찾을 수 없습니다" in page.inner_text("body"), page.inner_text("body")[:120])
    page.screenshot(path=str(SHOTS / "11-404.png"))
    page.goto(BASE, wait_until="load")
    page.wait_for_timeout(400)

    print("\n[15] 접근성·메타")
    check("스킵 링크", page.locator("a.skip").count() == 1)
    check("html lang", page.get_attribute("html", "lang") == "ko")
    check("meta description", len(page.get_attribute("meta[name=description]", "content")) > 60)
    check("OG 이미지", "og.png" in page.get_attribute("meta[property='og:image']", "content"))
    check("canonical", page.get_attribute("link[rel=canonical]", "href") == "https://ydnhayla.github.io/basic-pension-lab/")
    check("구조화 데이터", page.locator("script[type='application/ld+json']").count() >= 1)

    browser.close()

passed = sum(1 for c in report["checks"] if c["ok"])
print(f"\n{passed}/{len(report['checks'])} checks passed")
(SHOTS / "qa-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
real_errors = [e for e in report["errors"] if "Failed to load resource" not in e]
if real_errors:
    print("ERRORS:", real_errors)
    raise SystemExit(1)
