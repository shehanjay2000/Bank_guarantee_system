/* auth.js — Google OAuth + Sheets API (boi.lk accounts) */
const TOKEN_KEY = 'bg_token';
let tokenClient = null;
let signInPromise = null;
let signInDone = null;

function getStoredToken() {
  try {
    const t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null');
    if (t && t.expires > Date.now() + 60000) return t.value;
  } catch (e) {}
  return null;
}

function showSignInOverlay() {
  if (document.getElementById('signin-overlay')) return;
  const o = document.createElement('div');
  o.id = 'signin-overlay';
  o.style.cssText = 'position:fixed;inset:0;background:rgba(0,48,135,.92);z-index:99999;' +
    'display:flex;flex-direction:column;align-items:center;justify-content:center;' +
    'color:#fff;font-family:Segoe UI,Arial,sans-serif;text-align:center;padding:1rem';
  o.innerHTML = `
    <div style="font-size:20px;font-weight:600;margin-bottom:8px">BOI Investment Services</div>
    <div style="font-size:14px;opacity:.8;margin-bottom:24px">Sign in with your boi.lk account to continue</div>
    <button id="signin-btn" style="background:#fff;color:#003087;border:none;padding:12px 28px;
      border-radius:8px;font-size:15px;font-weight:600;cursor:pointer">Sign in with Google</button>
    <div id="signin-error" style="margin-top:16px;font-size:13px;color:#ffd7d7"></div>`;
  document.body.appendChild(o);
  document.getElementById('signin-btn').onclick = () => tokenClient.requestAccessToken();
}

function ensureSignedIn() {
  if (getStoredToken()) return Promise.resolve();
  if (signInPromise) return signInPromise;

  signInPromise = new Promise(resolve => {
    signInDone = resolve;

    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: CONFIG.CLIENT_ID,
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      hd: 'boi.lk',
      callback: resp => {
        if (resp.error) {
          const el = document.getElementById('signin-error');
          if (el) el.textContent = 'Sign-in failed: ' + resp.error;
          return;
        }
        sessionStorage.setItem(TOKEN_KEY, JSON.stringify({
          value: resp.access_token,
          expires: Date.now() + (resp.expires_in * 1000)
        }));
        const o = document.getElementById('signin-overlay');
        if (o) o.remove();
        signInPromise = null;
        signInDone();
      }
    });

    showSignInOverlay();
  });
  return signInPromise;
}

async function authFetch(url, options = {}) {
  await ensureSignedIn();
  const resp = await fetch(url, {
    ...options,
    headers: { ...(options.headers || {}), Authorization: 'Bearer ' + getStoredToken() }
  });
  if (resp.status === 401) {                // token expired or revoked
    sessionStorage.removeItem(TOKEN_KEY);
    return authFetch(url, options);
  }
  return resp;
}

const SHEETS_BASE = () => `https://sheets.googleapis.com/v4/spreadsheets/${CONFIG.SHEET_ID}/values/`;
const tabRange = tab => encodeURIComponent(`'${tab}'`);

// Same shape the old Apps Script returned: { data: [[...], ...] } or { error }
async function sheetsGet(tab) {
  const resp = await authFetch(SHEETS_BASE() + tabRange(tab));
  const json = await resp.json();
  if (!resp.ok) return { error: json.error?.message || 'Sheets API error' };
  return { data: json.values || [] };
}

async function sheetsAppend(tab, row) {
  const url = SHEETS_BASE() + tabRange(tab) +
    ':append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS';
  const resp = await authFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ values: [row] })
  });
  if (!resp.ok) {
    const json = await resp.json();
    throw new Error(json.error?.message || 'Could not write to the sheet');
  }
}