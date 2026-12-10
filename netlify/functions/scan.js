// 하루~이틀 스윙 종목 스캐너 (한국투자증권 Open API)
// 환경변수: KIS_APPKEY, KIS_APPSECRET, APP_PASSWORD, (선택) KIS_BASE
const BASE = process.env.KIS_BASE || 'https://openapi.koreainvestment.com:9443';
let tok = null; // 함수 인스턴스 재사용 시 토큰 캐시 (발급은 분당 1회 제한)

const sleep = ms => new Promise(r => setTimeout(r, ms));
const num = v => { const n = parseFloat(String(v ?? '').replace(/,/g, '')); return isNaN(n) ? 0 : n; };
const tickOf = p => p < 2000 ? 1 : p < 5000 ? 5 : p < 20000 ? 10 : p < 50000 ? 50 : 100;
const rt = p => { const t = tickOf(p); return Math.round(p / t) * t; };

async function token() {
  if (tok && tok.exp > Date.now() + 60000) return tok.v;
  const r = await fetch(BASE + '/oauth2/tokenP', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ grant_type: 'client_credentials', appkey: process.env.KIS_APPKEY, appsecret: process.env.KIS_APPSECRET })
  });
  const j = await r.json();
  if (!j.access_token) throw new Error('토큰 발급 실패: ' + (j.error_description || j.msg1 || JSON.stringify(j)));
  tok = { v: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return tok.v;
}

async function kis(path, trId, params) {
  const t = await token();
  const r = await fetch(BASE + path + '?' + new URLSearchParams(params), {
    headers: { 'content-type': 'application/json; charset=utf-8', authorization: 'Bearer ' + t,
      appkey: process.env.KIS_APPKEY, appsecret: process.env.KIS_APPSECRET, tr_id: trId, custtype: 'P' }
  });
  const j = await r.json();
  if (j.rt_cd && j.rt_cd !== '0') throw new Error(trId + ' 오류: ' + j.msg1);
  return j;
}

const volumeRank = maxPrice => kis('/uapi/domestic-stock/v1/quotations/volume-rank', 'FHPST01710000', {
  FID_COND_MRKT_DIV_CODE: 'J', FID_COND_SCR_DIV_CODE: '20171', FID_INPUT_ISCD: '0000', FID_DIV_CLS_CODE: '0',
  FID_BLNG_CLS_CODE: '0', FID_TRGT_CLS_CODE: '111111111', FID_TRGT_EXLS_CLS_CODE: '0000000000',
  FID_INPUT_PRICE_1: '1000', FID_INPUT_PRICE_2: String(maxPrice), FID_VOL_CNT: '0', FID_INPUT_DATE_1: '0'
});
const daily = code => kis('/uapi/domestic-stock/v1/quotations/inquire-daily-price', 'FHKST01010400', {
  FID_COND_MRKT_DIV_CODE: 'J', FID_INPUT_ISCD: code, FID_PERIOD_DIV_CODE: 'D', FID_ORG_ADJ_PRC: '1' });
const investor = code => kis('/uapi/domestic-stock/v1/quotations/inquire-investor', 'FHKST01010900', {
  FID_COND_MRKT_DIV_CODE: 'J', FID_INPUT_ISCD: code });

const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;

function analyze(name, code, dRows, iRows, o) {
  // dRows: 최신순 일봉. 최소 21개 필요
  const c = dRows.map(r => ({ o: num(r.stck_oprc), h: num(r.stck_hgpr), l: num(r.stck_lwpr), c: num(r.stck_clpr), v: num(r.acml_vol) })).filter(x => x.c > 0);
  if (c.length < 21) return null;
  const cl = c.map(x => x.c), cur = cl[0];
  if (cur > o.maxp) return null;
  const ma5 = avg(cl.slice(0, 5)), ma20 = avg(cl.slice(0, 20));
  const vr = c[0].v / (avg(c.slice(1, 21).map(x => x.v)) || 1);
  const r3 = (cur / cl[3] - 1) * 100;
  const pos = c[0].h > c[0].l ? (cur - c[0].l) / (c[0].h - c[0].l) : 0.5;
  const hi20 = Math.max(...c.slice(0, 20).map(x => x.h));
  const fromHi = (1 - cur / hi20) * 100;
  const atr = avg(c.slice(0, 10).map(x => (x.h - x.l) / x.c * 100));
  const f3 = iRows.slice(0, 3).reduce((s, r) => s + num(r.frgn_ntby_qty), 0);
  const i3 = iRows.slice(0, 3).reduce((s, r) => s + num(r.orgn_ntby_qty), 0);
  const why = [], bad = []; let tr = 0, sp = 0, rk = 0;
  if (cur > ma5) { tr += 10; why.push('종가가 5일선 위'); } else bad.push('5일선 아래');
  if (ma5 > ma20) { tr += 15; why.push('5일선이 20일선 위(정배열 추세)'); } else bad.push('단기 추세 약함');
  if (r3 >= 0 && r3 <= 12) { tr += 10; why.push('최근 3일 ' + r3.toFixed(1) + '% 완만한 상승'); } else if (r3 > 12) bad.push('3일 ' + r3.toFixed(1) + '% 급등, 추격 위험'); else bad.push('3일 하락');
  if (pos >= 0.6) { tr += 5; why.push('당일 고가권 마감'); }
  if (vr >= 3) { sp += 20; why.push('거래량 20일 평균의 ' + vr.toFixed(1) + '배'); } else if (vr >= 2) { sp += 14; why.push('거래량 20일 평균의 ' + vr.toFixed(1) + '배'); } else if (vr >= 1.5) { sp += 8; why.push('거래량 ' + vr.toFixed(1) + '배(소폭 증가)'); } else bad.push('거래량 증가 부족');
  if (f3 > 0) { sp += 10; why.push('외국인 3일 순매수 ' + Math.round(f3).toLocaleString() + '주'); } else bad.push('외국인 3일 순매도/없음');
  if (i3 > 0) { sp += 10; why.push('기관 3일 순매수 ' + Math.round(i3).toLocaleString() + '주'); } else bad.push('기관 3일 순매도/없음');
  if (fromHi >= 0 && fromHi <= 10) { rk += 10; why.push('20일 고점 ' + fromHi.toFixed(1) + '% 아래(돌파 구간)'); }
  if (atr >= 2 && atr <= 8) { rk += 10; why.push('일평균 변동폭 ' + atr.toFixed(1) + '%(목표 달성 가능 범위)'); } else bad.push('변동폭 ' + atr.toFixed(1) + '%로 부적합');
  const score = tr + sp + rk;
  const entryHi = rt(cur), entryLo = rt(Math.max(ma5, cur * 0.985));
  const entry = Math.min(entryHi, Math.max(entryLo, entryHi)); // 기준 매수가: 종가
  const tg = Math.max(entry + tickOf(entry), rt(entry * (1 + o.tp))), st = rt(entry * (1 - o.sl));
  const q = Math.floor(o.cap / (entry * (1 + o.fee)));
  const net = p => q * (p * (1 - o.fee - o.tax) - entry * (1 + o.fee));
  const win = net(tg), loss = net(st), rr = loss < 0 ? win / -loss : 0;
  const rs = [];
  if (score < 65) rs.push('점수 ' + score + ' < 65'); if (rr < 1.5) rs.push('손익비 ' + rr.toFixed(2) + ' < 1.5');
  if (win <= 0) rs.push('세후 수익 없음'); if (r3 > 12) rs.push('급등 추격 금지'); if (q < 1) rs.push('투자금 부족');
  return { name, code, score, tr, sp, rk, cur, entryLo: Math.min(entryLo, entryHi), entryHi, tg, st, q, win: Math.round(win), loss: Math.round(loss), rr: +rr.toFixed(2), ok: rs.length === 0, why, bad, rs };
}

exports.handler = async (event) => {
  const H = { 'content-type': 'application/json; charset=utf-8' };
  try {
    const b = JSON.parse(event.body || '{}');
    if (!process.env.APP_PASSWORD || b.password !== process.env.APP_PASSWORD) return { statusCode: 401, headers: H, body: JSON.stringify({ error: '비밀번호가 틀렸습니다.' }) };
    if (!process.env.KIS_APPKEY || !process.env.KIS_APPSECRET) return { statusCode: 500, headers: H, body: JSON.stringify({ error: 'KIS 키 환경변수가 없습니다.' }) };
    const o = { cap: +b.cap || 1000000, maxp: +b.maxp || 10000, tp: (+b.tp || 5) / 100, sl: (+b.sl || 3) / 100, fee: (+b.fee || 0.015) / 100, tax: (+b.tax || 0.2) / 100 };
    const rank = await volumeRank(o.maxp);
    const list = (rank.output || []).filter(x => num(x.stck_prpr) <= o.maxp).slice(0, 15);
    const out = [], errs = [];
    for (let i = 0; i < list.length; i += 3) { // 3개씩 병렬, 호출 제한 대비 간격
      await Promise.all(list.slice(i, i + 3).map(async x => {
        const code = x.mksc_shrn_iscd;
        try {
          const [d, iv] = await Promise.all([daily(code), investor(code)]);
          const r = analyze(x.hts_kor_isnm, code, d.output || [], iv.output || [], o);
          if (r) out.push(r);
        } catch (e) { errs.push(x.hts_kor_isnm + ': ' + e.message); }
      }));
      await sleep(250);
    }
    out.sort((a, b) => b.ok - a.ok || b.score - a.score);
    return { statusCode: 200, headers: H, body: JSON.stringify({ at: new Date().toISOString(), scanned: list.length, results: out, errors: errs }) };
  } catch (e) {
    return { statusCode: 500, headers: H, body: JSON.stringify({ error: e.message }) };
  }
};
