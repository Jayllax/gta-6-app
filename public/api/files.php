<?php
/** Shared by index.php and remind.php: answers, and reading and writing the files in ../data. */
declare(strict_types=1);

const DATA_DIR = __DIR__ . '/../data';
const GUARD    = "<?php http_response_code(404); exit; ?>\n";

/* ---------- Answers ---------- */

function respond(array|object $data, int $status = 200): never
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function fail(string $message, int $status): never
{
    respond(['error' => $message], $status);
}

/* ---------- Files ---------- */

/** Reads a data file. Objects stay objects, so an empty {} is never turned into []. */
function readData(string $name): ?object
{
    $file = DATA_DIR . "/$name.php";
    if (!is_file($file)) {
        return null;
    }
    $data = json_decode(substr((string) file_get_contents($file), strlen(GUARD)));
    if (!is_object($data)) {
        // Never carry on with an unreadable file: the next save would overwrite it
        error_log("bench-workout: data/$name.php could not be read");
        fail('The saved data could not be read.', 500);
    }
    return $data;
}

/** Writes to a temporary file first, so a crash can never leave half a file. */
function writeData(string $name, object $data): void
{
    $file = DATA_DIR . "/$name.php";
    $temp = DATA_DIR . "/$name." . bin2hex(random_bytes(6)) . '.tmp.php';
    $text = GUARD . json_encode($data, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    if (@file_put_contents($temp, $text) !== strlen($text) || !@rename($temp, $file)) {
        @unlink($temp);
        fail('Could not save on the server.', 500);
    }
    @chmod($file, 0600);
}

/** One request at a time, so two devices can never overwrite each other's save. Let go with flock($lock, LOCK_UN). */
function takeLock(): mixed
{
    $lock = @fopen(DATA_DIR . '/lock.php', 'c');
    if (!$lock || !flock($lock, LOCK_EX)) {
        fail('The data folder is not writable.', 500);
    }
    return $lock;
}
