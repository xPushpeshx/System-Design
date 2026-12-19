SD.q({
  id: 'page-viewers',
  story: `Think of a lifeguard who wants to know how many children are in the pool. Counting them at the entrance does not work, because some leave through the back gate and nobody tells him. So every few minutes he blows a whistle and everybody raises a hand. Who raises a hand is in the pool. Who did not raise it in the last two rounds has gone home. The number is never perfect, but it corrects itself, whatever the children do.`,
  core: `People arrive with a clear signal: they open the page. <b>They leave without one.</b> The laptop is closed, the train enters a tunnel, the browser crashes. If you count up on arrival and down on departure, every missed departure stays in the number forever. The second difficulty is not technical. This number is shown next to a "Book now" button and puts pressure on people, so you must be able to say exactly what it means, and it must be true.`,
  clarify: [
    { q: `What exactly does "looking at this page now" mean?`, a: `The page was open and visible on someone's screen within the last 75 seconds.`, why: `You need a sentence like this before you can build anything. It gives us the expiry time, and it is what we could show to a regulator.` },
    { q: `How exact must the number be?`, a: `Right for small numbers. A few percent off is fine for large ones.`, why: `"2 people" must not be 5. But 1,180 or 1,200 makes no difference. This permits estimating methods for big pages. See [[probabilistic]].` },
    { q: `Does one person with three tabs count once?`, a: `Yes.`, why: `We count visitors and not tabs, so we need an id per browser and must remember ids. A plain number is not enough.` },
    { q: `How fresh must it be, and should it move by itself?`, a: `An update every 30 seconds is fine.`, why: `Then we need no open connection. The answer to the regular signal can carry the number.` },
    { q: `How many people and pages?`, a: `2 million visitors at once on 500,000 pages. The most popular page has 100,000.`, why: `Most pages have a handful of viewers. The total number of signals is what costs us, and not one single page.` },
    { q: `Do we show the number on every page?`, a: `Only from 3 people up, and never for pages where it could mislead.`, why: `"1 person is looking at this" is you. Rules for display belong in the design, since they decide whether the number is honest.` }
  ],
  fr: [`Show how many different visitors have this page open now.`, `Update the number while the page stays open.`, `Stop counting someone within about 75 seconds after they leave.`, `Do not count bots or hidden tabs.`, `Let the business set when the number is shown.`],
  out: [`Showing <em>who</em> is looking (that is presence, see [[q:chat-app|chat application]])`, `Reports about page views per day (see [[q:web-analytics|web analytics]])`, `How many rooms are left, which must be exact (see [[q:hotel-booking|hotel booking]])`],
  nfr: [
    { k: 'No effect on the page', v: 'The page loads equally fast with or without the number', why: 'It is decoration. If the counter is broken, people must still be able to book.' },
    { k: 'Speed of the signal', v: 'Under 50 ms at the server for 99%', why: 'It is a tiny request, sent 67,000 times a second. Slow ones pile up.' },
    { k: 'Accuracy', v: 'Exact up to 50,000 visitors per page, within about 2% above', why: 'A false small number is noticed, and can be against the law. A large one is read as "a lot".' },
    { k: 'Privacy', v: 'No names, and nothing kept longer than a few minutes', why: 'To know how many, we do not need to know who. What you do not store cannot leak.' }
  ],
  est: {
    inputs: [
      { k: 'now', l: 'Visitors on the site at the same time', v: 2e6, min: 100, max: 1e8 },
      { k: 'beat', l: 'Seconds between two signals', v: 30, min: 5, max: 300 },
      { k: 'hot', l: 'Visitors on the most popular page', v: 1e5, min: 10, max: 2e7 },
      { k: 'bytes', l: 'Memory for one visitor in a sorted set', v: 100, min: 50, max: 300, u: 'B' },
      { k: 'miss', l: 'Signals that may be lost before we remove someone', v: 2, min: 1, max: 10 }
    ],
    rows: [
      { l: 'Signals per second', f: v => v.now / v.beat, n: 'The main cost of the whole feature. Asking every 10 seconds instead of 30 would triple it.' },
      { l: 'Seconds until someone who left is removed', f: v => v.beat * (v.miss + 0.5), u: 's', n: 'Room for the lost signals plus half a round for delays. This is how old the truth can be.' },
      { l: 'Memory for all pages', f: v => v.now * v.bytes, u: 'B', n: 'Fits easily on one machine. We use a few for speed and safety.' },
      { l: 'Signals per second for the hottest page', f: v => v.hot / v.beat, n: 'All on one key, so on one Redis machine. A few thousand a second is fine.' },
      { l: 'Memory for the hottest page, exact', f: v => v.hot * v.bytes, u: 'B', n: 'One id for each visitor.' },
      { l: 'Memory for that page as a HyperLogLog', f: v => 3 * 12288, u: 'B', n: 'Three sketches of at most 12 KB, one per minute. It stays this small with ten million visitors.' }
    ],
    so: `The whole state is about 200 MB, so memory is no concern. <b>The cost is 67,000 tiny requests a second, all day, for a number that nobody needs.</b> This makes the time between signals the most important setting. The sketch saves a lot for one giant page (36 KB instead of 10 MB), but 10 MB is not a problem either. So start with exact sets, and keep the sketch for pages that are far larger.`
  },
  api: [
    { sig: `POST /v1/pages/{pageId}/here\n{ "visitor": "v_8f2c..." }\n-> 200 { "viewers": 14, "show": true, "nextInSeconds": 31 }`, d: `"I am here." The answer brings the current number, so one small request does both jobs. <code>nextInSeconds</code> lets the server slow all browsers down if it is under pressure.` },
    { sig: `GET /v1/pages/{pageId}/viewers\n-> 200 { "viewers": 14, "asOf": "..." }`, d: `Only reads, without counting the caller. For internal screens, such as a list of the busiest pages.` },
    { sig: `GET /internal/rules/{pageId}\n-> { "minimum": 3, "text": "people viewed this page in the last minute" }`, d: `What may be shown, and with which words. Kept apart from the counting, so the legal team can change a sentence without a release.` }
  ],
  data: [
    { t: 'viewers:{page_id}', store: 'Redis sorted set', cols: [['member', 'visitor id', 'Random, made by the browser'], ['score', 'time of the last signal', 'Server time'], ['expiry', '75 seconds', 'For the whole key, renewed by each signal']], why: `A sorted set keeps each member once and sorts by score. "Remove everyone older than 75 seconds" is one quick command, and so is counting the rest.` },
    { t: 'sketch:{page_id}:{minute}', store: 'Redis HyperLogLog', cols: [['value', 'up to 12 KB', 'Cannot list or remove visitors'], ['expiry', '3 minutes']], why: `Only for giant pages. One sketch for each minute, because a sketch cannot forget a single person. We forget whole minutes instead.` },
    { t: 'display_rules', store: 'PostgreSQL, cached in each server', cols: [['page_type', 'text, primary key'], ['minimum', 'int', 'Below this, show nothing'], ['text_key', 'text'], ['enabled', 'boolean', 'A switch to turn everything off']], why: `The wording and the limits are a business and legal decision. A row in a table can be changed in a minute and leaves a trace.` },
    { t: 'viewer_samples', store: 'Analytics store', cols: [['page_id, minute', 'key'], ['viewers', 'int']], why: `One number per page and minute, without any ids. It lets you prove later what was shown and why.` }
  ],
  evolve: [
    { n: 'Plus one, minus one', how: `Add 1 when the page opens, subtract 1 when it closes. One number per page in Redis.`, breaks: `The "closed" message often never arrives, because phones stop pages without warning. After a week the page says 300 people are looking, at four in the morning. And there is no way to find out which of them are real.` },
    { n: 'A row with "last seen" in the database', how: `Each browser sends a signal every 30 seconds. It updates <code>last_seen</code> in a table. The number is a count of rows from the last 75 seconds.`, breaks: `It is correct now and heals itself. But 67,000 updates a second on a disk, for data that is worthless after a minute, will wear out the database that also holds your bookings.` },
    { n: 'The same idea in memory', how: `One Redis sorted set per page with visitor id and time. Each signal adds or renews, removes old ones, and counts, in one step. The answer carries the number.`, breaks: `Good for nearly every site. With ten million people on one page (a product launch or a world cup final), one key becomes large, and one machine gets all of its 330,000 signals a second.` },
    { n: 'Sketches for giant pages', how: `Above 50,000 visitors, switch to a HyperLogLog per minute. Each server collects its signals for one second and sends them together. The size stays fixed, and the number is about 1% off.`, breaks: `Good for any size. What remains is not a question of scale: is the number honest, and does it help people or push them?` }
  ],
  diagram: {
    nodes: [
      { id: 'web', l: 'Browser', kind: 'client', c: 0, r: 1.2, d: `Sends "I am here" when the page opens and then about every 30 seconds, as long as the tab is visible. It shows the number from the answer.`, x: `The signals stop, and the visitor disappears from the count after 75 seconds. No goodbye is needed.` },
      { id: 'page', l: 'Product page', kind: 'service', c: 1, r: 0, d: `Delivers the normal page, often from a CDN. It does not contain the number, since a cached copy would show the same old number to everyone.`, x: `No page, so no viewers. This part does not depend on the counter in any way.` },
      { id: 'lb', l: 'Load balancer', kind: 'lb', c: 1, r: 1.2, d: `Spreads the signals over the copies of the service, and drops callers that send far too many.`, x: `The number vanishes from the page and everything else works. Run two or more, as always.` },
      { id: 'here', l: 'Viewer service', kind: 'service', c: 2, r: 1.2, d: `Handles a signal: rejects known bots, updates the set for the page, counts, applies the display rules and answers.`, x: `Other copies take over, since it holds no state except for small caches.` },
      { id: 'rules', l: 'Display rules', kind: 'db', c: 2, r: 0, d: `From which number on we show something, with which text, and for which types of page. Kept in the memory of each server for a minute.`, x: `The servers continue with the last rules they know. A new server without any rules shows nothing, which is the safe side.` },
      { id: 'sets', l: 'Visitor sets', kind: 'cache', c: 3, r: 0.6, d: `One sorted set per page in Redis, spread over a few machines by page id. Every entry is at most 75 seconds old.`, x: `All numbers of these pages are gone. After one round of signals, 30 seconds, they are complete again. No backup is needed.` },
      { id: 'sketch', l: 'Sketches for\ngiant pages', kind: 'cache', c: 3, r: 1.8, d: `A HyperLogLog for each giant page and minute. It estimates the number of different visitors with a small fixed size.`, x: `Giant pages show no number for a minute or two. They heal by themselves like the sets.` },
      { id: 'q', l: 'Sampled counts', kind: 'queue', c: 2, r: 2.6, d: `Once a minute, the number for each page that was shown goes here, without visitor ids.`, x: `The history has a gap. Nothing that visitors see is affected.` },
      { id: 'stats', l: 'History', kind: 'db', c: 3, r: 2.9, d: `Numbers per page and minute. Used to compare with other sources, to find errors, and to prove what was shown.`, x: `No new reports until it returns. The queue keeps the samples.` }
    ],
    edges: [['web', 'page', 'open page'], ['web', 'lb', 'I am here'], ['lb', 'here'], ['here', 'rules', 'may we show?'], ['here', 'sets', 'renew, count'], ['here', 'sketch', 'giant pages'], ['here', 'q', 'each minute', 1], ['q', 'stats', 'store', 1]],
    flows: [
      { n: 'Someone opens the page', steps: [['web', 'page', 'Ana opens hotel 77. The page comes from a CDN in 80 ms, without any number.'], ['web', 'lb', 'After the page is visible, the browser sends "here" with its random id.'], ['lb', 'here', 'Any copy of the service takes it.'], ['here', 'sets', 'In one step: Ana gets the current time, visitors older than 75 seconds are removed, and the rest is counted. The answer is 14.'], ['here', 'rules', '14 is above the minimum of 3, so the number may be shown.'], ['web', 'lb', 'The browser receives 14 and shows the line. If this takes more than a second, it shows nothing.']] },
      { n: 'Someone leaves without saying so', steps: [['web', 'lb', 'Ben\'s last signal is sent at 12:00:00. Then he closes his laptop.'], ['here', 'sets', 'At 12:00:30 nothing comes from him. He still counts, as one lost signal is normal.'], ['web', 'lb', 'At 12:01:16 Ana\'s browser sends her next signal.'], ['here', 'sets', 'While handling it, the service removes everyone from before 12:00:01. Ben is gone, and the answer is 13.']] },
      { n: 'A page becomes huge', steps: [['web', 'lb', 'A famous person shares the page, and 10 million people open it.'], ['lb', 'here', 'The signals are spread over all copies of the service.'], ['here', 'sets', 'The set passes 50,000 entries, so the service marks the page as giant.'], ['here', 'sketch', 'From now on each server collects ids for one second and adds them to the sketch of this minute in one command.'], ['here', 'q', 'The number is calculated once per second in each server and used for all answers.']] }
    ]
  },
  deep: [
    { t: 'Signals instead of goodbyes', h: `<p>Why not simply send a message when the page closes? Browsers offer events for this, and even a special call, <code>sendBeacon</code>, that tries to deliver a last message. But a phone may stop a page in the background without running any of your code. A crash or an empty battery sends nothing at all. So a goodbye can make the number <em>better</em>, but you can never <em>rely</em> on it.</p><p>The pattern that works everywhere is a <b>[[heartbeats|heartbeat]] with an expiry</b>: "I am here, and this is valid for 75 seconds." Silence means gone. Nobody has to clean up, and every error disappears by itself.</p><p>The two times belong together. If the signal comes every 30 seconds, an expiry of 31 seconds would be too short: one delayed request and the person flickers in and out. Allow for two lost signals plus some delay: 75 seconds.</p><p>There is a trap with the goodbye message. Ana has the page open in two tabs, which share one visitor id. She closes one tab, and the goodbye removes her, although she is still looking at the other one. Half a minute later she is back. If you want goodbyes, give each tab its own number too. We do without them, and accept that someone who left is counted for up to 75 seconds.</p>` },
    { t: 'One atomic step in Redis', h: `<p>For each signal we need four commands: renew the visitor, remove the old ones, count, and set an expiry for the whole key. Sending them one by one costs four trips over the network, and other signals can come in between. A small script runs them together on the Redis machine. Redis runs one script at a time, so the result is consistent.</p><p>The details have reasons:</p><ul><li>The <b>time</b> comes from the Redis server and not from the browser. Clocks of visitors are wrong by hours.</li><li>The <b>expiry of the key</b> removes sets of pages that nobody visits any more. Without it, the last visitor of each page would stay in memory forever, since we clean up only when a signal comes.</li><li>All keys in one script must be on the same machine in a Redis cluster. Here it is only one key.</li></ul><p>Cost: adding to a sorted set takes time that grows with the logarithm of its size, so 100,000 visitors are no problem. The removal costs as much as there are entries to remove, usually one or two.</p>`, code: `-- KEYS[1] = viewers:77   ARGV[1] = visitor id   ARGV[2] = 75 (seconds)\nlocal now = tonumber(redis.call('TIME')[1])\nlocal ttl = tonumber(ARGV[2])\nredis.call('ZADD', KEYS[1], now, ARGV[1])                -- add, or renew the time\nredis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - ttl) -- silent for too long\nredis.call('EXPIRE', KEYS[1], ttl)                       -- forget empty pages\nreturn redis.call('ZCARD', KEYS[1])                      -- how many are left` },
    { t: 'Counting millions in 12 kilobytes', h: `<p>A <b>HyperLogLog</b> answers "about how many different ones did I see?" without remembering them. The idea: turn each id into a random-looking number. If you have seen a number that starts with ten zeros, you have probably seen about a thousand different ids, since only one in 1,024 starts that way. Many small groups of such observations are averaged, which makes the result stable. In Redis it needs at most 12 KB and has a typical error of 0.81%.</p><p>The same id always gives the same number, so repeated signals change nothing. This is what we want.</p><p>What it <b>cannot</b> do: remove somebody. "Now" needs forgetting. So use one sketch per minute and ask for the union of the current and the previous one. <code>PFCOUNT</code> with two keys does that, and counts a visitor once even if they are in both. The result means "seen in the last one to two minutes", which is a slightly wider window than 75 seconds. Say so in the definition.</p><p>When should you use it? The estimate gives the honest answer: with 100,000 visitors the exact set takes 10 MB. That is nothing. Use the sketch if you have millions on one page, or if you also want "different visitors today" for each of your 500,000 pages. Choosing it earlier is a way to show knowledge, and not a way to solve a problem.</p>` },
    { t: 'Is the number true?', h: `<p>In 2019 the British competition authority (CMA) got six hotel booking sites to change how they sell. One of its points was the line about other people looking at the same hotel. It may rush people into a decision, and it hides that the others may be searching for <em>different dates</em>. They are then no competition for your room at all.</p><p>So think about the sentence and not only about the number:</p><ul><li>"14 people are looking at this hotel now" is true only if you removed bots, hidden tabs and your own staff.</li><li>"14 people viewed this page in the last minute, for any date" is less exciting, and says what you really measured.</li><li>Never invent a number, round up, or add a "minimum of 5". It is a lie, and in many countries it is against the law.</li></ul><p><b>Bots</b> can be a large part of the traffic on a hotel page. Many never run JavaScript, so they send no signals. Others do, so compare with your list of known bots, and ignore visitors with impossible behaviour such as 500 pages at once.</p><p><b>Hidden tabs</b> are not looking. The Page Visibility API tells you when a tab goes to the background. Stop the signals then.</p><p>As a developer you may be the only one in the room who knows what the number really counts. Say it.</p>` }
  ],
  decisions: [
    { q: `How do we notice that someone has left?`, options: [{ n: 'A goodbye message', good: 'Immediate, and no repeated signals.', bad: 'Often never sent. Errors add up forever.' }, { n: 'Signals with an expiry', good: 'Works after crashes and lost networks. Heals itself.', bad: 'Constant traffic, and up to 75 seconds late.' }, { n: 'An open connection', good: 'The server sees the end of most connections quickly.', bad: 'Two million open connections, and dead ones still need a time limit.' }], pick: 1, why: `Being a minute late does not matter. Being wrong forever does.`, flip: `If the page already has a WebSocket for something else, such as live prices, use it: count connections, and let its own still-alive check do the rest.` },
    { q: `Exact set or sketch?`, options: [{ n: 'Sorted set', good: 'Exact. Removes single visitors.', bad: 'Memory grows with the number of visitors.' }, { n: 'HyperLogLog', good: 'At most 12 KB, whatever the size.', bad: 'About 1% off, and it can only forget whole minutes.' }], pick: 0, why: `All pages together need 200 MB. There is no reason to accept an error.`, flip: `For pages with millions of visitors, or for counting different visitors over days, take the sketch.` },
    { q: `How does the browser get new numbers?`, options: [{ n: 'In the answer to each signal', good: 'No extra request and no open connection.', bad: 'Updates only every 30 seconds.' }, { n: 'Pushed by the server', good: 'Moves at once.', bad: 'Open connections for two million people, for decoration.' }], pick: 0, why: `The signal has to be sent anyway. Let it bring something back.`, flip: `In an auction or a live show, where the number is part of the excitement, push it. See [[q:likes-counter|likes with live updates]].` }
  ],
  failures: [
    { if: `A Redis machine is lost with all its sets.`, then: `A replica takes over, or an empty machine starts. Either way, all visitors send a signal within 30 seconds, and the sets are complete again. In the meantime the numbers are too low, so show nothing for the first 60 seconds after a start. It is better to be silent than wrong.` },
    { if: `Redis is slow, and each signal takes 3 seconds.`, then: `The service stops waiting after 100 ms and answers "show nothing, come back in 120 seconds". The last part is important. It takes three quarters of the load away, and the browsers do it for us.` },
    { if: `After a short failure, all browsers send their signals in the same second.`, then: `The load comes in waves every 30 seconds. Each browser adds a random part of up to 5 seconds to its waiting time, and the waves spread out within some minutes.` },
    { if: `Someone writes a script that sends 10,000 signals with invented ids to make a hotel look popular.`, then: `Limit signals per network address, and sign the visitor id when the page is delivered, so that invented ones are refused. Compare with the real page views: 10,000 viewers and 50 page loads do not fit together.` },
    { if: `The counter service is completely down.`, then: `The browser gets no answer within a second and shows no line. The page was already there. Test this on purpose, because "decoration" that blocks the page is a classic cause of outages.` }
  ],
  mistakes: [
    { m: `Counting up when the page opens and down when it closes.`, fix: `Many goodbyes never arrive. Use signals that expire.` },
    { m: `Letting the expiry be equal to the time between signals.`, fix: `One late request and people flicker. Allow two lost signals plus some delay.` },
    { m: `Writing every signal to the main database.`, fix: `It is temporary data. Keep it in memory, where losing it costs 30 seconds.` },
    { m: `Putting the number in the HTML of a cached page.`, fix: `Everyone then sees a number from ten minutes ago. Load it separately.` },
    { m: `Starting with HyperLogLog and Kafka.`, fix: `Do the multiplication. 2 million visitors times 100 bytes is 200 MB.` },
    { m: `Adding a few viewers to make the page look busy.`, fix: `Refuse. Write down what the number means, and show nothing when it is small.` }
  ],
  lld: {
    zoom: `We open the <b>Viewer service</b> box. Redis does the counting in one script, which the deep dive shows. The service decides everything around that call: whose signal counts at all (signed ids, bots), when a page becomes "giant" and switches to batched sketches, what to do when Redis is slow, whether the number may be shown, and when the browser should come back. Redis, the display rules and the bot list stay outside behind small interfaces. The minute samples for the history are a side path and are not shown.`,
    flow: [
      `The browser sends "I am here" for hotel 77. The controller calls <code>ViewerService.here(pageId, signedVisitor, userAgent, ip)</code>.`,
      `<code>VisitorIds.verify</code> checks the signature that the page added when it was delivered, and returns the random visitor id. An invented id, or a caller that <code>BotFilter</code> recognises, is not counted and gets an answer that shows nothing.`,
      `For a normal page, <code>ViewerCounter.renewAndCount(page, visitor, 75 s)</code> runs the Redis script: renew, remove the silent, count. If the count passes 50,000, the page is added to <code>giantPages</code>.`,
      `For a giant page, <code>GiantPageBatcher.add</code> only puts the id in a local set, and <code>estimate</code> returns the number computed in the last second. Once a second, <code>flush</code> sends each page's ids with one command and reads the count over the last two minutes.`,
      `If Redis is slow or down, the counter throws <code>CounterUnavailable</code> after 100 ms. The service answers "show nothing, come back in about 120 seconds", which takes most of the load off Redis.`,
      `<code>RuleSource.ruleFor(page)</code> gives the minimum and the switch. 14 is above 3, so <code>HereResponse</code> carries 14, <code>show = true</code>, and a next signal time of 30 seconds plus a random 0 to 5, so the waves spread out.`
    ],
    classes: [
      { n: 'ViewerService', kind: 'class', role: `Handles one signal: who counts, which counting path, what to show, when to come back. It keeps only the small set of giant pages.`, has: ['ViewerCounter counter', 'GiantPageBatcher giant', 'RuleSource rules', 'VisitorIds ids', 'BotFilter bots', 'RandomGenerator random', 'Set<String> giantPages'], does: ['HereResponse here(String pageId, String signedVisitor, String userAgent, String ip)'] },
      { n: 'HereResponse', kind: 'record', role: `The answer to a signal. <code>viewers</code> is null whenever nothing may be shown, so the browser cannot show a hidden number by mistake.`, has: ['Integer viewers', 'boolean show', 'int nextInSeconds'] },
      { n: 'DisplayRule', kind: 'record', role: `What legal and the business decided for this kind of page, cached for a minute.`, has: ['int minimum', 'String textKey', 'boolean enabled'] },
      { n: 'ViewerCounter', kind: 'interface', role: `The exact path: the Lua script on one sorted set per page. Throws <code>CounterUnavailable</code> after 100 ms instead of waiting.`, does: ['long renewAndCount(String pageId, String visitorId, Duration ttl)'] },
      { n: 'GiantPageBatcher', kind: 'class', role: `For giant pages: collects ids for one second, sends them in one command per page, and keeps the last estimate for every answer in that second.`, has: ['SketchStore sketches', 'Clock clock', 'ConcurrentHashMap<String, Set<String>> pending', 'ConcurrentHashMap<String, Long> lastEstimate'], does: ['void add(String pageId, String visitorId)', 'long estimate(String pageId)', 'void flush()'] },
      { n: 'SketchStore', kind: 'interface', role: `HyperLogLogs in Redis, one per page and minute, each expiring after 3 minutes.`, does: ['void addAll(String pageId, long minute, Collection<String> visitorIds)', 'long countLastTwoMinutes(String pageId, long minute)'] },
      { n: 'VisitorIds', kind: 'interface', role: `Checks the signed visitor id (an HMAC added when the page was delivered), so a script cannot invent 10,000 viewers.`, does: ['Optional<String> verify(String signedVisitor)'] },
      { n: 'BotFilter', kind: 'interface', role: `Known bots and impossible behaviour, such as 500 pages at once from one address.`, does: ['boolean isBot(String userAgent, String ip)'] },
      { n: 'RuleSource', kind: 'interface', role: `Display rules from PostgreSQL, cached in memory. With no rule known, it returns "disabled", the safe side.`, does: ['DisplayRule ruleFor(String pageId)'] }
    ],
    patterns: [
      { p: '[[behavioural-patterns|Strategy]] chosen at run time', where: 'Exact ViewerCounter or GiantPageBatcher, per page', why: `The decision "Exact set or sketch?" picked exact sets, with sketches for pages far larger. The service switches strategy per page when the count passes 50,000, so one viral page changes path while 499,999 others stay exact.` },
      { p: 'Fail silent, with back-off', where: 'The catch of CounterUnavailable in here()', why: `The number is decoration. The first quality goal says the page must not notice the counter. Answering "show nothing, come back in 120 seconds" turns every browser into part of the load shedding.` },
      { p: '[[testable-code|Dependency injection]]', where: 'All collaborators, including RandomGenerator', why: `Tests pass a counter that throws, a rule with minimum 3, and a random generator that returns 0, and check each answer exactly.` }
    ],
    code: { lang: 'Java 21', src: `public final class ViewerService {
  private static final Duration TTL = Duration.ofSeconds(75);   // two lost signals plus some delay
  private static final int BEAT_S = 30, JITTER_S = 5, BACKOFF_S = 120;
  private static final long GIANT_AT = 50_000;
  private final ViewerCounter counter;
  private final GiantPageBatcher giant;
  private final RuleSource rules;
  private final VisitorIds ids;
  private final BotFilter bots;
  private final RandomGenerator random;
  private final Set<String> giantPages = ConcurrentHashMap.newKeySet();

  public ViewerService(ViewerCounter counter, GiantPageBatcher giant, RuleSource rules,
                       VisitorIds ids, BotFilter bots, RandomGenerator random) {
    this.counter = counter; this.giant = giant; this.rules = rules;
    this.ids = ids; this.bots = bots; this.random = random;
  }

  public HereResponse here(String pageId, String signedVisitor, String userAgent, String ip) {
    Optional<String> visitor = ids.verify(signedVisitor);       // invented ids are refused
    if (visitor.isEmpty() || bots.isBot(userAgent, ip)) return hidden(BEAT_S);
    long viewers;
    try {
      if (giantPages.contains(pageId)) {
        giant.add(pageId, visitor.get());                       // sent with others once a second
        viewers = giant.estimate(pageId);                       // computed once a second, shared
      } else {
        viewers = counter.renewAndCount(pageId, visitor.get(), TTL);   // one atomic Redis script
        if (viewers > GIANT_AT) giantPages.add(pageId);         // switch this page to sketches
      }
    } catch (CounterUnavailable slowOrDown) {
      return hidden(BACKOFF_S);                                 // the page never waits for decoration
    }
    DisplayRule rule = rules.ruleFor(pageId);
    boolean show = rule.enabled() && viewers >= rule.minimum(); // "1 person" is you: show nothing
    return new HereResponse(show ? Integer.valueOf((int) viewers) : null, show, nextBeat(BEAT_S));
  }

  private HereResponse hidden(int seconds) { return new HereResponse(null, false, nextBeat(seconds)); }

  private int nextBeat(int base) { return base + random.nextInt(JITTER_S + 1); }  // spreads the waves
}

public record HereResponse(Integer viewers, boolean show, int nextInSeconds) {}

public final class GiantPageBatcher {
  private final SketchStore sketches;
  private final Clock clock;
  private final ConcurrentHashMap<String, Set<String>> pending = new ConcurrentHashMap<>();
  private final ConcurrentHashMap<String, Long> lastEstimate = new ConcurrentHashMap<>();

  public GiantPageBatcher(SketchStore sketches, Clock clock) { this.sketches = sketches; this.clock = clock; }

  public void add(String pageId, String visitorId) {
    pending.compute(pageId, (k, set) -> {                       // runs under the lock for this key
      Set<String> s = set != null ? set : new HashSet<>();
      s.add(visitorId);
      return s;
    });
  }

  public long estimate(String pageId) { return lastEstimate.getOrDefault(pageId, 0L); }

  /** Called once a second by one scheduler thread. */
  public void flush() {
    long minute = clock.instant().getEpochSecond() / 60;
    for (String pageId : pending.keySet()) {
      Set<String> batch = pending.remove(pageId);               // later signals start a new set
      if (batch == null || batch.isEmpty()) continue;
      sketches.addAll(pageId, minute, batch);                   // one PFADD per page per second
      lastEstimate.put(pageId, sketches.countLastTwoMinutes(pageId, minute)); // PFCOUNT of 2 keys
    }
  }
}` },
    conc: `<p>Hundreds of request threads call <code>here</code> at once. <code>ViewerService</code> has <code>final</code> fields and one shared changing thing, <code>giantPages</code>, a concurrent set. Two threads may both add the same page; adding twice is harmless. The injected <code>RandomGenerator</code> must be safe to share, for example a per-thread one.</p><p>In <code>GiantPageBatcher</code>, <code>add</code> uses <code>compute</code>, which runs under the map's lock for that one key, and <code>flush</code> takes a page's set with <code>remove</code>, which uses the same lock. So an id is either in the set that is flushed now or in a new set for the next second; it can never be added to a set that has already been sent. The inner <code>HashSet</code> is touched only under that lock, and after removal only by the flushing thread. <code>lastEstimate</code> is written by one thread and read by many, which a <code>ConcurrentHashMap</code> handles.</p><p>Across servers there is no coordination at all: the Redis script runs alone on its machine, and adding the same id to a HyperLogLog twice changes nothing.</p>`,
    extend: `<p>The same-dates twist changes only the exact path: <code>ViewerCounter</code> gets the nights and renews one set per night, and the service passes the dates through. The no-identifier twist swaps <code>ViewerCounter</code> for a window counter and drops <code>VisitorIds</code>. In both, <code>here()</code> keeps its order of checks, the Open-Closed idea from [[solid]].</p><p>What we did not build: switching a giant page back to exact sets when it shrinks, and the 60-second silence after a Redis restart from the failure list. The first is a second threshold with some distance from 50,000 so a page does not flip back and forth; the second is a small "warm since" value from the counter. Both are easy to add when someone needs them, and leaving them out keeps the main path short.</p>`,
    test: `<p>Unit tests use fakes for all five collaborators and a random generator that returns 0. One behaviour per test: an invalid signature is not counted and shows nothing; a bot is not counted; 2 viewers with a minimum of 3 gives <code>viewers = null</code>; a counter that throws gives <code>nextInSeconds = 120</code>; a count of 50,001 moves the next signal for that page to the batcher; a disabled rule hides even 1,000 viewers.</p><p>For the batcher: 1,000 adds from 8 threads during a flush, and every id ends in exactly one batch. With a real Redis in a container, test the script: 100 visitors, stop 40, move time on by 75 seconds, and the count is 60.</p>`
  },
  twists: [
    { q: `Now legal says the line must count only people looking at the same dates as you.`, a: `Go back to <b>Understand</b>, because the definition sentence changes, and then to <b>Contract</b>. The key is no longer the page. The browser sends its check-in and check-out dates with each signal, and the service adds the visitor to one sorted set per hotel and night, such as <code>viewers:77:2027-06-04</code>. A three-night stay renews three sets. To answer "how many look at any of your nights", take the union of those sets, removing old entries first, and count the different ids. Signals carry a little more data and memory grows with the length of stays, still a few hundred MB. The expiry, the script idea and the display rules stay.` },
    { q: `Now there are 20 million visitors at once, and product wants a signal every 10 seconds.`, a: `Go back to <b>Size</b>. Signals jump from 67,000 to 2 million a second, 30 times more, for the same number on screen. First push back: ask whether 10 seconds changes any decision. If it stays, the path flips for all pages, not only giant ones. Each viewer server collects signals for one second, groups them by page, and sends one command per page with all the ids. Redis then sees one call per page per server per second instead of one per visitor. The Redis cluster grows to many machines split by page id. The expiry rule, the display minimum and failing silently stay.` },
    { q: `Now a privacy rule says we may not give visitors any identifier, even a random one, without consent, and most refuse.`, a: `Go back to <b>Understand</b>. Without an id we cannot count one person with three tabs once, so the definition must honestly become "open views of this page". The sorted sets disappear. Instead, each visible tab adds 1 to a counter for the current 30-second window of that page, such as <code>views:77:window-1234</code>, with a short expiry. The number shown is the last complete window. Nothing about a visitor is stored at all. Bots are harder to remove without ids, so rely on limits per network address. Raise the display minimum a little, since the number is rougher. The signal timing and the rule that the page never waits stay.` }
  ],
  pitch: `First I define it: different visitors whose page was visible in the last 75 seconds. People do not reliably tell us when they leave, so each browser sends a small signal every 30 seconds while the tab is visible, and silence means gone. Each page has a sorted set in Redis with visitor ids and the time of the last signal. One script renews the visitor, removes everyone older than 75 seconds and counts the rest. The answer to the signal carries the number, so we need no open connections. For 2 million visitors that is 67,000 signals a second and about 200 MB. If Redis loses everything, it is complete again after 30 seconds, so there is no backup. For a page with millions I would use a HyperLogLog per minute. The page never waits for the number. And we show it only from 3 people up, with bots removed and with words that say what we really counted.`,
  asks: [
    { q: `Why 30 seconds and not 5?`, a: `Cost. At 5 seconds it would be 400,000 requests a second instead of 67,000, and phones would use more battery. Nobody's decision depends on whether a person left 20 or 70 seconds ago. The server sends the waiting time in each answer, so we can change it without a release.` },
    { q: `What if two servers handle signals for the same page at the same time?`, a: `They don't keep any numbers themselves. Both call the script on the same Redis machine, and it runs one after the other. So the servers need no agreement between them.` },
    { q: `Why not count with the analytics tool we already have?`, a: `It usually knows page views and not presence, and it's often some minutes behind. If it has a "users right now" function with an API, I would check its definition and its limits first. Not building something is a good result.` },
    { q: `How do you test that the number is right?`, a: `I start a known number of automatic browsers on a test page, say 100, and check that it shows 100. Then I kill 40 of them without closing, and after 75 seconds it must show 60. In production I compare with page views: viewers should be about page loads per second times the average time on the page.` },
    { q: `The marketing team wants to show "in the last 24 hours" instead, because the number is larger. What do you say?`, a: `Technically it's easy, with one sketch per hour and the union of 24. I'd ask that the text says "in the last 24 hours" just as large as the number. And I'd ask the legal team before we go live, not after.` },
    { q: `Do you need consent for the visitor id?`, a: `That depends on the country, so I would ask. I make it easy to say yes: the id is random, is used for nothing else, changes every day, and is deleted after a minute or so. It isn't connected to the account. If the person refuses, we don't count them.` }
  ],
  quiz: [
    { q: `Why does a counter with +1 and -1 become wrong over time?`, o: ['Redis cannot subtract', 'Some departures are never reported, and nothing corrects them', 'Two people cannot arrive at once', 'The number grows until it no longer fits in the memory of one server'], a: 1, why: `Each missing -1 stays in the number. Signals with an expiry forget errors by themselves.` },
    { q: `Signals come every 30 seconds. Which expiry is sensible?`, o: ['10 seconds', '30 seconds', '75 seconds', '1 hour'], a: 2, why: `It survives two lost signals and some delay. An hour would count people who left long ago, and 30 seconds makes people flicker.` },
    { q: `Redis restarts empty. What should we do?`, o: ['Show nothing for a minute and let the signals fill it', 'Restore the backup from last night and continue from those numbers', 'Ask the database who was there', 'Show the last known numbers'], a: 0, why: `A backup of "who is here now" is old by definition. The visitors themselves are the source and report within 30 seconds.` },
    { q: `When is a HyperLogLog the better choice?`, o: ['When the number must be exact', 'When you need to remove single visitors as soon as they close the page', 'When pages have about 20 visitors', 'When one page has many millions, and 1% error is fine'], a: 3, why: `Its strength is a fixed size. It cannot remove single visitors, and for small numbers an exact set is cheap.` },
    { q: `"9 people are looking at this hotel." Seven of them search for other dates. What is the problem?`, o: ['The set is too large', 'The number is right, but the impression is false', 'The signals arrive too slowly to show a number at all', 'There is none'], a: 1, why: `The reader believes there are nine rivals for the same room. A true number can still mislead, and authorities have acted on exactly this.` }
  ],
  recap: [`Define the number in one sentence before you build it.`, `Do not wait for a goodbye. Let silence mean "gone".`, `Make the expiry a bit longer than two signals.`, `Temporary facts belong in memory. If they come back by themselves, you need no backup.`, `Let one request do two jobs when it has to be sent anyway.`, `Calculate before you reach for a clever data structure.`, `Optional parts of a page must fail silently, and numbers that influence people must be honest.`],
  sources: [
    { t: 'Svix: tracking online users in Redis', u: 'https://www.svix.com/resources/redis/presence-detection/' },
    { t: 'Redis: sorted sets', u: 'https://redis.io/docs/latest/develop/data-types/sorted-sets/' },
    { t: 'Redis: HyperLogLog', u: 'https://redis.io/docs/latest/develop/data-types/probabilistic/hyperloglogs/' },
    { t: 'UK government: hotel booking sites to change after CMA probe', u: 'https://www.gov.uk/government/news/hotel-booking-sites-to-make-major-changes-after-cma-probe' },
    { t: 'MDN: Page Visibility API', u: 'https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API' }
  ]
});
