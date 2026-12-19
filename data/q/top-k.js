SD.q({
  id: 'top-k',
  story: `At a music festival you want to know the ten most played songs of the last hour. One person with a notebook cannot follow every stage. So you give each helper a set of <em>songs</em>, not a stage, and each one counts only those. Every few seconds the helpers call out their own best ten, and you put these short lists together. And because you only care about the last hour, each helper writes the counts on one card per minute and throws the oldest card away when a new minute starts.`,
  core: `Counting is easy. Counting over a <b>window that keeps moving</b> is harder, because old events must leave the count at the right moment. Then the counting must be spread over many machines in a way that still gives the correct winners. Many people get that last part wrong: the best of several partial best lists is <b>not always</b> the true best.`,
  clarify: [
    { q: `What do we count: shares, views or sales?`, a: `Article shares for the trending list. Also sales for a best-seller list, such as in an app store.`, why: `Both are "top K", but a share count may be a little wrong and a sales ranking may not. We will see that this leads to two different paths.` },
    { q: `Which time windows?`, a: `The last 5 minutes, the last hour and the last 24 hours.`, why: `These are sliding windows. "Last hour" means the 60 minutes before now, not "since 3 o'clock".` },
    { q: `How large is K?`, a: `We show 10, and keep 100.`, why: `K is tiny compared with 10 million articles, so the result is small and easy to cache. The extra 90 fill the gaps when an article is hidden.` },
    { q: `How fresh must the list be?`, a: `About 10 seconds for trends. An hour is fine for best sellers.`, why: `Ten seconds means counting while events arrive. An hour means that a simple repeated query is enough.` },
    { q: `Must the counts be exact?`, a: `The order at the top should be right. A small error in the number is fine for trends. Sales must be exact.`, why: `It decides whether approximate counting is allowed. Ask this before you mention a Count-Min Sketch.` },
    { q: `Do we need lists per country or category?`, a: `Yes, per country for trends and per category for best sellers.`, why: `Each extra dimension multiplies the number of counters. Find this out before you calculate memory.` }
  ],
  fr: [`Show the 10 most shared articles of the last 5 minutes, hour and 24 hours.`, `Show lists per country.`, `Show best sellers per category, updated every hour.`, `Remove a bad article from all lists quickly.`],
  out: [`Personal lists (see [[q:recommendations|recommendations]])`, `The exact share count under each article (see [[q:likes-counter|likes counter]])`, `Finding fake accounts. We only limit the damage they do.`],
  nfr: [
    { k: 'Freshness', v: 'Trends under 10 s old, best sellers under 1 hour', why: 'A five-minute list that is three minutes late is useless.' },
    { k: 'Read speed', v: 'Under 50 ms', why: 'The list is on the home page. Every visitor loads it, so it must be ready in advance.' },
    { k: 'Correctness', v: 'Trends: right order except near ties. Sales: exact', why: 'Nobody can check a trend. Sellers check their sales rank every day and will complain.' },
    { k: 'Recovery', v: 'After a crash, correct counts within a minute', why: 'A 24-hour count that starts again from zero would be wrong for a whole day.' }
  ],
  est: {
    inputs: [
      { k: 'shares', l: 'Shares per day', v: 1e9, min: 1e5, max: 1e11 },
      { k: 'articles', l: 'Different articles shared per day', v: 1e7, min: 1e3, max: 1e9 },
      { k: 'permin', l: 'Different articles shared per minute', v: 2e5, min: 100, max: 1e8 },
      { k: 'bytes', l: 'Memory per counter', v: 40, min: 8, max: 200, u: 'B' },
      { k: 'eps', l: 'Sketch error, per million shares', v: 1, min: 0.1, max: 1000 }
    ],
    rows: [
      { l: 'Shares per second, average', f: v => v.shares / 86400, n: 'One good machine can count this. One database row per share would be harder.' },
      { l: 'Shares per second, at peak', f: v => v.shares / 86400 * 5, n: 'News comes in waves, so we use five times the average.' },
      { l: 'Running totals for three windows', f: v => v.articles * 3 * v.bytes, u: 'B', n: 'One number per article and window.' },
      { l: 'Minute counters for 24 hours', f: v => v.permin * 1440 * v.bytes, u: 'B', n: 'A day has 1,440 minutes. We need them to know what to take away when a minute gets too old.' },
      { l: 'Same totals for one window in a Count-Min Sketch', f: v => Math.E / (v.eps / 1e6) * 5 * 4, u: 'B', n: '5 rows of counters, 4 bytes each. It does not grow with the number of articles.' },
      { l: 'Largest likely overcount in 24 hours', f: v => v.shares * v.eps / 1e6, n: 'The sketch can count an article too high by about this much. It never counts too low.' }
    ],
    so: `12,000 shares a second and about 13 GB of exact counters. Spread over 16 partitions, that is less than 1 GB each. <b>So exact counting is affordable here, and it is the better choice.</b> The sketch needs only 54 MB but can be wrong by 1,000. Move the slider for articles up to a billion, and exact counting stops being cheap. Doing this sum before choosing is the point of the exercise.`
  },
  api: [
    { sig: `GET /v1/trending?window=5m&country=DE&limit=10\n-> 200 {\n  "asOf": "2027-03-02T14:05:10Z",\n  "items": [ { "articleId": "a91", "count": 18423, "rank": 1 } ]\n}\n   Cache-Control: public, max-age=10`, d: `Only three windows are allowed. A free choice such as <code>window=37m</code> would need counting on demand. <code>asOf</code> tells the reader how old the list is.` },
    { sig: `GET /v1/bestsellers?category=puzzle-games&country=DE\n-> 200 { "asOf": "...", "items": [ { "appId": "p7", "rank": 1, "previousRank": 3 } ] }`, d: `No sales numbers in the answer, because sellers may not want them public.` },
    { sig: `POST /v1/articles/{id}/share\n{ "eventId": "8c1e...", "channel": "mail" }\n-> 202 Accepted`, d: `The app writes one event to the log and returns. <code>eventId</code> is made by the client, so a repeated request can be recognised. See [[idempotency]].` }
  ],
  data: [
    { t: 'share event', store: 'Event log, partitioned by article_id', cols: [['event_id', 'uuid'], ['article_id', 'string', 'Decides the partition'], ['user_id', 'bigint'], ['country', 'char(2)'], ['shared_at', 'timestamp', 'When the user shared it, not when we received it']], why: `All shares of one article land in the same partition, so one worker sees all of them and its count is complete.` },
    { t: 'minute_counts', store: 'Memory of the counter worker', cols: [['country, article_id, minute', 'key'], ['count', 'integer']], why: `The cards from the story. When a minute leaves the window, we know exactly how much to subtract.` },
    { t: 'window_totals', store: 'Memory of the counter worker', cols: [['window, country, article_id', 'key'], ['total', 'integer']], why: `The current sum for each window. Without it, we would have to add up 1,440 minutes for every article, every 10 seconds.` },
    { t: 'top_lists', store: 'Redis', cols: [['list', 'string, key', 'Example: trend:5m:DE or best:puzzle-games:DE'], ['items', 'list of 100 (id, count)'], ['as_of', 'timestamp']], why: `The finished answer. A page view costs one read and no counting.` },
    { t: 'hourly_sales', store: 'PostgreSQL or a data warehouse', cols: [['product_id', 'bigint'], ['category_id', 'bigint'], ['country', 'char(2)'], ['hour', 'timestamp'], ['units', 'integer', 'Refunds are subtracted']], why: `Exact numbers from real orders. Small enough for a plain SQL query each hour.` }
  ],
  evolve: [
    { n: 'A query on the table of shares', how: `<code>SELECT article_id, count(*) FROM shares WHERE shared_at > now() - interval '1 hour' GROUP BY article_id ORDER BY 2 DESC LIMIT 10</code>. Keep the result in a cache for a minute.`, breaks: `Good for up to a few million shares a day. At a billion, the 24-hour query reads a billion rows, and it starts again from the beginning each time.` },
    { n: 'Count in memory as the events arrive', how: `A worker reads the events and keeps a number for each article. A small heap (a structure that always knows its smallest item) holds the best 100.`, breaks: `The numbers only grow. After a day, "last 5 minutes" is just "since we started". Old shares have to leave.` },
    { n: 'One bucket per minute, plus running totals', how: `Count into the bucket of the current minute and add to the total. When a bucket gets too old, subtract it from the total and delete it.`, breaks: `One worker is a limit and a single point of failure. If it restarts, the 24-hour count is gone.` },
    { n: 'Several workers, split by article', how: `The event log is partitioned by article id. Each worker owns some articles and reports its best 100 every 10 seconds. A merger takes the best of those. Workers save their state every 30 seconds.`, breaks: `It works for trends. For best sellers we also need refunds, categories and exact numbers that someone can check.` },
    { n: 'A separate hourly job for best sellers', how: `The orders database has the truth. A job adds up the sales per hour and category, gives recent hours more weight, and writes the finished lists to the same Redis.`, breaks: `This covers both questions. With billions of different items, replace the exact counters by a sketch.` }
  ],
  diagram: {
    nodes: [
      { id: 'app', l: 'App or website', kind: 'client', c: 0, r: 1, d: `Shows the lists and sends an event when someone shares an article.`, x: `One user is affected. Nothing for you to do.` },
      { id: 'share', l: 'Share API', kind: 'service', c: 1, r: 0, d: `Checks the request and writes one event to the log. It does not count anything itself.`, x: `Other copies take over. The app may send the event again with the same id.` },
      { id: 'log', l: 'Share log', kind: 'queue', c: 2, r: 0, d: `An ordered log such as Kafka with 16 partitions, chosen by article id. Keeps events for three days.`, x: `It runs on several machines with copies. If it is down, sharing still works for the user, but the event is lost or must wait in the app.` },
      { id: 'arch', l: 'Event archive', kind: 'blob', c: 4, r: 0, d: `All events as files in object storage, for checks and for later questions.`, x: `The log keeps events for three days, so the archive can catch up.` },
      { id: 'count', l: 'Counters', kind: 'worker', c: 2, r: 1, d: `Each worker owns some partitions. It keeps minute buckets and totals in memory and finds the best 100 of its own articles.`, x: `Another worker loads the last saved state and reads the log again from that position. The lists stand still for up to a minute.` },
      { id: 'ckpt', l: 'Saved state', kind: 'blob', c: 3, r: 1, d: `A copy of the counters every 30 seconds, together with the position in the log that it belongs to.`, x: `Counting goes on. But a crash now would mean reading up to a day of events again, so fix it soon.` },
      { id: 'merge', l: 'Merger', kind: 'worker', c: 2, r: 2, d: `Every 10 seconds it takes the 16 short lists and keeps the best 100 for each window and country.`, x: `The lists in Redis get old but stay readable. It has no state, so a restart fixes it.` },
      { id: 'store', l: 'Finished lists', kind: 'cache', c: 1, r: 2, d: `Redis with the ready answers: trends and best sellers. Very small, a few megabytes.`, x: `A replica takes over. Until then the Top API answers from its own memory with the last list it saw.` },
      { id: 'top', l: 'Top API', kind: 'service', c: 0, r: 2, d: `Reads a finished list, removes hidden articles and returns ten. Keeps each list in memory for a few seconds.`, x: `Other copies answer. A [[dns-cdn|CDN]] in front can serve the last answer for a while.` },
      { id: 'batch', l: 'Hourly\nranking job', kind: 'worker', c: 3, r: 3, d: `Adds up real sales per category, gives recent hours more weight and writes the best-seller lists.`, x: `The lists are one hour older than usual. Run it again. The same input gives the same result.` },
      { id: 'orders', l: 'Orders database', kind: 'external', c: 4, r: 3, d: `Belongs to the shop team. Contains every sale and refund. We read from a replica.`, x: `The last best-seller list stays in place. The shop has bigger worries than our list.` }
    ],
    edges: [['app', 'share', 'share'], ['share', 'log', 'event', 1], ['log', 'count', 'read'], ['log', 'arch', 'copy', 1], ['count', 'ckpt', 'every 30 s', 1], ['count', 'merge', 'local top 100'], ['merge', 'store', 'top 100'], ['app', 'top', 'show list'], ['top', 'store', 'read'], ['orders', 'batch', 'sales'], ['batch', 'store', 'best sellers'], ['arch', 'batch', 'check']],
    flows: [
      { n: 'Share an article', steps: [['app', 'share', 'A user shares article a91.'], ['share', 'log', 'The API writes an event. The article id decides that it goes to partition 7.'], ['log', 'count', 'The worker for partition 7 adds 1 to the bucket of that minute, and 1 to each of the three totals.'], ['count', 'merge', 'At the next 10-second tick it reports its own best 100.'], ['merge', 'store', 'The merger combines 16 lists and writes the new top list.']] },
      { n: 'Open the trending list', steps: [['app', 'top', 'The home page asks for the 5-minute list for Germany.'], ['top', 'store', 'One read from Redis, or none if the list is already in the memory of the API.'], ['top', 'app', 'It removes hidden articles and sends ten. Nothing was counted for this request.']] },
      { n: 'Update the best sellers', steps: [['orders', 'batch', 'Every hour the job reads new sales and refunds from a replica.'], ['batch', 'store', 'It computes a score per product and replaces the list of each category in one step.'], ['app', 'top', 'A visitor opens the category page.'], ['top', 'store', 'The API reads the list in the same way as a trend.']] },
      { n: 'A worker crashes', steps: [['count', 'ckpt', 'The last state was saved 20 seconds ago, at log position 5,000.'], ['ckpt', 'count', 'A new worker loads that state.'], ['log', 'count', 'It reads again from position 5,000. The saved counts stop exactly there, so nothing is missing or counted twice.'], ['count', 'merge', 'After a few seconds it has caught up and reports again.']] }
    ]
  },
  deep: [
    { t: 'A window that moves: buckets and running totals', h: `<p>You want "shares in the last 60 minutes" at any moment. Storing the time of every share and counting again is exact but heavy. The usual answer is to cut time into small buckets.</p><p>Follow one article with a window of 3 minutes. Minute 1 has 5 shares, minute 2 has 2, minute 3 has 4, so the total is 11. Now minute 4 begins. Bucket 1 is too old. Subtract its 5, and the total is 6, plus whatever arrives now. One addition and one subtraction, however many shares there were.</p><p>The price is a soft edge. With buckets of one minute, the "5-minute" window contains four full minutes and the part of the current one, so between 4 and 5 minutes. If this matters, use 10-second buckets for the short window. For 24 hours nobody will notice.</p><p>The totals must also fall when <em>nothing</em> happens. An article with no new shares still has old buckets that expire. So the clean-up is started by the clock and not by a new event.</p>`, code: `class WindowCounter {\n  constructor(minutes) {\n    this.size = minutes;\n    this.buckets = new Map();   // minute -> Map(article -> count)\n    this.totals = new Map();    // article -> count in the window\n  }\n  add(article, minute, now) {\n    if (minute <= now - this.size) return;       // too old for this window\n    if (!this.buckets.has(minute)) this.buckets.set(minute, new Map());\n    const b = this.buckets.get(minute);\n    b.set(article, (b.get(article) || 0) + 1);\n    this.totals.set(article, (this.totals.get(article) || 0) + 1);\n  }\n  tick(now) {                                    // called by the clock\n    for (const [minute, b] of this.buckets) {\n      if (minute > now - this.size) continue;\n      for (const [article, n] of b) {\n        const left = this.totals.get(article) - n;\n        if (left) this.totals.set(article, left);\n        else this.totals.delete(article);        // free the memory\n      }\n      this.buckets.delete(minute);\n    }\n  }\n}` },
    { t: 'Why the top of local tops can be wrong', h: `<p>Suppose events go to two workers at random, and you want the top 1. Each worker reports its own winner.</p><table><thead><tr><th>Article</th><th>Worker 1</th><th>Worker 2</th><th>True total</th></tr></thead><tbody><tr><td>A</td><td>10</td><td>0</td><td>10</td></tr><tr><td>B</td><td>9</td><td>9</td><td><b>18</b></td></tr><tr><td>C</td><td>0</td><td>10</td><td>10</td></tr></tbody></table><p>Worker 1 reports A and worker 2 reports C. The merger never hears of B, which is the real winner. Reporting the top 100 instead of the top 1 makes this rarer but does not remove it.</p><p>The fix is to <b>send all events of one article to the same worker</b>. Then each count is complete. If B is in the true top 10, then fewer than ten articles anywhere beat it, so fewer than ten on its own worker beat it, and it must be in that worker's list.</p><p>What if one article is so popular that its worker cannot keep up? Let the Share API or a step before the counters add up shares for one second and send "B, +840" as one message. This is safe, because these are partial <em>sums</em> for every article, and nothing has been cut off yet. Sums can be added in any order. Cut-off lists cannot.</p>` },
    { t: 'When there are too many items: Count-Min Sketch plus a heap', h: `<p>Exact counting needs one counter for each item. With billions of items, such as search phrases or IP addresses, it gets too big. A <b>Count-Min Sketch</b> is a small table of counters with a fixed size. See [[probabilistic]].</p><p>It has, say, 5 rows. For each event, 5 hash functions pick one counter in each row, and all 5 go up by one. Different items share counters, so each counter may be too high. To read an item, look at its 5 counters and take the <b>smallest</b>, because that one was disturbed the least. The answer can be too high but never too low.</p><p>The sketch cannot list its items, so keep a small heap beside it with the 100 best items seen so far. After each event, read the estimate, and put the item in the heap if it beats the weakest one there.</p><p>For moving windows, keep one sketch for each hour. Sketches with the same size and hash functions can be added number by number, so 24 of them give a day.</p><p>The error is relative to <em>all</em> events. An error of 1,000 is nothing for an article with a million shares, and makes an article with 300 shares meaningless. So it finds the giants well and is useless for the small ones. Redis offers ready-made types for both the sketch and the top K.</p>`, code: `class CountMin {\n  constructor(width, depth) {\n    this.w = width;\n    this.rows = Array.from({ length: depth }, () => new Uint32Array(width));\n  }\n  add(item, n = 1) {\n    this.rows.forEach((row, i) => { row[hash(item, i) % this.w] += n; });\n  }\n  estimate(item) {                    // never lower than the truth\n    return Math.min(...this.rows.map((row, i) => row[hash(item, i) % this.w]));\n  }\n}` },
    { t: 'Events that arrive late', h: `<p>A user shares an article at 14:03 in a tunnel. The phone sends it at 14:09. Which minute should it count for?</p><p>Use the time of the action (<b>event time</b>), not the time of arrival. Otherwise a short problem in our log would look like a wave of shares when it ends, and everything in that wave would "trend".</p><p>With buckets this is simple. The event goes into the bucket for 14:03. Then look at each window: at 14:09 that minute is no longer in the last 5 minutes, but it is in the last hour and the last day. So add it to those two totals only. When the bucket for 14:03 expires later, the subtraction uses the number in the bucket, including the late event, so the total stays right.</p><p>Two limits protect us. Events older than 24 hours only go to the archive. And clocks on phones are sometimes wrong, so an event from the future is counted as "now". Stream tools such as Flink have the same ideas built in. They call the accepted delay "allowed lateness", and by default it is zero: late events are dropped without a message.</p>` },
    { t: 'Best sellers are a different product', h: `<p>An app store ranking looks like the same problem. The differences decide the design:</p><table><thead><tr><th></th><th>Trending articles</th><th>Best sellers</th></tr></thead><tbody><tr><td>Source</td><td>A stream of clicks</td><td>Paid orders</td></tr><tr><td>Correction</td><td>None</td><td>Refunds and cancelled orders must be taken away</td></tr><tr><td>Freshness</td><td>10 seconds</td><td>1 hour</td></tr><tr><td>Error</td><td>A little is fine</td><td>Must be explainable to a seller</td></tr></tbody></table><p>With an hour to spare, a batch job on exact data is the better tool. It is simple, and if it fails you run it again.</p><p>The score should not be a plain sum of all time, or the winners of last year stay on top for ever. Give older sales less weight: for example, each day counts 0.8 of the day after it. A product that sold 100 a day for a long time has a score of 500. A newcomer with 300 today has 300. After a second day with 300 it has 540 and takes the lead. Amazon's help page for authors says that its rank reflects recent and historical sales and leaves out cancelled orders.</p><p>A sale in "puzzle games" also counts for "games" and "all apps". Write one row for each level, and each list is a simple query.</p>` }
  ],
  decisions: [
    { q: `Exact counters or a sketch?`, options: [{ n: 'Exact counters', good: 'Right, easy to test and easy to explain.', bad: 'Memory grows with the number of different items.' }, { n: 'Count-Min Sketch plus heap', good: 'Small and fixed memory, whatever arrives.', bad: 'Numbers can be too high, and close races may be decided wrongly.' }], pick: 0, why: `The estimate says 13 GB in total, less than 1 GB for each partition. Do not accept errors to save memory you already have.`, flip: `With billions of different items, or a list for every city and hour, the exact counters explode. Then use the sketch.` },
    { q: `How do we give events to the workers?`, options: [{ n: 'By article id', good: 'Each count is complete, so merging short lists is correct.', bad: 'A viral article makes one worker busy.' }, { n: 'At random', good: 'Perfectly even load.', bad: 'Every article is spread over all workers, so short lists cannot be merged safely.' }], pick: 0, why: `Correct results first. Even an article with a tenth of all shares brings only 6,000 events a second at peak, and one worker can count far more.`, flip: `If one item can bring more events than one worker can take, add up partial sums at random workers first, then send the sums by article id.` },
    { q: `Stream or batch?`, options: [{ n: 'Stream for everything', good: 'Always fresh, one way of thinking.', bad: 'Refunds and corrections are hard to apply to running counters.' }, { n: 'Batch for everything', good: 'Simple and repeatable.', bad: 'A 5-minute list is not possible.' }, { n: 'Stream for trends, batch for sales', good: 'Each list gets the quality it needs.', bad: 'Two pieces of code.' }], pick: 2, why: `The two lists promise different things. See [[batch-stream]].`, flip: `If you only need daily or hourly lists, do everything in batch and save yourself the stream system.` }
  ],
  failures: [
    { if: `A counter worker crashes.`, then: `Another one loads the state from the last save, at most 30 seconds old, and reads the log from the position stored with it. Because counts and position were saved together, no event is missed or counted twice.` },
    { if: `The merger gets a list from only 15 of 16 workers.`, then: `It could publish a list without the missing articles, and the top article might disappear for a minute. Better: use the last list of the missing worker for up to a minute, then publish without it and raise an alarm.` },
    { if: `A phone sends the same share three times because the network was bad.`, then: `All three have the same event id and land in the same partition. The worker remembers the ids of the last 15 minutes and ignores repeats. To stop one person from pushing an article, count each user once per article and day.` },
    { if: `Someone uses 10,000 fake accounts to push an article.`, then: `Weigh shares by the age of the account, and look for articles where most shares come from new accounts. Keep a list of hidden articles that the Top API checks, so a person can remove one in seconds.` },
    { if: `The log is down for five minutes.`, then: `The lists freeze. When it returns, a pile of events arrives at once. Because we use event time, they go into the right old buckets and do not look like a new trend.` }
  ],
  mistakes: [
    { m: `Starting with a Count-Min Sketch.`, fix: `Calculate the memory for exact counting first. Often it fits, and then the sketch only adds errors.` },
    { m: `Sending events to workers at random and merging their top lists.`, fix: `An article that is second everywhere can be first in total. Partition by the item you count.` },
    { m: `Using fixed hours when the question was "the last hour".`, fix: `With fixed hours the list is empty at 15:00 and full at 15:59. Use small buckets that slide.` },
    { m: `Counting when someone opens the page.`, fix: `The list is the same for everyone. Compute it once every 10 seconds and let everyone read the result.` },
    { m: `Keeping the counters only in memory.`, fix: `Save them regularly, together with the position in the log. Otherwise a restart ruins the 24-hour list for a day.` },
    { m: `Ranking best sellers by total sales of all time.`, fix: `Then nothing new can ever win. Let old sales lose weight.` }
  ],
  lld: {
    zoom: `We open one <b>Counter</b> worker. The merger only combines 16 short lists, and the Top API only reads Redis. The worker is where the counting rules live: one set of minute buckets shared by three windows, a late event added only to the windows that still contain its minute, repeats ignored, old minutes subtracted by the clock even when nothing arrives, and a saved state that matches a log position. The deep dive shows one window in JavaScript. Here is the full worker in Java, with the log, the saved state and the merger behind interfaces.`,
    flow: [
      `One thread reads its partitions of the share log and calls <code>CounterWorker.onEvent(event)</code> for each share.`,
      `<code>RecentIds.firstTime</code> drops an event id seen in the last 15 minutes. An event from the future counts as now, and an event older than a day goes to the archive only.`,
      `The share adds 1 to the bucket of the minute when it happened, for its <code>Key</code> of country and article.`,
      `For each <code>Window</code>, if that minute is still inside the window, the window's total for the key also grows by 1. A share from 6 minutes ago grows the hour and the day, not the 5-minute total.`,
      `Once a minute the clock calls <code>tick(minute)</code>. For each window, the bucket that just slid out of it is subtracted from that window's totals. Totals that reach zero are removed, which frees memory. Buckets older than a day are deleted.`,
      `Every 10 seconds <code>localTops(window, 100)</code> makes one pass over a window's totals with a small heap per country, and the lists go to the merger.`,
      `Every 30 seconds <code>checkpoint()</code> saves the buckets with the log offset. A new worker rebuilds the totals from the buckets and reads on from the next offset.`
    ],
    classes: [
      { n: 'CounterWorker', kind: 'class', role: `Counts shares for the articles of its partitions, over three sliding windows, and reports its best 100. One thread.`, has: ['NavigableMap<Long, Map<Key, Long>> buckets  // minute -> counts', 'Map<Window, Map<Key, Long>> totals', 'RecentIds seen', 'StateStore state', 'long offset', 'long now  // current minute'], does: ['void onEvent(ShareEvent e)', 'void tick(long nowMinute)', 'Map<String, List<Ranked>> localTops(Window w, int k)', 'void checkpoint()'] },
      { n: 'Window', kind: 'enum', role: `The three windows the API allows, with their length in minutes. Fixed on purpose: a free window would need counting on demand.`, has: ['FIVE_MIN(5)', 'HOUR(60)', 'DAY(1440)', 'int minutes'], does: ['boolean contains(long minute, long now)'] },
      { n: 'Key', kind: 'record', role: `What one counter counts: one article in one country. A record gives correct <code>equals</code> and <code>hashCode</code> for map keys.`, has: ['String country', 'String articleId'] },
      { n: 'ShareEvent', kind: 'record', role: `One share from the log, with the minute when the user shared it and its position in the log.`, has: ['String eventId', 'String articleId', 'String country', 'long minute', 'long offset'] },
      { n: 'Ranked', kind: 'record', role: `One line of a top list, sent to the merger.`, has: ['String articleId', 'long count'] },
      { n: 'RecentIds', kind: 'interface', role: `Event ids of the last 15 minutes, to drop repeats from bad networks. In practice a map of minute to a set of ids.`, does: ['boolean firstTime(String eventId, long minute)'] },
      { n: 'StateStore', kind: 'interface', role: `Writes the saved state to object storage. The buckets and the offset go together in one file, so they always match.`, does: ['void save(long offset, long nowMinute, NavigableMap<Long, Map<Key, Long>> buckets)'] }
    ],
    patterns: [
      { p: 'Single writer', where: 'CounterWorker on one thread', why: `Events, clock ticks, reports and saves all run on the thread that reads the log. Counts and position therefore always match, which is what makes "restart from the saved offset" exact.` },
      { p: 'Derived state', where: 'Totals rebuilt from buckets in the constructor', why: `Only the buckets are saved. The totals are a cache of sums, so they can never disagree with the buckets after a restart.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructor, and tick(nowMinute) instead of a clock inside', why: `A test can move time by an hour in one call and check that the 5-minute list is empty and the hour list is not.` }
    ],
    code: { lang: 'Java 21', src: `public enum Window {
  FIVE_MIN(5), HOUR(60), DAY(1440);
  final int minutes;
  Window(int minutes) { this.minutes = minutes; }
  boolean contains(long minute, long now) { return minute > now - minutes && minute <= now; }
}
public record Key(String country, String articleId) {}
public record ShareEvent(String eventId, String articleId, String country, long minute, long offset) {}
public record Ranked(String articleId, long count) {}

public final class CounterWorker {                 // owns some log partitions, one thread
  private static final Comparator<Ranked> WEAKEST_FIRST = Comparator.comparingLong(Ranked::count)
      .thenComparing(Ranked::articleId, Comparator.reverseOrder());   // stable order for ties
  private final NavigableMap<Long, Map<Key, Long>> buckets = new TreeMap<>();
  private final Map<Window, Map<Key, Long>> totals = new EnumMap<>(Window.class);
  private final RecentIds seen;
  private final StateStore state;
  private long offset;                             // last log position counted
  private long now;                                // current minute

  public CounterWorker(NavigableMap<Long, Map<Key, Long>> restored, long offset, long savedMinute,
                       RecentIds seen, StateStore state) {
    this.seen = seen; this.state = state; this.offset = offset; this.now = savedMinute;
    for (Window w : Window.values()) totals.put(w, new HashMap<>());
    restored.forEach((minute, counts) -> {         // totals are rebuilt, never saved
      buckets.put(minute, new HashMap<>(counts));
      for (Window w : Window.values())
        if (w.contains(minute, savedMinute)) counts.forEach((key, n) -> totals.get(w).merge(key, n, Long::sum));
    });
  }

  public void onEvent(ShareEvent e) {
    offset = e.offset();                           // the next read starts after this
    if (!seen.firstTime(e.eventId(), now)) return; // a phone sent it twice
    long minute = Math.min(e.minute(), now);       // a clock in the future counts as now
    if (minute <= now - Window.DAY.minutes) return; // older than a day: archive only
    Key key = new Key(e.country(), e.articleId());
    buckets.computeIfAbsent(minute, m -> new HashMap<>()).merge(key, 1L, Long::sum);
    for (Window w : Window.values())
      if (w.contains(minute, now)) totals.get(w).merge(key, 1L, Long::sum);  // late: skips short windows
  }

  public void tick(long nowMinute) {               // driven by the clock, even when nothing arrives
    for (long m = now + 1; m <= nowMinute; m++) {
      for (Window w : Window.values()) {
        Map<Key, Long> leaving = buckets.get(m - w.minutes);   // this minute just slid out of w
        if (leaving != null) subtract(totals.get(w), leaving);
      }
    }
    now = Math.max(now, nowMinute);
    buckets.headMap(now - Window.DAY.minutes, true).clear();  // no window needs these any more
  }

  private static void subtract(Map<Key, Long> total, Map<Key, Long> leaving) {
    leaving.forEach((key, n) ->
        total.computeIfPresent(key, (k, t) -> t - n == 0 ? null : t - n)); // null removes: frees memory
  }

  public Map<String, List<Ranked>> localTops(Window w, int k) {   // every 10 s, for the merger
    Map<String, PriorityQueue<Ranked>> heaps = new HashMap<>();
    totals.get(w).forEach((key, n) -> {
      PriorityQueue<Ranked> h = heaps.computeIfAbsent(key.country(), c -> new PriorityQueue<>(WEAKEST_FIRST));
      h.offer(new Ranked(key.articleId(), n));
      if (h.size() > k) h.poll();                  // keep only the k best of this country
    });
    Map<String, List<Ranked>> out = new HashMap<>();
    heaps.forEach((country, h) -> {
      List<Ranked> list = new ArrayList<>(h);
      list.sort(WEAKEST_FIRST.reversed());         // best first
      out.put(country, list);
    });
    return out;
  }

  public void checkpoint() {                       // every 30 s, on the same thread
    state.save(offset, now, buckets);              // buckets and offset always match
  }
}` },
    conc: `<p>A <code>CounterWorker</code> is a single writer. The loop that polls the log also calls <code>tick</code> when the minute changes, <code>localTops</code> every 10 seconds and <code>checkpoint</code> every 30, using the poll timeout as its timer. So the plain <code>HashMap</code>s and <code>TreeMap</code> need no locks, and a save can never contain half an event.</p><p>Scaling comes from partitions, not threads: the log is partitioned by article id, and each partition belongs to exactly one worker. Two workers never count the same article, so they share nothing, and merging their lists is correct, as the deep dive explains.</p><p><code>StateStore.save</code> must write a copy that is complete before the thread continues, or serialise a snapshot quickly and upload it in the background. What leaves the thread for the merger is always a new list of records, which the merger can read on any thread.</p><p>One gap remains on purpose: the 15-minute list of event ids is not saved, so a phone's repeat that crosses a restart can be counted twice. For trends that is accepted.</p>`,
    extend: `<p>A new window, such as 15 minutes, is one more <code>Window</code> constant; <code>onEvent</code>, <code>tick</code> and the restore all loop over the enum, so nothing else changes. This is the open-closed idea from [[solid]]. A list per city, from the first twist, would add a city to the <code>Key</code>, and at that size the exact maps would be replaced by a Count-Min Sketch behind the same <code>onEvent</code> and <code>localTops</code> methods. A viral article, from the second twist, is solved before this class: a pre-aggregation step sends "+9,000" messages, so <code>onEvent</code> would take a count instead of always adding 1.</p><p>What we did not abstract: the counting itself behind a "Counter" interface with sketch and exact versions. Today there is one real version, and the estimate says it fits. Add the interface on the day the second version is written.</p>`,
    test: `<p>Unit tests build a worker at minute 1000 with an in-memory state store. One behaviour per test: three shares in minute 1000 give 3 in every window; after <code>tick(1005)</code> the 5-minute total is gone and the hour still has 3; a share for minute 994 arriving at minute 1000 grows the hour and the day but not the 5 minutes, and no total ever goes negative later; the same event id twice counts once; <code>localTops</code> returns at most k items per country, best first, with ties ordered by id.</p><p>Restart test: feed 1,000 random events, checkpoint at event 600, build a new worker from the saved state, replay events 601 to 1,000, and compare every total with a worker that never stopped. A property test checks that each total always equals the sum of its buckets inside the window.</p>`
  },
  twists: [
    { q: `Now product wants a trending list for every city, not every country.`, a: `Go back to <b>Size</b>. Each extra dimension multiplies the counters, as the clarifying question warned. If a typical article is shared from 50 cities, the 13 GB of exact counters grows to over 600 GB. That is the flip of "Exact counters or a sketch?". Keep exact counters for countries, where people compare lists, and use a Count-Min Sketch plus a heap of the best 100 for each city. A sketch for 10,000 cities still costs far less than exact counts, and a small overcount in a city list harms nobody. Partitioning by article, the minute buckets, the merger and the finished lists in Redis stay the same.` },
    { q: `Now one world event brings a million shares a second for a single article.`, a: `Go back to <b>Go deep</b>. We partitioned by article id, and the decision said even a tenth of all shares is fine for one worker. A million a second for one id is not: every one lands on the same partition and the same worker. This is the flip of "How do we give events to the workers?". Add a first step that takes events at random and adds up counts per article for one second. It then sends one small "article 42: +9,000" message to the worker that owns article 42. The owner still sees the complete count, so merging short lists stays correct. The windows, the saved state and Redis stay the same. See [[sharding|hot keys]].` },
    { q: `Now creators are paid by their rank in the trending list, so it must be exact and checkable.`, a: `Go back to <b>Ask</b>. We had said "a small error is fine for trends". Money changes that answer: the trending list now has the promise of the best-seller list. Duplicates must be removed for ever, not only for 15 minutes, and late events can no longer be dropped. The decision "Stream or batch?" splits the job. The stream still draws the fast list on the home page. A batch job counts the archived events again each hour, with every rule written down, and that count is the one used for paying. Fake accounts now cost us money, so the fraud check moves before the payment count. The log, the archive and the merger stay the same.` }
  ],
  pitch: `Each share becomes an event in a log, partitioned by article id, so that one worker sees every share of an article. The worker keeps one bucket per minute and a running total for five minutes, an hour and a day. When a minute gets too old, its count is subtracted. Every ten seconds each worker reports its best 100, and a merger keeps the best overall. That is correct only because the counts are complete for each article. The result goes to Redis, so showing the list is a single read. The estimate gives about 13 gigabytes of exact counters, so I do not need a sketch. With billions of items I would switch to a Count-Min Sketch and a heap. Best sellers are different: they need exact numbers and refunds, so an hourly job computes them from the orders.`,
  asks: [
    { q: `Why can I not just merge the top 10 of each server?`, a: `You can, if each item lives on one server only. If its count is spread, an item that is eleventh on every server never appears in any list, although its total may be the highest. So I partition by item first.` },
    { q: `What if one article goes extremely viral?`, a: `At peak we have 58,000 shares a second in total. Even a third of that for one article is fine for one worker. If it ever is too much, I add up shares for one second before this step and send sums. Adding sums is always safe.` },
    { q: `How would you support any window, such as the last 37 minutes?`, a: `I would first ask who needs it. If it is for analysts, I would store counts per minute in a column store and compute it on demand in a second or so. I would not promise it for the home page.` },
    { q: `How do you show trending and not just popular?`, a: `Popular means a high count. Trending means a high count compared with what is normal. I would divide the last hour by the average hour of the past week, with a minimum count so that going from 1 to 10 does not win.` },
    { q: `How do you know that the stream numbers are right?`, a: `All raw events are in the archive. A nightly job counts one day exactly and compares it with what the stream said. A small difference from late events is normal. If it grows, we have a bug.` },
    { q: `Could Redis alone do this?`, a: `For a smaller site, yes. One sorted set per minute, and <code>ZUNIONSTORE</code> to combine the last five into a list. At a few hundred shares a second I would do exactly that. With 1,440 sets for a day the union becomes slow.` },
    { q: `Do ties matter?`, a: `For trends no, but the order must be stable, or two articles swap places at every refresh. I break ties by the article id. For best sellers I would use the earlier sale.` }
  ],
  quiz: [
    { q: `Events are spread over four workers at random, and each reports its top 10. What can go wrong?`, o: ['The lists take too long to merge for a large K', 'The true winner can be missing', 'Some events are counted twice by two workers', 'Nothing, the merger fixes the order'], a: 1, why: `Each worker sees only a part of the item's count and cuts it off. The merger never hears about it.` },
    { q: `A minute bucket is now outside the window. What must happen?`, o: ['Subtract its counts from the totals', 'Set all totals to zero and start counting again', 'Add up all the other buckets again', 'Nothing, old counts do not matter'], a: 0, why: `One subtraction per article in that bucket keeps the total right. Adding up everything again also works but costs far more.` },
    { q: `A Count-Min Sketch says that an item has 500 events. What do you know?`, o: ['It has exactly 500 events', 'It has at least 500 events', 'It is certainly in the top 10', 'It has 500 or fewer'], a: 3, why: `Other items may share its counters and push them up. They can never push them down. So the truth is at most the estimate.` },
    { q: `A share from 14:03 arrives at 14:09. Which totals should grow?`, o: ['All three totals, because every share counts', 'None of them, because it is late', 'The hour and the day', 'Only the last 5 minutes'], a: 2, why: `It counts for the minute when it happened. That minute is still inside two of the windows.` },
    { q: `Why is the best-seller list computed by an hourly batch job?`, o: ['A stream system cannot count sales at all', 'It must be exact, and delay is fine', 'Redis is too small for all categories', 'There are far more sales than shares'], a: 1, why: `The requirements allow delay and demand exact numbers. That is where a repeatable job on the real orders is strongest.` },
    { q: `A worker restarts from a save that is 20 seconds old. Why are events not counted twice?`, o: ['The log deletes each event after it was read', 'Each event is checked in a database', 'Counts and log position were saved together', 'The merger removes doubles from the lists'], a: 2, why: `The state contains exactly the events up to that position. Reading on from there neither skips nor repeats anything.` }
  ],
  recap: [`Give each item one owner. Then local answers are complete and can be merged.`, `Partial sums can be merged in any order. Lists that were cut off cannot.`, `A sliding window is a row of buckets with a running total: add the new one, subtract the old one.`, `Calculate the exact solution first. Use approximation only when it does not fit.`, `Count by when something happened, not by when you heard of it.`, `If everyone sees the same result, compute it once and let them read it.`],
  sources: [
    { t: 'Hello Interview: Design a top-K system', u: 'https://www.hellointerview.com/learn/system-design/problem-breakdowns/top-k' },
    { t: 'Redis docs: Count-min sketch', u: 'https://redis.io/docs/latest/develop/data-types/probabilistic/count-min-sketch/' },
    { t: 'Redis docs: Top-K', u: 'https://redis.io/docs/latest/develop/data-types/probabilistic/top-k/' },
    { t: 'Apache Flink docs: Windows and allowed lateness', u: 'https://nightlies.apache.org/flink/flink-docs-stable/docs/dev/datastream/operators/windows/' },
    { t: 'Amazon KDP help: Sales rank', u: 'https://kdp.amazon.com/en_US/help/topic/G201648140' }
  ]
});
