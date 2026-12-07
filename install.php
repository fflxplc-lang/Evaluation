<?php
/**
 * One-time installer: creates the tables and loads the default questions,
 * settings and admin login (Admin / Admin!123).
 *
 * After it says "Installed", DELETE THIS FILE from your server.
 */
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
send_security_headers();

function page(string $title, string $body, bool $ok): void
{
    $color = $ok ? '#047857' : '#B91C1C';
    echo '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        . '<title>Install – RM Scorecard</title><style>body{font-family:system-ui,sans-serif;background:#F8FAFC;color:#0F172A;margin:0;padding:40px 16px}'
        . '.c{max-width:560px;margin:auto;background:#fff;border:1px solid #E2E8F0;border-radius:16px;padding:28px}h1{font-size:20px;margin:0 0 12px;color:' . $color . '}'
        . 'p,li{font-size:14px;line-height:1.6}code{background:#F1F5F9;padding:2px 6px;border-radius:6px}a{color:#F94D00;font-weight:600}</style></head><body><div class="c">'
        . '<h1>' . htmlspecialchars($title) . '</h1>' . $body . '</div></body></html>';
    exit;
}

if (!config_exists()) {
    page('Configuration missing', '<p>Copy <code>includes/config.sample.php</code> to <code>includes/config.php</code>, enter your MySQL database details, then reload this page.</p>', false);
}

try {
    $pdo = db();
} catch (Throwable $e) {
    page('Could not connect to the database', '<p>Check the database name, user and password in <code>includes/config.php</code>.</p><p><small>' . htmlspecialchars($e->getMessage()) . '</small></p>', false);
}

$isSqlite = db_driver() === 'sqlite';
$pk = $isSqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY';
$engine = $isSqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
$text = $isSqlite ? 'TEXT' : 'MEDIUMTEXT';
$dec = $isSqlite ? 'REAL' : 'DECIMAL(10,2)';
$int = $isSqlite ? 'INTEGER' : 'INT';

$schema = [
    "CREATE TABLE IF NOT EXISTS admins (
        id $pk,
        username VARCHAR(100) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        updated_at DATETIME NOT NULL
    )$engine",
    "CREATE TABLE IF NOT EXISTS settings (
        k VARCHAR(64) NOT NULL PRIMARY KEY,
        v $text NOT NULL
    )$engine",
    "CREATE TABLE IF NOT EXISTS pillars (
        id $pk,
        title VARCHAR(200) NOT NULL,
        subtitle VARCHAR(255) NOT NULL DEFAULT '',
        bar_color VARCHAR(16) NOT NULL DEFAULT 'primary',
        sort_order $int NOT NULL DEFAULT 0
    )$engine",
    "CREATE TABLE IF NOT EXISTS questions (
        id $pk,
        pillar_id $int NOT NULL,
        text TEXT NOT NULL,
        points $dec NOT NULL DEFAULT 5,
        opportunity_title VARCHAR(255) NOT NULL DEFAULT '',
        tip TEXT NOT NULL,
        script TEXT NOT NULL,
        sort_order $int NOT NULL DEFAULT 0,
        active $int NOT NULL DEFAULT 1
    )$engine",
    "CREATE TABLE IF NOT EXISTS links (
        id $pk,
        token VARCHAR(64) NOT NULL UNIQUE,
        label VARCHAR(200) NOT NULL,
        active $int NOT NULL DEFAULT 1,
        created_at DATETIME NOT NULL
    )$engine",
    "CREATE TABLE IF NOT EXISTS submissions (
        id $pk,
        link_id $int NULL,
        edit_token VARCHAR(64) NOT NULL,
        name VARCHAR(120) NOT NULL,
        total_score $dec NOT NULL,
        max_score $dec NOT NULL,
        percent $dec NOT NULL,
        tier_name VARCHAR(200) NOT NULL,
        pillars_json $text NOT NULL,
        answers_json $text NOT NULL,
        commitment TEXT NULL,
        ip VARCHAR(64) NOT NULL DEFAULT '',
        user_agent VARCHAR(255) NOT NULL DEFAULT '',
        created_at DATETIME NOT NULL
    )$engine",
    "CREATE TABLE IF NOT EXISTS login_attempts (
        id $pk,
        ip VARCHAR(64) NOT NULL,
        attempted_at DATETIME NOT NULL
    )$engine",
];

try {
    // Already installed? Refuse to run twice (so nobody can reset the admin login).
    $exists = false;
    try {
        $exists = (bool) db_one('SELECT id FROM admins LIMIT 1');
    } catch (Throwable $e) {
        $exists = false; // table does not exist yet
    }
    if ($exists) {
        page('Already installed', '<p>The system is already set up. For safety, <strong>delete <code>install.php</code></strong> from your server.</p><p><a href="admin/">Go to Admin →</a></p>', true);
    }

    foreach ($schema as $sql) {
        $pdo->exec($sql);
    }
    // Helpful indexes (ignore if they already exist)
    foreach ([
        'CREATE INDEX idx_sub_created ON submissions (created_at)',
        'CREATE INDEX idx_sub_link ON submissions (link_id)',
        'CREATE INDEX idx_q_pillar ON questions (pillar_id)',
        'CREATE INDEX idx_login_ip ON login_attempts (ip)',
    ] as $sql) {
        try {
            $pdo->exec($sql);
        } catch (Throwable $e) {
        }
    }

    $pdo->beginTransaction();
    $defaults = app_defaults();

    db_exec('INSERT INTO admins (username, password_hash, updated_at) VALUES (?, ?, ?)', [
        DEFAULT_ADMIN_USER, password_hash(DEFAULT_ADMIN_PASS, PASSWORD_DEFAULT), now_utc(),
    ]);

    if (!db_one('SELECT k FROM settings WHERE k = ?', ['app'])) {
        save_settings($defaults['settings']);
    }

    if (!db_one('SELECT id FROM pillars LIMIT 1')) {
        foreach ($defaults['pillars'] as $pi => $p) {
            db_exec('INSERT INTO pillars (title, subtitle, bar_color, sort_order) VALUES (?, ?, ?, ?)', [$p['title'], $p['subtitle'], $p['bar_color'], $pi + 1]);
            $pid = (int) $pdo->lastInsertId();
            foreach ($p['questions'] as $qi => $q) {
                db_exec(
                    'INSERT INTO questions (pillar_id, text, points, opportunity_title, tip, script, sort_order, active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)',
                    [$pid, $q['text'], 5, $q['opportunity_title'], $q['tip'], $q['script'], $qi + 1]
                );
            }
        }
    }

    if (!db_one('SELECT id FROM links LIMIT 1')) {
        db_exec('INSERT INTO links (token, label, active, created_at) VALUES (?, ?, 1, ?)', [random_token(8), 'Default link', now_utc()]);
    }

    $pdo->commit();
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    page('Installation failed', '<p>' . htmlspecialchars($e->getMessage()) . '</p>', false);
}

page(
    'Installed successfully',
    '<p>The database is ready with the 10 default questions.</p>
     <ol>
       <li><strong>Delete <code>install.php</code></strong> from your server now.</li>
       <li>Sign in at <a href="admin/">/admin</a> with user <code>' . DEFAULT_ADMIN_USER . '</code> and password <code>' . DEFAULT_ADMIN_PASS . '</code>.</li>
       <li>Change the password straight away in <em>Setup → General &amp; Security</em>.</li>
       <li>Copy your questionnaire link from <em>Setup → Form Links</em>.</li>
     </ol>',
    true
);
