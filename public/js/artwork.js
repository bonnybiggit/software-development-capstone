import { mockEvents } from './mockData.js';

const byTitle = new Map(mockEvents.map(({ title, category, image, description }) =>
  [title, { category, image, description }]));

export function eventArtwork(title) {
  return byTitle.get(title) ?? { category: 'Live event', image: '/images/market.jpg' };
}
