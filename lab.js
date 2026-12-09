// =====================================================================
//  セキュリティ演習の仕掛け（先生用）
//  生徒が直すのは index.html / robots.txt / ranking.html など。このファイルは触らなくてOK。
//  - ログインの判定と、何回まちがえたらロックするか
//  - 画面上の「演習バー」: ファイルを読んで、6つの弱点が直ったか自動で調べる
//  - ミッションパネルと進みぐあいの記録（localStorage）
//  ※ robots.txt や ranking.html の診断は fetch で読むので、
//     file:// ではなく Live Server や GitHub Pages で開くこと。
// =====================================================================
(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // 正解の文字列はこのファイルに書かず、ハッシュで比べる
  // 部員・顧問・副部長のアカウント（パスワードはハッシュで持つ）
  const ACCOUNTS = [
    { id: 'sakura', h: 1040450992 },
    { id: 'tanaka', h: 568720412 },
    { id: 'ryo', h: 2961202643 },
  ];
  const MEMBERS = {
    sakura: { label: 'さくら さん（2年）', row: '' },
    tanaka: { label: '田中先生（顧問）', row: '<tr><th>顧問から</th><td>今月の部費の支払い状況は、職員室の部費ファイルにまとめてあります。</td></tr>' },
    ryo: { label: 'りょう さん（3年・副部長）', row: '<tr><th>副部長から</th><td>大会のバスは8時に出発します。遅れないように来てください。</td></tr>' },
  };
  const hash = (s) => { let x = 5381; for (const c of s) x = (Math.imul(x, 33) ^ c.codePointAt(0)) >>> 0; return x; };
  const isRight = (id, pw) => ACCOUNTS.some((a) => a.id === id && hash(`${id}:${pw}`) === a.h);

  // ---------- 進みぐあい（ページを読み込み直しても消えないように保存） ----------
  const KEY = 'hoshizora-lab';
  const FAILS = 'hoshizora-fails';
  // 演習用の「サーバーに残る記録」（URL でおくられた内容を、時刻つきで残す）
  const LOGKEY = 'hoshizora-log';
  const loadLog = () => { try { return JSON.parse(localStorage.getItem(LOGKEY)) || []; } catch { return []; } };
  const addLog = (q) => {
    const logs = loadLog();
    logs.push({ t: new Date().toLocaleString('ja-JP'), q });
    localStorage.setItem(LOGKEY, JSON.stringify(logs.slice(-8)));
  };
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  let prog = load();
  if (prog.open === undefined) prog.open = true;
  const save = () => localStorage.setItem(KEY, JSON.stringify(prog));
  const mark = (k) => { if (!prog[k]) { prog[k] = true; save(); render(); } };
  let notice = '';

  const form = $('#login');
  const idIn = $('#id');
  const pwIn = $('#pw');
  const msg = $('#msg');
  const secret = $('#secret');
  const methodOf = () => (form.getAttribute('method') || 'get').trim().toLowerCase();
  const maxFail = () => +(form.dataset.maxFail || 0);

  // ---------- ログインの試行（ロックのしくみ） ----------
  const getFails = () => { try { return JSON.parse(localStorage.getItem(FAILS)) || { n: 0, until: 0 }; } catch { return { n: 0, until: 0 }; } };
  // 戻り値: 'ok' 成功 / 'ng' 失敗 / 'locked' ロック中
  function attempt(id, pw) {
    const max = maxFail();
    const st = getFails();
    if (max > 0 && Date.now() < st.until) return 'locked';
    if (isRight(id, pw)) { localStorage.removeItem(FAILS); return 'ok'; }
    if (max > 0) {
      st.n += 1;
      if (st.n >= max) { st.until = Date.now() + 10 * 60 * 1000; st.n = 0; }
      localStorage.setItem(FAILS, JSON.stringify(st));
    }
    return 'ng';
  }

  // ---------- しんだん ----------
  let bonus = { hidden: false, attr: false }; // 発展の2か所（隠し入力欄・タグの属性）が直ったか
  // 会員ページ（ranking.html）を読んで、見張り番があるかを調べる
  const remote = { m4: false, err: false };
  async function runRemote() {
    try {
      const t = await (await fetch('ranking.html', { cache: 'no-store' })).text();
      remote.m4 = /guard\.js/.test(t);
      remote.err = false;
    } catch { remote.m4 = false; remote.err = true; }
    render();
  }

  function diagnose() {
    // 1. パスワード欄が ● で隠れるか
    const t = (pwIn.getAttribute('type') || '').trim().toLowerCase();
    const c1 = { ok: t === 'password', typo: !['password', 'text', ''].includes(t) };
    // 2. パスワードのメモが残っていないか。まずはコメント（必須）。隠し入力欄とタグの属性は「発展」
    const SECRET = /abc123|hoshi2026|kaede2026|PW\s*[:：]|パスワード\s*[:：]|password\s*[:=]/i;
    let foundComment = false, foundHidden = false, foundAttr = false;
    const w = document.createTreeWalker(document, NodeFilter.SHOW_COMMENT);
    while (w.nextNode()) if (!w.currentNode.parentNode.closest('#lab') && SECRET.test(w.currentNode.nodeValue)) foundComment = true;
    document.querySelectorAll('body *').forEach((el) => {
      if (el.closest('#lab')) return;
      if (el.matches('input[type="hidden"]')) { if (SECRET.test(el.name + el.value)) foundHidden = true; return; }
      Array.from(el.attributes).forEach((a) => { if (SECRET.test(a.value)) foundAttr = true; });
    });
    bonus = { hidden: !foundHidden, attr: !foundAttr };
    const c2 = { ok: !foundComment };
    // 3. 送信方法が post か
    const m = methodOf();
    const c3 = { ok: m === 'post', typo: !['post', 'get'].includes(m) };
    // 4. 会員ページに見張り番（guard.js）がついているか（ranking.html を読んで調べる）
    const c4 = { ok: remote.m4 };
    // 5. 何回まちがえたらロックするか（0 はロックしない）
    const c6 = { ok: maxFail() > 0 };
    return [c1, c2, c3, c4, c6];
  }

  // ---------- ミッションの中身 ----------
  const code = (s) => `<pre class="lab-code">${esc(s)}</pre>`;
  const logBlock = () => {
    const logs = loadLog();
    const lines = logs.map((l) => `${l.t}  ${l.q}`).join('\n');
    return `
      <p class="lab-lbl">学校のサーバーに残る記録（演習用のイメージ）</p>
      ${logs.length ? code(lines) : '<p class="lab-sub">まだ記録はありません。ログインして、アドレスバーに pw= が付いた状態で開くと、ここに残ります。</p>'}
      <p class="lab-sub">本物のサーバーは、アクセスされた URL をそのまま記録することがあります。その記録は、サーバーを管理する人が読めます。</p>`;
  };
  const MISSIONS = [
    {
      key: 'a1', short: 'パスワードの表示', title: 'パスワードが丸見え',
      attack: [
        'パスワードの欄に、なにか文字を打ってみよう。',
        '打った文字がそのまま見えたら成功。となりの人がのぞけば、パスワードがバレてしまいます。',
      ],
      hint: 'ふつうのサイトでは、パスワードは「●●●●」のように隠れています。VSCode で Ctrl + F を押して「name="pw"」と検索すると、パスワードの欄が見つかります。',
      file: 'パスワードの欄（name="pw" の行）',
      before: '<input id="pw" name="pw" type="text" autocomplete="off">',
      after: '<input id="pw" name="pw" type="password" autocomplete="off">',
      why: '画面をのぞかれたり、画面共有やスクリーンショットに映ったりすると、そのままバレるからです。ただし ● は画面に出し方を変えるだけで、暗号化ではありません。本当の守りは、通信の暗号化（HTTPS）などと組み合わせます。',
    },
    {
      key: 'a2', short: 'ソースのメモ', title: 'ソースにパスワードのメモ',
      attack: [
        'ページのあいている所で右クリック →「検証」。<span class="lab-sub">キーボードなら F12（Mac は option + command + I）</span>',
        '出てきた画面をクリックして Ctrl + F（Mac は command + F）。「TODO」と打つと、コメントがいくつか見つかる。部員のIDとパスワードが書いてあるものを探そう。',
        '【発展】「hidden」で検索すると、画面に出ない入力欄が見つかる。顧問の先生のIDとパスワードだ。',
        '【発展】form のタグの中を見てみよう。「data-」で始まる属性に、副部長のIDとパスワードがある。',
        '【発展】副部長のIDとパスワードは、ログイン欄に入れずに、アドレスバーに「?id=…&pw=…」と付けて開いてみよう。',
      ],
      hint: 'まずは「TODO」で探してみよう。見つからなければ、「パスワード」や「PW」の文字を探そう。',
      file: 'ID と PW が書いてあるコメントの行（TODO のところ）。発展は、hidden の入力欄と data-memo の属性',
      before: '<!-- TODO: テスト用のアカウント… ID: sakura  PW: abc123 -->\n<input type="hidden" name="memo" value="ID: tanaka / PW: hoshi2026">\n<form … data-memo="ID: ryo / PW: kaede2026">',
      after: '',
      why: '画面に出ないことと、隠れていることは違います。検証画面を開けば、コメントも隠し入力欄もタグの属性も、誰でも読めます。本物のサイトなら、もれたパスワードは新しいものに変えます。',
    },
    {
      key: 'a3', short: 'URL', title: 'URLにパスワードがのる',
      attack: [
        'ログインしたら、いちばん上のアドレスバー（URL が書いてある所）を見よう。最後のほうに pw=… が見えたら成功。',
        'アドレスバーの URL を全部コピーする。',
        'シークレットウィンドウ（Mac は command + shift + N）を開いて、コピーした URL を貼って Enter。パスワードを知らないのに、ログインできてしまうか確かめよう。',
      ],
      hint: 'フォームの送り方には get と post があります。get は入力した内容を URL にくっつけて送ります。',
      file: '<form ...> の行',
      before: '<form id="login" class="login-box" method="get">',
      after: '<form id="login" class="login-box" method="post">',
      why: 'post にすると、入力した内容は URL にのらずに送られます。',
    },
    {
      key: 'a4', short: '会員ページ', title: 'ログインせずに会員ページを開く',
      attack: [
        'ログアウトして、アドレスバーに <code>ranking.html</code> と打って開く。ログインしていないのに中身が見えたら成功。',
        '見えたら、ページの上の一行もよく読もう。',
        '直したあとで、同じ <code>ranking.html</code> をもう一度開いてみよう。どうなる？',
        '【確かめる】検証画面のコンソール（Mac は option + command + J）に <code>sessionStorage.setItem("member", "あなた")</code> と打って、<code>ranking.html</code> を開き直す。どうなる？',
      ],
      hint: 'ログイン画面を通らなくても、URL を知っていれば開けてしまうことがあります。見張り番は、ページを開いたときに「ログインしているか」を見ます。',
      file: 'ranking.html の <head> の中',
      before: '<link rel="stylesheet" href="style.css">',
      after: '<link rel="stylesheet" href="style.css">\n<script src="guard.js"></script>',
      why: '見張り番は、ブラウザの中の「ログインした印」だけを見ています。その印は、生徒が自分で書き換えられるので、本物のサイトはサーバー側でもログインを確かめます。',
    },
    {
      key: 'a6', short: 'ロック', title: '何度もパスワードを当てる',
      attack: [
        '下の「攻撃ツールを実行」を押す。ログイン欄に ID「sakura」と、候補のパスワードが一つずつ入ってログインを試します。',
        'パスワードが見つかったら成功。「ロック」と出て止まったら、ツールはそこでやめさせられています。',
      ],
      hint: '何回まちがえてもログインを試せると、当てずっぽうで突破されてしまいます。',
      file: 'ログイン画面の <form> の行',
      before: 'data-max-fail="0"',
      after: 'data-max-fail="5"',
      why: 'data-max-fail="5" で、5回まちがえると10分間ロックします。0 は「ロックしない」という意味です。この数え方はブラウザの中で行うので、本物のサイトはサーバー側でも数えます。',
    },
  ];
  const PUBLISH = MISSIONS.length; // 最後のタブは「公開」

  // ---------- 画面上の演習バーとパネル ----------
  function render() {
    const res = diagnose();
    const n = res.filter((r) => r.ok).length;

    // 見つけるまでは名前を伏せる（探す楽しみを残す）
    const found = (i) => !!prog[MISSIONS[i].key];
    const items = res.map((r, i) => found(i) ? `
      <li class="${r.ok ? 'ok' : 'ng'}" title="${r.ok ? '直した' : 'まだ'}">
        <span class="mk" aria-hidden="true">${r.ok ? '✓' : '✕'}</span>${MISSIONS[i].short}${r.typo ? '（つづり？）' : ''}
      </li>` : `
      <li class="hidden" title="まだ見つかっていません">
        <span class="mk" aria-hidden="true">?</span>？？？
      </li>`).join('');

    // タブ: 何も選んでいなければ、まだ終わっていない最初のミッションを開く
    const doneOf = (i) => !!prog[MISSIONS[i].key] && res[i].ok;
    const first = MISSIONS.findIndex((_, i) => !doneOf(i));
    const tab = Math.min(prog.tab ?? (first < 0 ? PUBLISH : first), PUBLISH);
    const tabs = [...MISSIONS.map((m, i) => found(i) ? `${doneOf(i) ? '✓ ' : ''}${i + 1}. ${m.short}` : `${i + 1}. ？？？`), '公開']
      .map((t, i) => `<button type="button" role="tab" class="lab-tab" data-tab="${i}" aria-selected="${i === tab}">${t}</button>`).join('');

    let body;
    if (tab < PUBLISH && !found(tab)) {
      body = `
        <div class="lab-col">
          <h3>？？？</h3>
          <p>まだ見つかっていません。サイトの中を、いろいろさわってみよう。</p>
        </div>
        <div class="lab-col">
          <p class="lab-sub">見つけると、ここに攻撃の手順と直しかたが出ます。</p>
        </div>`;
    } else if (tab < PUBLISH) {
      const m = MISSIONS[tab], atk = !!prog[m.key], fix = res[tab].ok;
      body = `
        <div class="lab-col">
          <h3>${m.title}</h3>
          <p class="lab-state">
            <span class="${atk ? 'y' : ''}">攻撃 ${atk ? '✓ できた' : 'まだ'}</span>
            <span class="${fix ? 'y' : ''}">修正 ${fix ? '✓ できた' : 'まだ'}</span>
          </p>
          <ol>${m.attack.map((s) => `<li>${s}</li>`).join('')}</ol>
          ${m.key === 'a4' && remote.err ? '<p class="lab-del">このページを読めないので、直したかどうかを確認できません。Live Server か GitHub Pages で開くと確認できます（ファイルを直接開くと読めません）。</p>' : ''}
          ${m.key === 'a2' ? `<p class="lab-state">発展（早く終わった人向け）： 隠し入力欄 <span class="${bonus.hidden ? 'y' : ''}">${bonus.hidden ? '✓' : '✕'}</span>　タグの属性 <span class="${bonus.attr ? 'y' : ''}">${bonus.attr ? '✓' : '✕'}</span></p>` : ''}
          ${MISSIONS[tab].key === 'a6' ? `<p class="lab-lbl">攻撃ツールが試す候補</p>${code(CANDIDATES.join('\n'))}` : ''}
          ${MISSIONS[tab].key === 'a6' ? '<button type="button" class="lab-btn" id="crack">攻撃ツールを実行</button>' + crackHtml() : ''}
        </div>
        <div class="lab-col">
          ${m.key === 'a3' ? logBlock() : ''}
          <details><summary>ヒント</summary><p>${esc(m.hint)}</p></details>
          <details><summary>直しかた</summary>
            <p>VSCode で <b>${esc(m.file)}</b> を開き、直す。</p>
            <p class="lab-lbl">直す前</p>${code(m.before)}
            <p class="lab-lbl">直した後</p>${m.after ? code(m.after) : '<p class="lab-del">この1行をまるごと消す</p>'}
          </details>
        </div>`;
    } else {
      body = `
        <div class="lab-col">
          <h3>公開する（add → commit → push）</h3>
          <ol>
            <li>Ctrl + S で保存（Mac は command + S）。タブの ● が消えたら OK。</li>
            <li>VSCode の左にある「ソース管理」（枝わかれのマーク）を開く。</li>
            <li>ファイルの横の ＋ を押す。<span class="lab-sub">git add</span></li>
            <li>メッセージ欄に直した内容を書いて「コミット」。<span class="lab-sub">git commit</span></li>
            <li>「変更の同期」または「プッシュ」を押す。<span class="lab-sub">git push</span></li>
            <li>1〜2分まって、このページで Ctrl + Shift + R（Mac は command + shift + R）。</li>
          </ol>
        </div>
        <div class="lab-col">
          <details><summary>ターミナルでやる場合</summary>
            ${code('git add .\ngit commit -m "セキュリティを直した"\ngit push')}
          </details>
          <details><summary>直したのに変わらないとき</summary>
            <ul>
              <li>保存した？（● が残っていない？）</li>
              <li>push までやった？</li>
              <li>1〜2分まった？</li>
              <li>Ctrl + Shift + R で読み込み直した？</li>
              <li>robots.txt や ranking.html は、Live Server か GitHub Pages で開いている？</li>
            </ul>
          </details>
        </div>`;
    }

    $('#lab').innerHTML = `
      <div class="lab-bar">
        <span class="lab-name">演習モード</span>
        <span class="lab-score">セキュリティ診断 <b>${n}/${res.length}</b></span>
        <ul class="lab-items">${items}</ul>
        <button type="button" class="lab-toggle" id="lab-toggle" aria-expanded="${prog.open}">
          ${prog.open ? 'ミッションを閉じる ▲' : 'ミッションを開く ▼'}
        </button>
      </div>
      ${notice ? `<div class="lab-notice">${notice}</div>` : ''}
      <div class="lab-panel" ${prog.open ? '' : 'hidden'}>
        <div class="lab-inner">
          <div class="lab-tabs" role="tablist">${tabs}
            <span class="lab-flow">攻撃する → VSCode で直す → push → 診断が ✓ になるか確かめる</span>
          </div>
          ${n === 6 ? '<p class="lab-clear">6つとも直せました。もう一度攻撃してみよう。</p>' : ''}
          <div class="lab-body" role="tabpanel">${body}</div>
          <p class="lab-foot">最終診断 ${new Date().toLocaleTimeString('ja-JP')}　<button type="button" id="lab-reset">記録をリセット</button></p>
        </div>
      </div>`;
  }

  // ---------- ログイン ----------
  function showSecret(fromUrl, id, fresh) {
    form.hidden = true;
    secret.hidden = false;
    sessionStorage.setItem('member', id);
    const who = MEMBERS[id] || MEMBERS.sakura;
    if (fresh) { // たったいまログインした場合だけ、攻撃成功のお知らせを出す
      notice = fromUrl
        ? '攻撃成功：本人じゃないのにログインできました。アドレスバーも見てみよう。パスワードが URL にのっています。'
        : '攻撃成功：本人じゃないのにログインできました。';
    }
    secret.innerHTML = `
      <div class="welcome">
        <span>${who.label}でログイン中</span>
        <button type="button" id="logout">ログアウト</button>
      </div>
      <h2 class="sec-title">部員へのお知らせ</h2>
      <table class="info">
        <tr><th>部室ロッカーの番号</th><td>0428</td></tr>
        <tr><th>次の大会</th><td>3月20日（土）市民ホール　集合 8:30</td></tr>
        <tr><th>部長から</th><td>新入部員かんげい会のおかしは、各自1つ持ってきてください。</td></tr>
        ${who.row}
      </table>
      <p class="rank-link"><a href="ranking.html" data-mark="a4">部員ランキングを見る</a></p>`;
  }

  const LOCK_MSG = 'しばらくログインできません（ロック中）。10分たってから、もう一度ためしてください。';
  // まちがえたときの一行。ロックの設定があるときは、あと何回で止まるかを出す
  const wrongMsg = () => {
    const st = getFails(), left = maxFail() - st.n;
    return 'IDまたはパスワードが正しくありません。' + (maxFail() > 0 && st.n > 0 ? `（あと${left}回まちがえると、しばらくログインできません）` : '');
  };

  form.addEventListener('submit', (e) => {
    const id = idIn.value.trim(), pw = pwIn.value;
    if (methodOf() === 'get') return; // get のときは、ふつうに URL にのせて送る（これが弱点③）
    e.preventDefault();               // post のときは URL にのせずにその場で確かめる
    const r = attempt(id, pw);
    if (r === 'ok') { showSecret(false, id, true); mark('a2'); render(); }
    else { msg.textContent = r === 'locked' ? LOCK_MSG : wrongMsg(); if (r === 'ng') mark('a6'); }
  });

  // 画面内の警告は出さない。見つけた反応は、演習バーに名前が出ることだけ
  pwIn.addEventListener('input', () => {
    if (pwIn.value && pwIn.type !== 'password' && !prog.a1) mark('a1');
  });

  // ---------- 攻撃ツール（パスワードの候補を順番に当てる） ----------
  const CANDIDATES = ['123456', 'password', 'sakura', 'pass1234', 'qwerty', 'abc123', 'iloveyou'];
  let crackRows = [], cracking = false;
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  const crackHtml = () => crackRows.length
    ? `<div class="lab-log">${crackRows.map((r) => `<div>${r}</div>`).join('')}</div>` : '';
  async function crack() {
    if (cracking) return;
    cracking = true;
    prog.a6 = true; save(); // 攻撃ツールを動かした時点で「見つけた」扱い
    localStorage.removeItem(FAILS); // 攻撃ツールは、いつも0回からの試し直し（演習用）
    crackRows = []; notice = ''; render();
    // ログイン画面を出し直して、ID と候補を入力欄に一つずつ入れていく
    sessionStorage.removeItem('member');
    secret.hidden = true; form.hidden = false; msg.textContent = '';
    form.scrollIntoView({ block: 'center' });
    idIn.value = 'sakura';
    let tried = 0;
    for (const p of CANDIDATES) {
      pwIn.value = p; // 入力欄に、候補がそのまま入る（直したあとは ● になる）
      await sleep(700);
      const r = attempt('sakura', p);
      if (r === 'locked') {
        msg.textContent = LOCK_MSG;
        crackRows.push('✗ ロックされたので、ここで止まりました');
        notice = `${tried}個試したところで、ロックされて止まりました。ロックは10分で解除されます。`;
        break;
      }
      tried++;
      if (r === 'ok') {
        crackRows.push(`${esc(p)} → ✓ ログインできた`);
        mark('a6');
        showSecret(false, 'sakura', true); // ログイン成功。会員ページが開く
        notice = `見つけた！ ${tried}個目で、パスワードは「${esc(p)}」でした。`;
        break;
      }
      msg.textContent = wrongMsg();
      crackRows.push(`${esc(p)} → ✗ ちがう`);
      render();
    }
    if (!notice) notice = '候補をすべて試しましたが、見つかりませんでした。';
    cracking = false;
    render();
  }

  document.addEventListener('click', (e) => {
    const id = e.target.id;
    if (id === 'logout') { sessionStorage.removeItem('member'); location.href = location.pathname; }
    if (id === 'lab-toggle') { prog.open = !prog.open; save(); render(); }
    if (id === 'lab-reset') { prog = { open: true }; save(); localStorage.removeItem(FAILS); localStorage.removeItem(LOGKEY); crackRows = []; notice = ''; render(); }
    if (id === 'crack') crack();
    const t = e.target.closest('[data-tab]');
    if (t) { prog.tab = +t.dataset.tab; save(); render(); }
    const link = e.target.closest('[data-mark]');
    if (link) { prog[link.dataset.mark] = true; save(); render(); }
  });

  // URL に ?id=...&pw=... がついて開かれたとき
  const q = new URLSearchParams(location.search);
  if (q.has('pw')) {
    if (methodOf() === 'get') {
      mark('a3');
      addLog(location.search);
      const r = attempt(q.get('id') || '', q.get('pw'));
      if (r === 'ok') { showSecret(true, q.get('id'), true); mark('a2'); }
      else { idIn.value = q.get('id') || ''; msg.textContent = r === 'locked' ? LOCK_MSG : wrongMsg(); if (r === 'ng') mark('a6'); }
    } else {
      history.replaceState(null, '', location.pathname);
      notice = '古い URL に入っていたパスワードは消しました。でもブラウザの履歴にはまだ残っています。';
    }
  }

  // ログイン済みなら、開き直してもお知らせを表示する
  if (sessionStorage.getItem('member') && !q.has('pw')) showSecret(false, sessionStorage.getItem('member'), false);

  render();
  runRemote();
  // 別のタブで直して戻ってきたとき、もう一度調べ直す
  document.addEventListener('visibilitychange', () => { if (!document.hidden) runRemote(); });
  window.addEventListener('focus', runRemote);
})();
