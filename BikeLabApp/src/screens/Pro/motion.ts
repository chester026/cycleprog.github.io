// When the Pro screen's cards come alive (docs/plans/pro-accounts.md §5):
// a card plays once, as it scrolls into view, and its parts — the weeks of a
// season, the blocks of a session — follow one another inside that one play.
// Pure arithmetic; the animating is in Reveal.tsx and ProCards.tsx.

/** How far into the viewport a card's top must be before it plays. */
export const REVEAL_MARGIN_PX = 72;

/** True once a card whose top is at `y` has scrolled far enough into view. `visibleBottom` = scroll offset + viewport height. */
export function isRevealed(y: number, visibleBottom: number): boolean {
  return visibleBottom - y >= REVEAL_MARGIN_PX;
}

/**
 * The slice of a card's play (0..1) in which part `index` of `count` moves:
 * the first starts at once, the last ends with the play, each lasting `span`.
 */
export function staggerWindow(index: number, count: number, span = 0.45): [number, number] {
  const start = count <= 1 ? 0 : (index / (count - 1)) * (1 - span);
  return [start, start + span];
}

/** Where to scroll so a card at `y` sits a little below the top edge; never above the start. */
export function scrollTargetFor(y: number, topGap = 88): number {
  return Math.max(0, y - topGap);
}
