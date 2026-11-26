const tier = (id, name, priceCents, seatsLeft) => ({ id, name, priceCents, seatsLeft });

export const mockEvents = [
  {
    id: 'lagos-rooftop', title: 'Lagos Rooftop Sessions', category: 'Music',
    city: 'Lagos', venue: 'Landmark Centre, Victoria Island', startsAt: '2026-12-12T18:00:00Z',
    image: '/images/rooftop.jpg',
    description: 'Catch a sunset set of Afrobeats and alté on Victoria Island. Local DJs open the night before a live band takes the stage.',
    tiers: [tier('rooftop-general', 'General admission', 1_250_000, 24), tier('rooftop-vip', 'Front stage', 2_500_000, 0)],
  },
  {
    id: 'lagos-tech', title: 'Lagos Tech Meetup', category: 'Technology',
    city: 'Lagos', venue: 'Civic Centre, Victoria Island', startsAt: '2026-12-13T10:00:00Z',
    image: '/images/tech.jpg',
    description: 'Meet Lagos developers and founders for practical talks, live demos, and a relaxed networking session.',
    tiers: [tier('tech-general', 'General admission', 500_000, 3), tier('tech-workshop', 'Talks + workshop', 850_000, 12)],
  },
  {
    id: 'lagos-street-food', title: 'Lagos Street Food Social', category: 'Food & drink',
    city: 'Lagos', venue: 'Freedom Park, Lagos Island', startsAt: '2026-12-19T13:00:00Z',
    image: '/images/food.jpg',
    description: 'Spend an afternoon sampling suya, small chops, and regional recipes from independent Lagos food vendors.',
    tiers: [tier('food-entry', 'Market entry', 350_000, 32), tier('food-tasting', 'Tasting pass', 780_000, 8)],
  },
  {
    id: 'abuja-jazz', title: 'Abuja Jazz Night', category: 'Music',
    city: 'Abuja', venue: 'Thought Pyramid Art Centre, Wuse II', startsAt: '2026-12-19T18:30:00Z',
    image: '/images/jazz.jpg',
    description: 'An evening of intimate live jazz and new arrangements from independent musicians in Abuja.',
    tiers: [tier('jazz-general', 'Reserved seating', 900_000, 0)],
  },
  {
    id: 'lagos-art', title: 'After Hours at the Gallery', category: 'Art & culture',
    city: 'Lagos', venue: 'Nike Art Gallery, Lekki', startsAt: '2027-01-09T16:00:00Z',
    image: '/images/art.jpg',
    description: 'Explore contemporary Nigerian art in an after-hours gallery tour with time for a conversation about the work.',
    tiers: [tier('art-general', 'Gallery entry', 450_000, 18)],
  },
  {
    id: 'ibadan-market', title: 'Ibadan Makers Market', category: 'Markets',
    city: 'Ibadan', venue: 'Agodi Gardens', startsAt: '2027-01-16T10:00:00Z',
    image: '/images/market.jpg',
    description: 'Browse textiles, ceramics, and small-batch goods from makers across Oyo State in the gardens.',
    tiers: [tier('market-general', 'Market entry', 0, 40)],
  },
];
