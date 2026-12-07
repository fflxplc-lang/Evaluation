<?php
/**
 * Public API used by the questionnaire page (index.html).
 *   GET  ?action=config&f=TOKEN   → settings + questions
 *   POST ?action=submit           → { f, name, answers: {questionId: rating} }
 *   POST ?action=commitment       → { id, token, commitment }
 */
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
send_security_headers();

try {
    $action = $_GET['action'] ?? '';
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

    if ($action === 'config' && $method === 'GET') {
        action_config();
    } elseif ($action === 'submit' && $method === 'POST') {
        action_submit();
    } elseif ($action === 'commitment' && $method === 'POST') {
        action_commitment();
    }
    json_error('Unknown action.', 404);
} catch (Throwable $e) {
    error_log('[rm-scorecard] ' . $e->getMessage());
    json_error('Server error. Please try again.', 500);
}

/** Check the form is open and the link (if any) is valid. Returns [status, linkRow|null]. */
function resolve_access(array $settings, string $token): array
{
    if (!$settings['form']['open']) {
        return ['closed', null];
    }
    if ($token !== '') {
        $link = db_one('SELECT id, token, label, active FROM links WHERE token = ?', [$token]);
        if (!$link || (int) $link['active'] !== 1) {
            return ['invalid_link', null];
        }
        return ['ok', $link];
    }
    if ($settings['form']['requireLink']) {
        return ['link_required', null];
    }
    return ['ok', null];
}

function public_settings(array $s): array
{
    return [
        'general' => $s['general'],
        'form'    => $s['form'],
        'result'  => $s['result'],
    ];
}

function action_config(): void
{
    $settings = get_settings();
    $token = clean_text($_GET['f'] ?? '', 64);
    [$status] = resolve_access($settings, $token);

    $out = ['ok' => true, 'status' => $status, 'settings' => public_settings($settings)];
    if ($status !== 'ok') {
        $out['message'] = $status === 'closed'
            ? $settings['form']['closedMessage']
            : 'This assessment link is not valid or has been switched off. Please ask your manager for the current link.';
        json_out($out);
    }

    $out['questions'] = array_map(fn ($q) => [
        'id'               => $q['id'],
        'number'           => $q['number'],
        'pillar_id'        => $q['pillar_id'],
        'text'             => $q['text'],
        'points'           => $q['points'],
        'opportunityTitle' => $q['opportunity_title'],
        'tip'              => $q['tip'],
        'script'           => $q['script'],
    ], get_questions(true));
    json_out($out);
}

function action_submit(): void
{
    $in = input_json();
    $settings = get_settings();
    $token = clean_text($in['f'] ?? '', 64);
    [$status, $link] = resolve_access($settings, $token);
    if ($status !== 'ok') {
        json_error('This assessment is not accepting answers right now.', 403, ['status' => $status]);
    }

    $name = clean_text($in['name'] ?? '', 120);
    if (preg_match_all('/\p{L}/u', $name) < 2) {
        json_error('Please enter your full name.', 422, ['field' => 'name']);
    }

    $questions = get_questions(true);
    if (!$questions) {
        json_error('No questions are set up yet.', 409);
    }
    $scaleMax = count($settings['form']['scaleLabels']);
    $answersIn = is_array($in['answers'] ?? null) ? $in['answers'] : [];
    $answers = [];
    $missing = [];
    foreach ($questions as $q) {
        $v = $answersIn[(string) $q['id']] ?? null;
        $rating = filter_var($v, FILTER_VALIDATE_INT);
        if ($rating === false || $rating < 1 || $rating > $scaleMax) {
            $missing[] = $q['number']; // every question is mandatory
        } else {
            $answers[$q['id']] = $rating;
        }
    }
    if ($missing) {
        json_error('Please answer every question.', 422, ['missing' => $missing]);
    }

    $result = compute_result($questions, get_pillars(), $answers, $settings);
    $editToken = random_token(16);

    db_exec(
        'INSERT INTO submissions (link_id, edit_token, name, total_score, max_score, percent, tier_name, pillars_json, answers_json, commitment, ip, user_agent, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)',
        [
            $link ? (int) $link['id'] : null,
            $editToken,
            $name,
            $result['total'],
            $result['max'],
            $result['percent'],
            $result['tier']['name'],
            json_encode($result['pillars'], JSON_UNESCAPED_UNICODE),
            json_encode($result['answers'], JSON_UNESCAPED_UNICODE),
            client_ip(),
            mb_substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 255),
            now_utc(),
        ]
    );

    json_out([
        'ok'     => true,
        'id'     => (int) db()->lastInsertId(),
        'token'  => $editToken,
        'name'   => $name,
        'result' => $result,
    ]);
}

function action_commitment(): void
{
    $in = input_json();
    $id = (int) ($in['id'] ?? 0);
    $token = (string) ($in['token'] ?? '');
    $commitment = clean_text($in['commitment'] ?? '', 500);
    if ($id <= 0 || !preg_match('/^[a-f0-9]{32}$/', $token)) {
        json_error('Invalid request.');
    }
    $row = db_one('SELECT id, edit_token FROM submissions WHERE id = ?', [$id]);
    if (!$row || !hash_equals($row['edit_token'], $token)) {
        json_error('Not found.', 404);
    }
    db_exec('UPDATE submissions SET commitment = ? WHERE id = ?', [$commitment === '' ? null : $commitment, $id]);
    json_out(['ok' => true]);
}
