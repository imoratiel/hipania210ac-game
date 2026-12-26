/**
 * icons.js
 * Single-stroke SVG icon set ("Tabula aenea"). Icons inherit the button's text colour
 * (stroke = currentColor), so faction/state colouring is done in CSS.
 */

const PATHS = {
  move:      '<path d="M7 16c-1.7 0-3-1.6-3-4.5S5.3 5 7 5s3 2.6 3 6.5S8.7 16 7 16z"/><path d="M5 19h4"/><path d="M17 13c-1.7 0-3-1.6-3-4.5S15.3 2 17 2s3 2.6 3 6.5S18.7 13 17 13z"/><path d="M15 16h4"/>',
  stop:      '<path d="M8 3h8l5 5v8l-5 5H8l-5-5V8z"/><path d="M9 12h6"/>',
  attack:    '<path d="M4 4l10 10M14 14l2 4l2-2l-4-2"/><path d="M20 4L10 14M10 14l-2 4l-2-2l4-2"/>',
  split:     '<path d="M12 21v-7"/><path d="M12 14L6 6M12 14l6-8"/><path d="M6 10V6h4M18 10V6h-4"/>',
  merge:     '<path d="M6 4v5a6 6 0 0 0 6 6a6 6 0 0 0 6-6V4"/><path d="M12 15v6M9 18l3 3l3-3"/>',
  supply:    '<path d="M7 8c0-2 2-4 5-4s5 2 5 4"/><path d="M5 9h14l-1.5 11h-11z"/><path d="M9 13h6"/>',
  leave:     '<path d="M14 4h5v16h-5"/><path d="M10 8l-4 4l4 4M6 12h9"/>',
  commander: '<path d="M5 18c2-6 5-9 7-9s5 3 7 9"/><path d="M12 9V5"/><path d="M9 5h6"/><path d="M4 20h16"/>',
  details:   '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="M9 11h7M9 14.5h7M9 18h4"/>',
  scout:     '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  garrison:  '<path d="M6 21V8h12v13M6 8V4h3v2h2V4h2v2h2V4h3v4"/><path d="M10 21v-5h4v5"/>',
  join:      '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  // Navigation rail
  realm:     '<path d="M3 9l9-5l9 5z"/><path d="M5 9v9M9.5 9v9M14.5 9v9M19 9v9M3 20h18"/>',
  dynasty:   '<path d="M7 20c-3-3-4-8-1-13"/><path d="M17 20c3-3 4-8 1-13"/><path d="M5.2 12L3 11M5.6 8.4L3.6 7.8M6.4 15.6H4.3M18.8 12L21 11M18.4 8.4l2-.6M17.6 15.6h2.1"/>',
  diplomacy: '<path d="M12 4v16M7 20h10M5 7h14"/><path d="M5 7l-3 6a3 3 0 0 0 6 0z"/><path d="M19 7l-3 6a3 3 0 0 0 6 0z"/>',
  economy:   '<ellipse cx="9" cy="7" rx="5" ry="2.5"/><path d="M4 7v4c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5V7"/><path d="M14 11.5c3 .1 6 1.1 6 2.5v4c0 1.4-2.2 2.5-5 2.5s-5-1.1-5-2.5v-3"/>',
  market:    '<path d="M3 10h18l-2-5H5z"/><path d="M5 10v10h14V10"/><path d="M9 20v-5h6v5"/>',
  troops:    '<path d="M6 21V3"/><path d="M6 4h12v8l-3 3l-3-3l-3 3l-3-3"/>',
  fleet:     '<path d="M3 16l2 4h14l2-4z"/><path d="M12 3v13"/><path d="M12 4l6 9h-6"/><path d="M12 6l-5 7h5"/>',
  messages:  '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  bell:      '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  orders:    '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h1M4 12h1M4 18h1"/>',
  map:       '<path d="M3 6l6-2l6 2l6-2v14l-6 2l-6-2l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  help:      '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"/>',
  settings:  '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  news:      '<path d="M5 3h10l4 4v14H5z"/><path d="M9 11h6M9 15h6"/>',
  // Realm table actions
  locate:    '<circle cx="12" cy="12" r="7"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><circle cx="12" cy="12" r="1.5"/>',
  build:     '<path d="M14 6l4 4"/><path d="M11 9l-7 7v4h4l7-7"/><path d="M13 4l7 7l-2 2l-7-7z"/>',
  upgrade:   '<path d="M12 20V6"/><path d="M6 12l6-6l6 6"/><path d="M5 3h14"/>',
  worker:    '<path d="M14 4c3 0 6 2 7 5c-3-1-6-1-9 0"/><path d="M13 7L4 20"/>',
  close:     '<path d="M6 6l12 12M18 6L6 18"/>',
  refresh:   '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  chevron:   '<path d="M9 5l7 7l-7 7"/>',
  users:     '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2 .6 3 2.6 3 6"/>',
  calendar:  '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  sortAsc:   '<path d="M7 14l5-5l5 5"/>',
  sortDesc:  '<path d="M7 10l5 5l5-5"/>',
  bug:       '<rect x="8" y="7" width="8" height="12" rx="4"/><path d="M12 7V5M9 4l1.5 1.5M15 4l-1.5 1.5M4 11h4M16 11h4M4 17h4M16 17h4M12 11v8"/>',
};

/**
 * @param {keyof PATHS} name
 * @param {number} [size=18]
 * @returns {string} inline SVG markup (decorative: the button carries the accessible name)
 */
export function iconSvg(name, size = 18) {
  const body = PATHS[name];
  if (!body) return '';
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}
