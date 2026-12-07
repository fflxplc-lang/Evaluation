<?php
/**
 * Default settings and starting questions.
 * Used by install.php to seed the database, and to fill in any setting
 * that has not been saved yet. Edit everything later from Admin → Setup.
 */
return [
    'settings' => [
        'general' => [
            'kicker'       => 'Relationship Manager Diagnostic',
            'title'        => 'Ownership & Performance Scorecard',
            'logoText'     => 'RM',
            'primaryColor' => '#042F37',
            'accentColor'  => '#F94D00',
        ],
        'form' => [
            'open'            => true,
            'closedMessage'   => 'This assessment is currently closed. Please contact your manager for a new link.',
            'requireLink'     => false,
            'submitLabel'     => 'Generate Executive Scorecard',
            'nameTitle'       => 'Enter your full name',
            'nameHelp'        => 'Your name will appear on your scorecard and downloaded report.',
            'nameButton'      => 'View My Scorecard',
            'scaleLabels'     => ['Never / Rarely', 'Occasionally', 'Sometimes', 'Usually', 'Always'],
        ],
        'result' => [
            'kicker'                => 'Diagnostic Report',
            'scoreLabel'            => 'Ownership Index',
            'showGauge'             => true,
            'showPillars'           => true,
            'pillarsTitle'          => '4-Pillar Performance Breakdown',
            'pillarsSubtitle'       => 'Diagnostic score across Role, Self, Desire & Performance',
            'showFixes'             => true,
            'fixesCount'            => 3,
            'fixesTitle'            => 'Top 3 Practical Fixes for This Week',
            'fixesSubtitle'         => 'Targeted field adjustments and word-for-word RM scripts based on your lowest-rated habits:',
            'fixLabel'              => 'Practical Fix',
            'scriptLabel'           => 'RM Field Script',
            'showCommitment'        => true,
            'commitmentKicker'      => 'Execution Lock-In',
            'commitmentTitle'       => 'My 7-Day Action Commitment',
            'commitmentSubtitle'    => 'Select 1 non-negotiable habit to practice starting tomorrow morning:',
            'customCommitmentLabel' => 'Or write your own 7-day commitment:',
            'habits' => [
                "Never end a call with \"Let's talk next week\"—always lock a specific date & time.",
                'When a client says "Send it on WhatsApp," book a 5-minute follow-up slot right then.',
                'Make my toughest client/referral calls in the first 90 minutes of the workday.',
                'Ask every satisfied client at the end of a review meeting for 1–2 family/peer references.',
            ],
            'showDownload'  => true,
            'showCopy'      => true,
            'showRetake'    => true,
            'summaryTitle'  => 'RM OWNERSHIP & PERFORMANCE SCORECARD',
        ],
        // Tiers are matched from the highest minPercent down.
        'tiers' => [
            [
                'minPercent'  => 84,
                'name'        => 'Role Master (Ownership Mindset)',
                'headline'    => 'High-Trust Advisor Driving Predictable Growth',
                'description' => 'You treat your desk like your own advisory practice. You lock in concrete client commitments instead of hiding behind busywork—setting the benchmark for the team.',
                'color'       => '#10B981',
                'textColor'   => '#FFFFFF',
            ],
            [
                'minPercent'  => 60,
                'name'        => 'Steady Performer (Comfort Zone)',
                'headline'    => 'Doing the Job Well, But Vague Habits Cap Your Income',
                'description' => 'You stay active and reliable, but open-ended follow-ups ("talk next week") and missed referral asks are leaving deals on the table. Tighten the 3 habits below to break into top-tier earnings.',
                'color'       => '#F94D00',
                'textColor'   => '#FFFFFF',
            ],
            [
                'minPercent'  => 0,
                'name'        => 'Activity Trap (Passenger Mode)',
                'headline'    => 'Going Through Daily Motions Without Client Commitments',
                'description' => 'Right now, daily busyness is replacing true ownership. Reconnect with your personal income goals and adopt one non-negotiable habit tomorrow: never hang up without a fixed date and time.',
                'color'       => '#FBBF24',
                'textColor'   => '#020617',
            ],
        ],
    ],

    'pillars' => [
        [
            'title' => 'Understanding Your Role', 'subtitle' => 'Execution & Follow-Ups', 'bar_color' => 'primary',
            'questions' => [
                [
                    'text' => 'Before calling or meeting a client, I review their portfolio/history and decide the exact goal of the conversation.',
                    'opportunity_title' => 'Pre-Call Preparation & Clarity',
                    'tip' => 'Never dial blind. Spend 2 minutes checking their existing holdings, maturity dates, or past notes and write down one specific outcome you want from the call.',
                    'script' => '"Mr. Verma, I reviewed your portfolio ahead of our call—your FD matures next month, so my goal today is to align on a tax-efficient reinvestment option."',
                ],
                [
                    'text' => 'I never end a client call with "Let\'s talk next week"—I always lock in a specific date and time before hanging up.',
                    'opportunity_title' => 'Eliminating Open-Ended Follow-Ups',
                    'tip' => 'Vague follow-ups create invisible pipeline leaks. Always offer two specific time slots before disconnecting so the next step sits on both calendars.',
                    'script' => '"Let\'s not leave this open-ended—does Tuesday at 4:00 PM or Thursday at 11:00 AM work better for a 10-minute decision call?"',
                ],
                [
                    'text' => 'When a client says "Send me the details on WhatsApp," I schedule a 5-minute follow-up call right then to discuss it.',
                    'opportunity_title' => 'Converting "Send on WhatsApp" into a Meeting',
                    'tip' => 'Brochures sent on WhatsApp rarely close themselves. Agree to send the summary immediately, and lock in a quick review slot while you still have them on the line.',
                    'script' => '"I\'m sending the 1-page summary on WhatsApp right now. So you don\'t have to read it alone, let\'s do a quick 5-minute call tomorrow at 11:30 AM—does that suit you?"',
                ],
            ],
        ],
        [
            'title' => 'Understanding Yourself', 'subtitle' => 'Discipline & Accountability', 'bar_color' => 'primary',
            'questions' => [
                [
                    'text' => 'When I miss my daily meeting or call target, I own the gap honestly instead of blaming market mood or busy clients.',
                    'opportunity_title' => 'Radical Daily Accountability',
                    'tip' => 'Clients are always busy and markets always fluctuate. At 5:30 PM each day, audit what was within your control—call volume, timing, and opening hooks—and adjust tomorrow.',
                    'script' => '"Self-Audit Rule: Instead of saying \'Clients weren\'t picking up today,\' ask \'Did I block 90 uninterrupted minutes between 10 AM and 12 PM strictly for outreach?\'"',
                ],
                [
                    'text' => 'I notice when I am avoiding tough calls (like asking for referrals or closing a proposal) and push myself to make them first.',
                    'opportunity_title' => 'Conquering Call Reluctance Early',
                    'tip' => 'Administrative tasks often disguise fear of rejection. Identify your top 3 highest-value closure or referral calls the night before and complete them before 11:00 AM.',
                    'script' => '"Hi Priya, you\'ve had the proposal since Monday—I\'m calling to get a clear yes, no, or understand what single question is holding you back."',
                ],
            ],
        ],
        [
            'title' => 'Understanding Your Desire', 'subtitle' => 'Personal Drive & Ambition', 'bar_color' => 'accent',
            'questions' => [
                [
                    'text' => 'I know my exact personal income goal for this year and how many client meetings and closures I need each week to achieve it.',
                    'opportunity_title' => 'Reverse-Engineering Personal Income',
                    'tip' => 'Company targets rarely fuel deep hunger—personal milestones do. Break your annual incentive target down into weekly closures and daily committed meetings.',
                    'script' => '"Weekly Math Check: Annual Incentive Goal ÷ Avg Commission per Deal = Deals Needed → × 4 = Quality Client Meetings Required Every Week."',
                ],
                [
                    'text' => 'My focus and energy in the last 2 hours of the workday match my energy in the morning.',
                    'opportunity_title' => 'Closing the Day Like a Champion',
                    'tip' => 'Most RMs mentally clock out after 4:00 PM. Use the final 2 hours to confirm tomorrow\'s appointments and call high-priority prospects who are wrapping up their workday.',
                    'script' => '"4:30 PM Power Hour: Call 5 pending prospects with—\'Hi Rajesh, catching you as your day winds down—do you have 2 minutes to lock in our review slot for Thursday?\'"',
                ],
            ],
        ],
        [
            'title' => 'Consistent Performance', 'subtitle' => 'Client Trust & Growth', 'bar_color' => 'accent',
            'questions' => [
                [
                    'text' => 'I proactively call existing clients during market ups and downs to review their goals—not only when I have a product to pitch.',
                    'opportunity_title' => 'Proactive Service-First Outreach',
                    'tip' => 'Clients trust advisors who call when there is nothing to sell. Schedule 2 pure portfolio health-check calls every day to deepen wallet share effortlessly.',
                    'script' => '"Hi Ankit, no product pitch today—with recent market movements, I wanted to spend 5 minutes checking that your asset allocation is still on track for your 2028 goal."',
                ],
                [
                    'text' => 'After every satisfied client meeting, I confidently ask for 1–2 references from their family or professional circle.',
                    'opportunity_title' => 'Systematic Referral Generation',
                    'tip' => 'The peak moment of client trust is right after a smooth review or claim/payout experience. Ask specifically rather than generically.',
                    'script' => '"I\'m glad this plan gives you clarity. Who are 1 or 2 colleagues or family members who would value the same structured review over a quick coffee or call?"',
                ],
                [
                    'text' => 'I update my CRM / daily tracker accurately the same day so my pipeline reflects reality, not guesswork.',
                    'opportunity_title' => 'Same-Day Pipeline Hygiene',
                    'tip' => 'Delayed CRM updates cause forgotten follow-ups and inflated pipelines. Spend 10 minutes at 6:00 PM logging exact next-step dates for every conversation.',
                    'script' => '"End-of-Day Rule: No prospect stays in \'In Progress\' without a dated next action logged in the CRM before closing my laptop."',
                ],
            ],
        ],
    ],
];
