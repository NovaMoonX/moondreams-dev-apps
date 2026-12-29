/** The widest a screen's text and forms run (`foldables.md` "Content keeps a readable width"). */
export const READABLE_WIDTH = 600;

/**
 * The widest a pinned footer's buttons run. Text and forms keep their px-5 inside READABLE_WIDTH; a footer's px-5 sits
 * outside its cap, so the cap takes that padding off, and unfolded the buttons line up with the rows above them.
 * StickyFooter and Sheet both use it.
 */
export const FOOTER_WIDTH = READABLE_WIDTH - 2 * 20;
