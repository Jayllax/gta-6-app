<?php
/**
 * Sends the reminders that are due. A timer (cron job) on the server opens this page every few minutes.
 *
 * It is safe for anyone to open: it shows nothing, and each reminder is only ever sent once.
 */
declare(strict_types=1);

require __DIR__ . '/files.php';
require __DIR__ . '/push.php';

const LATE = 7200; // A reminder that is more than 2 hours late is skipped
/* When three quarters of a completion window has passed: 18:00 for a day. For a week that is Saturday at 06:00, but 10:00 is kinder. */
const CLOSING = [
    'closing-day'  => ['time' => '18:00', 'days' => '1234567'],
    'closing-week' => ['time' => '10:00', 'days' => '6'],
];

ini_set('display_errors', '0');
ignore_user_abort(true);
header('Content-Type: text/plain; charset=utf-8');
header('Cache-Control: no-store');

function done(): never
{
    exit('OK');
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
            $part = $all - count($left) . " of $all " . ($all === 1 ? 'step' : 'steps') . ' done today.';
        } elseif (isset($steps->total)) {
            $part = ($some->amount ?? 0) . " of $steps->total" . rtrim(' ' . ($steps->unit ?? '')) . ' so far today.';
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
            $gives = isset($doc->sets) ? (($doc->done ?? false) ? ($doc->lv ?? 's') : '')
                : (in_array($doc->type ?? '', ['walk', 'cardio'], true) ? 'c' : '');
            if ($gives === $for) {
                $days[$date] = $date;
            }
        }
        $goal = 3;
        foreach ($settings->goals->{$for} ?? [] as [$from, $number]) {
            if ($from <= $week[0]) {
                $goal = (int) $number;
            }
        }
        $name  = $for === 's' ? 'Strength' : 'Cardio';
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
    $title = ['s' => 'Strength reminder', 'c' => 'Cardio reminder'][$reminder->for] ?? $p->name;
    $what  = ['s' => 'workouts ', 'c' => 'cardio days '][$reminder->for] ?? '';
    $text  = $p->part ?: ($p->goal === 7 && !$what ? 'Not done yet today.' : "$p->count of $p->goal {$what}done this week.");
    return ['title' => $title, 'body' => $text, 'tag' => "$reminder->for-" . ($reminder->time ?? '')];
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
            $open[] = $p;
        }
    }
    if (!$open) {
        return null;
    }
    usort($open, fn($a, $b) => $a->order <=> $b->order);
    $list = implode(', ', array_map(fn($p) => $daily ? $p->name : "$p->name $p->count/$p->need", $open));
    $end  = $daily ? 'The window closes at midnight.' : 'The window closes Sunday at midnight.';
    return [
        'title' => count($open) === 1 ? $open[0]->name . ': window closing' : count($open) . ' windows closing',
        'body'  => (count($open) === 1 && $daily ? ($open[0]->part ? $open[0]->part . ' ' : '') : "$list. ") . $end,
        'tag'   => $daily ? 'closing-day' : 'closing-week',
    ];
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
    $sent = $push->sent->{$id} ?? new stdClass();
    foreach ($sent as $mark => $time) {
        if ($time < $now - 2 * 86400) {
            unset($sent->{$mark});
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
