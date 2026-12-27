/* Fictional demo content only. A real backend would supply all of this. */
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

export const demoUser = { name: 'Chidera Ani', email: 'chidera@example.com' };

export function demoConversations(now = Date.now()) {
  const inc = (text, ago) => ({ from: 'them', text, at: now - ago });
  const out = (text, ago, status = 'read') => ({ from: 'me', text, at: now - ago, status });
  const file = (from, name, size, ago, status) => ({ from, file: { name, size }, at: now - ago, status });

  const list = [
    {
      id: 'adaeze', name: 'Adaeze Nwosu', hue: 285, online: true, unread: 2,
      messages: [
        out('Did the venue confirm for Saturday?', 40 * MIN),
        inc('Yes! They moved us to the garden side.', 22 * MIN),
        inc('Even better than what we booked 🙌', 3 * MIN),
        inc('Can you send me the programme when you have it?', 2 * MIN),
      ],
    },
    {
      id: 'tunde', name: 'Tunde Bakare', hue: 205, online: false, lastSeen: 'Last seen today', unread: 0,
      messages: [
        inc('Morning. How far with the proposal?', 2 * DAY + 3 * HOUR),
        out('Almost done. Just the budget page left.', 2 * DAY + 2 * HOUR),
        inc('Good. Keep it short, they never read past page four.', 2 * DAY + 2 * HOUR - MIN),
        out('Noted 😄', 2 * DAY + HOUR),
        out('I cut the history section completely.', 2 * DAY + HOUR - MIN),
        inc('Brave.', 2 * DAY + 50 * MIN),
        inc('Send it over when you are ready and I will look at it tonight.', 2 * DAY + 49 * MIN),
        file('me', 'Community Centre Proposal.pdf', 482_000, DAY + 5 * HOUR, 'read'),
        out('There you go. Page three is the one I am least sure about, so please be honest about it.', DAY + 5 * HOUR - MIN),
        inc('Reading now.', DAY + 4 * HOUR),
        inc('Page three is fine. The timeline on page two is too hopeful.', DAY + 3 * HOUR),
        out('How hopeful?', DAY + 3 * HOUR - MIN),
        inc('“Finished before the rains” hopeful.', DAY + 3 * HOUR - 2 * MIN),
        out('Fair. I will push it to October.', DAY + 2 * HOUR),
        file('them', 'Tunde notes.docx', 38_500, 5 * HOUR),
        inc('Marked up a few lines for you.', 5 * HOUR - MIN),
        out('Thank you, this is really helpful.', 4 * HOUR, 'read'),
      ],
    },
    {
      id: 'zainab', name: 'Zainab Bello', hue: 335, online: true, unread: 0,
      messages: [
        inc('Are we still on for lunch?', 3 * HOUR),
        out('Yes. 1pm at the usual place.', 2 * HOUR, 'delivered'),
      ],
    },
    {
      id: 'seun', name: 'Oluwaseun Adebayo-Richardson', hue: 165, online: false, lastSeen: 'Last seen yesterday', unread: 0,
      messages: [
        inc('I found your notebook in the back seat.', DAY + HOUR),
        out('Oh thank God. I thought it was gone for good.', DAY),
      ],
    },
    {
      id: 'ifeoma', name: 'Ifeoma Eze', hue: 35, online: false, lastSeen: 'Last seen this week', unread: 0,
      messages: [inc('Happy birthday again! I hope the cake survived the trip.', 4 * DAY)],
    },
    { id: 'david', name: 'David Mensah', hue: 250, online: false, lastSeen: 'Last seen recently', unread: 0, messages: [] },
  ];

  let n = 0;
  list.forEach(c => c.messages.forEach(m => { m.id = 'm' + (++n); }));
  return list;
}
