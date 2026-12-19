SD.q({
  id: 'tracing-system',
  story: `You send a parcel abroad. It gets one tracking number, and everybody who touches it, the post office, the plane, the customs, the van, writes down that number with the time it came in and went out. When the parcel is late, you type in the number and see at once that it sat in customs for three days. Distributed tracing gives such a number to every request, and every service that touches the request writes down when it started and when it finished.`,
  core: `Two things are hard. First, the number must be passed on at <b>every</b> step, through web calls, queues and background jobs, in code written by forty different teams. If one of them drops it, the trail ends there. Second, recording everything produces far more data than the business itself does, so you must throw most of it away without throwing away the one request that somebody will ask about.`,
  clarify: [
    { q: `How many requests are there, and how many services does one request touch?`, a: `20,000 requests a second, about 40 recorded steps in each.`, why: `That is 800,000 small records a second. The system that watches has more writes than the systems it watches.` },
    { q: `Must we keep every request?`, a: `No. Keep all errors, all very slow requests, and a small random sample of the normal ones.`, why: `Thousands of normal requests look the same. But you know whether a request was slow only <b>after</b> it has finished, and that shapes the whole design.` },
    { q: `How much slower may a request become because of tracing?`, a: `Less than 1 ms in total. And it must never fail because of tracing.`, why: `So a service hands its records to a background sender and forgets them. If the sender is full, records are dropped, and the request is not delayed.` },
    { q: `How do people look for a trace?`, a: `Mostly by its id, copied from a log line or an error page. Sometimes by "slow checkout requests in the last hour".`, why: `Looking up by id needs no big index, which makes storage cheap. The second kind of question needs a small index on a few fields.` },
    { q: `Are there queues and background jobs between the services?`, a: `Yes. An order sends messages that other services handle seconds or minutes later.`, why: `The id must travel inside the message. And a trace can continue long after the user has received the answer.` },
    { q: `How long do we keep them?`, a: `14 days.`, why: `Traces are for debugging something recent. For long trends, use [[q:metrics-system|metrics]], which are far cheaper.` }
  ],
  fr: [`Give every incoming request a unique trace id and pass it to each service, including over queues.`, `Record each step (a "span"): name, service, start, duration, result and a few details.`, `Show one trace as a tree with time bars.`, `Find traces by service, duration, error or a few chosen fields.`, `Keep all errors and slow requests, and a sample of the rest.`],
  out: [`Storing and searching log lines`, `Alerting (metrics do that better)`, `Finding slow lines inside one function (a profiler does that)`],
  nfr: [
    { k: 'Overhead', v: 'Under 1 ms per request, and no new way to fail', why: 'If tracing slows the product, a team will switch it off, and the trail breaks for everybody.' },
    { k: 'Freshness', v: 'A trace can be opened within 1 minute', why: 'It is used during an incident. But we have to wait for the late spans before we can judge a trace.' },
    { k: 'Useful traces kept', v: 'More than 99% of errors and slow requests', why: 'These are the ones that people search for. Losing some of the normal ones does not matter.' },
    { k: 'Cost', v: 'Store about 3% of what is produced', why: 'Nobody will pay for a tracing bill that is larger than the bill of the product.' }
  ],
  est: {
    inputs: [
      { k: 'rps', l: 'Requests per second', v: 20000, min: 100, max: 1000000 },
      { k: 'spans', l: 'Spans per request', v: 40, min: 2, max: 500 },
      { k: 'bytes', l: 'Bytes per span', v: 500, min: 100, max: 3000, u: 'B' },
      { k: 'keep', l: 'Traces we keep', v: 3, min: 0.1, max: 100, u: '%' },
      { k: 'wait', l: 'Seconds we wait before deciding', v: 30, min: 5, max: 120 },
      { k: 'days', l: 'Days kept', v: 14, min: 1, max: 90 }
    ],
    rows: [
      { l: 'Spans per second', f: v => v.rps * v.spans, n: 'One request causes one small write for each step.' },
      { l: 'Data produced per second', f: v => v.rps * v.spans * v.bytes, u: 'B', n: 'This crosses the network inside your data centre, even if you delete most of it later.' },
      { l: 'Data per day if we keep everything', f: v => v.rps * v.spans * v.bytes * 86400, u: 'B', n: 'Before compression. This number is the reason for sampling.' },
      { l: 'Traces kept per second', f: v => v.rps * v.keep / 100, n: 'Errors, slow ones, and a small random sample.' },
      { l: 'Data stored per day', f: v => v.rps * v.spans * v.bytes * 86400 * v.keep / 100, u: 'B', n: 'Object storage holds this easily.' },
      { l: 'Total stored', f: v => v.rps * v.spans * v.bytes * 86400 * v.keep / 100 * v.days, u: 'B', n: 'After the last day, whole files are deleted.' },
      { l: 'Memory to hold traces while we wait', f: v => v.rps * v.spans * v.bytes * v.wait, u: 'B', n: 'Plan for two or three times more, because objects in memory are larger than bytes on the wire.' }
    ],
    so: `The defaults produce 400 MB a second, about 35 TB a day. Keeping 3% brings this to about 1 TB a day, or 15 TB for two weeks, which is cheap. The price of choosing <b>after</b> the request has finished is about 12 GB of memory for the waiting traces, or perhaps 36 GB in practice. Spread over ten machines that is nothing. So we can afford to wait and choose well.`
  },
  api: [
    { sig: `traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01\n             version  trace id (32 hex characters)   parent span id   flags`, d: `The HTTP header from the W3C standard. Every service reads it, and sends it on with its own span id in third place. The last part says whether the caller is recording this trace.` },
    { sig: `POST /v1/traces        (library -> local collector, in batches)\n[ { "traceId": "4bf9...", "spanId": "00f0...", "parentId": "a3ce...",\n    "service": "payment", "name": "POST /charge",\n    "start": 1767225600123456789, "durationNs": 84000000,\n    "status": "error", "attributes": { "http.status": 502 } }, ... ]\n-> 200`, d: `A simplified picture of OTLP, the OpenTelemetry protocol. The library collects finished spans for a moment and sends them together, outside the request.` },
    { sig: `GET /v1/traces/{traceId}\n-> 200 { "spans": [ ... ] }   |   404 (not kept, or too old)`, d: `All spans of one trace. The browser builds the tree from the parent ids. <code>404</code> should explain that the trace was probably not sampled.` },
    { sig: `GET /v1/search?service=checkout&status=error&minMs=2000&from=...&to=...&limit=20\n-> 200 [ { "traceId": "...", "root": "POST /checkout", "ms": 2840, "spans": 43 } ]`, d: `Only a few fields are searchable. A limit and a time range are required, so one question cannot read everything.` }
  ],
  data: [
    { t: 'trace blocks', store: 'Object storage', cols: [['trace_id', '16 bytes', 'Blocks are sorted by it'], ['spans', 'all spans of the trace, compressed'], ['bloom filter', 'small file per block', 'Answers "surely not here" or "maybe here"']], why: `The main question is "give me this trace". Sorted files with a [[probabilistic|Bloom filter]] answer it with two or three reads. A database that indexes every field would cost many times more.` },
    { t: 'trace_summary', store: 'A search index, or a column store', cols: [['trace_id', '16 bytes'], ['root_name', 'string'], ['services', 'list of strings'], ['start, duration', 'timestamp, int'], ['has_error', 'boolean']], why: `One small row per kept trace: 600 rows a second in place of 800,000. It exists only to find the trace id.` },
    { t: 'open traces', store: 'Memory of the samplers', cols: [['trace_id', 'key'], ['spans', 'list'], ['first_seen', 'monotonic time'], ['decision', 'none, keep or drop', 'Remembered for about 10 minutes']], why: `A waiting room. It may be lost in a crash, and we accept that, because this is debugging data and not money.` },
    { t: 'sampling_rules', store: 'PostgreSQL, copied to the samplers', cols: [['rule_id', 'bigint, primary key'], ['match', 'json', 'For example service = payment'], ['keep_percent', 'decimal'], ['always_if', 'json', 'error, or slower than 2 s']], why: `A handful of rows that people change during an incident: "keep everything for customer 17 for an hour".` }
  ],
  evolve: [
    { n: 'A request id in every log line', how: `The first service makes a random id and puts it in a header. Each service adds it to its log lines. To debug, search the logs for the id.`, breaks: `This is cheap and already very useful, so start here. But it gives you a pile of lines from forty services, with no order, and no answer to "which step was slow, and who called whom?"` },
    { n: 'Spans with parents', how: `Each step records its start, its duration and the id of the step that called it. Now one screen can draw the tree. A library sends every span to a central database.`, breaks: `800,000 writes a second, 35 TB a day. And when the tracing database is slow, the services that wait for it are slow as well.` },
    { n: 'Send in the background, and sample at the door', how: `A small collector on each machine takes the spans, so services never wait. The first service rolls a dice: 1% of the requests are recorded, the others are not.`, breaks: `Cheap. But of a hundred failed payments, ninety-nine were not recorded. Support asks about one exact request, and it is never there.` },
    { n: 'Decide after the end', how: `Record everything, send all spans of one trace to the same machine, wait 30 seconds, and then look: error or slow? Keep it. Normal? Keep about 1%.`, breaks: `The good traces are there now, but you can only open one if you already know its id.` },
    { n: 'Ways to find a trace', how: `Write one summary row per kept trace. Print the trace id in logs and on error pages, and attach an example trace id to points on metric graphs.`, breaks: `Good for most companies. For huge traffic, combine both methods: drop most of the health checks and other boring requests at the door, and choose carefully among the rest.` }
  ],
  diagram: {
    nodes: [
      { id: 'a', l: 'Checkout\nservice', kind: 'service', c: 0, r: 0, d: `The first service that a request reaches. It creates the trace id if there is none, and it records its own spans.`, x: `The request fails for the user, which is not a tracing problem. Spans that were already sent show how far it came.` },
      { id: 'q', l: 'Your app\'s\norder queue', kind: 'queue', c: 0, r: 1, d: `An ordinary queue of your product. Each message carries a <code>traceparent</code> field in its headers, beside the content.`, x: `Your product has a problem. The trace shows a message that was sent and never handled, which is a good clue.` },
      { id: 'w', l: 'Email worker', kind: 'worker', c: 0, r: 2, d: `Reads the message, takes the trace id out of it and continues the same trace.`, x: `Messages wait. Its part of the trace appears later, or is missing.` },
      { id: 'agent', l: 'Collector on\neach machine', kind: 'service', c: 1, r: 1, d: `Takes spans from local services over a very short path, joins them into batches, and removes fields that must not be stored.`, x: `Services on that machine drop their spans once their small buffer is full. Requests are not affected.` },
      { id: 'route', l: 'Router by\ntrace id', kind: 'lb', c: 2, r: 1, d: `Sends all spans with the same trace id to the same sampler, using [[consistent-hashing]]. It keeps nothing.`, x: `Collectors send to another copy. All copies calculate the same target, so nothing is mixed up.` },
      { id: 'samp', l: 'Tail samplers', kind: 'service', c: 3, r: 1, d: `Hold each trace for 30 seconds, then decide: keep or drop. About ten machines share the work.`, x: `About 30 seconds of open traces on that machine are lost, one tenth of the total. The router then spreads its share over the others.` },
      { id: 'met', l: 'Metrics system', kind: 'external', c: 3, r: 0, d: `Receives request counts, errors and durations, counted from all spans <b>before</b> anything is dropped.`, x: `Graphs have a gap. Traces continue.` },
      { id: 'blob', l: 'Trace store', kind: 'blob', c: 4, r: 1, d: `A writer keeps new traces in memory and in a local log for a few minutes, then writes them as one sorted file to object storage.`, x: `Samplers hold kept traces for a short time and then start to drop them. The product does not notice.` },
      { id: 'idx', l: 'Search index', kind: 'db', c: 3, r: 2, d: `One small row per kept trace, to answer "slow checkouts in the last hour".`, x: `Searching fails. Opening a trace by its id still works, and that is the most common use.` },
      { id: 'query', l: 'Query service', kind: 'service', c: 4, r: 2, d: `Finds trace ids in the index and full traces in the store. It also corrects small clock differences for the screen.`, x: `Nobody can look at traces until another copy takes over. Recording continues.` },
      { id: 'ui', l: 'Trace screen', kind: 'client', c: 4, r: 3, d: `Draws the tree of spans as bars on a time line. The longest bar is where you look first.`, x: `One developer reloads the page.` }
    ],
    edges: [['a', 'q', 'id in message'], ['q', 'w', 'later', 1], ['a', 'agent', 'spans', 1], ['w', 'agent', 'spans', 1], ['agent', 'route', 'batches', 1], ['route', 'samp', 'same id'], ['samp', 'met', 'counts', 1], ['samp', 'blob', 'kept'], ['samp', 'idx', 'summary'], ['query', 'blob', 'by id'], ['query', 'idx', 'search'], ['ui', 'query']],
    flows: [
      { n: 'The id travels', steps: [['a', 'q', 'Checkout gets a request without a trace id, so it makes one. It puts a message in the order queue, with the trace id in the message headers.'], ['a', 'agent', 'Checkout answers the user first. Its finished spans go to the collector in the background.'], ['q', 'w', 'Forty seconds later the email worker takes the message and reads the trace id from it.'], ['w', 'agent', 'It records its own span with the same trace id. The two halves belong together, though they never spoke to each other.']] },
      { n: 'Keep or drop', steps: [['agent', 'route', 'Spans of one trace come from twelve different machines.'], ['route', 'samp', 'The router hashes the trace id, so all of them arrive at sampler 7.'], ['samp', 'met', 'Every span is counted for the metrics, before any decision.'], ['samp', 'blob', 'Thirty seconds after the first span, sampler 7 looks at the whole trace. One span has an error, so the trace is kept.'], ['samp', 'idx', 'It writes one summary row: POST /checkout, error, 2,840 ms.']] },
      { n: 'A developer looks for the reason', steps: [['ui', 'query', 'She asks for failed checkouts that took more than 2 seconds in the last hour.'], ['query', 'idx', 'The index returns 20 trace ids.'], ['ui', 'query', 'She opens one of them.'], ['query', 'blob', 'The Bloom filters rule out nearly all files. One file holds the trace, and it is read by id.'], ['ui', 'query', 'The tree shows three calls to the address service, 900 ms each, one after the other. They could run at the same time.']] }
    ]
  },
  deep: [
    { t: 'Trace id, span id, and what is passed on', h: `<p>A <b>trace</b> is the whole journey of one request. A <b>span</b> is one step in it, with a name, a start and a duration. Each span has its own id and stores the id of the span that caused it, its <b>parent</b>. From these three numbers you can rebuild the tree, even if the spans arrive in the wrong order.</p><p>When service A calls service B, it sends only a small header, called the <b>context</b>: the trace id, and A's own span id. B makes a new span id for itself and stores A's id as its parent. The spans themselves never travel with the request. They go to the collector on a separate road.</p><p>The header used to be different in every product, so trails ended where two products met. The W3C standard <code>traceparent</code> fixed this.</p><p>Two practical rules:</p><ul><li><b>Make ids at random.</b> 16 random bytes need no central counter and practically never collide.</li><li><b>Do not trust the outside world.</b> Anyone can send you a <code>traceparent</code>. At your public front door, start a new trace. Otherwise a stranger can set the "record this" flag on every request, or mix their data into your traces.</li></ul>`, code: `// service B, when a request arrives\nconst [ver, traceId, callerSpan, flags] = req.headers.traceparent.split('-');\nconst mySpan = randomHex(8);              // 8 bytes = 16 hex characters\nrecord({ traceId, spanId: mySpan, parentId: callerSpan, name: 'POST /charge' });\n\n// service B, when it calls service C\ncall('https://c/...', { traceparent: \`00-\${traceId}-\${mySpan}-\${flags}\` });` },
    { t: 'Keeping the trail across a queue', h: `<p>With a web call, a library can read and write the header for you. A queue has no request, so the context must go <b>into the message</b>. Most queues allow headers on a message. Put <code>traceparent</code> there. If yours does not, put it beside the payload in your own envelope.</p><p>Then three questions appear:</p><ul><li><b>Batches.</b> A worker takes 100 messages from 100 different traces and handles them in one step. That step cannot have 100 parents. So it gets its own trace, with a <b>link</b> to each of the 100. A link says "related to", and not "caused by". OpenTelemetry uses links as the default for messages.</li><li><b>Long waits.</b> A message handled two hours later would stretch the trace to two hours, and the sampler decided long ago. Links are the better choice here as well.</li><li><b>Retries.</b> Each attempt is its own span under the same parent. Then you see "failed, failed, worked" at a glance.</li></ul><p>The same problem hides in threads and timers inside one program. If your code passes work to a thread pool and the context is not handed over, the trail ends. A trace that suddenly stops nearly always has this cause.</p>` },
    { t: 'Head sampling and tail sampling', h: `<p><b>Head sampling</b> decides at the first service, before anything has happened. The decision travels in the <code>traceparent</code> flags, so all services agree and you never get half a trace. It is cheap, because data that is not wanted is never made. But at that moment nobody knows whether the request will fail.</p><p><b>Tail sampling</b> decides at the end, when the whole trace is visible. You can say: keep every error, keep everything slower than 2 seconds, keep 1% of the rest. It costs more in three ways. Every service makes and sends all spans. Somebody must hold them in memory. And all spans of one trace must meet on <b>one</b> machine.</p><p>The last point is why we have the router. If spans were spread at random over ten samplers, one would see the error and keep its part, and the other nine would drop theirs.</p><p>What about spans that come late? After the decision, we remember "keep" or "drop" for that id for some minutes, and treat latecomers the same way.</p><p>For the 1%, do not roll a dice. Calculate it from the trace id. Then every machine reaches the same answer by itself.</p>`, code: `function decide(trace, rule) {                // 30 s after the first span\n  if (trace.spans.some(s => s.status === 'error')) return 'keep';\n  if (trace.durationMs > 2000) return 'keep';\n  // the ids are random, so their last 4 digits are an even spread\n  const n = parseInt(trace.id.slice(-4), 16) / 65536;   // 0 to 1\n  return n < rule.keepPercent / 100 ? 'keep' : 'drop';\n}` },
    { t: 'Clocks that disagree', h: `<p>The caller's clock says 10:00:00.000. The callee's clock runs 20 ms behind. The callee's span now starts 20 ms <b>before</b> the call was made, and the picture shows an answer before the question.</p><p>Every server has a slightly wrong clock, even with time synchronisation. A few milliseconds are normal, and that is as long as many spans. So:</p><ul><li><b>Duration</b> comes from a clock that only runs forward on one machine (a monotonic clock). It is correct, whatever the wall clock says.</li><li><b>Order</b> comes from the parent id, and never from comparing start times of two machines. See [[clocks]].</li><li><b>The picture</b> may be corrected at reading time. The caller's span took 100 ms and the callee's 60 ms. Put the shorter bar in the middle of the longer one, so the trip there and back each gets 20 ms. Jaeger has an adjuster of this kind.</li></ul><p>The correction is a guess. It assumes that both directions of the network are equally fast. Do it only when a child lies outside its parent, keep the raw data unchanged, and show on the screen that a bar was moved. Otherwise someone will spend a day on a gap that does not exist.</p>` },
    { t: 'Storing by trace id, without a large index', h: `<p>Traces have an unusual pattern: written all the time, almost never read, and nearly always read by id. A general search database would index every field of every span and charge you for it.</p><p>The cheap way: collect kept traces for a few minutes, sort them by trace id, and write one file to object storage. Next to it goes a small <b>Bloom filter</b>, a summary that can say "this id is surely not in here". To open a trace, check the filters, read the index of the one or two files that say "maybe", and fetch that part. Grafana Tempo works along these lines.</p><p>Background jobs join small files into larger ones, so that there are fewer filters to check. Deleting after 14 days is easy, because you delete whole files.</p><p>If the caller knows the approximate time, pass it along. Then only the files of that hour are checked. A log line has the time right beside the id, so a link from the log can carry both.</p><p>For "find slow checkouts", the small summary table has 600 rows a second, and an ordinary column store can handle it. Adding more searchable fields is tempting. Each one costs money every day, so add only those that people really use.</p>` },
    { t: 'Getting forty teams to take part', h: `<p>The largest risk is not technical. A trace is only as good as its weakest service, and nobody wants to add tracing code by hand.</p><p><b>OpenTelemetry</b> is the open standard that most people use: one set of libraries, one format, one collector, and no tie to one vendor. For common web frameworks, HTTP clients and databases, it can record spans without changes to your own code. So the first step is cheap: put the library into the shared service template and release it team by team.</p><p>Then add a few things by hand where they matter: the order id, the customer plan, the number of items. Automatic spans tell you <em>that</em> a step was slow. Your own fields tell you <em>why</em>.</p><p>Make rules about privacy early. Spans are copied, stored, and read by every developer. Card numbers, passwords, tokens and full SQL with values must not be in them. Remove these in the collector on each machine, so that one careless team cannot leak them, and tell people to leave them out in the first place.</p><p>Finally, measure the coverage: what share of traces has a missing parent? That number shows you which service drops the context.</p>` }
  ],
  decisions: [
    { q: `When do we decide which traces to keep?`, options: [{ n: 'At the start (head)', good: 'Very cheap. No state. No data made for nothing.', bad: 'Blind. Rare errors are nearly always missed.' }, { n: 'At the end (tail)', good: 'Keeps exactly the interesting ones.', bad: 'All data crosses the network. Needs memory and routing by id.' }, { n: 'Keep everything', good: 'Nothing is ever missing.', bad: '35 TB a day, nearly all of it boring.' }], pick: 1, why: `The requirement is to keep errors and slow requests, and these are known only at the end. The estimate shows that the waiting room costs about 36 GB of memory, which we can afford.`, flip: `With ten times the traffic, I would do both: 10% at the start, and then choose at the end. A small company with 50 requests a second should just keep everything.` },
    { q: `Where do we store the traces?`, options: [{ n: 'Files in object storage', good: 'Cheapest by far. Simple to delete by age.', bad: 'Slower reads. Searching needs something extra.' }, { n: 'A wide-column database such as Cassandra', good: 'Fast reads by id. Well proven.', bad: 'A cluster to run. Disks cost more.' }, { n: 'A search engine', good: 'Search by any field.', bad: 'Indexes everything, so it is the most expensive to write to.' }], pick: 0, why: `Many writes, very few reads, and a read that takes a second is fine for a human. That is what object storage is good at.`, flip: `If your team already runs a Cassandra or Elasticsearch cluster with free space, use it first and move later if the bill grows.` },
    { q: `What does a service do when it cannot send its spans?`, options: [{ n: 'Wait and retry', good: 'No gaps in the traces.', bad: 'A problem in tracing becomes a problem for customers.' }, { n: 'Keep a small buffer, then drop', good: 'The product is never affected.', bad: 'Gaps, and possibly during an incident.' }], pick: 1, why: `A trace has no value if the order failed because of it. Count the dropped spans, so that we know about the gap.`, flip: `For audit records, which the law may require, dropping is not allowed. That is another system, with an [[outbox]] and a database.` },
    { q: `Parent or link for a message from a queue?`, options: [{ n: 'Child of the sender', good: 'One tree shows the complete story.', bad: 'Breaks with batches and with long waits.' }, { n: 'New trace with a link', good: 'Correct for batches and for work hours later.', bad: 'The reader must click to the other trace.' }], pick: 0, why: `Our messages are handled one at a time, usually within a minute, and people want to see the whole order in one picture.`, flip: `As soon as a worker handles many messages in one step, or the queue can be hours behind, use links. That is also the default of OpenTelemetry.` }
  ],
  failures: [
    { if: `A tail sampler crashes.`, then: `Its open traces, about 30 seconds of one tenth of the traffic, are lost. We accept this. Traces that were in progress may be cut in two, and the sampler that got the second half might not see the error. Copying this memory to another machine would double the cost for little gain.` },
    { if: `A new sampler is added and the routing changes.`, then: `With consistent hashing, only about a tenth of the ids move. Those traces are split for half a minute. Change the number of samplers rarely, and one at a time.` },
    { if: `An outage makes every request fail, and we keep all errors.`, then: `The kept data jumps from 3% to 100%, about 33 times more, and the store is flooded in the middle of the incident. Put a limit on each rule, for example 500 error traces a second in total. The first few hundred tell you what you need.` },
    { if: `One service in the middle does not pass on the header.`, then: `The trace ends there, and a new one starts behind it. The share of spans without a known parent goes up, and that number names the service.` },
    { if: `A loop creates 50,000 spans in one trace.`, then: `One trace fills a sampler and freezes the browser. Set a limit, for example 10,000 spans. Keep the first ones, count the rest, and show "40,000 more". Such a trace is usually a real bug, a query inside a loop.` },
    { if: `The collector on a machine stops.`, then: `The library fills its buffer of a few thousand spans and then drops new ones. No request waits. The supervisor starts the collector again within seconds.` }
  ],
  mistakes: [
    { m: `Sending spans to the server inside the request.`, fix: `Hand them to a background sender and go on. Tracing must never be able to slow down a purchase.` },
    { m: `Sampling 1% at the start and hoping to find errors.`, fix: `Say clearly what this loses. If you need the errors, decide at the end.` },
    { m: `Letting each service decide by itself whether to record.`, fix: `Then nearly every trace has holes. One decision must hold for the entire trace: pass it on, or calculate it from the trace id.` },
    { m: `Ordering spans by their start time across machines.`, fix: `Clocks differ by milliseconds. Use the parent ids for order, and durations for length.` },
    { m: `Counting requests from stored traces.`, fix: `You kept 3%, and not an even 3%, because errors are always kept. Count before sampling, or use metrics.` },
    { m: `Putting personal data in span fields because it helps debugging.`, fix: `Store an internal id. Every developer can read traces, and they are copied to several places.` }
  ],
  lld: {
    zoom: `We open the <b>Tail samplers</b> box. The libraries and the collector are OpenTelemetry code we do not write, and the router only hashes an id. The sampler is where the real thinking lives: a waiting room shared by many threads, a 30-second timer, a keep-or-drop rule, and late spans that arrive after the decision. The trace store, the search index and the metrics system stay outside, behind small interfaces, so the waiting-room logic can be tested in memory without any of them.`,
    flow: [
      `The network thread receives a batch from a router and calls <code>TailSampler.accept(batch)</code>. For each span, it first calls <code>SpanMetrics.count(span)</code>, so the counts include everything, before anything is dropped.`,
      `It then opens the waiting-room entry for that trace id with <code>ConcurrentHashMap.compute</code>. If there is no entry, it asks <code>DecisionCache</code> whether this trace was already judged. A "keep" means the span is a latecomer to save; a "drop" means it is thrown away.`,
      `Otherwise it creates an <code>OpenTrace</code>, stamped with the time from a monotonic clock, or adds the span to the existing one. <code>OpenTrace.add</code> stops storing after 10,000 spans and only counts the rest.`,
      `Every second, a scheduler thread calls <code>TailSampler.sweep()</code>. For each trace older than 30 seconds, it asks the <code>SamplingPolicy</code> for a <code>Decision</code>.`,
      `<code>RulePolicy</code> keeps errors and traces slower than 2 seconds, and keeps about 1% of the rest by looking at the last digits of the trace id.`,
      `In the same atomic step, the sweep records the decision in <code>DecisionCache</code> and removes the trace from the waiting room. Only after that, outside any lock, kept traces go to <code>TraceSink.write</code>, which writes the trace and its summary row.`
    ],
    classes: [
      { n: 'TailSampler', kind: 'class', role: `The waiting room and its timer. It owns the map of open traces and decides when a trace is old enough to judge. It does not know the rules or where traces are stored.`, has: ['ConcurrentHashMap<String, OpenTrace> open', 'SamplingPolicy policy', 'DecisionCache decided', 'TraceSink sink', 'SpanMetrics metrics', 'LongSupplier nanoTime', 'long waitNanos'], does: ['void accept(List<Span> batch)', 'void sweep()'] },
      { n: 'Span', kind: 'record', role: `One step of a request, as it arrived from a collector. Immutable, so it can be passed between threads freely.`, has: ['String traceId', 'String spanId', 'String parentId (null for the root)', 'String service', 'String name', 'long startEpochNanos', 'long durationNanos', 'boolean error'], does: ['boolean isRoot()'] },
      { n: 'OpenTrace', kind: 'class', role: `The spans of one trace while we wait. It is mutable, but it is only touched inside the map's per-key lock, so it needs no lock of its own.`, has: ['String traceId', 'long firstSeenNanos', 'List<Span> spans', 'int overflow'], does: ['void add(Span s, int cap)', 'boolean hasError()', 'long durationNanos()', 'String traceId()', 'long firstSeenNanos()'] },
      { n: 'Decision', kind: 'enum', role: `The only two answers a sampler can give.`, has: ['KEEP', 'DROP'] },
      { n: 'SamplingPolicy', kind: 'interface', role: `"Given this finished trace, keep it or not?" The sampler does not care how the answer is reached.`, does: ['Decision decide(OpenTrace trace)'] },
      { n: 'RulePolicy', kind: 'class', is: 'SamplingPolicy', role: `The rule from the page: every error, everything slower than 2 seconds, and a share of the rest chosen from the trace id, so every machine agrees.`, has: ['long slowNanos', 'int keepPer65536'], does: ['Decision decide(OpenTrace trace)'] },
      { n: 'DecisionCache', kind: 'interface', role: `Remembers "trace X was kept" or "dropped" for about 10 minutes, so late spans follow the same decision. In production, a cache with expiry such as Caffeine.`, does: ['Decision get(String traceId)  // null = never judged', 'void put(String traceId, Decision d)'] },
      { n: 'TraceSink', kind: 'interface', role: `The road to the trace store and the search index. Its real version buffers and drops when full, because a slow store must not stop the sampler.`, does: ['void write(OpenTrace kept)', 'void appendLate(Span span)'] },
      { n: 'SpanMetrics', kind: 'interface', role: `Counts requests, errors and durations from every span, before sampling, and sends them to the metrics system.`, does: ['void count(Span span)'] }
    ],
    patterns: [
      { p: '[[behavioural-patterns|Strategy]]', where: 'SamplingPolicy, with RulePolicy', why: `The rules change during incidents ("keep everything for customer 17 for an hour"). The waiting room and its timer never change, so the rule is a separate object that can be swapped or reloaded from the <code>sampling_rules</code> table.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructor of TailSampler, including the LongSupplier clock', why: `The 30-second wait is the core behaviour. A test passes a fake clock and moves it forward by 31 seconds in one line, instead of sleeping.` },
      { p: 'Per-key confinement', where: 'OpenTrace, only touched inside ConcurrentHashMap.compute', why: `Thousands of traces are updated at once, but each trace is updated by one thread at a time. The map gives us a lock per key for free, so there is no global lock to fight over. See [[thread-safety]].` }
    ],
    code: { lang: 'Java 21', src: `public final class TailSampler {
  private static final int MAX_SPANS = 10_000;
  private final ConcurrentHashMap<String, OpenTrace> open = new ConcurrentHashMap<>();
  private final SamplingPolicy policy;
  private final DecisionCache decided;
  private final TraceSink sink;
  private final SpanMetrics metrics;
  private final LongSupplier nanoTime;                 // monotonic clock; a fake in tests
  private final long waitNanos;

  public TailSampler(SamplingPolicy p, DecisionCache d, TraceSink s, SpanMetrics m,
                     LongSupplier nanoTime, Duration wait) {
    this.policy = p; this.decided = d; this.sink = s; this.metrics = m;
    this.nanoTime = nanoTime; this.waitNanos = wait.toNanos();
  }

  /** Network threads call this. It never does slow I/O while holding a key. */
  public void accept(List<Span> batch) {
    for (Span span : batch) {
      metrics.count(span);                             // count before anything is dropped
      boolean[] lateKeep = { false };
      open.compute(span.traceId(), (id, trace) -> {
        if (trace == null) {
          Decision earlier = decided.get(id);          // read under the same key lock as sweep
          if (earlier == Decision.KEEP) { lateKeep[0] = true; return null; }
          if (earlier == Decision.DROP) return null;   // latecomer of a dropped trace
          trace = new OpenTrace(id, nanoTime.getAsLong());
        }
        trace.add(span, MAX_SPANS);
        return trace;
      });
      if (lateKeep[0]) sink.appendLate(span);          // I/O after the lock is released
    }
  }

  /** One scheduler thread calls this every second. */
  public void sweep() {
    long now = nanoTime.getAsLong();
    List<OpenTrace> keep = new ArrayList<>();
    for (String id : open.keySet()) {                  // safe to iterate while others write
      open.computeIfPresent(id, (k, trace) -> {
        if (now - trace.firstSeenNanos() < waitNanos) return trace;   // still waiting
        Decision d = policy.decide(trace);
        decided.put(k, d);                             // remembered before the entry goes
        if (d == Decision.KEEP) keep.add(trace);
        return null;                                   // null removes the entry
      });
    }
    for (OpenTrace t : keep) sink.write(t);            // nobody else can reach t any more
  }
}

final class OpenTrace {
  private final String traceId;
  private final long firstSeenNanos;
  private final List<Span> spans = new ArrayList<>();
  private int overflow;                                // spans past the cap, only counted

  OpenTrace(String traceId, long firstSeenNanos) { this.traceId = traceId; this.firstSeenNanos = firstSeenNanos; }
  String traceId() { return traceId; }
  long firstSeenNanos() { return firstSeenNanos; }
  void add(Span s, int cap) { if (spans.size() < cap) spans.add(s); else overflow++; }
  boolean hasError() { return spans.stream().anyMatch(Span::error); }

  long durationNanos() {
    long min = Long.MAX_VALUE, max = Long.MIN_VALUE;
    for (Span s : spans) {
      if (s.isRoot()) return s.durationNanos();        // measured on one machine: trustworthy
      min = Math.min(min, s.startEpochNanos());
      max = Math.max(max, s.startEpochNanos() + s.durationNanos());
    }
    return spans.isEmpty() ? 0 : max - min;            // across clocks: only an estimate
  }
}

public final class RulePolicy implements SamplingPolicy {
  private final long slowNanos;
  private final int keepPer65536;                      // 1% of 65,536 is about 655

  public RulePolicy(Duration slow, int keepPer65536) { this.slowNanos = slow.toNanos(); this.keepPer65536 = keepPer65536; }

  @Override public Decision decide(OpenTrace t) {
    if (t.hasError() || t.durationNanos() > slowNanos) return Decision.KEEP;
    String id = t.traceId();                           // 32 random hex characters
    int bucket = Integer.parseInt(id.substring(id.length() - 4), 16);   // 0 to 65,535
    return bucket < keepPer65536 ? Decision.KEEP : Decision.DROP;      // same answer on every machine
  }
}` },
    conc: `<p>Two kinds of thread share the waiting room: several network threads adding spans, and one sweep thread judging old traces. The map is a <code>ConcurrentHashMap</code>, and every change to one trace goes through <code>compute</code> or <code>computeIfPresent</code>, which lock only that key. So <code>OpenTrace</code> can be a plain mutable class.</p><p>The dangerous moment is a span arriving just as its trace is judged. Because the sweep writes the decision <em>and</em> removes the entry inside one <code>computeIfPresent</code>, an arriving span sees either the open trace or the stored decision, never a gap in between. Without this, it would open a fresh one-span trace that gets judged alone 30 seconds later.</p><p>Slow work, writing to the store, happens after the lock is released. A removed <code>OpenTrace</code> is unreachable from the map, so the sweep thread may read it without a lock. Crashes lose the waiting room, which the page already accepts.</p>`,
    extend: `<p>The likely change is new rules: "keep all traces of customer 17", or "at most 500 error traces a second during an outage". Both arrive as new <code>SamplingPolicy</code> classes, so <code>TailSampler</code> stays closed for modification, the Open/Closed idea from [[solid]]. The outage limit is a small Decorator, <code>CappedPolicy</code>, that wraps any policy and turns KEEP into DROP once its budget for this second is spent.</p><p>Adding head sampling for the 10-times twist does not touch this box at all: it happens in the libraries before spans are made.</p><p>We deliberately did not add an ordered timer queue. Scanning about 60,000 open traces once a second is cheap; add the queue if a profile says otherwise.</p>`,
    test: `<p>Build <code>TailSampler</code> with fakes: a list as the sink, a map as the decision cache, a counter as the metrics, and an <code>AtomicLong</code> as the clock. One behaviour per test: a trace with one error span is kept after the clock moves 31 seconds; a normal trace is not judged at 29 seconds; a late span of a kept trace goes to <code>appendLate</code>; a late span of a dropped trace is counted by metrics but never written; span 10,001 is counted and not stored.</p><p>For <code>RulePolicy</code>, feed 100,000 random ids and check that about 1% are kept, and that the same id always gives the same answer.</p><p>Concurrency test: 8 threads send spans of one trace while another thread sweeps in a loop; assert every span ends in exactly one place.</p>`
  },
  twists: [
    { q: `Now traffic grows ten times, to 200,000 requests a second.`, a: `Go back to <b>Size</b>. We would produce 4 GB a second, about 350 TB a day, and all of it crosses the network to the samplers before most is thrown away. The memory for waiting traces grows to about 120 GB, or several hundred in practice. This is the flip of "When do we decide which traces to keep?": do both. The first service records 10% of requests and drops the rest at once. The tail samplers then choose inside that 10%, so network and memory fall back to today's size. The cost: an error in the other 90% now leaves only its log lines and metrics, not a full tree. Routing by trace id, the object store and the index stay the same.` },
    { q: `Now a privacy rule says traces may not hold personal data, and European traces must stay in Europe.`, a: `Go back to <b>Scope</b> and <b>Draw</b>. Spans carry attributes such as user ids, emails or full URLs, and forty teams add them freely. So a cleaning step appears in the collector on each machine. It removes or hashes fields on a list before anything leaves the machine. The whole pipeline after it, routers, samplers, store and index, is copied into a European region, and European services send only there. A request that crosses regions becomes two traces joined by a link, and the trace screen asks both regions. The libraries, the header and tail sampling stay the same. See [[encryption]].` },
    { q: `Now auditors require a complete record of every payment request, with nothing dropped.`, a: `Go back to <b>Ask</b>. Tracing was designed to lose data safely, and the decision "What does a service do when it cannot send its spans?" picked "drop". Its flip says exactly this: audit records are a different system. Do not make tracing lossless for everyone. Instead, the payment service writes an audit row in the same database transaction as the payment, using an [[outbox]], and a worker ships it to its own store with long retention. The trace id is copied into the audit row, so an auditor can still open the trace when it was kept. Sampling, the 14 days and the overhead goal stay the same.` }
  ],
  pitch: `Every request gets a random trace id at the front door, and each service passes it on in the standard traceparent header, or inside the message when there is a queue. Each step records a span with its parent id and duration. Services hand spans to a collector on the same machine and never wait. We produce about 800,000 spans a second, 35 terabytes a day, so we keep about 3%. I decide at the end and not at the start, because errors are only visible then. So a router sends all spans of one trace to the same sampler, which waits 30 seconds and keeps errors, slow requests and a small sample. Kept traces go to object storage sorted by trace id, with a small index for searching. Counts are made before we drop anything. If tracing breaks, we lose traces and never requests.`,
  asks: [
    { q: `Why is a request id in the logs not enough?`, a: `It is a good start, and for five services it may be enough. It does not tell you who called whom, or what ran at the same time. With forty services, the time line is what saves you an hour.` },
    { q: `How do you get all spans of a trace to one sampler?`, a: `The router hashes the trace id and picks the sampler from that. Every router makes the same calculation, so they need no shared memory. When a sampler is added or removed, a few traces are split for half a minute, and I accept that.` },
    { q: `How long do you wait, and why 30 seconds?`, a: `Longer than nearly every request takes, plus the time the batches need to arrive. A longer wait costs memory directly, about 400 MB for each extra second. Work that comes later over a queue follows the decision we remembered.` },
    { q: `What does tracing cost the services?`, a: `A few microseconds for each span, plus a small background sender, so well under a millisecond per request. The cost I would watch is the network, because tail sampling sends everything once. I would measure it on one service before the rollout.` },
    { q: `A customer complains, but the trace was not kept. What now?`, a: `Then I have logs with the trace id, and the metrics. For the future, support can add a rule such as "keep everything for this customer for one hour" and ask them to try again. I would rather say this openly than promise every trace.` },
    { q: `Can traces replace metrics?`, a: `No. Traces are a selection, so counting them gives wrong totals. Metrics tell me that something is wrong, the trace shows me where, and the log tells me why. They work best when each links to the next.` },
    { q: `Would you build this yourself?`, a: `I would not write the libraries or the collector. OpenTelemetry covers both, and it can do the tail sampling too. For storage I would pick an open source store or a vendor. Our own work is the rollout, the rules, and keeping private data out.` }
  ],
  quiz: [
    { q: `Why can head sampling not keep all failed requests?`, o: ['It is too slow', 'It decides before the request has failed', 'Errors do not have a trace id', 'The header is too small'], a: 1, why: `The choice is made at the first service, when nobody knows how the request will end.` },
    { q: `Why must all spans of one trace reach the same sampler?`, o: ['To save network traffic', 'To keep them in time order', 'So that one machine can see the whole trace before it decides'], a: 2, why: `If the spans are spread out, only one machine sees the error. The others drop their parts, and you keep a broken trace.` },
    { q: `A child span seems to start 15 ms before its parent. What is the best explanation?`, o: ['The clocks of two machines differ', 'The request came twice', 'The child was cached', 'The trace id is wrong'], a: 0, why: `Differences of milliseconds between servers are normal. The parent id gives the true order.` },
    { q: `The trace store is down for ten minutes. What should checkout do?`, o: ['Retry until the spans are saved', 'Answer customers with an error', 'Write the spans to the order database', 'Go on selling, and lose the spans'], a: 3, why: `Traces help people to debug. They must never decide whether a customer can buy something.` },
    { q: `A worker handles 100 messages from 100 traces in one batch. How do you record it?`, o: ['As a child of the first message', 'As its own span with a link to each of the 100', 'As 100 traces joined into one', 'Not at all'], a: 1, why: `A span has only one parent. Links are made for "related to many".` },
    { q: `You store 3% of the traces, including all errors. Half of the stored traces are errors. What is the real error rate?`, o: ['About 50%', 'About 3%', 'About 1.5%', 'Nobody can know'], a: 2, why: `Stored errors are 1.5% of all requests, and every error is kept, so the real rate is about 1.5%. The stored mix itself is misleading, and that is why counts come from metrics.` }
  ],
  recap: [`Pass a small context everywhere, and send the heavy data by another road.`, `If you can only judge something when it is finished, you need a waiting room, and all its parts must meet in one place.`, `A hash of the id lets many machines reach the same decision without talking.`, `Use parent ids for order and a monotonic clock for duration. Do not compare clocks of two machines.`, `Data for debugging may be lost. The product must never wait for it.`, `Store for the question that is asked most. An index on everything is the most expensive habit.`, `The chain breaks at the team that does not take part, so make taking part the default.`],
  sources: [
    { t: 'W3C Trace Context (the traceparent header)', u: 'https://www.w3.org/TR/trace-context/' },
    { t: 'OpenTelemetry: sampling, head and tail', u: 'https://opentelemetry.io/docs/concepts/sampling/' },
    { t: 'OpenTelemetry: context propagation', u: 'https://opentelemetry.io/docs/concepts/context-propagation/' },
    { t: 'Dapper, a Large-Scale Distributed Systems Tracing Infrastructure (Google paper)', u: 'https://research.google/pubs/dapper-a-large-scale-distributed-systems-tracing-infrastructure/' },
    { t: 'Grafana Tempo: architecture', u: 'https://grafana.com/docs/tempo/latest/introduction/architecture/' },
    { t: 'Jaeger: the adjuster for clock differences', u: 'https://pkg.go.dev/github.com/jaegertracing/jaeger/model/adjuster' }
  ]
});
