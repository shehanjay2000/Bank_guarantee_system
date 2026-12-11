import { auth, firebaseConfigured } from './firebase.js';
import {
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signOut,
  updatePassword
} from 'https://www.gstatic.com/firebasejs/12.5.0/firebase-auth.js';

let authUiInitialized = false;

function createPasswordDialog() {
  if (document.getElementById('password-dialog')) return;

  const dialog = document.createElement('div');
  dialog.id = 'password-dialog';
  dialog.className = 'password-dialog hidden';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'password-dialog-title');
  dialog.innerHTML = `
    <section class="password-dialog-card">
      <div class="password-dialog-header">
        <div>
          <span class="password-dialog-kicker">ACCOUNT SECURITY</span>
          <h2 id="password-dialog-title">Change password</h2>
        </div>
        <button type="button" class="password-dialog-close" data-password-close aria-label="Close">&times;</button>
      </div>
      <form id="password-change-form">
        <div class="password-field">
          <label for="current-password">Current password</label>
          <input id="current-password" type="password" autocomplete="current-password" required />
        </div>
        <div class="password-field">
          <label for="new-password">New password</label>
          <input id="new-password" type="password" autocomplete="new-password" minlength="6" required />
        </div>
        <div class="password-field">
          <label for="confirm-password">Confirm new password</label>
          <input id="confirm-password" type="password" autocomplete="new-password" minlength="6" required />
        </div>
        <p id="password-dialog-message" class="password-dialog-message" role="status" aria-live="polite"></p>
        <div class="password-dialog-actions">
          <button type="button" class="password-button-secondary" data-password-close>Cancel</button>
          <button type="submit" class="password-button-primary">Change password</button>
        </div>
      </form>
    </section>`;

  document.body.appendChild(dialog);
}

function openPasswordDialog() {
  createPasswordDialog();
  const dialog = document.getElementById('password-dialog');
  const form = document.getElementById('password-change-form');
  form.reset();
  document.getElementById('password-dialog-message').textContent = '';
  dialog.classList.remove('hidden');
  document.body.classList.add('password-dialog-open');
  document.getElementById('current-password').focus();
}

function closePasswordDialog() {
  const dialog = document.getElementById('password-dialog');
  if (!dialog) return;
  dialog.classList.add('hidden');
  document.body.classList.remove('password-dialog-open');
}

function setupPasswordChange(user) {
  createPasswordDialog();

  document.querySelectorAll('[data-auth-password]').forEach((button) => {
    if (button.dataset.passwordListener) return;
    button.dataset.passwordListener = 'true';
    button.addEventListener('click', openPasswordDialog);
  });

  document.querySelectorAll('[data-password-close]').forEach((button) => {
    if (button.dataset.passwordCloseListener) return;
    button.dataset.passwordCloseListener = 'true';
    button.addEventListener('click', closePasswordDialog);
  });

  const dialog = document.getElementById('password-dialog');
  if (!dialog.dataset.backdropListener) {
    dialog.dataset.backdropListener = 'true';
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) closePasswordDialog();
    });
  }

  if (!dialog.dataset.escapeListener) {
    dialog.dataset.escapeListener = 'true';
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !dialog.classList.contains('hidden')) closePasswordDialog();
    });
  }

  const form = document.getElementById('password-change-form');
  if (form.dataset.submitListener) return;
  form.dataset.submitListener = 'true';

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const currentPassword = document.getElementById('current-password').value;
    const newPassword = document.getElementById('new-password').value;
    const confirmPassword = document.getElementById('confirm-password').value;
    const message = document.getElementById('password-dialog-message');
    const submitButton = form.querySelector('[type="submit"]');

    message.className = 'password-dialog-message';

    if (newPassword !== confirmPassword) {
      message.textContent = 'The new passwords do not match.';
      message.classList.add('password-dialog-message-error');
      document.getElementById('confirm-password').focus();
      return;
    }

    if (newPassword === currentPassword) {
      message.textContent = 'New password must be different from the current password.';
      message.classList.add('password-dialog-message-error');
      return;
    }

    submitButton.disabled = true;
    submitButton.textContent = 'Changing…';
    message.textContent = '';

    try {
      if (!user.email) throw new Error('Account email is unavailable.');

      const credential = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, credential);
      await updatePassword(user, newPassword);

      message.textContent = 'Password changed successfully. Please sign in again.';
      message.classList.add('password-dialog-message-success');

      submitButton.textContent = 'Changed';
      setTimeout(async () => {
        sessionStorage.removeItem('bg_token');
        await signOut(auth);
        window.location.replace('index.html');
      }, 1000);
    } catch (error) {
      const messages = {
        'auth/wrong-password': 'The current password is incorrect.',
        'auth/invalid-credential': 'The current password is incorrect.',
        'auth/requires-recent-login': 'Please sign out and sign in again before changing your password.',
        'auth/weak-password': 'Choose a stronger password with at least 6 characters.',
        'auth/too-many-requests': 'Too many attempts. Please wait and try again.',
        'auth/network-request-failed': 'Unable to connect. Check your internet connection.'
      };
      message.textContent = messages[error.code] || 'Unable to change password. Please try again.';
      message.classList.add('password-dialog-message-error');
      submitButton.disabled = false;
      submitButton.textContent = 'Change password';
    }
  });
}

if (!firebaseConfigured) {
  window.location.replace('index.html');
} else {
  onAuthStateChanged(auth, (user) => {
    let token = null;

    try {
      token = JSON.parse(
        sessionStorage.getItem('bg_token') || 'null'
      );
    } catch (error) {
      sessionStorage.removeItem('bg_token');
    }

    const validToken =
      token?.value && token.expires > Date.now();

    if (!user || !validToken) {
      sessionStorage.removeItem('bg_token');

      const page =
        `${window.location.pathname.split('/').pop()}${window.location.search}`;

      window.location.replace(
        `index.html?next=${encodeURIComponent(page)}`
      );

      return;
    }
    document.documentElement.style.visibility = 'visible';

    if (!authUiInitialized) {
      authUiInitialized = true;

      document.querySelectorAll('[data-auth-logout]').forEach((button) => {
        button.addEventListener('click', async () => {
          button.disabled = true;
          try {
            sessionStorage.removeItem('bg_token');
            await signOut(auth);
            window.location.replace('index.html');
          } catch (error) {
            console.error('Unable to sign out:', error);
            button.disabled = false;
            alert('Sign out failed. Please try again.');
          }
        });
      });

      setupPasswordChange(user);
    }
  });
}