import { api } from '../api.js';
import { mountNavigation, roleDestination } from '../navigation.js';
import { saveSession } from '../session.js';
import { showMessage } from '../ui.js';

mountNavigation();
for (const action of ['login', 'signup']) {
  const form = document.querySelector(`#${action}-form`);
  const feedback = document.querySelector(`#${action}-message`);
  const button = form.querySelector('button');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    button.disabled = true;
    const label = button.textContent;
    button.textContent = 'Please wait…';
    showMessage(feedback);
    try {
      const session = await api[action](Object.fromEntries(new FormData(form)));
      saveSession(session);
      const next = new URLSearchParams(location.search).get('next');
      const returnToEvent = session.user.role === 'attendee' && next?.startsWith('/event.html?');
      location.assign(returnToEvent ? next : roleDestination(session.user.role));
    } catch (error) {
      showMessage(feedback, error.message);
      button.disabled = false;
      button.textContent = label;
    } finally {
      form.elements.password.value = '';
    }
  });
  button.disabled = false;
}
