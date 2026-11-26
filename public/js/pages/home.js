import { listEvents } from '../api.js';
import { eventArtwork } from '../artwork.js';
import { mountNavigation } from '../navigation.js';
import { el, formatEventDate, formatMoney, showMessage } from '../ui.js';

const form = document.querySelector('#filters');
const grid = document.querySelector('#event-list');
const count = document.querySelector('#event-count');
const error = document.querySelector('#filter-error');
let updateNumber = 0;
mountNavigation();

function eventCard(event) {
  const { category, image } = eventArtwork(event.title);
  const url = `/event.html?id=${encodeURIComponent(event.id)}`;
  return el('article', { class: 'event-card' }, [
    el('div', { class: 'card-image' }, [
      el('img', { src: image, alt: '', loading: 'lazy', width: '512', height: '512' }),
      el('span', { class: 'category-tag' }, [category]),
    ]),
    el('div', { class: 'card-body' }, [
      el('p', { class: 'card-date' }, [formatEventDate(event.startsAt)]),
      el('h3', {}, [el('a', { href: url }, [event.title])]),
      el('p', { class: 'muted location' }, [`${event.venue} · ${event.city}`]),
      el('div', { class: 'card-bottom' }, [
        el('span', {}, [event.minPriceCents === null ? 'Price pending'
          : event.minPriceCents === 0 ? 'Free entry' : `From ${formatMoney(event.minPriceCents)}`]),
        el('span', { class: event.seatsLeft ? 'card-available' : 'card-sold-out' },
          [event.seatsLeft ? `${event.seatsLeft} left` : 'Sold out']),
      ]),
    ]),
  ]);
}

async function refresh() {
  const update = ++updateNumber;
  const fields = new FormData(form);
  const price = fields.get('maxPrice');
  try {
    if (!form.elements.maxPrice.validity.valid) throw new Error('Enter a nonnegative price with up to two decimal places.');
    const events = await listEvents({
      q: fields.get('q'), city: fields.get('city'), from: fields.get('from'), to: fields.get('to'),
      maxPriceCents: price === '' ? undefined : Math.round(Number(price) * 100),
      onlyAvailable: fields.has('onlyAvailable'),
    }, fields.get('sort'));
    if (update !== updateNumber) return;
    count.textContent = `${events.length} ${events.length === 1 ? 'event' : 'events'}`;
    grid.replaceChildren(...events.map(eventCard));
    if (!events.length) grid.append(el('p', { class: 'empty' }, ['No events match your filters. Try changing or resetting your search.']));
    showMessage(error);
  } catch (failure) {
    if (update !== updateNumber) return;
    showMessage(error, failure.message);
    count.textContent = '';
    grid.replaceChildren();
  }
}

try {
  const events = await listEvents();
  const cities = new Set(events.map(({ city }) => city));
  for (const city of cities) form.elements.city.append(el('option', { value: city }, [city]));
  const featured = events.find(({ title }) => title === 'Lagos Rooftop Sessions');
  if (featured) {
    const link = document.querySelector('.featured-link');
    link.href = `/event.html?id=${encodeURIComponent(featured.id)}`;
    link.querySelector('span').textContent = featured.title;
    link.hidden = false;
  }
} catch {
  // The refresh below displays the request error and can be retried using the form.
}
form.addEventListener('input', refresh);
form.addEventListener('submit', (event) => {
  event.preventDefault();
  refresh();
});
form.addEventListener('reset', () => setTimeout(refresh, 0));
refresh();
