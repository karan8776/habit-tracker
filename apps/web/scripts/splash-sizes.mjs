// The iPhone and iPad portrait sizes that get a splash screen (CSS pixels and pixel ratio), and
// the two colour schemes. Used by generate-pwa-assets.mjs and vite.config.ts.
export const SPLASH = [
  { width: 440, height: 956, ratio: 3 }, // iPhone 16 Pro Max
  { width: 402, height: 874, ratio: 3 }, // iPhone 16 Pro
  { width: 430, height: 932, ratio: 3 }, // iPhone 14/15 Pro Max, 15/16 Plus
  { width: 393, height: 852, ratio: 3 }, // iPhone 14 Pro, 15, 15 Pro, 16
  { width: 390, height: 844, ratio: 3 }, // iPhone 12, 13, 14
  { width: 428, height: 926, ratio: 3 }, // iPhone 12/13 Pro Max, 14 Plus
  { width: 375, height: 812, ratio: 3 }, // iPhone X, XS, 11 Pro, 12/13 mini
  { width: 414, height: 736, ratio: 3 }, // iPhone 6/7/8 Plus
  { width: 414, height: 896, ratio: 2 }, // iPhone XR, 11
  { width: 375, height: 667, ratio: 2 }, // iPhone 6/7/8, SE
  { width: 810, height: 1080, ratio: 2 }, // iPad 10.2"
  { width: 820, height: 1180, ratio: 2 }, // iPad Air 10.9"
  { width: 834, height: 1194, ratio: 2 }, // iPad Pro 11"
  { width: 1024, height: 1366, ratio: 2 }, // iPad Pro 12.9"
];

export const SPLASH_THEMES = [
  { name: 'light', canvas: '#f6f8f7', brand: '#0f766e', onBrand: '#ffffff' },
  { name: 'dark', canvas: '#0b1513', brand: '#2dd4bf', onBrand: '#042f2a' },
];
