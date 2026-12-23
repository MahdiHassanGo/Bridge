/**
 * Every image on the landing page, in one place.
 * To use your own photo, put the file in `public/landing/` and change `src`, `width`, `height` and `alt` here.
 * Photo sources and licences are listed in `public/landing/CREDITS.md`.
 */
export const LANDING_IMAGES = {
  // The last frame of the 3D hero scene, for desktop and for small screens. Both are decorative.
  sceneWide: {
    src: "/landing/scene-wide.webp",
    width: 1810,
    height: 1546,
    alt: "",
  },
  sceneTall: {
    src: "/landing/scene-tall.webp",
    width: 1050,
    height: 1240,
    alt: "",
  },
  team: {
    src: "/landing/hero-team.webp",
    width: 1920,
    height: 1280,
    alt: "Three colleagues laughing together around a laptop in a bright meeting room",
  },
  problem: {
    src: "/landing/notebook-table.webp",
    width: 1400,
    height: 938,
    alt: "Two people at a wooden table with a paper notebook, two phones and a tablet",
  },
  demo: {
    src: "/landing/conversation.webp",
    width: 1400,
    height: 933,
    alt: "Two women talking across a small round table beside a city window",
  },
  leads: {
    src: "/landing/product-leads.webp",
    width: 2088,
    height: 1480,
    alt: "The Bridge leads list with status, budget, source and owner for each lead",
  },
  leadsMobile: {
    src: "/landing/product-leads-phone.webp",
    width: 780,
    height: 1020,
    alt: "The Bridge leads list on a phone, with status, budget, source and owner for each lead",
  },
  sources: {
    src: "/landing/product-sources.webp",
    width: 964,
    height: 818,
    alt: "Bridge analytics table comparing leads, conversion and budget by lead source",
  },
} as const;
