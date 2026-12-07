<?php
/**
 * Shared helpers: database, JSON responses, settings, scoring.
 */
declare(strict_types=1);

ini_set('display_errors', '0');
error_reporting(E_ALL);

const DEFAULT_ADMIN_USER = 'Admin';
const DEFAULT_ADMIN_PASS = 'Admin!123';

/* ------------------------------------------------------------------ */
/* Config & database                                                   */
/* ------------------------------------------------------------------ */

function config_exists(): bool
{
    return is_file(__DIR__ . '/config.php');
}

function app_config(): array
{
    static $config = null;
    if ($config === null) {
        if (!config_exists()) {
            throw new RuntimeException('Not configured: copy includes/config.sample.php to includes/config.php, then open install.php.');
        }
        $config = require __DIR__ . '/config.php';
        date_default_timezone_set('UTC'); // dates are stored in UTC; CSV export converts to config 'timezone'
    }
    return $config;
}

function db_driver(): string
{
    return app_config()['driver'] === 'sqlite' ? 'sqlite' : 'mysql';
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    $cfg = app_config();
    $options = [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ];
    if (db_driver() === 'sqlite') {
        $path = $cfg['sqlite']['path'];
        $dir = dirname($path);
        if (!is_dir($dir)) {
            mkdir($dir, 0775, true);
        }
        $pdo = new PDO('sqlite:' . $path, null, null, $options);
        $pdo->exec('PRAGMA foreign_keys = ON');
    } else {
        $m = $cfg['mysql'];
        $dsn = sprintf(
            'mysql:host=%s;port=%d;dbname=%s;charset=%s',
            $m['host'],
            (int) ($m['port'] ?? 3306),
            $m['database'],
            $m['charset'] ?? 'utf8mb4'
        );
        $pdo = new PDO($dsn, $m['username'], $m['password'], $options);
    }
    return $pdo;
}

function db_one(string $sql, array $params = []): ?array
{
    $st = db()->prepare($sql);
    $st->execute($params);
    $row = $st->fetch();
    return $row === false ? null : $row;
}

function db_all(string $sql, array $params = []): array
{
    $st = db()->prepare($sql);
    $st->execute($params);
    return $st->fetchAll();
}

function db_exec(string $sql, array $params = []): int
{
    $st = db()->prepare($sql);
    $st->execute($params);
    return $st->rowCount();
}

/* ------------------------------------------------------------------ */
/* HTTP helpers                                                        */
/* ------------------------------------------------------------------ */

function send_security_headers(): void
{
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: same-origin');
    header('X-Frame-Options: SAMEORIGIN');
}

function json_out($data, int $code = 200): void
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function json_error(string $message, int $code = 400, array $extra = []): void
{
    json_out(array_merge(['ok' => false, 'error' => $message], $extra), $code);
}

function input_json(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === '' || $raw === false) {
        return [];
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        json_error('Invalid JSON body.');
    }
    return $data;
}

function now_utc(): string
{
    return gmdate('Y-m-d H:i:s');
}

function client_ip(): string
{
    return substr((string) ($_SERVER['REMOTE_ADDR'] ?? ''), 0, 64);
}

function random_token(int $bytes = 16): string
{
    return bin2hex(random_bytes($bytes));
}

function clean_text($value, int $max = 1000): string
{
    $s = trim(preg_replace('/\s+/u', ' ', (string) $value) ?? '');
    return mb_substr($s, 0, $max);
}

function clean_multiline($value, int $max = 4000): string
{
    $s = str_replace("\r\n", "\n", (string) $value);
    return mb_substr(trim($s), 0, $max);
}

function clean_color($value, string $fallback): string
{
    $v = trim((string) $value);
    return preg_match('/^#[0-9a-fA-F]{6}$/', $v) ? strtoupper($v) : $fallback;
}

function num($v): float
{
    return round((float) $v, 2);
}

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

function app_defaults(): array
{
    static $d = null;
    if ($d === null) {
        $d = require __DIR__ . '/defaults.php';
    }
    return $d;
}

function is_list_array(array $a): bool
{
    return $a === [] || array_keys($a) === range(0, count($a) - 1);
}

/** Fill missing keys from defaults. Lists (tiers, habits, labels) are taken as saved. */
function merge_defaults($defaults, $value)
{
    if (!is_array($defaults)) {
        return $value ?? $defaults;
    }
    if (is_list_array($defaults)) {
        return is_array($value) && is_list_array($value) ? $value : $defaults;
    }
    $out = $defaults;
    if (is_array($value)) {
        foreach ($defaults as $k => $dv) {
            if (array_key_exists($k, $value)) {
                $out[$k] = merge_defaults($dv, $value[$k]);
            }
        }
    }
    return $out;
}

function get_settings(): array
{
    $row = db_one('SELECT v FROM settings WHERE k = ?', ['app']);
    $saved = $row ? json_decode($row['v'], true) : [];
    return merge_defaults(app_defaults()['settings'], is_array($saved) ? $saved : []);
}

/** Validate & normalise settings posted from the admin panel. */
function sanitize_settings(array $in): array
{
    $d = app_defaults()['settings'];
    $s = merge_defaults($d, $in);

    $g = &$s['general'];
    $g['kicker'] = clean_text($g['kicker'], 120);
    $g['title'] = clean_text($g['title'], 120);
    $g['logoText'] = clean_text($g['logoText'], 4);
    $g['primaryColor'] = clean_color($g['primaryColor'], $d['general']['primaryColor']);
    $g['accentColor'] = clean_color($g['accentColor'], $d['general']['accentColor']);

    $f = &$s['form'];
    $f['open'] = (bool) $f['open'];
    $f['requireLink'] = (bool) $f['requireLink'];
    foreach (['closedMessage' => 500, 'submitLabel' => 80, 'nameTitle' => 120, 'nameHelp' => 300, 'nameButton' => 60] as $k => $max) {
        $f[$k] = clean_text($f[$k], $max);
    }
    $labels = array_values(array_filter(array_map(fn ($l) => clean_text($l, 40), (array) $f['scaleLabels']), fn ($l) => $l !== ''));
    if (count($labels) < 2 || count($labels) > 10) {
        json_error('The rating scale needs between 2 and 10 labels.');
    }
    $f['scaleLabels'] = $labels;

    $r = &$s['result'];
    foreach (['showGauge', 'showPillars', 'showFixes', 'showCommitment', 'showDownload', 'showCopy', 'showRetake'] as $k) {
        $r[$k] = (bool) $r[$k];
    }
    $r['fixesCount'] = max(1, min(10, (int) $r['fixesCount']));
    foreach ($r as $k => $v) {
        if (is_string($v)) {
            $r[$k] = clean_text($v, 400);
        }
    }
    $r['habits'] = array_values(array_filter(array_map(fn ($h) => clean_text($h, 300), (array) $r['habits']), fn ($h) => $h !== ''));

    $tiers = [];
    foreach ((array) $s['tiers'] as $t) {
        if (!is_array($t)) {
            continue;
        }
        $tiers[] = [
            'minPercent'  => max(0, min(100, num($t['minPercent'] ?? 0))),
            'name'        => clean_text($t['name'] ?? '', 120),
            'headline'    => clean_text($t['headline'] ?? '', 200),
            'description' => clean_text($t['description'] ?? '', 800),
            'color'       => clean_color($t['color'] ?? '', '#F94D00'),
            'textColor'   => clean_color($t['textColor'] ?? '', '#FFFFFF'),
        ];
    }
    if (!$tiers) {
        json_error('Add at least one result tier.');
    }
    usort($tiers, fn ($a, $b) => $b['minPercent'] <=> $a['minPercent']);
    $tiers[count($tiers) - 1]['minPercent'] = 0; // lowest tier always catches everyone
    $s['tiers'] = $tiers;

    return $s;
}

function save_settings(array $settings): void
{
    $json = json_encode($settings, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (db_one('SELECT k FROM settings WHERE k = ?', ['app'])) {
        db_exec('UPDATE settings SET v = ? WHERE k = ?', [$json, 'app']);
    } else {
        db_exec('INSERT INTO settings (k, v) VALUES (?, ?)', ['app', $json]);
    }
}

/* ------------------------------------------------------------------ */
/* Questions & scoring                                                 */
/* ------------------------------------------------------------------ */

function get_pillars(): array
{
    $rows = db_all('SELECT id, title, subtitle, bar_color, sort_order FROM pillars ORDER BY sort_order, id');
    foreach ($rows as &$r) {
        $r['id'] = (int) $r['id'];
        $r['sort_order'] = (int) $r['sort_order'];
    }
    return $rows;
}

/** Questions in display order (pillar order, then question order). */
function get_questions(bool $activeOnly): array
{
    $sql = 'SELECT q.id, q.pillar_id, q.text, q.points, q.opportunity_title, q.tip, q.script, q.sort_order, q.active
            FROM questions q JOIN pillars p ON p.id = q.pillar_id'
        . ($activeOnly ? ' WHERE q.active = 1' : '')
        . ' ORDER BY p.sort_order, p.id, q.sort_order, q.id';
    $rows = db_all($sql);
    $n = 0;
    foreach ($rows as &$r) {
        $r['id'] = (int) $r['id'];
        $r['pillar_id'] = (int) $r['pillar_id'];
        $r['points'] = num($r['points']);
        $r['sort_order'] = (int) $r['sort_order'];
        $r['active'] = (int) $r['active'] === 1;
        $r['number'] = $r['active'] ? ++$n : null;
    }
    return $rows;
}

function pick_tier(array $tiers, float $percent): array
{
    foreach ($tiers as $t) {
        if ($percent >= (float) $t['minPercent']) {
            return $t;
        }
    }
    return end($tiers);
}

/**
 * Score a set of answers. Each question earns (rating / top of scale) × its points.
 * With the default 1–5 scale and 5 points per question, a rating of 4 earns 4 points.
 */
function compute_result(array $questions, array $pillars, array $answers, array $settings): array
{
    $labels = $settings['form']['scaleLabels'];
    $scaleMax = count($labels);
    $pillarMap = [];
    foreach ($pillars as $p) {
        $pillarMap[$p['id']] = [
            'id' => $p['id'], 'title' => $p['title'], 'subtitle' => $p['subtitle'],
            'bar_color' => $p['bar_color'], 'score' => 0.0, 'max' => 0.0,
        ];
    }

    $rows = [];
    $total = 0.0;
    $max = 0.0;
    foreach ($questions as $q) {
        $rating = (int) $answers[$q['id']];
        $earned = round($rating / $scaleMax * $q['points'], 2);
        $total += $earned;
        $max += $q['points'];
        if (isset($pillarMap[$q['pillar_id']])) {
            $pillarMap[$q['pillar_id']]['score'] += $earned;
            $pillarMap[$q['pillar_id']]['max'] += $q['points'];
        }
        $rows[] = [
            'question_id' => $q['id'],
            'number'      => $q['number'],
            'pillar_id'   => $q['pillar_id'],
            'pillar'      => $pillarMap[$q['pillar_id']]['title'] ?? '',
            'text'        => $q['text'],
            'rating'      => $rating,
            'scale_max'   => $scaleMax,
            'label'       => $labels[$rating - 1] ?? (string) $rating,
            'earned'      => $earned,
            'points'      => $q['points'],
        ];
    }

    $pillarsOut = [];
    foreach ($pillarMap as $p) {
        if ($p['max'] <= 0) {
            continue;
        }
        $p['score'] = round($p['score'], 2);
        $p['max'] = round($p['max'], 2);
        $p['percent'] = (int) round($p['score'] / $p['max'] * 100);
        $pillarsOut[] = $p;
    }

    $total = round($total, 2);
    $max = round($max, 2);
    $percent = $max > 0 ? round($total / $max * 100, 2) : 0.0;
    $tier = pick_tier($settings['tiers'], $percent);

    return [
        'total'   => $total,
        'max'     => $max,
        'percent' => $percent,
        'tier'    => $tier,
        'pillars' => $pillarsOut,
        'answers' => $rows,
    ];
}
