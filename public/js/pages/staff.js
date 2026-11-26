import { api } from '../api.js';
import { mountNavigation, signInUrl } from '../navigation.js';
import { el, showMessage } from '../ui.js';

const status = document.querySelector('#status');
const error = document.querySelector('#error');
mountNavigation();
try {
  const user = await api.me();
  if (user.role === 'staff') {
    document.querySelector('#staff-identity').textContent = user.email;
    document.querySelector('#staff-panel').hidden = false;
  } else {
    showMessage(error, 'This workspace is for staff accounts.');
  }
} catch (failure) {
  showMessage(error, failure.message);
  if (failure.code === 'UNAUTHENTICATED') error.after(el('a', { href: signInUrl() }, ['Sign in']));
} finally {
  status.textContent = '';
}
