import { auth, firebaseConfigured } from './firebase.js';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithPopup
} from 'https://www.gstatic.com/firebasejs/12.5.0/firebase-auth.js';

const loginForm = document.getElementById('login-form');
const passwordInput = document.getElementById('password');
const passwordToggle = document.getElementById('password-toggle');
const formMessage = document.getElementById('form-message');
const googleButton = document.getElementById('google-signin');
const submitButton = loginForm.querySelector('[type="submit"]');
const requestedPage = new URLSearchParams(window.location.search).get('next') || '';
const destination = /^(app|report)\.html(\?.*)?$/.test(requestedPage) ? requestedPage : 'app.html';

const TOKEN_KEY = 'bg_token';
const hasSheetsToken = () => {
  try {
    const t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null');
    return !!(t && t.expires > Date.now() + 60000);
  } catch (e) { return false; }
};

const showPage = () => { document.documentElement.style.visibility = 'visible'; };

// Only skip the login page if the user also has a valid Sheets token.
// Otherwise the app would send them straight back here in a loop.
if (firebaseConfigured) {
  onAuthStateChanged(auth, (user) => {
    if (user && hasSheetsToken()) window.location.replace(destination);
    else showPage();
  });
} else {
  formMessage.textContent = 'Firebase is not configured yet. Add your Firebase project settings in js/firebase.js.';
  showPage();
}

passwordToggle.addEventListener('click', () => {
  const isPassword = passwordInput.type === 'password';
  passwordInput.type = isPassword ? 'text' : 'password';
  passwordToggle.textContent = isPassword ? 'Hide' : 'Show';
  passwordToggle.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
  passwordToggle.setAttribute('aria-pressed', String(isPassword));
});

// Email + password sign-in (does not give access to the sheet by itself)
loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!firebaseConfigured) return;

  const email = document.getElementById('email').value.trim();
  const password = passwordInput.value;
  submitButton.disabled = true;
  submitButton.textContent = 'Signing in…';
  formMessage.textContent = '';

  try {
    await signInWithEmailAndPassword(auth, email, password);
    if (hasSheetsToken()) {
      window.location.replace(destination);
    } else {
      formMessage.textContent = 'Signed in. Now click "Sign in with Google" to connect to the sheet.';
    }
  } catch (error) {
    const messages = {
      'auth/invalid-credential': 'Email or password is incorrect.',
      'auth/user-not-found': 'No account was found for that email.',
      'auth/wrong-password': 'Email or password is incorrect.',
      'auth/too-many-requests': 'Too many attempts. Please wait and try again.',
      'auth/network-request-failed': 'Unable to connect. Check your internet connection.'
    };
    formMessage.textContent = messages[error.code] || 'Sign-in failed. Check your details and try again.';
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = 'Sign in <span aria-hidden="true">→</span>';
  }
});

// Google sign-in: also requests permission to use the spreadsheet
googleButton.addEventListener('click', async () => {
  if (!firebaseConfigured) return;
  formMessage.textContent = '';
  googleButton.disabled = true;
  try {
    const provider = new GoogleAuthProvider();
    provider.addScope('https://www.googleapis.com/auth/spreadsheets');
    provider.setCustomParameters({ hd: 'boi.lk' });
    const result = await signInWithPopup(auth, provider);
    const cred = GoogleAuthProvider.credentialFromResult(result);
    sessionStorage.setItem(TOKEN_KEY, JSON.stringify({
      value: cred.accessToken,
      expires: Date.now() + 55 * 60 * 1000
    }));
    window.location.replace(destination);
  } catch (error) {
    formMessage.textContent = 'Google sign-in failed: ' + (error.code || error.message);
  } finally {
    googleButton.disabled = false;
  }
});

loginForm.addEventListener('input', () => {
  if (firebaseConfigured) formMessage.textContent = '';
});