import { api } from '../api.js';
import { drawQr } from '../qr.js';
import { mountNavigation, signInUrl } from '../navigation.js';
import { el, formatCountdown, formatMoney, showMessage } from '../ui.js';

const list = document.querySelector('#tickets');
const status = document.querySelector('#status');
const feedback = document.querySelector('#error');
const waitlist = document.querySelector('#waitlist');
const waitlistError = document.querySelector('#waitlist-error');
let previousWaitlist;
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
  if (booking.refundCents > 0) article.insertBefore(el('p', {}, [`Refunded ${formatMoney(booking.refundCents)}`]), controls);
  if (booking.status === 'paid') {
    const canvas = el('canvas', { class: 'ticket-qr', role: 'img', 'aria-label': 'Signed ticket QR code', hidden: '' });
    const code = el('textarea', { readonly: '', rows: '3' });
    const label = el('label', { hidden: '' }, ['Ticket code for manual check-in', code]);
    const download = el('button', { class: 'text-button', type: 'button', hidden: '' }, ['Download ticket QR']);
    const state = el('p', { role: 'status' });
    const ticket = el('details', { class: 'ticket-code' }, [
      el('summary', {}, ['Show ticket QR code']), state, canvas, download, label,
    ]);
    download.addEventListener('click', () => {
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        el('a', { href: url, download: `ticket-${booking.reference}.png` }).click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      });
    });
    let loaded = false;
    ticket.addEventListener('toggle', async () => {
      if (!ticket.open || loaded) return;
      loaded = true;
      state.textContent = 'Loading ticket…';
      try {
        const { token } = await api.ticket(booking.reference);
        drawQr(canvas, token);
        code.value = token;
        canvas.hidden = false;
        label.hidden = false;
        download.hidden = false;
        state.textContent = '';
      } catch (failure) {
        state.textContent = failure.message;
        loaded = false;
      }
    });
    article.append(ticket);
  }
  if (booking.status === 'pending' || booking.status === 'paid') {
    const cancel = el('button', { class: 'text-button', type: 'button' }, ['Review cancellation']);
    const quote = el('div', { class: 'refund-confirmation', hidden: '' });
    const amount = el('p');
    const confirm = el('button', { class: 'button', type: 'button' }, ['Confirm cancellation']);
    const dismiss = el('button', { class: 'text-button', type: 'button' }, ['Keep booking']);
    quote.append(amount, el('div', { class: 'account-actions' }, [confirm, dismiss]));
    article.append(quote);
    let expectedRefundCents;

    function update(result) {
      const replacement = row({ ...booking, ...result });
      article.replaceWith(replacement);
      const heading = replacement.querySelector('h2');
      heading.tabIndex = -1;
      heading.focus();
    }

    if (booking.status === 'pending') {
      const approve = el('button', { class: 'button', type: 'button' }, ['Pay with demo card']);
      approve.addEventListener('click', async () => {
        approve.disabled = cancel.disabled = true;
        showMessage(error);
        try {
          update(await api.pay(booking.reference));
        } catch (failure) {
          showMessage(error, failure.message);
          approve.disabled = cancel.disabled = false;
        }
      });
      controls.append(approve);
    }
    controls.append(cancel);
    cancel.addEventListener('click', async () => {
      cancel.disabled = true;
      showMessage(error);
      try {
        const latest = await api.refundQuote(booking.reference);
        expectedRefundCents = latest.refundCents;
        amount.textContent = `Mock refund: ${formatMoney(expectedRefundCents)}`;
        quote.hidden = false;
        controls.hidden = true;
        confirm.focus();
      } catch (failure) {
        showMessage(error, failure.message);
      } finally {
        cancel.disabled = false;
      }
    });
    dismiss.addEventListener('click', () => {
      quote.hidden = true;
      controls.hidden = false;
      cancel.focus();
    });
    confirm.addEventListener('click', async () => {
      confirm.disabled = dismiss.disabled = true;
      try {
        update(await api.cancelBooking(booking.reference, { expectedRefundCents }));
        await refreshWaitlist();
      } catch (failure) {
        quote.hidden = true;
        controls.hidden = false;
        showMessage(error, failure.message);
        cancel.focus();
      } finally {
        confirm.disabled = dismiss.disabled = false;
      }
    });
  }
  return article;
}

async function refreshBookings() {
  const bookings = await api.listBookings();
  list.replaceChildren(...bookings.map(row));
  status.textContent = bookings.length ? 'Only bookings made with this account are shown.' : 'You have no bookings yet.';
}

function waitlistRow(entry) {
  const article = el('article', { class: 'panel account-card' }, [
    el('h3', {}, [entry.eventTitle]),
    el('p', { class: 'muted' }, [entry.tierName]),
  ]);
  if (entry.status === 'waiting') {
    article.append(el('p', {}, ['You’re on the waitlist.']));
    return article;
  }

  const timer = el('span', { role: 'timer', 'data-offer-expires': entry.offerExpiresAt },
    [formatCountdown(entry.offerExpiresAt)]);
  const accept = el('button', { type: 'button', class: 'button' }, ['Accept offer']);
  accept.addEventListener('click', async () => {
    accept.disabled = true;
    showMessage(waitlistError);
    try {
      await api.acceptWaitlist(entry.id);
      await refreshBookings();
      await refreshWaitlist();
      const heading = list.querySelector('h2');
      heading.tabIndex = -1;
      heading.focus();
    } catch (failure) {
      showMessage(waitlistError, failure.message);
      if (failure.code !== 'OFFER_EXPIRED') accept.disabled = false;
    }
  });
  article.append(el('p', { class: 'hold' }, ['One seat held for ', timer]), accept);
  return article;
}

async function refreshWaitlist() {
  const entries = await api.listWaitlist();
  const snapshot = JSON.stringify(entries);
  if (snapshot === previousWaitlist) return;
  previousWaitlist = snapshot;
  waitlist.replaceChildren(...entries.map(waitlistRow));
  if (!entries.length) waitlist.append(el('p', { class: 'muted' }, ['You have no active waitlist entries.']));
}

function updateOffers() {
  const now = Date.now();
  for (const timer of waitlist.querySelectorAll('[data-offer-expires]')) {
    const expiry = Number(timer.dataset.offerExpires);
    timer.textContent = formatCountdown(expiry, now);
    if (expiry <= now) timer.closest('article').querySelector('button').disabled = true;
  }
}

try {
  await Promise.all([refreshBookings(), refreshWaitlist()]);
  setInterval(updateOffers, 250);
  const poll = setInterval(() => {
    if (!document.hidden) refreshWaitlist().catch((failure) => {
      showMessage(waitlistError, failure.message);
      if (failure.code === 'UNAUTHENTICATED') clearInterval(poll);
    });
  }, 3000);
} catch (failure) {
  status.textContent = '';
  showMessage(feedback, failure.message);
  if (failure.code === 'UNAUTHENTICATED') list.append(el('a', { href: signInUrl() }, ['Sign in']));
}
