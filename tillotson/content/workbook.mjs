/**
 * The nine lessons in Mindset and Goals. `from` copies those sections of mindset-goals-workbook.md word for word.
 * Each EXERCISE in the Word file is written again in `do` so reps can fill it in on screen:
 *   ::line key | Label     one-line answer
 *   ::area key | Label     longer answer
 *   ::grid key             the next table's empty cells become boxes to fill in (☐ becomes a checkbox, $ a dollar amount)
 * Answers are stored by key, so don't rename a key once reps are using it.
 */
const lines = (key, n, label) => Array.from({ length: n }, (_, i) => `::line ${key}${i + 1} | ${label ? `${label} ` : ''}${i + 1}`).join('\n');
const L = (title, from, ...todo) => [title, { from, md: todo.join('\n\n') }];

export const workbook = [
  L('1. Effective affirmations and blue cards', ['Your 9-Week Plan', 'Effective Affirmations & Blue Cards', 'The 4 rules of a good affirmation', 'Using blue cards', 'When it gets hard'],
    '## Exercise: write your 5 affirmations', 'Present tense. Positive. Specific. One line each. Then copy them onto blue cards today.', lines('affirm', 5, 'I am, number'),
    '## Exercise: 30-day check-in', 'Check each week you read your cards every morning and night.',
    '::grid cards\n|  | Week 1 | Week 2 | Week 3 | Week 4 |\n|---|---|---|---|---|\n| Read every morning | ☐ | ☐ | ☐ | ☐ |\n| Read every night | ☐ | ☐ | ☐ | ☐ |'),
  L('2. Law of Self-Discipline', ['Law of Self-Discipline', 'Habits beat willpower', 'How to build it', 'Common obstacles'],
    '## Exercise: know your hourly rate', '::grid rate\n|  | Your number |\n|---|---|\n| Yearly income goal | $ |\n| Hours you\'ll work per year (e.g., 50 hrs × 48 weeks = 2,400) |  |\n| Your hourly rate (goal ÷ hours) | $ |', 'Before you spend an hour on something, ask: "Is this worth my hourly rate?"',
    '## Exercise: 3 habits to build this month', '::grid habits\n| Habit | When (time / trigger) | How I\'ll track it |\n|---|---|---|\n|  |  |  |\n|  |  |  |\n|  |  |  |',
    '## Exercise: my biggest distractions and my plan for each', '::grid distract\n| Distraction | My plan |\n|---|---|\n|  |  |\n|  |  |\n|  |  |'),
  L('3. Law of Responsibility', ['Law of Responsibility', 'What owning it looks like', 'Responsibility builds trust'],
    '## Exercise: review a deal you lost', 'Pick a recent deal that didn\'t close. Be honest. Leave out the homeowner\'s name.', '::area lost1 | What happened?\n::area lost2 | What parts were in my control?\n::area lost3 | Which of the 7 homeowner questions did I leave unanswered?\n::area lost4 | What will I do differently next time?',
    '## Exercise: excuse check', 'Write down the excuse you hear yourself use most. Then write what you\'ll do instead.', '::line excuse1 | My go-to excuse\n::line excuse2 | What I\'ll do instead'),
  L('4. Law of Expectations', ['Law of Expectations', 'How expectations shape results', '5 ways to raise the bar'],
    '## Exercise: self-talk swap', '::grid talk\n| What I tell myself now | What I\'ll tell myself instead |\n|---|---|\n| Example: "Nobody\'s home at this time." | "The right person is home at one of the next ten doors." |\n|  |  |\n|  |  |\n|  |  |',
    '## Exercise: raise your bar this month', '::grid bar\n| Activity | What I do now | My new standard |\n|---|---|---|\n| Doors / dials per day |  |  |\n| Inspections per week |  |  |\n| Close rate |  |  |\n| Reviews per month |  |  |'),
  L('5. Law of Belief', ['Law of Belief', 'Spot your limiting beliefs', 'Build empowering beliefs', 'Keep them strong'],
    '## Exercise: flip 3 limiting beliefs', '::grid beliefs\n| Limiting belief | Evidence it\'s not true | Empowering belief |\n|---|---|---|\n| Example: "I\'m not a natural salesperson." | I did well with people in my old job. People trust me. | "Sales is a skill, and I\'m getting better every week." |\n|  |  |  |\n|  |  |  |\n|  |  |  |',
    '## Exercise: my strengths', 'List 5 things you\'re good at that help you in sales.', lines('strength', 5, 'Strength')),
  L('6. Law of Attraction', ['Law of Attraction', 'Three practices', 'Taking action'],
    '## Exercise: replace negative thoughts', '::grid thoughts\n| Negative thought | Useful replacement |\n|---|---|\n|  |  |\n|  |  |\n|  |  |',
    '## Exercise: gratitude', 'Write 3 things you\'re grateful for today. Do this every morning for a week.', lines('grateful', 3, 'Grateful for'),
    '## Exercise: this week\'s focus', '::area focus1 | The one thing I\'m focused on this week\n::area focus2 | The actions I\'ll take toward it'),
  L('7. Law of GOYA (Get Off Your Ass)', ['Law of GOYA (Get Off Your Ass)', 'Make starting easy'],
    '## Exercise: my first-door routine', '::grid routine\n|  | My plan |\n|---|---|\n| Start time |  |\n| First street / area |  |\n| Opening line |  |\n| What I do the moment I park |  |',
    '## Exercise: what keeps me in the truck?', 'List the things that slow your start, and how you\'ll beat each one.', '::grid slow\n| What slows me down | How I\'ll beat it |\n|---|---|\n|  |  |\n|  |  |\n|  |  |'),
  L('8. Creating your why statement', ['Creating Your Why Statement'],
    '## Step 1: your values', 'What matters most to you? What principles do you live by? What motivates you most?', '::area values | My values',
    '## Step 2: your passions', 'What do you enjoy most? What makes you lose track of time? What would you do even if you weren\'t paid?', '::area passions | My passions',
    '## Step 3: your skills', 'What are you good at? What skills have you built? What do people ask you for help with?', '::area skills | My skills',
    '## Step 4: find the overlap', 'Look for words that show up in more than one step. That\'s where your why lives.', '::line overlap | Words that show up more than once',
    '## Step 5: write your why', '> **TEMPLATE**\n> "I, [your name], [what you do] because [your why]."\n> Example: "I, Jane Doe, help Nebraska families protect their homes because I want my kids to see what hard work and honesty can build."', '::area why | My why statement',
    '## Check it', '- Is it clear and short?\n- Does it sound like you?\n- Does it fire you up when you read it?', 'Write it on a blue card and keep it in your truck. Read it before your first door. Share it with your manager so they can remind you on the hard days.'),
  L('9. Your goal achievement plan', ['Your Goal Achievement Plan', 'Make it SMART'],
    '## Step 1: your goal', '::area goal | My SMART goal for this year',
    '## Step 2: work backward', '::grid back\n|  | Year | Month | Week | Day |\n|---|---|---|---|---|\n| Revenue closed |  |  |  | — |\n| Jobs signed |  |  |  | — |\n| Presentations |  |  |  |  |\n| Inspections |  |  |  |  |\n| Conversations |  |  |  |  |\n| Doors / dials |  |  |  |  |',
    '## Step 3: the numbers you\'ll track', 'Pick the 3–4 numbers that tell you if you\'re on pace (for example: doors, inspections, close rate, average job).', lines('track', 4, 'Number'),
    '## Step 4: strategies', '::area strategy1 | What\'s worked best for you so far?\n::area strategy2 | Where will your jobs come from (neighborhood system, storms, referrals, Center of Influence)?',
    '## Step 5: action plan', '::grid plan\n| Action | Who | By when |\n|---|---|---|\n|  |  |  |\n|  |  |  |\n|  |  |  |\n|  |  |  |',
    '## Step 6: check your progress', '::grid progress\n| Question | My answer |\n|---|---|\n| How often will I review my numbers? |  |\n| What will I do if I fall behind pace? |  |\n| How will I celebrate hitting my goal? |  |',
    '## Notes', '::area notes | Anything else you want to remember'),
];
