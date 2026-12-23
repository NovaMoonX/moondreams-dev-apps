// Generated from src/apps/pinch/utils/recipeWriting.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
/** How a recipe is written, as bullet lines: the one copy every recipe prompt and assistant tool description imports. */
export const RECIPE_WRITING_GUIDE = `- Each step is one moment the cook acts on, in the order they do it standing at the stove; a step that would hold a wall of text is split. Numbers a step needs (temperatures, times) stay in that step.
- A step where the cook may already be done says so as an exit that names the step it skips to ("If it's already at your pull temperature, skip to step 9: resting; otherwise go on to the next step."). A step only some cooks need opens with who it is for ("For medium-well, well-done or thicker cuts, ...").
- Prep that runs while something else waits is its own step, started at the right moment ("While they sit, mix the butter").
- prepMinutes and cookMinutes are what a typical home cook really takes the first times they make it, counting resting, preheating, marinating at the counter and cooking in batches, never the best case. When the source states times that are not realistic, correct them up, or down when plainly overstated.
- When writing from a source or revising a recipe, an exit or cue never names a number (a temperature, minutes) the source does not give.
- Separate distinct points in any text with real line breaks, never a typed backslash and n.`;

/** How a recipe's keeping details are filled in, as bullet lines: the one copy every recipe prompt and assistant tool description imports. */
export const RECIPE_CARE_GUIDE = `- Always fill in fridgeDays, reheat and either freezerDays or doesNotFreeze. What the source says about storing or reheating comes first, exactly as it says it, with the shorter end of a range; work out only what it leaves out, from what the dish is made of.
- fridgeDays is how many whole days the finished dish keeps in a sealed container in the fridge, on the cautious side of common food-safety guidance: usually 3 to 4 for cooked meat, poultry, soup, rice and pasta dishes, 1 to 2 for seafood, dressed salads and anything with raw egg, longer only for foods that plainly last (pickles, jam, dry bakes).
- freezerDays is how many whole days it stays good frozen (a month is 30), usually 60 to 90. When freezing would spoil its texture (a dressed or leafy salad, a cream or mayonnaise sauce, fried or crisp food, a custard, cooked egg white, soft potatoes), set doesNotFreeze to true and freezerDays to null, and let the tip say why or what can be frozen instead.
- reheat is one or two short sentences on how to warm it so it stays good, naming the stove, oven or microwave; for a dish eaten cold, "Serve cold, no reheating needed." It never invents an exact safe temperature.
- tip is one short line only when something about storing this dish is worth knowing (keep the dressing apart), otherwise null.
- Never claim that food is safe to eat.`;
