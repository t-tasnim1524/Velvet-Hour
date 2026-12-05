export type SectionAtmosphereId =
  | 'home'
  | 'virtual-touch'
  | 'day-in-my-life'
  | 'memories'
  | 'letters'
  | 'time-capsule'
  | 'your-voice'
  | 'calendar'
  | 'future-home'
  | 'live-moments'
  | 'our-music'
  | 'dream-map'
  | 'journey'
  | 'date-night'
  | 'quiz-zone'
  | 'game-zone';

const ROUTE_TO_SECTION: Array<{ prefix: string; id: SectionAtmosphereId }> = [
  { prefix: '/virtual-touch', id: 'virtual-touch' },
  { prefix: '/day-in-my-life', id: 'day-in-my-life' },
  { prefix: '/memories', id: 'memories' },
  { prefix: '/letters', id: 'letters' },
  { prefix: '/time-capsule', id: 'time-capsule' },
  { prefix: '/your-voice', id: 'your-voice' },
  { prefix: '/calendar', id: 'calendar' },
  { prefix: '/future-home', id: 'future-home' },
  { prefix: '/live-moments', id: 'live-moments' },
  { prefix: '/our-music', id: 'our-music' },
  { prefix: '/dream-map', id: 'dream-map' },
  { prefix: '/journey', id: 'journey' },
  { prefix: '/date-night', id: 'date-night' },
  { prefix: '/quiz-zone', id: 'quiz-zone' },
  { prefix: '/game-zone', id: 'game-zone' },
  { prefix: '/dashboard', id: 'home' },
];

export function resolveSectionAtmosphere(pathname: string): SectionAtmosphereId {
  const match = ROUTE_TO_SECTION.find((entry) =>
    pathname.startsWith(entry.prefix)
  );
  return match?.id ?? 'home';
}
