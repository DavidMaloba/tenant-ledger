// Login + cloud saving for the Tenant Ledger (Firebase: Email/Password + Firestore)
// The ledger lives in one Firestore document: ledger/main
// (fields: tenants, entries, charges). Only the owner's account can read or write it.

const firebaseConfig = {
  apiKey: "AIzaSyDWYd9AVijVPL6CwCLfJj3dfa6bIIOgWNM",
  authDomain: "tenantmanager-f84ef.firebaseapp.com",
  projectId: "tenantmanager-f84ef",
  storageBucket: "tenantmanager-f84ef.firebasestorage.app",
  messagingSenderId: "779121290845",
  appId: "1:779121290845:web:34f89c8aed940e7dbea7b4"
};

// If the newest Firebase files can't be loaded, try the next version
const FIREBASE_VERSIONS = ['13.1.0', '12.16.0'];
const LINKED_KEY = 'tenantLedgerLinked'; // remembers which account this device is already synced with

const $ = id => document.getElementById(id);
const loginForm = $('loginForm');
const loginError = $('loginError');
const loginLoading = $('loginLoading');
const loginBtn = $('loginBtn');
const forgotBtn = $('forgotBtn');
const syncDialog = $('syncDialog');

// ---------- screens ----------

function setLoginError(msg, good) {
  loginError.textContent = msg || '';
  loginError.classList.toggle('visible', Boolean(msg));
  loginError.classList.toggle('good', Boolean(msg) && Boolean(good));
}

function showLogin(msg) {
  document.body.classList.add('locked');
  loginForm.hidden = false;
  loginLoading.hidden = true;
  setLoginError(msg || '');
}

function showLoading(text) {
  document.body.classList.add('locked');
  loginForm.hidden = true;
  loginLoading.hidden = false;
  loginLoading.textContent = text || 'Loading your ledger\u2026';
}

function unlock() {
  document.body.classList.remove('locked');
}

function hhmm() {
  return new Date().toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' });
}

function setStatus(text) {
  if (window.LedgerApp) window.LedgerApp.setStatus(text);
}

function friendlyError(err) {
  const code = (err && err.code) || '';
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found') || code.includes('invalid-email')) {
    return 'Wrong email or password.';
  }
  if (code.includes('too-many-requests')) return 'Too many tries. Wait a few minutes, or use \u201cForgot password?\u201d.';
  if (code.includes('network')) return 'No internet connection. Check your data or Wi-Fi and try again.';
  if (code.includes('user-disabled')) return 'This account has been turned off.';
  return 'Something went wrong (' + (code || 'unknown') + '). Please try again.';
}

// Two-button question shown while the first sync is deciding what to keep
syncDialog.addEventListener('cancel', e => e.preventDefault());
function ask({ title, text, a, b }) {
  return new Promise(resolve => {
    $('syncTitle').textContent = title;
    $('syncText').textContent = text;
    $('syncA').textContent = a;
    $('syncB').textContent = b;
    const finish = value => { syncDialog.close(); resolve(value); };
    $('syncA').onclick = () => finish('a');
    $('syncB').onclick = () => finish('b');
    syncDialog.showModal();
  });
}

// ---------- load Firebase ----------

async function loadFirebase() {
  let lastError;
  for (const v of FIREBASE_VERSIONS) {
    try {
      const base = `https://www.gstatic.com/firebasejs/${v}/`;
      const [app, auth, fs] = await Promise.all([
        import(base + 'firebase-app.js'),
        import(base + 'firebase-auth.js'),
        import(base + 'firebase-firestore.js')
      ]);
      return { app, auth, fs };
    } catch (err) {
      lastError = err;
      console.warn('Could not load Firebase ' + v, err);
    }
  }
  throw lastError;
}

const slowTimer = setTimeout(() => {
  setLoginError('Still trying to reach the sign-in service. Check your internet connection.');
}, 10000);

let fb;
try {
  fb = await loadFirebase();
} catch (err) {
  clearTimeout(slowTimer);
  setLoginError('Could not load the sign-in service. Check your internet connection and refresh the page.');
  throw err;
}
clearTimeout(slowTimer);
setLoginError('');

const app = fb.app.initializeApp(firebaseConfig);
const auth = fb.auth.getAuth(app);

let db;
try {
  // Keeps a copy on the device so the ledger still opens when the internet is weak
  db = fb.fs.initializeFirestore(app, {
    localCache: fb.fs.persistentLocalCache({ tabManager: fb.fs.persistentMultipleTabManager() })
  });
} catch (err) {
  console.warn('Offline copy not available, using a normal connection.', err);
  db = fb.fs.getFirestore(app);
}
const ledgerRef = fb.fs.doc(db, 'ledger', 'main');

loginBtn.disabled = false;

// ---------- sign in / out ----------

loginForm.addEventListener('submit', async e => {
  e.preventDefault();
  setLoginError('');
  loginBtn.disabled = true;
  loginBtn.textContent = 'Signing in\u2026';
  try {
    await fb.auth.signInWithEmailAndPassword(auth, $('loginEmail').value.trim(), $('loginPassword').value);
  } catch (err) {
    setLoginError(friendlyError(err));
  } finally {
    loginBtn.disabled = false;
    loginBtn.textContent = 'Sign in';
  }
});

forgotBtn.addEventListener('click', async () => {
  const email = $('loginEmail').value.trim();
  if (!email) { setLoginError('Type your email first, then tap \u201cForgot password?\u201d.'); return; }
  try {
    await fb.auth.sendPasswordResetEmail(auth, email);
    setLoginError('If that email has an account, a reset link is on its way. Check your inbox and spam.', true);
  } catch (err) {
    setLoginError(friendlyError(err));
  }
});

$('signOutBtn').addEventListener('click', async () => {
  if (!confirm('Sign out on this device? Your data stays safe in the cloud.')) return;
  try { await fb.auth.signOut(auth); } catch (err) { console.warn(err); }
  if (window.LedgerApp) window.LedgerApp.clearLocal();
  try { localStorage.removeItem(LINKED_KEY); } catch (err) { /* ignore */ }
  location.reload();
});

// ---------- syncing ----------

let unsubscribe = null;
let ready = false;
const lastSeen = { tenants: '', entries: '', charges: '' };

function remember(data) {
  lastSeen.tenants = JSON.stringify(data.tenants || []);
  lastSeen.entries = JSON.stringify(data.entries || []);
  lastSeen.charges = JSON.stringify(data.charges || {});
}

function plain(data) {
  return JSON.parse(JSON.stringify(data)); // strips anything Firestore would reject
}

async function uploadAll(data) {
  const clean = plain(data);
  const write = fb.fs.setDoc(ledgerRef, {
    tenants: clean.tenants,
    entries: clean.entries,
    charges: clean.charges,
    updatedAt: fb.fs.serverTimestamp()
  });
  const timeout = new Promise(resolve => setTimeout(() => resolve('slow'), 15000));
  const result = await Promise.race([write, timeout]);
  if (result === 'slow') write.catch(err => console.error(err));
  remember(clean);
}

// Called by the app every time something is saved
window.cloudPush = async function (key, value) {
  if (!ready) return;
  const clean = plain(value);
  lastSeen[key] = JSON.stringify(clean);
  setStatus('Saving\u2026');
  try {
    await fb.fs.updateDoc(ledgerRef, { [key]: clean, updatedAt: fb.fs.serverTimestamp() });
    setStatus('Saved to cloud at ' + hhmm());
  } catch (err) {
    if (err && err.code === 'not-found') {
      try {
        await uploadAll(window.LedgerApp.getData());
        setStatus('Saved to cloud at ' + hhmm());
        return;
      } catch (err2) { err = err2; }
    }
    console.error('Cloud save failed', err);
    setStatus('Could not save to the cloud. Check your internet.');
  }
};

window.addEventListener('offline', () => { if (ready) setStatus('Offline: changes will upload when you are back online'); });
window.addEventListener('online', () => { if (ready) setStatus('Back online, syncing\u2026'); });

async function firstLoad(user, snap) {
  const app_ = window.LedgerApp;
  const linked = localStorage.getItem(LINKED_KEY) === user.uid;
  const cloudHasData = snap.exists();

  if (linked) {
    if (cloudHasData) {
      app_.setData(snap.data());
      remember(snap.data());
    } else {
      await uploadAll(app_.getData());
    }
  } else {
    const local = app_.hasLocalData();
    const local_ = app_.getData();
    const summary = `${local_.entries.length} payment${local_.entries.length === 1 ? '' : 's'} and ${local_.tenants.length} tenant${local_.tenants.length === 1 ? '' : 's'}`;

    if (!cloudHasData && !local) {
      const fresh = app_.freshData();
      await uploadAll(fresh);
      app_.setData(fresh);
    } else if (!cloudHasData && local) {
      const choice = await ask({
        title: 'Saved data found on this device',
        text: `This device has ${summary} saved. Upload them to your cloud ledger, or start with an empty ledger?`,
        a: 'Upload my data',
        b: 'Start fresh'
      });
      if (choice === 'a') {
        await uploadAll(local_);
        remember(local_);
      } else {
        const fresh = app_.freshData();
        await uploadAll(fresh);
        app_.setData(fresh);
      }
    } else if (cloudHasData && !local) {
      app_.setData(snap.data());
      remember(snap.data());
    } else {
      const choice = await ask({
        title: 'Cloud and this device both have data',
        text: `Your cloud ledger already has data, and this device has ${summary} saved. Which one do you want to keep?`,
        a: 'Use the cloud data',
        b: 'Replace cloud with this device'
      });
      if (choice === 'b' && confirm('This will overwrite what is in the cloud with the data on this device. Continue?')) {
        await uploadAll(local_);
        remember(local_);
      } else {
        app_.setData(snap.data());
        remember(snap.data());
      }
    }
    try { localStorage.setItem(LINKED_KEY, user.uid); } catch (err) { /* ignore */ }
  }

  ready = true;
  unlock();
  setStatus('Cloud connected at ' + hhmm());
}

function startSync(user) {
  let first = true;
  unsubscribe = fb.fs.onSnapshot(ledgerRef, async snap => {
    if (first) {
      // Wait for the real answer from the server before deciding anything
      if (snap.metadata.fromCache && !snap.exists()) return;
      first = false;
      try {
        await firstLoad(user, snap);
      } catch (err) {
        console.error(err);
        showLogin('Could not load your ledger (' + ((err && err.code) || (err && err.message) || 'unknown') + ').');
      }
      return;
    }
    if (!ready || snap.metadata.hasPendingWrites || !snap.exists()) return;

    // A change that came from another device
    const d = snap.data();
    const incoming = {
      tenants: JSON.stringify(d.tenants || []),
      entries: JSON.stringify(d.entries || []),
      charges: JSON.stringify(d.charges || {})
    };
    if (incoming.tenants === lastSeen.tenants && incoming.entries === lastSeen.entries && incoming.charges === lastSeen.charges) return;
    remember(d);
    window.LedgerApp.setData(d);
    setStatus('Updated from the cloud at ' + hhmm());
  }, async err => {
    console.error(err);
    if (err && err.code === 'permission-denied') {
      try { await fb.auth.signOut(auth); } catch (e2) { /* ignore */ }
      showLogin('This account is not allowed to open this ledger.');
    } else {
      setStatus('Connection problem. Your last saved copy is still shown.');
    }
  });
}

fb.auth.onAuthStateChanged(auth, user => {
  if (unsubscribe) { unsubscribe(); unsubscribe = null; }
  ready = false;
  if (!user) { showLogin(); return; }
  showLoading('Loading your ledger\u2026');
  startSync(user);
});
