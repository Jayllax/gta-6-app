<?php
/**
 * Reminders on the phone or computer, sent with Web Push (RFC 8030, 8188, 8291 and 8292).
 *
 * data/push.php holds:
 *   public, private  this site's own keys. They are made once. New keys would break every device.
 *   subs             the devices of each person: {user id: [device]}
 *   sent             when each reminder was last sent: {user id: {device|reminder: time}}
 *   jwt              signed tickets for the push services, used again for a few hours
 *   ran              when remind.php last ran
 */
declare(strict_types=1);

const MAX_DEVICES = 10;
/* The only servers this site ever sends to: Apple, Google, Mozilla and Microsoft */
const PUSH_HOSTS = '/^(?:[a-z0-9-]+\.)*(?:push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/D';
/* What comes before the 65 bytes of a public P-256 key in a key file */
const KEY_START = '3059301306072a8648ce3d020106082a8648ce3d030107034200';

function b64(string $bytes): string
{
    return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
}

function unb64(string $text): string
{
    return (string) base64_decode(strtr($text, '-_', '+/'), true);
}

/** A new key pair: [private key as text, public key as 65 bytes], or null if the server cannot make one. */
function newKeys(): ?array
{
    $key = function_exists('openssl_pkey_derive')
        ? @openssl_pkey_new(['curve_name' => 'prime256v1', 'private_key_type' => OPENSSL_KEYTYPE_EC])
        : false;
    if (!$key || !openssl_pkey_export($key, $private)) {
        return null;
    }
    $ec = openssl_pkey_get_details($key)['ec'];
    return [$private, "\x04" . str_pad($ec['x'], 32, "\0", STR_PAD_LEFT) . str_pad($ec['y'], 32, "\0", STR_PAD_LEFT)];
}

function publicKey(string $bytes): mixed
{
    $der = hex2bin(KEY_START) . $bytes;
    return @openssl_pkey_get_public("-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($der), 64) . "-----END PUBLIC KEY-----\n");
}

function newPush(): ?object
{
    $keys = newKeys();
    return $keys && function_exists('curl_multi_init')
        ? (object) ['public' => b64($keys[1]), 'private' => $keys[0], 'subs' => new stdClass(), 'sent' => new stdClass(), 'jwt' => new stdClass(), 'ran' => 0]
        : null;
}

/** Checks what the browser sent and returns the device to remember. */
function newDevice(object $input, string $login): object
{
    foreach (['endpoint', 'p256dh', 'auth', 'tz'] as $name) {
        if (!is_string($input->{$name} ?? null) || strlen($input->{$name}) > 1000) {
            fail('Bad request.', 400);
        }
    }
    $url = parse_url($input->endpoint);
    if (($url['scheme'] ?? '') !== 'https' || isset($url['port']) || isset($url['user']) || !preg_match(PUSH_HOSTS, $url['host'] ?? '')) {
        fail('This browser cannot be used for reminders.', 422);
    }
    $key = unb64($input->p256dh);
    if (strlen($key) !== 65 || strlen(unb64($input->auth)) !== 16 || !publicKey($key)) {
        fail('Bad request.', 400);
    }
    if (!in_array($input->tz, timezone_identifiers_list(DateTimeZone::ALL_WITH_BC), true)) {
        $input->tz = 'Europe/Copenhagen';
    }
    return (object) [
        'endpoint' => $input->endpoint, 'p256dh' => $input->p256dh, 'auth' => $input->auth, 'tz' => $input->tz,
        'login'    => $login, // Reminders stop when this login ends
    ];
}

/** Forgets one login's devices, or all of a person's devices. */
function forgetDevices(string $id, ?string $login = null): void
{
    $push = readData('push');
    if (!isset($push->subs->{$id})) {
        return;
    }
    $push->subs->{$id} = $login ? array_values(array_filter($push->subs->{$id}, fn($d) => $d->login !== $login)) : [];
    if (!$push->subs->{$id}) {
        unset($push->subs->{$id}, $push->sent->{$id}, $push->levels->{$id});
    }
    writeData('push', $push);
}

/** Encrypts a message so that only this device can read it, not the push service in between. */
function encryptFor(object $device, string $message): string
{
    [$private, $public] = newKeys();
    $theirs = unb64($device->p256dh);
    $shared = str_pad((string) openssl_pkey_derive(publicKey($theirs), $private), 32, "\0", STR_PAD_LEFT);
    $salt   = random_bytes(16);
    $base   = hash_hkdf('sha256', $shared, 32, "WebPush: info\0" . $theirs . $public, unb64($device->auth));
    $key    = hash_hkdf('sha256', $base, 16, "Content-Encoding: aes128gcm\0", $salt);
    $nonce  = hash_hkdf('sha256', $base, 12, "Content-Encoding: nonce\0", $salt);
    $body   = openssl_encrypt($message . "\x02", 'aes-128-gcm', $key, OPENSSL_RAW_DATA, $nonce, $tag);
    return $salt . pack('N', 4096) . chr(65) . $public . $body . $tag;
}

/** The signed ticket that tells a push service who is sending. Changes $push, so save it afterwards. */
function ticket(object $push, string $server): string
{
    $old = $push->jwt->{$server} ?? null;
    if ($old && $old->expires > time() + 3600) {
        return $old->text;
    }
    $host    = preg_match('/^[a-z0-9.-]+$/Di', $_SERVER['HTTP_HOST'] ?? '') ? $_SERVER['HTTP_HOST'] : 'example.com';
    $expires = time() + 12 * 3600;
    $text    = b64('{"typ":"JWT","alg":"ES256"}') . '.'
        . b64(json_encode(['aud' => $server, 'exp' => $expires, 'sub' => "https://$host/"], JSON_UNESCAPED_SLASHES));
    openssl_sign($text, $der, $push->private, OPENSSL_ALGO_SHA256);
    // From the two numbers in the key file format to 32 + 32 plain bytes
    $r    = substr($der, 4, ord($der[3]));
    $s    = substr($der, 6 + ord($der[3]));
    $text .= '.' . b64(implode('', array_map(fn($n) => str_pad(ltrim($n, "\0"), 32, "\0", STR_PAD_LEFT), [$r, $s])));
    $push->jwt->{$server} = (object) ['text' => $text, 'expires' => $expires];
    return $text;
}

/** Everything needed to send one message, so it can be sent after the lock is let go. */
function pushJob(object $push, object $device, array $message): array
{
    $ticket = ticket($push, 'https://' . parse_url($device->endpoint, PHP_URL_HOST));
    return [
        'url'     => $device->endpoint,
        'headers' => [
            'Content-Type: application/octet-stream', 'Content-Encoding: aes128gcm', 'TTL: 7200', 'Urgency: high',
            "Authorization: vapid t=$ticket, k=$push->public",
        ],
        'body'    => encryptFor($device, json_encode($message, JSON_UNESCAPED_UNICODE)),
    ];
}

/** Sends all messages at the same time. Returns the answer code of each, 0 for no connection. */
function sendAll(array $jobs): array
{
    $multi = curl_multi_init();
    $calls = [];
    foreach ($jobs as $i => $job) {
        $calls[$i] = curl_init($job['url']);
        curl_setopt_array($calls[$i], [
            CURLOPT_POST => true, CURLOPT_POSTFIELDS => $job['body'], CURLOPT_HTTPHEADER => $job['headers'],
            CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_CONNECTTIMEOUT => 8,
            CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
        ]);
        curl_multi_add_handle($multi, $calls[$i]);
    }
    do {
        curl_multi_exec($multi, $busy);
        if ($busy) {
            curl_multi_select($multi, 1);
        }
    } while ($busy);
    return array_map(function ($call): int {
        $status = (int) curl_getinfo($call, CURLINFO_RESPONSE_CODE);
        if ($status < 200 || $status > 299) {
            error_log("bench-workout: a reminder was not sent ($status) " . substr((string) curl_multi_getcontent($call), 0, 200));
        }
        return $status;
    }, $calls);
}
