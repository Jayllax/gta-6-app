<?php
/**
 * The language of the notifications. The rest of the app is translated in js/da.js.
 */
declare(strict_types=1);

/* English => Danish. {0}, {1} ... are values that are filled in. A text that is missing here is sent in English. */
const DANISH = [
    'Strength' => 'Styrke',
    'Cardio' => 'Cardio',
    'Time for strength' => 'Tid til styrke',
    'Time for cardio' => 'Tid til cardio',
    '{0} of {1} step done today.' => '{0} af {1} trin klaret i dag.',
    '{0} of {1} steps done today.' => '{0} af {1} trin klaret i dag.',
    '{0} of {1} so far today.' => '{0} af {1} indtil videre i dag.',
    '{0} of {1} workouts done this week.' => '{0} af {1} træninger klaret i denne uge.',
    '{0} of {1} cardio days done this week.' => '{0} af {1} cardiodage klaret i denne uge.',
    '{0} of {1} done this week.' => '{0} af {1} klaret i denne uge.',
    'Not done yet today.' => 'Ikke klaret endnu i dag.',
    'One more to go! 🎉' => 'Kun én mere! 🎉',
    'Keep it going! 🔥' => 'Bliv ved! 🔥',
    'You’ve got this! 💪' => 'Du kan godt! 💪',
    '{0}: window closing' => '{0}: tiden løber ud',
    '{0} windows closing' => 'Tiden løber ud for {0} mål',
    'The window closes at midnight.' => 'Der er åbent til midnat.',
    'The window closes Sunday at midnight.' => 'Der er åbent til søndag ved midnat.',
    'There is still time! 💪' => 'Du kan stadig nå det! 💪',
    '💪 Level up!' => '💪 Nyt level!',
    '{0} is now level {1}. Great work, keep it going! 🔥' => '{0} er nu level {1}. Godt klaret, bliv ved! 🔥',
    '{0}: level {1} unlocked' => '{0}: level {1} låst op',
    'Levels up to {0} are now open. Amazing work! 🎉' => 'Levels op til {0} er nu åbne. Fantastisk! 🎉',
    'Level down' => 'Et level ned',
    '{0} levels down' => '{0} levels faldet',
    '{0} is now level {1}' => '{0} er nu level {1}',
    'A new week has started, and it can be won back! 💪' => 'En ny uge er begyndt, og det kan vindes tilbage! 💪',
    '🔔 Test notification' => '🔔 Testnotifikation',
    'Notifications work on this device. 🎉' => 'Notifikationer virker på denne enhed. 🎉',
];

/** Which language to use from here on: the one in a person's settings. */
function useLanguage(?object $docs): void
{
    $GLOBALS['danish'] = ($docs->settings->lang ?? '') === 'da';
}

function say(string $text, string|int|float ...$values): string
{
    if ($GLOBALS['danish'] ?? false) {
        $text = DANISH[$text] ?? $text;
    }
    $all = [];
    foreach ($values as $i => $value) {
        $all['{' . $i . '}'] = (string) $value;
    }
    return strtr($text, $all);
}

/** 1.5 is written 1,5 in Danish */
function num(mixed $number): string
{
    return ($GLOBALS['danish'] ?? false) ? str_replace('.', ',', (string) $number) : (string) $number;
}
