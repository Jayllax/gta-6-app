<?php
/**
 * Small private API for one person.
 *
 * Everything is kept in two files in ../data. They are JSON behind a PHP line that stops
 * the script, so opening them in a browser shows nothing, even if .htaccess is ignored.
 *
 * Forgot the password? Delete data/auth.php on the server and open the site to choose a new one.
 */
declare(strict_types=1);

const DATA_DIR     = __DIR__ . '/../data';
const GUARD        = "<?php http_response_code(404); exit; ?>\n";
const COOKIE       = 'bench_login';
const LOGIN_DAYS   = 365;
const MAX_FAILS    = 10;
const LOCK_MINUTES = 15;

ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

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
        fail("The file data/$name.php could not be read.", 500);
    }
    return $data;
}

/** Writes to a temporary file first, so a crash can never leave half a file. */
function writeData(string $name, object $data): void
{
    $file = DATA_DIR . "/$name.php";
    $temp = DATA_DIR . "/$name." . bin2hex(random_bytes(6)) . '.tmp.php';
    $text = GUARD . json_encode($data, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    if (file_put_contents($temp, $text) !== strlen($text) || !rename($temp, $file)) {
        @unlink($temp);
        fail('Could not save. Check that the data folder is writable.', 500);
    }
    @chmod($file, 0600);
}

function isLocal(): bool
{
    return in_array(preg_replace('/:\d+$/', '', $_SERVER['HTTP_HOST'] ?? ''), ['localhost', '127.0.0.1'], true);
}

function setLoginCookie(string $value, int $expires): void
{
    setcookie(COOKIE, $value, [
        'expires'  => $expires,
        'path'     => rtrim(dirname($_SERVER['SCRIPT_NAME'], 2), '/\\') . '/',
        'secure'   => !isLocal(),
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
}

function startLogin(object $auth): void
{
    $token   = bin2hex(random_bytes(32));
    $expires = time() + LOGIN_DAYS * 86400;
    $auth->tokens   = array_values(array_filter($auth->tokens ?? [], fn($t) => $t->expires > time()));
    $auth->tokens[] = (object) ['hash' => hash('sha256', $token), 'expires' => $expires];
    $auth->tokens   = array_slice($auth->tokens, -20);
    $auth->fails    = 0;
    writeData('auth', $auth);
    setLoginCookie($token, $expires);
}

function isLoggedIn(?object $auth): bool
{
    $cookie = $_COOKIE[COOKIE] ?? '';
    if (!$auth || !is_string($cookie) || $cookie === '') {
        return false;
    }
    $hash = hash('sha256', $cookie);
    foreach ($auth->tokens ?? [] as $token) {
        if ($token->expires > time() && hash_equals($token->hash, $hash)) {
            return true;
        }
    }
    return false;
}

// Other websites cannot send this header, so they cannot act on your behalf
if ($_SERVER['REQUEST_METHOD'] !== 'POST' || ($_SERVER['HTTP_X_APP'] ?? '') !== 'bench') {
    fail('Not allowed.', 403);
}
if (!is_dir(DATA_DIR) && !@mkdir(DATA_DIR, 0700, true)) {
    fail('The data folder is missing and could not be created.', 500);
}

// One request at a time, so two devices can never overwrite each other's save
$lock = @fopen(DATA_DIR . '/lock.php', 'c');
if (!$lock || !flock($lock, LOCK_EX)) {
    fail('The data folder is not writable.', 500);
}

$input  = json_decode((string) file_get_contents('php://input', false, null, 0, 6_000_000)) ?? new stdClass();
if (!is_object($input)) {
    fail('Bad request.', 400);
}
$auth   = readData('auth');
$action = $_GET['a'] ?? '';

if ($action === 'status') {
    respond(['setup' => $auth !== null, 'in' => isLoggedIn($auth)]);
}

if ($action === 'setup' || $action === 'login') {
    $password = is_string($input->password ?? null) ? $input->password : '';

    if ($action === 'setup') {
        if ($auth) {
            fail('A password has already been chosen.', 409);
        }
        if (mb_strlen($password) < 10 || strlen($password) > 72) {
            fail('Use between 10 and 72 characters.', 422);
        }
        startLogin((object) ['password' => password_hash($password, PASSWORD_DEFAULT), 'tokens' => []]);
        respond(['ok' => true]);
    }

    if (!$auth) {
        fail('No password has been chosen yet.', 409);
    }
    if (($auth->lockedUntil ?? 0) > time()) {
        fail('Too many tries. Wait ' . LOCK_MINUTES . ' minutes and try again.', 429);
    }
    if (!password_verify($password, $auth->password)) {
        $auth->fails = ($auth->fails ?? 0) + 1;
        if ($auth->fails >= MAX_FAILS) {
            $auth->fails       = 0;
            $auth->lockedUntil = time() + LOCK_MINUTES * 60;
        }
        writeData('auth', $auth);
        fail('Wrong password.', 403);
    }
    startLogin($auth);
    respond(['ok' => true]);
}

if (!isLoggedIn($auth)) {
    fail('Please log in.', 401);
}

if ($action === 'logout') {
    $hash = hash('sha256', $_COOKIE[COOKIE]);
    $auth->tokens = array_values(array_filter($auth->tokens, fn($t) => $t->hash !== $hash));
    writeData('auth', $auth);
    setLoginCookie('', 1);
    respond(['ok' => true]);
}

$store = readData('store') ?? (object) ['rev' => 0, 'docs' => new stdClass()];

if ($action === 'load') {
    respond(($input->rev ?? null) === $store->rev
        ? ['rev' => $store->rev, 'same' => true]
        : ['rev' => $store->rev, 'docs' => $store->docs]);
}

if ($action === 'save') {
    if (!is_object($input->changes ?? null)) {
        fail('Bad request.', 400);
    }
    foreach ($input->changes as $id => $doc) {
        $id = (string) $id;
        if (!preg_match('/^[a-z0-9-]{3,60}$/', $id)) {
            fail('Bad record name.', 422);
        }
        if ($doc === null) {
            unset($store->docs->{$id});
            continue;
        }
        if (!is_object($doc) || strlen((string) json_encode($doc)) > 10_000) {
            fail('Bad record.', 422);
        }
        // If another device saved a newer version, keep that one
        if (($store->docs->{$id}->at ?? 0) <= ($doc->at ?? 0)) {
            $store->docs->{$id} = $doc;
        }
    }
    $store->rev++;
    writeData('store', $store);
    respond(['rev' => $store->rev]);
}

fail('Unknown action.', 404);
