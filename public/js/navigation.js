import { api } from './api.js';
import { currentSession, clearSession } from './session.js';
import { el } from './ui.js';

export function signInUrl() {
  return `/login.html?next=${encodeURIComponent(location.pathname + location.search)}`;
}

const destinations = { attendee: '/tickets.html', organizer: '/organizer.html', staff: '/checkin.html' };
const labels = { attendee: 'My tickets', organizer: 'Organizer', staff: 'Staff' };
export const roleDestination = (role) => destinations[role] ?? '/';

export function mountNavigation() {
  const nav = document.querySelector('.account-nav');
  function render() {
    const role = currentSession()?.user?.role;
    if (!role) {
      nav.replaceChildren(el('a', { class: 'button', href: signInUrl() }, ['Sign in']));
      return;
    }
    const logout = el('button', { type: 'button', class: 'text-button' }, ['Sign out']);
    const feedback = el('p', { role: 'alert', class: 'error account-error' });
    logout.addEventListener('click', async () => {
      logout.disabled = true;
      try {
        await api.logout();
      } catch (failure) {
        if (failure.code !== 'UNAUTHENTICATED') {
          feedback.textContent = 'Could not sign out. Please try again.';
          logout.disabled = false;
          return;
        }
      }
      clearSession();
      location.assign('/');
    });
    nav.replaceChildren(el('a', { class: 'nav-link', href: roleDestination(role) }, [labels[role]]), logout, feedback);
  }
  render();
  window.addEventListener('sessionchange', render);
  window.addEventListener('pageshow', ({ persisted }) => {
    if (persisted) location.reload();
  });
}
