<?php
/**
 * RM Scorecard – configuration
 *
 * 1. Copy this file to   includes/config.php
 * 2. Fill in your Hostinger MySQL details (hPanel → Databases → MySQL Databases)
 * 3. Open  https://your-domain.com/install.php  once, then delete install.php
 *
 * includes/config.php is listed in .gitignore so your passwords never go to GitHub.
 */
return [
    // 'mysql' for Hostinger (recommended) or 'sqlite' for a quick local test
    'driver' => 'mysql',

    'mysql' => [
        'host'     => 'localhost',          // Hostinger shared hosting: usually "localhost"
        'port'     => 3306,
        'database' => 'u123456789_scorecard',
        'username' => 'u123456789_admin',
        'password' => 'CHANGE_ME',
        'charset'  => 'utf8mb4',
    ],

    // Used only when driver = 'sqlite'. The data/ folder is blocked from the web by .htaccess.
    'sqlite' => [
        'path' => __DIR__ . '/../data/scorecard.sqlite',
    ],

    // Timezone used for dates in CSV exports (dates are stored in UTC)
    'timezone' => 'Asia/Kolkata',
];
