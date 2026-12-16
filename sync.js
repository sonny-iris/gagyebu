// 가계부 기기 간 동기화 (Firebase 이메일 로그인 + Firestore)
const SDK = 'https://www.gstatic.com/firebasejs/13.4.0/';
const VER = 'v24';
const LSg = k => { try { return JSON.parse(localStorage.getItem(k)) } catch (e) { return null } };
const LSs = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) {} };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const stable = o => JSON.stringify(o, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((r, x) => (r[x] = v[x], r), {}) : v);
const ERR = {
  'auth/invalid-email': '이메일 형식을 확인해 주세요.',
  'auth/invalid-credential': '이메일이나 비밀번호가 맞지 않아요.',
  'auth/wrong-password': '비밀번호가 맞지 않아요.',
  'auth/user-not-found': '그 이메일로 만든 계정이 없어요. ‘새 계정 만들기’를 눌러 주세요.',
  'auth/email-already-in-use': '이미 있는 계정이에요. ‘로그인’을 눌러 주세요.',
  'auth/weak-password': '비밀번호는 6자 이상으로 해 주세요.',
  'auth/missing-password': '비밀번호를 넣어 주세요.',
  'auth/network-request-failed': '인터넷 연결을 확인해 주세요. 로그인은 처음 한 번 인터넷이 필요해요.',
  'auth/too-many-requests': '시도가 많았어요. 잠시 후 다시 해 주세요.',
  'auth/configuration-not-found': 'Firebase에서 Authentication을 아직 시작하지 않았어요. 콘솔 → Authentication → 시작하기를 눌러 주세요.',
  'timeout': '서버 응답이 없어요. 인터넷을 확인하고, 앱을 완전히 닫았다가 다시 열어 주세요.',
  'auth/operation-not-allowed': 'Firebase에서 이메일/비밀번호 로그인이 아직 꺼져 있어요.'
};

const gb = window.__gb;
const $ = s => document.querySelector(s);
let A, F, auth, db, user = null, uid = null, ready = false, unsubs = [], synced = new Map(), setJ = null, busy = false, msg = '';

const css = `.sbtn{min-height:40px;border:1px solid var(--ln);border-radius:999px;background:none;color:var(--ink);font:inherit;font-size:14px;font-weight:500;padding:0 14px;cursor:pointer;display:inline-flex;align-items:center;gap:8px}
.sbtn i{width:9px;height:9px;border-radius:50%;background:var(--bar);display:inline-block}.sbtn.on i{background:#1fa463}.sbtn.wait i{background:#ffd84a}
@media(max-width:780px){.sbtn{min-height:36px;padding:0 12px}}
#syncP{padding-top:18px}.sp{max-width:560px}.sp h2{margin-bottom:6px}.sp p{color:var(--sl);font-size:14px;margin:6px 0 14px}
.sp .row2{margin-bottom:6px}.sp .acts{flex-wrap:wrap}.sp .msg{font-size:14px;min-height:1.2em;margin:10px 0 0;color:var(--ink)}.sp .msg.bad{color:#c62828}
.sp textarea{width:100%;min-height:120px;font:13px/1.4 monospace;border:1px solid var(--ln);border-radius:10px;padding:10px;background:var(--bg);color:var(--ink)}
.sp textarea#mdT{font-size:12px;min-height:150px}.sp .aud{margin-top:16px;border-top:1px solid var(--ln);padding-top:10px}.sp .aud summary{cursor:pointer;font-weight:700}
.linkb{background:none;border:0;color:var(--sl);text-decoration:underline;font:inherit;font-size:14px;cursor:pointer;padding:8px 0;min-height:44px}`;
document.head.insertAdjacentHTML('beforeend', '<style>' + css + '</style>');
($('#hdr') || $('.hd')).insertAdjacentHTML('afterbegin', '<button type="button" class="sbtn" id="syncBtn" aria-expanded="false"><i></i><span>동기화</span></button>');
$('header.top').insertAdjacentHTML('afterend', '<div class="wrap" id="syncP" hidden><div class="card sp" id="spIn"></div></div>');
$('#syncBtn').onclick = () => { const p = $('#syncP'); p.hidden = !p.hidden; $('#syncBtn').setAttribute('aria-expanded', !p.hidden); if (!p.hidden) panel() };

function stat(t, cls) {
  window.__gbStatus = t; gb.status();
  const b = $('#syncBtn'); b.classList.toggle('on', cls === 'on'); b.classList.toggle('wait', cls === 'wait');
  b.querySelector('span').textContent = user ? '동기화' : '로그인';
}
function say(t, bad) { msg = t ? (bad ? '!' : '') + t : ''; const m = $('#spMsg'); if (m) { m.textContent = t || ''; m.className = 'msg' + (bad ? ' bad' : '') } }

function panel() {
  const el = $('#spIn');
  const cfg = window.GB_CONFIG || LSg('gb-fbcfg');
  if (!cfg) {
    el.innerHTML = `<h2>기기 간 동기화</h2><p>아직 Firebase 연결 정보가 없어요. Firebase 콘솔의 <b>프로젝트 설정 → 내 앱</b>에 있는 <code>firebaseConfig</code> 상자 내용을 통째로 붙여 넣어 주세요.</p>
<textarea id="cfgIn" placeholder="const firebaseConfig = { apiKey: ... }"></textarea><div class="acts"><button type="button" class="btn" id="cfgOk">연결하기</button></div><p class="msg" id="spMsg"></p>`;
    $('#cfgOk').onclick = () => {
      const t = $('#cfgIn').value, o = {};
      for (const k of ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId']) { const m = t.match(new RegExp(k + '\\s*:\\s*["\']([^"\']+)["\']')); if (m) o[k] = m[1] }
      if (!o.apiKey || !o.projectId || !o.appId) { say('붙여 넣은 내용에서 apiKey·projectId·appId를 찾지 못했어요.', 1); return }
      LSs('gb-fbcfg', o); location.reload();
    };
    return;
  }
  if (!A) { el.innerHTML = `<h2>기기 간 동기화</h2><p>동기화 기능을 불러오지 못했어요. 인터넷에 연결된 상태에서 앱을 한 번 다시 열어 주세요.</p>`; return }
  if (user) {
    el.innerHTML = `<h2>동기화 중</h2><p><b>${esc(user.email)}</b> 계정으로 노트북·휴대폰 기록을 맞추고 있어요. 다른 기기에서도 같은 이메일로 로그인하세요. 인터넷이 없을 때 적은 기록은 연결되면 자동으로 올라가요.</p>
<details class="aud" id="mdD"><summary>MacroDroid 매크로 파일 받기</summary><p>파일을 받아 MacroDroid에서 <b>가져오기</b>만 하면 돼요. 파일 안에 이 계정 전용 연결 키가 들어 있으니 <b>다른 사람에게 보내지 마세요.</b></p><div class="acts"><button type="button" class="btn" id="mdB">복원용 파일 받기 (두 매크로 함께)</button></div><p class="s">MacroDroid → 백업·복원 → 복원 → 저장공간에서 이 파일을 고르세요. 복원하면 MacroDroid에 있던 다른 매크로는 바뀔 수 있어요. 아래 개별 파일은 가져오기 메뉴가 있는 버전용이에요.</p><div class="acts"><button type="button" class="btn ghost" id="mdP">결제 알림 매크로 받기</button><button type="button" class="btn ghost" id="mdQ">흔들어서 입력 매크로 받기</button></div><p class="s">키가 새어 나갔으면 아래 버튼으로 새 키를 만드세요. 기존 매크로 파일은 바로 쓸 수 없게 되고, 두 파일을 다시 받아 가져오면 돼요.</p><div class="acts"><button type="button" class="btn ghost" id="mdR">새 연결 키 만들기</button></div></details><div class="acts"><button type="button" class="btn" id="reB">다시 연결하기</button><button type="button" class="btn ghost" id="outB">로그아웃</button></div><p class="msg" id="spMsg"></p><p>로그아웃하면 이 기기에서는 기록이 안 보이지만, 서버에 그대로 있어서 다시 로그인하면 돌아와요.</p>`;
    $('#outB').onclick = async () => { await A.signOut(auth) };
    const cfg2 = window.GB_CONFIG || LSg('gb-fbcfg') || {};
    mdWire(user, cfg2);
    $('#reB').onclick = async () => {
      say('서버에 연결해 보는 중…');
      try {
        const t0 = Date.now();
        const [snap, n] = await Promise.race([(async () => { await F.enableNetwork(db); const s1 = await F.getDocFromServer(F.doc(db, 'users', uid, 'meta', 'settings')); const s2 = await F.getDocsFromServer(F.collection(db, 'users', uid, 'entries')); return [s1, s2.size] })(), new Promise((_, no) => setTimeout(() => no({ code: 'timeout' }), 20000))]);
        push();
        say('서버 연결 OK (' + (Date.now() - t0) + 'ms) · 서버에 있는 기록 ' + n + '건' + (snap.exists() ? '' : ' · 설정 없음'));
      } catch (e) {
        const c = e.code || e.message || '';
        say(c === 'timeout' || c === 'unavailable' ? '서버가 20초 동안 응답하지 않았어요. 와이파이↔데이터를 바꿔 보거나, 크롬에 열린 가계부 탭을 모두 닫고 앱을 다시 열어 주세요.'
          : c === 'permission-denied' ? 'Firestore 규칙이 막고 있어요. 규칙 탭 내용을 확인해 주세요. (permission-denied)'
          : /not.?found|does not exist/i.test(c + (e.message || '')) ? 'Firestore 데이터베이스를 찾을 수 없어요. 콘솔에서 데이터베이스가 만들어졌는지 확인해 주세요.'
          : '연결 실패: ' + c, 1);
      }
    };
  } else {
    el.innerHTML = `<h2>기기 간 동기화</h2><p>같은 이메일로 노트북과 휴대폰에서 로그인하면 기록이 서로 맞춰져요. 처음 로그인하면 이 기기에 있던 기록도 함께 올라가요(예시 데이터는 빼고).</p>
<form id="lf" autocomplete="on"><div class="row2"><div><label class="f" for="em">이메일</label><input id="em" class="t" type="email" autocomplete="username" inputmode="email"></div><div><label class="f" for="pw">비밀번호 (6자 이상)</label><input id="pw" class="t" type="password" autocomplete="current-password"></div></div>
<div class="acts"><button class="btn" id="inB">로그인</button><button type="button" class="btn ghost" id="upB">새 계정 만들기</button></div></form>
<button type="button" class="linkb" id="rsB">비밀번호를 잊었어요</button><p class="msg" id="spMsg"></p>`;
    const go = async fn => {
      if (busy) return; const em = $('#em').value.trim(), pw = $('#pw').value;
      busy = true; say('잠시만요…');
      try { await Promise.race([fn(auth, em, pw), new Promise((_, no) => setTimeout(() => no({ code: 'timeout' }), 20000))]); say('') } catch (e) { say(ERR[e.code] || '문제가 생겼어요 (' + (e.code || e.message) + ')', 1) }
      busy = false;
    };
    $('#lf').onsubmit = e => { e.preventDefault(); go(A.signInWithEmailAndPassword) };
    $('#upB').onclick = () => go(A.createUserWithEmailAndPassword);
    $('#rsB').onclick = async () => {
      const em = $('#em').value.trim(); if (!em) { say('위에 이메일을 먼저 적어 주세요.', 1); return }
      try { await A.sendPasswordResetEmail(auth, em); say('비밀번호 재설정 메일을 보냈어요. 메일함(스팸함도)을 확인해 주세요.') } catch (e) { say(ERR[e.code] || '메일을 보내지 못했어요.', 1) }
    };
  }
  el.insertAdjacentHTML('beforeend', '<p style="font-size:12px;margin-top:14px">앱 버전 ' + VER + '</p>');
  if (msg) say(msg.replace(/^!/, ''), msg[0] === '!');
}

const setOf = S => JSON.parse(JSON.stringify({ base: S.base, lastCur: S.lastCur, rates: S.rates, ratesNote: S.ratesNote || '', cats: S.cats, pays: S.pays || [], mrules: S.mrules || {}, budget: S.budget || 0, ratesDate: S.ratesDate || '', trips: S.trips.filter(t => !t.s) }));


// ---- MacroDroid 매크로 파일 만들기 (v22) ----
const rnd = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(36).padStart(2, '0')).join('').slice(0, 40);
async function hookKey(fresh) {
  const ref = F.doc(db, 'users', uid, 'meta', 'hook');
  if (!fresh) { try { const s = await F.getDocFromServer(ref); if (s.exists() && s.data().k) return s.data().k } catch (e) { } }
  const k = rnd(); await F.setDoc(ref, { k, made: Date.now() }); return k;
}
const sid = () => -Math.floor(Math.random() * 9e18);
const mdVar = n => ({ isLocal: true, isLocalVar: true, m_booleanValue: false, m_decimalValue: 0, m_intValue: 0, m_name: n, m_stringValue: '', m_type: 2 });
const mdBase = c => ({ m_SIGUID: sid(), m_classType: c, m_constraintList: [], m_isDisabled: false, m_isOrCondition: false });
const mdRep = (src, v, re, to) => Object.assign(mdBase('TextManipulationAction'), { m_option: 1, m_text: src, m_textManipulation: { type: 'ReplaceAllManipulation', params: [re, to] }, m_variable: mdVar(v), variableName: v });
const mdPrompt = (v, title, msg) => Object.assign(mdBase('SetVariableAction'), { createVar: false, dictionaryKeys: [], dictionaryOrArrayType: -1, m_booleanInvert: false, m_darkMode: -1, m_intExpression: false, m_intRandom: false, m_newStringValue: '', m_userPrompt: true, m_userPromptEmptyAtStart: true, m_userPromptMessage: msg, m_userPromptPassword: false, m_userPromptShowCancel: true, m_userPromptStopAfterCancel: true, m_userPromptTitle: title, m_variable: mdVar(v) });
const mdHttp = (url, body) => Object.assign(mdBase('HttpRequestAction'), { requestConfig: { allowAnyCertificate: false, basicAuthEnabled: false, basicAuthPassword: '', basicAuthUsername: '', blockNextAction: false, contentBodyFileDisplayName: '', contentBodyFileUri: '', contentBodySource: 0, contentBodyText: body, contentType: 'application/json', followRedirects: true, headerParams: [], queryParams: [], requestTimeOutSeconds: 30, requestType: 1, saveResponseFileName: '', saveResponseFolderPathDisplayName: '', saveResponseFolderPathUri: '', saveResponseType: 0, saveReturnCodeToVariable: false, urlToOpen: url } });
const mdToast = t => Object.assign(mdBase('ToastAction'), { m_duration: 0, m_messageText: t, m_position: 17, m_displayIcon: true });
function mdFile(name, desc, trig, acts, vars) {
  return { macro: { disabledTimestamp: 0, exportedActionBlocks: [], forceEvenIfNotEnabledTimestamp: 0, isActionBlock: false, isExtra: false, isFavourite: false, lastEditedTimestamp: Date.now(), localVariables: vars.map(mdVar), localVarsAlphabetical: true, m_GUID: sid(), m_category: '가계부', m_constraintList: [], m_description: desc, m_descriptionOpen: false, m_enabled: true, m_excludeLog: false, m_headingColor: 0, m_isOrCondition: false, m_name: name, m_triggerList: [trig], m_actionList: acts }, globalVariables: [], macroExportVersion: 1 };
}
const fsField = o => JSON.stringify({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { stringValue: v }])) });
const PAY_RE = '^(?![\\s\\S]*(인증\\s*번호|OTP|보안\\s*코드|código|codigo))(?=[\\s\\S]*(승인|결제|사용|취소|출금|이체|입금|일시불|할부|체크|compra|pago|consumo|cargo|anulaci|reembolso|devoluci|transferencia|Pay|페이))[\\s\\S]*(\\d[\\d,.]*\\s?(원|USD|Gs)|Gs\\.?\\s?\\d|USD\\s?\\d|\\$\\s?\\d|₩\\s?\\d)[\\s\\S]*$';
function payMacro(url, k) {
  const trig = Object.assign(mdBase('NotificationTrigger'), { enableRegex: true, ignoreCase: true, m_applicationNameList: ['Any Application'], m_packageNameList: ['Any Application'], m_exactMatch: false, m_excludeApps: false, m_excludes: false, m_ignoreOngoing: true, m_option: 0, m_soundOption: 0, m_supressMultiples: true, m_textContent: PAY_RE, matchOptionMessage: 0, matchOptionTitle: 0, separateTitleAndMessage: false });
  const acts = [
    mdRep('{notification}', 'gb_text', '\\d[\\d\\- ]{8,}\\d', '****'),
    mdRep('[lv=gb_text]', 'gb_text', '[\\\\"]', "'"),
    mdRep('[lv=gb_text]', 'gb_text', '\\r?\\n', '¶'),
    mdRep('{not_title}', 'gb_title', '[\\\\"\\r\\n]', ' '),
    mdRep('{not_app_name}', 'gb_app', '[\\\\"\\r\\n]', ' '),
    mdHttp(url, fsField({ text: '[lv=gb_text]', title: '[lv=gb_title]', app: '[lv=gb_app]', at: '{system_time}', st: 'new', src: 'macrodroid', k }))];
  return mdFile('가계부 결제 알림', '금융 결제 알림을 가계부 수신함으로 보내요. 인증번호는 보내지 않고, 카드·계좌번호 같은 긴 숫자는 가려요.', trig, acts, ['gb_text', 'gb_title', 'gb_app']);
}
function quickMacro(url, k) {
  const trig = Object.assign(mdBase('ShakeDeviceTrigger'), { m_option: 0 });
  const acts = [
    mdPrompt('gb_amt', '얼마 썼어요?', '예: 12000, =600+1500, USD 12.5'),
    mdPrompt('gb_memo', '메모 (선택)', '예: 점심 김밥 #현금'),
    mdRep('[lv=gb_amt]', 'gb_amt', '[\\\\"\\r\\n]', ' '),
    mdRep('[lv=gb_memo]', 'gb_memo', '[\\\\"\\r\\n]', ' '),
    mdHttp(url, fsField({ text: '[lv=gb_amt]¶[lv=gb_memo]', title: '빠른 입력', app: '빠른 입력', at: '{system_time}', st: 'new', src: 'quick', k })),
    mdToast('가계부에 보냈어요: [lv=gb_amt]')];
  return mdFile('가계부 빠른 입력', '휴대폰을 흔들면 금액과 메모를 받아 가계부로 보내요.', trig, acts, ['gb_amt', 'gb_memo']);
}
function mdrFile(url, k) {
  const ms = [payMacro(url, k).macro, quickMacro(url, k).macro];
  return { activityRecognitionUpdateRate: 120, categoryList: { categories: [{ color: -11382190, isExpanded: true, isLocked: false, name: '가계부' }] }, cellTowerGroups: [], cellTowersIgnore: [], drawerConfiguration: { backgroundColor: -1, drawerItems: [], headerColor: -13942173, leftSide: false, swipeAreaColor: -7829368, swipeAreaHeight: 20, swipeAreaOffset: 40, swipeAreaOpacity: 80, swipeAreaWidth: 14, visibleSwipeAreaWidth: 0 }, variables: [], userIcons: [], macroList: ms, notificationButtonBarConfig: '', quickRunMacroIds: [], stopWatches: [], notificationButtonLatestId: 0, exportFormat: 2, exportAppVersion: 5270010 };
}
function dl(name, obj) {
  const blob = new Blob([JSON.stringify(obj)], { type: 'application/octet-stream' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 4000);
}
function mdWire(user, cfg2) {
  const url = 'https://firestore.googleapis.com/v1/projects/' + cfg2.projectId + '/databases/(default)/documents/users/' + user.uid + '/inbox?key=' + cfg2.apiKey;
  const go = async (fn, file) => { try { say('매크로 파일을 만드는 중…'); const k = await hookKey(false); dl(file, fn(url, k)); say('받았어요. MacroDroid → 백업·복원 → 복원 → 저장공간에서 이 파일을 고르세요.') } catch (e) { say('파일을 만들지 못했어요. 인터넷 연결을 확인해 주세요. (' + (e.code || e.message || e) + ')') } };
  $('#mdB').onclick = () => go(mdrFile, 'gagyebu_macros.mdr');
  $('#mdP').onclick = () => go(payMacro, 'gagyebu_payment.macro');
  $('#mdQ').onclick = () => go(quickMacro, 'gagyebu_quick.macro');
  $('#mdR').onclick = async () => { if (!confirm('새 키를 만들면 지금 쓰는 매크로는 더 이상 전송하지 못해요. 계속할까요?')) return; try { await hookKey(true); say('새 키를 만들었어요. 매크로 파일 두 개를 다시 받아 가져오세요.') } catch (e) { say('새 키를 만들지 못했어요. (' + (e.code || e.message || e) + ')') } };
}
window.__gbMd = { payMacro, quickMacro };

let pend = { s: {}, d: {} }, seq = 0, inbox = [], ibBusy = false;
function processInbox() {
  if (!uid || !ready || ibBusy) return;
  const todo = inbox.filter(x => x.st === 'new' || x.st === 'force');
  const old = Date.now() - 30 * 864e5, prune = inbox.filter(x => x.pt && x.pt < old && x.st !== 'error');
  if (!todo.length && !prune.length) return;
  ibBusy = true;
  const res = todo.sort((a, b) => String(a.at).localeCompare(String(b.at))).map(x => { let r; try { r = gb.ingest(x, { force: x.st === 'force' }) } catch (e) { console.error(e); r = { st: 'error', reason: '해석 중 오류: ' + (e.message || e) } } return { x, r } });
  const ok = res.filter(o => o.r.st === 'done').length;
  if (res.length) gb.commit(ok ? '결제 알림 ' + ok + '건을 자동 등록했어요' : null);
  const b = F.writeBatch(db);
  res.forEach(({ x, r }) => { const keep = r.st === 'error' || r.st === 'skipped' || r.st === 'ignored'; b.update(F.doc(db, 'users', uid, 'inbox', x.id), { k: F.deleteField(), st: r.st, reason: r.reason || '', eid: r.eid || '', sum: r.sum || '', pt: Date.now(), text: keep && r.st !== 'ignored' ? String(x.text || '').slice(0, 1000) : '' }) });
  prune.forEach(x => b.delete(F.doc(db, 'users', uid, 'inbox', x.id)));
  b.commit().catch(e => { console.error(e) });
  ibBusy = false;
}
window.__gbInboxAct = (id, act) => {
  if (!uid) return; const ref = F.doc(db, 'users', uid, 'inbox', id);
  (act === 'del' ? F.deleteDoc(ref) : F.updateDoc(ref, { st: act === 'force' ? 'force' : 'new' })).catch(e => gb.toast('처리하지 못했어요 (' + (e.code || '') + ')'));
};
const savePend = () => { if (uid) LSs('gb-pend-' + uid, pend) };
function push() {
  if (!uid || !ready) return;
  const S = gb.S, ops = [];
  const cur = new Map(S.entries.filter(x => !x.s).map(x => [x.id, stable(x)]));
  cur.forEach((j, id) => { if (synced.get(id) !== j) ops.push(['set', id, JSON.parse(j)]) });
  synced.forEach((j, id) => { if (!cur.has(id)) ops.push(['del', id]) });
  const sj = stable(setOf(S));
  const setOp = sj !== setJ; if (setOp) setJ = sj;
  synced = cur;
  if (!ops.length && !setOp) return;
  const my = ++seq;
  ops.forEach(o => { if (o[0] === 'set') { pend.s[o[1]] = my; delete pend.d[o[1]] } else { pend.d[o[1]] = my; delete pend.s[o[1]] } });
  savePend();
  const all = ops.map(o => o[0] === 'set' ? ['set', F.doc(db, 'users', uid, 'entries', o[1]), o[2], o[1]] : ['del', F.doc(db, 'users', uid, 'entries', o[1]), null, o[1]]);
  if (setOp) all.push(['set', F.doc(db, 'users', uid, 'meta', 'settings'), JSON.parse(sj), null]);
  for (let i = 0; i < all.length; i += 400) {
    const part = all.slice(i, i + 400), b = F.writeBatch(db);
    part.forEach(o => o[0] === 'set' ? b.set(o[1], o[2]) : b.delete(o[1]));
    b.commit().then(() => {
      part.forEach(o => { if (!o[3]) return; if (pend.s[o[3]] === my) delete pend.s[o[3]]; if (pend.d[o[3]] === my) delete pend.d[o[3]] });
      savePend(); if (!Object.keys(pend.s).length && !Object.keys(pend.d).length) stat('동기화됨', 'on');
    }).catch(e => { console.error(e); stat('동기화 오류 — ' + (e.code || ''), 'wait') });
  }
  stat(navigator.onLine ? '동기화 중…' : '오프라인 — 연결되면 올라가요', 'wait');
}
window.__gbPush = push;

function attach() {
  const S = gb.S, mig = !LSg('gb-mig-' + uid);
  pend = LSg('gb-pend-' + uid) || { s: {}, d: {} }; pend.s = pend.s || {}; pend.d = pend.d || {};
  const local = { entries: S.entries.filter(x => !x.s), trips: S.trips.filter(t => !t.s), cats: JSON.parse(JSON.stringify(S.cats)), pays: (S.pays || []).slice() };
  S.entries = local.entries; S.trips = local.trips; S.sample = false;
  if (!LSg('gb-v11-' + uid)) { local.entries.forEach(x => { if (!pend.s[x.id]) pend.s[x.id] = -1 }); savePend(); LSs('gb-v11-' + uid, 1) }
  let fS = true, fE = true, gotS = false, gotE = false, srvS = false, srvE = false; const M = {};
  const after = (meta, key) => {
    if (meta) M[key] = meta;
    if (!(gotS && gotE)) return;
    ready = true;
    if (srvS && srvE && !LSg('gb-catfix-' + uid)) {
      let n = 0;
      for (const ty of ['exp', 'inc']) {
        const L = S.cats[ty] = S.cats[ty] || [];
        S.entries.filter(x => x.t === ty && x.cat).forEach(x => { if (!L.includes(x.cat)) { L.push(x.cat); n++ } });
      }
      LSs('gb-catfix-' + uid, 1);
      if (n) setTimeout(() => gb.toast('내역에 있던 카테고리 ' + n + '개를 목록에 되살렸어요'), 600);
    }
    push(); gb.save(); gb.render();
    if (srvS && srvE) processInbox();
    const ms = Object.values(M), cache = ms.some(m => m.fromCache), np = Object.keys(pend.s).length + Object.keys(pend.d).length;
    if (!srvS || !srvE || cache) stat(navigator.onLine ? '서버 연결 중…' : '오프라인 · 이 기기 기록으로 보여요', 'wait');
    else if (np || ms.some(m => m.hasPendingWrites)) stat('동기화 중…', 'wait');
    else stat('동기화됨', 'on');
  };
  unsubs.push(F.onSnapshot(F.doc(db, 'users', uid, 'meta', 'settings'), { includeMetadataChanges: true }, snap => {
    if (snap.metadata.fromCache && !srvS) { if (!gotS) setJ = stable(setOf(S)); gotS = true; after(snap.metadata, 's'); return }
    const first = fS; fS = false; srvS = true;
    if (snap.exists()) {
      const d = snap.data();
      if (first) {
        const ids = new Set((d.trips || []).map(t => t.id));
        d.trips = (d.trips || []).concat(local.trips.filter(t => !ids.has(t.id)));
        d.cats = d.cats || { exp: [], inc: [] };
        for (const t of ['exp', 'inc']) { d.cats[t] = d.cats[t] || []; (local.cats[t] || []).forEach(c => { if (!d.cats[t].includes(c)) d.cats[t].push(c) }) }
        d.pays = d.pays || []; (local.pays || []).forEach(c => { if (!d.pays.includes(c)) d.pays.push(c) });
        d.mrules = Object.assign({}, S.mrules || {}, d.mrules || {});
        d.rates = d.rates || {}; Object.keys(S.rates || {}).forEach(c => { if (!d.rates[c]) d.rates[c] = S.rates[c] });
      }
      if (d.base) S.base = d.base; if (d.lastCur) S.lastCur = d.lastCur;
      if (d.rates) S.rates = d.rates; if (d.ratesNote) S.ratesNote = d.ratesNote;
      if (d.cats && d.cats.exp && d.cats.exp.length) S.cats = d.cats;
      if (d.pays && d.pays.length) S.pays = d.pays;
      if (d.mrules) S.mrules = d.mrules; if (d.budget != null) S.budget = d.budget; if (d.ratesDate) S.ratesDate = d.ratesDate;
      S.trips = (d.trips || []).map(t => (t.rates = t.rates || {}, t));
      setJ = first ? null : stable(setOf(S));
    } else setJ = null;
    gotS = true; after(snap.metadata, 's');
  }, e => { console.error(e); stat('동기화 오류 — ' + (e.code || ''), 'wait'); say('동기화 오류: ' + (e.code || e.message), 1) }));
  unsubs.push(F.onSnapshot(F.collection(db, 'users', uid, 'entries'), { includeMetadataChanges: true }, snap => {
    if (snap.metadata.fromCache && !srvE) {
      if (!gotE) synced = new Map(S.entries.filter(x => !x.s && !pend.s[x.id]).map(x => [x.id, stable(x)]));
      gotE = true; after(snap.metadata, 'e'); return;
    }
    srvE = true;
    const docs = new Map(snap.docs.map(d => [d.id, d.data()]));
    synced = new Map(snap.docs.map(d => [d.id, stable(d.data())]));
    if (fE) { fE = false; if (mig) { local.entries.forEach(x => { if (!docs.has(x.id)) docs.set(x.id, x) }); LSs('gb-mig-' + uid, 1) } }
    const cur = new Map(S.entries.map(x => [x.id, x]));
    Object.keys(pend.s).forEach(id => { const x = cur.get(id); if (x) docs.set(id, x) });
    Object.keys(pend.d).forEach(id => docs.delete(id));
    S.entries = [...docs.values()];
    gotE = true; after(snap.metadata, 'e');
  }, e => { console.error(e); stat('동기화 오류 — ' + (e.code || ''), 'wait'); say('동기화 오류: ' + (e.code || e.message), 1) }));
  window.__gbAuto = { uid }; attachInbox();
}
function attachInbox() {
  unsubs.push(F.onSnapshot(F.collection(db, 'users', uid, 'inbox'), snap => {
    inbox = snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
    window.__gbInbox = inbox; window.__gbAuto = { uid };
    try { gb.renderAuto() } catch (e) {}
    processInbox();
  }, e => { console.error(e); window.__gbAuto = { uid, err: e.code || '' }; try { gb.renderAuto() } catch (_) {} }));
}
function detach() {
  window.__gbAuto = null; window.__gbInbox = []; inbox = [];
  unsubs.forEach(u => u()); unsubs = []; ready = false; synced = new Map(); setJ = null;
  const S = gb.S; S.entries = []; S.trips = []; gb.save(); gb.render();
}

async function start() {
  const cfg = window.GB_CONFIG || LSg('gb-fbcfg');
  if (!cfg) { stat('', ''); window.__gbStatus = null; gb.status(); return }
  try {
    const [ap, a, f] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js')]);
    A = a; F = f;
    const app = ap.initializeApp(cfg);
    auth = A.getAuth(app);
    db = F.initializeFirestore(app, { experimentalForceLongPolling: true, localCache: F.memoryLocalCache() });
    if (window.GB_EMU) { A.connectAuthEmulator(auth, window.GB_EMU.auth, { disableWarnings: true }); F.connectFirestoreEmulator(db, '127.0.0.1', window.GB_EMU.fs) }
  } catch (e) { console.error(e); A = null; window.__gbStatus = null; gb.status(); return }
  A.onAuthStateChanged(auth, u => {
    const was = uid; user = u; uid = u ? u.uid : null;
    if (u && u.uid !== was) { if (was) detach(); stat('불러오는 중…', 'wait'); attach(); if (!$('#syncP').hidden) setTimeout(() => { $('#syncP').hidden = true; $('#syncBtn').setAttribute('aria-expanded', 'false') }, 1500) }
    if (!u) { if (was) { detach(); gb.toast('로그아웃했어요') } window.__gbStatus = null; stat(null, ''); window.__gbStatus = null; gb.status() }
    if (!$('#syncP').hidden) panel();
  });
  addEventListener('online', () => { if (uid) push() });
}
start();
