<?php
/**
 * Evil Gary multiplayer relay.
 *
 * Rooms are stored as small JSON files in ./data (file-locked). One player
 * (the "host") runs the authoritative game simulation in their browser; the
 * other players send their note-actions here, the host picks them up, and the
 * host posts state snapshots back for everyone to render. If the host drops,
 * the oldest remaining player is promoted and continues from the last snapshot.
 */

header('Content-Type: application/json');
header('Cache-Control: no-store');

const DATA_DIR      = __DIR__ . '/data';
const MAX_PLAYERS   = 8;
const HOST_TIMEOUT  = 5;     // seconds without a sync before host is replaced
const PLAYER_TIMEOUT = 20;   // seconds without a sync before a player is dropped
const ROOM_TTL      = 3600;  // seconds of inactivity before a room file is deleted
const MAX_STATE_BYTES = 60000;

function out($data, $code = 200) {
    http_response_code($code);
    echo json_encode($data);
    exit;
}
function fail($msg, $code = 400) { out(['ok' => false, 'error' => $msg], $code); }

function clean_str($s, $max) {
    $s = preg_replace('/[^\p{L}\p{N} _\-\.\'!?]/u', '', (string)$s);
    $s = trim(mb_substr($s, 0, $max));
    return $s;
}
function clean_color($c) {
    return preg_match('/^#[0-9a-fA-F]{6}$/', (string)$c) ? $c : '#f4a63a';
}
function room_path($code) {
    if (!preg_match('/^[A-Z]{4}$/', $code)) fail('Bad room code');
    return DATA_DIR . "/room_$code.json";
}
function rand_id($n = 8) { return substr(bin2hex(random_bytes($n)), 0, $n); }

/** Open + lock a room file and run $fn(&$room). Writes back if $fn returns true. */
function with_room($code, $fn, $create = false) {
    $path = room_path($code);
    if (!$create && !file_exists($path)) fail('Room not found', 404);
    $fh = fopen($path, 'c+');
    if (!$fh) fail('Storage error', 500);
    flock($fh, LOCK_EX);
    $raw = stream_get_contents($fh);
    $room = $raw ? json_decode($raw, true) : null;
    $result = $fn($room);
    if ($result !== false) {
        ftruncate($fh, 0);
        rewind($fh);
        fwrite($fh, json_encode($room));
        fflush($fh);
    }
    flock($fh, LOCK_UN);
    fclose($fh);
    return $result;
}

function gc_rooms() {
    foreach (glob(DATA_DIR . '/room_*.json') ?: [] as $f) {
        if (time() - filemtime($f) > ROOM_TTL) @unlink($f);
    }
}

function public_players($room) {
    $list = [];
    foreach ($room['players'] as $id => $p) {
        $list[] = ['id' => $id, 'name' => $p['name'], 'color' => $p['color'],
                   'instrument' => $p['instrument'], 'joined' => $p['joined']];
    }
    usort($list, fn($a, $b) => $a['joined'] <=> $b['joined']);
    return $list;
}

/** Drop stale players and make sure a live host exists. */
function maintain(&$room) {
    $now = microtime(true);
    foreach ($room['players'] as $id => $p) {
        if ($now - $p['seen'] > PLAYER_TIMEOUT) unset($room['players'][$id]);
    }
    $host = $room['host'];
    if (!isset($room['players'][$host]) || $now - $room['players'][$host]['seen'] > HOST_TIMEOUT) {
        $best = null;
        foreach ($room['players'] as $id => $p) {
            if ($now - $p['seen'] > HOST_TIMEOUT) continue;
            if ($best === null || $p['joined'] < $room['players'][$best]['joined']) $best = $id;
        }
        if ($best !== null && $best !== $host) {
            $room['host'] = $best;
            $room['hostEpoch'] = ($room['hostEpoch'] ?? 0) + 1;
        }
    }
}

if (!is_dir(DATA_DIR)) @mkdir(DATA_DIR, 0755, true);

$in = json_decode(file_get_contents('php://input'), true);
if (!is_array($in)) $in = [];
$action = $_GET['action'] ?? ($in['action'] ?? '');

switch ($action) {

case 'ping':
    out(['ok' => true]);

case 'create': {
    gc_rooms();
    $letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    for ($i = 0; $i < 20; $i++) {
        $code = '';
        for ($j = 0; $j < 4; $j++) $code .= $letters[random_int(0, strlen($letters) - 1)];
        if (!file_exists(room_path($code))) break;
    }
    $mode = ($in['mode'] ?? '') === 'pvp' ? 'pvp' : 'coop';
    $diff = in_array($in['difficulty'] ?? '', ['easy', 'medium', 'hard'], true) ? $in['difficulty'] : 'easy';
    $pid = rand_id();
    $token = rand_id(16);
    with_room($code, function (&$room) use ($code, $mode, $diff, $pid, $token, $in) {
        $now = microtime(true);
        $room = [
            'code' => $code, 'mode' => $mode, 'difficulty' => $diff,
            'status' => 'lobby', 'host' => $pid, 'hostEpoch' => 0,
            'players' => [ $pid => [
                'name' => clean_str($in['name'] ?? 'Cat', 16) ?: 'Cat',
                'color' => clean_color($in['color'] ?? ''),
                'instrument' => clean_str($in['instrument'] ?? 'recorder', 20),
                'token' => $token, 'joined' => $now, 'seen' => $now,
            ]],
            'inputs' => [], 'inputSeq' => 0,
            'state' => null, 'version' => 0, 'game' => 0,
        ];
        return true;
    }, true);
    out(['ok' => true, 'room' => $code, 'pid' => $pid, 'token' => $token]);
}

case 'join': {
    $code = strtoupper(clean_str($in['room'] ?? '', 4));
    $pid = rand_id();
    $token = rand_id(16);
    $err = null;
    with_room($code, function (&$room) use ($pid, $token, $in, &$err) {
        if (!$room) { $err = 'Room not found'; return false; }
        maintain($room);
        if (count($room['players']) >= MAX_PLAYERS) { $err = 'Room is full'; return false; }
        $now = microtime(true);
        $room['players'][$pid] = [
            'name' => clean_str($in['name'] ?? 'Cat', 16) ?: 'Cat',
            'color' => clean_color($in['color'] ?? ''),
            'instrument' => clean_str($in['instrument'] ?? 'recorder', 20),
            'token' => $token, 'joined' => $now, 'seen' => $now,
        ];
        return true;
    });
    if ($err) fail($err, 404);
    out(['ok' => true, 'room' => $code, 'pid' => $pid, 'token' => $token]);
}

case 'sync': {
    // Every client calls this ~8x per second. Non-hosts send inputs; the host
    // sends state snapshots and receives the queued inputs.
    $code = strtoupper(clean_str($in['room'] ?? '', 4));
    $pid = (string)($in['pid'] ?? '');
    $token = (string)($in['token'] ?? '');
    $resp = null;
    with_room($code, function (&$room) use ($pid, $token, $in, &$resp) {
        if (!$room) { $resp = ['ok' => false, 'error' => 'Room not found']; return false; }
        if (!isset($room['players'][$pid]) || $room['players'][$pid]['token'] !== $token) {
            $resp = ['ok' => false, 'error' => 'Not in room']; return false;
        }
        $now = microtime(true);
        $room['players'][$pid]['seen'] = $now;
        maintain($room);
        $isHost = $room['host'] === $pid;

        // Player inputs (note-actions).
        foreach (array_slice((array)($in['inputs'] ?? []), 0, 20) as $a) {
            if (!is_string($a) || !preg_match('/^[a-z]{2,10}$/', $a)) continue;
            $room['inputs'][] = ['seq' => ++$room['inputSeq'], 'pid' => $pid, 'a' => $a];
        }
        if (count($room['inputs']) > 200) $room['inputs'] = array_slice($room['inputs'], -200);

        // Host-only controls.
        if ($isHost) {
            if (isset($in['settings']) && $room['status'] === 'lobby') {
                $s = $in['settings'];
                if (isset($s['mode'])) $room['mode'] = $s['mode'] === 'pvp' ? 'pvp' : 'coop';
                if (isset($s['difficulty']) && in_array($s['difficulty'], ['easy','medium','hard'], true))
                    $room['difficulty'] = $s['difficulty'];
            }
            if (!empty($in['start'])) {
                $room['status'] = 'playing';
                $room['game']++;
                $room['state'] = null;
                $room['inputs'] = [];
            }
            if (!empty($in['lobby'])) { $room['status'] = 'lobby'; $room['state'] = null; }
            if (isset($in['state'])) {
                $enc = json_encode($in['state']);
                if (strlen($enc) <= MAX_STATE_BYTES) {
                    $room['state'] = $in['state'];
                    $room['version']++;
                }
            }
        }

        $resp = [
            'ok' => true, 'host' => $room['host'], 'hostEpoch' => $room['hostEpoch'],
            'status' => $room['status'], 'mode' => $room['mode'],
            'difficulty' => $room['difficulty'], 'game' => $room['game'],
            'players' => public_players($room), 'version' => $room['version'],
        ];
        $ack = (int)($in['ack'] ?? -1);
        if ($room['version'] !== $ack) $resp['state'] = $room['state'];
        if ($isHost) {
            $since = (int)($in['inputAck'] ?? 0);
            $resp['inputs'] = array_values(array_filter($room['inputs'], fn($x) => $x['seq'] > $since));
            // Inputs older than what the host has acknowledged can be dropped.
            $room['inputs'] = array_values(array_filter($room['inputs'], fn($x) => $x['seq'] > $since));
        }
        return true;
    });
    if (!$resp['ok']) fail($resp['error'], 404);
    out($resp);
}

case 'leave': {
    $code = strtoupper(clean_str($in['room'] ?? '', 4));
    $pid = (string)($in['pid'] ?? '');
    $token = (string)($in['token'] ?? '');
    if (!file_exists(room_path($code))) out(['ok' => true]);
    with_room($code, function (&$room) use ($pid, $token) {
        if (!$room || !isset($room['players'][$pid]) || $room['players'][$pid]['token'] !== $token) return false;
        unset($room['players'][$pid]);
        if ($room['host'] === $pid) $room['host'] = '';
        maintain($room);
        return true;
    });
    out(['ok' => true]);
}

default:
    fail('Unknown action');
}
