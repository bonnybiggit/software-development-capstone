import { getEvent, createBooking, pay } from '../api.js';
import { eventArtwork } from '../artwork.js';
import { mountNavigation, signInUrl } from '../navigation.js';
import { currentSession } from '../session.js';
import { el, formatEventDate, formatMoney, showMessage } from '../ui.js';

const byId = (id) => document.getElementById(id);
const tiers = byId('tiers');
const ticketForm = byId('ticket-form');
const quantity = byId('quantity');
const reserve = byId('reserve');
const orderItem = byId('order-item');
const orderTotal = byId('order-total');
const payment = byId('payment');
const payButton = byId('pay');
const eventId = new URLSearchParams(location.search).get('id');
let event;
let booking;
mountNavigation();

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
  const role = currentSession()?.user?.role;
  reserve.disabled = !valid || Boolean(role && role !== 'attendee');
  reserve.textContent = role ? 'Continue to checkout' : 'Sign in to book';
  byId('quantity-info').textContent = tier
    ? role && role !== 'attendee' ? 'An attendee account is required to book tickets.'
      : `Up to ${quantity.max} tickets per booking.` : 'There are no available tickets for this event.';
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

tiers.addEventListener('change', () => updateSummary(true));
quantity.addEventListener('input', () => updateSummary());
ticketForm.addEventListener('submit', async (submission) => {
  submission.preventDefault();
  if (reserve.disabled || !ticketForm.reportValidity()) return;
  if (!currentSession()) {
    location.assign(signInUrl());
    return;
  }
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
    showMessage(byId('payment-error'));
    showMessage(byId('booking-error'));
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
    payment.hidden = true;
    byId('reference').textContent = paid.reference;
    byId('confirmation').hidden = false;
    byId('confirmation').focus();
  } catch (failure) {
    showMessage(byId('payment-error'), failure.message);
    if (failure.code === 'UNAUTHENTICATED') location.assign(signInUrl());
    else payButton.disabled = false;
  }
});

try {
  event = await getEvent(eventId);
  const { category, description, image } = eventArtwork(event.title);
  document.title = `${event.title} | Group 38 Event Ticketing`;
  byId('event-title').textContent = event.title;
  byId('category').textContent = category;
  byId('event-date').textContent = formatEventDate(event.startsAt);
  byId('event-location').textContent = `${event.venue} · ${event.city}`;
  byId('description').textContent = description ?? '';
  byId('about').hidden = !description;
  byId('event-image').src = image;
  showTiers();
  byId('event').hidden = false;
} catch (failure) {
  showMessage(byId('load-error'), failure.message);
} finally {
  byId('loading').hidden = true;
}
