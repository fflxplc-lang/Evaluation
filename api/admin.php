<?php
/**
 * Admin API (session login + CSRF protection).
 * All POST requests after login must send header  X-CSRF-Token.
 */
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
send_security_headers();

$secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
session_name('rmsc_admin');
session_set_cookie_params([
    'lifetime' => 0,
    'path'     => '/',
    'secure'   => $secure,
    'httponly' => true,
    'samesite' => 'Strict',
]);
session_start();

const SESSION_IDLE_SECONDS = 4 * 3600;
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

try {
    $action = $_GET['action'] ?? '';
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

    // Expire idle sessions
    if (!empty($_SESSION['admin_id']) && (time() - (int) ($_SESSION['last_seen'] ?? 0)) > SESSION_IDLE_SECONDS) {
        $_SESSION = [];
        session_regenerate_id(true);
    }

    if ($action === 'login' && $method === 'POST') {
        action_login();
    }
    if ($action === 'me') {
        $logged = !empty($_SESSION['admin_id']);
        $isDefault = false;
        if ($logged) {
            $row = db_one('SELECT password_hash FROM admins WHERE id = ?', [$_SESSION['admin_id']]);
            $isDefault = $row && password_verify(DEFAULT_ADMIN_PASS, $row['password_hash']);
            $_SESSION['last_seen'] = time();
        }
        json_out([
            'ok'              => true,
            'loggedIn'        => $logged,
            'username'        => $_SESSION['admin_user'] ?? null,
            'csrf'            => $logged ? $_SESSION['csrf'] : null,
            'defaultPassword' => $isDefault,
        ]);
    }

    require_admin($method);

    $routes = [
        'GET' => [
            'dashboard'  => 'action_dashboard',
            'submission' => 'action_submission',
            'export'     => 'action_export',
            'setup'      => 'action_setup',
        ],
        'POST' => [
            'logout'             => 'action_logout',
            'delete_submission'  => 'action_delete_submission',
            'save_settings'      => 'action_save_settings',
            'save_pillar'        => 'action_save_pillar',
            'delete_pillar'      => 'action_delete_pillar',
            'save_question'      => 'action_save_question',
            'delete_question'    => 'action_delete_question',
            'reorder'            => 'action_reorder',
            'save_link'          => 'action_save_link',
            'delete_link'        => 'action_delete_link',
            'change_credentials' => 'action_change_credentials',
        ],
    ];
    $fn = $routes[$method][$action] ?? null;
    if (!$fn) {
        json_error('Unknown action.', 404);
    }
    $fn();
} catch (Throwable $e) {
    error_log('[rm-scorecard admin] ' . $e->getMessage());
    json_error('Server error. Check the PHP error log in hPanel for details.', 500);
}

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */

function require_admin(string $method): void
{
    if (empty($_SESSION['admin_id'])) {
        json_error('Please sign in.', 401, ['auth' => false]);
    }
    if ($method === 'POST') {
        $sent = (string) ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
        if (!hash_equals((string) ($_SESSION['csrf'] ?? ''), $sent)) {
            json_error('Session expired. Please refresh the page.', 419);
        }
    }
    $_SESSION['last_seen'] = time();
}

function action_login(): void
{
    $ip = client_ip();
    $since = gmdate('Y-m-d H:i:s', time() - LOCKOUT_MINUTES * 60);
    db_exec('DELETE FROM login_attempts WHERE attempted_at < ?', [gmdate('Y-m-d H:i:s', time() - 86400)]);
    $count = (int) (db_one('SELECT COUNT(*) AS c FROM login_attempts WHERE ip = ? AND attempted_at >= ?', [$ip, $since])['c'] ?? 0);
    if ($count >= MAX_LOGIN_ATTEMPTS) {
        json_error('Too many failed attempts. Try again in ' . LOCKOUT_MINUTES . ' minutes.', 429);
    }

    $in = input_json();
    $user = trim((string) ($in['username'] ?? ''));
    $pass = (string) ($in['password'] ?? '');
    $row = $user !== '' ? db_one('SELECT id, username, password_hash FROM admins WHERE username = ?', [$user]) : null;

    if (!$row || !password_verify($pass, $row['password_hash'])) {
        db_exec('INSERT INTO login_attempts (ip, attempted_at) VALUES (?, ?)', [$ip, now_utc()]);
        usleep(400000);
        json_error('Incorrect user ID or password.', 401);
    }

    db_exec('DELETE FROM login_attempts WHERE ip = ?', [$ip]);
    session_regenerate_id(true);
    $_SESSION['admin_id'] = (int) $row['id'];
    $_SESSION['admin_user'] = $row['username'];
    $_SESSION['csrf'] = random_token(32);
    $_SESSION['last_seen'] = time();

    json_out([
        'ok'              => true,
        'username'        => $row['username'],
        'csrf'            => $_SESSION['csrf'],
        'defaultPassword' => password_verify(DEFAULT_ADMIN_PASS, $row['password_hash']),
    ]);
}

function action_logout(): void
{
    $_SESSION = [];
    session_destroy();
    json_out(['ok' => true]);
}

function action_change_credentials(): void
{
    $in = input_json();
    $row = db_one('SELECT id, password_hash FROM admins WHERE id = ?', [$_SESSION['admin_id']]);
    if (!$row || !password_verify((string) ($in['current_password'] ?? ''), $row['password_hash'])) {
        json_error('Current password is incorrect.', 422);
    }
    $newUser = clean_text($in['new_username'] ?? '', 100);
    $newPass = (string) ($in['new_password'] ?? '');
    if (mb_strlen($newUser) < 3) {
        json_error('User ID must be at least 3 characters.', 422);
    }
    if (mb_strlen($newPass) < 8) {
        json_error('New password must be at least 8 characters.', 422);
    }
    $clash = db_one('SELECT id FROM admins WHERE username = ? AND id <> ?', [$newUser, $row['id']]);
    if ($clash) {
        json_error('That user ID is already taken.', 422);
    }
    db_exec('UPDATE admins SET username = ?, password_hash = ?, updated_at = ? WHERE id = ?', [
        $newUser, password_hash($newPass, PASSWORD_DEFAULT), now_utc(), $row['id'],
    ]);
    $_SESSION['admin_user'] = $newUser;
    json_out(['ok' => true, 'username' => $newUser]);
}

/* ------------------------------------------------------------------ */
/* Dashboard                                                           */
/* ------------------------------------------------------------------ */

/** Build WHERE clause from dashboard filters. */
function submission_filters(): array
{
    $where = [];
    $params = [];
    $q = clean_text($_GET['q'] ?? '', 120);
    if ($q !== '') {
        $where[] = 's.name LIKE ?';
        $params[] = '%' . $q . '%';
    }
    $link = $_GET['link'] ?? '';
    if ($link === 'none') {
        $where[] = 's.link_id IS NULL';
    } elseif ($link !== '' && ctype_digit((string) $link)) {
        $where[] = 's.link_id = ?';
        $params[] = (int) $link;
    }
    $tz = new DateTimeZone(app_config()['timezone'] ?? 'UTC');
    foreach (['from' => '>=', 'to' => '<'] as $key => $op) {
        $v = $_GET[$key] ?? '';
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $v)) {
            $d = new DateTime($v . ' 00:00:00', $tz);
            if ($key === 'to') {
                $d->modify('+1 day');
            }
            $d->setTimezone(new DateTimeZone('UTC'));
            $where[] = "s.created_at $op ?";
            $params[] = $d->format('Y-m-d H:i:s');
        }
    }
    $tier = clean_text($_GET['tier'] ?? '', 200);
    if ($tier !== '') {
        $where[] = 's.tier_name = ?';
        $params[] = $tier;
    }
    return [$where ? ' WHERE ' . implode(' AND ', $where) : '', $params];
}

function link_list(): array
{
    $rows = db_all('SELECT l.id, l.token, l.label, l.active, l.created_at, (SELECT COUNT(*) FROM submissions s WHERE s.link_id = l.id) AS submissions FROM links l ORDER BY l.id DESC');
    foreach ($rows as &$r) {
        $r['id'] = (int) $r['id'];
        $r['active'] = (int) $r['active'] === 1;
        $r['submissions'] = (int) $r['submissions'];
    }
    return $rows;
}

function action_dashboard(): void
{
    [$where, $params] = submission_filters();
    $rows = db_all(
        "SELECT s.id, s.name, s.total_score, s.max_score, s.percent, s.tier_name, s.commitment, s.created_at, s.link_id, l.label AS link_label
         FROM submissions s LEFT JOIN links l ON l.id = s.link_id $where ORDER BY s.created_at DESC, s.id DESC LIMIT 2000",
        $params
    );
    $sum = 0.0;
    $tiers = [];
    foreach ($rows as &$r) {
        $r['id'] = (int) $r['id'];
        $r['total_score'] = num($r['total_score']);
        $r['max_score'] = num($r['max_score']);
        $r['percent'] = num($r['percent']);
        $sum += $r['percent'];
        $tiers[$r['tier_name']] = ($tiers[$r['tier_name']] ?? 0) + 1;
    }
    unset($r);
    $count = count($rows);
    $settings = get_settings();

    json_out([
        'ok'    => true,
        'stats' => [
            'count'      => $count,
            'avgPercent' => $count ? round($sum / $count, 1) : 0,
            'best'       => $count ? max(array_column($rows, 'percent')) : 0,
            'tiers'      => array_map(fn ($t) => ['name' => $t['name'], 'color' => $t['color'], 'textColor' => $t['textColor'], 'count' => $tiers[$t['name']] ?? 0], $settings['tiers']),
        ],
        'submissions' => $rows,
        'links'       => link_list(),
        'tierNames'   => array_values(array_unique(array_merge(array_column($settings['tiers'], 'name'), array_keys($tiers)))),
    ]);
}

function action_submission(): void
{
    $id = (int) ($_GET['id'] ?? 0);
    $r = db_one('SELECT s.*, l.label AS link_label FROM submissions s LEFT JOIN links l ON l.id = s.link_id WHERE s.id = ?', [$id]);
    if (!$r) {
        json_error('Not found.', 404);
    }
    unset($r['edit_token']);
    $r['id'] = (int) $r['id'];
    $r['total_score'] = num($r['total_score']);
    $r['max_score'] = num($r['max_score']);
    $r['percent'] = num($r['percent']);
    $r['pillars'] = json_decode($r['pillars_json'], true) ?: [];
    $r['answers'] = json_decode($r['answers_json'], true) ?: [];
    unset($r['pillars_json'], $r['answers_json']);
    json_out(['ok' => true, 'submission' => $r]);
}

function action_delete_submission(): void
{
    $id = (int) (input_json()['id'] ?? 0);
    db_exec('DELETE FROM submissions WHERE id = ?', [$id]);
    json_out(['ok' => true]);
}

function action_export(): void
{
    [$where, $params] = submission_filters();
    $rows = db_all(
        "SELECT s.*, l.label AS link_label FROM submissions s LEFT JOIN links l ON l.id = s.link_id $where ORDER BY s.created_at DESC, s.id DESC",
        $params
    );

    // Columns: one per question and per pillar, in order of first appearance
    $qCols = [];
    $pCols = [];
    foreach ($rows as &$r) {
        $r['answers'] = json_decode($r['answers_json'], true) ?: [];
        $r['pillars'] = json_decode($r['pillars_json'], true) ?: [];
        foreach ($r['answers'] as $a) {
            $key = (string) $a['question_id'];
            if (!isset($qCols[$key])) {
                $qCols[$key] = 'Q' . $a['number'] . ': ' . $a['text'];
            }
        }
        foreach ($r['pillars'] as $p) {
            $key = (string) $p['id'];
            if (!isset($pCols[$key])) {
                $pCols[$key] = $p['title'];
            }
        }
    }
    unset($r);

    $tz = new DateTimeZone(app_config()['timezone'] ?? 'UTC');
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="rm-scorecard-responses-' . date('Y-m-d') . '.csv"');
    header('Cache-Control: no-store');
    $out = fopen('php://output', 'w');
    fwrite($out, "\xEF\xBB\xBF"); // UTF-8 BOM so Excel shows ₹, é, etc. correctly

    $header = ['Submitted (' . $tz->getName() . ')', 'Name', 'Link', 'Score', 'Max Score', 'Percent', 'Tier'];
    foreach ($pCols as $title) {
        $header[] = 'Pillar: ' . $title;
    }
    foreach ($qCols as $title) {
        $header[] = $title;
    }
    $header[] = '7-Day Commitment';
    fputcsv($out, array_map('csv_safe', $header));

    foreach ($rows as $r) {
        $d = new DateTime($r['created_at'], new DateTimeZone('UTC'));
        $d->setTimezone($tz);
        $line = [$d->format('Y-m-d H:i'), $r['name'], $r['link_label'] ?? ($r['link_id'] ? 'Deleted link' : 'No link'), num($r['total_score']), num($r['max_score']), num($r['percent']) . '%', $r['tier_name']];
        $pBy = [];
        foreach ($r['pillars'] as $p) {
            $pBy[(string) $p['id']] = num($p['score']) . ' / ' . num($p['max']);
        }
        foreach (array_keys($pCols) as $k) {
            $line[] = $pBy[$k] ?? '';
        }
        $aBy = [];
        foreach ($r['answers'] as $a) {
            $aBy[(string) $a['question_id']] = $a['rating'] . ' – ' . $a['label'];
        }
        foreach (array_keys($qCols) as $k) {
            $line[] = $aBy[$k] ?? '';
        }
        $line[] = $r['commitment'] ?? '';
        fputcsv($out, array_map('csv_safe', $line));
    }
    fclose($out);
    exit;
}

/** Stop spreadsheet formula injection from names typed by participants. */
function csv_safe($v): string
{
    $s = (string) $v;
    return ($s !== '' && strpbrk($s[0], "=+-@\t\r") !== false) ? "'" . $s : $s;
}

/* ------------------------------------------------------------------ */
/* Setup                                                               */
/* ------------------------------------------------------------------ */

function action_setup(): void
{
    json_out([
        'ok'        => true,
        'settings'  => get_settings(),
        'pillars'   => get_pillars(),
        'questions' => get_questions(false),
        'links'     => link_list(),
        'username'  => $_SESSION['admin_user'],
    ]);
}

function action_save_settings(): void
{
    $in = input_json();
    $settings = sanitize_settings(is_array($in['settings'] ?? null) ? $in['settings'] : []);
    save_settings($settings);
    json_out(['ok' => true, 'settings' => $settings]);
}

function action_save_pillar(): void
{
    $in = input_json();
    $id = (int) ($in['id'] ?? 0);
    $title = clean_text($in['title'] ?? '', 200);
    $subtitle = clean_text($in['subtitle'] ?? '', 255);
    $bar = ($in['bar_color'] ?? '') === 'accent' ? 'accent' : 'primary';
    if ($title === '') {
        json_error('Pillar title is required.', 422);
    }
    if ($id > 0) {
        db_exec('UPDATE pillars SET title = ?, subtitle = ?, bar_color = ? WHERE id = ?', [$title, $subtitle, $bar, $id]);
    } else {
        $next = (int) (db_one('SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM pillars')['n'] ?? 1);
        db_exec('INSERT INTO pillars (title, subtitle, bar_color, sort_order) VALUES (?, ?, ?, ?)', [$title, $subtitle, $bar, $next]);
    }
    json_out(['ok' => true]);
}

function action_delete_pillar(): void
{
    $id = (int) (input_json()['id'] ?? 0);
    $has = (int) (db_one('SELECT COUNT(*) AS c FROM questions WHERE pillar_id = ?', [$id])['c'] ?? 0);
    if ($has > 0) {
        json_error('Move or delete this pillar\'s questions first.', 409);
    }
    db_exec('DELETE FROM pillars WHERE id = ?', [$id]);
    json_out(['ok' => true]);
}

function action_save_question(): void
{
    $in = input_json();
    $id = (int) ($in['id'] ?? 0);
    $pillarId = (int) ($in['pillar_id'] ?? 0);
    $text = clean_multiline($in['text'] ?? '', 1000);
    $points = num($in['points'] ?? 5);
    if (!db_one('SELECT id FROM pillars WHERE id = ?', [$pillarId])) {
        json_error('Choose a pillar for this question.', 422);
    }
    if ($text === '') {
        json_error('Question text is required.', 422);
    }
    if ($points <= 0 || $points > 1000) {
        json_error('Points must be more than 0 (up to 1000).', 422);
    }
    $vals = [
        $pillarId, $text, $points,
        clean_text($in['opportunity_title'] ?? '', 255),
        clean_multiline($in['tip'] ?? '', 2000),
        clean_multiline($in['script'] ?? '', 2000),
        !empty($in['active']) ? 1 : 0,
    ];
    if ($id > 0) {
        $old = db_one('SELECT pillar_id, sort_order FROM questions WHERE id = ?', [$id]);
        if (!$old) {
            json_error('Question not found.', 404);
        }
        $sort = (int) $old['pillar_id'] === $pillarId
            ? (int) $old['sort_order']
            : (int) (db_one('SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM questions WHERE pillar_id = ?', [$pillarId])['n'] ?? 1);
        db_exec('UPDATE questions SET pillar_id = ?, text = ?, points = ?, opportunity_title = ?, tip = ?, script = ?, active = ?, sort_order = ? WHERE id = ?', array_merge($vals, [$sort, $id]));
    } else {
        $sort = (int) (db_one('SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM questions WHERE pillar_id = ?', [$pillarId])['n'] ?? 1);
        db_exec('INSERT INTO questions (pillar_id, text, points, opportunity_title, tip, script, active, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', array_merge($vals, [$sort]));
    }
    json_out(['ok' => true]);
}

function action_delete_question(): void
{
    $id = (int) (input_json()['id'] ?? 0);
    db_exec('DELETE FROM questions WHERE id = ?', [$id]);
    json_out(['ok' => true]); // past submissions keep their own copy of the question text
}

function action_reorder(): void
{
    $in = input_json();
    $table = ($in['type'] ?? '') === 'pillars' ? 'pillars' : 'questions';
    $ids = array_values(array_filter(array_map('intval', (array) ($in['ids'] ?? []))));
    $pdo = db();
    $pdo->beginTransaction();
    foreach ($ids as $i => $id) {
        db_exec("UPDATE $table SET sort_order = ? WHERE id = ?", [$i + 1, $id]);
    }
    $pdo->commit();
    json_out(['ok' => true]);
}

function action_save_link(): void
{
    $in = input_json();
    $id = (int) ($in['id'] ?? 0);
    $label = clean_text($in['label'] ?? '', 200);
    if ($label === '') {
        json_error('Give the link a name (e.g. "BKC Branch – Dec 2026").', 422);
    }
    $active = !empty($in['active']) ? 1 : 0;
    if ($id > 0) {
        db_exec('UPDATE links SET label = ?, active = ? WHERE id = ?', [$label, $active, $id]);
    } else {
        db_exec('INSERT INTO links (token, label, active, created_at) VALUES (?, ?, ?, ?)', [random_token(8), $label, $active, now_utc()]);
    }
    json_out(['ok' => true, 'links' => link_list()]);
}

function action_delete_link(): void
{
    $id = (int) (input_json()['id'] ?? 0);
    db_exec('DELETE FROM links WHERE id = ?', [$id]);
    json_out(['ok' => true, 'links' => link_list()]); // submissions stay, shown as "Deleted link"
}
