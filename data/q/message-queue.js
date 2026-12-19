SD.q({
  id: 'message-queue',
  story: `Look at the kitchen of a busy restaurant. The waiter clips an order on the rail and goes back to the guests. Any free cook takes the next order. The order stays on the rail, turned around, until the dish is finished. If a cook burns a hand and leaves, someone turns the order back, and another cook takes it. If an order is impossible to read, it is put aside for the boss, so that it does not stop everyone. A message queue is that rail.`,
  core: `A queue makes one promise: <b>once I said "I have it", the work will not be lost</b>. The promise must hold when the queue's own machine dies, and when a worker dies in the middle of a job. The difficult truth is that from outside, a slow worker and a dead worker look the same. So the queue must sometimes give the same message to a second worker, and the whole system has to live with that.`,
  clarify: [
    { q: `May a message be lost? May it be processed twice?`, a: `Never lost. Twice is acceptable if the workers can handle it.`, why: `This is called at-least-once delivery. "Exactly once" cannot be promised by the queue alone, so clear this up first. See [[delivery-semantics]].` },
    { q: `Does one message go to one worker, or to several different services?`, a: `To one worker of a group. Sometimes also to a second group, such as "send email" and "update statistics".`, why: `One worker per message means we can delete it after it is done. If many services want to read the same events again later, a log such as [[q:stream-platform|Kafka]] fits better.` },
    { q: `Must messages be handled in order?`, a: `Only messages about the same order id. Not in general.`, why: `Full order means one worker at a time, and that is slow. Order per id can be kept while many workers run.` },
    { q: `How long does one job take?`, a: `About 100 ms, sometimes 30 seconds.`, why: `It decides how many workers we need, and how long the queue waits before it believes that a worker is dead.` },
    { q: `How long can the workers be down without losing anything?`, a: `A few hours.`, why: `The messages must wait on disk. Memory would fill up in minutes.` },
    { q: `What should happen to a message that always fails?`, a: `Try a few times, then put it aside for a person.`, why: `One broken message must not be tried for ever. This asks for a dead letter queue.` }
  ],
  fr: [`A producer sends a message and gets a confirmation that it is safe.`, `Many workers share one queue, and each message goes to one of them.`, `A worker confirms when the work is done. Without that, the message is given out again.`, `Wait before trying again, and stop after a number of attempts.`, `Messages that keep failing go to a dead letter queue.`, `One message can be copied to several queues by simple rules.`],
  out: [`Reading old messages again after they are done (see [[q:stream-platform|event streaming]])`, `Running a job at a future time (see [[q:job-scheduler|job scheduler]])`, `One global order over all messages`, `Very large messages. Put the file in [[blob-storage|object storage]] and send its address`],
  nfr: [
    { k: 'Durability', v: 'A confirmed message survives the loss of one machine', why: 'The producer has already told its user "done". There is nobody left who could send it again.' },
    { k: 'Delay', v: 'Under 20 ms from sending to a free worker, for 99%', why: 'With waiting workers, the queue should feel immediate.' },
    { k: 'Throughput', v: '20,000 messages a second at peak', why: 'This needs several queues on several machines, but not a giant system.' },
    { k: 'Recovery', v: 'Under 30 seconds to continue after a machine fails', why: 'Producers can hold messages for a moment, but not for minutes.' }
  ],
  est: {
    inputs: [
      { k: 'rate', l: 'Messages per second, at peak', v: 20000, min: 10, max: 1e6 },
      { k: 'size', l: 'Bytes per message', v: 2000, min: 100, max: 100000, u: 'B' },
      { k: 'work', l: 'Time to process one message', v: 100, min: 1, max: 60000, u: 'ms' },
      { k: 'down', l: 'Minutes that all workers are down', v: 60, min: 1, max: 1440 },
      { k: 'copies', l: 'Copies of each message', v: 3, min: 1, max: 5 },
      { k: 'spare', l: 'Extra worker capacity', v: 25, min: 5, max: 300, u: '%' }
    ],
    rows: [
      { l: 'Jobs running at the same time', f: v => v.rate * v.work / 1000, n: 'Rate times duration. This is the number of worker slots you need just to keep up.' },
      { l: 'Worker slots with extra capacity', f: v => Math.ceil(v.rate * v.work / 1000 * (1 + v.spare / 100)), n: 'Without extra capacity, a backlog never becomes smaller.' },
      { l: 'Data written to disk per second, all copies', f: v => v.rate * v.size * v.copies, u: 'B', n: 'Spread over a few machines, this is easy for modern disks.' },
      { l: 'Messages waiting after the outage', f: v => v.rate * v.down * 60, n: 'All of them must be kept safely.' },
      { l: 'Disk space for them, all copies', f: v => v.rate * v.down * 60 * v.size * v.copies, u: 'B', n: 'Plan for this before the outage and not during it.' },
      { l: 'Hours to catch up afterwards', f: v => v.down / 60 / (v.spare / 100), u: 'hours', n: 'New messages still arrive. Only the extra capacity works on the backlog.' }
    ],
    so: `At the default numbers we need 2,000 jobs running at the same time, and 2,500 with extra capacity. The last row surprises most people: <b>one hour without workers takes four hours to repair</b>, because new work keeps arriving. So plan extra capacity, start more workers automatically when the queue grows, and decide which messages are still useful when they are four hours old.`
  },
  api: [
    { sig: `publish(exchange="orders", key="order.paid", id="evt-9912", body)\n-> confirmed`, d: `Sends a message. "Confirmed" comes only when a majority of the copies has stored it. Without a confirmation, send it again with the <b>same id</b>.` },
    { sig: `consume(queue="send-receipts", prefetch=20)\n-> message { id, body, attempt: 1 }`, d: `The broker pushes messages to the worker as soon as they arrive. <code>prefetch</code> is how many unconfirmed messages a worker may hold.` },
    { sig: `ack(message)`, d: `"The work is done and saved." The queue may now forget the message. Send it <em>after</em> the work and never before.` },
    { sig: `reject(message, requeue = true | false)`, d: `"I could not do it." Either it is tried again, or it goes straight to the dead letter queue, for example when the content makes no sense.` }
  ],
  data: [
    { t: 'bindings', store: 'Replicated on all broker machines', cols: [['exchange', 'text', 'Where producers send'], ['pattern', 'text', 'For example order.*'], ['queue', 'text', 'Where the copy goes']], why: `Producers know only the exchange. You can add a new queue for a new service without changing any producer.` },
    { t: 'queue log', store: 'Files on disk, on three machines', cols: [['index', 'number', 'Position in the log'], ['entry', 'message, or "7 was confirmed"', 'Everything that happened, in order'], ['term', 'number', 'Which leader wrote it']], why: `All copies store the same entries in the same order, so they all reach the same state. This is the Raft method. See [[consensus]].` },
    { t: 'queue state', store: 'Memory, rebuilt from the log', cols: [['ready', 'list of indexes', 'Waiting for a worker'], ['in_flight', 'index -> worker, since', 'Given out, not confirmed'], ['attempts', 'index -> count']], why: `Only small records stay in memory. The message bodies stay on disk, so a long backlog does not fill the memory.` },
    { t: 'processed_messages', store: 'The worker\'s own database', cols: [['message_id', 'text, primary key'], ['done_at', 'timestamp']], why: `This table is not part of the queue. It lets a worker notice that it has already done a message.` }
  ],
  evolve: [
    { n: 'Do it inside the request', how: `After payment, the web server sends the receipt email itself and then answers the customer.`, breaks: `The email provider needs 4 seconds today, so the customer waits 4 seconds. If it is down, the payment page shows an error although the money was taken.` },
    { n: 'A list in memory with a background thread', how: `Put the job in a list in the same program. A thread works on it.`, breaks: `The program restarts during a deployment and the list is gone. No error, no trace, only customers without receipts.` },
    { n: 'A table in your database', how: `Insert a row into <code>jobs</code>. Workers take rows with <code>SELECT ... FOR UPDATE SKIP LOCKED</code>, so that two workers never get the same one. This is a good design, and many companies need nothing more.`, breaks: `At thousands of jobs a second, the constant inserting and deleting hurts the same database that serves your customers. Every service also needs access to that database.` },
    { n: 'One broker machine', how: `A separate program stores messages on disk, gives each to one worker, and deletes it after the confirmation.`, breaks: `If its disk dies, all waiting messages are lost, although we had said "confirmed".` },
    { n: 'A queue with three copies', how: `One copy is the leader, two follow. A message counts as stored when two of three have it. If the leader dies, a follower that has everything takes over.`, breaks: `One queue has one leader, so it has the speed of about one machine. To go further, split the work over several queues. At 20,000 a second we would start with about eight.` }
  ],
  diagram: {
    nodes: [
      { id: 'prod', l: 'Order service', kind: 'service', c: 0, r: 1, d: `The producer. It sends "order 88 was paid" and waits for the confirmation, not for the work.`, x: `If it dies after saving the order and before sending, the message is missing. The [[outbox]] pattern closes this gap.` },
      { id: 'ex', l: 'Exchange\n(the router)', kind: 'lb', c: 1, r: 1, d: `Looks at the key, such as <code>order.paid</code>, and puts a copy in each queue that asked for it. It stores nothing itself.`, x: `It exists on every broker machine. The producer connects to another one.` },
      { id: 'lead', l: 'Queue leader\nmachine 1', kind: 'queue', c: 2, r: 1, d: `Decides the order of everything: which message came first, who works on it, what is confirmed.`, x: `A follower becomes leader within seconds. Messages in progress are given out again, so a few are done twice.` },
      { id: 'f1', l: 'Follower\nmachine 2', kind: 'queue', c: 2, r: 0, d: `Stores the same log. Its vote makes two of three, which is when a message is safe.`, x: `The leader and the other follower continue. Now no further machine may fail.` },
      { id: 'f2', l: 'Follower\nmachine 3', kind: 'queue', c: 1, r: 0, d: `The third copy, in another building. It may lag behind a little.`, x: `Same as the other follower. When it returns, it asks for what it missed.` },
      { id: 'w1', l: 'Worker A', kind: 'worker', c: 3, r: 0, d: `Takes a message, does the work, saves the result, then confirms. Workers compete: whoever is free takes the next one.`, x: `Its connection breaks. The queue gives its unconfirmed messages to others.` },
      { id: 'w2', l: 'Worker B', kind: 'worker', c: 3, r: 2, d: `The same program on another machine. Start 50 of them and they share the work without any configuration.`, x: `Same as worker A. The remaining workers become busier.` },
      { id: 'db', l: 'Results and\ndone list', kind: 'db', c: 4, r: 1, d: `Where the work is saved, together with the message id, in one transaction.`, x: `Workers cannot finish, so they do not confirm. Messages wait in the queue, which is what it is for.` },
      { id: 'dlq', l: 'Dead letter\nqueue', kind: 'queue', c: 2, r: 2, d: `Holds messages that failed five times, with the reason. An alert tells the team.`, x: `It is an ordinary queue with three copies too. If it is full or missing, failed messages could be dropped, so watch it.` },
      { id: 'ops', l: 'Developer with\na repair tool', kind: 'client', c: 1, r: 2, d: `Reads why messages failed, fixes the bug, and sends them again.`, x: `If nobody looks, the dead letter queue is only a slow way of losing messages.` }
    ],
    edges: [['prod', 'ex', 'publish'], ['ex', 'lead', 'order.paid'], ['lead', 'f1', 'copy'], ['lead', 'f2', 'copy'], ['lead', 'w1', 'deliver, ack', 1], ['lead', 'w2', 'deliver, ack', 1], ['w1', 'db', 'save'], ['w2', 'db', 'save'], ['lead', 'dlq', '5 failures', 1], ['dlq', 'ops', 'inspect', 1], ['ops', 'ex', 'send again']],
    flows: [
      { n: 'A message is sent and done', steps: [['prod', 'ex', 'The order service publishes "order 88 was paid".'], ['ex', 'lead', 'The key matches, so a copy goes to the queue "send-receipts".'], ['lead', 'f1', 'The leader writes it to disk and sends it to both followers. One answers: two of three have it.'], ['prod', 'ex', 'The producer gets the confirmation. From now on the queue is responsible.'], ['lead', 'w1', 'Worker A is free and gets the message. It is now "in flight" and hidden from the others.'], ['w1', 'db', 'A does the work and saves the result with the message id.'], ['lead', 'w1', 'A confirms. The queue forgets the message.']] },
      { n: 'A worker dies in the middle', steps: [['lead', 'w1', 'Worker A receives message 88.'], ['w1', 'db', 'A saves the result. Then its machine loses power, before it could confirm.'], ['lead', 'w2', 'The queue notices the broken connection and gives message 88 to worker B, marked as "delivered before".'], ['w2', 'db', 'B tries to save the same message id. The primary key says: already there. B skips the work.'], ['lead', 'w2', 'B confirms. The work was recorded once and not twice.']] },
      { n: 'A message that always fails', steps: [['lead', 'w1', 'Message 91 has an empty address. Worker A throws an error and rejects it.'], ['lead', 'w2', 'After a pause it is tried again, and again, by whichever worker is free.'], ['lead', 'dlq', 'After the fifth failure, the queue moves it aside. The other messages were not stopped.'], ['dlq', 'ops', 'An alert says "1 message in send-receipts.dead". A developer reads the reason.'], ['ops', 'ex', 'The bug is fixed and the message is sent again.']] }
    ]
  },
  deep: [
    { t: 'Confirm after the work, and what follows from it', h: `<p>There are only two moments to confirm, and each one has a hole.</p><ul><li><b>Before the work.</b> The worker confirms, then crashes. The queue has forgotten the message. The work is lost. This is at most once.</li><li><b>After the work.</b> The worker does the job, then crashes before confirming. The queue gives it to someone else. The work is done twice. This is at least once.</li></ul><p>No third moment exists, because "do the work" and "tell the queue" happen in two different systems, and a crash can always fall between them. So choose "after", and make doing it twice harmless. That is [[idempotency]].</p><p>The safest way is to save the message id in the same database transaction as the result. Then either both exist or neither does.</p><p>If the work is outside your database, such as charging a card, pass the message id on as an idempotency key. If the other side does not support that, for example a simple email server, you must accept that a duplicate is sometimes possible. Say so openly.</p>`, code: `BEGIN;
INSERT INTO processed_messages (message_id, done_at)
VALUES ('evt-9912', now())
ON CONFLICT DO NOTHING;
-- 0 rows inserted: someone did this already. COMMIT, ack, stop.
-- 1 row inserted: this is the first time, do the work.
UPDATE accounts SET points = points + 50 WHERE id = 42;
COMMIT;
-- Only now: ack(message)` },
    { t: 'How long to wait before a worker counts as dead', h: `<p>The queue cannot see whether a silent worker is dead or just slow. There are two common ways to decide.</p><p><b>A time limit</b>, called visibility timeout in Amazon SQS. A message that was given out is hidden for a set time, 30 seconds by default. If it was not confirmed by then, it appears again.</p><ul><li>Too short: the worker is still busy at second 31, and a second worker starts the same job. Now both run at the same time.</li><li>Too long: after a real crash, the message sits hidden for the full time.</li></ul><p>For jobs with very different lengths, set it to about a minute and let the worker extend it while it is still working, like renewing a library book.</p><p><b>The connection</b>, the way RabbitMQ works. Each worker holds an open connection. If it breaks, its messages return at once. There is also a long time limit, 30 minutes by default, for workers that are connected but stuck.</p><p>Neither way prevents overlap completely. A worker can freeze for a minute, wake up, and finish a job that someone else has already done. The check on the message id in the database is what really protects you.</p>` },
    { t: 'Prefetch: how many messages one worker may hold', h: `<p>If the queue sent one message and waited for the confirmation before sending the next, a worker would sit idle during each network trip. So it sends several in advance. The limit is called <b>prefetch</b>.</p><p>Follow a worker with jobs of 100 ms and a network trip of 2 ms:</p><ul><li><b>Prefetch 1</b>: fine here, because 2 ms of waiting per 100 ms is only 2%. With jobs of 1 ms, it would waste two thirds of the time.</li><li><b>Prefetch 1,000</b>: the first worker takes all waiting messages. You start ten more workers, and they get nothing, because everything is already in the hands of the first. If it crashes, 1,000 messages are repeated.</li></ul><p>Slow jobs want a small number, close to the number of jobs that the worker runs at once. Fast jobs want a larger one. RabbitMQ's documentation says that 100 to 300 usually gives good throughput for most cases. For our jobs, start with about 20 for a worker that runs 10 at a time.</p><p>Prefetch is also a safety valve. A slow worker stops receiving messages when it is full. The load stays in the queue, where it is safe on disk, and not in the memory of the worker. See [[backpressure]].</p>` },
    { t: 'Trying again without making it worse', h: `<p>A worker fails because the email provider is down. If the message goes straight back, it fails again after 5 ms, 200 times a second, for every message. Your workers are 100% busy doing nothing, and the provider is attacked by its own customers.</p><p>So separate two kinds of failure:</p><ul><li><b>It may work later</b>: a timeout, a 503. Wait 10 seconds, then 1 minute, then 10 minutes, with a small random extra. See [[retries]].</li><li><b>It will never work</b>: a missing field, an unknown customer. Send it to the dead letter queue at once. Trying again only costs time.</li></ul><p>Count the attempts. RabbitMQ's quorum queues have a limit of 20 deliveries by default since version 4.0, and then the message is dropped, or moved if you configured a dead letter queue. <b>Dropped</b> is the default, so configure one.</p><p>One more small print: by default this move is made without waiting for the other queue to confirm, so a crash in the wrong moment can lose the message. A setting called at-least-once dead lettering fixes it and costs some speed. Use it for anything about money.</p>` },
    { t: 'Order, and why many workers destroy it', h: `<p>The queue gives out messages in order. That does not mean they are <em>finished</em> in order:</p><ol><li>Message 1, "address changed to Paris", goes to worker A.</li><li>Message 2, "address changed to Rome", goes to worker B.</li><li>A is slow. B saves Rome, then A saves Paris. The customer lives in the wrong city.</li></ol><p>A failed message that is tried again later has the same effect, even with one worker.</p><p>Three answers, from simple to strict:</p><ul><li><b>Do not need order.</b> Put a version number in the message: "address is Rome, version 7". The worker ignores anything older than what is stored. This is usually the best answer.</li><li><b>One queue per group.</b> Use a hash of the customer id to choose one of eight queues, and let only one worker read each queue. Messages about one customer stay in line. Others run in parallel.</li><li><b>One queue, one worker.</b> Strict and slow.</li></ul><p>Note what the second answer costs: a message that keeps failing now blocks everyone behind it in that queue. You have to choose between order and progress.</p>` }
  ],
  decisions: [
    { q: `A queue or an event log?`, options: [{ n: 'Queue (RabbitMQ, SQS)', good: 'Each message has its own state, retries and delay. Add workers freely.', bad: 'Once done, it is gone. No reading again.' }, { n: 'Log (Kafka)', good: 'Many services read the same events, also old ones.', bad: 'One slow message blocks its partition. Retries are your job.' }], pick: 0, why: `We hand out work, and each piece must be done once by somebody. Single messages that fail must not stop the rest.`, flip: `If five teams want the same events, or you need to process last week again, choose the log.` },
    { q: `When does the producer get its confirmation?`, options: [{ n: 'When the leader has it in memory', good: 'Fastest.', bad: 'A crash loses confirmed messages.' }, { n: 'When two of three have it on disk', good: 'Survives one lost machine.', bad: 'Some milliseconds slower.' }], pick: 1, why: `The first requirement was "never lost". A few milliseconds are nothing next to a missing receipt.`, flip: `For measurements that are sent every second, losing some is fine, and speed may win.` },
    { q: `Push or pull?`, options: [{ n: 'Broker pushes', good: 'Lowest delay. No empty questions.', bad: 'Needs prefetch limits, or it floods slow workers.' }, { n: 'Workers pull', good: 'Workers decide their own speed. Works over plain HTTP.', bad: 'A bit more delay, or many empty answers.' }], pick: 0, why: `We want under 20 ms, and workers can hold a connection open.`, flip: `If workers are short-lived functions in the cloud, pulling with a long wait is simpler.` },
    { q: `Run it yourself or use a cloud service?`, options: [{ n: 'Managed (SQS, Amazon MQ, CloudAMQP)', good: 'Someone else repairs it at night.', bad: 'Monthly cost and fixed limits.' }, { n: 'Your own RabbitMQ', good: 'Full control and all features.', bad: 'Upgrades, disks and failures are yours.' }], pick: 0, why: `A queue is needed most when everything else is broken. Few teams of ten people can run one well.`, flip: `If data may not leave your own building, or the volume makes the bill very high, run it yourself.` }
  ],
  failures: [
    { if: `The machine with the queue leader dies.`, then: `The two followers elect a new leader that has every confirmed message. Producers without a confirmation send again, so a message can appear twice. Workers get unconfirmed messages again. Nothing is lost, and the id check removes duplicates.` },
    { if: `Two of the three machines are gone.`, then: `No majority, so the queue stops accepting messages. This is on purpose: accepting them on one machine would break our promise. Producers must keep the messages in their own database until the queue returns. See [[outbox]].` },
    { if: `Workers are slower than producers for hours.`, then: `The queue grows. Watch the <b>age of the oldest message</b>, which tells you more than the count. Start more workers, unless the database behind them is the real limit, because then more workers make it worse.` },
    { if: `The queue reaches its maximum length.`, then: `Choose beforehand: refuse new messages, so that producers feel it, or drop the oldest. For orders, refuse. For live positions of a car, drop the oldest, since they are worthless anyway.` },
    { if: `A worker freezes for 40 seconds and then continues.`, then: `The visibility timeout of 30 seconds has passed, so another worker is doing the same job. Both finish. The primary key on the message id lets only one of them save.` },
    { if: `A new version of the worker has a bug and fails on every message.`, then: `In a few minutes, thousands of good messages land in the dead letter queue. Stop consuming automatically when most messages fail. After the fix, send them back slowly. Build the tool for sending them back before you need it.` }
  ],
  mistakes: [
    { m: `Confirming the message first and then working.`, fix: `A crash loses the work without a trace. Confirm after the result is saved.` },
    { m: `Believing a product that says "exactly once".`, fix: `Ask where it applies. Between a queue and your own database, you still need the id check.` },
    { m: `Saving the order, then publishing the message, as two separate steps.`, fix: `A crash in between loses the message. Write the message to an [[outbox]] table in the same transaction.` },
    { m: `A dead letter queue that nobody watches.`, fix: `Set an alert for "more than zero" and name a person or team that owns it.` },
    { m: `Putting a 20 MB picture into a message.`, fix: `It slows every copy and every worker. Store the file elsewhere and send its address.` },
    { m: `Using a queue when the user needs the answer now.`, fix: `A queue is for work nobody is waiting for. If the screen needs the result, call the service directly.` }
  ],
  lld: {
    zoom: `We open the <b>Queue leader</b> box. The exchange only copies messages, and the followers only store the log. The leader holds the part that is easy to get wrong: which message is ready, which worker holds which message, how many each worker may hold, when a message comes back, and when it goes to the dead letter queue. The replicated log (Raft), the network connections to workers and the dead letter queue stay outside behind interfaces. Message bodies stay on disk in the log; the leader keeps only small numbers in memory.`,
    flow: [
      `The order service calls <code>QueueLeader.publish(id, body)</code>. It passes a <code>LogEntry.Published</code> to <code>ReplicatedLog.append</code> and returns a future. The producer gets its confirmation when that future completes, which is when two of three machines have the entry on disk.`,
      `The log then calls <code>apply(index, entry)</code>, one entry at a time and in order. A <code>Published</code> entry puts its index at the end of <code>ready</code>. A message the majority does not have yet can never reach a worker.`,
      `<code>dispatch()</code> walks over the <code>ConsumerSlot</code>s. Each worker with room under its prefetch gets the next indexes until it is full. The leader records an <code>InFlight</code> (who, since when), adds one to the attempt count and pushes a <code>Delivery</code> through the worker's <code>DeliverySink</code>.`,
      `The worker saves its result and calls <code>ack</code>. The leader checks that this worker really holds the message, forgets it, frees the slot and appends <code>Acked</code> so the followers forget it too.`,
      `A worker that fails calls <code>reject</code>. Below 5 attempts, a timer puts the message back after a pause from <code>RetryPolicy</code>. At 5, or if the content is broken, <code>deadLetter</code> hands it to the <code>DeadLetterQueue</code> and forgets it only after that queue has confirmed.`,
      `If a connection breaks, <code>consumerLost</code> puts all of that worker's messages back in <code>ready</code>. A timer calls <code>expireStuck</code> for workers that are connected but frozen.`
    ],
    classes: [
      { n: 'QueueLeader', kind: 'class', role: `The state of one queue on its leader machine: ready, in flight, attempts and workers. Every change happens under one lock, which keeps the rules simple.`, has: ['ReplicatedLog log', 'DeadLetterQueue dlq', 'RetryPolicy retry', 'ScheduledExecutorService timer', 'Clock clock', 'int maxAttempts', 'Duration stuckAfter', 'SequencedSet<Long> ready', 'Map<Long, InFlight> inFlight', 'Map<Long, Integer> attempts', 'Map<String, ConsumerSlot> consumers'], does: ['CompletableFuture<Long> publish(String messageId, byte[] body)', 'void apply(long index, LogEntry entry)', 'void subscribe(String consumerId, int prefetch, DeliverySink sink)', 'void ack(String consumerId, long index)', 'void reject(String consumerId, long index, boolean requeue, String reason)', 'void consumerLost(String consumerId)', 'void expireStuck()'] },
      { n: 'LogEntry', kind: 'interface', role: `A sealed interface for what is written to the replicated log. Followers and a new leader rebuild the same state by replaying these.`, does: ['record Published(String messageId, byte[] body)', 'record Acked(long index)', 'record DeadLettered(long index, String reason)'] },
      { n: 'InFlight', kind: 'record', role: `"Worker A holds message 88 since 10:41:07." Needed to check acks and to find frozen workers.`, has: ['long index', 'String consumerId', 'Instant since'] },
      { n: 'Delivery', kind: 'record', role: `What a worker receives. <code>attempt</code> above 1 tells it "this was delivered before, check your done list".`, has: ['long index', 'String messageId', 'byte[] body', 'int attempt'] },
      { n: 'ConsumerSlot', kind: 'class', role: `One connected worker: its prefetch limit and how many messages it holds right now. Changed only under the leader's lock.`, has: ['String id', 'int prefetch', 'int holding', 'DeliverySink sink'], does: ['boolean hasRoom()', 'void take()', 'void release()', 'String id()', 'DeliverySink sink()'] },
      { n: 'ReplicatedLog', kind: 'interface', role: `Raft behind one method. <code>append</code> completes when a majority has the entry on disk, then the log calls <code>apply</code> on every machine in the same order.`, does: ['CompletableFuture<Long> append(LogEntry entry)', 'LogEntry.Published message(long index)'] },
      { n: 'DeliverySink', kind: 'interface', role: `The open connection to one worker. <code>deliver</code> only fills a network buffer and never blocks. A broken connection is reported later, on another thread, as <code>consumerLost</code>.`, does: ['void deliver(Delivery delivery)'] },
      { n: 'DeadLetterQueue', kind: 'interface', role: `Another replicated queue. The future completes when it has safely stored the message.`, does: ['CompletableFuture<Void> put(LogEntry.Published message, String reason)'] },
      { n: 'RetryPolicy', kind: 'interface', role: `How long to wait before attempt number n: 10 seconds, 1 minute, 10 minutes, with a little randomness.`, does: ['Duration delayBefore(int attempt)'] }
    ],
    patterns: [
      { p: '[[state-machines|Replicated state machine]]', where: 'QueueLeader.apply, fed by ReplicatedLog', why: `Every machine applies the same entries in the same order, so a follower that becomes leader has the same ready list. This is how "a confirmed message survives the loss of one machine" becomes code. See [[consensus]].` },
      { p: '[[behavioural-patterns|Strategy]]', where: 'RetryPolicy', why: `"Wait 10 s, 1 min, 10 min" is a choice that differs per queue. Receipts and payments can use different policies without touching the leader.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Log, sinks, dead letter queue, timer and clock all come in from outside', why: `A test can use a log that commits at once, sinks that record deliveries, and a clock it moves by hand, and check "frozen for 31 minutes" in a millisecond.` }
    ],
    code: { lang: 'Java 21', src: `public sealed interface LogEntry {
  record Published(String messageId, byte[] body) implements LogEntry {}
  record Acked(long index) implements LogEntry {}
  record DeadLettered(long index, String reason) implements LogEntry {}
}                                                   // InFlight and Delivery are plain records, see the list

public final class QueueLeader {
  private final ReplicatedLog log;
  private final DeadLetterQueue dlq;
  private final RetryPolicy retry;
  private final ScheduledExecutorService timer;
  private final Clock clock;
  private final int maxAttempts;                  // 5 on this page
  private final Duration stuckAfter;              // for workers that are connected but frozen
  private final SequencedSet<Long> ready = new LinkedHashSet<>();     // guarded by "this", like the 3 below
  private final Map<Long, InFlight> inFlight = new HashMap<>();
  private final Map<Long, Integer> attempts = new HashMap<>();
  private final Map<String, ConsumerSlot> consumers = new LinkedHashMap<>();

  public QueueLeader(ReplicatedLog log, DeadLetterQueue dlq, RetryPolicy retry,
                     ScheduledExecutorService timer, Clock clock, int maxAttempts, Duration stuckAfter) {
    this.log = log; this.dlq = dlq; this.retry = retry; this.timer = timer;
    this.clock = clock; this.maxAttempts = maxAttempts; this.stuckAfter = stuckAfter;
  }

  public CompletableFuture<Long> publish(String messageId, byte[] body) {
    return log.append(new LogEntry.Published(messageId, body)); // completes when 2 of 3 have it on disk
  }

  /** The log calls this for each committed entry, in order. A new leader replays the log the same way. */
  public synchronized void apply(long index, LogEntry entry) {
    switch (entry) {
      case LogEntry.Published p -> ready.addLast(index);
      case LogEntry.Acked a -> { ready.remove(a.index()); attempts.remove(a.index()); }
      case LogEntry.DeadLettered d -> { ready.remove(d.index()); attempts.remove(d.index()); }
    }
    dispatch();
  }

  public synchronized void subscribe(String consumerId, int prefetch, DeliverySink sink) {
    consumers.put(consumerId, new ConsumerSlot(consumerId, prefetch, sink));
    dispatch();
  }

  public synchronized void ack(String consumerId, long index) {
    if (takeBack(consumerId, index) == null) return;  // late answer from a worker we gave up on
    attempts.remove(index);
    log.append(new LogEntry.Acked(index));            // followers forget it too; no need to wait
    dispatch();
  }

  public synchronized void reject(String consumerId, long index, boolean requeue, String reason) {
    if (takeBack(consumerId, index) == null) return;
    int attempt = attempts.getOrDefault(index, 0);    // counted when it was delivered
    if (!requeue || attempt >= maxAttempts) { deadLetter(index, reason); return; }
    Duration wait = retry.delayBefore(attempt + 1);   // do not hammer a provider that is down
    timer.schedule(() -> backToReady(List.of(index)), wait.toMillis(), TimeUnit.MILLISECONDS);
  }

  public synchronized void consumerLost(String consumerId) {   // its connection broke
    consumers.remove(consumerId);
    backToReady(heldWhere(f -> f.consumerId().equals(consumerId)));
  }
  public synchronized void expireStuck() {                     // the timer calls this every few seconds
    Instant limit = clock.instant().minus(stuckAfter);
    backToReady(heldWhere(f -> f.since().isBefore(limit)));
  }
  private List<Long> heldWhere(Predicate<InFlight> test) {     // caller holds the lock
    return inFlight.values().stream().filter(test).map(InFlight::index).toList();
  }

  private synchronized void backToReady(List<Long> indexes) {
    for (long index : indexes) {
      InFlight f = inFlight.remove(index);
      ConsumerSlot c = f == null ? null : consumers.get(f.consumerId());
      if (c != null) c.release();                     // its later ack will be ignored
      ready.addLast(index);
    }
    dispatch();
  }

  private InFlight takeBack(String consumerId, long index) {   // caller holds the lock
    InFlight f = inFlight.get(index);
    if (f == null || !f.consumerId().equals(consumerId)) return null;
    inFlight.remove(index);
    consumers.get(consumerId).release();              // the worker has room for one more
    return f;
  }

  private void dispatch() {                            // caller holds the lock
    for (ConsumerSlot c : consumers.values()) {
      while (c.hasRoom() && !ready.isEmpty()) {        // prefetch reached: the rest waits here, safely
        long index = ready.removeFirst();
        int attempt = attempts.merge(index, 1, Integer::sum);
        inFlight.put(index, new InFlight(index, c.id(), clock.instant()));
        c.take();
        LogEntry.Published m = log.message(index);
        c.sink().deliver(new Delivery(index, m.messageId(), m.body(), attempt));
      }
    }
  }

  private void deadLetter(long index, String reason) { // caller holds the lock
    dlq.put(log.message(index), reason).whenComplete((ok, err) -> {
      if (err != null) backToReady(List.of(index));    // not stored there: keep it, never drop it
      else log.append(new LogEntry.DeadLettered(index, reason));
    });
  }
}` },
    conc: `<p>All changing state of one queue (<code>ready</code>, <code>inFlight</code>, <code>attempts</code> and the slots) is guarded by one lock, the leader object itself. Each operation holds it for microseconds. This mirrors the real design: one queue has one leader that decides the order of everything, and you scale by having more queues, each with its own leader and lock.</p><p>Four threads call in: network threads (<code>ack</code>, <code>reject</code>, <code>consumerLost</code>), the log's apply thread, and the timer. The rule that keeps this safe is <b>never wait while holding the lock</b>. <code>publish</code> does not take the lock at all while the followers confirm. <code>deliver</code> only fills a socket buffer. The dead letter confirmation comes back later as a callback. One simplification: <code>log.message</code> reads from disk under the lock; a real broker keeps recent bodies in a small cache.</p><p>Across machines, the replicated log decides. In-flight records are not logged, so after a failover every unconfirmed message is ready again. That is at-least-once, and workers handle it with their done list.</p>`,
    extend: `<p>The leader depends only on interfaces, the Dependency Inversion idea in [[solid]]. A delayed message ("deliver in 10 minutes") is a new <code>LogEntry</code> and one more case in <code>apply</code>; the compiler finds every switch that must handle it, because the interface is sealed. Per-queue retry rules are a different <code>RetryPolicy</code>. Order per customer, from the deep dive, does not change this class: the exchange hashes the customer id to one of eight queues, each with one consumer.</p><p>What we deliberately kept out: priorities, message lifetimes and queue length limits. Each one adds a branch to <code>dispatch</code>. Add them when a requirement names them, not before.</p>`,
    test: `<p>Unit tests use a fake log that commits at once and stores bodies in a list, recording sinks, a fake dead letter queue whose future the test completes, a manual timer and a movable clock. One behaviour per test: nothing is delivered before <code>apply</code>; a worker with prefetch 2 never holds 3; an ack from the wrong worker is ignored; <code>consumerLost</code> makes its messages ready with attempt 2; the fifth rejection goes to the dead letter queue; a failed dead letter put keeps the message; a frozen worker's message returns after <code>stuckAfter</code>.</p><p>A replay test applies the same log to a fresh leader and compares the ready lists. A stress test runs 16 threads doing random acks and rejects and checks that every index ends either acked or dead-lettered, never both and never lost.</p>`
  },
  twists: [
    { q: `Now there are 1 million messages a second, 50 times more.`, a: `Go back to <b>Size</b>. That is about 100,000 jobs in parallel and 6 GB a second written to disk with three copies. One queue has one leader, so you would need hundreds of queues, and each keeps a record in memory for every message in flight. At this size the decision "A queue or an event log?" starts to flip to the log. A partition only stores one reading position per group instead of the state of each message, which is far cheaper. The price comes back: a failing message blocks its partition, so you copy it to a separate retry topic and move on. Idempotent workers and dead letters stay. See [[streams]].` },
    { q: `Now the queue must survive the loss of a whole region, not only one machine.`, a: `Go back to <b>Ask</b> and <b>Draw</b>. Today the three copies sit in three buildings of one region. If the producer's confirmation must wait for a copy in another region, each publish takes 50 to 100 ms longer, and the 20 ms goal is gone. So the decision "When does the producer get its confirmation?" has two honest options: wait for the far copy and accept the delay, or copy to the other region in the background and accept that the last seconds may be lost. If you choose the second, producers keep messages in their [[outbox]] until the far copy confirms, so they can send them again. Idempotent workers stay and absorb the duplicates.` },
    { q: `Now the producers are 5 million sensors on weak mobile networks, each sending one reading a minute.`, a: `Go back to <b>Understand</b>. That is about 83,000 messages a second, but the real change is 5 million connections from small devices that drop off all the time. Brokers are not built to hold that many. A new layer of gateways appears, speaking a light protocol such as MQTT, which hold the connections and publish to the queue in batches. A single reading is worth little and the next one comes in a minute, so the decision "When does the producer get its confirmation?" may flip to the faster option. Give readings a short lifetime and drop old ones after an outage. Competing workers stay.` }
  ],
  pitch: `The queue separates accepting work from doing it. A producer publishes to an exchange, which puts a copy in each interested queue. Every queue has a leader and two followers on different machines, and the producer gets its confirmation when two of three have the message on disk. Workers compete for messages and confirm only after the result is saved. If a worker dies, its messages go to another one, so a message can be done twice. Workers handle that by saving the message id in the same transaction as the result. Failures are tried again with growing pauses, and after five attempts the message goes to a dead letter queue with an alert. At 20,000 messages a second and 100 milliseconds each, we need about 2,000 jobs in parallel. I would add 25 per cent, because after an hour of outage we need four hours to catch up.`,
  asks: [
    { q: `Can you guarantee exactly once?`, a: `Not delivery. The confirmation itself can get lost, so the queue cannot know. What I can give is that the effect happens once: deliver at least once, and ignore repeats with a unique id in the database. From outside, that looks the same.` },
    { q: `Why not simply use a database table?`, a: `For up to a few hundred jobs a second I would. It has a great advantage: the job and the business data are saved in one transaction. I move to a real queue when the load disturbs the main database, or when several services need the messages.` },
    { q: `How do you scale beyond one queue?`, a: `One queue has one leader and one order, so it has a limit. I split by a hash of the customer id over several queues, with their leaders on different machines. Order per customer stays, and the total order is gone, which nobody needed.` },
    { q: `How do you decide the number of workers automatically?`, a: `I use the age of the oldest message, or the waiting messages divided by the speed of one worker. CPU is a bad signal, because workers often just wait for other systems. And I set an upper limit, so that 500 workers do not crush the database.` },
    { q: `What if a message becomes useless after some time?`, a: `I give it a lifetime. "Your taxi is here" is worthless after ten minutes. After an outage, dropping old messages also makes the catching up much shorter.` },
    { q: `How would you change the format of the messages later?`, a: `Old messages are still waiting when the new worker starts, and old workers see new messages during the deployment. So I only add optional fields, and never rename or remove one in the same step. First the workers learn the new format, then the producers use it.` },
    { q: `What wakes you up at night?`, a: `Three alerts: the oldest message is older than five minutes, there is something in a dead letter queue for money, and the disk of a broker is over 70% full. The plain length of the queue is only a chart, not an alert.` }
  ],
  quiz: [
    { q: `A worker saves the result and crashes before it confirms. What happens?`, o: ['The message is lost', 'Another worker gets it', 'The queue knows it is done', 'The producer sends it again'], a: 1, why: `Without a confirmation, the queue must assume that the work was not done. This is why workers must handle repeats.` },
    { q: `2,000 messages arrive each second, and each takes 50 ms. How many jobs must run in parallel?`, o: ['40', '2,000', '1,000', '100'], a: 3, why: `Rate times duration: 2,000 × 0.05 = 100. And a few more, so that a backlog can shrink.` },
    { q: `You start ten more workers, but they get no messages, although 900 are "in flight". What is the likely cause?`, o: ['The prefetch is too high', 'The network is slow', 'The queue has too few copies', 'The messages are too large'], a: 0, why: `The old workers hold hundreds of messages in advance. A lower prefetch leaves them in the queue for whoever is free.` },
    { q: `One message has broken data and fails every time. What should the design do?`, o: ['Retry until it works', 'Confirm it, write a log line, and continue as normal', 'Set it aside after a few attempts and alert someone', 'Stop the queue'], a: 2, why: `It will never work, so retrying wastes capacity. Confirming it hides the problem. Setting it aside keeps both the data and the flow.` },
    { q: `Why are three copies used with "two must confirm"?`, o: ['Three is faster than two', 'One machine can fail without losing data', 'Workers read from all three to share the load', 'The third is for backups'], a: 1, why: `Any two of three include at least one machine with each confirmed message, so a new leader never misses one.` },
    { q: `Five different teams want to read the same events, and one wants to start from last month. What fits?`, o: ['An event log', 'One queue with five workers', 'A dead letter queue', 'A higher prefetch'], a: 0, why: `In a queue, a finished message is gone. A log keeps events, and each team has its own reading position.` }
  ],
  recap: [`Ask what the user is waiting for. Everything else can go in a queue.`, `"Done" and "I told you that it is done" are two events, and a crash can always come between them.`, `Deliver at least once, and make repeats harmless.`, `You cannot tell slow from dead. Design so that a wrong guess does no harm.`, `Rate times duration tells you how much must run in parallel.`, `A backlog shrinks only with your extra capacity.`, `Have a place for things that fail, and a person who looks at it.`],
  sources: [
    { t: 'RabbitMQ docs: quorum queues', u: 'https://www.rabbitmq.com/docs/quorum-queues' },
    { t: 'RabbitMQ docs: acknowledgements, confirms and prefetch', u: 'https://www.rabbitmq.com/docs/confirms' },
    { t: 'Amazon SQS docs: visibility timeout', u: 'https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html' },
    { t: 'RabbitMQ docs: dead letter exchanges', u: 'https://www.rabbitmq.com/docs/dlx' },
    { t: 'Amazon Builders\' Library: Avoiding insurmountable queue backlogs', u: 'https://aws.amazon.com/builders-library/avoiding-insurmountable-queue-backlogs/' }
  ]
});
