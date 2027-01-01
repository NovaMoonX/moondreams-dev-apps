import assert from 'node:assert/strict';

import { toSpokenStep } from '../../src/apps/pinch/utils/spokenStep.ts';

import {
  readSpokenAnswer,
  type SpokenQuestion,
} from '../../src/lib/speech/readSpokenAnswer.ts';

import {
  describeIngredientConversion,
  describeMeasureConversion,
  getConversionLine,
} from '../../src/apps/pinch/utils/cookConversions.ts';
import {
  convertMeasure,
  readMeasureUnitWord,
  roundMeasure,
} from '../../src/utils/measureUtils.ts';
import { formatKitchenAmount } from '../../src/apps/pinch/utils/kitchenMeasure.ts';
import { getSpokenServings } from '../../src/apps/pinch/utils/cooks.ts';
import { readHeardCount } from '../../src/lib/speech/heardCount.ts';

import {
  describeAdded,
  describeAmounts,
  describeTimersLeft,
  findDishMatches,
  findDishesToAdd,
  matchDishByWholeName,
  resolveSwitch,
  readAddedLines,
  formatSpokenTime,
  normalizeTranscript,
  parseCookCommand,
  describeTimerGuess,
  describeTimerQuestion,
  getTimerChoiceNames,
  pickTimersToTell,
  readCookCommand,
  resolveVoiceTimers,
  stepCookReading,
  readSpokenDuration,
  toSingular,
  toSpokenAmount,
  toSpokenLabel,
  type CookCommand,
  type CookReadingQueue,
  type CookTimerTarget,
  type CookVoiceChoice,
  type CookVoiceContext,
} from '../../src/apps/pinch/utils/cookVoice.ts';
import type { MeasureUnit } from '../../src/utils/measureUtils.ts';
import {
  describeGatherLeft,
  describeGatherTools,
  planGatherTick,
  planGroupTick,
  type GatherDish,
  type GatherItem,
} from '../../src/apps/pinch/utils/cookGather.ts';
import { getGatherTools } from '../../src/apps/pinch/utils/cookGather.ts';

const plate: CookVoiceContext = {
  recipes: [
    { id: 'adobo', title: 'Adobo chicken' },
    { id: 'rice', title: 'Cilantro lime rice' },
    { id: 'soup', title: 'Chicken noodle soup' },
  ],
  shownRecipeId: 'adobo',
  lines: [
    { id: 'thigh', names: ['Chicken thigh', 'chicken thighs'], isInStep: true },
    { id: 'soy', names: ['Soy sauce', 'shoyu'], isInStep: true },
    { id: 'garlic', names: ['Garlic'], isInStep: true },
    { id: 'powder', names: ['Garlic powder'], isInStep: false },
    { id: 'chili', names: ['Chili powder'], isInStep: false },
    { id: 'bay', names: ['Bay leaf'], isInStep: false },
    { id: 'tomato', names: ['Tomato'], isInStep: false },
    { id: 'jalapeno', names: ['Jalapeño'], isInStep: false },
    { id: 'rice-line', names: ['Jasmine rice'], isInStep: false },
    { id: 'vinegar', names: ['White vinegar'], isInStep: false },
    { id: 'coconut', names: ['Coconut milk'], isInStep: false },
    { id: 'tartar', names: ['Cream of tartar'], isInStep: false },
  ],
  timers: [],
  choice: null,
};

const single: CookVoiceContext = {
  ...plate,
  recipes: [{ id: 'adobo', title: 'Adobo chicken' }],
};

const parse = (text: string | string[], context = plate) =>
  parseCookCommand(text, context);

const expectKind = (
  phrases: string[],
  expected: CookCommand,
  message: string,
) =>
  phrases.forEach((phrase) =>
    assert.deepEqual(parse(phrase), expected, `${message}: "${phrase}"`),
  );

assert.equal(
  normalizeTranscript('  Okay, Pinch… NEXT step, please! '),
  'next step',
  'a lead-in, punctuation, case and a trailing please are dropped',
);
assert.equal(
  normalizeTranscript('Crème fraîche?'),
  'creme fraiche',
  'accents come off',
);

expectKind(
  [
    'next',
    'Next.',
    'NEXT STEP',
    'okay next',
    'OK, next!',
    'hey pinch next',
    'next please',
    'go to the next step',
  ],
  { kind: 'NEXT' },
  'every way to say next is next',
);
expectKind(
  ['back', 'go back', 'previous', 'previous step', 'Back one.'],
  { kind: 'BACK' },
  'every way to say back is back',
);
expectKind(
  ['repeat', 'repeat that', 'read it', 'read the step', 'read it again'],
  { kind: 'REPEAT' },
  'every way to ask again reads the step',
);
expectKind(
  ['ingredients', 'show ingredients', 'show me the ingredients'],
  { kind: 'SHOW_INGREDIENTS' },
  'asking for the ingredients shows them',
);
expectKind(
  ['steps', 'show steps', 'back to the steps'],
  { kind: 'SHOW_STEPS' },
  'asking for the steps shows them',
);
expectKind(
  ['turn off voice', 'voice off', 'turn off the mic', 'okay turn off the mic'],
  { kind: 'STOP_LISTENING' },
  'every way to turn voice off turns it off',
);
const anyTimer: CookTimerTarget = { seconds: null, name: null, isAll: false };
expectKind(
  [
    'how much time is left',
    'how much time left',
    'time left',
    'how long is left on the timer',
    "what's the timer at",
  ],
  { kind: 'TIME_LEFT', target: anyTimer },
  'asking how long is the time-left question',
);
assert.deepEqual(
  parse('how much time is left on the ten minute timer'),
  { kind: 'TIME_LEFT', target: { ...anyTimer, seconds: 600 } },
  'a length said with the question picks the timer it asks about',
);

expectKind(
  ['start the timer', 'start timer', 'Start a timer.', 'start the timer again'],
  { kind: 'START_TIMER', seconds: null, name: null },
  'start the timer starts the step timer',
);
expectKind(
  [
    'start the ten minute timer',
    'start the 10 minute timer',
    'start the 10-minute timer',
    'set a timer for 10 minutes',
    'start timer for ten minutes',
  ],
  { kind: 'START_TIMER', seconds: 600, name: null },
  'a length said with the timer picks the timer of that length',
);
expectKind(
  ['start the twenty five minute timer', 'start the twenty-five minute timer'],
  { kind: 'START_TIMER', seconds: 1500, name: null },
  'tens and ones said as words make one number',
);
expectKind(
  ['start the half an hour timer', 'start the thirty minute timer'],
  { kind: 'START_TIMER', seconds: 1800, name: null },
  'half an hour is thirty minutes',
);
expectKind(
  ['start the quarter of an hour timer', 'start the fifteen minute timer'],
  { kind: 'START_TIMER', seconds: 900, name: null },
  'a quarter of an hour is fifteen minutes',
);
expectKind(
  ['start the hour and a half timer', 'start the one and a half hour timer'],
  { kind: 'START_TIMER', seconds: 5400, name: null },
  'an hour and a half is ninety minutes',
);
expectKind(
  ['pause', 'pause the timer', 'pause timer', 'hold the timer'],
  { kind: 'PAUSE_TIMER', target: anyTimer },
  'pause pauses the timer',
);
expectKind(
  ['resume', 'resume the timer', 'unpause', 'continue the timer'],
  { kind: 'RESUME_TIMER', target: anyTimer },
  'resume resumes the timer',
);
expectKind(
  ['stop', 'dismiss', 'silence', 'stop the alarm', 'silence the alarm'],
  { kind: 'STOP_TIMER', target: anyTimer, scope: 'RINGING' },
  'a bare stop or the alarm only silences a ringing timer',
);
expectKind(
  [
    'stop the timer',
    'dismiss the timer',
    'silence the timer',
    'cancel the timer',
    'reset the timer',
    'turn off the timer',
  ],
  { kind: 'STOP_TIMER', target: anyTimer, scope: 'ANY' },
  'stop the timer stops one that is going',
);
assert.deepEqual(
  parse('stop the 10 minute timer'),
  { kind: 'STOP_TIMER', target: { ...anyTimer, seconds: 600 }, scope: 'ANY' },
  'a length picks which timer to stop',
);
assert.deepEqual(
  parse('pause the twenty minute timer'),
  { kind: 'PAUSE_TIMER', target: { ...anyTimer, seconds: 1200 } },
  'a length picks which timer to pause',
);

[
  "I'll go next door",
  'the next batch',
  'next time use less salt',
  'back of the pan',
  'put it back',
  'pause for effect',
  'stop it',
  'stop that',
  'start',
  'start the oven',
  'set the table',
  'hold on',
  'turn off the stove',
  'clear',
  'how much',
  'how much do you want',
  'how much does it cost',
  'how much is that',
  'how many people are coming',
  'show me the money',
  'go to the store',
  'switch to the big pan',
  'okay',
  'pinch',
  'hey',
  'go on',
  'keep going',
  'continue',
  'forward',
  'move on',
  'again',
  'come again',
  'what was that',
  'say that again',
  'method',
  'instructions',
  'what do I need',
  'how long',
  'how much longer',
  "what's left",
  'the other dish',
  'quiet',
  'mute',
  'step back',
  'cook the chicken',
  'do the chicken',
  'cook rice',
  'do rice',
  'open rice',
  'skip to rice',
  'jump to rice',
  'move to rice',
  'change to rice',
  'show rice',
  '',
  'next next next next next next next next next next next next next next next next next next next next',
].forEach((phrase) =>
  assert.equal(
    parse(phrase),
    null,
    `kitchen talk is not a command: "${phrase}"`,
  ),
);

assert.deepEqual(
  parse('how much garlic'),
  { kind: 'AMOUNT', query: 'garlic', lineIds: ['garlic'] },
  '"garlic" is the garlic, not the garlic powder',
);
assert.deepEqual(
  parse('how much garlic powder do I need'),
  { kind: 'AMOUNT', query: 'garlic powder', lineIds: ['powder'] },
  '"garlic powder" is the garlic powder, and a trailing "do I need" is dropped',
);
assert.deepEqual(
  parse('how much powder'),
  { kind: 'AMOUNT', query: 'powder', lineIds: ['powder', 'chili'] },
  'a word two lines share answers with both',
);
assert.deepEqual(
  parse('how much chicken'),
  { kind: 'AMOUNT', query: 'chicken', lineIds: ['thigh'] },
  'one word of a longer name finds it',
);
assert.deepEqual(
  parse('How many chicken thighs?'),
  { kind: 'AMOUNT', query: 'chicken thighs', lineIds: ['thigh'] },
  'a plural finds its singular name',
);
assert.deepEqual(
  parse('how many bay leaves'),
  { kind: 'AMOUNT', query: 'bay leaves', lineIds: ['bay'] },
  'leaves finds leaf',
);
assert.deepEqual(
  parse('how many tomatoes'),
  { kind: 'AMOUNT', query: 'tomatoes', lineIds: ['tomato'] },
  'tomatoes finds tomato',
);
assert.deepEqual(
  parse('how much jalapeno'),
  { kind: 'AMOUNT', query: 'jalapeno', lineIds: ['jalapeno'] },
  'a name with an accent is found without it',
);
assert.deepEqual(
  parse('how much shoyu'),
  { kind: 'AMOUNT', query: 'shoyu', lineIds: ['soy'] },
  'another name an ingredient goes by finds it',
);
assert.deepEqual(
  parse('how much of the soy sauce'),
  { kind: 'AMOUNT', query: 'soy sauce', lineIds: ['soy'] },
  '"of the" before the name is dropped',
);
assert.deepEqual(
  parse('how much cilantro'),
  { kind: 'AMOUNT', query: 'cilantro', lineIds: [] },
  'an ingredient the recipe lacks is still the question, with nothing found',
);
assert.deepEqual(
  parse('how much garlic', {
    ...plate,
    lines: [
      { id: 'garlic-a', names: ['Garlic'], isInStep: false },
      { id: 'garlic-b', names: ['Garlic'], isInStep: true },
    ],
  }),
  { kind: 'AMOUNT', query: 'garlic', lineIds: ['garlic-b'] },
  'when two lines match as well, the one this step names wins',
);

assert.deepEqual(
  parse('switch to rice'),
  { kind: 'SWITCH_RECIPE', recipeId: 'rice', candidates: ['rice'] },
  'one word of a title switches to it',
);
assert.deepEqual(
  parse('go to the cilantro rice'),
  { kind: 'SWITCH_RECIPE', recipeId: 'rice', candidates: ['rice'] },
  'a few words of a title switch to it',
);
assert.deepEqual(
  parse('show me the soup'),
  { kind: 'SWITCH_RECIPE', recipeId: 'soup', candidates: ['soup'] },
  '"show me" with a title switches to it',
);
assert.deepEqual(
  parse('switch to chicken'),
  { kind: 'SWITCH_RECIPE', recipeId: 'soup', candidates: ['adobo', 'soup'] },
  'a word two titles share goes to the one that is not on screen',
);
assert.deepEqual(
  parse('switch to chicken', { ...plate, shownRecipeId: 'rice' }),
  { kind: 'SWITCH_RECIPE', recipeId: null, candidates: ['adobo', 'soup'] },
  'a word two other titles share asks which',
);
assert.deepEqual(
  parse('Switch to ADOBO.'),
  { kind: 'SWITCH_RECIPE', recipeId: 'adobo', candidates: ['adobo'] },
  'case and punctuation do not matter for a title',
);
expectKind(
  ['finish', 'Done.', "I'm done", 'mark as cooked'],
  { kind: 'FINISH' },
  'every phrase that names finishing is the finish question, so it can be refused in words',
);
expectKind(
  ['next recipe', 'next dish', 'switch recipe'],
  { kind: 'CYCLE_RECIPE', direction: 1 },
  'next recipe moves to the next dish',
);
assert.deepEqual(
  parse('previous recipe'),
  { kind: 'CYCLE_RECIPE', direction: -1 },
  'previous recipe moves back a dish',
);
assert.deepEqual(
  parse('switch to rice', single),
  null,
  'a title that is not on screen is not a command',
);

const withLibrary: CookVoiceContext = {
  ...plate,
  library: [
    { id: 'risotto', title: 'Mushroom risotto' },
    { id: 'plain-risotto', title: 'Risotto' },
    { id: 'onion-soup', title: 'Onion soup' },
    { id: 'chicken-soup', title: 'Chicken soup' },
    { id: 'garlic-bread', title: 'Garlic bread' },
    { id: 'salad', title: 'Green salad' },
    { id: 'rice', title: 'Cilantro lime rice' },
  ],
};
[
  'also make the mushroom risotto',
  'also cook the risotto',
  'and also make a green salad',
  'make the risotto too',
  'cook the risotto too',
  'start cooking the risotto too',
  'cook the risotto as well',
  'lets also make the risotto',
  'add the risotto to the cook',
  'add the risotto to my cooking',
  'also start the risotto',
  'start the risotto too',
  'put the risotto on too',
].forEach((phrase) =>
  assert.equal(
    parse(phrase, withLibrary)?.kind,
    'ADD_DISH',
    `"${phrase}" adds a dish`,
  ),
);
assert.deepEqual(
  parse('also make the risotto', withLibrary),
  { kind: 'ADD_DISH', query: 'risotto', isAsked: true },
  'the dish name is what follows, without the article, and the screen asks or adds',
);
assert.deepEqual(
  parse('cook the risotto too', withLibrary),
  { kind: 'ADD_DISH', query: 'risotto', isAsked: true },
  'a trailing too names the dish before it',
);
[
  'also make the sauce thicker',
  'also cook the onions until soft',
  'cook the pasta too',
  'make some biscuits too',
].forEach((phrase) =>
  assert.equal(
    parse(phrase, withLibrary),
    null,
    `"${phrase}" names no words of a recipe title, so it adds nothing`,
  ),
);
[
  ['make some bread too', 'bread'],
  ['cook the chicken too', 'chicken'],
  ['also make the lime rice', 'lime rice'],
].forEach(([phrase, query]) =>
  assert.deepEqual(
    parse(phrase, withLibrary),
    { kind: 'ADD_DISH', query, isAsked: true },
    `"${phrase}" names part of a long title, so the screen asks before adding`,
  ),
);
assert.deepEqual(
  parse('lets also make garlic bread', withLibrary),
  { kind: 'ADD_DISH', query: 'garlic bread', isAsked: true },
  'a whole title is passed on as said',
);
assert.deepEqual(
  [
    matchDishByWholeName('salt', [{ id: 's', title: 'Salted caramel' }]),
    matchDishByWholeName('the risotto', [{ id: 'r', title: 'Risotto' }]),
    matchDishByWholeName('onions', [{ id: 'o', title: 'Onion soup' }]),
  ],
  [[], ['r'], []],
  'a whole title is told apart from part of one, so it adds without asking',
);
assert.deepEqual(
  [
    findDishesToAdd('risotto', withLibrary.library ?? []).map(
      (dish) => dish.id,
    ),
    findDishesToAdd('soup', withLibrary.library ?? []).map((dish) => dish.id),
  ],
  [['plain-risotto'], ['onion-soup', 'chicken-soup']],
  'a whole title wins; otherwise every title holding the words is offered',
);
assert.deepEqual(
  findDishesToAdd('lime rice', withLibrary.library ?? []).map(
    (dish) => dish.id,
  ),
  ['rice'],
  'a word or two finds a long title',
);
assert.deepEqual(
  findDishesToAdd('garlik bread', withLibrary.library ?? []).map(
    (dish) => dish.id,
  ),
  ['garlic-bread'],
  'a near spelling is offered only when nothing holds the words',
);
assert.deepEqual(
  parse('yes', {
    ...withLibrary,
    choice: {
      kind: 'DISH',
      dishes: [{ id: 'rice', title: 'Cilantro lime rice' }],
    },
  }),
  { kind: 'DISH_ANSWER', recipeId: 'rice' },
  'a yes takes the one dish asked about',
);
const askedRice = {
  ...withLibrary,
  choice: {
    kind: 'DISH' as const,
    dishes: [{ id: 'rice', title: 'Cilantro lime rice' }],
  },
};
assert.deepEqual(
  ['yeah add it', 'do it', 'okay', 'ok'].map(
    (answer) => parse(answer, askedRice)?.kind ?? null,
  ),
  ['DISH_ANSWER', 'DISH_ANSWER', null, null],
  'adding a dish takes a clear yes, never a bare okay said to someone else',
);
const askedTwoRices = {
  ...withLibrary,
  choice: {
    kind: 'DISH' as const,
    dishes: [
      { id: 'fried', title: 'Fried rice' },
      { id: 'rice', title: 'Cilantro lime rice' },
    ],
  },
};
assert.deepEqual(
  ['rice', 'the rice', 'lime rice', 'fried rice', 'none of them'].map(
    (answer) => {
      const heard = parse(answer, askedTwoRices);
      return heard?.kind === 'DISH_ANSWER'
        ? heard.recipeId
        : (heard?.kind ?? null);
    },
  ),
  [null, null, 'rice', 'fried', 'TIMER_ANSWER'],
  'a word both offered names share picks neither; a whole name or a part only one holds picks it',
);
['add a dish', 'add another dish', 'add one more dish'].forEach((phrase) =>
  assert.deepEqual(
    parse(phrase, withLibrary),
    { kind: 'ADD_DISH', query: null, isAsked: false },
    `"${phrase}" opens the add-a-dish view`,
  ),
);
[
  'add salt',
  'add the rice',
  'add a tip',
  'add the risotto',
  'cook the rice',
  'make the risotto',
  'also add the risotto',
  'add the risotto too',
  'also add the chicken',
  'also make a note',
  'also make six servings',
  'also make it for six',
  'also make it',
  'make six servings too',
  'also cook for ten minutes',
  'also cook the thing that we had last week at the beach house',
].forEach((phrase) =>
  assert.notEqual(
    parse(phrase, withLibrary)?.kind,
    'ADD_DISH',
    `"${phrase}" never adds a dish`,
  ),
);
assert.equal(
  parse('cook the rice', withLibrary),
  null,
  'a bare "cook the rice" still does nothing',
);
assert.equal(
  parse('also make the risotto', {
    ...withLibrary,
    choice: { kind: 'DISH', dishes: [{ id: 'adobo', title: 'Adobo chicken' }] },
  })?.kind === 'ADD_DISH',
  false,
  'nothing is added while a question is waiting',
);
assert.deepEqual(
  [
    findDishMatches('risotto', withLibrary.library ?? []).map(
      (dish) => dish.id,
    ),
    findDishMatches('rice', withLibrary.library ?? []).map((dish) => dish.id),
    findDishMatches('pizza', withLibrary.library ?? []),
    findDishMatches('mushrom risotto', withLibrary.library ?? []).map(
      (dish) => dish.id,
    ),
  ],
  [['plain-risotto'], ['rice'], [], ['risotto']],
  'a name finds its recipe, a close spelling finds one, nothing close finds none',
);
assert.deepEqual(
  findDishMatches('chicken', [
    { id: 'a', title: 'Lemon chicken' },
    { id: 'b', title: 'Chicken soup' },
  ]).map((dish) => dish.id),
  ['a', 'b'],
  'two recipes that hold the name are both offered, for a Which one?',
);
assert.deepEqual(
  resolveSwitch('adobo', plate.recipes, 'rice'),
  { recipeId: 'adobo', candidates: ['adobo'] },
  'a dish named by words is found among the line',
);
assert.equal(
  resolveSwitch('pizza', plate.recipes, 'rice'),
  null,
  'a dish not on the line is not found',
);

expectKind(
  [
    'whats cooking',
    "what's cooking",
    'what dishes',
    'what dishes are cooking',
    'which dishes',
    'list the dishes',
    'what are we cooking',
  ],
  { kind: 'LIST_DISHES' },
  'every way to ask what is on the line lists the dishes',
);
const withTimers: CookVoiceContext = {
  ...plate,
  timers: [
    { id: 't1', names: ['Simmer', 'Chicken noodle soup'], label: '10 min' },
  ],
};
assert.deepEqual(
  [
    parse('how long on the rice', withTimers),
    parse('time left on the rice', withTimers),
    parse('how long on the adobo', withTimers),
    parse('how long on the soup', withTimers)?.kind,
    parse('how long on the rice', single),
  ],
  [
    { kind: 'DISH_TIME_LEFT', recipeId: 'rice' },
    { kind: 'DISH_TIME_LEFT', recipeId: 'rice' },
    { kind: 'DISH_TIME_LEFT', recipeId: 'adobo' },
    'TIME_LEFT',
    null,
  ],
  'a dish named for time left answers for that dish, and a dish with a timer answers by it',
);
assert.deepEqual(
  [
    describeTimersLeft([
      {
        label: '10 min',
        name: 'Simmer',
        dishTitle: 'Adobo chicken',
        status: 'running',
        remainingMs: 120000,
        clock: '2:00',
      },
    ]).speak,
    describeTimersLeft([
      {
        label: '10 min',
        name: 'Simmer',
        dishTitle: 'Adobo chicken',
        status: 'done',
        remainingMs: 0,
        clock: '0:00',
      },
    ]).speak,
    describeTimersLeft([
      {
        label: '10 min',
        name: 'Simmer',
        status: 'done',
        remainingMs: 0,
        clock: '0:00',
      },
    ]).speak,
  ],
  [
    '2 minutes left on the 10 minute timer for Adobo chicken.',
    'The 10 minute timer for Adobo chicken is done.',
    'The 10 minute timer is done.',
  ],
  'a timer names its dish when the session holds several, and not otherwise',
);

const bigKitchen: CookVoiceContext = {
  recipes: Array.from({ length: 6 }, (_, at) => ({
    id: `recipe-${at}`,
    title: `Batch ${at} stew`,
  })),
  shownRecipeId: 'recipe-0',
  lines: [
    ...Array.from({ length: 48 }, (_, at) => ({
      id: `line-${at}`,
      names: [`Spice blend ${at}`],
      isInStep: at % 7 === 0,
    })),
    { id: 'garlic', names: ['Garlic'], isInStep: false },
    { id: 'garlic-salt', names: ['Garlic salt'], isInStep: true },
  ],
  timers: [],
  choice: null,
};
assert.deepEqual(
  [
    parse('how much garlic', bigKitchen),
    parse('how much spice blend 41', bigKitchen),
    parse('switch to batch 4', bigKitchen),
  ],
  [
    { kind: 'AMOUNT', query: 'garlic', lineIds: ['garlic'] },
    { kind: 'AMOUNT', query: 'spice blend 41', lineIds: ['line-41'] },
    {
      kind: 'SWITCH_RECIPE',
      recipeId: 'recipe-4',
      candidates: ['recipe-4'],
    },
  ],
  'with 50 lines and 6 dishes, the exact name still wins over a longer one this step names',
);

[
  ["I'll go next door", 'next'],
  ['text', 'necks', 'next'],
  ['black', 'back', 'pack'],
  ['pours', 'pause'],
  ['necks', 'next'],
  ['rapids', 'repeat'],
  ['dun', 'done'],
  ['next door', 'the next batch'],
].forEach((guesses) =>
  assert.equal(
    parse(guesses),
    null,
    `a one-word command or a move in a lower-ranked guess never acts: ${JSON.stringify(guesses)}`,
  ),
);
assert.deepEqual(
  [
    readCookCommand(['switch to rise', 'switch to rice'], plate),
    readCookCommand(['stop the time', 'stop the timer'], plate),
    readCookCommand(['how much garlic', 'how much garlic powder'], plate),
  ],
  [
    {
      command: {
        kind: 'SWITCH_RECIPE',
        recipeId: 'rice',
        candidates: ['rice'],
      },
      transcript: 'switch to rice',
    },
    {
      command: { kind: 'STOP_TIMER', target: anyTimer, scope: 'ANY' },
      transcript: 'stop the timer',
    },
    {
      command: { kind: 'AMOUNT', query: 'garlic', lineIds: ['garlic'] },
      transcript: 'how much garlic',
    },
  ],
  'a longer phrase in a lower-ranked guess counts, and the top guess wins when it is a command; the line names the guess that acted',
);

assert.deepEqual(
  [
    parse('how many cups of rice'),
    parse('how many tablespoons of vinegar'),
    parse('how many cloves of garlic'),
    parse('how many fluid ounces of coconut milk'),
    parse('how much cream of tartar'),
    parse('how many cups of tomatoes'),
  ],
  [
    { kind: 'CONVERT', query: 'rice', lineIds: ['rice-line'], unit: 'CUP' },
    { kind: 'CONVERT', query: 'vinegar', lineIds: ['vinegar'], unit: 'TBSP' },
    { kind: 'AMOUNT', query: 'cloves of garlic', lineIds: ['garlic'] },
    {
      kind: 'CONVERT',
      query: 'coconut milk',
      lineIds: ['coconut'],
      unit: 'FL_OZ',
    },
    { kind: 'AMOUNT', query: 'cream of tartar', lineIds: ['tartar'] },
    { kind: 'CONVERT', query: 'tomatoes', lineIds: ['tomato'], unit: 'CUP' },
  ],
  'a unit before the ingredient asks for it in that unit, a count like "cloves of" is looked past, a plural still matches, and a name with "of" in it is kept whole',
);
assert.deepEqual(
  [
    parse('how many cups of cilantro'),
    parse('how many people'),
    parse('how many minutes'),
  ],
  [
    { kind: 'CONVERT', query: 'cilantro', lineIds: [], unit: 'CUP' },
    { kind: 'TELL_SERVINGS' },
    { kind: 'AMOUNT', query: 'minutes', lineIds: [] },
  ],
  'a question with nothing found keeps the words searched, so the answer can name them',
);

const bakeContext: CookVoiceContext = {
  ...single,
  lines: [
    { id: 'butter', names: ['Butter'], isInStep: false },
    { id: 'flour', names: ['All-purpose flour', 'flour'], isInStep: false },
    { id: 'salt', names: ['Salt'], isInStep: false },
    { id: 'egg', names: ['Egg'], isInStep: false },
  ],
};
const butterIn = (unit: MeasureUnit): CookCommand => ({
  kind: 'CONVERT',
  query: 'butter',
  lineIds: ['butter'],
  unit,
});
[
  ['how much butter in grams', butterIn('G')],
  ['how much butter do I need in grams', butterIn('G')],
  ['how much butter in grams do I need', butterIn('G')],
  ['how many grams of butter', butterIn('G')],
  ['how many ounces of butter do I need', butterIn('OZ')],
  ['how many cups is the butter', butterIn('CUP')],
  ['convert the butter to tablespoons', butterIn('TBSP')],
  ['butter in grams', butterIn('G')],
  ['how much butter in tbsp', butterIn('TBSP')],
  [
    'how many cups is the flour',
    { kind: 'CONVERT', query: 'flour', lineIds: ['flour'], unit: 'CUP' },
  ],
  [
    'flour in cups',
    { kind: 'CONVERT', query: 'flour', lineIds: ['flour'], unit: 'CUP' },
  ],
  [
    'how much chicken in grams',
    { kind: 'CONVERT', query: 'chicken', lineIds: [], unit: 'G' },
  ],
  [
    "what's 200 ml in ounces",
    { kind: 'CONVERT_AMOUNT', amount: 200, from: 'ML', to: 'FL_OZ' },
  ],
  [
    'how many cups is 200 ml',
    { kind: 'CONVERT_AMOUNT', amount: 200, from: 'ML', to: 'CUP' },
  ],
  [
    'convert 8 ounces to grams',
    { kind: 'CONVERT_AMOUNT', amount: 8, from: 'OZ', to: 'G' },
  ],
  [
    'what is two cups in milliliters',
    { kind: 'CONVERT_AMOUNT', amount: 2, from: 'CUP', to: 'ML' },
  ],
].forEach(([phrase, expected]) =>
  assert.deepEqual(
    parse(phrase as string, bakeContext),
    expected,
    `a clear conversion question converts: "${phrase}"`,
  ),
);
[
  'add the butter',
  'butter in the pan',
  'stir in grams',
  'chicken in grams',
  'how much time is left on the pasta',
  'how much longer',
  'how much butter',
  'how many grams',
  'how much does the butter cost',
  'convert it',
  'put the butter in the bowl',
  'butter in l',
  'butter in g',
].forEach((phrase) =>
  assert.notEqual(
    parse(phrase, bakeContext)?.kind,
    'CONVERT',
    `not a conversion: "${phrase}"`,
  ),
);
assert.equal(
  parse(['butter in the bowl', 'butter in l'], bakeContext)?.kind,
  undefined,
  'a short unit word alone is never a conversion, even from an alternate',
);
assert.equal(
  parse(['butter in the bowl', 'butter in grams'], bakeContext),
  null,
  'a bare conversion from a lower-ranked guess is not trusted',
);
assert.deepEqual(
  parse(['how much butter in g', 'how much butter in l'], bakeContext),
  butterIn('G'),
  'with "how much" a short unit word converts',
);
assert.deepEqual(
  [
    parse('convert half a cup to ml', bakeContext),
    parse('what is a quarter cup in tablespoons', bakeContext),
    parse('convert one and a half cups to ml', bakeContext),
    parse('what is three quarters of a cup in ml', bakeContext),
  ],
  [
    { kind: 'CONVERT_AMOUNT', amount: 0.5, from: 'CUP', to: 'ML' },
    { kind: 'CONVERT_AMOUNT', amount: 0.25, from: 'CUP', to: 'TBSP' },
    { kind: 'CONVERT_AMOUNT', amount: 1.5, from: 'CUP', to: 'ML' },
    { kind: 'CONVERT_AMOUNT', amount: 0.75, from: 'CUP', to: 'ML' },
  ],
  'fractions said in words convert',
);
assert.deepEqual(
  ['0.5 kg', '1 kg', '1½ cups', '½ cup', '2 g'].map(toSpokenAmount),
  ['0.5 kilograms', '1 kilogram', '1 and a half cups', 'a half cup', '2 grams'],
  'a unit is singular only for exactly one, or a lone fraction',
);
assert.equal(
  describeIngredientConversion(
    {
      name: 'Milk',
      amountText: '1 cup',
      measure: { amount: 1, unit: 'CUP', gramsPerMl: null },
    },
    'OZ',
    toSpokenAmount,
  ).ok,
  true,
  'ounces of a volume with no density are fluid ounces',
);
{
  const shown = roundMeasure(convertMeasure(0.5, 'CUP', 'ML') ?? 0, 'ML');
  const text = formatKitchenAmount(shown, 'ML');
  const answer = describeIngredientConversion(
    {
      name: 'Butter',
      amountText: text,
      measure: { amount: shown, unit: 'ML', gramsPerMl: 0.91 },
    },
    'ML',
    toSpokenAmount,
  );
  assert.equal(
    answer.show,
    `The butter is ${text}.`,
    'the amount a row shows is the amount the voice answers',
  );
  assert.ok(
    !getConversionLine({
      amount: shown,
      unit: 'ML',
      gramsPerMl: 0.91,
    })?.includes('118'),
    'the conversion line starts from the shown amount',
  );
}
assert.deepEqual(
  parse('how much time is left on the pasta', {
    ...bakeContext,
    timers: [{ id: 't1', names: ['pasta'], label: '10 min' }],
  }),
  { kind: 'TIME_LEFT', target: { seconds: null, name: 'pasta', isAll: false } },
  'a time question stays the timer command',
);
assert.deepEqual(
  [
    ['grams', 'g', 'Kilos', 'ounces', 'oz.', 'lbs', 'milliliters', 'mls'],
    ['litres', 'tsp', 'tablespoons', 'cups', 'fl oz', 'fluid ounces', 'big'],
  ].map((words) => words.map((word) => readMeasureUnitWord(word))),
  [
    ['G', 'G', 'KG', 'OZ', 'OZ', 'LB', 'ML', 'ML'],
    ['L', 'TSP', 'TBSP', 'CUP', 'FL_OZ', 'FL_OZ', null],
  ],
  'unit words, plural, singular and as a recognizer writes them',
);

const butterRow = (
  amount: number,
  unit: 'CUP' | 'G' | 'EACH',
  amountText: string,
) => ({
  name: 'Butter',
  amountText,
  measure: { amount, unit, gramsPerMl: 0.91 },
});
assert.equal(
  describeIngredientConversion(
    butterRow(0.5, 'CUP', '½ cup'),
    'OZ',
    toSpokenAmount,
  ).speak,
  'The butter is about 4 ounces, or a half cup.',
  'with a unit, the amount in that unit and then as shown',
);
assert.equal(
  describeIngredientConversion(
    butterRow(0.5, 'CUP', '½ cup'),
    'CUP',
    toSpokenAmount,
  ).show,
  'The butter is ½ cup.',
  'the shown text is not repeated when it is the same',
);
assert.equal(
  describeIngredientConversion(
    {
      name: 'Flour',
      amountText: '2 cups',
      measure: { amount: 2, unit: 'CUP', gramsPerMl: null },
    },
    'G',
    toSpokenAmount,
  ).show,
  "I can't weigh flour without knowing how heavy it is. The recipe says 2 cups.",
  'a weight from a volume needs a density',
);
assert.equal(
  describeIngredientConversion(
    { name: 'Salt', amountText: 'to taste', measure: null },
    'G',
    toSpokenAmount,
  ).show,
  'The salt is to taste.',
  'a line with no amount says so',
);
assert.equal(
  describeMeasureConversion(200, 'ML', 'FL_OZ', toSpokenAmount).show,
  '200 ml is 7 fl oz.',
  'a plain conversion within a kind',
);
assert.equal(
  describeMeasureConversion(200, 'ML', 'G', toSpokenAmount).ok,
  false,
  'a plain conversion never crosses weight and volume',
);
const cupLine = getConversionLine({
  amount: 0.5,
  unit: 'CUP',
  gramsPerMl: 0.91,
});
assert.equal(
  cupLine?.replaceAll('\u00A0', ' '),
  '= 8 tbsp · 4 fl oz · 118 ml · 108 g by weight · about 4 oz by weight',
  'the other units of an amount, the other kind marked',
);
assert.ok(
  cupLine?.includes('4\u00A0fl\u00A0oz'),
  'a unit never splits from its number',
);
assert.ok(
  !/\boz\b.*\blb\b|\blb\b.*\boz\b/.test(
    getConversionLine({ amount: 2, unit: 'CUP', gramsPerMl: 0.91 }) ?? '',
  ),
  'a weight is given in oz or lb, not both',
);
assert.equal(
  getConversionLine({ amount: 1.5, unit: 'KG', gramsPerMl: null }),
  '= 3¼\u00A0lb',
  'an amount stepped up to kg never repeats itself in grams',
);
assert.deepEqual(
  [
    toSpokenAmount('2 lb 8 oz'),
    toSpokenAmount('1 lb 1 oz'),
    toSpokenAmount('about 1 lb 2 oz'),
  ],
  ['2 pounds 8 ounces', '1 pound 1 ounce', 'about 1 pound 2 ounces'],
  'pounds and ounces are said as both',
);
assert.equal(
  getConversionLine({ amount: 2, unit: 'EACH', gramsPerMl: null }),
  null,
  'a count has nothing to convert',
);

assert.deepEqual(
  [
    readSpokenDuration('ten minute'),
    readSpokenDuration('1 hour 30 minutes'),
    readSpokenDuration('forty five seconds'),
    readSpokenDuration('a minute'),
    readSpokenDuration('big'),
    readSpokenDuration('10 minute big'),
  ],
  [600, 5400, 45, 60, null, null],
  'a spoken length is read only when it is nothing but a length',
);
assert.deepEqual(
  ['tomatoes', 'leaves', 'peaches', 'cheeses', 'glass', 'rice', 'berries'].map(
    toSingular,
  ),
  ['tomato', 'leaf', 'peach', 'cheese', 'glass', 'rice', 'berry'],
  'common recipe plurals become singular',
);

assert.deepEqual(
  [
    toSpokenAmount('1½ tbsp'),
    toSpokenAmount('¼ cup'),
    toSpokenAmount('1 tsp'),
    toSpokenAmount('2 lb'),
    toSpokenAmount('about 2½ oz'),
    toSpokenAmount('6'),
    toSpokenAmount('1½ cups'),
    toSpokenAmount('a pinch'),
    toSpokenAmount('to taste'),
  ],
  [
    '1 and a half tablespoons',
    'a quarter cup',
    '1 teaspoon',
    '2 pounds',
    'about 2 and a half ounces',
    '6',
    '1 and a half cups',
    'a pinch',
    'to taste',
  ],
  'amounts are read out in words, never as glyphs or abbreviations',
);
assert.deepEqual(
  [
    formatSpokenTime(12 * 60_000 + 20_000),
    formatSpokenTime(90_000),
    formatSpokenTime(45_000),
    formatSpokenTime(3_600_000 + 5 * 60_000),
    formatSpokenTime(0),
    formatSpokenTime(60_000),
    formatSpokenTime(150_000),
    formatSpokenTime(599_000),
    formatSpokenTime(12 * 60_000 + 50_000),
  ],
  [
    '12 minutes',
    '1 minute 30 seconds',
    '45 seconds',
    '1 hour 5 minutes',
    '0 seconds',
    '1 minute',
    '2 minutes 30 seconds',
    '9 minutes 59 seconds',
    '12 minutes',
  ],
  'a time left is never said as more than is left: seconds under ten minutes, whole minutes from there',
);
assert.deepEqual(
  ['30 min', '1 h 30 min', '1 min 30 sec', '2 h', '1 h 1 min', '45 sec'].map(
    toSpokenLabel,
  ),
  [
    '30 minute',
    '1 hour 30 minutes',
    '1 minute 30 seconds',
    '2 hour',
    '1 hour 1 minute',
    '45 second',
  ],
  'a timer\'s length is said as "the 30 minute timer", and a length in two units agrees with its numbers',
);
assert.deepEqual(
  describeTimersLeft([
    {
      label: '30 min',
      name: 'Marinate the chicken',
      status: 'running',
      remainingMs: 750_000,
      clock: '12:30',
    },
  ]),
  {
    show: '12:30 left on the 30 min timer',
    speak: '12 minutes left on the 30 minute timer.',
  },
  'one timer is named by its length, said in whole words',
);
assert.deepEqual(
  describeTimersLeft([
    {
      label: '10 min',
      name: 'Pasta water',
      callName: 'Pasta water',
      status: 'running',
      remainingMs: 540_000,
      clock: '9:00',
    },
  ]),
  {
    show: '9:00 left on the Pasta water timer',
    speak: '9 minutes left on the Pasta water timer.',
  },
  'a timer the person named is told by its name, not its length',
);
assert.deepEqual(
  describeTimersLeft(
    [
      {
        label: '10 min',
        name: 'A',
        status: 'running',
        remainingMs: 60_000,
        clock: '1:00',
      },
      {
        label: '5 min',
        name: 'B',
        status: 'paused',
        remainingMs: 30_000,
        clock: '0:30',
      },
    ],
    3,
  ),
  {
    show: '1:00 left · 0:30 left, paused · and 3 more',
    speak: 'A: 1 minute left. B: 30 seconds left, paused. And 3 more.',
  },
  'a long list of timers is told in part, with how many were left out',
);
assert.deepEqual(
  describeTimersLeft([
    {
      label: '30 min',
      name: 'Marinate',
      status: 'paused',
      remainingMs: 90_000,
      clock: '1:30',
    },
    {
      label: '15 min',
      name: 'Rice · Simmer',
      status: 'done',
      remainingMs: 0,
      clock: '0:00',
    },
  ]),
  {
    show: '1:30 left, paused · Done',
    speak: 'Marinate: 1 minute 30 seconds left, paused. Rice · Simmer is done.',
  },
  'several timers are each named aloud, with paused and done said; the line shows their clocks',
);
assert.deepEqual(
  describeTimersLeft([
    {
      label: '25 min',
      name: 'Add the vinegar',
      status: 'running',
      remainingMs: 1_499_000,
      clock: '24:59',
    },
    {
      label: '30 min',
      name: 'Marinate the chicken',
      status: 'running',
      remainingMs: 1_795_000,
      clock: '29:55',
    },
  ]).show,
  '24:59 and 29:55 left',
  'two running timers fit one line as their clocks, since the pills name them',
);
assert.deepEqual(
  describeAmounts([
    { name: 'Garlic', amountText: '6' },
    { name: 'Soy sauce', amountText: '¼ cup' },
  ]),
  {
    show: 'Garlic: 6; Soy sauce: ¼ cup',
    speak: 'Garlic, 6. Soy sauce, a quarter cup.',
  },
  'amounts are shown as written and said in words',
);
assert.deepEqual(
  describeAmounts([
    { name: 'Garlic', amountText: '4' },
    { name: 'Garlic', amountText: '½ tsp' },
  ]),
  {
    show: 'Garlic: 4, ½ tsp',
    speak: 'Garlic, 4, plus a half teaspoon.',
  },
  'a name on two lines is said once with both amounts',
);
assert.deepEqual(
  describeAmounts([
    { name: 'Garlic', amountText: '4', groupLabel: 'For the chicken' },
    { name: 'Garlic', amountText: '2', groupLabel: 'For the sauce' },
  ]),
  {
    show: 'Garlic: 4 (For the chicken), 2 (For the sauce)',
    speak: 'Garlic, 4, For the chicken, plus 2, For the sauce.',
  },
  'an ingredient in two groups says which group each amount is for',
);

const timerSet = [
  {
    id: 'a',
    label: '30 min',
    status: 'running',
    remainingMs: 900_000,
    names: ['Marinate'],
  },
  {
    id: 'b',
    label: '10 min',
    status: 'running',
    remainingMs: 120_000,
    names: ['Pasta water'],
  },
  {
    id: 'c',
    label: '25 min',
    status: 'paused',
    remainingMs: 600_000,
    names: ['Simmer sauce'],
  },
  {
    id: 'd',
    label: '5 min',
    status: 'done',
    remainingMs: 0,
    names: ['Rest steak'],
  },
];
const resolve = (
  statuses: string[],
  target: Partial<CookTimerTarget>,
  focusedId: string | null = null,
  timers = timerSet,
) =>
  resolveVoiceTimers(timers, {
    statuses,
    target: { ...anyTimer, ...target },
    focusedId,
  });
const idOf = (resolution: ReturnType<typeof resolve>) =>
  resolution.kind === 'ONE' ? resolution.timer.id : resolution.kind;
assert.deepEqual(
  [
    idOf(resolve(['running'], {}, 'a')),
    idOf(resolve(['running'], {}, null)),
    idOf(resolve(['running'], {}, 'c')),
    idOf(resolve(['running'], { seconds: 1800 })),
    idOf(resolve(['paused'], {})),
    idOf(resolve(['running'], { seconds: 1500 })),
    idOf(resolve(['running'], { name: 'pasta' })),
    idOf(resolve(['running'], { name: 'sauce' })),
    idOf(resolve(['running', 'paused'], { name: 'sauce' })),
    idOf(resolve(['running'], { isAll: true })),
    idOf(resolve([], {})),
  ],
  ['a', 'ASK', 'ASK', 'a', 'c', 'NONE', 'b', 'ASK', 'c', 'ALL', 'NONE'],
  'a timer is found by what is said (length, name, all) or the one in front on screen, the only one that fits is taken, and with several that fit and nothing to tell them apart it asks instead of picking',
);
assert.deepEqual(
  [
    idOf(resolve(['running'], { seconds: 600 }, 'a')),
    idOf(
      resolve(['running', 'paused'], { seconds: 600 }, null, [
        ...timerSet,
        {
          id: 'e',
          label: '10 min',
          status: 'running',
          remainingMs: 300_000,
          names: ['Boil eggs'],
        },
      ]),
    ),
  ],
  ['b', 'ASK'],
  'a said length that fits two timers asks, and one in focus is no reason to skip the question when the person named something',
);
assert.deepEqual(
  [
    pickTimersToTell(timerSet, 'a').map((timer) => timer.id),
    pickTimersToTell(timerSet, 'c').map((timer) => timer.id),
    pickTimersToTell(timerSet, null).map((timer) => timer.id),
    pickTimersToTell(timerSet.slice(0, 1), null).map((timer) => timer.id),
    pickTimersToTell([], null),
  ],
  [['a', 'b'], ['c', 'b'], ['d', 'b'], ['a'], []],
  'time left tells the timer in focus (else a finished one, else the soonest), then the soonest other running one',
);

const rangSet = [
  {
    id: 'late',
    label: '30 min',
    status: 'done',
    remainingMs: 0,
    endedAt: 2_000,
    names: ['Rice'],
  },
  {
    id: 'run',
    label: '5 min',
    status: 'running',
    remainingMs: 60_000,
    names: ['Eggs'],
  },
  {
    id: 'early',
    label: '10 min',
    status: 'done',
    remainingMs: 0,
    endedAt: 1_000,
    names: ['Pasta'],
  },
];
assert.deepEqual(
  [
    idOf(resolve(['done'], {}, null, rangSet)),
    idOf(resolve(['done'], {}, 'late', rangSet)),
    idOf(resolve(['done'], { seconds: 1800 }, null, rangSet)),
    pickTimersToTell(rangSet, null).map((timer) => timer.id),
  ],
  ['early', 'late', 'late', ['early', 'run']],
  'with two Time’s ups listed latest first, stop and time left take the one in focus, else the one that rang first, unless another is named',
);

const timerContext: CookVoiceContext = {
  ...plate,
  timers: [
    { id: 't1', names: ['Pasta water'], label: '10 min' },
    { id: 't2', names: ['Rice'], label: '15 min' },
    { id: 't3', names: ['Boil eggs'], label: '10 min' },
  ],
};
assert.equal(
  parse('add a minute'),
  null,
  'with no timer in the session, adding time is not a command',
);
const parseWithTimers = (text: string, context = timerContext) =>
  parse(text, context);
const target = (part: Partial<CookTimerTarget>): CookTimerTarget => ({
  ...anyTimer,
  ...part,
});

[
  ['set a timer for ten minutes for the pasta', 600, 'pasta'],
  ['set a pasta timer for 10 minutes', 600, 'pasta'],
  ['start a 10 minute timer for the rice', 600, 'rice'],
  ['set a timer for the pasta', null, 'pasta'],
  ['start a timer called garlic bread for five minutes', 300, 'garlic bread'],
].forEach(([phrase, seconds, name]) =>
  assert.deepEqual(
    parseWithTimers(phrase as string),
    { kind: 'START_TIMER', seconds, name },
    `a new timer takes the length and the name said with it: "${phrase}"`,
  ),
);
assert.deepEqual(
  parseWithTimers('set a timer'),
  { kind: 'START_TIMER', seconds: null, name: null },
  'a timer with no length or name is still a start, and the screen asks how long',
);

[
  ['pause the pasta timer', 'PAUSE_TIMER'],
  ['pause the pasta', 'PAUSE_TIMER'],
  ['resume the rice timer', 'RESUME_TIMER'],
].forEach(([phrase, kind]) =>
  assert.deepEqual(
    parseWithTimers(phrase),
    {
      kind,
      target: target({ name: phrase.includes('pasta') ? 'pasta' : 'rice' }),
    },
    `a name said with a timer verb picks the timer called that: "${phrase}"`,
  ),
);
assert.deepEqual(
  parseWithTimers('stop the rice'),
  { kind: 'STOP_TIMER', target: target({ name: 'rice' }), scope: 'ANY' },
  'a name that is a timer needs no "timer" after it',
);
['pause all timers', 'pause the timers', 'pause all the timers'].forEach(
  (phrase) =>
    assert.deepEqual(
      parseWithTimers(phrase),
      { kind: 'PAUSE_TIMER', target: target({ isAll: true }) },
      `all pauses every timer: "${phrase}"`,
    ),
);
assert.deepEqual(
  [parseWithTimers('cancel all timers'), parseWithTimers('dismiss all')],
  [
    { kind: 'STOP_TIMER', target: target({ isAll: true }), scope: 'ANY' },
    { kind: 'STOP_TIMER', target: target({ isAll: true }), scope: 'ANY' },
  ],
  'all stops every timer',
);

[
  ['add two minutes', 120, null],
  ['add a minute', 60, null],
  ['add 2 minutes to the pasta timer', 120, 'pasta'],
  ['extend the timer by five minutes', 300, null],
  ['give the rice timer 3 more minutes', 180, 'rice'],
  ['five more minutes', 300, null],
  ['another 5 minutes', 300, null],
  ['two more minutes on the rice', 120, 'rice'],
].forEach(([phrase, seconds, name]) =>
  assert.deepEqual(
    parseWithTimers(phrase as string),
    {
      kind: 'EXTEND_TIMER',
      seconds,
      target: target({ name: name as string | null }),
    },
    `time is added to the timer said, or the one in front: "${phrase}"`,
  ),
);

assert.deepEqual(
  [
    'how much time is left on the pasta',
    'how much time is left on the pasta timer',
    'how long on the rice',
  ].map((phrase) => parseWithTimers(phrase)),
  [
    { kind: 'TIME_LEFT', target: target({ name: 'pasta' }) },
    { kind: 'TIME_LEFT', target: target({ name: 'pasta' }) },
    { kind: 'TIME_LEFT', target: target({ name: 'rice' }) },
  ],
  'time left can be asked about one timer by name',
);
assert.deepEqual(
  [
    'what timers are running',
    'how much time is left on all the timers',
    'list the timers',
  ].map((phrase) => parseWithTimers(phrase)),
  Array.from({ length: 3 }, () => ({
    kind: 'TIME_LEFT',
    target: target({ isAll: true }),
  })),
  'what is going can be asked of every timer at once',
);
assert.deepEqual(
  ['timers', 'show the timers', 'open the timers'].map((phrase) =>
    parseWithTimers(phrase),
  ),
  Array.from({ length: 3 }, () => ({ kind: 'SHOW_TIMERS' })),
  'asking for the timers shows them',
);

[
  'stop it',
  'stop that',
  'stop the oven',
  'stop everything',
  'pause for effect',
  'turn off the oven',
  'add salt',
  'add two cups of rice',
  'add 2 minutes to the cooking time',
  'give me a minute',
  'bake for ten minutes',
  '10 minutes',
  'how long for the lasagna',
  'set a timer for 10 minutes and 5 minutes',
  'ten minutes',
  'the pasta',
  'the second one',
  'never mind',
].forEach((phrase) =>
  assert.equal(
    parseWithTimers(phrase),
    null,
    `kitchen talk about something that is not a timer is not a command, and a bare answer means nothing while no question waits: "${phrase}"`,
  ),
);
assert.equal(
  parse('pause the pasta'),
  null,
  'a name only counts as a timer when a timer has it',
);

const timerChoice: CookVoiceChoice = {
  kind: 'TIMER',
  timers: timerContext.timers,
};
const asked: CookVoiceContext = { ...timerContext, choice: timerChoice };
const pick = (ids: string[], isAll = false) => ({
  kind: 'TIMER_ANSWER',
  answer: { kind: 'PICK', ids, isAll },
});
assert.deepEqual(
  [
    'pasta',
    'the pasta timer',
    'the rice',
    'eggs',
    'the first one',
    'second',
    'the last one',
    '3',
    'the fifteen minute one',
    'one',
    'number one',
  ].map((phrase) => parse(phrase, asked)),
  [
    pick(['t1']),
    pick(['t1']),
    pick(['t2']),
    pick(['t3']),
    pick(['t1']),
    pick(['t2']),
    pick(['t3']),
    pick(['t3']),
    pick(['t2']),
    pick(['t1']),
    pick(['t1']),
  ],
  'while asked which timer, a name, a place in the list or a length picks it',
);
assert.deepEqual(
  ['both', 'all of them', 'every timer'].map((phrase) => parse(phrase, asked)),
  Array.from({ length: 3 }, () => pick(['t1', 't2', 't3'], true)),
  'all picks every timer that was offered',
);
assert.deepEqual(
  parse('ten minutes', asked),
  pick(['t1', 't3']),
  'a length two timers share picks both, and the screen asks again between them',
);
assert.deepEqual(
  [parse('never mind', asked), parse('banana', asked), parse('next', asked)],
  [
    { kind: 'TIMER_ANSWER', answer: { kind: 'NEVER_MIND' } },
    null,
    { kind: 'NEXT' },
  ],
  'never mind drops the question, anything else is not an answer, and a real command still runs',
);
const askedLength: CookVoiceContext = {
  ...timerContext,
  choice: { kind: 'LENGTH' },
};
assert.deepEqual(
  [
    'ten minutes',
    '10',
    'five',
    'an hour',
    'half an hour',
    '1 hour 30 minutes',
  ].map((phrase) => parse(phrase, askedLength)),
  [600, 600, 300, 3600, 1800, 5400].map((seconds) => ({
    kind: 'TIMER_ANSWER',
    answer: { kind: 'LENGTH', seconds },
  })),
  'while asked how long, a length (a bare number is minutes) answers',
);
assert.equal(
  parse('banana', askedLength),
  null,
  'something that is not a length is not an answer to how long',
);

assert.deepEqual(
  getTimerChoiceNames([
    { name: 'Timer', label: '10 min' },
    { name: 'Timer', label: '5 min' },
    { name: 'Rice', label: '15 min' },
  ]),
  ['Timer (10 min)', 'Timer (5 min)', 'Rice'],
  'two timers with one name are told apart by their length',
);
assert.deepEqual(
  [
    describeTimerQuestion(
      [
        { name: 'Pasta water', label: '10 min' },
        { name: 'Rice', label: '15 min' },
      ],
      'pause',
    ),
    describeTimerQuestion(
      ['A', 'B', 'C', 'D'].map((name) => ({ name, label: '1 min' })),
      'pause',
    ).show,
    describeTimerQuestion(
      ['A', 'B', 'C', 'D', 'E', 'F'].map((name) => ({ name, label: '1 min' })),
      'extend',
    ).show,
  ],
  [
    {
      show: 'Which timer to pause: Pasta water or Rice?',
      speak: 'Which timer should I pause? Pasta water or Rice?',
    },
    'Which timer to pause: A, B, C, or D?',
    'Which timer to extend: A, B, C, or 3 more?',
  ],
  'the question names up to four timers, then how many more',
);

assert.deepEqual(
  [
    resolve(['running'], { name: 'pasta wter' }),
    resolve(['running'], { name: 'chicken' }),
    resolve(['paused'], { name: 'chicken' }),
  ].map((resolution) => [
    resolution.kind,
    resolution.kind === 'GUESS' ? resolution.timer.id : null,
    resolution.kind === 'ASK' ? (resolution.missed ?? null) : null,
  ]),
  [
    ['GUESS', 'b', null],
    ['ASK', null, 'chicken'],
    ['GUESS', 'c', null],
  ],
  'a name nothing has is matched to a close one (a misspelling, a mishearing) and asked about; with no close one the timers are offered, or the only one is asked about',
);
assert.deepEqual(
  [
    describeTimerGuess('Checkers', 'chicken'),
    describeTimerQuestion([{ name: 'A', label: '1 min' }], 'pause', 'chicken')
      .show,
  ],
  [
    {
      show: 'No chicken timer. Did you mean Checkers?',
      speak: "I don't have a chicken timer. Did you mean Checkers?",
    },
    'No chicken timer. Which timer to pause: A?',
  ],
  'a guess and a miss are said plainly',
);
assert.deepEqual(
  [
    'rename the pasta timer to noodles',
    'rename the ten minute timer to rice',
    'call the pasta timer noodles',
    'name this timer soup',
    'rename it to soup',
    'rename the pasta to noodles',
  ].map((phrase) => parseWithTimers(phrase)),
  [
    {
      kind: 'RENAME_TIMER',
      target: target({ name: 'pasta' }),
      name: 'noodles',
    },
    { kind: 'RENAME_TIMER', target: target({ seconds: 600 }), name: 'rice' },
    {
      kind: 'RENAME_TIMER',
      target: target({ name: 'pasta' }),
      name: 'noodles',
    },
    { kind: 'RENAME_TIMER', target: target({}), name: 'soup' },
    { kind: 'RENAME_TIMER', target: target({}), name: 'soup' },
    {
      kind: 'RENAME_TIMER',
      target: target({ name: 'pasta' }),
      name: 'noodles',
    },
  ],
  'a timer is renamed by saying which one and the new name',
);
assert.equal(
  parseWithTimers('rename the oven to soup'),
  null,
  'renaming something that is not a timer is not a command',
);
assert.deepEqual(
  ['showtime', 'show time', 'show times', 'show timer', 'timer list'].map(
    (phrase) => parseWithTimers(phrase),
  ),
  Array.from({ length: 5 }, () => ({ kind: 'SHOW_TIMERS' })),
  'what a recognizer hears for "show timers" still shows them',
);
const guessed: CookVoiceContext = {
  ...timerContext,
  choice: { kind: 'TIMER', timers: [timerContext.timers[0]], isConfirm: true },
};
assert.deepEqual(
  ['yes', 'yeah', 'that one'].map((phrase) => parse(phrase, guessed)),
  Array.from({ length: 3 }, () => pick(['t1'])),
  'yes confirms the guessed timer',
);
assert.deepEqual(
  [parse('no', guessed), parse('yes', asked)],
  [{ kind: 'TIMER_ANSWER', answer: { kind: 'NEVER_MIND' } }, null],
  'no drops a guess, and yes means nothing when a timer is asked for by name',
);

expectKind(
  [
    'read the tips',
    'read tips',
    'Read me the tips.',
    'repeat the tip',
    'any tips',
    'what are the tips',
    'okay Pepper read the tips please',
  ],
  { kind: 'READ_TIPS' },
  'tips are read when asked for, in the words people use to repeat a thing',
);
expectKind(
  [
    'read the notes',
    'read my notes',
    'repeat my note',
    'what did I note',
    'any notes',
  ],
  { kind: 'READ_NOTES' },
  'notes are read when asked for',
);
expectKind(
  [
    'read the changes',
    'repeat the changes',
    'repeat my changes',
    'repeat the planned changes',
    'any changes',
  ],
  { kind: 'READ_CHANGES' },
  'planned changes are read on their own, apart from the notes',
);
expectKind(
  [
    'repeat the instructions',
    'read the instructions',
    'repeat instructions',
    'say the instructions again',
  ],
  { kind: 'REPEAT' },
  'the step itself is asked for again as its instructions',
);
assert.deepEqual(
  [parse('tip'), parse('note'), parse('tips for chicken'), parse('add salt')],
  [null, null, null, null],
  'a word the kitchen says on its own is not a command',
);
assert.deepEqual(
  parse(['repeat', 'repeat the tip']),
  { kind: 'REPEAT' },
  'plain repeat still reads the step',
);
assert.deepEqual(
  [
    'add a tip',
    'new tip',
    'I have a tip',
    'Add a note',
    'make a note',
    'add a change',
    'suggest a change',
  ].map((phrase) => parse(phrase)),
  [
    { kind: 'ADD_ENTRY', entryKind: 'TIP' },
    { kind: 'ADD_ENTRY', entryKind: 'TIP' },
    { kind: 'ADD_ENTRY', entryKind: 'TIP' },
    { kind: 'ADD_ENTRY', entryKind: 'NOTE' },
    { kind: 'ADD_ENTRY', entryKind: 'NOTE' },
    { kind: 'ADD_ENTRY', entryKind: 'CHANGE' },
    { kind: 'ADD_ENTRY', entryKind: 'CHANGE' },
  ],
  'a tip, a note or a change is started by saying so',
);
assert.deepEqual(
  [
    'show me the tips',
    'Show the tips.',
    'show my tips',
    'open the tips',
    'show me my notes',
    'show notes',
    'show the changes',
    'show me the planned changes',
    'okay Pepper show me the tips please',
  ].map((phrase) => parse(phrase)),
  [
    { kind: 'SHOW_ENTRIES', entryKind: 'TIP' },
    { kind: 'SHOW_ENTRIES', entryKind: 'TIP' },
    { kind: 'SHOW_ENTRIES', entryKind: 'TIP' },
    { kind: 'SHOW_ENTRIES', entryKind: 'TIP' },
    { kind: 'SHOW_ENTRIES', entryKind: 'NOTE' },
    { kind: 'SHOW_ENTRIES', entryKind: 'NOTE' },
    { kind: 'SHOW_ENTRIES', entryKind: 'CHANGE' },
    { kind: 'SHOW_ENTRIES', entryKind: 'CHANGE' },
    { kind: 'SHOW_ENTRIES', entryKind: 'TIP' },
  ],
  'tips, notes and changes are put on screen by asking to see them',
);
expectKind(
  [
    'ingredients for this step',
    'show me the ingredients for this step',
    'what do I need for this step',
  ],
  { kind: 'SHOW_STEP_AMOUNTS' },
  'what a step uses is shown by asking for the ingredients for this step, apart from the whole list',
);
expectKind(
  [
    'note from last time',
    'show the note from last time',
    'what did I note last time',
  ],
  { kind: 'SHOW_LAST_NOTE' },
  'the note the first step leads with is shown by asking for last time',
);
expectKind(
  [
    'close the note',
    'close the tips',
    'close my notes',
    'hide the changes',
    'close that',
    'close it',
    'hide that',
  ],
  { kind: 'CLOSE_ENTRIES' },
  'what is open above the step is closed by saying so',
);
assert.deepEqual(
  [
    parse('close'),
    parse('show'),
    parse('show me the tip of the iceberg'),
    parse('close the oven'),
  ],
  [null, null, null, null],
  'a bare close or show, or a sentence that only starts like one, is not a command',
);
expectKind(
  ['undo that', 'scratch that', 'delete that note'],
  { kind: 'UNDO_ENTRY' },
  'what was just dictated can be taken back',
);

assert.deepEqual(
  ['constructor', 'toString', 'hasOwnProperty', '__proto__'].map((word) =>
    parse(word),
  ),
  [null, null, null, null],
  'a word that names an object property is not a command',
);

const dictating: CookVoiceContext = {
  ...plate,
  choice: { kind: 'DICTATE', entryKind: 'TIP' },
};
assert.deepEqual(
  parse("Don't crowd the pan or it will steam", dictating),
  { kind: 'DICTATION', text: "Don't crowd the pan or it will steam" },
  'while a tip is being dictated, what is said is the tip',
);
assert.deepEqual(
  parse('keep the pan hot', dictating),
  { kind: 'DICTATION', text: 'Keep the pan hot' },
  'a dictated entry starts with a capital letter',
);
assert.deepEqual(
  parse('next', dictating),
  { kind: 'DICTATION', text: 'Next' },
  'and even a command word is the words, so a tip never moves the step',
);
assert.deepEqual(
  ['never mind', 'cancel', 'forget it'].map((phrase) =>
    parse(phrase, dictating),
  ),
  Array.from({ length: 3 }, () => ({
    kind: 'TIMER_ANSWER',
    answer: { kind: 'NEVER_MIND' },
  })),
  'a way out is still a way out',
);
assert.deepEqual(
  parse('turn off voice', dictating),
  { kind: 'STOP_LISTENING' },
  'and so is turning the mic off',
);
assert.equal(parse('   ', dictating), null, 'silence is not a tip');
{
  const long = parse(`${'tender '.repeat(120)}end`, dictating);
  assert.equal(long?.kind, 'DICTATION', 'a long tip is kept, not dropped');
  assert.equal(
    long?.kind === 'DICTATION' &&
      long.text.length <= 400 &&
      !long.text.endsWith(' '),
    true,
    'but cut to the cap at a word',
  );
}
assert.deepEqual(
  parse('read the tips', { ...plate, choice: { kind: 'LENGTH' } }),
  { kind: 'READ_TIPS' },
  'a timer question does not stop tips being read',
);

const queue: CookReadingQueue = {
  key: 'adobo:0',
  next: 0,
  opened: null,
  segments: [
    { view: 'TIP', text: 'Tip: pat it dry.' },
    { view: 'CHANGE', text: 'A change you planned: more garlic.' },
  ],
};
const on = { stepKey: 'adobo:0', isOn: true, openView: null } as const;
const first = stepCookReading(queue, on);
assert.deepEqual(
  first.kind === 'SAY' && [
    first.segment.view,
    first.isFirst,
    first.queue.opened,
    first.queue.next,
  ],
  ['TIP', true, 'TIP', 1],
  'the reading after a step starts with the first view and says it opened it',
);
const second =
  first.kind === 'SAY'
    ? stepCookReading(first.queue, { ...on, openView: 'TIP' })
    : first;
assert.deepEqual(
  second.kind === 'SAY' && [second.segment.view, second.isFirst],
  ['CHANGE', false],
  'then the next view, without the lead-in',
);
const last =
  second.kind === 'SAY'
    ? stepCookReading(second.queue, { ...on, openView: 'CHANGE' })
    : second;
assert.deepEqual(
  last,
  { kind: 'FINISH', close: 'CHANGE' },
  'the end takes down the view the reading opened',
);
assert.deepEqual(
  second.kind === 'SAY' &&
    stepCookReading(second.queue, { ...on, openView: 'AMOUNTS' as never }),
  { kind: 'STOP' },
  'a view the person opened in the meantime stops the reading and is left alone',
);
assert.deepEqual(
  first.kind === 'SAY' &&
    stepCookReading(first.queue, { ...on, openView: null }),
  { kind: 'STOP' },
  'closing the view stops the reading, so the next one never reopens',
);
assert.deepEqual(
  [
    stepCookReading(queue, { ...on, isOn: false }),
    stepCookReading(queue, { ...on, stepKey: 'adobo:1' }),
  ],
  [{ kind: 'STOP' }, { kind: 'STOP' }],
  'turning the setting off or moving to another step stops it',
);
assert.deepEqual(
  stepCookReading({ ...queue, segments: [] }, on),
  { kind: 'FINISH', close: null },
  'a step with nothing written ends without taking anything down',
);

const asking = (extra: Partial<SpokenQuestion>): SpokenQuestion => ({
  shape: 'pickOne',
  options: [],
  noneOptionId: null,
  allowsSomethingElse: false,
  number: null,
  dateMode: null,
  ...extra,
});
const gear = [
  { id: 'o1', label: 'Snow chains', detail: null },
  { id: 'o2', label: 'Sunscreen', detail: null },
  { id: 'o3', label: 'Board games', detail: null },
  { id: 'none', label: 'None of these', detail: null, isClosing: true },
];
const several = asking({
  shape: 'pickSeveral',
  options: gear,
  noneOptionId: 'none',
});
const readIds = (question: SpokenQuestion, text: string) => {
  const read = readSpokenAnswer(question, text);
  return read?.kind === 'answer' && read.value.shape === 'pickSeveral'
    ? read.value.optionIds
    : read;
};
const readNumberOf = (question: SpokenQuestion, text: string) => {
  const read = readSpokenAnswer(question, text);
  return read?.kind === 'answer' && read.value.shape === 'number'
    ? read.value.value
    : read;
};

assert.deepEqual(readSpokenAnswer(several, 'skip'), { kind: 'skip' }, 'skip');
assert.deepEqual(
  readSpokenAnswer(asking({ shape: 'number' }), 'Skip it.'),
  { kind: 'skip' },
  'skip works for every shape',
);
(
  [
    ['yes', 'yes'],
    ['Yeah', 'yes'],
    ['sure', 'yes'],
    ['no', 'no'],
    ['Nope.', 'no'],
  ] as const
).forEach(([said, optionId]) =>
  assert.deepEqual(
    readSpokenAnswer(asking({ shape: 'yesNo' }), said),
    {
      kind: 'answer',
      value: { shape: 'yesNo', optionId, otherText: null },
    },
    `"${said}" is ${optionId}`,
  ),
);
assert.equal(
  readSpokenAnswer(asking({ shape: 'yesNo' }), 'maybe tomorrow'),
  null,
  'a yes or no question does not guess',
);
assert.deepEqual(
  readIds(several, 'the first two'),
  ['o1', 'o2'],
  'the first two',
);
assert.deepEqual(
  readIds(several, 'the last two'),
  ['o2', 'o3'],
  'the last two',
);
assert.deepEqual(
  readIds(several, 'all of them'),
  ['o1', 'o2', 'o3'],
  'all of them',
);
assert.deepEqual(
  readIds(several, 'the first and the third'),
  ['o1', 'o3'],
  'two ordinals',
);
assert.deepEqual(
  readIds(several, 'snow chains and sunscreen'),
  ['o1', 'o2'],
  'two labels joined by and',
);
assert.deepEqual(
  readIds(several, 'sunscreen, board games'),
  ['o2', 'o3'],
  'labels joined by a comma',
);
assert.deepEqual(readIds(several, 'none of these'), ['none'], 'none of these');
assert.deepEqual(readIds(several, 'none'), ['none'], 'none');
assert.equal(
  readIds(several, 'the fifth one'),
  null,
  'an ordinal past the list is not placed',
);
assert.equal(
  readIds(several, 'hot cocoa'),
  null,
  'a label that is not an option is not placed',
);
const pair = asking({
  shape: 'pickSeveral',
  options: gear.slice(0, 2).concat(gear[3]),
  noneOptionId: 'none',
});
assert.deepEqual(readIds(pair, 'both'), ['o1', 'o2'], 'both of two');
assert.equal(readIds(several, 'both'), null, 'both of three is not placed');

const one = asking({ options: gear, noneOptionId: 'none' });
const readOne = (question: SpokenQuestion, text: string) => {
  const read = readSpokenAnswer(question, text);
  return read?.kind === 'answer' && read.value.shape === 'pickOne'
    ? [read.value.optionId, read.value.otherText]
    : read;
};
assert.deepEqual(
  readOne(one, 'the second one'),
  ['o2', null],
  'the second one',
);
assert.deepEqual(readOne(one, 'the last one'), ['o3', null], 'the last one');
assert.deepEqual(
  readOne(one, 'Board games please'),
  ['o3', null],
  'a label with please',
);
assert.deepEqual(
  readOne(one, 'snow'),
  ['o1', null],
  'a word only one label has',
);
assert.deepEqual(
  readOne(one, 'none of these'),
  ['none', null],
  'none picks the none option',
);
assert.equal(
  readOne(one, 'the first two'),
  null,
  'two picks are not one answer',
);
assert.equal(
  readOne(one, 'something else: a tent'),
  null,
  'something else is only heard where the question allows it',
);
assert.deepEqual(
  readOne({ ...one, allowsSomethingElse: true }, 'Something else: a tent'),
  ['other', 'a tent'],
  'something else carries the words after it',
);
const people = asking({
  shape: 'pickRecord',
  options: [
    { id: 'w1', label: 'Sam Rivera', detail: 'Work friend' },
    { id: 'w2', label: 'Sam Patel', detail: 'Neighbor' },
    { id: 'new', label: 'Someone new', detail: null, isClosing: true },
  ],
});
assert.deepEqual(
  readSpokenAnswer(people, 'Patel'),
  { kind: 'answer', value: { shape: 'pickRecord', optionId: 'w2' } },
  'a record by what only it has',
);
assert.equal(
  readSpokenAnswer(people, 'Sam'),
  null,
  'a name two share is not placed',
);
assert.deepEqual(
  readSpokenAnswer(people, 'the first one'),
  { kind: 'answer', value: { shape: 'pickRecord', optionId: 'w1' } },
  'a record by place, not counting the closing option',
);

const count = asking({
  shape: 'number',
  number: { min: 1, max: 30, isMoney: false },
});
assert.equal(readNumberOf(count, 'four'), 4, 'a number word');
assert.equal(readNumberOf(count, 'twenty five'), 25, 'two number words');
assert.equal(
  readNumberOf(count, 'twenty-five nights'),
  25,
  'a hyphen and a unit',
);
assert.equal(readNumberOf(count, 'two and a half'), 2.5, 'and a half');
assert.equal(readNumberOf(count, 'three point five'), 3.5, 'point five');
assert.equal(readNumberOf(count, '7 nights'), 7, 'digits with a unit');
assert.equal(readNumberOf(count, 'forty'), null, 'out of range is not placed');
assert.equal(
  readNumberOf(count, 'zero'),
  null,
  'below the range is not placed',
);
assert.equal(readNumberOf(count, 'a few'), null, 'no number is not placed');
assert.equal(readNumberOf(count, '4'), 4, 'bare digits');
assert.equal(readNumberOf(count, 'four nights'), 4, 'a number word and a unit');
assert.equal(
  readNumberOf(count, 'I think we need 4 of them'),
  null,
  'a number inside a sentence is not an answer',
);
assert.equal(
  readNumberOf(count, 'remind me at 5 to call Dana'),
  null,
  'a number in another request is not placed',
);
assert.equal(
  readNumberOf(count, 'two fifty'),
  null,
  'spoken hundreds are refused, not misread as 52',
);
const money = asking({
  shape: 'number',
  number: { min: 0, max: 1_000_000, isMoney: true },
});
assert.equal(
  readNumberOf(money, 'forty dollars'),
  4000,
  'dollars in words are cents',
);
assert.equal(
  readNumberOf(money, 'forty dollars and fifty cents'),
  4050,
  'dollars and cents',
);
assert.equal(readNumberOf(money, '$12.50'), 1250, 'a typed amount');
assert.equal(readNumberOf(money, '$20'), 2000, 'a dollar sign');
assert.equal(readNumberOf(money, 'twenty dollars'), 2000, 'twenty dollars');
assert.equal(
  readNumberOf(money, 'I paid about 20 dollars for the taxi'),
  null,
  'an amount inside a sentence is not placed',
);
assert.equal(
  readNumberOf(money, 'a hundred dollars'),
  10000,
  'a hundred dollars',
);

const day = asking({ shape: 'dateTime', dateMode: 'dateTime' });
const readDate = (text: string) =>
  text === 'friday at three'
    ? { date: Date.UTC(2026, 10, 13), time: '15:00' }
    : text === 'friday'
      ? { date: Date.UTC(2026, 10, 13), time: null }
      : null;
assert.deepEqual(
  readSpokenAnswer(day, 'friday at three', { readDate }),
  {
    kind: 'answer',
    value: { shape: 'dateTime', date: Date.UTC(2026, 10, 13), time: '15:00' },
  },
  "a day and a time through the caller's reader",
);
assert.equal(
  readSpokenAnswer(day, 'friday', { readDate }),
  null,
  'a day with no time is not enough where both are asked',
);
assert.deepEqual(
  readSpokenAnswer(asking({ shape: 'dateTime', dateMode: 'date' }), 'friday', {
    readDate,
  }),
  {
    kind: 'answer',
    value: { shape: 'dateTime', date: Date.UTC(2026, 10, 13), time: null },
  },
  'a day alone where only a day is asked',
);
assert.equal(
  readSpokenAnswer(day, 'friday at three'),
  null,
  'no date reader places nothing',
);

assert.deepEqual(
  readSpokenAnswer(asking({ shape: 'freeText' }), '  Bring the red tent  '),
  { kind: 'answer', value: { shape: 'freeText', text: 'Bring the red tent' } },
  'a few words are taken as said',
);
assert.equal(
  (
    readSpokenAnswer(asking({ shape: 'freeText' }), 'x'.repeat(600)) as {
      value: { text: string };
    }
  ).value.text.length,
  500,
  'a few words stop at 500 characters',
);
assert.equal(
  readSpokenAnswer(several, '   '),
  null,
  'silence is not an answer',
);

// Servings by voice, including the numbers a recognizer mishears.
const servingsTo = (servings: number): CookCommand => ({
  kind: 'SET_SERVINGS',
  change: { kind: 'TO', servings },
});
const servingsBy = (delta: number): CookCommand => ({
  kind: 'SET_SERVINGS',
  change: { kind: 'BY', delta },
});
const servingsTimes = (factor: number): CookCommand => ({
  kind: 'SET_SERVINGS',
  change: { kind: 'TIMES', factor },
});
expectKind(
  [
    'make six servings',
    'make 6 servings',
    'make sick servings',
    'sick servings',
    'sex servings',
    'six portions',
    'set servings to 6',
    'set the servings to sick',
    'change the serving size to six',
    'servings 6',
    'serves six',
    'make it for six',
    'make it for sick',
    'make it for 6 people',
    'scale to 6',
    'scale it up to six',
    'make it for six people',
    'enough for six people',
    'make enough for six',
    'i need six servings',
    'id like 6 servings',
    'make it serve six',
    'it should feed six people',
    'okay pepper make six servings please',
  ],
  servingsTo(6),
  'six servings',
);
expectKind(
  [
    'make four servings',
    'change servings to for',
    'make for servings',
    'make it for four',
  ],
  servingsTo(4),
  'four servings, heard as "for"',
);
expectKind(
  ['servings ate', 'make eight servings'],
  servingsTo(8),
  'eight servings, heard as "ate"',
);
expectKind(
  ['make to servings', 'a couple of servings', 'two servings'],
  servingsTo(2),
  'two servings',
);
expectKind(
  ['make two and a half servings', 'make it for two and a half'],
  servingsTo(2.5),
  'a half on a count',
);
expectKind(
  ['make twenty four servings', 'make 24 servings'],
  servingsTo(24),
  'tens and ones',
);
expectKind(
  [
    'one serving',
    'make one serving',
    'make a serving',
    'i need one serving',
    'give me a serving',
  ],
  servingsTo(1),
  'one serving is a number, not one more',
);
expectKind(
  [
    'add a serving',
    'one more serving',
    'another serving',
    'an extra serving',
    'more servings',
    'increase the servings',
  ],
  servingsBy(1),
  'one more serving',
);
expectKind(
  [
    'two more servings',
    'to more servings',
    'add 2 servings',
    'increase servings by two',
    'two extra servings',
  ],
  servingsBy(2),
  'two more servings',
);
expectKind(
  [
    'one less serving',
    'fewer servings',
    'remove a serving',
    'take one serving off',
    'reduce the servings',
  ],
  servingsBy(-1),
  'one less serving',
);
expectKind(
  ['take away two servings', 'two fewer servings', 'reduce servings by 2'],
  servingsBy(-2),
  'two fewer servings',
);
expectKind(
  [
    'double the recipe',
    'make a double batch',
    'make it double',
    'make twice as much',
  ],
  servingsTimes(2),
  'double',
);
expectKind(
  [
    'halve the recipe',
    'half the recipe',
    'make it half',
    'cut the recipe in half',
  ],
  servingsTimes(0.5),
  'halve',
);
expectKind(['triple the recipe'], servingsTimes(3), 'triple');
expectKind(
  [
    'how many servings',
    'how many servings is this',
    'how many people does this serve',
    'how many is this for',
    'how many people is this for',
    'how much does it make',
    'servings',
  ],
  { kind: 'TELL_SERVINGS' },
  'asking the servings',
);
[
  'six',
  'sick',
  'cook for ten',
  'cook for 10 minutes',
  'make it for',
  'make dinner for my family',
  'serve it hot',
  'double check the oven',
  'a serving',
  'a plate',
  'another plate',
  'remove a plate',
  'four people',
  'for people',
  'to people',
  'make it for free',
  'make it for then',
  'make it to a',
  'servings for',
  'cook for six people',
  'double it',
  'halve it',
  'cut it in half',
  'go to servings',
  'add to servings',
  'add 0.5 servings',
].forEach((phrase) =>
  assert.equal(parse(phrase), null, `not a servings command: "${phrase}"`),
);
assert.deepEqual(
  parse('how much garlic'),
  { kind: 'AMOUNT', query: 'garlic', lineIds: ['garlic'] },
  'an amount stays an amount',
);

assert.equal(readHeardCount('sick'), 6, 'sick is six');
assert.equal(
  readHeardCount('for', 'all'),
  4,
  'for is four where only a number fits',
);
assert.equal(
  readHeardCount('for'),
  null,
  'an everyday word is no number by default',
);
assert.equal(readHeardCount('sick', 'none'), null, 'no sound-alikes asked');
assert.equal(readHeardCount('ate'), 8, 'ate is eight');
assert.equal(readHeardCount('twenty four'), 24, 'twenty four');
assert.equal(
  readHeardCount('twenty for'),
  null,
  'a sound-alike is a whole slot only',
);
assert.equal(readHeardCount('2.5'), 2.5, 'a decimal');
assert.equal(readHeardCount('chicken'), null, 'a word that is no number');

assert.equal(getSpokenServings(4, { kind: 'TO', servings: 6 }), 6, 'set to 6');
assert.equal(
  getSpokenServings(4, { kind: 'TO', servings: 2.4 }),
  2.5,
  'a number rounds to a half',
);
assert.equal(getSpokenServings(4, { kind: 'BY', delta: 2 }), 6, 'two more');
assert.equal(
  getSpokenServings(2, { kind: 'BY', delta: -3 }),
  -1,
  'three fewer than two is past the end, so it is refused, not clamped',
);
assert.equal(
  getSpokenServings(1, { kind: 'BY', delta: -1 }),
  0.5,
  'one less from one is a half, as the stepper does',
);
assert.equal(
  getSpokenServings(0.5, { kind: 'BY', delta: 1 }),
  1,
  'one more from a half is one',
);
assert.equal(
  getSpokenServings(2.5, { kind: 'BY', delta: 1 }),
  3,
  'a whole serving a step',
);
assert.equal(
  getSpokenServings(3, { kind: 'TIMES', factor: 0.5 }),
  1.5,
  'halve three',
);
assert.equal(
  getSpokenServings(4, { kind: 'TIMES', factor: 2 }),
  8,
  'double four',
);

const gather: CookVoiceContext = {
  ...plate,
  isGathering: true,
  lines: [
    { id: 'butter', names: ['Butter', 'unsalted butter'], isInStep: false },
    { id: 'peanut', names: ['Peanut butter'], isInStep: false },
    { id: 'flour', names: ['Flour'], isInStep: false },
    { id: 'garlic', names: ['Garlic'], isInStep: false },
  ],
};
const parseG = (text: string | string[], context = gather) =>
  parseCookCommand(text, context);
const got = (query: string | string[], isOut = true): CookCommand => ({
  kind: 'GOT_INGREDIENT',
  queries: Array.isArray(query) ? query : [query],
  isOut,
});
[
  ['got the butter', 'butter'],
  ["I've got the butter", 'butter'],
  ['I have the flour', 'flour'],
  ['got butter', 'butter'],
  ['tick butter', 'butter'],
  ['tick off the garlic', 'garlic'],
  ['check off garlic', 'garlic'],
  ["butter's out", 'butters'],
  ['the butter is out', 'butter'],
  ['I got the garlic', 'garlic'],
  ['we got the flour', 'flour'],
].forEach(([phrase, query]) =>
  assert.deepEqual(parseG(phrase), got(query), `tick: "${phrase}"`),
);
[
  ['untick the butter', 'butter'],
  ["I don't have the butter", 'butter'],
  ['no butter yet', 'butter'],
  ['put the butter back', 'butter'],
].forEach(([phrase, query]) =>
  assert.deepEqual(parseG(phrase), got(query, false), `untick: "${phrase}"`),
);
[
  'butter',
  'add butter',
  'the butter is melting',
  'melt the butter',
  'got',
  'the oven is out',
  'butter is out of date',
].forEach((phrase) =>
  assert.equal(
    parseG(phrase)?.kind === 'GOT_INGREDIENT',
    false,
    `not a tick: "${phrase}"`,
  ),
);
assert.equal(
  parse('got the butter'),
  null,
  'ticking is heard only while gathering',
);
assert.equal(
  parse('whats left'),
  null,
  'what is left is heard only while gathering',
);
assert.equal(
  parseG('got the butter', { ...gather, choice: { kind: 'LENGTH' } })?.kind ===
    'GOT_INGREDIENT',
  false,
  'no tick while a question waits',
);
['got everything', 'I have everything', 'tick all', 'tick everything'].forEach(
  (phrase) =>
    assert.deepEqual(
      parseG(phrase),
      { kind: 'TICK_ALL' },
      `tick all: "${phrase}"`,
    ),
);
[
  "what's left",
  'what do I still need',
  'what else do I need',
  'read the ingredients',
  "read what's left",
].forEach((phrase) =>
  assert.deepEqual(parseG(phrase), { kind: 'READ_LEFT' }, `left: "${phrase}"`),
);
assert.deepEqual(
  parseG('ingredients'),
  { kind: 'SHOW_INGREDIENTS' },
  'ingredients stays a command',
);
[
  'what do I measure with',
  'what tools do I need',
  'which measuring cups',
  'which spoons do I need',
  'read the tools',
  'measuring tools',
].forEach((phrase) =>
  assert.deepEqual(parse(phrase), { kind: 'READ_TOOLS' }, `tools: "${phrase}"`),
);
['start cooking', "let's cook", "let's start cooking"].forEach((phrase) =>
  assert.deepEqual(
    parse(phrase),
    { kind: 'START_COOKING' },
    `start anywhere: "${phrase}"`,
  ),
);
["let's start", "let's begin", "I'm ready", 'ready to cook'].forEach(
  (phrase) => {
    assert.deepEqual(
      parseG(phrase),
      { kind: 'START_COOKING' },
      `start while gathering: "${phrase}"`,
    );
    assert.equal(parse(phrase), null, `not a start off gather: "${phrase}"`);
  },
);
assert.equal(
  parse("let's cook the rice"),
  null,
  'cook the rice never starts cooking',
);
assert.equal(
  parse(['start cooking', 'start'])?.kind,
  'START_COOKING',
  'top guess wins',
);
assert.equal(
  parse(['black', "let's start cooking"]),
  null,
  'a lower guess is no move',
);
['all together', 'show them all together', 'combine them'].forEach((phrase) =>
  assert.deepEqual(
    parseG(phrase),
    { kind: 'SET_GATHER_LAYOUT', layout: 'ALL' },
    `layout all: "${phrase}"`,
  ),
);
['by part', 'by dish', 'separately', 'split them up'].forEach((phrase) =>
  assert.deepEqual(
    parseG(phrase),
    { kind: 'SET_GATHER_LAYOUT', layout: 'PARTS' },
    `layout parts: "${phrase}"`,
  ),
);

[
  ['got garlic and butter', ['garlic', 'butter']],
  ['tick the flour, garlic and butter', ['flour', 'garlic', 'butter']],
  ['got garlic and saffron', ['garlic', 'saffron']],
  ['untick garlic and flour', ['garlic', 'flour']],
].forEach(([phrase, queries]) =>
  assert.deepEqual(
    parseG(phrase as string),
    got(queries as string[], !(phrase as string).startsWith('untick')),
    `list: "${phrase}"`,
  ),
);
[
  'got a minute',
  'got my phone',
  'got ready',
  'got steps',
  'got timers',
  'i have a lot',
  'got two',
  'got the almond flour',
  'got saffron',
  'tick the saffron and thyme',
].forEach((phrase) =>
  assert.equal(parseG(phrase), null, `silent: "${phrase}"`),
);
[
  'untick everything',
  'untick all',
  'uncheck everything',
  'start over',
  'clear the ticks',
  'reset the list',
  'reset',
].forEach((phrase) => {
  assert.deepEqual(
    parseG(phrase),
    { kind: 'UNTICK_ALL' },
    `untick all: "${phrase}"`,
  );
  assert.equal(
    parse(phrase),
    null,
    `untick all only while gathering: "${phrase}"`,
  );
});
assert.deepEqual(
  parseG("let's cook"),
  { kind: 'START_COOKING' },
  "let's cook anywhere",
);
assert.deepEqual(
  parse('how many servings'),
  { kind: 'TELL_SERVINGS' },
  'servings question unchanged',
);

const gatherPlate: CookVoiceContext = {
  ...gather,
  recipes: [
    { id: 'adobo', title: 'Adobo chicken' },
    { id: 'rice', title: 'Rice' },
  ],
};
assert.deepEqual(
  parseG('make the rice six servings', gatherPlate),
  {
    kind: 'SET_SERVINGS',
    change: { kind: 'TO', servings: 6 },
    recipeId: 'rice',
  },
  'a dish named with the count',
);
assert.deepEqual(
  parseG('make six servings', gatherPlate),
  servingsTo(6),
  'no dish named',
);
const askedDish: CookVoiceContext = {
  ...gatherPlate,
  choice: {
    kind: 'DISH',
    dishes: [
      { id: 'adobo', title: 'Adobo chicken' },
      { id: 'rice', title: 'Rice' },
    ],
  },
};
assert.deepEqual(
  parseG('the rice', askedDish),
  { kind: 'DISH_ANSWER', recipeId: 'rice' },
  'dish by name',
);
assert.deepEqual(
  parseG('the first one', askedDish),
  { kind: 'DISH_ANSWER', recipeId: 'adobo' },
  'dish by place',
);
assert.deepEqual(
  parseG('never mind', askedDish),
  { kind: 'TIMER_ANSWER', answer: { kind: 'NEVER_MIND' } },
  'dish question can be dropped',
);

const item = (
  key: string,
  name: string,
  isOut: boolean,
  names: string[] = [name],
): GatherItem => ({
  key,
  name,
  names,
  isOut,
  isAnyOut: isOut,
  sources: [{ recipeId: 'r', lineId: key }],
});
const items = [
  item('butter', 'Butter', false),
  item('flour', 'Flour', false),
  item('garlic', 'Garlic', true),
];
const tick = planGatherTick(['butter'], items, true, false);
assert.deepEqual(
  [tick.ok, tick.speak],
  [true, 'Got butter. 1 left.'],
  'tick says what is left',
);
assert.deepEqual(
  tick.sources,
  [{ recipeId: 'r', lineId: 'butter' }],
  'tick reaches its lines',
);
assert.equal(
  planGatherTick(['flour'], [items[1], items[2]], true, false).speak,
  "That's everything. Say start cooking when you're ready.",
  'the last tick says so',
);
assert.equal(
  planGatherTick(['garlic'], items, true, false).speak,
  'Garlic is already ticked.',
  'already ticked',
);

const groupRow = (id: string, group: string | null) => ({
  id,
  name: id,
  note: null,
  amountText: '1 cup',
  isMeasured: true,
  group,
  measure: null,
  ingredientKey: id,
  isLiquid: false,
});
const chiliDish = {
  recipe: { id: 'chili', title: 'Chili and cornbread' },
  rows: [
    groupRow('beans', 'For the chili'),
    groupRow('cornmeal', 'For the cornbread'),
    groupRow('milk', 'For the cornbread'),
  ],
  gotOut: { milk: true } as Record<string, boolean>,
};
const groupTick = planGroupTick(
  'everything for the cornbread',
  [chiliDish],
  true,
);
assert.deepEqual(
  [groupTick.ok, groupTick.speak, groupTick.sources],
  [
    true,
    'Ticked everything for cornbread. 1 left.',
    [{ recipeId: 'chili', lineId: 'cornmeal' }],
  ],
  'a part ticks only its own untick lines',
);
assert.equal(
  planGroupTick(
    'the cornbread',
    [{ ...chiliDish, gotOut: { cornmeal: true, milk: true } }],
    true,
  ).speak,
  'Everything for cornbread is already ticked.',
  'a ticked part says so',
);
assert.equal(
  planGroupTick('dessert', [chiliDish], true).ok,
  false,
  'an unknown part is refused',
);
assert.equal(
  planGatherTick(['garlic'], items, false, false).speak,
  'Unticked garlic.',
  'untick',
);
assert.equal(
  planGatherTick(['milk'], items, true, false).speak,
  'No milk in this recipe.',
  'no match',
);
assert.equal(
  planGatherTick(['milk'], items, true, true).speak,
  'No milk on this plate.',
  'no match on a plate',
);
assert.equal(
  planGatherTick(['butter', 'flour'], items, true, false).speak,
  "That's everything. Say start cooking when you're ready.",
  'a list ticks each',
);
assert.equal(
  planGatherTick(
    ['butter', 'saffron'],
    [...items, item('o', 'Oil', false)],
    true,
    false,
  ).speak,
  'Got butter. 2 left. No saffron in this recipe.',
  'a list names only what is missing',
);
assert.equal(
  planGatherTick(['saffron', 'thyme'], items, true, false).ok,
  false,
  'a list of none is refused',
);
assert.equal(
  planGatherTick(
    ['butters'],
    [item('b', 'Butter', false, ['Butter'])],
    true,
    false,
  ).speak,
  "That's everything. Say start cooking when you're ready.",
  'a plural is the same ingredient',
);
assert.equal(
  planGatherTick(['buttr'], [item('b', 'Butter', false)], true, false).speak,
  'No buttr in this recipe. Did you mean butter?',
  'a near miss is offered',
);
const partly = { ...item('p', 'Sugar', false), isAnyOut: true };
assert.equal(
  planGatherTick(['sugar'], [partly], false, false).speak,
  'Unticked sugar.',
  'a partly ticked item unticks',
);
const two = [
  item('u', 'Unsalted butter', false),
  item('p', 'Peanut butter', false),
];
const which = planGatherTick(['butter'], two, true, false);
assert.deepEqual(
  [which.ok, which.speak],
  [false, 'Which one: unsalted butter or peanut butter?'],
  'several ingredients match',
);
assert.equal(
  planGatherTick(['butter'], [...two, item('b', 'Butter', false)], true, false)
    .ok,
  true,
  'an exact name wins',
);

const row = (
  id: string,
  name: string,
  amountText: string,
  group: string | null = null,
) => ({
  id,
  name,
  note: null,
  amountText,
  isMeasured: amountText !== '',
  group,
  measure: null,
  ingredientKey: name,
  isLiquid: false,
});
const sauceDish: GatherDish = {
  recipe: { id: 'r', title: 'Stir fry' },
  rows: [
    row('a', 'Soy sauce', '2 tbsp', 'Sauce'),
    row('b', 'Garlic', '3 cloves'),
    row('c', 'Salt', '½ tsp'),
  ],
  gotOut: { c: true },
};
assert.equal(
  describeGatherLeft([sauceDish], 'PARTS', null).speak,
  'Still to get: For sauce: Soy sauce, 2 tablespoons. Garlic, 3 cloves.',
  'by part names the part when there are several',
);
assert.equal(
  describeGatherLeft(
    [{ ...sauceDish, rows: [sauceDish.rows[1]] }],
    'PARTS',
    null,
  ).speak,
  'Still to get: Garlic, 3 cloves.',
  'one part is not named',
);
assert.equal(
  describeGatherLeft([sauceDish], 'ALL', null).speak,
  'Still to get: Soy sauce, 2 tablespoons. Garlic, 3 cloves.',
  'all together lists each ingredient once',
);
assert.equal(
  describeGatherLeft(
    [{ ...sauceDish, gotOut: { a: true, b: true, c: true } }],
    'ALL',
    null,
  ).speak,
  "You've got everything out.",
  'all ticked',
);
const many: GatherDish = {
  recipe: { id: 'r', title: 'Big' },
  rows: Array.from({ length: 11 }, (_, i) =>
    row(`x${i}`, `Thing ${i}`, '1 cup'),
  ),
  gotOut: {},
};
assert.match(
  describeGatherLeft([many], 'ALL', null).speak,
  /And 3 more\.$/,
  'long lists are cut',
);
assert.equal(
  describeGatherTools([]).speak,
  "Nothing to measure with: it's all counted.",
  'no tools',
);
const spoons = describeGatherTools(
  getGatherTools(
    [
      {
        ...row('s', 'Salt', '½ tsp'),
        measure: { amount: 0.5, unit: 'TSP', gramsPerMl: null },
      },
      {
        ...row('o', 'Oil', '1 tbsp'),
        measure: { amount: 1, unit: 'TBSP', gramsPerMl: null },
      },
    ],
    null,
  ),
);
assert.match(
  spoons.speak,
  /Measuring spoons: 1 tablespoon and half a teaspoon\./,
  'spoons read in words',
);

// Scrolling is heard on every view.
[
  ['scroll down', 'DOWN'],
  ['scroll down a bit', 'DOWN'],
  ['page down', 'DOWN'],
  ['please scroll down', 'DOWN'],
  ['scroll up', 'UP'],
  ['page up', 'UP'],
  ['scroll to the top', 'TOP'],
  ['go to the top', 'TOP'],
  ['top of the list', 'TOP'],
  ['scroll to the bottom', 'BOTTOM'],
  ['bottom of the list', 'BOTTOM'],
].forEach(([phrase, to]) => {
  [plate, gather, { ...plate, isStepView: true }].forEach((context) =>
    assert.deepEqual(
      parse(phrase, context),
      { kind: 'SCROLL', to },
      `scroll: "${phrase}"`,
    ),
  );
});
[
  'down',
  'up',
  'top',
  'bottom',
  'scroll',
  'go down',
  'the bottom of the pan',
].forEach((phrase) =>
  assert.equal(
    parse(phrase)?.kind === 'SCROLL',
    false,
    `not a scroll: "${phrase}"`,
  ),
);

// A step's added ticks.
const stepView: CookVoiceContext = {
  ...plate,
  isStepView: true,
  lines: [
    { id: 'flour', names: ['Flour', 'all-purpose flour'], isInStep: true },
    { id: 'butter', names: ['Butter'], isInStep: true },
    { id: 'eggs', names: ['Eggs'], isInStep: true },
    { id: 'sugar', names: ['Sugar'], isInStep: false },
  ],
};
const parseS = (text: string | string[], context = stepView) =>
  parseCookCommand(text, context);
const added = (queries: string[], isAdded = true): CookCommand => ({
  kind: 'MARK_ADDED',
  queries,
  isAdded,
});
[
  ['I added the flour', ['flour']],
  ['added the butter', ['butter']],
  ["I've added the butter", ['butter']],
  ["the butter's in", ['butter']],
  ['butter is in', ['butter']],
  ['I put the flour in', ['flour']],
  ['mark the eggs', ['eggs']],
  ['mark off the eggs', ['eggs']],
  ['tick off the sugar', ['sugar']],
  ['added flour and butter', ['flour', 'butter']],
].forEach(([phrase, queries]) =>
  assert.deepEqual(
    parseS(phrase as string),
    added(queries as string[]),
    `added: "${phrase}"`,
  ),
);
[
  ['unmark the flour', ['flour']],
  ["I didn't add the flour", ['flour']],
].forEach(([phrase, queries]) =>
  assert.deepEqual(
    parseS(phrase as string),
    added(queries as string[], false),
    `unadded: "${phrase}"`,
  ),
);
[
  'added everything',
  'all in',
  "it's all in",
  'mark everything',
  'tick off everything',
].forEach((phrase) =>
  assert.deepEqual(
    parseS(phrase),
    { kind: 'MARK_ALL_ADDED' },
    `all added: "${phrase}"`,
  ),
);
[
  'flour',
  'the butter',
  'added',
  'I added the oven',
  'the oven is in',
  'mark the oven',
  'I added the flour yesterday',
].forEach((phrase) =>
  assert.equal(
    parseS(phrase)?.kind === 'MARK_ADDED',
    false,
    `not an added tick: "${phrase}"`,
  ),
);
assert.equal(
  parse('I added the flour', plate),
  null,
  'added is heard only on a step view',
);
assert.equal(
  parseS('I added the flour', { ...stepView, choice: { kind: 'LENGTH' } })
    ?.kind === 'MARK_ADDED',
  false,
  'no added tick while a question waits',
);
assert.deepEqual(
  parseG('tick off the garlic'),
  got('garlic'),
  'gather keeps tick off as got out',
);
assert.deepEqual(
  parseG('tick off the garlic', { ...gather, isStepView: true }),
  got('garlic'),
  'gather wins over the step view',
);
assert.deepEqual(
  readAddedLines(['flour', 'sugar', 'truffle'], stepView.lines),
  { lineIds: ['flour'], outside: ['sugar', 'truffle'] },
  'only the step lines are marked; others are outside',
);
assert.equal(
  describeAdded({
    names: ['Flour'],
    already: [],
    outside: [],
    isAdded: true,
    left: 2,
  }),
  'Ticked the flour. 2 left.',
);
assert.equal(
  describeAdded({
    names: ['Butter'],
    already: [],
    outside: [],
    isAdded: true,
    left: 0,
  }),
  "That's everything for this step.",
);
assert.equal(
  describeAdded({
    names: [],
    already: [],
    outside: [{ name: 'flour', step: null }],
    isAdded: true,
    left: 3,
  }),
  "Flour isn't in this step.",
);
assert.equal(
  describeAdded({
    names: [],
    already: [],
    outside: [{ name: 'Salt', step: 6 }],
    isAdded: true,
    left: 3,
  }),
  'The salt is for step 6.',
);
assert.equal(
  describeAdded({
    names: ['Flour'],
    already: [],
    outside: [],
    isAdded: false,
    left: 3,
  }),
  'Unticked the flour. 3 left.',
);
assert.equal(
  describeAdded({
    names: [],
    already: ['Flour'],
    outside: [],
    isAdded: true,
    left: 3,
  }),
  "The flour's already ticked.",
);
assert.equal(
  describeAdded({
    names: [],
    already: ['Flour'],
    outside: [],
    isAdded: false,
    left: 3,
  }),
  "The flour's already unticked.",
);
const dillView: CookVoiceContext = {
  ...stepView,
  lines: [{ id: 'dill', names: ['Dill'], isInStep: true }],
};
['mark done', 'tick off done', 'put in ten minutes'].forEach((phrase) =>
  assert.equal(
    parseS(phrase, dillView)?.kind === 'MARK_ADDED',
    false,
    `not an added tick beside dill: "${phrase}"`,
  ),
);

// A step read aloud the way a person walks someone through a recipe.
const spoken = (
  number: number,
  count: number,
  text: string,
  section: { name: string; isStart: boolean } | null = null,
  dishTitle: string | null = null,
) => toSpokenStep({ number, count, text, section, dishTitle });
(
  [
    [
      spoken(1, 5, 'Preheat the oven to 350°F.', {
        name: 'Make the cornbread',
        isStart: true,
      }),
      "Let's start with the cornbread. Preheat the oven to 350°F.",
    ],
    [
      spoken(1, 5, 'Preheat the oven to 350°F.'),
      'To start, preheat the oven to 350°F.',
    ],
    [spoken(2, 5, 'Whisk the eggs.'), 'Next, whisk the eggs.'],
    [
      spoken(3, 5, 'Melt the butter.', {
        name: 'For the sauce',
        isStart: true,
      }),
      'Now for the sauce. Melt the butter.',
    ],
    [
      spoken(4, 5, 'Stir in the flour.', {
        name: 'For the sauce',
        isStart: false,
      }),
      'Next, stir in the flour.',
    ],
    [spoken(5, 5, 'Serve warm.'), 'And finally, serve warm.'],
    [
      spoken(3, 5, 'Bake for 20 minutes.', { name: 'Topping', isStart: true }),
      'Next up: Topping. Bake for 20 minutes.',
    ],
    [spoken(2, 5, 'Then add the milk.'), 'Then add the milk.'],
    [spoken(1, 1, 'Mix everything.'), 'Mix everything.'],
    [spoken(2, 4, 'Stir.', null, 'Cornbread'), 'Cornbread. Next, stir.'],
    [spoken(2, 4, 'IPA batter goes in.'), 'Next, IPA batter goes in.'],
  ] as const
).forEach(([actual, expected]) => assert.equal(actual, expected, expected));
assert.ok(
  !spoken(1, 5, 'Preheat.').includes('Step'),
  'a step read aloud never says its number out of the count',
);

console.log('pinchVoice: all checks passed');
