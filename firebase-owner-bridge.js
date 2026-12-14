'use strict';
(function () {
  const OWNER_EMAIL = 'kaizenchen@gmail.com';
  const FIREBASE_CONFIG = {
    apiKey: 'AIzaSyCEYTmiLtWiAzdR_ty7cGdqouYCjQL-NZU',
    authDomain: 'kaimac-rental-v2.firebaseapp.com',
    projectId: 'kaimac-rental-v2',
    storageBucket: 'kaimac-rental-v2.firebasestorage.app',
    messagingSenderId: '610792883704',
    appId: '1:610792883704:web:aebb2188812600066a020d'
  };

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error('Failed to load ' + src));
      document.head.appendChild(s);
    });
  }

  function createGate() {
    const gate = document.createElement('div');
    gate.id = 'owner-auth-gate';
    gate.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#0f1f2e;color:#f4f7fa;display:flex;align-items:center;justify-content:center;padding:24px;font-family:system-ui,-apple-system,sans-serif;';
    gate.innerHTML = [
      '<div style="max-width:440px;width:100%;background:#172d42;border:1px solid #2b4764;border-radius:14px;padding:28px;box-shadow:0 20px 50px rgba(0,0,0,.45)">',
      '<p style="margin:0 0 8px;font-size:12px;letter-spacing:.08em;color:#8ab4d8;text-transform:uppercase">OWNER PRIVATE ACCESS</p>',
      '<h2 style="margin:0 0 12px;font-size:22px;color:#fff">房東私用查核登入</h2>',
      '<p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#cbd8e6">本頁面資料儲存於 Cloud Firestore，受伺服器端安全規則保護，僅限 <strong>kaizenchen@gmail.com</strong> 登入讀取。</p>',
      '<button id="owner-signin-btn" type="button" style="width:100%;padding:12px 16px;font-size:15px;font-weight:600;border:0;border-radius:8px;background:#2f80ed;color:#fff;cursor:pointer">使用 Google 帳號登入</button>',
      '<p id="owner-auth-status" style="margin:14px 0 0;font-size:13px;line-height:1.5;color:#ffd280">正在檢查登入狀態…</p>',
      '</div>'
    ].join('');
    document.body.appendChild(gate);
    return gate;
  }

  function addSignOutBar(auth, email) {
    if (document.getElementById('owner-auth-bar')) return;
    const bar = document.createElement('div');
    bar.id = 'owner-auth-bar';
    bar.style.cssText = 'background:#152d43;color:#e6eef5;padding:8px 16px;font-size:13px;display:flex;justify-content:space-between;align-items:center;gap:12px;';
    bar.innerHTML = '<span>已驗證房東：<strong>' + email + '</strong></span><button id="owner-signout-btn" type="button" style="background:transparent;border:1px solid #6c8aa6;color:#fff;border-radius:6px;padding:4px 10px;cursor:pointer;font-size:12px">登出</button>';
    document.body.prepend(bar);
    bar.querySelector('#owner-signout-btn').onclick = () => auth.signOut().then(() => location.reload());
  }

  function patchFetchForData(assembledJsonString) {
    const origFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      const clean = url.split('?')[0];
      if (clean === 'data.json' || clean.endsWith('/data.json')) {
        return Promise.resolve(new Response(assembledJsonString, {
          status: 200,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        }));
      }
      return origFetch(input, init);
    };
  }

  function installDownloadBridge(db) {
    document.addEventListener('click', async (ev) => {
      const a = ev.target.closest('a');
      if (!a) return;
      const href = a.getAttribute('href') || '';
      const isPrivateFile = href.endsWith('.csv') || href.endsWith('.md') || href.endsWith('.xlsx');
      if (!isPrivateFile || href.startsWith('http://') || href.startsWith('https://')) return;
      ev.preventDefault();
      const docId = href.replace(/^\.\//, '').replace(/\//g, '__');
      try {
        const snap = await db.collection('owner_files').doc(docId).get();
        if (!snap.exists) {
          alert('找不到雲端檔案：' + href);
          return;
        }
        const f = snap.data();
        let blob;
        if (f.encoding === 'base64') {
          const bin = atob(f.data);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          blob = new Blob([bytes], { type: f.content_type || 'application/octet-stream' });
        } else {
          const text = f.filename.endsWith('.csv') ? '\uFEFF' + f.data : f.data;
          blob = new Blob([text], { type: f.content_type || 'text/plain;charset=utf-8' });
        }
        const url = URL.createObjectURL(blob);
        const tmp = document.createElement('a');
        tmp.href = url;
        tmp.download = f.filename || docId;
        document.body.appendChild(tmp);
        tmp.click();
        tmp.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      } catch (err) {
        alert('下載失敗：' + (err && err.message ? err.message : String(err)));
      }
    }, true);
  }

  async function boot() {
    const gate = createGate();
    const statusEl = gate.querySelector('#owner-auth-status');
    const btn = gate.querySelector('#owner-signin-btn');

    await loadScript('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
    await loadScript('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js');
    await loadScript('https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore-compat.js');

    if (!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
    const auth = firebase.auth();
    const db = firebase.firestore();

    btn.onclick = async () => {
      statusEl.textContent = '正在開啟 Google 登入視窗…';
      try {
        const provider = new firebase.auth.GoogleAuthProvider();
        provider.setCustomParameters({ login_hint: OWNER_EMAIL, prompt: 'select_account' });
        await auth.signInWithPopup(provider);
      } catch (err) {
        statusEl.textContent = '登入失敗：' + (err && err.message ? err.message : String(err));
      }
    };

    let loaded = false;
    auth.onAuthStateChanged(async (user) => {
      if (!user) {
        statusEl.textContent = '請點擊上方按鈕，以 kaizenchen@gmail.com 登入。';
        return;
      }
      if (user.email !== OWNER_EMAIL || !user.emailVerified) {
        statusEl.textContent = '僅限房東帳號 ' + OWNER_EMAIL + ' 存取（目前為 ' + (user.email || '未驗證帳號') + '），已自動登出。';
        await auth.signOut();
        return;
      }
      if (loaded) return;
      loaded = true;
      statusEl.textContent = '驗證通過，正在從 Cloud Firestore 載入私用資料…';
      try {
        const isMeter = location.pathname.includes('/meter-review');
        let assembled;
        if (isMeter) {
          const metaSnap = await db.collection('owner_private').doc('meter_meta').get();
          if (!metaSnap.exists) throw new Error('缺少 meter_meta');
          const meta = JSON.parse(metaSnap.data().payload);
          const bSnaps = await Promise.all(
            (meta.building_codes || []).map((c) => db.collection('owner_private').doc('meter_building_' + c).get())
          );
          const buildings = bSnaps.map((s) => {
            if (!s.exists) throw new Error('缺少分棟資料');
            return JSON.parse(s.data().payload);
          });
          assembled = JSON.stringify(Object.assign({}, meta, { buildings }));
        } else {
          const colSnap = await db.collection('owner_private').doc('collections_data').get();
          if (!colSnap.exists) throw new Error('缺少 collections_data');
          assembled = colSnap.data().payload;
        }
        patchFetchForData(assembled);
        installDownloadBridge(db);
        addSignOutBar(auth, user.email);
        gate.remove();
        await loadScript('app.js');
        if (isMeter) await loadScript('review.js');
      } catch (err) {
        loaded = false;
        statusEl.textContent = '讀取雲端資料失敗：' + (err && err.message ? err.message : String(err));
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
