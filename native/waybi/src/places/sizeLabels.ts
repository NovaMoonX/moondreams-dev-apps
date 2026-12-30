// The names under the place size slider (src/places/SizeSlider.tsx). Only the two ends are named, "Block" on the
// left and "Big area" on the right, each in its own half of the slider: the picked size's name and distance already
// show above the slider ("Neighborhood, 0.2 mi"), and four names (three since Dec 29) across a phone touched at larger text since 0.1.4
// (#1887). The middle stops keep their dots on the track and their tap areas. Pure, so a check runs it on Node.

/** Room kept between the two names, in points. */
export const LABEL_GAP_PT = 16;

export type LabelBox = {
  index: number;
  left: number;
  right: number;
  align: 'left' | 'right';
};

/** The two named ends, given the slider's width: each gets its half, less half the gap. */
export function sizeLabelBoxes(width: number, stops: number): LabelBox[] {
  const half = width / 2 - LABEL_GAP_PT / 2;
  return [
    { index: 0, left: 0, right: half, align: 'left' },
    { index: stops - 1, left: width - half, right: width, align: 'right' },
  ];
}
