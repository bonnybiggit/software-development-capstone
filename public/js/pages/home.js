import { listEvents } from '../api.js';
import { el, formatEventDate, formatMoney, showMessage } from '../ui.js';

const form = document.querySelector('#filters');
const grid = document.querySelector('#event-list');
const count = document.querySelector('#event-count');
const error = document.querySelector('#filter-error');

function eventCard(event) {
  const url = `/event.html?id=${encodeURIComponent(event.id)}`;
  return el('article', { class: 'event-card' }, [
    el('div', { class: 'card-image' }, [
      el('img', { src: event.image, alt: '', loading: 'lazy', width: '512', height: '512' }),
      el('span', { class: 'category-tag' }, [event.category]),
    ]),
    el('div', { class: 'card-body' }, [
      el('p', { class: 'card-date' }, [formatEventDate(event.startsAt)]),
      el('h3', {}, [el('a', { href: url }, [event.title])]),
      el('p', { class: 'muted location' }, [`${event.venue} · ${event.city}`]),
      el('div', { class: 'card-bottom' }, [
        el('span', {}, [event.minPriceCents === 0 ? 'Free entry' : `From ${formatMoney(event.minPriceCents)}`]),
        el('span', { class: event.seatsLeft ? 'card-available' : 'card-sold-out' },
          [event.seatsLeft ? `${event.seatsLeft} left` : 'Sold out']),
      ]),
    ]),
  ]);
}

async function refresh() {
  const fields = new FormData(form);
  const price = fields.get('maxPrice');
  try {
    if (!form.elements.maxPrice.validity.valid) throw new Error('Enter a nonnegative price with up to two decimal places.');
    const events = await listEvents({
      q: fields.get('q'), city: fields.get('city'), from: fields.get('from'), to: fields.get('to'),
      maxPriceCents: price === '' ? undefined : Math.round(Number(price) * 100),
      onlyAvailable: fields.has('onlyAvailable'),
    }, fields.get('sort'));
    count.textContent = `${events.length} ${events.length === 1 ? 'event' : 'events'}`;
    grid.replaceChildren(...events.map(eventCard));
    if (!events.length) grid.append(el('p', { class: 'empty' }, ['No events match your filters. Try changing or resetting your search.']));
    showMessage(error);
  } catch (failure) {
    showMessage(error, failure.message);
    count.textContent = '';
    grid.replaceChildren();
  }
}

const cities = new Set((await listEvents()).map(({ city }) => city));
for (const city of cities) form.elements.city.append(el('option', { value: city }, [city]));
form.addEventListener('input', refresh);
form.addEventListener('submit', (event) => {
  event.preventDefault();
  refresh();
});
form.addEventListener('reset', () => setTimeout(refresh, 0));
refresh();
