import { api } from '../api.js';
import { mountNavigation, signInUrl } from '../navigation.js';
import { el, formatMoney, showMessage } from '../ui.js';

const list = document.querySelector('#tickets');
const status = document.querySelector('#status');
const feedback = document.querySelector('#error');
mountNavigation();

function row(booking) {
  const controls = el('div', { class: 'account-actions' });
  const error = el('p', { role: 'alert', class: 'error', hidden: '' });
  const article = el('article', { class: 'panel account-card' }, [
    el('h2', {}, [booking.eventTitle]),
    el('p', { class: 'muted' }, [`${booking.quantity} × ${booking.tierName} · ${formatMoney(booking.amountCents)}`]),
    el('p', {}, [`${booking.status[0].toUpperCase()}${booking.status.slice(1)} · Reference ${booking.reference}`]),
    controls, error,
  ]);
  if (booking.status === 'pending') {
    const approve = el('button', { class: 'button', type: 'button' }, ['Pay with demo card']);
    const cancel = el('button', { class: 'text-button', type: 'button' }, ['Cancel booking']);
    function run(button, action) {
      button.addEventListener('click', async () => {
        approve.disabled = cancel.disabled = true;
        showMessage(error);
        try {
          const result = await action();
          const replacement = row({ ...booking, status: result.status });
          article.replaceWith(replacement);
          const heading = replacement.querySelector('h2');
          heading.tabIndex = -1;
          heading.focus();
        } catch (failure) {
          showMessage(error, failure.message);
          approve.disabled = cancel.disabled = false;
        }
      });
    }
    run(approve, () => api.pay(booking.reference));
    run(cancel, () => api.cancelBooking(booking.reference));
    controls.append(approve, cancel);
  }
  return article;
}

try {
  const bookings = await api.listBookings();
  list.replaceChildren(...bookings.map(row));
  status.textContent = bookings.length ? 'Only bookings made with this account are shown.' : 'You have no bookings yet.';
} catch (failure) {
  status.textContent = '';
  showMessage(feedback, failure.message);
  if (failure.code === 'UNAUTHENTICATED') list.append(el('a', { href: signInUrl() }, ['Sign in']));
}
