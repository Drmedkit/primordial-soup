const AUTH_URL = 'https://auth.tobiasbuilds.com';

const icon = (path) => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
const USER_ICON = icon('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>');
const LOGIN_ICON = icon('<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5M15 12H3"/>');
const LOGOUT_ICON = icon('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m14 17 5-5-5-5M19 12H9"/>');

const mount = document.createElement('div');
mount.className = 'evolve-account reveal r5';
mount.setAttribute('aria-live', 'polite');
const titleButtons = document.querySelector('.titel-knoppen');
titleButtons?.insertAdjacentElement('afterend', mount);

function login() {
  const url = new URL('/login', AUTH_URL);
  url.searchParams.set('return_to', window.location.href);
  window.location.assign(url.toString());
}

function renderSignedOut({ offline = false } = {}) {
  mount.replaceChildren();
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'evolve-account-login';
  button.innerHTML = `${LOGIN_ICON}<span>${offline ? 'Account server offline' : 'Use Tobias Builds account'}</span>`;
  button.addEventListener('click', login);
  mount.append(button);
}

function renderSignedIn(session) {
  mount.replaceChildren();
  const profile = document.createElement('a');
  profile.className = 'evolve-account-profile';
  profile.href = `${AUTH_URL}/account`;
  profile.innerHTML = USER_ICON;
  const label = document.createElement('span');
  label.textContent = `@${session.user.username}`;
  profile.append(label);

  const logout = document.createElement('button');
  logout.type = 'button';
  logout.className = 'evolve-account-logout';
  logout.title = 'Sign out everywhere';
  logout.setAttribute('aria-label', 'Sign out everywhere');
  logout.innerHTML = LOGOUT_ICON;
  logout.addEventListener('click', async () => {
    logout.disabled = true;
    try {
      const response = await fetch(`${AUTH_URL}/api/v1/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': session.csrfToken,
        },
        body: '{}',
      });
      if (!response.ok) throw new Error(`Logout failed (${response.status})`);
      renderSignedOut();
    } catch {
      logout.disabled = false;
      logout.title = 'Could not sign out. Try again.';
    }
  });
  mount.append(profile, logout);
}

async function refreshAccount() {
  mount.innerHTML = '<span class="evolve-account-loading" aria-label="Checking account"></span>';
  try {
    const response = await fetch(`${AUTH_URL}/api/v1/session`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`Account check failed (${response.status})`);
    const session = await response.json();
    if (session.user) renderSignedIn(session);
    else renderSignedOut();
  } catch {
    renderSignedOut({ offline: true });
  }
}

if (mount.isConnected) void refreshAccount();
