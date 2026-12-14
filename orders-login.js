'use strict';
window.startOrdersLogin = function(config, ready) {
  const dialog = document.createElement('dialog');
  dialog.id = 'staffLogin';
  dialog.innerHTML = `
    <style>
      #staffLogin::backdrop{background:#0d1117}
      #staffLogin{box-sizing:border-box;position:fixed;inset:0;margin:auto;width:min(390px,94vw);max-height:94dvh;overflow:auto;padding:26px;background:#161b22;color:#f0f6fc;border:1px solid #30363d;border-radius:18px;font:15px/1.45 system-ui;text-align:left}
      #staffLogin form{display:grid;gap:14px;margin:0}
      #staffLogin strong{font-size:12px;color:#7bb7ff;letter-spacing:1.5px}
      #staffLogin h1{font:700 24px/1.2 system-ui;color:inherit;margin:0}
      #staffLogin input,#staffLogin button{box-sizing:border-box;width:100%;padding:12px;margin:0;border-radius:10px;border:1px solid #454e5a;color:white;background:#242c36;font:600 16px system-ui;height:auto}
      #staffLogin input{margin-top:5px;background:#0d1117;font-weight:400}
      #staffLogin button[type=submit]{background:#1969d5}
      #staffLogin output{color:#ffada6}
      #staffLogin [hidden],#staffLogin output:empty{display:none}
    </style>
    <form>
      <strong>AMP · ЗАКАЗЫ И СКЛАД</strong><h1>Вход в приложение</h1>
      <span>Используйте аккаунт из приложения заказов.</span>
      <label>Рабочая почта<input name="email" type="email" autocomplete="username" required></label>
      <label>Пароль<input name="password" type="password" autocomplete="current-password" required></label>
      <button type="submit">Войти</button>
      <button type="button" name="google">Войти через Google</button>
      <output role="alert"></output>
      <button type="button" name="retry" hidden>Повторить проверку</button>
      <button type="button" name="leave" hidden>Сменить аккаунт</button>
    </form>`;
  document.body.append(dialog);
  dialog.oncancel = e => e.preventDefault();
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  dialog.showModal();
  const form = dialog.querySelector('form'), fields = form.elements;
  const message = dialog.querySelector('output');
  const logout = document.getElementById('logout');
  const busy = value => {
    for (const el of fields) el.disabled = value;
  };
  busy(true);
  if (!window.firebase) {
    message.textContent='Не удалось загрузить Firebase. Проверьте интернет и обновите страницу.';
    return;
  }
  // Same default app and persistence key as Orders on the same origin.
  const orders = firebase.initializeApp({
  apiKey: "AIzaSyD4O2RXzhkuNhbIILsz5saVxmblW1xa4rU",
  authDomain: "sklad-18f38.firebaseapp.com",
  projectId: "sklad-18f38",
  storageBucket: "sklad-18f38.firebasestorage.app",
  messagingSenderId: "329606730319",
  appId: "1:329606730319:web:0235d13ef2f01c71f5503a",
  measurementId: "G-J6MWFZZ0C2"
}).auth();
  const map = firebase.initializeApp(config,'warehouse-data');
  const dataAuth = map.auth();
  const persistence = dataAuth.setPersistence(firebase.auth.Auth.Persistence.NONE);
  let current, opened=false, renewing=false, timer, expiry;
  async function login(action) {
    busy(true);
    message.textContent='';
    try { await action(); }
    catch (error) {
      message.textContent = ({
        'auth/popup-blocked':'Разрешите всплывающие окна для входа через Google.',
        'auth/popup-closed-by-user':'Окно входа закрыто.',
        'auth/network-request-failed':'Проверьте подключение к интернету.',
        'auth/too-many-requests':'Слишком много попыток. Повторите позже.',
        'auth/unauthorized-domain':'Домен карты не разрешён в настройках входа заказов.'
      })[error.code] || 'Войти не удалось. Проверьте рабочую почту и пароль.';
      busy(false);
    }
  }
  form.onsubmit = e => {
    e.preventDefault();
    login(()=>orders.signInWithEmailAndPassword(fields.email.value.trim(),fields.password.value));
  };
  fields.google.onclick = ()=>login(async()=>{
    const plugin = window.Capacitor?.Plugins?.FirebaseAuthentication;
    if (window.Capacitor?.isNativePlatform?.() && plugin?.signInWithGoogle) {
      const result = await plugin.signInWithGoogle({skipNativeAuth:true,useCredentialManager:false});
      return orders.signInWithCredential(firebase.auth.GoogleAuthProvider.credential(result.credential.idToken));
    }
    return orders.signInWithPopup(new firebase.auth.GoogleAuthProvider());
  });
  function lock() {
    clearTimeout(timer);
    if (!dialog.open) dialog.showModal();
    document.body.classList.remove('staff-verified');
    if (opened) map.database().goOffline();
    location.reload();
  }
  fields.leave.onclick = logout.onclick = async()=>{
    if (!dialog.open) dialog.showModal();
    try { await orders.signOut(); }
    catch { message.textContent='Не удалось выйти. Повторите попытку.'; busy(false); fields.leave.hidden=false; }
  };
  async function check() {
    if (renewing || !current) return;
    renewing=true;
    busy(true);
    message.textContent='Проверяем доступ к складу…';
    try {
      await persistence;
      const response = await fetch('https://europe-west1-warehouse-map-b6ed6.cloudfunctions.net/ordersMapSession',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({idToken:await current.getIdToken()}),signal:AbortSignal.timeout(35000)
      });
      if (!response.ok) throw Error(String(response.status));
      const result = await response.json();
      if (opened && result.mapRole !== window.staffMapRole) return lock();
      await dataAuth.signInWithCustomToken(result.token);
      window.staffMapRole = result.mapRole;
      clearTimeout(expiry);
      expiry=setTimeout(lock, 570000);
      timer=setTimeout(check, 300000);
      if (!opened) {
        form.reset();
        ready(orders,map);
        opened=true;
        document.body.classList.add('staff-verified');
        dialog.close();
      }
    } catch (error) {
      if (opened) {
        if (error.message==='403') return lock();
        timer=setTimeout(check,30000);
        return;
      }
      message.textContent=error.message==='403'?'Нет доступа. Нужен активный аккаунт сотрудника в заказах.':'Не удалось проверить доступ. Повторите попытку.';
      fields.retry.hidden=fields.leave.hidden=false;
      busy(false);
    } finally { renewing=false; }
  }
  fields.retry.onclick=check;
  orders.onAuthStateChanged(user=>{
    if (current && user?.uid !== current.uid) return lock();
    current=user;
    if (user) check();
    else busy(false);
  });
};
