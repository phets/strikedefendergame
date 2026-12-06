/**
 * The graphics panel's glyphs (in the strike video game; src/ui/graphicsPanel.ts): one a setting, and the stats
 * overlay's, drawn as the kit's other glyphs are (24 units square, stroked in the cap's ink).
 *
 * @module
 */

/** A glyph's frame: the kit's stroke, `body` inside. */
const g = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

/** Each setting's glyph by its rung field, and the stats overlay's (`stats`). */
export const GRAPHICS_GLYPHS: Readonly<Record<string, string>> = {
  scale: g('<rect x="3" y="3" width="18" height="18" rx="1"/><rect x="7" y="7" width="10" height="10" rx=".5" stroke-dasharray="2 2"/>'),
  hiDpi: g('<path d="M4 4h4M4 4v4M20 4h-4M20 4v4M4 20h4M4 20v-4M20 20h-4M20 20v-4"/><circle cx="9" cy="9" r="1" fill="currentColor"/><circle cx="15" cy="9" r="1" fill="currentColor"/><circle cx="9" cy="15" r="1" fill="currentColor"/><circle cx="15" cy="15" r="1" fill="currentColor"/>'),
  sharpen: g('<path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"/>'),
  traa: g('<path d="M4 18l7-12M8 18l7-12M12 18l7-12" opacity=".45"/><path d="M6 18l7-12"/>'),
  fxaa: g('<path d="M5 19L19 5"/><path d="M5 19h2v-2h2v-2h2v-2" opacity=".45"/>'),
  shadows: g('<circle cx="7" cy="6" r="2.5"/><path d="M12 9v8h6l-6-8z" fill="currentColor" opacity=".35"/><path d="M12 9v8M3 20h18"/>'),
  staticShadows: g('<path d="M12 9v8h6l-6-8z" fill="currentColor" opacity=".35"/><path d="M3 20h18"/><rect x="3" y="3" width="7" height="7" rx="1"/><path d="M6.5 5v3M5 6.5h3"/>'),
  ao: g('<path d="M4 20V8h8v12M12 20h8"/><path d="M12 14c2 0 4 2 4 6M4 20c1-2 3-3 5-3" opacity=".5"/>'),
  standInShadows: g('<path d="M7 4l3 7H4zM7 11v5"/><path d="M8 18h11l-8-3z" fill="currentColor" opacity=".35"/>'),
  smokeShadows: g('<path d="M6 14c-2 0-3-2-2-3 0-2 2-3 4-2 1-2 4-2 5 0 2-1 4 1 3 3 2 0 2 3 0 3H6z"/><path d="M5 20h14" stroke-dasharray="2 2"/>'),
  fireLights: g('<path d="M12 3c2 3 5 5 5 9a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-8z"/>'),
  trees: g('<path d="M12 3l5 8h-3l4 6H6l4-6H7zM12 17v4"/>'),
  pieces: g('<path d="M3 20h18"/><rect x="5" y="9" width="8" height="11"/><path d="M15 20v-3h3v3M16 13h2v4"/>'),
  standInsOnly: g('<path d="M8 4l4 7H4zM16 4l4 7h-8zM8 11v8M16 11v8"/><path d="M3 15h18" stroke-dasharray="3 2"/>'),
  grass: g('<path d="M4 20c1-4 1-7 0-10M8 20c0-4 1-8 3-11M12 20c0-3 0-6-1-9M16 20c0-4 2-7 4-9M20 20c-1-3-1-6 0-8"/>'),
  liteGround: g('<path d="M3 18l6-6 4 3 8-7M3 20h18"/>'),
  bakedFar: g('<path d="M3 20h18M5 20l3-8M19 20l-3-8"/><path d="M9 9h6M10.5 6h3" stroke-dasharray="1.5 1.5"/>'),
  liteHouses: g('<path d="M4 11l8-6 8 6v9H4z"/>'),
  rooms: g('<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M12 4v16M4 12h16"/><rect x="6" y="14" width="4" height="4" fill="currentColor" opacity=".4"/>'),
  showOff: g('<path d="M3 12h18M12 7l-3 5 3 5 3-5z"/><path d="M18 5l1.2 2.4L22 8.5l-2.8 1L18 12" opacity=".6"/>'),
  stats: g('<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M5 16l3-5 3 3 3-7 3 6 2-2"/>'),
};
