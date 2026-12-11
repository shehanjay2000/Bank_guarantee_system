import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.5.0/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/12.5.0/firebase-auth.js';

const firebaseConfig = {
  apiKey: "AIzaSyCepp0xPbU7Ra-BXG3Y6S_fIqh_I8n7-Yk",
  authDomain: "bankguarantee-5df47.firebaseapp.com",
  projectId: "bankguarantee-5df47",
  storageBucket: "bankguarantee-5df47.firebasestorage.app",
  messagingSenderId: "67541835249",
  appId: "1:67541835249:web:0d3ee26263f66fdc923850",
  measurementId: "G-65C3N9VYZ8"
};

// login.js checks this before trying to sign in
export const firebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);