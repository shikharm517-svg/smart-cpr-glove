'use strict';

// Login/logout ka simple sa logic
// login page se /api/login par credentials bhejte hain, token milta hai
// jo localStorage me save ho jata hai. Dashboard bina token ke nahi khulta.

const TOKEN_KEY = 'cprGloveToken';

function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

// ---- login form (only present on login.html) ----
const loginForm = document.getElementById('loginForm');
if (loginForm) {
  // pehle se login hai to seedha dashboard bhej do
  if (getToken()) window.location.href = 'dashboard.html';

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('loginBtn');
    const errorBox = document.getElementById('loginError');
    const username = document.getElementById('username').value.trim();
    const password = document.getElementById('password').value;

    btn.disabled = true;
    btn.textContent = 'Logging in…';
    errorBox.style.display = 'none';

    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (data.ok && data.token) {
        localStorage.setItem(TOKEN_KEY, data.token);
        window.location.href = 'dashboard.html';
        return;
      }
      errorBox.textContent = data.error || 'Login failed. Try again.';
      errorBox.style.display = 'block';
    } catch (err) {
      errorBox.textContent = 'Server not reachable. Is the backend running?';
      errorBox.style.display = 'block';
    }
    btn.disabled = false;
    btn.textContent = 'Login';
  });
}

// ---- dashboard guard + logout (used by dashboard.html) ----
function requireLogin() {
  if (!getToken()) window.location.href = 'login.html';
}

async function logout() {
  const token = getToken();
  localStorage.removeItem(TOKEN_KEY);
  try {
    await fetch('/api/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
  } catch (e) { /* token already cleared locally */ }
  window.location.href = 'login.html';
}
