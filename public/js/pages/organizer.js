import { api } from '../api.js';
import { mountNavigation, signInUrl } from '../navigation.js';
import { el, formatEventDate, formatMoney, showMessage } from '../ui.js';

const status = document.querySelector('#status');
const error = document.querySelector('#error');
const tools = document.querySelector('#organizer-tools');
const list = document.querySelector('#owned-events');
const createForm = document.querySelector('#event-form');
mountNavigation();

function input(label, name, attributes = {}) {
  return el('label', {}, [label, el('input', { name, required: '', ...attributes })]);
}

function localTime(timestamp) {
  return new Date(Date.parse(timestamp) + 60 * 60 * 1000).toISOString().slice(0, 16);
}

function eventFields(form) {
  const fields = Object.fromEntries(new FormData(form));
  fields.startsAt += ':00+01:00';
  return fields;
}

function eventCard(event) {
  const actions = el('div', { class: 'account-actions' });
  const message = el('p', { role: 'alert', class: 'error', hidden: '' });
  const visibility = el('button', { type: 'button', class: 'button' },
    [event.status === 'published' ? 'Unpublish' : 'Publish']);
  actions.append(visibility);
  if (event.status === 'published') {
    actions.append(el('a', { href: `/event.html?id=${encodeURIComponent(event.id)}` }, ['View event']));
  }
  const add = el('form', { class: 'account-form' }, [
    el('div', { class: 'editor-grid' }, [
      input('Tier name', 'name'),
      input('Price (₦)', 'price', { type: 'number', min: '0', step: '0.01' }),
      input('Capacity', 'capacity', { type: 'number', min: '1', step: '1' }),
    ]),
    el('button', { type: 'submit', class: 'button' }, ['Add tier']),
  ]);
  const edit = el('form', { class: 'account-form' }, [
    el('div', { class: 'editor-grid' }, [
      input('Event title', 'title', { value: event.title }),
      input('City', 'city', { value: event.city }),
      input('Venue', 'venue', { value: event.venue }),
      input('Start date and time (WAT)', 'startsAt', { type: 'datetime-local', value: localTime(event.startsAt) }),
    ]),
    el('button', { type: 'submit', class: 'button' }, ['Save event']),
  ]);
  const staff = el('form', { class: 'account-form' }, [
    input('Staff account email', 'email', { type: 'email', maxlength: '254' }),
    el('button', { type: 'submit', class: 'button' }, ['Assign staff']),
    el('p', { role: 'status' }),
  ]);
  const article = el('article', { class: 'panel account-card' }, [
    el('h3', {}, [event.title]),
    el('p', { class: 'muted' }, [`${event.venue} · ${event.city} · ${formatEventDate(event.startsAt)}`]),
    el('p', {}, [event.status === 'published' ? 'Published' : 'Draft']),
    el('ul', { class: 'tier-summary' }, event.tiers.map((tier) =>
      el('li', {}, [`${tier.name} · ${formatMoney(tier.priceCents)} · ${tier.seatsLeft} of ${tier.capacity} left`]))),
    actions,
    el('details', {}, [el('summary', {}, ['Add a ticket tier']), add]),
    el('details', {}, [el('summary', {}, ['Edit event details']), edit]),
    el('details', {}, [el('summary', {}, ['Assign check-in staff']), staff]),
    message,
  ]);

  function handle(control, type, command) {
    control.addEventListener(type, async (interaction) => {
      interaction.preventDefault();
      const buttons = article.querySelectorAll('button');
      for (const button of buttons) button.disabled = true;
      showMessage(message);
      try {
        await command();
        await refresh(event.id);
      } catch (failure) {
        showMessage(message, failure.message);
        for (const button of buttons) button.disabled = false;
      }
    });
  }
  handle(visibility, 'click', () => api.publish(event.id, event.status === 'draft'));
  handle(add, 'submit', () => {
    const { name, price, capacity } = Object.fromEntries(new FormData(add));
    return api.addTier(event.id, { name, priceCents: Math.round(Number(price) * 100), capacity: Number(capacity) });
  });
  handle(edit, 'submit', () => api.editEvent(event.id, eventFields(edit)));
  staff.addEventListener('submit', async (interaction) => {
    interaction.preventDefault();
    const button = staff.querySelector('button');
    const feedback = staff.querySelector('[role=status]');
    button.disabled = true;
    feedback.textContent = '';
    try {
      await api.assignStaff(event.id, staff.elements.email.value);
      staff.reset();
      feedback.textContent = 'Staff assigned to this event.';
    } catch (failure) {
      feedback.textContent = failure.message;
    } finally {
      button.disabled = false;
    }
  });
  return article;
}

async function refresh(focusId) {
  const events = await api.ownedEvents();
  const cards = events.map(eventCard);
  list.replaceChildren(...cards);
  if (focusId) {
    const heading = cards[events.findIndex(({ id }) => id === focusId)]?.querySelector('h3');
    if (heading) {
      heading.tabIndex = -1;
      heading.focus();
    }
  }
  status.textContent = events.length ? `${events.length} owned ${events.length === 1 ? 'event' : 'events'}` : 'Create a draft to get started.';
  tools.hidden = false;
}

createForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = createForm.querySelector('button');
  const feedback = document.querySelector('#create-error');
  button.disabled = true;
  showMessage(feedback);
  try {
    const created = await api.createEvent(eventFields(createForm));
    createForm.reset();
    await refresh(created.id);
  } catch (failure) {
    showMessage(feedback, failure.message);
  } finally {
    button.disabled = false;
  }
});

try {
  await refresh();
} catch (failure) {
  status.textContent = '';
  showMessage(error, failure.message);
  if (failure.code === 'UNAUTHENTICATED') error.after(el('a', { href: signInUrl() }, ['Sign in']));
}
