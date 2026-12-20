<?php
// This program runs as the portal's Linux user. It is never served over HTTP.
if (PHP_SAPI !== 'cli' || $argc !== 2) exit(1);
mysqli_report(MYSQLI_REPORT_OFF);

function fail($code) {
    echo json_encode(array('error' => $code));
    exit(1);
}

function statement($db, $sql, $types, $first, $second = null, $third = null, $fourth = null) {
    $q = $db->prepare($sql);
    if (!$q) fail('REALM_UNAVAILABLE');
    switch (strlen($types)) {
        case 1: $q->bind_param($types, $first); break;
        case 2: $q->bind_param($types, $first, $second); break;
        case 3: $q->bind_param($types, $first, $second, $third); break;
        case 4: $q->bind_param($types, $first, $second, $third, $fourth); break;
    }
    if (!$q->execute()) fail('REALM_UNAVAILABLE');
    return $q;
}

function output_account($id, $name) {
    echo json_encode(array('id' => (int) $id, 'name' => $name));
    exit(0);
}

$config = @parse_ini_file($argv[1], false, INI_SCANNER_RAW);
$in = json_decode(stream_get_contents(STDIN, 2048), true);
if (!$config || !isset($config['user'], $config['password'], $config['database']) || !is_array($in)) {
    fail('REALM_UNAVAILABLE');
}
if (!isset($in['name'], $in['action']) || !is_string($in['name'])
    || !preg_match('/^[a-z0-9_-]{4,10}$/D', $in['name'])) fail('REALM_UNAVAILABLE');

$login = $in['name'];
$db = @new mysqli('localhost', $config['user'], $config['password'], $config['database']);
if ($db->connect_errno || !$db->set_charset('utf8')) fail('REALM_UNAVAILABLE');

if ($in['action'] === 'lookup') {
    $q = statement($db, 'SELECT ID FROM users WHERE name=?', 's', $login);
    $q->bind_result($id);
    $exists = $q->fetch();
    $q->close();
    if (!$exists) fail('REALM_ACCOUNT_NOT_FOUND');
    output_account($id, $login);
}

if ($in['action'] !== 'activate' || !isset($in['ref'], $in['request'], $in['password'], $in['legacyId'])
    || !is_string($in['ref']) || !preg_match('/^[a-f0-9]{64}$/D', $in['ref'])
    || !is_string($in['request']) || !preg_match('/^[a-f0-9]{64}$/D', $in['request'])
    || !is_string($in['password']) || !preg_match('/^[A-Za-z0-9_-]{8,16}$/D', $in['password'])
    || !is_int($in['legacyId']) || $in['legacyId'] < 0) fail('REALM_UNAVAILABLE');

$lock = $db->query("SELECT GET_LOCK('fw_portal_accounts',5)");
if (!$lock || (int) $lock->fetch_row()[0] !== 1 || !$db->autocommit(false)) fail('REALM_UNAVAILABLE');

$q = statement($db,
    'SELECT p.game_id, p.last_request, u.name FROM fw_portal_identity p JOIN users u ON u.ID=p.game_id WHERE p.web_ref=?',
    's', $in['ref']);
$q->bind_result($linked, $last_request, $linked_name);
$already_linked = $q->fetch();
$q->close();

$rawEmail = isset($in['email']) && is_string($in['email']) ? strtolower(trim($in['email'])) : '';
$validEmail = ($rawEmail !== '' && filter_var($rawEmail, FILTER_VALIDATE_EMAIL)) ? substr($rawEmail, 0, 64) : '';
$verifier = '0x' . md5($login . $in['password']);
if ($already_linked) {
    if ($linked_name !== $login) fail('REALM_ACCOUNT_LINKED');
    if ($last_request !== $in['request']) {
        if ($validEmail !== '') {
            statement($db, 'UPDATE users SET passwd=?,passwd2=?,email=? WHERE ID=?', 'sssi', $verifier, $verifier, $validEmail, $linked)->close();
        } else {
            statement($db, 'UPDATE users SET passwd=?,passwd2=? WHERE ID=?', 'ssi', $verifier, $verifier, $linked)->close();
        }
        statement($db, 'UPDATE fw_portal_identity SET last_request=? WHERE web_ref=?', 'ss', $in['request'], $in['ref'])->close();
    }
    if (!$db->commit()) fail('REALM_UNAVAILABLE');
    output_account($linked, $linked_name);
}

$q = statement($db, 'SELECT ID FROM users WHERE name=?', 's', $login);
$q->bind_result($game_id);
$exists = $q->fetch();
$q->close();

if ($in['legacyId'] > 0) {
    if (!$exists || (int) $game_id !== $in['legacyId']) fail('REALM_ACCOUNT_NOT_FOUND');
    $q = statement($db, 'SELECT game_id FROM fw_portal_identity WHERE game_id=?', 'i', $game_id);
    $q->bind_result($existing_link);
    $claimed = $q->fetch();
    $q->close();
    if ($claimed) fail('REALM_ACCOUNT_LINKED');
    if ($validEmail !== '') {
        statement($db, 'UPDATE users SET passwd=?,passwd2=?,email=? WHERE ID=?', 'sssi', $verifier, $verifier, $validEmail, $game_id)->close();
    } else {
        statement($db, 'UPDATE users SET passwd=?,passwd2=? WHERE ID=?', 'ssi', $verifier, $verifier, $game_id)->close();
    }
} else {
    if ($exists) fail('REALM_NAME_TAKEN');
    $dbEmail = $validEmail !== '' ? $validEmail : ($login . '@example.invalid');
    $procEmail = substr($dbEmail, 0, 32);
    $q = statement($db, "CALL adduser(?,?,'0','0','0','0',?,'0','0','0','0','0','0','0','','',?)",
        'ssss', $login, $verifier, $procEmail, $verifier);
    $q->close();
    while ($db->more_results()) {
        if (!$db->next_result()) fail('REALM_UNAVAILABLE');
        if ($extra = $db->store_result()) $extra->free();
    }
    $q = statement($db, 'SELECT ID FROM users WHERE name=?', 's', $login);
    $q->bind_result($game_id);
    $exists = $q->fetch();
    $q->close();
    if (!$exists) fail('REALM_UNAVAILABLE');
    statement($db, 'UPDATE users SET email=? WHERE ID=?', 'si', $dbEmail, $game_id)->close();
}

statement($db, 'INSERT INTO fw_portal_identity(web_ref,game_id,last_request) VALUES(?,?,?)',
    'sis', $in['ref'], $game_id, $in['request'])->close();
if (!$db->commit()) fail('REALM_UNAVAILABLE');
output_account($game_id, $login);
