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
const submitButton = loginForm.querySelector('[type="submit"]');
const requestedPage = new URLSearchParams(window.location.search).get('next') || '';
const destination = /^(app|report)\.html(\?.*)?$/.test(requestedPage) ? requestedPage : 'app.html';

const showPage = () => { document.documentElement.style.visibility = 'visible'; };

const TOKEN_KEY = 'bg_token';
const hasSheetsToken = () => {
  try {
    const t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null');
    return !!(t && t.expires > Date.now() + 60000);
  } catch (e) { return false; }
};

if (firebaseConfigured) {
  onAuthStateChanged(auth, (user) => {
    if (user && hasSheetsToken()) {
      window.location.replace(destination);
    } else {
      showPage();
    }
  });
} else {
  formMessage.textContent =
    'Firebase is not configured yet. Add your Firebase project settings in js/firebase.js.';

  showPage();
}

passwordToggle.addEventListener('click', () => {
  const isPassword = passwordInput.type === 'password';
  passwordInput.type = isPassword ? 'text' : 'password';
  passwordToggle.textContent = isPassword ? 'Hide' : 'Show';
  passwordToggle.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
  passwordToggle.setAttribute('aria-pressed', String(isPassword));
});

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
      formMessage.textContent =
        'Please sign in with Google to authorize Google Sheets access.';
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

loginForm.addEventListener('input', () => {
  if (firebaseConfigured) formMessage.textContent = '';
});

document.getElementById('google-signin').addEventListener('click', async () => {
  formMessage.textContent = '';
  try {
    const provider = new GoogleAuthProvider();
    provider.addScope('https://www.googleapis.com/auth/spreadsheets');
    provider.setCustomParameters({ hd: 'boi.lk' });
    const result = await signInWithPopup(auth, provider);
    const cred = GoogleAuthProvider.credentialFromResult(result);

    if (!cred?.accessToken) {
      throw new Error('Google Sheets access token was not received.');
    }

    sessionStorage.setItem(TOKEN_KEY, JSON.stringify({
      value: cred.accessToken,
      expires: Date.now() + 55 * 60 * 1000
    }));
    window.location.replace(destination);
  } catch (error) {
    formMessage.textContent = 'Google sign-in failed: ' + (error.code || error.message);
  }
});