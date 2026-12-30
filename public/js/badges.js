/* The achievements. Each one is worked out from what has been logged (stats() in app.js), so nothing has to be counted along the way.
     [id, badge, icon, name, how to get it, s => [how far, how much it takes, how full the bar is (if not the first two divided)], need]
   badge: 1 bronze, 2 silver, 3 gold, 4 diamond. need: 's' or 'c' = only when strength or cardio is on.
   Never change an id: it is saved with the date it was unlocked. New texts also need their Danish in js/da.js. */
export const BADGES = [
  [
    'Levels',
    [
      ['l1', 1, 'flag', 'First step', 'Reach level 1 on one goal.', (s) => [s.top, 1]],
      ['l5', 1, 'flame', 'Warmed up', 'Reach level 5 on one goal.', (s) => [s.top, 5]],
      ['l10', 2, 'star', 'Double digits', 'Reach level 10 on one goal.', (s) => [s.top, 10]],
      ['l20', 3, 'mount', 'High altitude', 'Reach level 20 on one goal.', (s) => [s.top, 20]],
      ['l50', 4, 'crown', 'Legend', 'Reach level 50 on one goal.', (s) => [s.top, 50]],
    ],
  ],
  [
    'All goals',
    [
      ['a3', 1, 'scale', 'In balance', 'Reach level 3 on all goals, with at least two goals.', (s) => s.all(3)],
      ['a10', 3, 'layers', 'All-rounder', 'Reach level 10 on all goals, with at least two goals.', (s) => s.all(10)],
      ['a20', 4, 'house', 'Full house', 'Reach level 20 on all goals, with at least two goals.', (s) => s.all(20)],
      ['t10', 1, 'up', 'On the rise', 'Reach a total level of 10.', (s) => [s.total, 10]],
      ['t25', 2, 'bolt', 'Charged', 'Reach a total level of 25.', (s) => [s.total, 25]],
      ['t50', 3, 'target', 'Halfway to 100', 'Reach a total level of 50.', (s) => [s.total, 50]],
      ['t100', 4, 'trophy', 'Level Up Life', 'Reach a total level of 100.', (s) => [s.total, 100]],
    ],
  ],
  [
    'Consistency',
    [
      ['p1', 1, 'check', 'Perfect week', 'Complete all goals in one week, with at least two goals.', (s) => s.week],
      ['p4', 2, 'moon', 'Perfect month', 'Have 4 perfect weeks.', (s) => [s.perfect, 4]],
      ['p12', 3, 'star', 'Perfectionist', 'Have 12 perfect weeks.', (s) => [s.perfect, 12]],
      ['r4', 1, 'link', 'On a roll', 'Complete the same goal 4 weeks in a row.', (s) => [s.row, 4]],
      ['r12', 2, 'flame', 'Unstoppable', 'Complete the same goal 12 weeks in a row.', (s) => [s.row, 12]],
      ['r26', 3, 'clock', 'Half a year', 'Complete the same goal 26 weeks in a row.', (s) => [s.row, 26]],
      ['r52', 4, 'sun', 'All year round', 'Complete the same goal 52 weeks in a row.', (s) => [s.row, 52]],
      ['back', 2, 'again', 'Comeback', 'Lose a level and win it back.', (s) => [s.back, 1]],
    ],
  ],
  [
    'Strength',
    [
      ['s1', 1, 's', 'First workout', 'Finish 1 strength workout.', (s) => [s.lifts, 1], 's'],
      ['s10', 1, 's', 'Getting stronger', 'Finish 10 strength workouts.', (s) => [s.lifts, 10], 's'],
      ['s50', 3, 's', 'Iron habit', 'Finish 50 strength workouts.', (s) => [s.lifts, 50], 's'],
      ['s100', 4, 's', 'Iron legend', 'Finish 100 strength workouts.', (s) => [s.lifts, 100], 's'],
      ['x25', 2, 'compass', 'Explorer', 'Try 25 different exercises.', (s) => [s.moves, 25], 's'],
    ],
  ],
  [
    'Cardio',
    [
      ['c1', 1, 'c', 'Off the couch', 'Log cardio 1 time.', (s) => [s.cardio, 1], 'c'],
      ['c10', 1, 'c', 'Warm engine', 'Log cardio 10 times.', (s) => [s.cardio, 10], 'c'],
      ['c50', 3, 'heart', 'Strong heart', 'Log cardio 50 times.', (s) => [s.cardio, 50], 'c'],
      ['k10', 1, 'road', 'First 10 km', 'Log 10 km in total.', (s) => [s.km, 10], 'c'],
      ['k42', 2, 'road', 'Marathon', 'Log 42.2 km in total.', (s) => [s.km, 42.2], 'c'],
      ['k250', 4, 'road', 'Road trip', 'Log 250 km in total.', (s) => [s.km, 250], 'c'],
      ['v5', 2, 'mix', 'Mix it up', 'Try 5 different kinds of cardio.', (s) => [s.kinds, 5], 'c'],
    ],
  ],
  [
    'Personal',
    [
      ['o1', 1, 'pen', 'Make it personal', 'Create a custom goal.', (s) => [s.goals, 1]],
      ['o2', 1, 'book', 'Planner', 'Create a workout plan.', (s) => [s.plans, 1], 's'],
      ['h100', 2, 'check', 'Hundred done', 'Check off custom goals 100 times.', (s) => [s.days, 100]],
    ],
  ],
];

/* The badge itself: a medal with a ribbon in the colour of its kind. A locked one is faded, with a lock where the icon goes. */
const HEX = 'M32 6L55 19V46L32 59L9 46V19Z',
  PLATE = 'M32 14L48 23V42L32 51L16 42V23Z';
export const medal = (tier, icon, got) =>
  `<svg class="medal m${tier} ${got ? 'got' : ''}" viewBox="0 0 64 82" aria-hidden="true"><g fill="url(#m${tier})" stroke="url(#m${tier})" stroke-linejoin="round"><path class="tail" d="M20 48L11 76L20 73L26 80L33 54Z"/><path class="tail" d="M44 48L53 76L44 73L38 80L31 54Z"/><path d="${HEX}" stroke-width="7"/></g><path class="plate" d="${PLATE}"/><path class="shine" d="M9 32V19L32 6L44 12.800L16 36V42L9 46Z"/><use href="icons/icons.svg?v=3#i-${got ? icon : 'lock'}" x="21" y="21.500" width="22" height="22"/></svg>`;
