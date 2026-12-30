// Where the ride scene sits on the screen, for its poster and its clip alike.
const CLIP_ASPECT = 1560 / 720;

// How much of the clip hidden below a short screen is brought into view. At
// zero (a centred crop) the Apple button cuts the last rider's wheels on an
// iPhone SE; at one the helmets come up to the subtitle.
const LIFT = 2 / 3;

export interface SceneFrame {
  top: number;
  height: number;
}

/** Fills the screen; one shorter than the clip gets it whole, and lifted. */
export function sceneFrame(width: number, height: number): SceneFrame {
  const clipHeight = width * CLIP_ASPECT;
  const hidden = clipHeight - height;
  if (hidden <= 0) return {top: 0, height};
  return {top: -(hidden / 2) * (1 + LIFT), height: clipHeight};
}
