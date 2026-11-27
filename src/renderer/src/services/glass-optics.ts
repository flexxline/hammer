import type { GlassOptics } from "../components/liquid-glass/glass-layer";

/** Shared iOS-like radial bevel optics for floating Liquid Glass modals. */
export const MODAL_CARD_OPTICS: GlassOptics = {
  bendMode: "radial",
  borderColor: "#ffffff",
  borderAlpha: 0.55,
  borderWidth: 1.3,
  frostMix: 1,
  frostEdge: 1,
  saturation: 1.08,
  refraction: 1,
  bendDepth: 1.35,
  bendCurve: 9.75,
  dispersion: 0.08,
  magnify: 0,
  light: 0,
  cursorLight: false,
  shadow: 0,
  dark: {
    borderAlpha: 0.25,
  },
};
