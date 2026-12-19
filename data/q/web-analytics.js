SD.q({
  id: 'web-analytics',
  story: `A museum wants to know which rooms people like. A guard at each door drops a small card into a box for every visitor: which room, what time, through which door. Nobody reads cards while visitors are waiting. Every hour, someone empties the boxes and writes totals on a board: "Room 4, 10 to 11 o'clock: 830 visits". The director looks at the board and never at the cards. But the cards are kept for some months, in case she asks a question that the board cannot answer.`,
  core: `Two worlds meet here. On one side, tens of thousands of tiny events arrive every second and <b>none may slow down the customer's website</b>. On the other side, a person opens a dashboard and wants a month of data in a second. The bridge between them is to add up early, and to store the rest in a form that is quick to scan. And because the events describe people, privacy is a part of the design and not an extra.`,
  clarify: [
    { q: `How many websites and events?`, a: `100,000 websites and 2 billion events a day. The largest site sends 50 million of them.`, why: `An average site has only 20,000 events a day, so any database could handle it. The few giant sites decide the design.` },
    { q: `Which reports do people open?`, a: `Page views, visitors and sessions over time, by page, country, device and source.`, why: `Known questions can be added up in advance. Questions nobody expected need the raw events.` },
    { q: `How fresh must the numbers be?`, a: `Under a minute for "right now", an hour for everything else.`, why: `It rules out a nightly job, and allows collecting events in groups before writing them.` },
    { q: `Must the numbers be exact?`, a: `Page views yes, within reason. Visitors may be off by about 1%.`, why: `Counting different people exactly needs a list of all of them. An estimate needs a few kilobytes. See [[probabilistic]].` },
    { q: `What if a few events get lost?`, a: `A small loss is fine. Blockers already hide some visitors.`, why: `The browser may send an event once and forget it. We do not need the care of a [[q:payment-gateway|payment]].` },
    { q: `Which privacy rules apply?`, a: `European visitors. We need consent before we store an identifier on the device, and we must be able to delete one person's data.`, why: `It changes what we collect at all. Deleting one person from huge files must be planned from the start.` }
  ],
  fr: [`Give the website owner a small script that reports page views and other actions.`, `Show views, visitors and sessions over time, split by page, country, device and source.`, `Show who is on the site right now.`, `Answer a new question on the raw events of the last 90 days.`, `Respect consent, and delete a visitor's data on request.`],
  out: [`Advert tracking across different websites`, `Recording the screen or the mouse`, `Testing two versions of a page (see [[q:ab-testing|A/B testing]])`],
  nfr: [
    { k: 'No harm to the site', v: 'Script under 10 KB, never blocks the page', why: 'If our server is down, the customer\'s shop must not notice. One bad day and they remove the script.' },
    { k: 'Accepting events', v: '99.99% available', why: 'An event that we do not accept is lost for ever. A dashboard that is down can be opened later.' },
    { k: 'Dashboard speed', v: 'Under 1 second for 30 days of data', why: 'People click through many reports. If each takes 20 seconds, they stop.' },
    { k: 'Privacy', v: 'No full IP address is stored, raw data is deleted after 90 days', why: 'Data that you do not have cannot leak, and cannot be demanded from you.' }
  ],
  est: {
    inputs: [
      { k: 'events', l: 'Events per day', v: 2e9, min: 1e5, max: 1e12 },
      { k: 'wire', l: 'Size of an event when it arrives', v: 500, min: 100, max: 5000, u: 'B' },
      { k: 'stored', l: 'Size of an event in a column store', v: 50, min: 10, max: 500, u: 'B' },
      { k: 'days', l: 'Days we keep raw events', v: 90, min: 1, max: 730 },
      { k: 'big', l: 'Events per day of the largest site', v: 5e7, min: 1e3, max: 1e10 },
      { k: 'combos', l: 'Rollup rows per site, hour and report', v: 50, min: 1, max: 5000 }
    ],
    rows: [
      { l: 'Events per second, average', f: v => v.events / 86400, n: 'Too many for one database row and one transaction each.' },
      { l: 'Events per second, at peak', f: v => v.events / 86400 * 4, n: 'Four times the average, for evenings and for customers with a campaign.' },
      { l: 'Incoming data at peak, per second', f: v => v.events / 86400 * 4 * v.wire, u: 'B', n: 'Easy for the network. The number of requests is the harder part.' },
      { l: 'Raw events, one copy', f: v => v.events * v.stored * v.days, u: 'B', n: 'Columns compress very well, here ten to one. Plan for two or three copies.' },
      { l: 'Rows to read for 30 days of the largest site, raw', f: v => v.big * 30, n: 'Even a fast column store needs several seconds for this.' },
      { l: 'Rows to read for the same report from rollups', f: v => v.combos * 24 * 30, n: 'Does not depend on the traffic. This is the gain from adding up early.' }
    ],
    so: `About 23,000 events a second, 93,000 at peak, and 9 TB for 90 days of raw data. All of this is possible with a handful of machines. The last two rows tell the story: 1.5 billion rows against <b>36,000</b> for the same chart. So dashboards read totals that were prepared, and the raw events wait for the unusual question.`
  },
  api: [
    { sig: `POST /collect\n{ "site": "S-1042", "visitor": "v-88a1", "events": [\n  { "eventId": "0f3c...", "type": "page_view", "ts": 1772460300123,\n    "url": "https://shop.example/shoes", "referrer": "https://search.example/" } ] }\n-> 204 No Content`, d: `Sent by the script in the browser. The answer is empty and comes at once, before anything is processed. <code>visitor</code> is missing when there is no consent.` },
    { sig: `GET /v1/sites/S-1042/report?metric=views,visitors&by=country&from=2027-02-01&to=2027-03-02\n-> 200 { "rows": [ { "country": "DE", "views": 81200, "visitors": 20100 } ], "approx": ["visitors"] }`, d: `Reads the rollups. <code>approx</code> tells honestly which numbers are estimates.` },
    { sig: `POST /v1/sites/S-1042/query\n{ "filter": "page = '/shoes' and country = 'DE'", "by": "hour", "days": 7 }\n-> 202 { "queryId": "q-5" }`, d: `A free question on raw events. It can be slow, so it runs in the background with a limit on rows and time.` },
    { sig: `DELETE /v1/sites/S-1042/visitors/v-88a1\n-> 202 Accepted`, d: `Deletes one person's raw events. Promised within 30 days, because the files are rewritten in groups.` }
  ],
  data: [
    { t: 'events', store: 'Column store such as ClickHouse', cols: [['site_id', 'integer', 'First in the sort order, so one site\'s data lies together'], ['ts', 'timestamp', 'Second in the sort order'], ['event_id', 'uuid'], ['type', 'string'], ['page', 'string', 'Address without personal parameters'], ['source', 'string'], ['country, device, browser', 'string', 'Worked out by us. The IP address is then dropped.'], ['visitor_id', 'string, null'], ['session_id', 'string, null'], ['is_bot', 'boolean']], why: `One table with all raw events, in parts of one day each. Deleting old data means dropping a day, which is instant.` },
    { t: 'rollup_hourly', store: 'Same column store', cols: [['site_id, hour, report, value', 'key', 'Example: 1042, 14:00, country, DE'], ['views', 'bigint'], ['sessions', 'bigint'], ['visitors', 'HyperLogLog sketch', 'A small structure that can be merged, not a number']], why: `The board in the museum. Nearly all dashboards read only this.` },
    { t: 'sessions', store: 'Same column store', cols: [['site_id', 'integer'], ['session_id', 'string'], ['started_at', 'timestamp'], ['seconds', 'integer'], ['pages', 'integer'], ['entry_page, exit_page', 'string'], ['source', 'string']], why: `One row per visit. Questions such as "how long do people stay?" are hard to answer from single events.` },
    { t: 'sites', store: 'PostgreSQL', cols: [['site_id', 'primary key'], ['domain', 'text', 'Events from other domains are refused'], ['timezone', 'text'], ['consent_mode', 'text'], ['plan_limit', 'bigint', 'Events per month']], why: `Small settings that change rarely. The collectors keep a copy in memory.` }
  ],
  evolve: [
    { n: 'One row in a SQL table per event', how: `The script calls the server, the server runs an <code>INSERT</code>. The dashboard runs <code>SELECT page, count(*) ... GROUP BY page</code>.`, breaks: `Good for your own blog. At 23,000 inserts a second the database is busy with transactions, and each dashboard reads millions of complete rows.` },
    { n: 'Accept now, store later', how: `A small collector writes the event into a log and answers. Workers take thousands of events and write them in one go. See [[streams]].`, breaks: `Writing is solved. But an ordinary database stores whole rows, so counting by country also reads the page, the browser and the rest.` },
    { n: 'A store that keeps columns together', how: `The same table in a [[storage-engines|column store]]. A report reads only the two or three columns that it needs, and they are ten times smaller because similar values compress well.`, breaks: `Most sites are fast now. But 30 days of the largest site are 1.5 billion rows, and every click on the dashboard reads them again.` },
    { n: 'Totals per hour', how: `While events are written, the store also updates totals per site, hour, country, page and so on. A month is now 36,000 small rows.`, breaks: `Views can be added up, but visitors cannot. A person who comes on Monday and Tuesday is one visitor of the week, and the daily totals say two.` },
    { n: 'Sketches, sessions, bots and consent', how: `Store a mergeable sketch of visitors in each total. Group events into sessions. Mark robots. Collect only what the visitor allowed.`, breaks: `This is close to a real product. Next come funnels ("how many who saw A then bought B"), which need the raw events in order for each visitor.` }
  ],
  diagram: {
    nodes: [
      { id: 'conf', l: 'Site settings', kind: 'db', c: 1, r: 0, d: `Which sites exist, their domain, their limit and their consent rules. Collectors load them every minute.`, x: `Collectors continue with the copy in memory. New sites do not work until it is back.` },
      { id: 'arch', l: 'Event archive', kind: 'blob', c: 3, r: 0, d: `Cleaned-up events as compressed files for 90 days. If a later step has a bug, we run the events again from here.`, x: `We cannot repair mistakes while it is down. Collecting and reports are not affected.` },
      { id: 'sess', l: 'Session builder', kind: 'worker', c: 4, r: 0, d: `Remembers the last event of each visitor. After 30 quiet minutes it writes one row for the finished visit.`, x: `It restarts from its saved state and reads the log again from that point. Session reports are late for some minutes.` },
      { id: 'web', l: 'Visitor\'s browser', kind: 'client', c: 0, r: 1, d: `Runs our small script, loaded from a [[dns-cdn|CDN]]. It asks for consent rules, collects events and sends them in the background.`, x: `One visit is not counted. The website itself must never depend on us.` },
      { id: 'coll', l: 'Collectors', kind: 'service', c: 1, r: 1, d: `Check the site id and size, add the arrival time, write to the log and answer 204. Nothing else, so they are fast and rarely change.`, x: `The load balancer uses other copies. If all are down, events are lost, so run them in several regions.` },
      { id: 'log', l: 'Event log', kind: 'queue', c: 2, r: 1, d: `A log such as Kafka, split by site and visitor, with three copies. It takes up peaks and keeps events for three days.`, x: `The loss of one machine is no problem. If all fail, collectors keep events on their own disk for some minutes.` },
      { id: 'enr', l: 'Clean and enrich', kind: 'worker', c: 3, r: 1, d: `Turns the IP address into a country and then drops it. Reads device and browser, removes personal parts of addresses, marks robots.`, x: `Events wait in the log. Dashboards are behind, and nothing is lost for three days.` },
      { id: 'raw', l: 'Raw events\n(columns)', kind: 'db', c: 4, r: 1, d: `All events of 90 days, stored by column, sorted by site and time. Written in batches of many thousands.`, x: `A copy answers. Writing waits in the log until a machine is back.` },
      { id: 'dash', l: 'Dashboard', kind: 'client', c: 0, r: 3, d: `The page where the site owner looks at charts.`, x: `The owner reloads the page. Collecting goes on.` },
      { id: 'query', l: 'Report service', kind: 'service', c: 2, r: 3, d: `Checks that this user may see this site, chooses rollup or raw data, and keeps finished reports for a minute.`, x: `Dashboards are down, but no data is lost. Other copies take over.` },
      { id: 'roll', l: 'Hourly totals', kind: 'db', c: 4, r: 3, d: `Views, sessions and visitor sketches per site, hour and value. Tiny compared with the raw events.`, x: `Reports are slow or limited, because they must read raw events. We can build the totals again from those.` }
    ],
    edges: [['web', 'coll', 'event', 1], ['conf', 'coll', 'every minute', 1], ['coll', 'log', 'append'], ['log', 'enr', 'batch', 1], ['enr', 'arch', 'files', 1], ['enr', 'sess', 'clean events', 1], ['sess', 'raw', 'visit'], ['enr', 'raw', 'insert batch'], ['raw', 'roll', 'add up', 1], ['dash', 'query', 'open report'], ['query', 'roll', 'usual charts'], ['query', 'raw', 'new questions']],
    flows: [
      { n: 'A visitor opens a page', steps: [['web', 'coll', 'The page is visible already. Now the script sends one small event in the background.'], ['coll', 'log', 'The collector writes it to the log and answers 204 after a few milliseconds.'], ['log', 'enr', 'A worker takes 10,000 events at a time.'], ['enr', 'raw', 'It adds country and device, drops the IP address and writes one large batch.'], ['raw', 'roll', 'The totals for this hour grow at the same time.']] },
      { n: 'Open the 30-day report', steps: [['dash', 'query', 'The owner asks for views and visitors by country.'], ['query', 'roll', 'The service reads 720 hours for this site and adds them up. Visitor sketches are merged.'], ['query', 'dash', 'The chart appears in well under a second.']] },
      { n: 'Ask something new', steps: [['dash', 'query', '"Germans who saw /shoes on a phone last week, by hour." There is no total for this.'], ['query', 'raw', 'It scans seven days of this one site, and only the five columns that it needs.'], ['query', 'dash', 'The answer takes some seconds, and the page says so.']] },
      { n: 'A visit ends', steps: [['enr', 'sess', 'The session builder sees a page view at 14:02 and remembers the time.'], ['enr', 'sess', 'Another one at 14:09 belongs to the same visit.'], ['sess', 'raw', 'No event comes until 14:39. It writes one row: 2 pages, 7 minutes.'], ['raw', 'roll', 'The session total of that hour is updated.']] }
    ]
  },
  deep: [
    { t: 'The beacon: how the browser reports without hurting the page', h: `<p>The script has one rule: the website comes first. It is loaded with <code>async</code>, so the page does not wait for it. If it fails, it fails without a message.</p><p>Sending is tricky at the end of a visit. A normal request is often cancelled when the user closes the tab. Browsers offer <code>navigator.sendBeacon()</code> for this: the browser takes over a small message, up to about 64 KB, and sends it even after the page is gone. The documentation advises sending when the page becomes <em>hidden</em>. On phones the "unload" event often never comes, because the user just switches to another app.</p><p>Collect a few events and send them together, for example every 10 seconds and when the page is hidden. Each event gets an id in the browser. If it arrives twice, we can recognise it.</p><p>What do we trust? Very little. Anyone can call <code>/collect</code> with invented data. So check the size, the site id and the domain, limit the rate, and use our own clock when the clock of the device is clearly wrong.</p>`, code: `const queue = [];\nfunction track(type, data = {}) {\n  if (!consent.analytics) return;          // decided by the visitor\n  queue.push({ eventId: crypto.randomUUID(), type, ts: Date.now(),\n               url: location.origin + location.pathname, ...data });\n}\nfunction flush() {\n  if (!queue.length) return;\n  const body = JSON.stringify({ site: 'S-1042', events: queue.splice(0) });\n  navigator.sendBeacon('https://collect.example/collect', body);\n}\nsetInterval(flush, 10000);\ndocument.addEventListener('visibilitychange', () => {\n  if (document.visibilityState === 'hidden') flush();\n});\ntrack('page_view', { referrer: document.referrer });` },
    { t: 'Why a column store is so much faster for reports', h: `<p>A normal database stores a row as one piece: site, time, page, country, device, browser and so on. That is good for "show me order 17". A report asks something else: "count by country for one site". It needs three columns out of thirty, but the disk delivers complete rows.</p><p>A column store keeps each column in its own files. Two things get better at once:</p><ul><li><b>Less to read.</b> Three columns are perhaps a tenth of the data.</li><li><b>Better compression.</b> A column of countries is "DE, DE, DE, FR, FR". Similar values next to each other shrink a lot. Cloudflare reported about 37 bytes for each request in ClickHouse, against 1,630 bytes in its original message format, with more than 100 columns.</li></ul><p>Data is also sorted by site and time. A question about one site and one week jumps to that place and skips everything else.</p><p>You pay for it. Changing or deleting one row is slow, because it lives in many compressed files. Single inserts are bad too: write a few large batches per second and not thousands of small ones. So the log in front is needed and not decoration.</p>` },
    { t: 'Totals you can add, and totals you cannot', h: `<p>To get the views of a week, add seven days. To get the <em>visitors</em> of a week, you cannot.</p><table><thead><tr><th></th><th>Who came</th><th>Visitors</th></tr></thead><tbody><tr><td>Monday</td><td>Ana, Ben, Cem</td><td>3</td></tr><tr><td>Tuesday</td><td>Ana, Ben, Dua</td><td>3</td></tr><tr><td>Both days</td><td>Ana, Ben, Cem, Dua</td><td><b>4</b>, not 6</td></tr></tbody></table><p>Keeping a list of visitors for every hour, page and country is exact and huge. Instead we keep a <b>HyperLogLog</b>, a fixed-size sketch. The idea: hash each visitor id to random-looking bits and look at how many zeros it starts with. A hash that starts with 10 zeros appears once in about 1,000. So if the longest run we saw is 10, we probably saw around 1,000 different visitors. One such guess is rough, so the sketch makes 16,384 of them for different groups of visitors and combines them.</p><p>In Redis it takes at most 12 KB, with a standard error of 0.81%. Two properties matter to us: the same visitor can be added twice without effect, and <b>two sketches can be merged</b> into the sketch of both groups together. So we store one for each hour and merge 720 of them for a month.</p><p>Say "about" in the dashboard. And never use it for anything that you send an invoice for.</p>` },
    { t: 'What is a session?', h: `<p>Nobody tells us that a visit is over. People just stop. So a session is a definition: events of one visitor with no gap longer than 30 minutes. Google Analytics uses the same default. If a visitor reads for 35 minutes and then clicks, that counts as a new session. It is a bit arbitrary, and that is fine when it is written down.</p><p>To build sessions while events arrive, all events of one visitor must reach the same worker. That is why the log is split by site and visitor. The worker keeps one small record per active visitor: first event, last event, number of pages. Each event moves the end by 30 minutes. When the clock passes it, the worker writes the session and forgets the record.</p><p>Where does it go wrong?</p><ul><li><b>Late events.</b> A phone sends an event 40 minutes late. The session is already closed. Accept a wrong split now and then, or let a nightly job build the sessions of the day again from the raw events.</li><li><b>No consent.</b> Without a visitor id we cannot connect events. Count the views, and show sessions only for visitors who agreed.</li></ul>` },
    { t: 'Robots, privacy and consent', h: `<p><b>Robots.</b> A part of all traffic is programs. Honest ones say so in their user agent, and lists of known names exist. Others behave strangely: 40 pages in 10 seconds, or no mouse and no scrolling. Do not delete such events. Set <code>is_bot</code> and leave them out of the totals. When the rule was wrong, you can compute the totals again.</p><p><b>Collect less.</b> The IP address is turned into a country and then dropped. Parameters of an address can contain an email or a token, so keep only a list of allowed ones. Limit raw data to 90 days. The totals contain no visitor ids and can stay longer.</p><p><b>Consent.</b> In the EU you generally need permission before you store an identifier on somebody's device. Some authorities allow narrow exceptions. The French one, for example, accepts simple audience measurement without consent under strict conditions. This is a question for your legal team. Your part is to build the switch: without consent, no visitor id, or no event at all.</p><p><b>Deletion.</b> To delete one person, the column store must rewrite files. Collect the requests and do it once a week. It also has to happen in the archive, which people tend to forget.</p>` }
  ],
  decisions: [
    { q: `Where do dashboards read from?`, options: [{ n: 'Raw events only', good: 'One table, any question, always consistent.', bad: 'Large sites read over a billion rows for each chart.' }, { n: 'Totals only', good: 'Very fast and small.', bad: 'A question that nobody planned cannot be answered.' }, { n: 'Totals for usual charts, raw for the rest', good: 'Fast where it counts and still flexible.', bad: 'Two sources that can disagree.' }], pick: 2, why: `Nearly all views are the same few charts. Pay the cost of preparing only for those.`, flip: `If no customer has more than about 100 million events a month, read raw events only. A column store is fast enough and you save a lot of work.` },
    { q: `How do we count visitors?`, options: [{ n: 'Exactly', good: 'Right to the last person.', bad: 'Needs every visitor id for every combination of hour, page and country.' }, { n: 'HyperLogLog', good: 'A few kilobytes, and it can be merged over time.', bad: 'About 1% wrong.' }], pick: 1, why: `Ad blockers, shared computers and deleted cookies cause larger errors than 1% anyway.`, flip: `If customers pay by the number of visitors, count exactly, once per month and site, in a batch job.` },
    { q: `How do the collectors treat an event?`, options: [{ n: 'Process it, then answer', good: 'Errors can be reported to the script.', bad: 'Every slow step makes the visitor\'s browser wait and can lose events.' }, { n: 'Write to the log, answer at once', good: 'Fast, simple and hard to break.', bad: 'Bad events are noticed only later.' }], pick: 1, why: `Nobody in the browser reads our answer. The only job here is not to lose the event.`, flip: `For events sent by a customer's own server, check the format first and answer 400, because there a developer can fix it.` }
  ],
  failures: [
    { if: `A worker writes a batch to the store and crashes before it notes its position in the log.`, then: `After the restart the same 10,000 events are written again, and the totals would be too high. Give each batch a fixed name made from its position in the log. The store then recognises the repeat and ignores it. See [[delivery-semantics]].` },
    { if: `The column store is down for an hour.`, then: `Events wait in the log, which can hold three days. Dashboards show an error or old data. When the store returns, the workers catch up. No event is lost.` },
    { if: `A customer runs a TV advert and sends 50 times the normal traffic.`, then: `Collectors and log are sized for the sum of all customers, so one can peak. Split the log by site <em>and</em> visitor, so that this customer is spread over all partitions and does not block one.` },
    { if: `A bug in the country lookup marks everyone as "unknown" for a day.`, then: `The IP address is gone, so we cannot repair it later. This is the price of privacy. To soften it, keep the address for 24 hours in a separate encrypted place, if your legal team agrees.` },
    { if: `Someone sends millions of false events for a competitor's site.`, then: `The site id is public, so this cannot be prevented fully. Limit the rate per address, check the domain, and mark suspicious events as robots so that they can be taken out later.` }
  ],
  mistakes: [
    { m: `Writing each event to PostgreSQL inside the request.`, fix: `Put it in a log and write in batches. The browser is not waiting for your database.` },
    { m: `Adding up daily visitors to get the month.`, fix: `The same person is counted several times. Merge sketches, or count again over the whole period.` },
    { m: `Sending the last event when the page unloads.`, fix: `It often does not happen on phones. Use sendBeacon when the page becomes hidden.` },
    { m: `Keeping only the totals because they are small.`, fix: `The next question will need a split that you did not prepare. Keep raw events for a limited time.` },
    { m: `Treating privacy as a text on the website.`, fix: `It decides which fields exist, how long they live and how you delete them. Put it in the data model.` },
    { m: `Deleting robot traffic when it arrives.`, fix: `Mark it. Rules for robots are often wrong, and deleted data does not come back.` }
  ],
  lld: {
    zoom: `We open the <b>Session builder</b> box. The collectors only append, and the clean-and-enrich step changes one event at a time. The session builder is the one place that must <em>remember</em>: it holds an open visit for each active visitor, decides when 30 quiet minutes have passed, writes the finished row, and after a crash must continue from its saved state without counting a visit twice. The event log, the column store and the checkpoint store stay outside, behind interfaces. One builder object owns one partition of the log.`,
    flow: [
      `The log consumer thread that owns partition 12 reads a batch and calls <code>SessionBuilder.onEvent(event, offset)</code> for each <code>CleanEvent</code>, in log order. Events without a visitor id (no consent) or marked as robots are skipped.`,
      `The builder looks up the <code>VisitorKey</code> (site and visitor) in its <code>open</code> map. If there is an <code>OpenSession</code> and the new event is less than 30 minutes after its last one, <code>OpenSession.add</code> extends it.`,
      `If the gap is longer, the old visit is finished at once and a new <code>OpenSession</code> starts. Either way a <code>Deadline</code> ("check this visitor at last event + 30 minutes") goes into a priority queue.`,
      `After the batch, <code>closeExpired()</code> takes deadlines from the front of the queue while they are older than the newest event time seen, minus 2 minutes of slack. A deadline that no longer matches the visit (more pages came since) is skipped.`,
      `Finished visits become <code>SessionRow</code> objects and go to <code>SessionSink.write</code> in one batch. The session id was fixed by the first event, so writing the same row twice is harmless.`,
      `Every 10 seconds, <code>checkpoint()</code> saves the open visits and the next log offset together with <code>CheckpointStore.save</code>. After a crash, <code>restore()</code> loads them and the consumer reads the log again from that offset.`
    ],
    classes: [
      { n: 'SessionBuilder', kind: 'class', role: `Turns a stream of events into finished visits for one log partition. All its state belongs to one thread, so it needs no locks.`, has: ['int partition', 'SessionSink sink', 'CheckpointStore checkpoints', 'Map<VisitorKey, OpenSession> open', 'PriorityQueue<Deadline> deadlines', 'List<SessionRow> pending', 'long watermark', 'long lastOffset'], does: ['void onEvent(CleanEvent e, long offset)', 'void closeExpired()', 'void checkpoint()', 'long restore()'] },
      { n: 'CleanEvent', kind: 'record', role: `An event after the clean-and-enrich step: no IP address, a country, a page without private parameters, a robot mark.`, has: ['int siteId', 'String visitorId (null without consent)', 'String eventId', 'String type', 'String page', 'String source', 'long tsMillis', 'boolean bot'] },
      { n: 'VisitorKey', kind: 'record', role: `Site plus visitor. The same visitor id on two sites is two people as far as we know, so both parts are in the key.`, has: ['int siteId', 'String visitorId'] },
      { n: 'OpenSession', kind: 'class', role: `One visit that has not ended yet. Mutable, but only ever touched by the partition's thread.`, has: ['String sessionId', 'int siteId', 'String visitorId', 'long startMs, lastMs', 'int pages', 'String entryPage, exitPage, source'], does: ['void add(CleanEvent e)', 'long lastMs()', 'VisitorKey key()', 'SessionRow toRow()'] },
      { n: 'Deadline', kind: 'record', role: `"Look at this visitor at this time." Several may exist for one visitor; only the newest still matches.`, has: ['long endMs', 'VisitorKey key'] },
      { n: 'SessionRow', kind: 'record', role: `One finished visit, shaped exactly like a row of the <code>sessions</code> table. Immutable, so it can be handed to the sink safely.`, has: ['int siteId', 'String sessionId', 'Instant startedAt', 'int seconds', 'int pages', 'String entryPage', 'String exitPage', 'String source'] },
      { n: 'SessionSink', kind: 'interface', role: `Writes rows to the column store in one batch. Rows with a session id that already exists replace the old row, so replays do not double the count.`, does: ['void write(List<SessionRow> rows)'] },
      { n: 'CheckpointStore', kind: 'interface', role: `Saves the open visits and the log position as one unit, for example one file per partition in object storage.`, does: ['void save(int partition, long nextOffset, List<OpenSession> open)', 'Checkpoint load(int partition)'] },
      { n: 'Checkpoint', kind: 'record', role: `What a restarted builder needs: where to read from and which visits were open.`, has: ['long nextOffset', 'List<OpenSession> open'] }
    ],
    patterns: [
      { p: 'Thread confinement per partition', where: 'One SessionBuilder per log partition, called by one thread', why: `The log is split by site and visitor, so all events of one visitor reach one partition. Giving each partition one thread means the hash map, the queue and every <code>OpenSession</code> need no lock at all. Scaling means more partitions, not more locking. See [[thread-safety]].` },
      { p: 'Checkpoint and replay', where: 'checkpoint() and restore() with CheckpointStore', why: `The log keeps three days of events, so after a crash we only need a recent snapshot and the offset it belongs to. Everything after that is read again. See [[delivery-semantics]].` },
      { p: 'Idempotent writer', where: 'sessionId taken from the first event id', why: `A replay produces exactly the same rows with the same ids, so the sink can replace instead of add. This is the "fixed name for each batch" idea from the failures section, applied to visits. See [[idempotency]].` }
    ],
    code: { lang: 'Java 21', src: `public final class SessionBuilder {
  private static final long GAP_MS = Duration.ofMinutes(30).toMillis();
  private static final long SLACK_MS = Duration.ofMinutes(2).toMillis();   // room for slightly late events
  private final int partition;
  private final SessionSink sink;
  private final CheckpointStore checkpoints;
  private final Map<VisitorKey, OpenSession> open = new HashMap<>();        // one thread only: no locks
  private final PriorityQueue<Deadline> deadlines = new PriorityQueue<>(Comparator.comparingLong(Deadline::endMs));
  private final List<SessionRow> pending = new ArrayList<>();
  private long watermark = Long.MIN_VALUE;           // newest event time seen in this partition
  private long lastOffset = -1;

  public SessionBuilder(int partition, SessionSink sink, CheckpointStore checkpoints) {
    this.partition = partition; this.sink = sink; this.checkpoints = checkpoints;
  }

  public void onEvent(CleanEvent e, long offset) {
    lastOffset = offset;
    watermark = Math.max(watermark, e.tsMillis());
    if (e.visitorId() == null || e.bot()) return;    // no consent or a robot: no session
    VisitorKey key = new VisitorKey(e.siteId(), e.visitorId());
    OpenSession s = open.get(key);
    if (s != null && e.tsMillis() > s.lastMs() + GAP_MS) {   // came back after 30 quiet minutes
      open.remove(key);
      pending.add(s.toRow());
      s = null;
    }
    if (s == null) { s = new OpenSession(e); open.put(key, s); }
    else s.add(e);
    deadlines.add(new Deadline(s.lastMs() + GAP_MS, key));   // older entries for this key go stale
  }

  public void closeExpired() {                       // after every batch
    long now = watermark - SLACK_MS;                 // event time, not the wall clock: survives a backlog
    while (!deadlines.isEmpty() && deadlines.peek().endMs() <= now) {
      Deadline d = deadlines.poll();
      OpenSession s = open.get(d.key());
      if (s == null || s.lastMs() + GAP_MS != d.endMs()) continue;   // stale: the visit went on
      open.remove(d.key());
      pending.add(s.toRow());
    }
    if (pending.isEmpty()) return;
    sink.write(List.copyOf(pending));                // same ids on a replay: replaced, not added
    pending.clear();
  }

  public void checkpoint() {                         // every 10 s, between batches
    closeExpired();                                  // rows are written BEFORE the offset moves on
    checkpoints.save(partition, lastOffset + 1, List.copyOf(open.values()));
  }

  public long restore() {                            // returns the offset to read from
    Checkpoint c = checkpoints.load(partition);
    for (OpenSession s : c.open()) {
      open.put(s.key(), s);
      deadlines.add(new Deadline(s.lastMs() + GAP_MS, s.key()));
      watermark = Math.max(watermark, s.lastMs());
    }
    return c.nextOffset();
  }
}

final class OpenSession {
  private final String sessionId, visitorId, entryPage, source;
  private final int siteId;
  private long startMs, lastMs;
  private int pages;
  private String exitPage;

  OpenSession(CleanEvent first) {
    this.sessionId = "s-" + first.eventId();         // fixed by the first event: replays give the same id
    this.siteId = first.siteId(); this.visitorId = first.visitorId();
    this.entryPage = first.page(); this.exitPage = first.page(); this.source = first.source();
    this.startMs = this.lastMs = first.tsMillis();
    this.pages = "page_view".equals(first.type()) ? 1 : 0;
  }

  void add(CleanEvent e) {
    startMs = Math.min(startMs, e.tsMillis());       // phones send out of order
    if (e.tsMillis() >= lastMs) { lastMs = e.tsMillis(); exitPage = e.page(); }
    if ("page_view".equals(e.type())) pages++;
  }

  long lastMs() { return lastMs; }
  VisitorKey key() { return new VisitorKey(siteId, visitorId); }
  SessionRow toRow() {
    return new SessionRow(siteId, sessionId, Instant.ofEpochMilli(startMs),
        (int) ((lastMs - startMs) / 1000), pages, entryPage, exitPage, source);
  }
}` },
    conc: `<p>The builder has a lot of changing state, a map, a queue and many mutable visits, and <b>not one lock</b>. That is on purpose. The log is split by site and visitor, and each partition is read by exactly one consumer thread, so each builder is only ever touched by one thread. Adding throughput means adding partitions and consumers, not threads inside one builder.</p><p>When partitions move between machines (a rebalance), the old owner must stop and checkpoint before the new one restores. Kafka's consumer group tells both sides when this happens.</p><p>Time is a choice too. Closing uses the newest <em>event</em> time, not the wall clock. After the column store was down for an hour, the builder reads an hour of backlog quickly, and with the wall clock it would close every visit too early. The cost: a partition with no traffic never closes its visits, so a quiet partition also needs a timer.</p>`,
    extend: `<p>A customer who wants a 60-minute session gap is the likely change. Pass the gap per site from the <code>sites</code> settings instead of the constant; the deadline logic is unchanged. Funnels, from the "free questions" twist, are a different reader of the same events, so they become a new consumer of the log, not new code inside this class. Each class keeps one reason to change, which is the Single Responsibility idea from [[solid]].</p><p>If the deadline queue grows too large (one entry per event for 30 minutes), keep only one entry per visitor and re-check on pop, or move to a stream framework such as Flink, whose session windows do this for you. We did not start with Flink because one class of 100 lines is easier to understand and run.</p>`,
    test: `<p>Unit tests feed events by hand to a builder with a list as the sink and a map as the checkpoint store. One behaviour each: two page views 7 minutes apart, followed by another visitor's events 33 minutes later, produce one row with 2 pages and 420 seconds; an event without a visitor id produces nothing; a robot produces nothing; an event 35 minutes after the last one closes the old visit and starts a new one; an earlier event arriving late moves the start back but not the exit page; nothing is closed until event time has passed the deadline plus 2 minutes.</p><p>Replay test: process 1,000 events, checkpoint at 600, "crash", restore, process 600 to 1,000 again, and check the sink holds each session id once with the same content as a run without the crash.</p>`
  },
  twists: [
    { q: `Now customers pay by the number of different visitors each month.`, a: `Go back to <b>Ask</b>. "About 1% wrong" was fine for a chart, but not for a bill. This is the flip of "How do we count visitors?". Keep HyperLogLog sketches for the dashboards, because they are still fast and good enough there. Add a batch job that counts visitors exactly, once per site and month, from the raw events. It reads each site's month once, so the cost is fine. Robots now cost customers money, so the robot rules must be written down and applied the same way every month. Disputes will come, so the job keeps its result and the rules version beside each invoice. The collectors, the log and the hourly totals stay the same.` },
    { q: `Now customers want to ask their own questions, such as funnels over any mix of fields.`, a: `Go back to <b>Contract</b> and <b>Size</b>. The decision "Where do dashboards read from?" relied on nearly every view being one of a few known charts. Free questions cannot be prepared, so the raw events become the main path, not the side path. For the largest site, a month is about 1.5 billion rows, which takes seconds even in a column store. So three changes appear. Add more machines for the column store. Answer from a sample of 10% of visitors when a question is slow, and say so on the screen. Put a time limit and a cost limit per query, so one customer cannot slow everyone. The hourly totals stay for the usual charts, and the write path stays the same.` },
    { q: `Now one person's data must be deleted within 7 days of a request, and European data must stay in Europe.`, a: `Go back to <b>Go deep</b>, to privacy. Region first: each site chooses a home region when it signs up, and collectors, log, store and archive run separately in each region. The site id tells the collector where to send events. Deleting is the harder part. Raw events are sorted by site and time, so one visitor's rows are spread everywhere. A deletion job collects requests for a week, then rewrites the affected parts of the column store and archive in one pass, which is far cheaper than deleting row by row. Hourly totals hold no visitor ids, so they stay. The 90-day limit helps: old data deletes itself. The script and collectors stay the same.` }
  ],
  pitch: `A small script in the page collects events and sends them in the background, so the customer's site never waits. Collectors check very little, write to a log and answer at once. Workers read the log in large batches, turn the IP address into a country and drop it, mark robots, and write to a column store. That store reads only the columns a report needs. While writing, we also keep totals per site and hour. So a 30-day chart of the largest site reads 36,000 rows and not 1.5 billion. Views can simply be added. Visitors cannot, so each total holds a HyperLogLog sketch, which can be merged and is off by about one percent. Raw events stay for 90 days for new questions and then go. Without consent we store no visitor id. If the store fails, events wait safely in the log.`,
  asks: [
    { q: `Why do two analytics tools never show the same numbers?`, a: `They define things differently: what a session is, which robots to leave out, which time zone a day has. Some visitors also block one script and not the other. I would document our definitions and compare trends, not single numbers.` },
    { q: `Why not PostgreSQL for everything?`, a: `For a few million events a month I would use it. It stores complete rows, so a report reads much more than it needs. At 2 billion events a day, reading three columns and not thirty makes the difference between one second and a minute.` },
    { q: `How does the "right now" report work?`, a: `It reads the raw events of the last 30 minutes for one site. They are sorted by site and time, so this is a small piece. I cache the result for five seconds, because a whole office may be looking at it on a big screen.` },
    { q: `Could you sample the data?`, a: `Yes, for free questions on giant sites. Take 10% of the <em>visitors</em>, not of the events, or sessions fall apart. Then multiply, and tell the user. I would not sample the standard reports, because the totals are cheap anyway.` },
    { q: `How do you add a new report?`, a: `I add a new total and fill it for the past from the raw events, at most 90 days back. Older data does not have it. That limit is worth saying to the product team before they promise something.` },
    { q: `What do you do with events that arrive a day late?`, a: `They carry their own time, so they go into the right day, and the totals of that hour are updated. I accept up to three days. Later ones are dropped and counted, so that we see when something is wrong.` },
    { q: `How do you keep one customer from seeing another one's data?`, a: `The report service takes the list of allowed sites from the login and adds the site to every query itself. The browser never sends a filter that we trust. There is also a test that asks for a foreign site and expects a 403.` }
  ],
  quiz: [
    { q: `Monday had 3 visitors and Tuesday 3. How many came on the two days together?`, o: ['Exactly 6, because 3 and 3 are 6', 'Exactly 3, because the same people return', 'Somewhere from 3 to 6', 'At least 6, because some came twice'], a: 2, why: `Some people may have come twice. To know, you need the lists or sketches that can be merged.` },
    { q: `A report needs 3 of 30 columns. Why is a column store faster?`, o: ['It reads only those three columns', 'It keeps the whole table in memory', 'It has an index on every column', 'It skips rows older than the last report'], a: 0, why: `In a row store the other 27 values come along from the disk. Here they are never touched.` },
    { q: `What should a collector do before it answers?`, o: ['Look up the country and the device', 'Update the totals of the current hour', 'Wait until the column store has confirmed it', 'Write the event to the log'], a: 3, why: `Everything else can happen later. The less it does, the less can go wrong and the fewer events are lost.` },
    { q: `A batch is written twice after a crash. What keeps the totals right?`, o: ['The browser sends fewer events at once', 'A fixed name for each batch', 'HyperLogLog, which ignores repeats', 'A log that keeps events for longer'], a: 1, why: `The second write is the same batch with the same name, so it is ignored. Sketches would survive a repeat, but view counts would not.` },
    { q: `Why are robot events marked and not deleted?`, o: ['Robots are customers of the site as well', 'Deleting events is against the law', 'The rule that found them may be wrong', 'They are needed to build the sessions'], a: 2, why: `Detection is a guess. With a mark, you can change the rule and build the totals again.` },
    { q: `Why is the log split by site and visitor?`, o: ['One worker sees a whole visit', 'It makes the events smaller', 'It puts the events of all sites in order', 'Each site then has its own server'], a: 0, why: `The session builder needs the full story of a visitor. Splitting by site alone would overload one partition with a giant customer.` }
  ],
  recap: [`Accept quickly, process later. Put a log between the world that sends and the world that stores.`, `Prepare totals for the questions you know, and keep raw data for a limited time for those you do not.`, `Ask of every number: can I add it up? Counts yes, distinct people no.`, `Store data in the shape in which it is read. Reports read columns.`, `Make a repeated batch harmless by giving it a fixed name.`, `Mark doubtful data and keep it. You can change your mind later.`, `Privacy is decided in the data model: what you collect, how long it lives and how it is deleted.`],
  sources: [
    { t: 'Cloudflare: HTTP analytics for 6M requests per second using ClickHouse', u: 'https://blog.cloudflare.com/http-analytics-for-6m-requests-per-second-using-clickhouse/' },
    { t: 'MDN: Navigator.sendBeacon()', u: 'https://developer.mozilla.org/en-US/docs/Web/API/Navigator/sendBeacon' },
    { t: 'Google Analytics help: What is a session?', u: 'https://support.google.com/analytics/answer/12798876' },
    { t: 'Redis docs: HyperLogLog', u: 'https://redis.io/docs/latest/develop/data-types/probabilistic/hyperloglogs/' },
    { t: 'CNIL (French data protection authority): Use analytics on your websites', u: 'https://www.cnil.fr/en/sheet-ndeg16-use-analytics-your-websites-and-applications' }
  ]
});
