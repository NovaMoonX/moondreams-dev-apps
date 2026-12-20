// Generated from src/apps/pinch/utils/recipeWriting.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
/** How a recipe is written, as bullet lines: the one copy every recipe prompt and assistant tool description imports. */
export const RECIPE_WRITING_GUIDE = `- Each step is one moment the cook acts on, in the order they do it standing at the stove; a step that would hold a wall of text is split. Numbers a step needs (temperatures, times) stay in that step.
- A step where the cook may already be done says so as an exit that names the step it skips to ("If it's already at your pull temperature, skip to step 9: resting; otherwise go on to the next step."). A step only some cooks need opens with who it is for ("For medium-well, well-done or thicker cuts, ...").
- Prep that runs while something else waits is its own step, started at the right moment ("While they sit, mix the butter").
- prepMinutes and cookMinutes are what a typical home cook really takes the first times they make it, counting resting, preheating, marinating at the counter and cooking in batches, never the best case. When the source states times that are not realistic, correct them up, or down when plainly overstated.
- When writing from a source or revising a recipe, an exit or cue never names a number (a temperature, minutes) the source does not give.
- Separate distinct points in any text with real line breaks, never a typed backslash and n.`;
