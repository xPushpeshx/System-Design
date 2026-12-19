SD.q({
  id: 'webhooks',
  story: `You are waiting for a parcel. You could call the post office every ten minutes and ask "is it here yet?". Or you leave your address, and the postman rings your bell. A webhook is the bell: you give us a URL, and our server calls it when something happens. Now be the postman with a million addresses. Some doors are locked, some people take ten minutes to open, some moved away. A few addresses are traps. And a letter for one slow house must not delay the whole street.`,
  core: `We send messages to servers that we <b>do not own and cannot trust</b>. They are slow, broken, badly written, or run by an attacker. We still promise that every event arrives. So the design is about three things: trying again without doing harm, keeping one bad receiver from hurting the others, and proving to the receiver that the message really came from us.`,
  clarify: [
    { q: `What do we promise: each event once, or at least once?`, a: `At least once.`, why: `Exactly once is impossible here. If the answer gets lost, we cannot know whether the receiver did the work. So we repeat, and the receiver needs an event id to recognise repeats. See [[delivery-semantics]].` },
    { q: `Must events arrive in order?`, a: `No. But the receiver must be able to find out which is newer.`, why: `Strict order means that one failed event blocks all later ones. Without it we can send in parallel.` },
    { q: `How long do we keep trying?`, a: `About three days.`, why: `Long enough for a server that breaks on Friday evening and is repaired on Monday morning. Stripe, for example, also tries for up to three days.` },
    { q: `How quickly should an event arrive?`, a: `Within 5 seconds when the receiver is healthy.`, why: `So a queue is fine. The customer's action in our product never waits for a webhook.` },
    { q: `Who writes the receiving code?`, a: `Our customers: thousands of developers of very different skill.`, why: `The system needs good documentation, a log that they can read, and a button to send something again. Otherwise our support team answers every question.` },
    { q: `How much traffic?`, a: `50 million events a day, each sent to 2 addresses on average.`, why: `About 1,200 calls a second. That is moderate, but each call may stay open for many seconds.` }
  ],
  fr: [`Customers register a URL and choose which events they want.`, `Each matching event is sent to each registered URL by HTTP POST.`, `Failed deliveries are tried again for about three days.`, `Each message is signed, so that the receiver can check who sent it.`, `Customers see every attempt and can send an event again.`, `A URL that fails for days is switched off, and the owner is told.`],
  out: [`Receiving webhooks from others`, `Letting customers change the format of the message`, `Email and push messages to people (see [[q:notification-system|notification system]])`],
  nfr: [
    { k: 'No lost events', v: 'Every event is delivered or shown as failed, never forgotten', why: 'Customers ship goods and close invoices because of these messages.' },
    { k: 'Speed', v: '99% of first attempts start within 5 seconds', why: 'Later than that, customers begin to ask our API every few seconds, and that costs us more.' },
    { k: 'Isolation', v: 'A dead receiver does not delay any other receiver', why: 'At any moment some of our customers are down. It is the normal state of the world.' },
    { k: 'Safety', v: 'We can never be used to reach our own internal network', why: 'We call any URL that a stranger types in. That is a gift for attackers if we are careless.' }
  ],
  est: {
    inputs: [
      { k: 'ev', l: 'Events per day', v: 5e7, min: 1000, max: 1e10 },
      { k: 'subs', l: 'Receivers per event', v: 2, min: 1, max: 20 },
      { k: 'peak', l: 'Peak compared with average', v: 5, min: 1, max: 50, u: 'times' },
      { k: 'secs', l: 'Seconds until a normal receiver answers', v: 0.5, min: 0.05, max: 10, u: 's' },
      { k: 'fail', l: 'First attempts that fail', v: 5, min: 0.1, max: 60, u: '%' },
      { k: 'bytes', l: 'Bytes stored per delivery', v: 2000, min: 200, max: 50000, u: 'B' }
    ],
    rows: [
      { l: 'Deliveries per second, average', f: v => v.ev * v.subs / 86400, n: 'One event to two receivers is two deliveries. Each succeeds or fails alone.' },
      { l: 'Deliveries per second, at peak', f: v => v.ev * v.subs / 86400 * v.peak, n: 'Add the repeats to this.' },
      { l: 'Open calls at peak, all receivers healthy', f: v => v.ev * v.subs / 86400 * v.peak * v.secs, n: 'Calls per second multiplied by the time each stays open.' },
      { l: 'Open calls at peak, if every receiver hung for 10 s', f: v => v.ev * v.subs / 86400 * v.peak * 10, n: 'The same traffic needs far more open connections. This is how slow receivers hurt you.' },
      { l: 'Deliveries per day that need a repeat', f: v => v.ev * v.subs * v.fail / 100, n: 'Most succeed on the second or third attempt.' },
      { l: 'Storage for a 30-day log', f: v => v.ev * v.subs * v.bytes * 30, u: 'B', n: 'Split the table by day. Then removing an old day takes a moment.' }
    ],
    so: `About 1,200 deliveries a second on average and 5,800 at peak is not much. <b>The time a call stays open is the real load.</b> With healthy receivers we have about 2,900 open calls at peak. If they all hung for 10 seconds, it would be about 58,000. So we need short time limits, a cap for each receiver, and workers that can hold many open connections cheaply.`
  },
  api: [
    { sig: `POST /v1/webhook-endpoints\n{ "url": "https://shop.example/hooks", "events": ["invoice.paid", "invoice.failed"] }\n-> 201 { "id": "ep_7", "secret": "whsec_..." }`, d: `Registers a receiver. Only https is accepted. The secret is shown once and is different for each endpoint. Before it is active, we send a test message.` },
    { sig: `POST https://shop.example/hooks             (our call to the customer)\nWebhook-Id: evt_2KW\nWebhook-Timestamp: 1767225600\nWebhook-Signature: v1,g0hM9SsE...\n{ "type": "invoice.paid", "version": 3, "data": { "invoiceId": "in_55" } }\n-> any 2xx within 10 seconds means: received`, d: `The message itself. The header names follow the open specification "Standard Webhooks". Every other answer, a redirect, or silence counts as a failure.` },
    { sig: `GET /v1/webhook-endpoints/{id}/deliveries?status=failed\n-> 200 { "deliveries": [ { "id": "dl_9", "eventId": "evt_2KW", "attempts": 4, "lastStatus": 500, "nextAttemptAt": "..." } ] }`, d: `The log for customers. It answers most support questions before they are asked.` },
    { sig: `POST /v1/webhook-endpoints/{id}/replay\n{ "from": "2027-03-01T00:00Z", "to": "2027-03-02T00:00Z", "status": "failed" }\n-> 202 { "queued": 1840 }`, d: `Sends old events again, with the <em>same</em> event ids. Used after the customer repaired a bug. Replays go out slowly, behind the live events.` },
    { sig: `POST /v1/webhook-endpoints/{id}/rotate-secret\n-> 200 { "secret": "whsec_...", "oldSecretValidUntil": "..." }`, d: `For one day we sign with both secrets, so the customer can change the code without losing messages.` }
  ],
  data: [
    { t: 'endpoints', store: 'PostgreSQL, cached in the workers', cols: [['id', 'text, primary key'], ['customer_id', 'bigint, indexed'], ['url', 'text'], ['event_types', 'text array'], ['secrets', 'encrypted', 'One, or two during a change'], ['state', 'ACTIVE, PAUSED or DISABLED'], ['failing_since', 'timestamp, null', 'Decides when to switch it off']], why: `Read for every event and changed rarely, so workers keep a copy in memory for a minute.` },
    { t: 'events', store: 'Event log, then PostgreSQL or object storage', cols: [['id', 'text, primary key', 'Stays the same for all repeats'], ['customer_id', 'bigint'], ['type', 'text'], ['payload', 'jsonb', 'Saved once, exactly as it will be sent'], ['created_at', 'timestamp']], why: `The content is stored once, even if it goes to five receivers. Repeats and replays read it from here.` },
    { t: 'deliveries', store: 'PostgreSQL, split by day', cols: [['id', 'bigint, primary key'], ['event_id, endpoint_id', 'unique together', 'A repeated fan-out creates no second delivery'], ['state', 'WAITING, SENDING, DONE or FAILED'], ['attempts', 'int'], ['next_attempt_at', 'timestamp, indexed', 'When to try again'], ['lease_until', 'timestamp, null', 'A worker owns it until then']], why: `One row for each event and receiver, because each pair succeeds or fails alone. The indexed time is our timer: "give me what is due".` },
    { t: 'attempts', store: 'Cheap log storage, kept 30 days', cols: [['delivery_id', 'bigint'], ['sent_at, duration_ms', 'timestamp, int'], ['status_code', 'int, null', 'Empty for a timeout'], ['response_start', 'text', 'First 1 KB of the answer']], why: `For the customer's log. Written often and read rarely, so it does not belong in the main tables.` }
  ],
  evolve: [
    { n: 'Call the URL directly', how: `When an invoice is paid, the code saves it and then calls the customer's URL before answering the user.`, breaks: `A customer whose server hangs for 30 seconds makes <em>our</em> page hang for 30 seconds. And if the call fails, the event is gone.` },
    { n: 'A queue and workers', how: `The invoice and the event are saved together (an [[outbox]]). A worker takes events from a queue, sends them, and tries three times.`, breaks: `Three quick attempts do not help when a server is down for an hour. And one customer with a dead server and a million events fills the queue: everybody else waits behind it.` },
    { n: 'Repeats with growing pauses, stored in a table', how: `Each failed delivery gets a time for its next attempt: 10 seconds, 1 minute, 5 minutes, up to 24 hours. It waits in the database and not in a worker's memory.`, breaks: `Better for failures. But a receiver that answers after 9.9 seconds is not failing. It only blocks a worker for 9.9 seconds, each time.` },
    { n: 'Limits for each endpoint', how: `At most 10 open calls for each endpoint. Endpoints that are slow or failing move to a separate slow lane with its own workers. Dead ones are paused and only tested now and then.`, breaks: `Operations are calm now. But the receivers cannot be sure that a message is from us, and attackers can register URLs inside our own network.` },
    { n: 'Signatures, a safe way out, and a log', how: `Every message is signed with a secret and a timestamp. All calls leave through a proxy that cannot reach internal addresses. Customers get a log and a replay button.`, breaks: `Complete for most companies. Very large customers may ask for events through a stream, or for batches. See [[streams]].` }
  ],
  diagram: {
    nodes: [
      { id: 'src', l: 'Our services', kind: 'service', c: 0, r: 1, d: `Billing, orders and others. They save the event in the same transaction as the change itself, and know nothing about webhooks.`, x: `No new events, because nothing new happens there. Saved events are still delivered.` },
      { id: 'log', l: 'Event log', kind: 'queue', c: 1, r: 1, d: `Keeps all events in order for a few days, on several machines.`, x: `Events wait in the outbox of each service and follow later.` },
      { id: 'fan', l: 'Fan-out worker', kind: 'worker', c: 2, r: 1, d: `Finds the endpoints that want this event and creates one delivery for each.`, x: `Another worker reads the event again. The unique rule stops it from creating deliveries twice.` },
      { id: 'eps', l: 'Endpoints', kind: 'db', c: 1, r: 2, d: `URLs, chosen events, secrets and the state of each endpoint.`, x: `Workers continue with the copy in their memory. New registrations wait.` },
      { id: 'q', l: 'Send queues', kind: 'queue', c: 3, r: 1, d: `Two lanes: a fast one for healthy endpoints and a slow one for endpoints that were slow or failing lately.`, x: `The delivery rows still exist. A timer finds what is due and fills the queue again.` },
      { id: 'send', l: 'Senders', kind: 'worker', c: 4, r: 1, d: `Sign the message, send it, wait at most 10 seconds and note the result. Each handles hundreds of open calls at once.`, x: `Its deliveries have a lease. When the lease ends, another sender repeats them, so a receiver may get one twice.` },
      { id: 'store', l: 'Delivery store', kind: 'db', c: 3, r: 2, d: `State, number of attempts and time of the next attempt for every delivery. It is also the timer for repeats.`, x: `Sending stops until the standby takes over, because we cannot note results. Nothing is lost.` },
      { id: 'proxy', l: 'Outgoing proxy', kind: 'lb', c: 4, r: 2, d: `The only way out. It runs in a separate network, refuses internal addresses and has fixed IP addresses that customers can allow.`, x: `Use at least two. If all are down, deliveries wait. Never let senders go around it.` },
      { id: 'cust', l: 'Customer server', kind: 'external', c: 4, r: 3, d: `Checks the signature, saves the event, answers 200 and does the real work afterwards.`, x: `We repeat for about three days, then mark the delivery as failed and inform the owner.` },
      { id: 'api', l: 'Webhook API', kind: 'service', c: 1, r: 3, d: `For registering URLs, reading the log and starting a replay.`, x: `Customers cannot change settings for a while. Deliveries continue.` },
      { id: 'dev', l: 'Customer\'s\ndeveloper', kind: 'client', c: 0, r: 3, d: `Looks at failed deliveries, repairs the code, then presses "send again".`, x: `Nobody repairs the receiver. After about three days we switch it off and send an email.` }
    ],
    edges: [['src', 'log', 'outbox', 1], ['log', 'fan', 'events', 1], ['fan', 'eps', 'who wants it?'], ['fan', 'store', 'create'], ['fan', 'q', 'send now', 1], ['q', 'send', 'due', 1], ['send', 'store', 'result'], ['store', 'q', 'due again', 1], ['send', 'proxy', 'signed POST'], ['proxy', 'cust', 'HTTPS'], ['dev', 'api', 'settings, log'], ['api', 'eps', 'save URL'], ['api', 'store', 'read, replay']],
    flows: [
      { n: 'An event is delivered', steps: [['src', 'log', 'Invoice in_55 is paid. The event evt_2KW leaves through the outbox.'], ['log', 'fan', 'The fan-out worker reads it.'], ['fan', 'eps', 'Two endpoints of this customer want "invoice.paid".'], ['fan', 'store', 'It creates two deliveries.'], ['fan', 'q', 'Both go into the fast lane.'], ['q', 'send', 'A sender takes one.'], ['send', 'proxy', 'It signs the message and sends it.'], ['proxy', 'cust', 'The proxy checks the address and passes the call on. The customer answers 200.'], ['send', 'store', 'The delivery is DONE, after about one second in total.']] },
      { n: 'The receiver is down', steps: [['proxy', 'cust', 'The customer\'s server answers 503.'], ['send', 'store', 'The sender notes: attempt 1 failed, next attempt in about 10 seconds. It is free again at once.'], ['store', 'q', 'When the time comes, the delivery goes back into a queue.'], ['q', 'send', 'Each failure makes the next pause longer: 1 minute, 5 minutes, 30 minutes, up to 24 hours.'], ['send', 'store', 'Because this endpoint fails again and again, it moves to the slow lane and gets one test call at a time.']] },
      { n: 'Repair and replay', steps: [['dev', 'api', 'The developer opens the log and sees 1,840 failed deliveries with the answer "500".'], ['dev', 'api', 'The bug is repaired. The developer presses "send failed events again".'], ['api', 'store', 'The deliveries become WAITING, with the same event ids.'], ['store', 'q', 'They enter the slow lane at a controlled speed, so the server is not flooded.'], ['q', 'send', 'The receiver skips those that it had already handled.']] }
    ]
  },
  deep: [
    { t: 'Signing: who sent this, and when?', h: `<p>The receiver's URL is public. Anyone who finds it can post <code>{"type":"invoice.paid"}</code> and get goods for free. So each message carries a proof.</p><p>We and the receiver share a secret. We calculate a fingerprint of the message that also depends on the secret. This is called an <b>HMAC</b>. The receiver does the same calculation and compares. Without the secret, nobody can produce the right fingerprint, and changing one letter of the message changes it completely.</p><p><b>Why is the time part of it?</b> An attacker could record a real message and send it again next week. The signature would still be right. So we sign "id, time, body" together, and the receiver refuses messages older than five minutes. On each repeat we sign again with the new time, while the event id stays the same.</p><p>Three mistakes make most of these checks fail or useless. Using the parsed and re-written JSON, when the signature belongs to the exact bytes that were sent. Comparing with <code>==</code>, which stops at the first wrong character and lets an attacker measure the time. And accepting the message when the header is missing.</p>`, code: `// What the customer writes (Node.js)\nfunction verify(rawBody, headers, secret) {       // rawBody: bytes as received\n  const id = headers['webhook-id'];\n  const time = headers['webhook-timestamp'];\n  if (!id || !time) return false;\n  const age = Math.abs(Date.now() / 1000 - Number(time));\n  if (!(age <= 300)) return false;                // too old, or not a number\n\n  const key = Buffer.from(secret.replace('whsec_', ''), 'base64');\n  const expected = crypto.createHmac('sha256', key)\n    .update(id + '.' + time + '.').update(rawBody).digest();\n\n  // the header may hold several signatures: "v1,abc v1,def"\n  return (headers['webhook-signature'] || '').split(' ').some(s => {\n    const given = Buffer.from(s.split(',')[1] || '', 'base64');\n    return given.length === expected.length\n        && crypto.timingSafeEqual(given, expected);  // constant time\n  });\n}` },
    { t: 'Trying again without doing harm', h: `<p>The pauses grow: 10 seconds, 1 minute, 5 minutes, 30 minutes, 2 hours, 5 hours, 10 hours, 24 hours, 24 hours. Together that is ten attempts in a little under three days. Short pauses first, because most problems are short: a restart, a full queue. Long pauses later, because a server that was down for an hour will probably stay down for a while.</p><p>Add some randomness, for example plus or minus 20%. If a customer is down for an hour, 50,000 deliveries fail at about the same time. Without randomness they all come back in the same second and knock the server down again. This is called <b>jitter</b>. See [[retries]].</p><p>The answer of the receiver guides us:</p><ul><li><b>2xx</b>: done.</li><li><b>410 Gone</b>: the receiver says "stop". Switch the endpoint off.</li><li><b>429 or 503 with Retry-After</b>: wait as long as they ask.</li><li><b>3xx</b>: do not follow it. Treat it as a failure, for the security reason explained below.</li><li><b>Everything else, also 404 and 401</b>: try again. It looks final, but most often it is a bad release that somebody will fix within the hour.</li></ul><p>After the last attempt the delivery is FAILED and stays in the log for replay. An endpoint on which <em>everything</em> has failed for three days is switched off, and the owner gets an email. Send a first warning after a few hours, when it still helps.</p>` },
    { t: 'One slow receiver must not stop the rest', h: `<p>Imagine 100 workers and one queue. Customer X has a sale and produces 20,000 events, and his server takes 10 seconds for each call. Within a moment, all 100 workers are waiting for X. Thousands of healthy customers get nothing, although their servers are fine. This is called the <b>noisy neighbour</b> problem.</p><p>Three measures, in the order I would build them:</p><ol><li><b>A cap for each endpoint.</b> At most 10 open calls for one endpoint. If the cap is reached, the delivery goes back with a new time, and the worker takes something else. This alone removes most of the danger.</li><li><b>Two lanes.</b> An endpoint whose answers have been slow or wrong lately moves to the slow lane, which has its own workers. The fast lane stays fast.</li><li><b>A circuit breaker for each endpoint.</b> After, say, 20 failures in a row, stop sending. Let one delivery through every minute as a test. If it works, open up again step by step. See [[circuit-breaker]].</li></ol><p>And a sender should not need one thread per call. Sending a webhook is nearly all waiting, so use asynchronous calls. Then one process can hold hundreds or thousands of open connections.</p>` },
    { t: 'The URL is an attack', h: `<p>We offer a service that says: "type in any address, and our servers will call it". An attacker types <code>https://169.254.169.254/...</code>. In many clouds this is an internal address that hands out access keys to the machine that asks. Or he types the address of our own admin tool. This attack is called <b>SSRF</b>, server-side request forgery: our server makes a request for him, from inside our network.</p><p>Checking the text of the URL is not enough. A harmless name such as <code>hooks.evil.example</code> can point to an internal address. It can also point to a public address when we check and to an internal one a second later, when we call.</p><p>Build several walls:</p><ul><li>Allow only <code>https</code> on normal ports.</li><li>Look up the name, refuse private, local and link-local addresses, for IPv4 and IPv6, and then <b>connect to exactly the address that was checked</b>.</li><li>Do not follow redirects. A redirect is a second, unchecked URL.</li><li>Send from a separate network that has no route to anything internal. This is the strongest wall, because it still holds when the code has a bug.</li><li>Show the customer only the status and the first part of the answer.</li></ul><p>Do these checks on every call, not only at registration, because the name can be pointed somewhere else at any time.</p>` },
    { t: 'Repeats and wrong order, seen from the receiver', h: `<p>Our promise has two consequences for the code of the customer. Put them into the documentation, with examples.</p><p><b>It may arrive twice.</b> The receiver did its work, and then the answer got lost. We repeat. So the receiver saves <code>Webhook-Id</code> in a table with a unique rule, in the same transaction as its own change. If the id exists, it answers 200 and does nothing. See [[idempotency]].</p><p><b>It may arrive in the wrong order.</b> "Invoice created" fails once and is repeated after 10 seconds, and meanwhile "invoice paid" arrives. There are two good ways to live with this:</p><ul><li><b>A version number</b> for each object in the message. The receiver ignores version 2 if it has already seen version 3.</li><li><b>A short message plus a question.</b> The event only says "invoice in_55 changed", and the receiver asks our API for the current state. Order no longer matters, because the answer is always the newest. The price is one more call, and our API must carry the load.</li></ul><p><b>Answer quickly.</b> The receiver should check the signature, save the message, answer 200, and work afterwards. Those who do ten seconds of work first will run into our time limit, and get the same event again while still busy with the first.</p>` }
  ],
  decisions: [
    { q: `Do we promise the order of events?`, options: [{ n: 'Strict order for each endpoint', good: 'Easy for receivers.', bad: 'One event that fails blocks all later ones, perhaps for days. Only one call at a time.' }, { n: 'No order, with a version number', good: 'Fast and parallel. One bad event hurts only itself.', bad: 'Receivers must compare versions.' }], pick: 1, why: `A blocked line is worse than a wrong order that the receiver can detect. Stripe also tells its users that order is not guaranteed.`, flip: `If customers copy a whole database through these events, order for each object is worth it. Then block only the events of that one object.` },
    { q: `Where do deliveries wait between attempts?`, options: [{ n: 'In a table with a "next attempt" time', good: 'Can be searched, shown to customers and changed. Any pause length.', bad: 'The database must handle many small updates.' }, { n: 'In the queue, with a delay', good: 'Little code.', bad: 'Many queues limit the delay to minutes or hours. You cannot see or change what is waiting.' }], pick: 0, why: `We need the table anyway for the log and the replay. The peak of 5,800 deliveries a second is fine if the table is split by day and updated in groups.`, flip: `For a small product with 10 events a second, a normal job library with delayed jobs is enough.` },
    { q: `What is in the message: everything, or only an id?`, options: [{ n: 'The full object', good: 'The receiver can work at once, without another call.', bad: 'May be old when it arrives. Private data travels to a URL that may be wrong.' }, { n: 'Only type and id', good: 'Always current. No private data on the way.', bad: 'Each event causes a call to our API.' }], pick: 0, why: `Most receivers want simple code. The message is signed and encrypted on the way, and the version number shows its age.`, flip: `For health or payment data, send only the id. The receiver then has to log in to read the rest.` },
    { q: `How does the receiver know that it is us?`, options: [{ n: 'A shared secret (HMAC)', good: 'Simple, quick, with libraries everywhere.', bad: 'Both sides know the secret, so both can leak it.' }, { n: 'A private key on our side, a public one for them', good: 'Nothing secret at the customer.', bad: 'Harder to explain and to set up.' }, { n: 'A list of our IP addresses', good: 'No code at all.', bad: 'Says nothing about the content. Lists get old.' }], pick: 0, why: `It is what most developers know, and mistakes are easy to find. A different secret for each endpoint limits the damage of a leak.`, flip: `If very many receivers use the same message, or if customers must not hold secrets, use the public key method.` }
  ],
  failures: [
    { if: `A sender dies after the receiver answered 200 and before the result was saved.`, then: `The lease of the delivery ends after a minute and another sender repeats it. The receiver sees the same event id twice and ignores the second. This is why we say "at least once" so clearly in the documentation.` },
    { if: `A big customer's server is down for six hours.`, then: `Its circuit opens, so we send one test call a minute. The deliveries wait in the table. When it is back, we raise the speed slowly. Other customers never notice.` },
    { if: `A cloud provider fails and 30% of all receivers are down.`, then: `Repeats pile up. The slow lane absorbs them, with its own workers and its own cap. The fast lane continues. Jitter spreads the wave of repeats after the recovery.` },
    { if: `A secret is leaked in a public code repository.`, then: `The customer asks for a new one. For a day we sign with both, the customer changes the code, and the old one ends. If the leak is being used, the customer can end the old one at once.` },
    { if: `A customer has a bug: their server answers 200, but loses the events.`, then: `From our side everything is fine. They notice a day later. Replay for a time range sends the events again, with the same ids. Without stored events we could not help.` },
    { if: `The delivery table is full of old rows and gets slow.`, then: `It is split by day. Looking for due deliveries uses an index that only contains waiting rows. Old days are removed as a whole, which takes a moment, where deleting 100 million rows would take hours.` }
  ],
  mistakes: [
    { m: `Sending the webhook inside the user's request.`, fix: `Then the slowest customer decides how fast your product is. Save the event and send it from a worker.` },
    { m: `Promising "exactly once".`, fix: `No sender can know whether a lost answer meant success. Promise at least once, and give each event a stable id.` },
    { m: `Making a new event id for each attempt.`, fix: `The id is how the receiver recognises repeats. It belongs to the event. Only the timestamp and the signature are new.` },
    { m: `Trying again every second until it works.`, fix: `You attack a server that is already in trouble. Use growing pauses with jitter, and an end.` },
    { m: `Checking the URL only when it is registered.`, fix: `The name can point to an internal address later. Check the real address at each call, and send from an isolated network.` },
    { m: `No log for the customers.`, fix: `Every problem becomes a support ticket with the question "did you send it?". Show attempts, status codes and the next time.` }
  ],
  lld: {
    zoom: `We open the <b>Senders</b> box. The fan-out worker only inserts rows, and the API is ordinary reading and writing. The sender is where all the promises are kept or broken: the cap per endpoint, signing with one or two secrets, the 10-second limit, the meaning of every status code, the growing pauses with jitter, and the end after ten attempts. The HTTP client behind the outgoing proxy, the delivery table and the Redis counter for the cap stay outside, behind interfaces, so every answer a customer's server can give can be tested in memory.`,
    flow: [
      `A sender thread takes a due delivery from the queue, together with a lease on its row, and calls <code>DeliverySender.send(delivery, endpoint, body)</code>. The body is the stored event payload, the exact bytes that will be signed.`,
      `It asks <code>EndpointCap.tryAcquire(endpointId)</code>. If 10 calls are already open to that endpoint, it does not wait: it puts the delivery back 5 seconds later with <code>DeliveryStore.reschedule</code>, without counting an attempt, and takes other work.`,
      `<code>WebhookSigner.sign</code> computes an HMAC over "id.timestamp.body" with each current secret, giving <code>v1,abc v1,def</code> during a secret change. The timestamp is new on every attempt; the event id never changes.`,
      `<code>WebhookClient.post</code> sends the call through the proxy, follows no redirects and stops after 10 seconds. It returns a <code>Reply</code>: the status, or 0 for a timeout, plus any <code>Retry-After</code>. The cap is released in a <code>finally</code> block.`,
      `The sender logs the attempt and decides. 2xx: <code>markDone</code>. 410: <code>markFailed</code> and switch the endpoint off. Anything else: <code>RetrySchedule.pauseAfter(attempts)</code> gives the next pause with jitter, made longer if the receiver asked for that.`,
      `When the schedule says "no more" after the tenth attempt, the delivery is FAILED and waits in the log for a replay.`
    ],
    classes: [
      { n: 'DeliverySender', kind: 'class', role: `Makes one attempt for one delivery and decides what happens next. It holds no state between calls, so hundreds of threads can share one object.`, has: ['WebhookClient client', 'WebhookSigner signer', 'RetrySchedule schedule', 'DeliveryStore store', 'EndpointCap cap', 'InstantSource clock'], does: ['void send(Delivery d, Endpoint ep, byte[] body)'] },
      { n: 'Delivery', kind: 'record', role: `One event for one endpoint, as read from the <code>deliveries</code> table, with the lease token that proves this sender currently owns it.`, has: ['long id', 'String eventId', 'String endpointId', 'int attempts', 'long leaseToken'] },
      { n: 'Endpoint', kind: 'record', role: `Where to send and how to sign. During a secret change it holds two secrets, newest first.`, has: ['String id', 'URI url', 'List<byte[]> secrets', 'String state'] },
      { n: 'Reply', kind: 'record', role: `What the receiver said, reduced to what the decision needs. Status 0 means no answer at all: timeout, refused connection, bad certificate.`, has: ['int status', 'Duration retryAfter (null if absent)'] },
      { n: 'WebhookSigner', kind: 'class', role: `Builds the <code>Webhook-Signature</code> header of the Standard Webhooks format. The same code is published for customers to verify with.`, does: ['String sign(String eventId, long timestamp, byte[] body, List<byte[]> secrets)'] },
      { n: 'RetrySchedule', kind: 'class', role: `The pauses from the deep dive, 10 seconds up to 24 hours, with 20% jitter. Says "stop" after ten attempts.`, has: ['List<Duration> PAUSES', 'RandomGenerator random'], does: ['Optional<Duration> pauseAfter(int attempts)'] },
      { n: 'WebhookClient', kind: 'interface', role: `The only way to call a customer. The real one uses Java's <code>HttpClient</code> with redirects off, goes through the outgoing proxy, and checks the resolved address. Tests use a scripted fake.`, does: ['Reply post(URI url, Map<String, String> headers, byte[] body, Duration timeout)'] },
      { n: 'DeliveryStore', kind: 'interface', role: `The <code>deliveries</code> and <code>attempts</code> tables. Every update includes the lease token, so a sender whose lease ran out cannot overwrite a newer result.`, does: ['boolean markDone(long id, long leaseToken, int attempts)', 'boolean markFailed(long id, long leaseToken, int attempts)', 'boolean reschedule(long id, long leaseToken, int attempts, Instant next)', 'void disableEndpoint(String endpointId, String reason)', 'void logAttempt(long id, Instant at, Reply reply)'] },
      { n: 'EndpointCap', kind: 'interface', role: `At most 10 open calls per endpoint across all senders: a counter in Redis with a time limit, so a crashed sender cannot hold a place for ever.`, does: ['boolean tryAcquire(String endpointId)', 'void release(String endpointId)'] }
    ],
    patterns: [
      { p: '[[testable-code|Dependency injection]]', where: 'Constructor of DeliverySender', why: `The interesting cases are about strangers' servers and about time: a 503 with <code>Retry-After: 3600</code>, a 410, a timeout, a full cap. A scripted <code>WebhookClient</code> and a fixed clock make each one a three-line test instead of a flaky network test.` },
      { p: '[[behavioural-patterns|Strategy]]', where: 'RetrySchedule', why: `The fast and slow lanes may want different pauses, and a large customer may negotiate a longer window. The sender asks "how long now?" and does not know the table of pauses.` },
      { p: 'Bulkhead', where: 'EndpointCap around every call', why: `Like the walls in a ship, the cap keeps one flooded endpoint from sinking the rest. It is the "noisy neighbour" fix from the deep dive, and it is checked before any thread waits on the network.` }
    ],
    code: { lang: 'Java 21', src: `public final class DeliverySender {
  private static final Duration TIMEOUT = Duration.ofSeconds(10);
  private final WebhookClient client;
  private final WebhookSigner signer;
  private final RetrySchedule schedule;
  private final DeliveryStore store;
  private final EndpointCap cap;
  private final InstantSource clock;

  public DeliverySender(WebhookClient c, WebhookSigner s, RetrySchedule r, DeliveryStore d, EndpointCap cap, InstantSource clock) {
    this.client = c; this.signer = s; this.schedule = r; this.store = d; this.cap = cap; this.clock = clock;
  }

  public void send(Delivery d, Endpoint ep, byte[] body) {
    Instant now = clock.instant();
    if (!cap.tryAcquire(ep.id())) {                    // 10 calls already open: never wait for a slow customer
      store.reschedule(d.id(), d.leaseToken(), d.attempts(), now.plusSeconds(5));   // not counted as an attempt
      return;
    }
    Reply reply;
    try {
      long ts = now.getEpochSecond();                  // new time on every attempt, same event id
      Map<String, String> headers = Map.of(
          "Webhook-Id", d.eventId(),
          "Webhook-Timestamp", Long.toString(ts),
          "Webhook-Signature", signer.sign(d.eventId(), ts, body, ep.secrets()));
      reply = client.post(ep.url(), headers, body, TIMEOUT);   // via the proxy, no redirects
    } finally {
      cap.release(ep.id());                            // also after an exception
    }
    int attempts = d.attempts() + 1;
    store.logAttempt(d.id(), now, reply);
    int s = reply.status();
    if (s >= 200 && s < 300) { store.markDone(d.id(), d.leaseToken(), attempts); return; }
    if (s == 410) {                                    // the receiver says: stop for good
      store.markFailed(d.id(), d.leaseToken(), attempts);
      store.disableEndpoint(ep.id(), "410 Gone");
      return;
    }
    Optional<Duration> pause = schedule.pauseAfter(attempts);   // 3xx, 4xx, 5xx, timeout: try again
    if (pause.isEmpty()) { store.markFailed(d.id(), d.leaseToken(), attempts); return; }
    Duration wait = pause.get();
    if ((s == 429 || s == 503) && reply.retryAfter() != null && reply.retryAfter().compareTo(wait) > 0)
      wait = reply.retryAfter();                       // they asked for a longer pause: respect it
    store.reschedule(d.id(), d.leaseToken(), attempts, now.plus(wait));
  }
}

public final class WebhookSigner {
  public String sign(String eventId, long timestamp, byte[] body, List<byte[]> secrets) {
    byte[] prefix = (eventId + "." + timestamp + ".").getBytes(StandardCharsets.UTF_8);
    StringJoiner header = new StringJoiner(" ");       // during a secret change: "v1,new v1,old"
    for (byte[] key : secrets) {
      try {
        Mac mac = Mac.getInstance("HmacSHA256");       // Mac is not thread-safe: a new one per call
        mac.init(new SecretKeySpec(key, "HmacSHA256"));
        mac.update(prefix);
        header.add("v1," + Base64.getEncoder().encodeToString(mac.doFinal(body)));   // the exact bytes sent
      } catch (GeneralSecurityException e) {
        throw new IllegalStateException("HMAC not available", e);
      }
    }
    return header.toString();
  }
}

public final class RetrySchedule {
  private static final List<Duration> PAUSES = List.of(
      Duration.ofSeconds(10), Duration.ofMinutes(1), Duration.ofMinutes(5), Duration.ofMinutes(30),
      Duration.ofHours(2), Duration.ofHours(5), Duration.ofHours(10), Duration.ofHours(24), Duration.ofHours(24));
  private final RandomGenerator random;

  public RetrySchedule(RandomGenerator random) { this.random = random; }

  /** attempts = how many calls were made so far. Empty means: give up. */
  public Optional<Duration> pauseAfter(int attempts) {
    if (attempts > PAUSES.size()) return Optional.empty();               // 10 attempts, about 3 days
    long base = PAUSES.get(attempts - 1).toMillis();
    long jitter = (long) (base * 0.2 * (2 * random.nextDouble() - 1));   // plus or minus 20%
    return Optional.of(Duration.ofMillis(base + jitter));
  }
}` },
    conc: `<p>A sender process runs hundreds of these calls at once, on virtual threads or an async client, because each call is mostly waiting. <code>DeliverySender</code>, <code>WebhookSigner</code> and <code>RetrySchedule</code> keep nothing that changes, so they are shared freely. The one trap inside the JVM is <code>Mac</code>, which is not thread-safe, so a new one is made per signature. It is cheap compared with a network call.</p><p>Between sender processes, two things are shared. The cap counter lives in Redis, increased and decreased atomically with a time limit. The delivery row is protected by its lease: every update says <code>WHERE id = :id AND lease_token = :token</code>. If this sender was frozen and its lease ran out, another sender already owns the row, and our late "done" updates nothing. The receiver may then get the event twice, which "at least once" already allows.</p>`,
    extend: `<p>Moving an endpoint to the slow lane is a decision about <em>where</em> the next attempt is queued, so it belongs to <code>DeliveryStore.reschedule</code> and the lane router, which can look at the endpoint's recent failures. The sender does not change. The per-object order twist adds one check before sending ("is the previous delivery for this invoice finished?") in the component that picks due work, again outside the sender. That is the Single Responsibility idea from [[solid]].</p><p>Switching from a shared secret to a public-key signature means a second signer with the same method. We did not extract a <code>Signer</code> interface yet, because there is one real implementation today.</p><p>We also did not put the SSRF checks in the sender. They belong in the client and the proxy, so no code path can skip them.</p>`,
    test: `<p>With a scripted <code>WebhookClient</code>, a fixed clock and a seeded random, one behaviour per test: 200 marks DONE after one attempt; 410 marks FAILED and disables the endpoint; 500 on attempt 3 reschedules about 5 minutes later; 503 with <code>Retry-After</code> of 2 hours on attempt 1 waits 2 hours, not 10 seconds; a timeout (status 0) counts as a failure; a 302 is a failure and is never followed; the tenth failure marks FAILED; a full cap reschedules 5 seconds later without increasing <code>attempts</code>; the cap is released even when the client throws.</p><p>For the signer, check that the customer-side <code>verify</code> code from the deep dive accepts our header, that changing one byte of the body makes it fail, and that two secrets give two signatures. Pauses with jitter must stay within 20% of the table.</p>`
  },
  twists: [
    { q: `Now customers copy their data through our events, so events about one object must arrive in order.`, a: `Go back to <b>Ask</b>, where we answered "no order". This is the flip of "Do we promise the order of events?": keep order per object, never per endpoint. The fan-out worker gives each delivery an object key, such as the invoice id. A sender may start the next delivery for that key only after the one before it succeeded or finally failed. So a failing event now blocks the later events of its own invoice, and nothing else. The send queues are split by a hash of the object key, so one key always lands in one place. The cap per endpoint, signatures, the proxy and the three days of repeats stay the same.` },
    { q: `Now events carry health data, and the law limits where that data may travel.`, a: `Go back to <b>Contract</b>. The decision "What is in the message?" takes its flip: send only the type, the id and the version. A wrong or stolen URL then learns almost nothing. The receiver calls our API with its own credentials to read the record, so the real data only travels on a request that checks who is asking. That adds about one API call per delivery, about 1,200 a second on average, so the API needs room for it. The attempt log no longer stores bodies with health data, only ids and status codes. Signatures, repeats, the slow lane and the outgoing proxy stay the same. See [[authn-authz]].` },
    { q: `Now our whole cloud region can fail, and events must keep flowing within 15 minutes.`, a: `Go back to <b>Break it</b>. The event log and the delivery table are the state that matters, so both are [[replication|copied]] to a second region all the time. If the copy is a little behind, some deliveries are sent again after the switch. That is fine, because we already promise at least once and every event keeps its id. A surprise appears: customers who accept calls only from our IP addresses would block the new region. So we publish the addresses of both regions in advance, and use them both now and then so the lists stay correct. Signing secrets must exist in both regions. The fan-out, the lanes and the caps stay the same.` }
  ],
  pitch: `Our services save events in an outbox, so webhooks never slow down a user. A fan-out worker creates one delivery row for each event and endpoint. Senders sign the message with HMAC over id, timestamp and body, send it through an isolated proxy, and wait at most 10 seconds. Anything but a 2xx is a failure, and the row gets a next attempt time, with growing pauses and jitter, for about three days. The main danger is one slow customer, so each endpoint has a cap on open calls, a circuit breaker, and a slow lane if it misbehaves. We promise at least once and no order, so each event has a stable id and a version. Because strangers choose the URLs, we check the real address at each call and never follow redirects. Customers get a log and a replay button. The load is about 1,200 deliveries a second.`,
  asks: [
    { q: `Why not let customers ask our API and skip all this?`, a: `They can, and for some it is the better choice. But if 50,000 customers ask every 10 seconds, that is 5,000 requests a second, nearly all answered with "nothing new". Webhooks send only when something happens. I would offer both, because asking is a good safety net for missed events.` },
    { q: `How do you keep the cap of 10 open calls when there are many senders?`, a: `I keep a counter for each endpoint in Redis, with a time limit so that a crashed sender does not hold a place for ever. It does not need to be exact: 11 or 12 calls do no harm. If Redis is down, each sender uses a small local limit.` },
    { q: `What if one endpoint needs 2,000 events a second?`, a: `A cap of 10 calls at half a second each gives only 20 a second. For healthy endpoints I raise the cap automatically, as long as they stay fast. For very large customers I would send many events in one call, or offer a stream that they read at their own speed.` },
    { q: `How do you handle an event that always breaks the receiver?`, a: `It fails by itself, because we do not keep order. After ten attempts it is marked as failed and can be seen in the log. The others pass. If we had promised strict order, this single event would have blocked the customer for days.` },
    { q: `How would you test it?`, a: `I would write a nasty receiver: it answers slowly, sends one byte a second, returns 500, redirects to internal addresses, or closes the connection. Then I run it next to healthy ones, and check that the healthy ones still get their events within 5 seconds.` },
    { q: `What do you measure?`, a: `The age of the oldest delivery in the fast lane, because it shows delay for healthy customers. The share of successful first attempts, over all and for each customer. The number of open circuits: if it jumps, the problem is probably on our side, for example the proxy.` }
  ],
  quiz: [
    { q: `The receiver did its work, but its answer got lost. What happens next?`, o: ['The event is marked as done', 'The receiver must call us', 'We send the event again with the same id', 'We send a new event with a new id'], a: 2, why: `From our side a lost answer looks like a failure. The same id allows the receiver to notice the repeat.` },
    { q: `Why is the time part of the signature?`, o: ['So that a recorded message cannot be used again later', 'To sort the events', 'To measure the delay', 'Because HMAC needs a number'], a: 0, why: `The receiver refuses old messages. An attacker cannot change the time without breaking the signature.` },
    { q: `One customer's server takes 10 seconds for each call. What protects the others first of all?`, o: ['More workers', 'A longer timeout', 'Strict order', 'A cap on open calls for each endpoint'], a: 3, why: `More workers would soon be waiting for the same slow server. A cap leaves room for everyone else.` },
    { q: `A customer registers a URL whose name points to 10.0.0.5. Why refuse it?`, o: ['Such addresses are slow', 'It would make our server call something inside our own network', 'It has no certificate', 'The customer may have made a typing error'], a: 1, why: `This is SSRF. An attacker uses our position inside the network to reach systems that are closed to the outside.` },
    { q: `"Invoice paid" arrives before "invoice created". What helps the receiver?`, o: ['Waiting a minute before each event', 'Answering 500 to both', 'A version number, or asking our API for the current state', 'A second endpoint'], a: 2, why: `Both methods find the newest state, whatever the order of arrival.` },
    { q: `Why add randomness to the pauses between attempts?`, o: ['To hide our schedule', 'To save storage', 'To keep the order', 'So that thousands of failed deliveries do not all return in the same second'], a: 3, why: `They all failed together, so without jitter they would all come back together and bring the server down again.` }
  ],
  recap: [`When you cannot know if it worked, repeat, and give the other side an id to recognise repeats.`, `The time that a call stays open is load. Limit it in seconds and in number.`, `Share fairly: a cap for each customer, and separate lanes for healthy and sick ones.`, `Growing pauses, jitter and an end make repeats harmless.`, `Sign the message together with its time.`, `If strangers choose the address, treat each call as an attack.`, `A log and a replay button save more support time than any clever algorithm.`],
  sources: [
    { t: 'Standard Webhooks: the specification', u: 'https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md' },
    { t: 'Stripe Docs: Receive events in your webhook endpoint', u: 'https://docs.stripe.com/webhooks' },
    { t: 'Svix: Webhook scalability guide', u: 'https://www.svix.com/resources/guides/webhook-scalability/' },
    { t: 'Hookdeck: Building a reliable service for sending webhooks', u: 'https://hookdeck.com/blog/building-reliable-outbound-webhooks' },
    { t: 'OWASP: Server-side request forgery prevention', u: 'https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html' }
  ]
});
