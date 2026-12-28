/** Line icons from the approved boards (20 x 20 grid, 1.6 px stroke). Paths hoisted, never rebuilt. */
const PATHS = {
  calls: 'M5 3h3l1.5 4-2 1.2a10 10 0 0 0 4.3 4.3L13 10.5l4 1.5v3a2 2 0 0 1-2 2A13 13 0 0 1 3 5a2 2 0 0 1 2-2z',
  field: 'M10 18s6-5.2 6-10a6 6 0 0 0-12 0c0 4.8 6 10 6 10zM10 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  leads: 'M7 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 17a5 5 0 0 1 10 0M14 5h4M14 9h4M14 13h3',
  review: 'M3 10h2l2-5 3 10 2-6 1 1h4',
  scripts: 'M5 2h7l3 3v13H5zM8 8h5M8 11h5M8 14h3',
  settings:
    'M10 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM10 2v2M10 16v2M2 10h2M16 10h2M4.3 4.3l1.4 1.4M14.3 14.3l1.4 1.4M4.3 15.7l1.4-1.4M14.3 5.7l1.4-1.4',
  more: 'M4 10h.01M10 10h.01M16 10h.01',
  eye: 'M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5zM10 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  menu: 'M4 6h12M4 10h12M4 14h12',
  columns: 'M3 4h14v12H3zM8 4v12M13 4v12',
  search: 'M9 14.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM13 13l4 4',
  plus: 'M10 4v12M4 10h12',
  minus: 'M4 10h12',
  close: 'M5 5l10 10M15 5L5 15',
  chevron: 'M8 5l5 5-5 5',
  back: 'M12 4l-6 6 6 6',
  knock: 'M5 17V3h10v14M3 17h14M12 10h.01',
  car: 'M3 12v-2l2-4h10l2 4v2M3 12h14M3 12v3h3v-3M14 12v3h3v-3',
  video: 'M3 6h9v8H3zM12 9l5-3v8l-5-3',
  sign: 'M3 16h14M4 13c3-9 5-9 5-5s-3 5-1 5 3-4 4-4 0 3 2 3 2-1 2-1',
  building: 'M4 17V3h8v14M12 8h4v9M3 17h14M7 6h2M7 9h2M7 12h2',
  bell: 'M5 14V9a5 5 0 0 1 10 0v5l1 1H4zM9 17h2',
  camera: 'M3 6h3l1.5-2h5L14 6h3v10H3zM10 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  print: 'M5 7V3h10v4M5 14H3V8h14v6h-2M5 12h10v6H5z',
  chat: 'M4 4h12v9H9l-4 3v-3H4zM7 8h6M7 10.5h4',
  sparkle: 'M10 3l1.6 4.4L16 9l-4.4 1.6L10 15l-1.6-4.4L4 9l4.4-1.6zM16 14v3M14.5 15.5h3',
  widgets: 'M3 3h6v6H3zM11 3h6v6h-6zM3 11h6v6H3zM11 11h6v6h-6z',
  sync: 'M16 8a6 6 0 0 0-11-2M4 12a6 6 0 0 0 11 2M5 3v3h3M15 17v-3h-3',
  undo: 'M4 8h8a4 4 0 1 1 0 8H8M4 8l3-3M4 8l3 3',
  redo: 'M16 8H8a4 4 0 1 0 0 8h4M16 8l-3-3M16 8l-3 3',
  lock: 'M5 9h10v8H5zM7 9V6a3 3 0 0 1 6 0v3M10 12v2',
  team: 'M7 9a2.6 2.6 0 1 0 0-5.2A2.6 2.6 0 0 0 7 9zM2 16a5 5 0 0 1 10 0M13.5 9.5a2.2 2.2 0 1 0 0-4.4M14 12a4 4 0 0 1 4 4',
  key: 'M7 13a4 4 0 1 1 3.5-6H17v3h-2v2h-3v-2h-1.5A4 4 0 0 1 7 13zM6.5 9h.01',
  clock: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM10 6v4l3 2',
  folder: 'M3 5h5l2 2h7v9H3zM10 9.5v4M8 11.5l2 2 2-2',
  send: 'M17 3L9 11M17 3l-5 14-3-6-6-3z',
  globe: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM3 10h14M10 3c2.5 2 3.5 4.5 3.5 7s-1 5-3.5 7c-2.5-2-3.5-4.5-3.5-7s1-5 3.5-7',
  map: 'M7 3L2 5v12l5-2 6 2 5-2V3l-5 2zM7 3v12M13 5v12',
  route: 'M10 2l6 14-6-3-6 3z',
  think: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM8 8a2 2 0 1 1 3 1.7c-.7.4-1 .8-1 1.5M10 14h.01',
  copy: 'M7 7h9v10H7zM4 13V3h9',
  noshow: 'M10 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4 17a6 6 0 0 1 8-5.6M13.5 13.5l4 4M17.5 13.5l-4 4',
  day: 'M4 5h12v12H4zM4 9h12M7 3v3M13 3v3',
  phone: 'M6 2.5h8v15H6zM9 15h2',
  check: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM7 10l2 2 4-4',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, strokeWidth = 1.6 }: { name: IconName; size?: number; strokeWidth?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" style={{ flex: '0 0 auto' }}>
      <path
        d={PATHS[name]}
        fill="none"
        stroke="currentColor"
        strokeWidth={name === 'more' ? 2.6 : strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
