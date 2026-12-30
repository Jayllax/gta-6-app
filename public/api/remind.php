<?php
/**
 * Sends the reminders that are due. A timer (cron job) on the server opens this page every few minutes.
 *
 * It is safe for anyone to open: it shows nothing, and each reminder is only ever sent once.
 */
declare(strict_types=1);

require __DIR__ . '/files.php';
require __DIR__ . '/push.php';
require __DIR__ . '/words.php';

const LATE = 7200; // A reminder that is more than 2 hours late is skipped
/* When three quarters of a completion window has passed: 18:00 for a day. For a week that is Saturday at 06:00, but 10:00 is kinder. */
const CLOSING = [
    'closing-day'  => ['time' => '18:00', 'days' => '1234567'],
    'closing-week' => ['time' => '10:00', 'days' => '6'],
];
/* One for each goal icon in the app (ICOG in js/data.js) */
const EMOJI = [
    'pill' => '💊', 'cup' => '🥤', 'drop' => '💧', 'heart' => '❤️', 'bolt' => '⚡', 'eye' => '👁️', 'moon' => '🌙',
    'bed' => '🛏️', 'tooth' => '🦷', 'scale' => '⚖️', 's' => '🏋️', 'c' => '👟', 'flame' => '🔥', 'clock' => '⏰',
    'target' => '🎯', 'bike' => '🚲', 'waves' => '🌊', 'yoga' => '🧘', 'ball' => '⚽', 'golf' => '⛳', 'hook' => '🎣',
    'palm' => '🌴', 'apple' => '🍎', 'fork' => '🍽️', 'fish' => '🐟', 'leaf' => '🌿', 'book' => '📖', 'star' => '⭐',
    'check' => '✅', 'sun' => '☀️', 'music' => '🎵', 'coin' => '💰', 'phone' => '📱', 'house' => '🏠',
];
const LEVEL_STEP = 10;      // Levels that open at a time, as STEP in js/app.js
const FALL_TIME  = '09:00'; // On Monday, about the week that is over

ini_set('display_errors', '0');
ignore_user_abort(true);
header('Content-Type: text/plain; charset=utf-8');
header('Cache-Control: no-store');

function done(): never
{
    exit('OK');
}

/** The emoji of a goal: s, c or h-id */
function emoji(string $for, object $docs): string
{
    $icon = str_starts_with($for, 'h-') ? ($docs->{'habit-' . substr($for, 2)}->icon ?? '') : $for;
    return EMOJI[is_string($icon) ? $icon : ''] ?? '⭐';
}

/** The goal a workout or some cardio counts towards: s, c or nothing */
function countsFor(object $doc): string
{
    if (isset($doc->sets)) {
        return ($doc->done ?? false) ? (string) ($doc->lv ?? 's') : '';
    }
    return in_array($doc->type ?? '', ['walk', 'cardio'], true) ? 'c' : '';
}

/** How a goal is going on a day: {name, count, goal, need, today, part, order}, or null if it is gone or switched off. */
function progress(string $for, object $docs, DateTimeImmutable $day): ?object
{
    $monday = $day->modify('monday this week');
    $week   = array_map(fn($i) => $monday->modify("+$i days")->format('Y-m-d'), range(0, 6));

    if (str_starts_with($for, 'h-')) {
        $id    = substr($for, 2);
        $habit = $docs->{"habit-$id"} ?? null;
        if (!$habit) {
            return null;
        }
        $days  = array_filter($week, fn($d) => isset($docs->{"$d-h-$id"}));
        $name  = (string) $habit->name;
        $goal  = (int) $habit->goal;
        $order = (int) ($habit->order ?? 0);
        $first = array_search($habit->created ?? '', $week, true);
        $need  = $first ? min($goal, 7 - $first) : $goal; // The week it was made is shorter
        // How far today is, for a goal with steps
        $steps = $habit->steps ?? null;
        $some  = $docs->{$day->format('Y-m-d') . "-p-$id"} ?? null;
        $part  = '';
        if (isset($steps->list)) {
            $left = array_filter($steps->list, fn($x) => !in_array($x->id, (array) ($some->done ?? []), true));
            $all  = count($steps->list);
            $part = $all - count($left);
            $part = say($all === 1 ? '{0} of {1} step done today.' : '{0} of {1} steps done today.', $part, $all);
        } elseif (isset($steps->total)) {
            $part = say('{0} of {1} so far today.', num($some->amount ?? 0), num($steps->total) . rtrim(' ' . ($steps->unit ?? '')));
        }
    } else {
        $settings = $docs->settings ?? null;
        if ($settings->off->{$for} ?? false) {
            return null;
        }
        $days = [];
        foreach ($docs as $doc) {
            $date = is_object($doc) ? ($doc->date ?? null) : null;
            if (!in_array($date, $week, true)) {
                continue;
            }
            if (countsFor($doc) === $for) {
                $days[$date] = $date;
            }
        }
        $goal = 3;
        foreach ($settings->goals->{$for} ?? [] as [$from, $number]) {
            if ($from <= $week[0]) {
                $goal = (int) $number;
            }
        }
        $name  = say($for === 's' ? 'Strength' : 'Cardio');
        $order = $for === 's' ? -2 : -1;
        $need  = $goal;
        $part  = '';
    }
    // Sick or on holiday: only daily goals of their own, such as medicine, carry on
    $daily = $goal === 7 && str_starts_with($for, 'h-');
    if (!$daily && in_array($week[0], (array) ($docs->settings->frozen ?? []), true)) {
        return null;
    }
    return (object) [
        'name' => $name, 'count' => count($days), 'goal' => $goal, 'need' => $need, 'order' => $order,
        'today' => in_array($day->format('Y-m-d'), $days, true), 'part' => $part,
    ];
}

/** The message for a reminder on a day, or null when there is nothing left to do. */
function messageFor(object $reminder, object $docs, DateTimeImmutable $day): ?array
{
    $p = progress($reminder->for, $docs, $day);
    if (!$p || $p->today || $p->count >= $p->goal) {
        return null;
    }
    $title = emoji($reminder->for, $docs) . ' ' . (match ($reminder->for) {
        's' => say('Time for strength'),
        'c' => say('Time for cardio'),
        default => $p->name,
    });
    $text = $p->part ?: match (true) {
        $reminder->for === 's' => say('{0} of {1} workouts done this week.', $p->count, $p->goal),
        $reminder->for === 'c' => say('{0} of {1} cardio days done this week.', $p->count, $p->goal),
        $p->goal === 7         => say('Not done yet today.'),
        default                => say('{0} of {1} done this week.', $p->count, $p->goal),
    };
    $cheer = say(match (true) {
        $p->goal !== 7 && $p->count === $p->goal - 1 => 'One more to go! 🎉',
        $p->count > 0                                => 'Keep it going! 🔥',
        default                                      => 'You’ve got this! 💪',
    });
    return ['title' => $title, 'body' => "$text $cheer", 'tag' => "$reminder->for-" . ($reminder->time ?? '')];
}

/** One message about every completion window that is closing, for daily or weekly goals, or null. */
function closingMessage(bool $daily, object $docs, DateTimeImmutable $day): ?array
{
    // Strength and cardio count once the person has trained or picked a goal, so a reminders-only user is left alone
    $keys = [];
    foreach ($docs as $key => $doc) {
        if (($doc->type ?? '') === 'habit') {
            $keys[] = 'h-' . $doc->id;
        } elseif (isset($doc->sets)) {
            $keys[] = $doc->lv ?? 's';
        } elseif (in_array($doc->type ?? '', ['walk', 'cardio'], true)) {
            $keys[] = 'c';
        }
    }
    foreach ($docs->settings->goals ?? [] as $type => $x) {
        $keys[] = $type;
    }
    $open = [];
    foreach (array_unique(array_filter($keys)) as $key) {
        $p = progress((string) $key, $docs, $day);
        if ($p && ($p->goal === 7) === $daily && !($daily ? $p->today : $p->count >= $p->need)) {
            $p->emoji = emoji((string) $key, $docs);
            $open[] = $p;
        }
    }
    if (!$open) {
        return null;
    }
    usort($open, fn($a, $b) => $a->order <=> $b->order);
    $list = implode(', ', array_map(fn($p) => $daily ? $p->name : "$p->name $p->count/$p->need", $open));
    $end  = say($daily ? 'The window closes at midnight.' : 'The window closes Sunday at midnight.') . ' ' . say('There is still time! 💪');
    return [
        'title' => count($open) === 1 ? "⏳ {$open[0]->emoji} " . say('{0}: window closing', $open[0]->name) : '⏳ ' . say('{0} windows closing', count($open)),
        'body'  => (count($open) === 1 && $daily ? ($open[0]->part ? $open[0]->part . ' ' : '') : "$list. ") . $end,
        'tag'   => $daily ? 'closing-day' : 'closing-week',
    ];
}

/**
 * Every week of a goal until a day, as [monday => {lv, max, d, open}]. The same rules as climb() in js/app.js:
 * a week with the goal reached gives a level at once, a missed one takes one away when the week is over.
 * @return array<string, object>
 */
function levels(string $for, object $docs, DateTimeImmutable $day): array
{
    $settings = $docs->settings ?? new stdClass();
    $habit    = str_starts_with($for, 'h-') ? ($docs->{'habit-' . substr($for, 2)} ?? null) : null;
    $days     = []; // [date => true] for the days that count
    if ($habit) {
        $first = (string) ($habit->created ?? '');
        $goals = $habit->goals ?? [];
    } else {
        foreach ($docs as $doc) {
            if (is_object($doc) && is_string($doc->date ?? null) && countsFor($doc) === $for) {
                $days[$doc->date] = true;
            }
        }
        $first = $days ? min(array_keys($days)) : '';
        $goals = $settings->goals->{$for} ?? [];
    }
    if (!preg_match('/^20\d\d-\d\d-\d\d$/D', $first)) {
        return [];
    }
    $now   = $day->setTime(12, 0)->modify('monday this week');
    $begin = $day->setDate(...array_map('intval', explode('-', $first)))->setTime(12, 0);
    $short = $habit ? 8 - (int) $begin->format('N') : 7; // The week it was made is shorter
    $week  = min($begin->modify('monday this week'), $now);
    $lv    = 0;
    $max   = LEVEL_STEP;
    $out   = [];
    for ($i = 0; $week <= $now && $i < 1000; $i++, $week = $week->modify('+7 days')) {
        $w    = $week->format('Y-m-d');
        $goal = $habit ? (int) ($habit->goal ?? 7) : 3;
        foreach ($goals as [$from, $number]) {
            if ($from <= $w) {
                $goal = (int) $number;
            }
        }
        $goal = $i ? $goal : min($goal, $short);
        $n    = 0;
        for ($k = 0; $k < 7; $k++) {
            $date = $week->modify("+$k days")->format('Y-m-d');
            $n   += (int) ($habit ? isset($docs->{"$date-$for"}) : isset($days[$date]));
        }
        $away = in_array($w, (array) ($settings->frozen ?? []), true);
        foreach ($habit ? [] : ($settings->away->{$for} ?? []) as [$a, $b]) {
            $away = $away || ($a <= $w && $w <= $b);
        }
        $d    = 0;
        $open = false;
        if ($n >= $goal) {
            if ($lv < $max) {
                $d = 1;
            } else {
                $open = true;
                $max += LEVEL_STEP;
            }
        } elseif ($week < $now && !$away && $lv && $n < ($goal > 5 ? $goal - 1 : $goal)) { // As keeps() in js/app.js
            $d = -1;
        }
        $lv     += $d;
        $out[$w] = (object) ['lv' => $lv, 'max' => $max, 'd' => $d, 'open' => $open];
    }
    return $out;
}

/**
 * Messages about levels that went up or down. $seen remembers what has been told, as {since, last, up: {goal: week}, down: week}.
 * The first time, and after a break, nothing is sent about what is already there.
 */
function levelNews(object $docs, object $seen, DateTimeImmutable $day): array
{
    $now   = $day->getTimestamp();
    $week  = $day->modify('monday this week')->format('Y-m-d');
    $past  = $day->modify('monday this week')->modify('-7 days')->format('Y-m-d');
    $quiet = ($seen->last ?? 0) < $now - 86400;
    if ($quiet) {
        $seen->since = $week;
        $seen->up    = new stdClass();
        $seen->down  = '';
    }
    $seen->last = $now;
    $wanted     = $docs->settings->levels ?? true;
    $keys       = [];
    foreach (['s' => 'Strength', 'c' => 'Cardio'] as $for => $name) {
        if (!($docs->settings->off->{$for} ?? false)) {
            $keys[$for] = say($name);
        }
    }
    foreach ($docs as $doc) {
        if (($doc->type ?? '') === 'habit') {
            $keys["h-$doc->id"] = (string) $doc->name;
        }
    }
    $news  = [];
    $fell  = [];
    $tellFall = $day->format('N') <= 2 && $day->format('H:i') >= FALL_TIME && $seen->since <= $past && $seen->down < $past;
    foreach ($keys as $for => $name) {
        $all = levels($for, $docs, $day);
        // Last week too, for a goal reached just before midnight on Sunday
        foreach ([$past, $week] as $w) {
            $x = $all[$w] ?? null;
            if (!$x || $w < $seen->since || ($seen->up->{$for} ?? '') >= $w || !($x->d > 0 || $x->open)) {
                continue;
            }
            $seen->up->{$for} = $w;
            if (!$quiet && $wanted) {
                $news[] = $x->open
                    ? ['title' => '🏆 ' . say('{0}: level {1} unlocked', $name, $x->max), 'body' => say('Levels up to {0} are now open. Amazing work! 🎉', $x->max), 'tag' => "level-$for"]
                    : ['title' => say('💪 Level up!'), 'body' => emoji($for, $docs) . ' ' . say('{0} is now level {1}. Great work, keep it going! 🔥', $name, $x->lv), 'tag' => "level-$for"];
            }
        }
        if ($tellFall && ($all[$past]->d ?? 0) < 0) {
            $fell[] = say('{0} is now level {1}', $name, $all[$past]->lv);
        }
    }
    if ($tellFall) {
        $seen->down = $past;
        if ($fell && $wanted) {
            $news[] = [
                'title' => '😟 ' . (count($fell) === 1 ? say('Level down') : say('{0} levels down', count($fell))),
                'body'  => implode(', ', $fell) . '. ' . say('A new week has started, and it can be won back! 💪'),
                'tag'   => 'level-down',
            ];
        }
    }
    return $news;
}

/** When the reminder should last have gone off for this device, as [time, day], or null. */
function lastDue(object $reminder, DateTimeZone $zone, int $now): ?array
{
    if (!preg_match('/^([01]\d|2[0-3]):([0-5]\d)$/D', (string) $reminder->time, $t)) {
        return null;
    }
    $today = (new DateTimeImmutable("@$now"))->setTimezone($zone);
    foreach ([$today, $today->modify('-1 day')] as $day) {
        $due = $day->setTime((int) $t[1], (int) $t[2]);
        $age = $now - $due->getTimestamp();
        if ($age >= 0 && $age < LATE && str_contains((string) $reminder->days, $due->format('N'))) {
            return [$due->getTimestamp(), $day];
        }
    }
    return null;
}

if (!is_dir(DATA_DIR)) {
    done();
}
$lock = takeLock();
$push = readData('push');
$db   = readData('users');
$now  = time();
if (!$push || !$db || $push->ran > $now - 20) {
    done();
}
$push->ran = $now;
$jobs = $marks = [];
foreach ($push->subs as $id => $devices) {
    $id     = (string) $id;
    $logins = array_map(fn($t) => $t->expires > $now ? $t->hash : '', $db->users->{$id}->tokens ?? []);
    $push->subs->{$id} = $devices = array_values(array_filter($devices, fn($d) => in_array($d->login, $logins, true)));
    $docs = $devices ? (readData("store-$id")->docs ?? null) : null;
    useLanguage($docs);
    $sent = $push->sent->{$id} ?? new stdClass();
    foreach ($sent as $mark => $time) {
        if ($time < $now - 2 * 86400) {
            unset($sent->{$mark});
        }
    }
    if ($docs) {
        $push->levels ??= new stdClass();
        $push->levels->{$id} ??= new stdClass();
        $day = (new DateTimeImmutable("@$now"))->setTimezone(new DateTimeZone($devices[0]->tz));
        foreach (levelNews($docs, $push->levels->{$id}, $day) as $message) {
            foreach ($devices as $device) {
                $jobs[]  = pushJob($push, $device, $message);
                $marks[] = [$id, $message['tag'], $device->endpoint];
            }
        }
    }
    $reminders = [];
    foreach ($docs ?? [] as $key => $doc) {
        if (($doc->type ?? '') === 'remind' && !($doc->off ?? false) && is_string($doc->for ?? null)) {
            $reminders[$key] = $doc;
        }
    }
    if ($docs && ($docs->settings->nudge ?? true)) {
        foreach (CLOSING as $key => $when) {
            $reminders[$key] = (object) $when;
        }
    }
    foreach ($reminders as $key => $reminder) {
        foreach ($devices as $device) {
            $due  = lastDue($reminder, new DateTimeZone($device->tz), $now);
            $mark = substr(hash('sha256', $device->endpoint), 0, 16) . "|$key";
            // Not twice, and not at once when somebody picks a time that has just passed
            if (!$due || ($sent->{$mark} ?? 0) >= $due[0] || ($reminder->at ?? 0) / 1000 > $due[0] + 59) {
                continue;
            }
            $message = isset(CLOSING[$key])
                ? closingMessage($key === 'closing-day', $docs, $due[1])
                : messageFor($reminder, $docs, $due[1]);
            if ($message) {
                $jobs[]        = pushJob($push, $device, $message);
                $marks[]       = [$id, $mark, $device->endpoint];
                $sent->{$mark} = $due[0];
            }
        }
    }
    $push->sent->{$id} = $sent;
}
writeData('push', $push);
flock($lock, LOCK_UN);
if (!$jobs) {
    done();
}

// Sending can take a while, so the app is not kept waiting for it
$answers = sendAll($jobs);
flock($lock, LOCK_EX);
$push = readData('push');
foreach ($answers as $i => $status) {
    [$id, $mark, $endpoint] = $marks[$i];
    if ($status === 404 || $status === 410) {
        // The device has turned notifications off
        $push->subs->{$id} = array_values(array_filter($push->subs->{$id} ?? [], fn($d) => $d->endpoint !== $endpoint));
    } elseif ($status === 0 || $status === 429 || $status >= 500) {
        unset($push->sent->{$id}->{$mark}); // Try again next time
    }
}
writeData('push', $push);
done();
