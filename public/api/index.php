<?php
/**
 * The API: accounts, invites and saving.
 *
 * Files in ../data (never committed, never reachable from a browser):
 *   users.php       accounts, hashed passwords, logins and the invite link
 *   store-<id>.php  one file per person with everything they have logged
 *   limits.php      failed attempts per address, to slow down guessing
 *   push.php        the keys and devices for reminders, see api/push.php
 *
 * They are JSON behind a PHP line that stops the script, so opening one in a browser
 * shows nothing even if .htaccess is ignored.
 *
 * The owner is the first account. Forgot the owner password? Put an empty file named
 * reset-owner.txt in the data folder and open the site right away to choose a new one.
 */
declare(strict_types=1);

require __DIR__ . '/files.php';
require __DIR__ . '/push.php';
require __DIR__ . '/words.php';

const COOKIE        = 'bench_login';
const LOGIN_DAYS    = 180;
const LOCK_MINUTES  = 15;
const FAILS_ACCOUNT = 10;
const FAILS_ADDRESS = 40;
const MAX_PEOPLE    = 50;
const MAX_RECORDS   = 8000;
const MAX_STORE     = 2_000_000;
const INVITE_DAYS   = 14;
const INVITE_USES   = 20;
const RESET_DAYS    = 2;

ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

/* ---------- Accounts ---------- */

function newCode(): string
{
    $letters = 'abcdefghjkmnpqrstuvwxyz23456789';
    $code = '';
    for ($i = 0; $i < 20; $i++) {
        $code .= $letters[random_int(0, strlen($letters) - 1)];
    }
    return $code;
}

function nameKey(string $name): string
{
    return mb_strtolower($name);
}

/** Checks a username and returns it tidied up. */
function checkName(object $db, mixed $name, ?string $ownId = null): string
{
    $name = is_string($name) ? trim($name) : '';
    if (!preg_match('/^[\p{L}\p{N}][\p{L}\p{N} ._-]{1,19}$/u', $name)) {
        fail('Use 2 to 20 letters or numbers for the username.', 422);
    }
    foreach ($db->users as $id => $user) {
        if ((string) $id !== $ownId && nameKey($user->name) === nameKey($name)) {
            fail('That username is taken.', 409);
        }
    }
    return $name;
}

function checkPassword(mixed $password): string
{
    if (!is_string($password) || mb_strlen($password) < 10 || strlen($password) > 72) {
        fail('Use a password between 10 and 72 characters.', 422);
    }
    return $password;
}

function addUser(object $db, string $name, string $password, bool $admin): string
{
    $id = bin2hex(random_bytes(8));
    $db->users->{$id} = (object) [
        'name'     => $name,
        'password' => password_hash($password, PASSWORD_DEFAULT),
        'admin'    => $admin,
        'joined'   => date('Y-m-d'),
        'tokens'   => [],
        'fails'    => 0,
    ];
    return $id;
}

function setLoginCookie(string $value, int $expires): void
{
    $local = in_array(preg_replace('/:\d+$/', '', $_SERVER['HTTP_HOST'] ?? ''), ['localhost', '127.0.0.1'], true);
    setcookie(COOKIE, $value, [
        'expires'  => $expires,
        'path'     => rtrim(dirname($_SERVER['SCRIPT_NAME'], 2), '/\\') . '/',
        'secure'   => !$local,
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
}

/** Logs this device in and saves the accounts. */
function startLogin(object $db, string $id): void
{
    $user    = $db->users->{$id};
    $token   = bin2hex(random_bytes(32));
    $expires = time() + LOGIN_DAYS * 86400;
    $user->tokens   = array_values(array_filter($user->tokens, fn($t) => $t->expires > time()));
    $user->tokens[] = (object) ['hash' => hash('sha256', $token), 'expires' => $expires];
    $user->tokens   = array_slice($user->tokens, -20);
    $user->fails    = 0;
    unset($user->lockedUntil);
    writeData('users', $db);
    setLoginCookie($token, $expires);
}

/** Returns the id of the person this device is logged in as. */
function currentUser(?object $db): ?string
{
    $cookie = $_COOKIE[COOKIE] ?? '';
    if (!$db || !is_string($cookie) || $cookie === '') {
        return null;
    }
    $hash = hash('sha256', $cookie);
    foreach ($db->users as $id => $user) {
        foreach ($user->tokens as $token) {
            if ($token->expires > time() && hash_equals($token->hash, $hash)) {
                return (string) $id;
            }
        }
    }
    return null;
}

/** The invite or password link that belongs to a code, or null. */
function findCode(object $db, mixed $code): ?object
{
    if (!is_string($code) || $code === '') {
        return null;
    }
    foreach ($db->codes as $item) {
        if (hash_equals($item->code, $code) && $item->expires > time() && $item->uses > 0) {
            return $item;
        }
    }
    return null;
}

/* ---------- Slowing down guessing ---------- */

function addressKey(): string
{
    return substr(hash('sha256', 'bench|' . ($_SERVER['REMOTE_ADDR'] ?? '')), 0, 24);
}

function checkAddress(): void
{
    $entry = readData('limits')?->{addressKey()} ?? null;
    if ($entry && $entry->until > time() && $entry->fails >= FAILS_ADDRESS) {
        fail('Too many tries. Wait ' . LOCK_MINUTES . ' minutes and try again.', 429);
    }
}

function countFail(): void
{
    $limits = readData('limits') ?? new stdClass();
    foreach ($limits as $key => $entry) {
        if ($entry->until <= time()) {
            unset($limits->{$key});
        }
    }
    $entry = $limits->{addressKey()} ?? (object) ['fails' => 0, 'until' => time() + LOCK_MINUTES * 60];
    $entry->fails++;
    $limits->{addressKey()} = $entry;
    writeData('limits', $limits);
}

/* ---------- Start ---------- */

// Other websites cannot send this header, so they cannot act on someone's behalf
if ($_SERVER['REQUEST_METHOD'] !== 'POST' || ($_SERVER['HTTP_X_APP'] ?? '') !== 'bench') {
    fail('Not allowed.', 403);
}
if (!is_dir(DATA_DIR) && !@mkdir(DATA_DIR, 0700, true)) {
    fail('The data folder is missing and could not be created.', 500);
}

$lock = takeLock();

$input = json_decode((string) file_get_contents('php://input', false, null, 0, 3_000_000));
if (!is_object($input)) {
    fail('Bad request.', 400);
}
$action = is_string($_GET['a'] ?? null) ? $_GET['a'] : '';
$db     = readData('users');

// Move from the first version, which had one person and no usernames
if (!$db && ($old = readData('auth'))) {
    $id = bin2hex(random_bytes(8));
    $db = (object) ['users' => new stdClass(), 'codes' => []];
    $db->users->{$id} = (object) [
        'name' => '', 'password' => $old->password, 'admin' => true, 'joined' => date('Y-m-d'),
        'tokens' => $old->tokens ?? [], 'fails' => 0,
    ];
    if ($store = readData('store')) {
        writeData("store-$id", $store);
    }
    writeData('users', $db);
    @unlink(DATA_DIR . '/auth.php');
    @rename(DATA_DIR . '/store.php', DATA_DIR . '/old-store.php');
}

$resetOwner = $db && is_file(DATA_DIR . '/reset-owner.txt');
$me         = currentUser($db);

/* ---------- Without being logged in ---------- */

if ($action === 'status') {
    $user = $me ? $db->users->{$me} : null;
    respond([
        'setup' => $db !== null,
        'reset' => $resetOwner,
        'in'    => $me !== null,
        'uid'   => $me,
        'name'  => $user->name ?? null,
        'admin' => $user->admin ?? false,
    ]);
}

if ($action === 'setup') {
    if ($db) {
        fail('This site already has an owner.', 409);
    }
    $db = (object) ['users' => new stdClass(), 'codes' => []];
    $id = addUser($db, checkName($db, $input->name ?? null), checkPassword($input->password ?? null), true);
    startLogin($db, $id);
    respond(['ok' => true]);
}

if ($action === 'owner') {
    if (!$resetOwner) {
        fail('Not allowed.', 403);
    }
    $password = checkPassword($input->password ?? null);
    foreach ($db->users as $id => $user) {
        if ($user->admin) {
            // Remove the file first: if that fails, nobody else may use it either
            if (!@unlink(DATA_DIR . '/reset-owner.txt')) {
                fail('Delete reset-owner.txt on the server and try again.', 500);
            }
            $user->password = password_hash($password, PASSWORD_DEFAULT);
            $user->tokens   = [];
            startLogin($db, (string) $id);
            respond(['ok' => true]);
        }
    }
    fail('There is no owner.', 500);
}

if ($action === 'login') {
    if (!$db) {
        fail('This site has not been set up yet.', 409);
    }
    checkAddress();
    $name     = is_string($input->name ?? null) ? nameKey(trim($input->name)) : '';
    $password = is_string($input->password ?? null) ? $input->password : '';
    $found    = null;
    foreach ($db->users as $id => $user) {
        // An owner from the first version has no username yet and picks one by logging in
        if (nameKey($user->name) === $name || $user->name === '') {
            $found = (string) $id;
            if ($user->name !== '') {
                break;
            }
        }
    }
    $user = $found ? $db->users->{$found} : null;
    if ($user && ($user->lockedUntil ?? 0) > time()) {
        fail('Too many tries. Wait ' . LOCK_MINUTES . ' minutes and try again.', 429);
    }
    // Check a password even when the name is unknown, so the time it takes gives nothing away
    $everyone = array_values((array) $db->users);
    if (!password_verify($password, $user->password ?? $everyone[0]->password) || !$user) {
        if ($user && ++$user->fails >= FAILS_ACCOUNT) {
            $user->fails       = 0;
            $user->lockedUntil = time() + LOCK_MINUTES * 60;
        }
        if ($user) {
            writeData('users', $db);
        }
        countFail();
        fail('Wrong username or password.', 403);
    }
    if ($user->name === '') {
        $user->name = checkName($db, $input->name, $found);
    }
    startLogin($db, $found);
    respond(['ok' => true]);
}

if ($action === 'code' || $action === 'join') {
    checkAddress();
    $code = $db ? findCode($db, $input->code ?? null) : null;
    if (!$code) {
        countFail();
        fail('This link does not work any more. Ask for a new one.', 404);
    }
    $target = isset($code->user) ? ($db->users->{$code->user} ?? null) : null;
    if ($action === 'code') {
        respond(isset($code->user) ? ['kind' => 'password', 'name' => $target->name ?? ''] : ['kind' => 'invite']);
    }
    $password = checkPassword($input->password ?? null);
    if (isset($code->user)) {
        if (!$target) {
            fail('That account no longer exists.', 404);
        }
        $id = $code->user;
        $target->password = password_hash($password, PASSWORD_DEFAULT);
        $target->tokens   = [];
    } else {
        if (count((array) $db->users) >= MAX_PEOPLE) {
            fail('There is no room for more people right now.', 409);
        }
        $id = addUser($db, checkName($db, $input->name ?? null), $password, false);
    }
    $code->uses--;
    startLogin($db, $id);
    respond(['ok' => true, 'new' => !isset($code->user)]);
}

/* ---------- Logged in ---------- */

if (!$me) {
    fail('Please log in.', 401);
}
$user = $db->users->{$me};

// The page says who it thinks it is, so a tab left open can never save into another account
if (isset($input->uid) && $input->uid !== $me) {
    fail('Someone else has logged in on this device.', 409);
}

if ($action === 'load' || $action === 'save') {
    $store = readData("store-$me") ?? (object) ['rev' => 0, 'docs' => new stdClass()];

    if ($action === 'load') {
        respond(($input->rev ?? null) === $store->rev
            ? ['rev' => $store->rev, 'same' => true]
            : ['rev' => $store->rev, 'docs' => $store->docs]);
    }

    if (!is_object($input->changes ?? null)) {
        fail('Bad request.', 400);
    }
    foreach ($input->changes as $key => $doc) {
        $key = (string) $key;
        if (!preg_match('/^[a-z0-9-]{3,60}$/D', $key)) {
            fail('Bad record name.', 422);
        }
        if ($doc === null) {
            unset($store->docs->{$key});
            continue;
        }
        // The profile holds a small picture
        if (!is_object($doc) || strlen((string) json_encode($doc)) > ($key === 'profile' ? 40_000 : 10_000)) {
            fail('Bad record.', 422);
        }
        // If another device saved a newer version, keep that one
        if (($store->docs->{$key}->at ?? 0) <= ($doc->at ?? 0)) {
            $store->docs->{$key} = $doc;
        }
    }
    if (count((array) $store->docs) > MAX_RECORDS || strlen((string) json_encode($store->docs)) > MAX_STORE) {
        fail('Your account is full.', 413);
    }
    $store->rev++;
    writeData("store-$me", $store);
    respond(['rev' => $store->rev]);
}

/* ---------- Reminders: this device ---------- */

if (in_array($action, ['pushinfo', 'pushon', 'pushoff', 'pushtest'], true)) {
    $push = readData('push');
    if (!$push) {
        $push = newPush();
        if (!$push) {
            respond(['key' => null, 'on' => false, 'ran' => null]);
        }
        writeData('push', $push);
    }
    $endpoint = is_string($input->endpoint ?? null) ? $input->endpoint : '';
    $mine     = array_values((array) ($push->subs->{$me} ?? []));
    $others   = array_values(array_filter($mine, fn($d) => $d->endpoint !== $endpoint));

    if ($action === 'pushon') {
        $device = newDevice($input, hash('sha256', $_COOKIE[COOKIE]));
        // A shared device only gets the reminders of the person who turned them on last
        foreach ($push->subs as $id => $devices) {
            $push->subs->{$id} = array_values(array_filter($devices, fn($d) => $d->endpoint !== $endpoint));
        }
        $push->subs->{$me} = array_slice([...$others, $device], -MAX_DEVICES);
        writeData('push', $push);
        $mine = $push->subs->{$me};
    }
    if ($action === 'pushoff') {
        $push->subs->{$me} = $mine = $others;
        writeData('push', $push);
    }
    $found = array_values(array_filter($mine, fn($d) => $d->endpoint === $endpoint))[0] ?? null;
    if ($action === 'pushtest') {
        if (!$found) {
            fail('Turn on notifications on this device first.', 409);
        }
        if (($found->tested ?? 0) > time() - 5) {
            fail('Wait a few seconds and try again.', 429);
        }
        $found->tested = time();
        useLanguage(readData("store-$me")->docs ?? null);
        $job = pushJob($push, $found, ['title' => say('🔔 Test notification'), 'body' => say('Notifications work on this device. 🎉'), 'tag' => 'test']);
        writeData('push', $push);
        flock($lock, LOCK_UN);
        $status = sendAll([$job])[0];
        if ($status < 200 || $status > 299) {
            fail("The test could not be sent ($status). Turn notifications off and on again.", 502);
        }
    }
    respond(['key' => $push->public, 'on' => $found !== null, 'ran' => $push->ran ? time() - $push->ran : null]);
}

if ($action === 'logout') {
    $hash = hash('sha256', $_COOKIE[COOKIE]);
    forgetDevices($me, $hash);
    $user->tokens = array_values(array_filter($user->tokens, fn($t) => $t->hash !== $hash));
    writeData('users', $db);
    setLoginCookie('', 1);
    respond(['ok' => true]);
}

if ($action === 'name') {
    $user->name = checkName($db, $input->name ?? null, $me);
    writeData('users', $db);
    respond(['ok' => true]);
}

if ($action === 'password' || $action === 'leave') {
    checkAddress();
    if (!is_string($input->password ?? null) || !password_verify($input->password, $user->password)) {
        countFail();
        fail('That is not your current password.', 403);
    }
    if ($action === 'password') {
        $user->password = password_hash(checkPassword($input->new ?? null), PASSWORD_DEFAULT);
        $user->tokens   = []; // Logs out every other device
        startLogin($db, $me);
        respond(['ok' => true]);
    }
    if ($user->admin) {
        fail('The owner account cannot be deleted here.', 409);
    }
}

/** Deletes an account and everything it has logged. */
function removeUser(object $db, string $id): void
{
    unset($db->users->{$id});
    $db->codes = array_values(array_filter($db->codes, fn($c) => ($c->user ?? null) !== $id));
    writeData('users', $db);
    forgetDevices($id);
    $file = DATA_DIR . "/store-$id.php";
    if (is_file($file) && !@unlink($file)) {
        fail('The account is gone, but its data file could not be deleted.', 500);
    }
}

if ($action === 'leave') {
    removeUser($db, $me);
    setLoginCookie('', 1);
    respond(['ok' => true]);
}

/* ---------- Owner only ---------- */

if (!$user->admin) {
    fail('Only the owner can do that.', 403);
}
$db->codes = array_values(array_filter($db->codes, fn($c) => $c->expires > time() && $c->uses > 0));
$notMe = function () use ($input, $db, $me): string {
    $id = is_string($input->id ?? null) ? $input->id : '';
    if ($id === $me || !isset($db->users->{$id})) {
        fail('Person not found.', 404);
    }
    return $id;
};

if ($action === 'invite') {
    $db->codes   = array_values(array_filter($db->codes, fn($c) => isset($c->user)));
    $db->codes[] = (object) ['code' => newCode(), 'expires' => time() + INVITE_DAYS * 86400, 'uses' => INVITE_USES];
    writeData('users', $db);
    $action = 'people';
}
if ($action === 'uninvite') {
    $db->codes = array_values(array_filter($db->codes, fn($c) => isset($c->user)));
    writeData('users', $db);
    $action = 'people';
}
if ($action === 'newpassword') {
    $id          = $notMe();
    $code        = newCode();
    $db->codes   = array_values(array_filter($db->codes, fn($c) => ($c->user ?? null) !== $id));
    $db->codes[] = (object) ['code' => $code, 'expires' => time() + RESET_DAYS * 86400, 'uses' => 1, 'user' => $id];
    writeData('users', $db);
    respond(['code' => $code]);
}
if ($action === 'remove') {
    removeUser($db, $notMe());
    $action = 'people';
}
if ($action === 'people') {
    $people = [];
    foreach ($db->users as $id => $person) {
        $people[] = ['id' => (string) $id, 'name' => $person->name, 'joined' => $person->joined, 'owner' => $person->admin];
    }
    $invites = array_values(array_filter($db->codes, fn($c) => !isset($c->user)));
    respond([
        'people' => $people,
        'invite' => $invites
            ? ['code' => $invites[0]->code, 'days' => (int) ceil(($invites[0]->expires - time()) / 86400), 'uses' => $invites[0]->uses]
            : null,
    ]);
}

fail('Unknown action.', 404);
