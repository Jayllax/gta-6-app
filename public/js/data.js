/* Exercises, plans and choices. Edit this file to change the content of the app. */

// Groups: [id, title, exercises]. Exercise: [id, name, bench position, steps, note]. Pictures are img/<id>-1.jpg and -2.jpg
export const G = [
  [
    'chest',
    'Chest',
    [
      [
        'flat-press',
        'Flat dumbbell press',
        'Bench flat',
        [
          'Lie down with feet on the floor, weights beside your chest.',
          'Push both weights up until your arms are straight.',
          'Lower slowly back to your chest.',
        ],
      ],
      [
        'incline-press',
        'Incline dumbbell press',
        'Bench at about 30°, lower than in the photo',
        ['Lean back with the weights beside your upper chest.', 'Push straight up.', 'Lower slowly.'],
      ],
      [
        'fly',
        'Dumbbell fly',
        'Bench flat, light weights',
        [
          'Start with arms up, palms facing each other.',
          'Open your arms wide, elbows slightly bent.',
          'Stop at chest height, then close them like a hug.',
        ],
      ],
      [
        'push-up',
        'Push-ups, feet on the bench',
        'Bench flat',
        [
          'Hands on the floor, toes on the bench.',
          'Keep your body in a straight line.',
          'Lower your chest to the floor, then push up.',
        ],
        'Too hard? Put your feet on the floor.',
      ],
    ],
  ],
  [
    'triceps',
    'Triceps',
    [
      [
        'lying-extension',
        'Lying triceps extension',
        'Bench flat',
        [
          'Lie down and hold the weights straight up.',
          'Bend only your elbows, lowering the weights beside your head.',
          'Straighten your arms again.',
        ],
      ],
      [
        'overhead-extension',
        'Overhead extension',
        'Bench upright',
        [
          'Hold one weight overhead with both hands.',
          'Lower it behind your head, elbows pointing up.',
          'Straighten your arms again.',
        ],
      ],
      [
        'close-press',
        'Close-grip dumbbell press',
        'Bench flat',
        [
          'Hold one weight in both hands, or two pressed together, above your chest.',
          'Lower to your chest, elbows close to your body.',
          'Push back up.',
        ],
      ],
    ],
  ],
  [
    'biceps',
    'Biceps',
    [
      [
        'incline-curl',
        'Incline curl',
        'Bench at about 60°',
        [
          'Lean back and let your arms hang straight down.',
          'Curl the weight up without swinging.',
          'Lower slowly, then switch arms.',
        ],
        'The photos show one arm, then the other. Both together works too.',
      ],
      [
        'hammer-curl',
        'Hammer curl',
        'Standing',
        [
          'Hold the weights at your sides, palms facing in.',
          'Curl up, keeping your palms facing each other.',
          'Lower slowly.',
        ],
      ],
      [
        'barbell-curl',
        'Barbell curl',
        'Standing',
        [
          'Hold the bar with palms facing forward.',
          'Keep your elbows still and curl to your chest.',
          'Lower slowly, without leaning back.',
        ],
      ],
      [
        'concentration-curl',
        'Concentration curl',
        'Bench flat, seated',
        [
          'Sit with your elbow against your inner thigh.',
          'Curl the weight towards your shoulder.',
          'Lower slowly. Finish the reps, then switch arms.',
        ],
      ],
    ],
  ],
  [
    'back',
    'Back and shoulders',
    [
      [
        'one-arm-row',
        'One-arm row',
        'Bench flat',
        [
          'Put one hand and one knee on the bench, back flat.',
          'Pull the weight up towards your hip.',
          'Lower until your arm is straight.',
        ],
      ],
      [
        'chest-row',
        'Chest-supported row',
        'Bench at about 30–45°',
        [
          'Lie face down with your chest on the backrest.',
          'Pull both weights up beside your ribs.',
          'Squeeze your shoulder blades, then lower.',
        ],
      ],
      [
        'shoulder-press',
        'Seated shoulder press',
        'Bench nearly upright',
        [
          'Hold the weights at shoulder height.',
          'Push up until your arms are straight.',
          'Lower slowly to your shoulders.',
        ],
      ],
      [
        'lateral-raise',
        'Lateral raise',
        'Standing, light weights',
        ['Hold the weights at your sides.', 'Lift your arms out to the sides, to shoulder height.', 'Lower slowly.'],
      ],
    ],
  ],
  [
    'legs',
    'Legs and core',
    [
      [
        'goblet-squat',
        'Goblet squat',
        'Standing',
        [
          'Hold one weight against your chest.',
          'Sit down between your knees, back straight.',
          'Push through your heels to stand.',
        ],
      ],
      [
        'split-squat',
        'Bulgarian split squat',
        'Bench flat, behind you',
        [
          'Put the top of your back foot on the bench.',
          'Lower straight down on your front leg.',
          'Push up through your front heel.',
        ],
        'Learn the balance without weights first.',
      ],
      [
        'sit-up',
        'Sit-ups',
        'Bench flat, feet under the rollers',
        ['Lie back with your feet hooked in.', 'Curl up towards your knees.', 'Lower slowly.'],
        'Shown on the floor. The movement is the same on your bench.',
      ],
    ],
  ],
];

// [exercise, sets, reps, note]
export const P = {
  p1: {
    name: 'Plan 1',
    sub: '2 days',
    lead: 'The simple one. Add a third day, such as a random workout, to reach level 3.',
    days: ['a', 'b'],
  },
  p2: {
    name: 'Plan 2',
    sub: '3 days',
    lead: 'More chest and arms, for example Monday, Wednesday and Friday.',
    days: ['c', 'd', 'e'],
  },
  r: {
    name: 'Random',
    sub: 'mix it up',
    lead: 'A balanced mix: two for chest, one for back, biceps and triceps, and one for legs, shoulders or core.',
    days: ['r'],
  },
};
export const D = {
  a: {
    plan: 'p1',
    name: 'Day A',
    title: 'Day A: full body',
    ex: [
      ['flat-press', 4, '8–12'],
      ['one-arm-row', 3, '8–12', 'per side'],
      ['goblet-squat', 3, '10–12'],
      ['incline-curl', 3, '10–12'],
      ['lying-extension', 3, '10–12'],
    ],
  },
  b: {
    plan: 'p1',
    name: 'Day B',
    title: 'Day B: full body',
    ex: [
      ['incline-press', 4, '8–12'],
      ['chest-row', 3, '8–12'],
      ['split-squat', 3, '8–10', 'per side'],
      ['hammer-curl', 3, '10–12'],
      ['overhead-extension', 3, '10–12'],
    ],
  },
  c: {
    plan: 'p2',
    name: 'Day 1',
    title: 'Day 1: chest and triceps',
    ex: [
      ['flat-press', 4, '6–10'],
      ['incline-press', 3, '8–12'],
      ['fly', 2, '12–15'],
      ['overhead-extension', 3, '10–12'],
    ],
  },
  d: {
    plan: 'p2',
    name: 'Day 2',
    title: 'Day 2: back, biceps and legs',
    ex: [
      ['one-arm-row', 4, '8–12', 'per side'],
      ['goblet-squat', 3, '10–12'],
      ['barbell-curl', 3, '8–12'],
      ['hammer-curl', 2, '10–12'],
      ['sit-up', 3, '10–15'],
    ],
  },
  e: {
    plan: 'p2',
    name: 'Day 3',
    title: 'Day 3: chest, shoulders and arms',
    ex: [
      ['incline-press', 3, '8–12'],
      ['push-up', 3, 'as many as you can', 'stop 1–2 before your limit'],
      ['chest-row', 3, '10–12'],
      ['lateral-raise', 3, '12–15'],
      ['incline-curl', 3, '10–12'],
      ['lying-extension', 3, '10–12'],
    ],
  },
  r: { plan: 'r', name: 'Random', title: 'Random workout', ex: [] },
};

export const BIG = [
    'flat-press',
    'incline-press',
    'close-press',
    'push-up',
    'one-arm-row',
    'chest-row',
    'shoulder-press',
    'goblet-squat',
    'split-squat',
  ],
  NOKG = ['push-up', 'sit-up'];
/* Random workout: one pick per slot, in this order */
export const SLOTS = [
  ['flat-press', 'incline-press'],
  ['one-arm-row', 'chest-row'],
  ['flat-press', 'incline-press', 'fly', 'push-up'],
  ['goblet-squat', 'split-squat', 'shoulder-press', 'lateral-raise', 'sit-up'],
  ['incline-curl', 'hammer-curl', 'barbell-curl', 'concentration-curl'],
  ['lying-extension', 'overhead-extension', 'close-press'],
];
export const REPS = {
    'flat-press': '8–12',
    'incline-press': '8–12',
    'one-arm-row': '8–12',
    'chest-row': '8–12',
    'split-squat': '8–10',
    'shoulder-press': '8–12',
    'close-press': '8–12',
    fly: '12–15',
    'lateral-raise': '12–15',
    'sit-up': '10–15',
    'push-up': 'as many as you can',
  },
  NOTE = {
    'one-arm-row': 'per side',
    'split-squat': 'per side',
    'concentration-curl': 'per arm',
    'push-up': 'stop 1–2 before your limit',
  };
export const mk = (k) => [k, 3, REPS[k] || '10–12', NOTE[k] || ''];
/* The weights everyone starts with. Each person can change theirs under Settings.
   plates: [kg, how many you own]. max: how many plates fit on each side. */
export const GEAR = {
  kind: 'plates',
  plates: [
    [2, 4],
    [1.5, 4],
    [1.25, 4],
  ],
  max: 3,
};
/* Exercises done with one dumbbell or the bar, so half of the plates can go on each side */
export const ONE = [
  'one-arm-row',
  'goblet-squat',
  'overhead-extension',
  'close-press',
  'concentration-curl',
  'barbell-curl',
];
/* First weight to try, in kg: a light one for new people, and the owner's own */
export const LIGHT = {
  'flat-press': 3,
  'incline-press': 3,
  fly: 2,
  'lying-extension': 2,
  'overhead-extension': 3,
  'close-press': 3,
  'incline-curl': 2,
  'hammer-curl': 3,
  'barbell-curl': 5,
  'concentration-curl': 2.5,
  'one-arm-row': 4,
  'chest-row': 3,
  'shoulder-press': 2.5,
  'lateral-raise': 1.5,
  'goblet-squat': 4,
  'split-squat': 2,
};
export const OWNER_FIRST = {
  'flat-press': 9.5,
  'incline-press': 7,
  fly: 4,
  'lying-extension': 4,
  'overhead-extension': 5.5,
  'close-press': 7,
  'incline-curl': 6.5,
  'hammer-curl': 6.5,
  'barbell-curl': 9,
  'concentration-curl': 5.5,
  'one-arm-row': 9.5,
  'chest-row': 7,
  'shoulder-press': 5.5,
  'lateral-raise': 3,
  'goblet-squat': 9.5,
  'split-squat': 4,
};

/* Own levels save the colour as its place in COL: only ever add at the end */
export const COL = [
  '#c9a3ee',
  '#ffd670',
  '#86c9ff',
  '#ffb07c',
  '#bdeb82',
  '#f2a6e4',
  '#e9e1ef',
  '#f9a0b0',
  '#93e6c6',
  '#7d97ff',
  '#a985ff',
  '#e873da',
  '#ff6cb0',
  '#ff8576',
  '#ff9a4a',
  '#ffc543',
  '#3fd9d3',
  '#4fbcff',
  '#62d68e',
  '#d6f060',
  '#ffbdce',
  '#ecd2a6',
];
export const COLG = [
  ['Fitness app', [0, 7, 8]],
  ['Vice sunset', [9, 10, 11, 12, 13, 14, 15]],
  ['Beach and neon', [16, 17, 18, 19, 20, 21]],
  ['Soft', [1, 2, 3, 4, 5, 6]],
];
export const ICOG = [
  ['Health', ['pill', 'cup', 'drop', 'heart', 'bolt', 'eye', 'moon', 'bed', 'tooth', 'scale']],
  ['Training and fun', ['s', 'c', 'flame', 'clock', 'target', 'bike', 'waves', 'yoga', 'ball', 'golf', 'hook', 'palm']],
  ['Food', ['apple', 'fork', 'fish', 'leaf']],
  ['Everyday', ['book', 'star', 'check', 'sun', 'music', 'coin', 'phone', 'house']],
];
export const ICO = ICOG.flatMap((g) => g[1]),
  INAME = {
    s: 'dumbbell',
    c: 'shoe',
    cup: 'shaker',
    drop: 'water',
    fork: 'meal',
    hook: 'fishing',
    palm: 'palm tree',
    coin: 'money',
  },
  QI = ['pill', 'cup', 'drop', 'moon', 'apple', 'book'],
  QC = [0, 1, 2, 3, 4, 5];
