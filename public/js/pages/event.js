import { getEvent, createBooking, pay } from '../api.js';
import { el, formatCountdown, formatEventDate, formatMoney, showMessage } from '../ui.js';

const byId = (id) => document.getElementById(id);
const tiers = byId('tiers');
const ticketForm = byId('ticket-form');
const quantity = byId('quantity');
const reserve = byId('reserve');
const orderItem = byId('order-item');
const orderTotal = byId('order-total');
const payment = byId('payment');
const payButton = byId('pay');
const restart = byId('restart');
const eventId = new URLSearchParams(location.search).get('id');
let event;
let booking;
let timer;

function selectedTier() {
  const selected = tiers.querySelector('input:checked');
  return event.tiers.find(({ id }) => id === selected?.value);
}

function updateSummary(resetQuantity = false) {
  const tier = selectedTier();
  quantity.disabled = !tier;
  if (tier) {
    quantity.max = Math.min(10, tier.seatsLeft);
    if (resetQuantity && (!quantity.validity.valid || quantity.value === '')) quantity.value = '1';
  }
  const count = quantity.valueAsNumber;
  const valid = tier && quantity.validity.valid && Number.isInteger(count);
  reserve.disabled = !valid;
  byId('quantity-info').textContent = tier
    ? `Up to ${quantity.max} tickets per booking.` : 'There are no available tickets for this event.';
  orderItem.textContent = valid ? `${count} × ${tier.name}` : 'Choose a ticket tier and a valid quantity.';
  orderTotal.textContent = valid ? formatMoney(count * tier.priceCents) : '—';
}

function showTiers() {
  tiers.replaceChildren(...event.tiers.map((tier) => {
    const input = el('input', { type: 'radio', name: 'tier', value: tier.id });
    input.disabled = tier.seatsLeft === 0;
    return el('label', { class: 'tier' }, [
      input,
      el('span', { class: 'tier-details' }, [
        el('strong', {}, [tier.name]),
        el('small', { class: input.disabled ? 'card-sold-out' : 'muted' },
          [input.disabled ? 'Sold out' : `${tier.seatsLeft} available`]),
      ]),
      el('span', { class: 'tier-price' }, [formatMoney(tier.priceCents)]),
    ]);
  }));
  const first = tiers.querySelector('input:not(:disabled)');
  if (first) first.checked = true;
  updateSummary(true);
}

function expireCheckout() {
  clearInterval(timer);
  payButton.disabled = true;
  byId('outcome').disabled = true;
  restart.hidden = false;
  showMessage(byId('payment-error'), 'Your checkout expired. Choose tickets again to start a new hold.');
}

function updateCountdown() {
  byId('countdown').textContent = formatCountdown(booking.expiresAt);
  if (Date.now() >= booking.expiresAt) expireCheckout();
}

tiers.addEventListener('change', () => updateSummary(true));
quantity.addEventListener('input', () => updateSummary());
ticketForm.addEventListener('submit', async (submission) => {
  submission.preventDefault();
  if (reserve.disabled || !ticketForm.reportValidity()) return;
  const tier = selectedTier();
  reserve.disabled = true;
  try {
    booking = await createBooking({ tierId: tier.id, quantity: quantity.valueAsNumber });
    ticketForm.hidden = true;
    orderItem.textContent = `${booking.quantity} × ${tier.name}`;
    orderTotal.textContent = formatMoney(booking.amountCents);
    payment.hidden = false;
    byId('outcome').value = 'approve';
    byId('outcome').disabled = false;
    payButton.disabled = false;
    restart.hidden = true;
    showMessage(byId('payment-error'));
    showMessage(byId('booking-error'));
    timer = setInterval(updateCountdown, 250);
    updateCountdown();
    byId('order-title').focus();
  } catch (failure) {
    showMessage(byId('booking-error'), failure.message);
    updateSummary();
  }
});

payment.addEventListener('submit', async (submission) => {
  submission.preventDefault();
  if (payButton.disabled) return;
  payButton.disabled = true;
  try {
    const paid = await pay(booking.reference, { decline: byId('outcome').value === 'decline' });
    clearInterval(timer);
    payment.hidden = true;
    byId('reference').textContent = paid.reference;
    byId('confirmation').hidden = false;
    byId('confirmation').focus();
  } catch (failure) {
    if (failure.code === 'EXPIRED') expireCheckout();
    else {
      showMessage(byId('payment-error'), failure.message);
      payButton.disabled = false;
    }
  }
});

restart.addEventListener('click', async () => {
  event = await getEvent(eventId);
  payment.hidden = true;
  ticketForm.hidden = false;
  quantity.value = '1';
  showTiers();
  (tiers.querySelector('input:checked') ?? byId('order-title')).focus();
});

try {
  event = await getEvent(eventId);
  document.title = `${event.title} | Group 38 Event Ticketing`;
  byId('event-title').textContent = event.title;
  byId('category').textContent = event.category;
  byId('event-date').textContent = formatEventDate(event.startsAt);
  byId('event-location').textContent = `${event.venue} · ${event.city}`;
  byId('description').textContent = event.description;
  byId('event-image').src = event.image;
  showTiers();
  byId('event').hidden = false;
} catch (failure) {
  showMessage(byId('load-error'), failure.message);
}
