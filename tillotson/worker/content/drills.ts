/**
 * The 12 Objection Drills page. Wording variants and frameworks come from the owner's layout file
 * ("The Elevated Sales Performance Platform") and are lined up with the playbook's objection chapter.
 * This is only for typed drills. Live practice keeps its own openers in scenarios.ts.
 */
export interface DrillGuide { tag: string; says: string[]; play: string; framework: string; steps: string[] }
const ART = ['Acknowledge it before you answer', 'Relate, so you are on their side of the table', 'Ask a question that moves it forward', 'Look for the real concern behind it'];

export const DRILLS: Record<string, DrillGuide> = {
  price_high: { tag: 'Money', play: 'Four-step Seal the Deal', says: ['Honestly, your price feels way too high for a roof.', 'We were shocked at that number. That’s more than we expected.', 'Whoa, that’s a lot higher than what we had in mind.'],
    framework: 'Find their number and where it came from. Tie back to what they told you matters and the Eight Key Factors. Bridge the gap in time. Then offer EZ Pay or a package drop. Never discount the same scope.',
    steps: ['Find their number', 'Tie back to the value they named', 'Bridge the gap in time', 'Offer EZ Pay or a package drop'] },
  think_about_it: { tag: 'Stall', play: 'A.R.T. and the 1-to-10 scale', says: ['We really need a couple days to think it over.', 'It’s a big decision. I just need to sleep on it.', 'Let me mull this over and get back to you next week.'],
    framework: 'Acknowledge it. Relate: you think through big decisions too. Ask where they stand from 1 to 10, then ask what would make it a 10. Whatever they name is the real question.',
    steps: ['Acknowledge it before you answer', 'Relate, so it is normal to think it over', 'Ask where they stand from 1 to 10', 'Ask what would make it a 10'] },
  three_bids: { tag: 'Comparing', play: 'Cheapest or most value', says: ['We always get three bids before hiring anyone.', 'You’re the first estimate. We have two more coming Thursday.', 'I can’t say yes until I see two other quotes.'],
    framework: 'Agree that comparing is smart. Ask how they will know they made the right choice, and whether they want the cheapest option or the most value. Then give them a fair way to compare, using the Eight Key Factors.',
    steps: ['Acknowledge that comparing makes sense', 'Ask how they will know they chose right', 'Ask if it is lowest price or most value', 'Give a fair way to compare beyond price'] },
  cheaper_contractor: { tag: 'Money', play: 'The “Why else?” play', says: ['Another company quoted us $3,100 less.', 'I got a quote yesterday that beats yours by a couple grand.', 'Why are you guys more expensive than the guy down the street?'],
    framework: 'Accept it without knocking anyone. Ask: at the exact same price, who would you pick? Then ask “Why else?” two or three times. Their answers are the value. Never knock a competitor.',
    steps: ['Acknowledge it without knocking the other company', 'Ask who they would pick at the same price', 'Ask why, then why else', 'Tie their reasons to the difference in scope'] },
  spouse: { tag: 'Authority', play: 'Never chase the third party', says: ['I can’t sign anything without running it by my spouse.', 'My partner wasn’t here today, so I need to share this tonight.', 'We make every home decision together.'],
    framework: 'Relate warmly. Find out where the person in front of you stands. Ask what they will do if their spouse says no, or offer a set time to go through it with both of them.',
    steps: ['Relate warmly, with no pressure', 'Find out where this person stands', 'Ask what happens if their spouse says no', 'Offer a set time to go through it together'] },
  no_financing: { tag: 'EZ Pay', play: 'EZ Pay or pay in full', says: ['I hate financing. We don’t take out loans for house stuff.', 'Monthly payments just feel like more debt.', 'I’d rather not get tied into a financing agreement.'],
    framework: 'Respect it and ask what is behind it. Call it EZ Pay or payment options. Explain it as a choice that keeps savings in the bank, or move cleanly to paying in full.',
    steps: ['Acknowledge how they feel about debt', 'Ask what is behind it', 'Call it EZ Pay and frame it as a choice', 'Offer paying in full just as easily'] },
  cheapest_shingles: { tag: 'Product', play: 'Protect and Improve', says: ['Just quote me the cheapest 3-tab shingles you carry.', 'We don’t need anything fancy. Give me the lowest-grade roof.', 'A shingle is a shingle, right? Just put the cheap stuff on.'],
    framework: 'Tillotson does not sell 3-tab. Find out what they want to protect and how long they plan to stay. Show what changes between the options for this house, and let them pick with a clear head.',
    steps: ['Acknowledge that cost matters', 'Ask what they want to protect, or how long they will stay', 'Explain the difference in plain words, for this house', 'Offer a real lower option without talking them down'] },
  why_tillotson: { tag: 'Company', play: 'The 60-second story', says: ['Every roofer says they’re local and quality. Why Tillotson?', 'What actually makes you different from the other 10 companies?', 'Why should I trust you guys over someone bigger or cheaper?'],
    framework: 'Ask what matters most to them in a contractor. Give a real reason you work here. In Nebraska since 1987, 100% employee-owned since 2023. Would it sound natural over the back fence?',
    steps: ['Ask what matters most to them', 'Give a real, personal reason you work here', 'Say since 1987 and employee-owned, and why it matters to them', 'Tie it back to their worry without knocking anyone'] },
  why_full_system: { tag: 'Product', play: 'The new truck', says: ['Why can’t we just swap shingles and use cheaper underlayment?', 'Does the all-GAF system actually matter, or is it just an upsell?', 'Other guys mix brands to save money. Why don’t you?'],
    framework: 'Mix one brand’s engine with another brand’s transmission, and nobody wants to cover the drivetrain. One brand from top to bottom means one company stands behind the roof. Then check they could explain it at dinner.',
    steps: ['Acknowledge that it is a fair question', 'Explain it with the truck, or something just as simple', 'Say what one brand means for this homeowner', 'Check that it made sense to them'] },
  wait_next_year: { tag: 'Timing', play: 'An honest “Why today”', says: ['It’s not leaking inside yet, so we’re pushing this to next spring.', 'Maybe we’ll revisit this next year after the holidays.', 'I’d rather wait a year and see how it holds up.'],
    framework: 'Ask what will be different by then. Go back to what the inspection photos showed and what a Nebraska winter does to it. Never invent urgency. If waiting is right for them, book a dated next step.',
    steps: ['Acknowledge the wish to wait', 'Ask what will be different next year', 'Go back to what the inspection showed', 'Give an honest reason for now, or a dated next step'] },
  why_full_replacement: { tag: 'Need', play: 'PAR results and photos', says: ['Can’t you just patch that one spot instead of replacing everything?', 'The roof still looks fine from the street to me.', 'Isn’t a full replacement overkill for a few worn shingles?'],
    framework: 'Walk the photos again: bad, good, worst. Explain the Pliability, Adhesion and Repairability results in plain words, so they can see when repair money stops making sense. Ask what they think the best step is.',
    steps: ['Acknowledge that it is a fair question', 'Go back to the photos', 'Explain the PAR (Flex, Seal, Fix) results in plain words', 'Ask what they think the best step is'] },
  match_price: { tag: 'Money', play: 'Package drop, never price', says: ['If you match their price, I’ll sign today.', 'Can you knock $2,500 off to match my other bid?', 'Meet their number and you’ve got the job.'],
    framework: 'Never lower the price for the same roof. It tells them your first number wasn’t honest. Change the scope instead, and say exactly what comes off.',
    steps: ['Acknowledge that they want to make it work', 'Hold the price on the same roof', 'Offer to change the scope and say what comes off', 'Ask for their decision on that option'] },
};
/** Objections an administrator adds later still get a drill, using the A.R.T. steps and their own openers. */
export const drillFor = (id: string, openers: string[], title: string): DrillGuide => DRILLS[id] ?? { tag: 'Objection', play: 'A.R.T. and a question', says: openers.length ? openers : [title], framework: 'Acknowledge, reply and relate, then transition with a question until the real concern comes out.', steps: ART };
