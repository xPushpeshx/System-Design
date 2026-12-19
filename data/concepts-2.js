/* Concepts, part 2: asynchronous work, many machines agreeing, staying up, security and structure, special tools */

SD.c({
  id: 'message-queues',
  short: `A waiting line for work. One program drops a message and moves on. Another picks it up when it is ready, and the queue keeps it safe in between.`,
  picture: `The order rail in a kitchen. The waiter clips a ticket to the rail and goes back to the guests. The cooks take tickets when they have a free hand. If ten orders arrive together, the rail gets longer, but no waiter stands still and no order is forgotten.`,
  why: `When you place an order, the shop must save it, send an email, tell the warehouse and update statistics. If the web request does all of that, you wait for four systems, and one broken mail server means that nobody can buy anything.`,
  how: `<p>Before: <code>POST /orders</code> saves the order (30 ms), sends the email (900 ms) and calls the warehouse (300 ms). The user waits 1.2 seconds. After: it saves the order, puts the message <code>{"orderId": 91}</code> in a queue, and answers in about 40 ms.</p><p>The life of a message:</p><ol><li>A worker receives it. The queue does not delete it. It <b>hides</b> it from the others for, say, 30 seconds.</li><li>The worker sends the email and then <b>acknowledges</b> (ack) the message. Only now is it deleted.</li><li>If the worker crashes before the ack, the 30 seconds run out and another worker gets the message.</li></ol><p>This is safe, and it has a consequence. If the worker crashes <em>after</em> sending the email but before the ack, the email is sent twice. Every worker must expect repeats. See [[idempotency]] and [[delivery-semantics]].</p><p>The same happens if the job needs 45 seconds and the message is hidden for 30. A second worker starts while the first is still busy. Set the time well above the longest normal job.</p><p>Some messages can never succeed, for example an order that has no email address. After 5 attempts the queue moves it to a <b>dead-letter queue</b>, so that it does not block the rest. Somebody must look at that queue, so put an alert on it.</p><p>Do the arithmetic too. If 1,000 messages a minute arrive and your workers finish 600, the backlog grows by 400 every minute. A queue absorbs a peak. It does not replace capacity. See [[backpressure]].</p>`,
  use: [`Work the user is not waiting for: emails, thumbnails, reports, syncing with other systems.`, `Smoothing peaks, so that workers run at a steady pace.`, `Letting one side be down for an hour without losing anything.`],
  avoid: [`Work the user needs before the next screen, such as "is my card accepted?". You would only build a slow, complicated request.`, `Putting large files in messages. Store the file in [[blob-storage]] and send its key.`, `Assuming strict order. With several workers, message 2 can finish before message 1.`],
  confuse: [
    { m: `The queue makes sure that each message is handled once.`, fix: `Nearly all queues promise <em>at least</em> once. Duplicates are rare, normal, and your job.` },
    { m: `It is in the queue, so it is done.`, fix: `It is only promised. Tell the user "we are working on it", and have a place to show failures.` }
  ],
  senior: [
    { say: `What is the age of the oldest message?`, mean: `A better health signal than the length. 10,000 messages may be fine if they are two seconds old, and 50 are bad if they are an hour old.` },
    { say: `Is that a poison message?`, mean: `One bad message fails, returns and fails again for ever, and keeps the workers busy.` }
  ],
  work: `Find a slow endpoint in your product and list what it does before it answers. Mark each step with "the user needs this now" or "the user does not". Everything in the second group could move to a queue. If you already have queues, check whether anyone looks at the dead-letter queue.`,
  check: [
    { q: `Why does the queue keep a message after handing it out?`, a: `The worker may crash. Without the copy, the work would be lost.` },
    { q: `A job takes up to 2 minutes and the message is hidden for 30 seconds. What happens?`, a: `The message becomes visible again and a second worker does the same job at the same time.` }
  ],
  sources: [
    { t: 'AWS: SQS visibility timeout', u: 'https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html' },
    { t: 'RabbitMQ: Acknowledgements and confirms', u: 'https://www.rabbitmq.com/docs/confirms' },
    { t: 'AWS Builders\' Library: Avoiding insurmountable queue backlogs', u: 'https://aws.amazon.com/builders-library/avoiding-insurmountable-queue-backlogs/' },
    { t: 'AWS: Dead-letter queues', u: 'https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html' }
  ]
});

SD.c({
  id: 'streams',
  short: `A stream, or event log, is a list that only grows. Many readers go through it at their own speed, and reading does not remove anything.`,
  picture: `A newspaper archive. Each day's paper is added at the end and never changed. One reader is at page 900 and another at page 12. Neither disturbs the other, and a new reader can start at page 1. Each reader needs only a bookmark.`,
  why: `With a normal queue, a message is gone once somebody has handled it. Then the fraud team wants the same orders, and the search team too, and next year a new service wants all orders since January. Sending one more copy to each new reader does not scale, and the past cannot be sent again.`,
  how: `<p>Take an <code>orders</code> topic in Kafka, split into 4 <b>partitions</b>.</p><ol><li>The shop writes "order 91 paid" with the key <code>91</code>. The hash of the key picks a partition, say number 2. It is added at the end and gets the position (<b>offset</b>) 5,017.</li><li>Every event with key 91 goes to partition 2, so "paid" always comes before "shipped". Between different partitions there is no order.</li><li>The email service reads as one <b>consumer group</b>. Its members share the partitions, and each partition goes to one member. With 4 partitions, a fifth member sits idle.</li><li>The fraud service is another group with its own offsets. It reads the same events independently.</li></ol><p>Each group saves its offset, which is the bookmark. If it saves <em>after</em> doing the work, a crash means that a few events are handled again. If it saves <em>before</em>, a crash means that some are skipped. Most teams choose the first and make the work safe to repeat.</p><p>Events are kept for a set time (Kafka's default is 7 days) whether or not they have been read. If you find a bug on Tuesday, you can fix it, move the bookmark back to Monday and process everything again. A normal queue cannot do that. But a reader that is down for longer than the retention loses data.</p><p><b>Lag</b> is how far the bookmark is behind the end. It is the number to watch.</p><p>The line is getting thinner: since version 4.2 Kafka also offers queue-like <em>share groups</em> for production use, where messages are acknowledged one by one.</p>`,
  use: [`Several systems that need the same events.`, `Order that matters per customer, per order or per device.`, `Rebuilding a search index, a cache or a report from history.`],
  avoid: [`A simple list of jobs with a few hundred items an hour. A queue, or even a database table, is easier to run.`, `Jobs of very different length in one partition. One slow event holds up everything behind it.`, `Using it as a database that you search by id.`],
  confuse: [
    { m: `Kafka keeps all messages in order.`, fix: `Only inside one partition. Events that must stay in order need the same key.` },
    { m: `More consumers always means more speed.`, fix: `In a consumer group the number of partitions is the limit. Adding partitions later changes which key goes where, so plan some spare ones.` }
  ],
  senior: [
    { say: `What is the consumer lag?`, mean: `How many events, or minutes, is this reader behind? If it keeps growing, it will never catch up.` },
    { say: `What are we keying by?`, mean: `The key decides the order and the balance. Keying by country sends half of the traffic to one partition.` }
  ],
  work: `If your company uses Kafka, Kinesis or something similar, pick one topic and find out its key, its number of partitions, how long events are kept and which groups read it. Then ask what happens if one of those groups is down over a long weekend.`,
  check: [
    { q: `A topic has 6 partitions and a group has 8 members. How many are working?`, a: `6. Two are idle.` },
    { q: `What can you do with a log that a classic queue does not allow?`, a: `Read old events again, for example after fixing a bug.` }
  ],
  sources: [
    { t: 'Apache Kafka: Introduction', u: 'https://kafka.apache.org/intro' },
    { t: 'Apache Kafka: Design', u: 'https://kafka.apache.org/42/design/design/' },
    { t: 'Apache Kafka: Broker settings (retention)', u: 'https://kafka.apache.org/42/configuration/broker-configs/' }
  ]
});

SD.c({
  id: 'outbox',
  short: `Writing to a database and a message queue cannot be done as one step. Save the message in the same database transaction, and let a second program send it.`,
  picture: `You write a cheque and note it in your own book at the same desk. The envelope goes into your out-tray. Later someone takes everything in the tray to the post. If you are called away in the middle, the tray still shows what has not been sent.`,
  why: `The shop must save the order <em>and</em> tell the warehouse. These are two systems, and the program can die between the two steps. Whichever step you put first, there is a crash that leaves them disagreeing, and nobody gets an error message.`,
  how: `<p>This is the <b>dual write</b> problem:</p><ul><li>Save first, then send: the program crashes in between. The order is paid for and the warehouse never hears of it.</li><li>Send first, then save: the save fails. The warehouse ships an order that does not exist.</li><li>Send inside the transaction: the message leaves at once, then the transaction rolls back. Same problem.</li></ul><p>The way out is to use the one thing that really is all-or-nothing, a single database [[transactions|transaction]].</p><ol><li>In one transaction, insert the row in <code>orders</code> and a row in <code>outbox</code> that holds the message. Either both exist or neither does.</li><li>A separate program, the <b>relay</b>, looks for unsent rows every second, publishes them, and marks them as sent.</li></ol><p>If the relay crashes after publishing but before marking, it publishes the same message again on restart. So the outbox gives you <b>at least once</b>. Put a unique event id in each message, so that readers can drop repeats.</p><p>One trap: do not let the relay remember "I have sent everything up to id 100" and ask for larger ids. Transaction 100 may take its id first and commit <em>after</em> 101. The relay would skip it for ever. Look for <code>sent_at IS NULL</code> instead.</p><p>At high volume, tools such as Debezium read the database's own change log instead of asking the table each second. This is called change data capture (CDC). The idea is the same.</p>`,
  code: `BEGIN;
INSERT INTO orders (id, user_id, total) VALUES (91, 42, 59.90);
INSERT INTO outbox (event_id, type, payload)
  VALUES (gen_random_uuid(), 'OrderPlaced', '{"orderId": 91}');
COMMIT;

-- the relay, every second, in its own transaction
SELECT * FROM outbox WHERE sent_at IS NULL
 ORDER BY id LIMIT 100 FOR UPDATE SKIP LOCKED;
-- publish each row, then: UPDATE outbox SET sent_at = now() WHERE id = ...`,
  use: [`Whenever a database change must reliably cause a message, an email or a webhook.`, `Keeping a search index or another service in step with your tables.`, `As the sending side of each step in [[saga|a saga]].`],
  avoid: [`Events you can afford to lose, such as page views. Send them directly.`, `When the same database can do the whole job. A jobs table in that database needs no message broker at all.`, `An outbox table that nobody empties. Delete the sent rows regularly.`],
  confuse: [
    { m: `Wrapping both calls in try/catch solves it.`, fix: `A catch block does not run when the machine loses power or the process is killed.` },
    { m: `The outbox gives exactly-once delivery.`, fix: `It removes lost messages and phantom messages. Repeats remain, and the reader must handle them.` }
  ],
  senior: [
    { say: `That is a dual write.`, mean: `You change two systems without a shared transaction. Sooner or later they will disagree.` },
    { say: `Can we use CDC for this?`, mean: `Let a tool read the database's change log and publish from there, so the application code does not have to.` }
  ],
  work: `Search for code that saves something and then publishes, sends or calls on the next lines. Ask: "what if the process is killed exactly here?" Then look for old complaints of the type "the order exists but the email never came".`,
  check: [
    { q: `Why does the message go in the same database as the order?`, a: `One transaction can then cover both, so they appear together or not at all.` },
    { q: `When does the outbox send a duplicate?`, a: `When the relay publishes and then crashes before it marks the row as sent.` }
  ],
  sources: [
    { t: 'microservices.io: Transactional outbox', u: 'https://microservices.io/patterns/data/transactional-outbox.html' },
    { t: 'Debezium: Reliable data exchange with the outbox pattern', u: 'https://debezium.io/blog/2019/02/19/reliable-microservices-data-exchange-with-the-outbox-pattern/' },
    { t: 'AWS: Transactional outbox pattern', u: 'https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html' }
  ]
});

SD.c({
  id: 'batch-stream',
  short: `Batch processing handles a large, finished pile of data at once. Stream processing handles each event soon after it arrives, before the pile is complete.`,
  picture: `Washing up. Batch: let the dishes collect all day and run the machine at night. Stream: wash each plate as it comes from the table. The machine uses less effort per plate, but if you need a clean plate at noon, you have to wash it now.`,
  why: `Some questions can wait until tomorrow, such as monthly invoices. Others lose their value in minutes, such as "is this card being stolen right now?". Waiting for complete data makes the answer easier and later. Answering early means working with data that is not all there.`,
  how: `<p>The task: count clicks per 5 minutes for a dashboard, with 50 million clicks a day (about 580 a second).</p><p><b>Batch.</b> At 01:00 a job reads yesterday's files. It splits them over 20 machines, each counts its part, and the results are added up. If a machine dies, its part is done again. If the code had a bug, fix it and run the day again. It is simple and repeatable, and the answer is up to a day old.</p><p><b>Stream.</b> A program keeps a running count for each 5-minute <b>window</b> and shows it within seconds. Now you meet time itself. There are two kinds:</p><ul><li><b>Event time</b>: when the click happened.</li><li><b>Processing time</b>: when it reached you.</li></ul><p>A phone in a tunnel records a click at 10:04:50 and sends it at 10:07. It belongs to the window 10:00 to 10:05. If you count by arrival, it lands in the wrong window, and the graph changes whenever the network has a bad moment.</p><p>So you count by event time. But when is the window finished? You can never be sure, so you decide: "I assume that nothing more than 3 minutes late will come." That moving line is called a <b>watermark</b>. When it passes 10:05, the result is published. Anything later is dropped, or published as a correction. A longer wait is more correct, and a shorter one is faster.</p><p>The running counts are state. They must be saved regularly (a checkpoint), or a restart loses them.</p>`,
  use: [`Batch for invoices, reports, training data and recalculating history.`, `Streams for fraud checks, alerts, live dashboards and search indexes that must be fresh.`, `A small batch every 5 minutes, which is often fresh enough and far easier than a real stream.`],
  avoid: [`Streaming because it sounds modern, when the report is read once a week.`, `A batch job that grows until the nightly run is still going in the morning.`, `Counting money in a stream with no batch job that checks the total.`],
  confuse: [
    { m: `Streaming means fast and batch means slow.`, fix: `Per item, batch is usually cheaper and gets more done per second. What streaming gives you is a fresh answer.` },
    { m: `Events arrive in the order in which they happened.`, fix: `Networks, retries and offline phones mix them up. Use the time inside the event.` }
  ],
  senior: [
    { say: `How fresh does it really need to be?`, mean: `If someone says "real time", ask what they will do with it in the first minute. The answer is often "nothing".` },
    { say: `Can we replay it?`, mean: `If the logic was wrong, can we run the old data through the new code and replace the results?` }
  ],
  work: `List the scheduled jobs in your system (cron, Airflow, Jenkins, SQL Agent). For one of them, write down when it runs, how long it takes, what happens if it runs twice, and what happens if it fails on a Saturday.`,
  check: [
    { q: `A click from 10:04 arrives at 10:20, and the watermark waits 3 minutes. What happens?`, a: `The window has already been published. The click is dropped or causes a correction, depending on your rule.` },
    { q: `Why keep the raw events after they have been counted?`, a: `So you can calculate again when the code had a bug or the question changes.` }
  ],
  sources: [
    { t: 'Tyler Akidau: Streaming 101', u: 'https://www.oreilly.com/radar/the-world-beyond-batch-streaming-101/' },
    { t: 'Apache Flink: Event time and watermarks', u: 'https://nightlies.apache.org/flink/flink-docs-stable/docs/concepts/time/' },
    { t: 'Google: MapReduce paper', u: 'https://research.google/pubs/mapreduce-simplified-data-processing-on-large-clusters/' }
  ]
});

SD.c({
  id: 'backpressure',
  short: `A way for a slow part of a system to tell the fast part before it to slow down, so that work does not pile up until something breaks.`,
  picture: `Pouring water through a funnel. If you pour faster than it drains, it spills over. Backpressure is you watching the level and pouring more slowly. Without it, you need a bigger funnel every minute.`,
  why: `Any two connected parts have different speeds. If the first one is faster, the difference has to go somewhere, and usually that is memory. It looks fine for an hour. Then the process runs out of memory and loses everything it was holding.`,
  how: `<p>A collector receives 1,000 events a second, and the database can save 800. The difference is 200 a second.</p><p><b>Without a limit:</b> after one hour 720,000 events are waiting in memory. A new event waits 720,000 / 800 = 900 seconds, which is 15 minutes. At 2 KB each they use about 1.4 GB. Then the process is killed for using too much memory, and all 720,000 are gone.</p><p><b>With a limit:</b> decide how long an event may wait, say 2 seconds. That gives a queue of 800 × 2 = 1,600 places. When it is full, you must choose:</p><ul><li><b>Slow the sender.</b> Block, or stop reading from the socket, so the sender waits. TCP does this by itself. It works when the sender can wait, as with a file import.</li><li><b>Refuse.</b> Answer <code>429</code> or <code>503</code> at once. A quick "no" costs almost nothing, and the caller can try later. This is called <b>load shedding</b>. Refuse the less important work first.</li><li><b>Drop or sample.</b> Keep every tenth event. Fine for metrics, never for payments.</li><li><b>Add workers.</b> Good if the database is not the limit. Here it is, so ten more workers would only make it slower.</li></ul><p>Pulling helps as well. A worker that <em>asks</em> for 10 messages when it is free can never be flooded. A server that <em>pushes</em> must be told a limit. RabbitMQ calls it the prefetch count.</p><p>Work that nobody waits for any more should also go. If the user's browser gave up after 10 seconds, do not spend effort on a request that is 15 seconds old.</p>`,
  use: [`Every queue, thread pool and buffer that you create: give it a maximum.`, `Imports and exports, where reading is faster than writing.`, `Public endpoints that can get sudden crowds. See [[rate-limiting]].`],
  avoid: [`Unlimited queues "just in case". They turn a small delay into a crash.`, `Blocking the sender when the sender is a user's web request. Refuse quickly instead.`, `Dropping data silently. Count what you drop and show it on a dashboard.`],
  confuse: [
    { m: `A bigger queue solves overload.`, fix: `It helps with a short peak. If work arrives faster than you finish it all day, every queue fills up, and a bigger one only makes everybody wait longer first.` },
    { m: `Returning an error under load is a failure.`, fix: `Serving 800 people well and refusing 200 is better than making all 1,000 time out.` }
  ],
  senior: [
    { say: `What happens when that queue is full?`, mean: `If nobody has an answer, the answer is "it crashes".` },
    { say: `We should shed load earlier.`, mean: `Refuse at the front door, before the request has used the database and three services.` }
  ],
  work: `Search for places where a queue, channel, buffer or thread pool is created. In Java, <code>Executors.newFixedThreadPool</code> uses an unlimited queue, and <code>new LinkedBlockingQueue()</code> without a size is practically unlimited too. Note each one and decide what its limit should be.`,
  check: [
    { q: `Work arrives at 500 a second and you finish 400. How many items wait after 10 minutes?`, a: `100 × 600 = 60,000. A new item waits 150 seconds.` },
    { q: `How do you choose the size of a queue?`, a: `Take the longest wait you accept and multiply it by the rate at which you finish work.` }
  ],
  sources: [
    { t: 'AWS Builders\' Library: Using load shedding to avoid overload', u: 'https://aws.amazon.com/builders-library/using-load-shedding-to-avoid-overload/' },
    { t: 'Google SRE book: Handling overload', u: 'https://sre.google/sre-book/handling-overload/' },
    { t: 'Node.js: Backpressuring in streams', u: 'https://nodejs.org/en/learn/modules/backpressuring-in-streams' }
  ]
});

SD.c({
  id: 'consistency',
  short: `Consistency models describe how old or mixed-up the data you read may be. CAP says that when the network splits, you must give up either fresh answers or some answers.`,
  picture: `Two shop assistants in two cities share one stock list and phone each other after each sale. One day the phone line is cut. A customer wants the last chair. The assistant can say "sorry, I cannot sell until the phone works", or sell it and risk that the other one did the same.`,
  why: `Copies on several machines protect you from failures, but messages between them take time and sometimes do not arrive. So copies differ for a while. You need words for how much difference users may see, because "it is a bit inconsistent" cannot be designed or tested.`,
  how: `<p><b>CAP, carefully.</b> Copies of a price live in London and Paris, and the link between them breaks (a <b>partition</b>). London changes the price from 10 to 12. A reader asks Paris. Paris has two options:</p><ul><li>Refuse or wait: never wrong, but not answering. This is <b>CP</b>.</li><li>Answer 10: answering, but out of date. This is <b>AP</b>.</li></ul><p>There is no third option, because Paris cannot know about the 12. The choice exists only <em>during</em> a partition. When the network works, you can have both. "CA" is no real choice for a system on several machines, because you do not get to decide whether cables break.</p><p>In normal times a different trade-off counts: waiting for other copies makes answers fresher and slower. That addition is known as <b>PACELC</b>.</p><p><b>Levels you will meet</b>, from strict to loose:</p><ul><li><b>Linearisable</b> (strong): it behaves like one copy. Once a write has finished, everybody sees it.</li><li><b>Causal</b>: nobody sees a reply before the message it answers.</li><li><b>Read your own writes</b>: you see your own changes at once. Others may wait.</li><li><b>Monotonic reads</b>: you never see time run backwards, such as 12 and then 10.</li><li><b>Eventual</b>: if writes stop, the copies become equal at some point. It says nothing about when.</li></ul><p>Choose per feature and not per company. In one shop, the stock at checkout needs the strict level, the product description can be minutes old, and the user's own basket needs "read your own writes".</p>`,
  use: [`Strong: money, unique names, the last seat, permissions that were just removed.`, `Read your own writes: profiles, settings, comments you have just posted.`, `Eventual: like counts, feeds, search results, recommendations.`],
  avoid: [`Paying for strong consistency between continents on every read. Each one would cost 100 ms or more.`, `Choosing eventual without deciding what users see in the meantime.`, `Describing a whole database as "CP" or "AP". Most let you choose per operation, and some fit neither label.`],
  confuse: [
    { m: `CAP means "pick two of three".`, fix: `Partitions happen whether you like it or not. The real question is what each operation does during one: refuse, or answer with possibly old data.` },
    { m: `Availability in CAP is the same as 99.99% uptime.`, fix: `In CAP it means that <em>every</em> machine that still runs must answer. A CP system can still have excellent uptime, because most users reach the side that has the majority. See [[availability]].` },
    { m: `Linearisable and serialisable mean the same.`, fix: `Linearisable is about fresh reads of one item. Serialisable is about whole transactions behaving as if they ran one by one. A database can offer either one without the other.` }
  ],
  senior: [
    { say: `Is eventual consistency fine here?`, mean: `If a user sees data that is two seconds old, does anybody lose money or trust?` },
    { say: `What do we do during a partition?`, mean: `When the data centres cannot talk, do we stop accepting orders, or accept them and repair conflicts later?` }
  ],
  work: `Take one screen and label each piece of data on it with how old it may be: 0 seconds, 5 seconds, 5 minutes or a day. Then check where each one is really read from (primary, replica, cache, search index). Any mismatch is a bug or a waste.`,
  check: [
    { q: `Why is "CA" not a real option for a database on several machines?`, a: `You cannot choose to have no partitions. When one comes, you have to give up C or A.` },
    { q: `A user posts a comment, reloads, and it is missing. Which guarantee is missing?`, a: `Read your own writes.` },
    { q: `Is the C in CAP the C in ACID?`, a: `No. In CAP it means that all copies behave as one. In ACID it means that your data rules hold.` }
  ],
  sources: [
    { t: 'Martin Kleppmann: Please stop calling databases CP or AP', u: 'https://martin.kleppmann.com/2015/05/11/please-stop-calling-databases-cp-or-ap.html' },
    { t: 'Eric Brewer: CAP twelve years later', u: 'https://www.infoq.com/articles/cap-twelve-years-later-how-the-rules-have-changed/' },
    { t: 'Jepsen: Consistency models', u: 'https://jepsen.io/consistency/models' },
    { t: 'Werner Vogels: Eventually consistent, revisited', u: 'https://www.allthingsdistributed.com/2008/12/eventually_consistent.html' }
  ]
});

SD.c({
  id: 'consensus',
  short: `A way for a group of machines to agree on one answer, such as who is the leader, even when some of them crash or cannot be reached.`,
  picture: `Five friends choose a restaurant by text message. The rule: a place is booked only when three have agreed. Some phones may be off. Because any two groups of three share at least one person, two different restaurants can never both be booked.`,
  why: `One main server that takes all writes is simple, until it stops answering. Is it dead or only slow? If the backup takes over while the old one is still alive, both accept writes and the data splits in two. Two machines alone can never settle this, because each sees only that the other is silent.`,
  how: `<p>The trick is the <b>majority</b>. Here is Raft, a well-known method, with 5 nodes.</p><ol><li>A node is the leader for <b>term</b> 4 and sends heartbeats to the others.</li><li>The network splits. The leader is with one other node (2), and the other three are together (3).</li><li>The three hear nothing. After a random delay, one of them starts term 5 and asks for votes. It gets 3 of 5 and becomes the leader.</li><li>The old leader still believes that it leads. A client sends it a write. It can copy this to only 2 of 5 nodes, which is no majority, so it never confirms the write.</li><li>The network heals. The old leader sees term 5, which is higher than 4, steps down, and replaces its unconfirmed entries with those of the new leader.</li></ol><p>At no moment could both sides confirm writes. The random delay matters too: it makes it unlikely that two nodes start an election together and split the votes.</p><table><thead><tr><th>Nodes</th><th>Majority</th><th>May fail</th></tr></thead><tbody><tr><td>3</td><td>2</td><td>1</td></tr><tr><td>4</td><td>3</td><td>1</td></tr><tr><td>5</td><td>3</td><td>2</td></tr></tbody></table><p>This is why you see odd numbers: a fourth node costs money and survives no more failures than three.</p><p>The price is that every write waits for a trip to a majority, and if the majority is lost, writes stop. So consensus is used for small, precious facts: who leads, which server owns which shard, configuration. You will almost never write it. You use etcd, ZooKeeper or Consul, or a database that has it inside.</p>`,
  use: [`Choosing one leader among several copies.`, `Cluster settings and the map of which shard lives where. Kubernetes keeps its state in etcd.`, `Databases that must not lose confirmed writes when a machine fails.`],
  avoid: [`Sending every page view through it. It is built for correctness, and its speed is limited.`, `Two data centres. Whichever holds the majority must not fail. You need a third place, even a small one.`, `Writing your own version. The rare cases take years to find.`],
  confuse: [
    { m: `More nodes make it faster.`, fix: `Each write must reach a majority, so more nodes make writes slower. They only let more nodes fail.` },
    { m: `The leader always knows that it is the leader.`, fix: `A leader that was cut off or paused can believe it for a while. Others must be able to reject its old term. See fencing in [[distributed-locks]].` }
  ],
  senior: [
    { say: `We lost quorum.`, mean: `More than half of the nodes are gone or unreachable, so the cluster refuses writes to stay correct.` },
    { say: `How do we avoid split brain?`, mean: `What stops two machines from both acting as the main one?` }
  ],
  work: `Find out which part of your company's platform depends on etcd, ZooKeeper or Consul, or which database does automatic failover. Ask how many nodes it has and in how many data centres they stand. Then work out what happens when one data centre goes dark.`,
  check: [
    { q: `How many failed nodes can a 7-node group survive?`, a: `3. The other 4 are still a majority.` },
    { q: `Why can two leaders not both confirm writes?`, a: `Both would need a majority, and two majorities always share a node. That node refuses the older term.` }
  ],
  sources: [
    { t: 'The Raft consensus algorithm (with animation)', u: 'https://raft.github.io/' },
    { t: 'The secret lives of data: Raft, step by step', u: 'https://thesecretlivesofdata.com/raft/' },
    { t: 'etcd: FAQ (cluster size and failures)', u: 'https://etcd.io/docs/v3.5/faq/' },
    { t: 'AWS Builders\' Library: Leader election', u: 'https://aws.amazon.com/builders-library/leader-election-in-distributed-systems/' }
  ]
});

SD.c({
  id: 'quorum',
  short: `Ask only some of the copies, but enough that the group you read from always shares at least one copy with the group you wrote to.`,
  picture: `You tell a secret to 2 of your 3 friends. Later you ask any 2 of them. At least one of the two you ask must have heard it. You never need all three to pick up the phone.`,
  why: `If a write must reach all 3 copies, one dead machine stops all writes. If it has to reach only one, a reader may ask another copy and see old data. A quorum is the middle way, and it survives one machine being down.`,
  how: `<p>Three numbers: <b>N</b> copies of each item, <b>W</b> copies must confirm a write, <b>R</b> copies are asked on a read. If <b>R + W &gt; N</b>, the two groups overlap.</p><p>With N = 3, W = 2, R = 2, on nodes A, B and C:</p><ol><li>Write price = 12. A and B confirm. C is restarting. Two are enough, so the write succeeds.</li><li>Read from B and C. B says 12 (version 8), C says 10 (version 7). The higher version wins, and the reader returns 12.</li><li>The reader also sends 12 to C, so that C is up to date again. This is called <b>read repair</b>.</li></ol><p>You can shift the balance. W = 3, R = 1 gives fast reads, but any dead node stops writes. W = 1, R = 1 is the fastest and has no overlap, so old reads are expected.</p><p><b>Overlap alone does not make it behave like a single copy.</b> Look at a write that is still under way:</p><ol><li>The new price 12 has reached only A so far.</li><li>Reader 1 asks A and B, and sees 12.</li><li>Reader 2 asks <em>later</em>, gets B and C, and sees 10.</li></ol><p>The price went from 12 back to 10, although R + W &gt; N. To prevent this, reader 1 would have to finish writing 12 to a majority before it answers. More problems: a write that reached only one node is reported as failed but is not undone, and it may show up later. And if "newest" is decided by the machines' clocks, a wrong clock can make the older value win. See [[clocks]].</p><p>For "only if it is still free" you need more than a quorum. See [[consensus]].</p>`,
  use: [`Stores such as Cassandra, where you choose the level for each query.`, `Staying available while one copy is down or being updated.`, `Data where a rare old read is harmless and speed matters.`],
  avoid: [`Account balances or "the last seat", if you rely on R + W &gt; N alone.`, `Asking for all copies. One slow or dead node then stops everything.`, `Quorums across continents on each request, if a local quorum is enough.`],
  confuse: [
    { m: `R + W > N gives strong consistency.`, fix: `It makes sure that a read meets the latest <em>completed</em> write. Reads during a write, failed writes and clock errors can still give surprising answers.` },
    { m: `A quorum is the same as consensus.`, fix: `Consensus uses majorities, and adds an agreed order and a leader with a term. A plain quorum has none of these.` }
  ],
  senior: [
    { say: `We read and write at quorum.`, mean: `Two of three copies for both, so one machine can fail and reads normally see the latest write.` },
    { say: `Is that a sloppy quorum?`, mean: `If the right nodes are down, does the store accept the write on <em>other</em> nodes for now? Then even the overlap is not guaranteed.` }
  ],
  work: `If you use Cassandra, DynamoDB or MongoDB, search the code for the consistency setting (<code>LOCAL_QUORUM</code>, <code>ConsistentRead</code>, <code>readConcern</code>, <code>writeConcern</code>). Many teams use the default without knowing it. DynamoDB, for example, gives eventually consistent reads unless you ask for more.`,
  check: [
    { q: `N = 5, W = 3. What is the smallest R that overlaps?`, a: `3, because 3 + 3 &gt; 5.` },
    { q: `With N = 3, W = 2, R = 2, how many nodes may be down?`, a: `One. Two are still there for both reads and writes.` },
    { q: `How can a later reader see an older value although R + W &gt; N?`, a: `The write is still spreading. The first reader met the one updated node, and the second did not.` }
  ],
  sources: [
    { t: 'MIT 6.033: A note on quorum consensus', u: 'https://web.mit.edu/6.033/2005/wwwdocs/quorum_note.html' },
    { t: 'Amazon: The Dynamo paper', u: 'https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf' },
    { t: 'Apache Cassandra: Dynamo and consistency levels', u: 'https://cassandra.apache.org/doc/latest/cassandra/architecture/dynamo.html' },
    { t: 'AWS: DynamoDB read consistency', u: 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.ReadConsistency.html' }
  ]
});

SD.c({
  id: 'consistent-hashing',
  short: `A way to spread keys over servers so that adding or removing one server moves only a small share of the keys and leaves the rest in place.`,
  picture: `Guests sit around a round table, and each waiter serves the guests from his own position back to the previous waiter. When a new waiter joins, he takes over part of one neighbour's section. Everyone else keeps the same waiter.`,
  why: `The obvious method is <code>server = hash(key) % 4</code>. It spreads keys well, until you add a fifth server. Then <code>% 4</code> becomes <code>% 5</code>, and almost every key points to a different server at the same moment.`,
  how: `<p>First the damage. Going from 4 servers to 5 with <code>%</code>, a key stays only if both results are equal, which is true for 1 key in 5. So <b>80% of the keys move</b>. If these are cache servers, your hit rate falls to about 20% in one second, and the database gets everything else. See [[caching]].</p><p><b>The ring.</b> Imagine the hash results as a circle from 0 to 99.</p><ol><li>Hash the server names too: A lands at 20, B at 50, C at 80.</li><li>For a key, hash it and walk clockwise to the first server. A key at 33 belongs to B. A key at 91 walks past 99 and belongs to A.</li><li>Add server D at 65. Only the keys from 51 to 65 move, from C to D. Nothing else changes.</li></ol><p>When you go from 4 to 5 servers this way, only about 1 key in 5 has to move, which is the minimum possible.</p><p><b>Virtual nodes.</b> With three points on a circle, the gaps are uneven. Above, A owns 40% of the circle (81 to 20) and the others 30% each. With worse luck it would be 60 to 10. And when B dies, its whole load falls on one neighbour. So each server is placed on the ring at 100 or more points. The gaps even out, and the load of a dead server is shared by all the others. A bigger machine simply gets more points.</p><p><b>A simpler relative</b> is to fix the number of slots and keep a table of who owns which. Redis Cluster has 16,384 slots: <code>CRC16(key) % 16384</code> gives the slot, and slots move between servers. Strictly speaking this is not consistent hashing, but it solves the same problem.</p>`,
  code: `ring = sorted((hash(f"{s}#{i}"), s) for s in servers for i in range(100))

def owner(key):
    i = bisect.bisect_left(ring, (hash(key), ""))
    return ring[i % len(ring)][1]     # past the end: back to the start
# use a stable hash such as xxhash or md5. Python's own hash() of a
# string gives a different result in each process`,
  use: [`Groups of cache servers that grow and shrink.`, `Leaderless stores that place copies on the next nodes of the ring, such as Cassandra.`, `Sending the same user to the same server when that helps and is not strictly required.`],
  avoid: [`A fixed, small set of servers that never changes. <code>%</code> is fine.`, `As a cure for hot keys. One popular key still goes to one server.`, `When you want to control placement by hand. A map of logical shards is clearer. See [[sharding]].`],
  confuse: [
    { m: `Consistent hashing has to do with data consistency.`, fix: `The name means that the <em>placement</em> stays stable. It says nothing about stale reads.` },
    { m: `It moves the data for you.`, fix: `It only tells you who the new owner is. A cache refills by itself, but a database must copy the rows before it switches.` }
  ],
  senior: [
    { say: `How much moves when we add a node?`, mean: `With a good scheme, about 1 in N. If the answer is "nearly everything", we cannot grow without an outage.` },
    { say: `Let us use more vnodes.`, mean: `The load is uneven, so give each server more points on the ring.` }
  ],
  work: `Search your code for <code>%</code> or <code>Math.abs(hash...)</code> followed by a number of servers, partitions or workers. Ask what happens on the day that number changes. Many old systems have this line and have never changed the number, for exactly that reason.`,
  check: [
    { q: `You go from 9 to 10 cache servers with consistent hashing. What share of keys moves?`, a: `About one tenth.` },
    { q: `Why is each server put on the ring many times?`, a: `To even out the gaps, and to share a dead server's load among all the others.` }
  ],
  sources: [
    { t: 'Amazon: The Dynamo paper', u: 'https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf' },
    { t: 'Toptal: A guide to consistent hashing', u: 'https://www.toptal.com/big-data/consistent-hashing' },
    { t: 'Redis Cluster specification: hash slots', u: 'https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/' },
    { t: 'Lamping and Veach: Jump consistent hash', u: 'https://arxiv.org/abs/1406.2294' }
  ]
});

SD.c({
  id: 'idempotency',
  short: `An operation is idempotent if doing it twice has the same effect as doing it once. It is what makes retries safe.`,
  picture: `A lift button. Press it once or ten times, and the lift comes once. A coin slot is the opposite: each coin counts. You want your "pay" button to behave like the lift button, even if a nervous user presses it five times.`,
  why: `When a request times out, you cannot know whether the work was done. The request may have been lost on the way there, or only the answer on the way back. Not retrying risks doing nothing. Retrying risks doing it twice. With money, both are bad.`,
  how: `<p>A customer pays 50 euros. The shop charges the card, and then the connection drops. The app retries, and the customer pays 100.</p><p><b>The fix is a name for the attempt.</b> The client creates a random id <em>once</em>, when the user presses the button, and sends the same id with every retry: <code>Idempotency-Key: 7d3f...</code>.</p><ol><li>The server tries to insert the key into a table where it must be unique.</li><li>The insert worked: this is the first time. Do the work, store the answer next to the key, and commit both together.</li><li>The insert failed: the key is already there. Return the stored answer and do nothing else.</li></ol><p>Why insert first and not check first? Two retries can arrive at the same moment, and both would see "not there". A unique constraint lets only one of them win.</p><p>Details that seniors ask about:</p><ul><li><b>Still running.</b> In the code below, a second attempt waits at the insert until the first one finishes. For long work, save the key first with the state "running" and answer <code>409</code> in the meantime.</li><li><b>Same key, different body.</b> That is a bug in the client. Refuse it.</li><li><b>Lifetime.</b> Keep keys longer than any retry can last. Stripe's API v1 keeps them for at least 24 hours.</li><li><b>The next system.</b> If you call a card provider, your database cannot undo that. Pass a key to the provider as well.</li></ul><p>Some operations need no key. "Set the status to paid" can run ten times. "Add 50 to the balance" cannot. Writing changes as "set to" where you can is the cheapest kind of idempotency.</p>`,
  code: `BEGIN;
INSERT INTO idempotency (key, request_hash) VALUES ('7d3f', 'ab12')
  ON CONFLICT (key) DO NOTHING;
-- 0 rows inserted? COMMIT, read the stored response and return it
INSERT INTO payments (order_id, amount) VALUES (91, 50);
UPDATE idempotency SET response = '{"paymentId": 5}' WHERE key = '7d3f';
COMMIT;`,
  use: [`Every POST that creates something or moves money.`, `Every message handler, because queues deliver some messages twice.`, `Scheduled jobs. Use a key such as <code>invoice:2026-05:customer-42</code>.`],
  avoid: [`Creating a new key for each retry. The server then sees new requests every time.`, `Using the content as the key, such as "user 42, 50 euros". Two real purchases may look the same.`, `Extra machinery for plain reads. They are already safe.`],
  confuse: [
    { m: `Idempotent means that the second call returns an error.`, fix: `The second call should return the <em>same success</em>. The client never saw the first answer and needs it.` },
    { m: `Disabling the button after one click is enough.`, fix: `It helps people. It does not help when the network, a proxy or a queue repeats the request.` }
  ],
  senior: [
    { say: `What is the idempotency key?`, mean: `How will the receiver recognise that this is the same attempt and not a new one?` },
    { say: `Assume that it will be delivered twice.`, mean: `Design the handler so that a repeat is boring.` }
  ],
  work: `Pick one message handler or POST endpoint and call it twice with the same input on a test system. Count the rows, the emails and the calls to other systems. If anything doubled, you have found a real bug that nobody has noticed yet.`,
  check: [
    { q: `Who should create the idempotency key?`, a: `The client, once per user action, before the first attempt.` },
    { q: `Is "stock = stock - 1" idempotent?`, a: `No. Run it twice and two items are gone. Record which order took the item and refuse a second entry.` }
  ],
  sources: [
    { t: 'Stripe: Designing robust APIs with idempotency', u: 'https://stripe.com/blog/idempotency' },
    { t: 'Stripe API: Idempotent requests', u: 'https://docs.stripe.com/api/idempotent_requests' },
    { t: 'AWS Builders\' Library: Making retries safe', u: 'https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/' },
    { t: 'MDN: Idempotent methods', u: 'https://developer.mozilla.org/en-US/docs/Glossary/Idempotent' }
  ]
});

SD.c({
  id: 'delivery-semantics',
  short: `How often a message may arrive: at most once (may be lost), at least once (may repeat). "Exactly once" is really at least once plus ignoring the repeats.`,
  picture: `You post a letter and ask for a reply. No reply comes. Was your letter lost, or the reply? If you do nothing, your friend may never know. If you write again, your friend may get two letters. You can number your letters, so that your friend throws the second copy away.`,
  why: `Networks lose messages, and programs crash between two lines of code. A sender that gets no confirmation has only two choices, stop or send again. No clever protocol removes that choice, so the question is which mistake you prefer.`,
  how: `<p>A worker takes the message "send a 10 euro voucher to Ana". When does it tell the queue that it is done?</p><ul><li><b>Before the work: at most once.</b> It acks, then crashes. The voucher is never sent. Fine for a temperature reading every second.</li><li><b>After the work: at least once.</b> It sends the voucher, then crashes before the ack. The message comes back, and Ana gets two vouchers. Nothing is lost, but there are repeats.</li></ul><p>There is no third place for that line. The voucher system and the queue are two systems, and a crash fits between any two steps.</p><p><b>So how do people get "exactly once"?</b> They change the goal from <em>delivery</em> to <em>effect</em>. The message may arrive twice, but its result counts once. This is also called <b>effectively once</b>:</p><ol><li>Each message has a unique id.</li><li>In <em>one</em> database transaction, the worker inserts the id in <code>processed_messages</code> and makes the change.</li><li>If the id is already there, it skips the change and acks.</li></ol><p>The crash is now harmless. Before the commit, nothing happened, and the message comes back. After the commit, the repeat is recognised.</p><p>Products that advertise exactly-once do this inside their own walls. Kafka's transactions cover reading from Kafka, calculating, and writing the result and the offset back to Kafka. SQS FIFO queues drop a repeated send within 5 minutes. As soon as your handler sends an email or calls another company, you are outside those walls, and you need an [[idempotency]] key at the other end.</p>`,
  code: `BEGIN;
INSERT INTO processed_messages (message_id) VALUES ('m-881')
  ON CONFLICT DO NOTHING;             -- 0 rows: seen before, skip the update
UPDATE wallets SET balance = balance + 10 WHERE user_id = 42;
COMMIT;
-- only now: ack the message`,
  use: [`At least once plus duplicate checks for almost all business work.`, `At most once for frequent, low-value data where the next value replaces the last.`, `Built-in exactly-once features for work that stays inside one system, such as Kafka Streams.`],
  avoid: [`Acking first for anything a customer would miss.`, `Remembering seen ids only in memory. A restart forgets them, and other workers never knew.`, `Paying for exactly-once when the operation is naturally repeatable, such as "set status to shipped".`],
  confuse: [
    { m: `Our broker has exactly-once, so our handlers need no checks.`, fix: `The promise ends at the broker's edge. A crash between "email sent" and "ack" still sends a second email.` },
    { m: `Duplicates are so rare that we can ignore them.`, fix: `At 10 million messages a day, one in a million is 10 a day. And during an outage they come in crowds.` }
  ],
  senior: [
    { say: `Where do you commit the offset?`, mean: `Before or after the work? That one line decides between losing and repeating.` },
    { say: `How long do we keep the dedup table?`, mean: `A repeat that comes after we deleted its id would count again. Keep ids longer than the longest possible delay.` }
  ],
  work: `Open one consumer in your codebase and find the line that acknowledges the message or saves the offset. Many frameworks do this automatically on a timer. Check whether it is before or after the real work, and write one sentence about what a crash would do.`,
  check: [
    { q: `The worker does the work, then acks. Which guarantee is that?`, a: `At least once. A crash between the two causes a repeat.` },
    { q: `Why must the processed-id row and the change be in the same transaction?`, a: `Otherwise a crash between them leaves an id without the change (lost), or the change without an id (done again).` }
  ],
  sources: [
    { t: 'Apache Kafka: Message delivery semantics', u: 'https://kafka.apache.org/42/design/design/' },
    { t: 'Confluent: How Kafka does exactly-once', u: 'https://www.confluent.io/blog/exactly-once-semantics-are-possible-heres-how-apache-kafka-does-it/' },
    { t: 'AWS: Exactly-once processing in SQS FIFO', u: 'https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/FIFO-queues-exactly-once-processing.html' },
    { t: 'RabbitMQ: Reliability guide', u: 'https://www.rabbitmq.com/docs/reliability' }
  ]
});

SD.c({
  id: 'saga',
  short: `A long operation across several services, done as a chain of small local steps. If one fails, earlier steps are undone by opposite actions such as a refund.`,
  picture: `Planning a trip. You book the flight, then the hotel. The hotel is full, so you cancel the flight. For ten minutes you had a flight without a hotel, and perhaps you paid a cancellation fee. Nobody could freeze the whole travel industry while you decided.`,
  why: `Inside one database, a transaction undoes everything for you. But the flight, the hotel and the payment live in three systems that belong to three teams or companies. No <code>ROLLBACK</code> reaches all of them.`,
  how: `<p><b>The strict way: two-phase commit (2PC).</b> A coordinator asks everybody "can you do it?". Each one prepares, keeps its locks and answers "yes". Then the coordinator says "commit". It is correct, but look at one crash: all have said yes, and the coordinator dies before the second message. The participants may not commit, because someone may have said no. They may not undo, because others may have committed. They <b>wait with their locks held</b> until the coordinator is back. Outside companies will not let you lock their data like this.</p><p><b>The saga way.</b> Each step is a normal local transaction, and each has a <b>compensation</b>:</p><table><thead><tr><th>Step</th><th>Compensation</th></tr></thead><tbody><tr><td>1. Reserve flight</td><td>Cancel flight</td></tr><tr><td>2. Reserve hotel</td><td>Cancel hotel</td></tr><tr><td>3. Take payment</td><td>Refund</td></tr></tbody></table><p>The payment is refused, so you run "cancel hotel" and then "cancel flight". Put the step that is hardest to undo last.</p><p>Rules that keep this safe:</p><ul><li>Store the state of the saga in a table <em>before</em> each step, so that a restart knows where to go on.</li><li>Steps and compensations are retried, so both must be [[idempotency|idempotent]].</li><li>A compensation may not simply give up. If a refund keeps failing, a person must be told.</li></ul><p><b>No isolation:</b> others can see the flight as reserved although the trip will be cancelled. Show a status such as "pending" instead of "booked" until the end.</p><p>An <b>orchestrator</b> is one service that gives the orders, and you can read the whole flow in one place. In <b>choreography</b>, each service reacts to events from the others. That is fine for 2 or 3 steps and hard to follow with 8.</p>`,
  use: [`Orders, bookings and transfers that involve several services or outside companies.`, `Processes that take minutes or days, such as a return or a loan.`],
  avoid: [`When all the data is in one database, or could be. Use a [[transactions|transaction]].`, `Steps that cannot be undone in the middle of the chain, such as sending a parcel.`, `Rules that may never be broken even for a second. Keep those inside one service.`],
  confuse: [
    { m: `A compensation is a rollback.`, fix: `A rollback makes it as if nothing had happened. A refund is a second event, and the customer sees both on the bank statement.` },
    { m: `2PC is slow but otherwise without problems.`, fix: `Its real weakness is blocking: if the coordinator fails at the wrong moment, healthy databases stay locked.` }
  ],
  senior: [
    { say: `What is the compensating action?`, mean: `If step 4 fails, what exactly undoes step 2, and what if that fails too?` },
    { say: `Where is the point of no return?`, mean: `After which step do we stop undoing and only push forward until it is finished?` }
  ],
  work: `Choose one process in your product that touches two services, such as "place order". Draw the steps in a column and write next to each what undoes it. Look for a gap. Then ask the support team how they repair half-finished cases today. Those manual repairs are your missing compensations.`,
  check: [
    { q: `Why do participants block in 2PC?`, a: `They promised to commit if asked. Without the coordinator's decision they may neither commit nor undo, so they keep their locks.` },
    { q: `Why is the payment often the last step?`, a: `If an earlier step fails, there is nothing to refund.` }
  ],
  sources: [
    { t: 'microservices.io: Saga pattern', u: 'https://microservices.io/patterns/data/saga.html' },
    { t: 'Microsoft: Saga design pattern', u: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/saga' },
    { t: 'Garcia-Molina and Salem: Sagas (1987)', u: 'https://www.cs.cornell.edu/andru/cs711/2002fa/reading/sagas.pdf' },
    { t: 'Patterns of Distributed Systems: Two-phase commit', u: 'https://martinfowler.com/articles/patterns-of-distributed-systems/two-phase-commit.html' }
  ]
});

SD.c({
  id: 'distributed-locks',
  short: `A lock that several machines respect, so that only one does a job at a time. It has to expire by itself, and that expiry is where the danger is.`,
  picture: `A meeting room that you book for 30 minutes. If you leave early, nobody is blocked for ever. But if you fall asleep in the room, the next group walks in while you still believe that it is yours. The booking (a <b>lease</b>) protects the room only while everybody watches the clock.`,
  why: `Inside one program, a lock is easy, because all threads share memory. With three copies of a service, each has its own memory, and all three start the nightly invoice job at 02:00. They need an outside place to ask "may I?".`,
  how: `<p>With Redis: <code>SET lock:invoices token-A NX PX 30000</code>. It works only if the key does not exist, and it disappears after 30 seconds. The time limit is needed, because without it a crashed holder would block the job for ever.</p><p>Release it only if it is still yours. Compare the stored value with your own token, and delete in one step with a small script. Otherwise you may delete somebody else's lock.</p><p><b>Here is how it still fails:</b></p><ol><li>A takes the lock for 30 seconds.</li><li>A freezes for 40 seconds (a long memory clean-up, or an overloaded machine).</li><li>The lock expires. B takes it and starts to write.</li><li>A wakes up, believes that it holds the lock, and writes too.</li></ol><p>Checking the lock just before writing does not help, because the pause can come right after the check. The cure is a <b>fencing token</b>: the lock service gives out a number that always grows. A got 7, B got 8. Every write carries its number, and the <em>storage</em> refuses anything lower than the highest it has seen. A's write with 7 is rejected.</p><p><b>Redlock</b> takes the lock on a majority of 5 separate Redis servers. Martin Kleppmann criticised it because it relies on clocks and pauses behaving well and gives no fencing token. The author of Redis disagreed. The useful lesson is to ask what the lock is <em>for</em>:</p><ul><li><b>Saving work</b> (a double run is only a waste): one Redis server is enough.</li><li><b>Correctness</b> (a double run costs money): the storage itself must reject the second writer.</li></ul>`,
  code: `-- often you need no lock service: let the database be the judge
UPDATE jobs
   SET owner = 'worker-3', fence = fence + 1,
       lease_until = now() + interval '30 seconds'
 WHERE id = 'invoices-2026-05'
   AND (lease_until IS NULL OR lease_until < now())
RETURNING fence;                        -- no row: someone else has it

-- every later write says which lease it belongs to
UPDATE invoice_runs SET status = 'done'
 WHERE job_id = 'invoices-2026-05' AND fence = 8;`,
  use: [`One copy out of many should run a scheduled job.`, `Avoiding a double run of something expensive, such as rebuilding a cache.`, `Choosing a leader for a group of workers.`],
  avoid: [`Protecting a row that lives in a database. Use a conditional update or a unique constraint there.`, `Long work under a short lease without renewing it.`, `A lock for every user request. It becomes the slowest and most fragile part.`],
  confuse: [
    { m: `If I hold the lock, I am the only one working.`, fix: `You are the only one who <em>was given</em> the lock. After a pause you may be the second one working without knowing it.` },
    { m: `A longer lease makes it safe.`, fix: `It makes the problem rarer, and a crash then blocks everyone for longer. Only a check at the storage makes it safe.` }
  ],
  senior: [
    { say: `What happens if the lock holder pauses?`, mean: `Two workers will run at once for a moment. Does anything break?` },
    { say: `Do we need a lock, or a constraint?`, mean: `A unique key in the database often solves it with less machinery.` }
  ],
  work: `Search for <code>SETNX</code>, <code>RedLock</code>, <code>ShedLock</code>, <code>advisory_lock</code> or a table called <code>locks</code>. For one use, write down the expiry time and the longest time the job has ever taken. If the second is larger, you have found the overlap.`,
  check: [
    { q: `Why does the lock need an expiry time?`, a: `A holder that crashes can never release it.` },
    { q: `Who has to check the fencing token?`, a: `The system that receives the write. The lock holder cannot know that it is too late.` }
  ],
  sources: [
    { t: 'Martin Kleppmann: How to do distributed locking', u: 'https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html' },
    { t: 'Redis: Distributed locks', u: 'https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/' },
    { t: 'Salvatore Sanfilippo: Is Redlock safe?', u: 'https://antirez.com/news/101' },
    { t: 'AWS Builders\' Library: Leader election and leases', u: 'https://aws.amazon.com/builders-library/leader-election-in-distributed-systems/' }
  ]
});

SD.c({
  id: 'clocks',
  short: `Every computer's clock is a little wrong, so timestamps from two machines cannot tell you for certain which event came first.`,
  picture: `Two friends keep diaries. One friend's watch is five minutes fast. If you put the pages together by time, it looks as if she answered a question before he asked it. Letters that say "in reply to your letter number 4" would show the true order, whatever the watches said.`,
  why: `It is natural to write "keep the newest version" and compare two timestamps. On one machine that nearly always works. With two machines, whose clocks differ by some milliseconds or sometimes by seconds, the "newest" may be the older one, and the real latest change disappears without an error.`,
  how: `<p>Two servers accept edits of the same document. Server A's clock is 100 ms fast.</p><ol><li>At the true time 10:00:00.000, Ana saves on A. A writes the timestamp <code>.100</code>.</li><li>At 10:00:00.050, Ben saves on B, <em>after</em> Ana. B writes <code>.050</code>.</li><li>The servers compare. <code>.100</code> is larger, so Ana's version wins. Ben's later change is gone, and nobody sees an error.</li></ol><p>This rule is called <b>last write wins</b>. It is popular because it is simple, and it loses data in exactly this way.</p><p><b>Two kinds of clock in one machine.</b> The <b>wall clock</b> tells the date, and it is corrected from outside, so it can jump, even backwards. The <b>monotonic clock</b> only runs forward and is meant for measuring durations. In 2017, part of Cloudflare's DNS failed at a leap second, because code subtracted two wall-clock times and got a negative number.</p><p><b>Order without clocks.</b> A <b>Lamport clock</b> is only a counter:</p><ul><li>Add 1 for every event.</li><li>Send your counter with each message.</li><li>On receiving one, set yours to max(yours, theirs) + 1.</li></ul><p>A is at 5 and sends to B, which is at 2. B jumps to 6. An answer now always has a higher number than the question. Two unrelated events still get an order, but that order means nothing. <b>Vector clocks</b> keep one counter per machine, so they can tell you "these two happened independently, so somebody must merge them".</p><p>Simplest of all: let one place hand out numbers, such as a version column in the database.</p>`,
  code: `const start = performance.now();     // monotonic: right for durations
await doWork();
const ms = performance.now() - start;

const savedAt = new Date().toISOString();   // wall clock, UTC: for people`,
  use: [`Wall-clock time, in UTC, for things people read: "created at", invoices, logs.`, `The monotonic clock for timeouts and for measuring speed.`, `Version numbers or sequence numbers to decide which change is newer.`],
  avoid: [`Comparing timestamps from two machines to decide who was first, when losing a change would matter.`, `Trusting the time on a user's phone. People change it.`, `Storing local time without its time zone. One hour each autumn happens twice.`],
  confuse: [
    { m: `We use NTP, so our clocks are equal.`, fix: `NTP keeps them close, often within a few milliseconds. It can also fail silently on one machine. Close is not equal.` },
    { m: `A higher Lamport number means that it happened later.`, fix: `If A caused B, then B has a higher number. The reverse is not true: a higher number may belong to an unrelated event.` }
  ],
  senior: [
    { say: `Whose clock is that?`, mean: `Was the timestamp made by the client, the server or the database? They will differ.` },
    { say: `Are these events concurrent?`, mean: `Did neither know about the other? Then no correct order exists, and we have to choose a rule or merge them.` }
  ],
  work: `Search for <code>System.currentTimeMillis()</code>, <code>Date.now()</code> or <code>time.time()</code> used in a subtraction. Each should be a monotonic clock. Then search for <code>updated_at &gt;</code> in sync code, and think about what a clock that is two seconds slow would cause there.`,
  check: [
    { q: `B is at 4 and receives a message with the counter 9. What is B's counter now?`, a: `10.` },
    { q: `Why can a measured duration be negative?`, a: `The wall clock was set back between the two readings.` }
  ],
  sources: [
    { t: 'Leslie Lamport: Time, Clocks, and the Ordering of Events', u: 'https://lamport.azurewebsites.net/pubs/time-clocks.pdf' },
    { t: 'Cloudflare: How the leap second affected our DNS', u: 'https://blog.cloudflare.com/how-and-why-the-leap-second-affected-cloudflare-dns/' },
    { t: 'Patterns of Distributed Systems: Lamport clock', u: 'https://martinfowler.com/articles/patterns-of-distributed-systems/lamport-clock.html' },
    { t: 'MDN: performance.now()', u: 'https://developer.mozilla.org/en-US/docs/Web/API/Performance/now' }
  ]
});

SD.c({
  id: 'heartbeats',
  short: `A heartbeat is a small "I am alive" message sent at regular times. Gossip is a way to spread such news through a large group without a central server.`,
  picture: `A climber pulls the rope every minute to say "I am fine". If three minutes pass with no pull, the friend above starts to worry. The friend still cannot be sure: perhaps the climber fell, or perhaps the rope is only stuck.`,
  why: `A machine that crashes does not send a goodbye. It only becomes silent. Without regular messages, you learn about it when a customer complains. The hard part is that silence looks exactly the same when the machine is dead, when it is overloaded and when the network is broken.`,
  how: `<p>Each worker sends "worker 12, alive" every 10 seconds. The monitor stores the time when it arrived. If nothing comes for 30 seconds, worker 12 is considered dead and its jobs go to others.</p><p><b>How long should you wait?</b></p><ul><li>Too short (one missed beat, 10 seconds): a lost packet or a busy moment looks like a death. You move 500 jobs for nothing, the extra load makes the next worker slow, and it is declared dead too.</li><li>Too long (5 minutes): real crashes leave work undone for 5 minutes.</li></ul><p>Three or more missed beats is a common compromise. In Kubernetes, each node renews its lease about every 10 seconds, and the default limit before the node is marked unhealthy is 50 seconds.</p><p><b>Suspected is not dead.</b> The worker may be alive behind a broken cable and still be writing. Before you give its job to someone else, make sure that its late writes are refused. See [[distributed-locks]].</p><p><b>Large groups.</b> With 1,000 machines, everyone telling everyone makes about a million messages per round. In <b>gossip</b>, each machine tells 3 random others what it knows. Those tell 3 more. The news spreads like a rumour: after about 5 rounds in the best case, and fewer than 10 in practice, all 1,000 know it. Each machine sends only 3 messages a round, and there is no central server that can fail.</p><p>Good gossip systems also ask for a second opinion. If A gets no answer from B, A asks C and D to try B. If they reach it, only the link between A and B is bad.</p>`,
  use: [`Finding dead workers and returning their jobs.`, `Open connections to phones and browsers, where nobody says goodbye. See [[realtime]].`, `Large clusters whose members must know each other, such as Cassandra or Consul.`],
  avoid: [`Gossip for 5 servers. A shared table or a load balancer check is simpler.`, `A heartbeat from a separate thread that keeps beating while the real work is stuck. Send it from the work loop.`, `Acting on a large wave of deaths at once. If 40% seem dead, the monitor or the network is more likely to be broken.`],
  confuse: [
    { m: `No heartbeat means that the machine is dead.`, fix: `It means that you heard nothing. Plan for the machine coming back and continuing where it stopped.` },
    { m: `Gossip gives every machine the same picture at the same time.`, fix: `The news needs some rounds, so for a few seconds machines disagree about who is alive. Do not use it to choose a single leader. See [[consensus]].` }
  ],
  senior: [
    { say: `What is our detection time?`, mean: `How long between the crash and our reaction? It is part of every outage.` },
    { say: `It is flapping.`, mean: `The machine goes up and down again and again. Wait for a calm period before trusting it.` }
  ],
  work: `Find the health checks or heartbeats in your platform (Kubernetes probes, Consul, a <code>last_seen</code> column). Write down the interval and the limit, and multiply them. That is how long a dead instance can keep hurting users. Ask whether anyone chose that number on purpose.`,
  check: [
    { q: `The beat is every 5 seconds and the limit is 4 missed beats. How long until a crash is noticed?`, a: `About 20 seconds.` },
    { q: `Why is it dangerous to hand over a job as soon as the limit is reached?`, a: `The old worker may still be running, and then two work on the same job.` }
  ],
  sources: [
    { t: 'Kubernetes: Nodes and heartbeats', u: 'https://kubernetes.io/docs/reference/node/node-status/' },
    { t: 'SWIM: Scalable membership protocol (paper)', u: 'https://www.cs.cornell.edu/projects/Quicksilver/public_pdfs/SWIM.pdf' },
    { t: 'Consul: Gossip', u: 'https://developer.hashicorp.com/consul/docs/concept/gossip' },
    { t: 'Patterns of Distributed Systems: Heartbeat', u: 'https://martinfowler.com/articles/patterns-of-distributed-systems/heartbeat.html' }
  ]
});

SD.c({
  id: 'availability',
  short: `The share of time, or of requests, in which your system works for users. An SLO is the target you set for it, and an error budget is how much failure that allows.`,
  picture: `A baker promises fresh bread on 99 of 100 mornings. The one morning left over is the budget. It can go on a broken oven, or on trying a new recipe. If three mornings have already failed this season, this is no time for experiments.`,
  why: `"It must always work" cannot be built and cannot be measured. Each extra nine costs much more than the one before. Without a number, the business expects perfection, the engineers guess, and after each incident there is an argument about whether it was acceptable.`,
  how: `<p>What each target allows:</p><table><thead><tr><th>Target</th><th>Per year</th><th>Per 30 days</th></tr></thead><tbody><tr><td>99%</td><td>3.65 days</td><td>7.2 hours</td></tr><tr><td>99.9%</td><td>8.76 hours</td><td>43.2 minutes</td></tr><tr><td>99.99%</td><td>52.6 minutes</td><td>4.3 minutes</td></tr></tbody></table><p>With 99.99%, a person who is woken up, opens a laptop and finds the cause has already used up the month. At that level, recovery must be automatic.</p><p><b>In series, parts multiply down.</b> Your page needs five services, and each is up 99.9% of the time. If any failure breaks the page, you get 0.999<sup>5</sup> = 99.5%, or about 44 hours a year. No part was bad. The chain was long. So ask for each dependency: can the page still work without it?</p><p><b>In parallel, failures multiply.</b> Two servers, each up 99%, where one is enough: both are down 0.01 × 0.01 = 0.0001 of the time, so you get 99.99%. This holds only if they fail <em>independently</em>. Two servers with the same bad deployment fail together, and the sum is worthless. In practice, shared causes such as deployments, configuration and one common database decide the result.</p><p><b>The words.</b> An <b>SLI</b> is what you measure: "share of requests answered without error in under 300 ms". An <b>SLO</b> is your target: 99.9% over 30 days. An <b>SLA</b> is a contract with a penalty, and it is set looser than the SLO. The <b>error budget</b> is the rest: with 10 million requests a month, 99.9% lets 10,000 fail. While budget is left, ship. When it is used up, work on stability.</p>`,
  use: [`Agreeing on a number with the business before you choose an architecture.`, `Deciding whether to ship or to repair, by looking at the budget.`, `Finding the dependency that limits you.`],
  avoid: [`Promising 99.99% on top of a provider that promises 99.9%, with no plan for its failures.`, `Aiming for 100%. The user's own phone and wifi fail more often than that.`, `Measuring only "is the server up". Users also suffer from errors and slow answers.`],
  confuse: [
    { m: `99.9% is nearly perfect.`, fix: `It is 43 minutes a month. If they fall on the Monday morning when everyone pays invoices, it does not feel perfect.` },
    { m: `Two copies always give you more nines.`, fix: `Only if they fail for different reasons, if the switch to the other works, and if one alone can carry the load.` }
  ],
  senior: [
    { say: `How much error budget is left?`, mean: `How much failure can we still afford this month, and does that allow a risky release?` },
    { say: `Is that a hard dependency?`, mean: `If that service is down, are we down too, or only a little worse?` }
  ],
  work: `Draw your service and every system it must reach to answer its most important request. Note which ones could fail without breaking that request. Multiply the promised availability of the rest. Compare the result with what your company tells its customers.`,
  check: [
    { q: `A request needs three services of 99.9% each. What is the best you can expect?`, a: `0.999 × 0.999 × 0.999 ≈ 99.7%, or about 26 hours a year.` },
    { q: `Why is an SLA looser than an SLO?`, a: `So your own alarm rings before you owe money to customers.` }
  ],
  sources: [
    { t: 'Google SRE book: Service level objectives', u: 'https://sre.google/sre-book/service-level-objectives/' },
    { t: 'Google SRE book: Availability table', u: 'https://sre.google/sre-book/availability-table/' },
    { t: 'AWS: Availability with dependencies', u: 'https://docs.aws.amazon.com/whitepapers/latest/availability-and-beyond-improving-resilience/availability-with-dependencies.html' },
    { t: 'AWS: Availability with redundancy', u: 'https://docs.aws.amazon.com/whitepapers/latest/availability-and-beyond-improving-resilience/availability-with-redundancy.html' }
  ]
});

SD.c({
  id: 'retries',
  short: `Give up waiting after a set time, try again a few times with growing random pauses, and stop before your own retries become the problem.`,
  picture: `You call a busy doctor's office. If you press redial every second, and so do a hundred others, nobody gets through. If each caller waits a bit longer each time, and not all the same time, the line clears and everyone gets an answer.`,
  why: `Many failures last only a moment: a lost packet, a server that is restarting. A second try usually works. But when the other side fails because it has too much to do, every retry is more work for it. The same tool that fixes small problems makes big ones worse.`,
  how: `<p><b>Timeout first.</b> Without one, a call can wait for minutes and hold a thread all that time. Look at how long the call normally takes. If 99.9% of calls finish in 300 ms, a timeout of about 500 ms is reasonable. A default of 30 seconds protects nobody.</p><p><b>Backoff and jitter.</b> Suppose 1,000 clients fail at 12:00:00 because a server restarts. If they all retry after exactly 1 second, the server gets 1,000 requests in one instant and falls over again. So double the limit each time (1 s, 2 s, 4 s, with a maximum) and wait a <em>random</em> time between zero and that limit. The same 1,000 requests are now spread out.</p><p><b>Retries multiply.</b> The browser calls the gateway, which calls the order service, which calls the stock service. If each of the three callers makes up to 3 attempts, then one click can cause 3 × 3 × 3 = <b>27 calls</b> to a stock service that is already struggling. AWS describes a chain of five layers where this reaches 243. Retry in one layer only, usually the one closest to the user or the one closest to the failure, and let the others pass the error on.</p><p><b>A budget.</b> Allow retries for only about 10% of requests. When everything fails, retries then add 10% more load and not 200%.</p><p><b>What to retry:</b> timeouts, <code>503</code>, and <code>429</code> after the time given in <code>Retry-After</code>. Never <code>400</code> or <code>403</code>, because the answer will not change. And only if the operation is [[idempotency|idempotent]], because a timeout does not tell you that nothing happened.</p>`,
  code: `async function callWithRetry(fn, tries = 3, base = 200, cap = 5000) {
  for (let i = 0; ; i++) {
    try { return await fn(AbortSignal.timeout(500)); }
    catch (e) {
      if (i === tries - 1 || !isTemporary(e)) throw e;
      const limit = Math.min(cap, base * 2 ** i);
      await sleep(Math.random() * limit);      // "full jitter"
    }
  }
}`,
  use: [`Calls over a network that are safe to repeat.`, `Background workers, which can wait minutes between attempts.`, `Reconnecting after a drop, always with a random delay.`],
  avoid: [`Retrying something that is not idempotent, such as a payment without a key.`, `Retrying when the user has already left or when the caller's own time limit has passed.`, `Adding retries in a new layer without checking which layers already have them. Many client libraries retry by default.`],
  confuse: [
    { m: `A timeout means that the request failed.`, fix: `It means that you stopped waiting. The server may finish the work a second later.` },
    { m: `More retries make the system more reliable.`, fix: `Two or three help with short errors. Beyond that, you mostly add load and waiting time. For long failures use a [[circuit-breaker]].` }
  ],
  senior: [
    { say: `Is there jitter on that?`, mean: `Do all clients retry at the same moment, or are they spread out?` },
    { say: `That was a retry storm.`, mean: `The first fault was small. The flood of retries kept the system down.` }
  ],
  work: `Choose one outgoing HTTP call in your service. Find its timeout, its number of retries and the pause between them. If you cannot find them, look up the defaults of the library. Several popular clients wait without any limit, and that is worth a ticket today.`,
  check: [
    { q: `Four layers each try up to 2 times. How many calls can reach the bottom?`, a: `2 × 2 × 2 × 2 = 16.` },
    { q: `Why is a random pause better than a fixed one?`, a: `Clients that failed together would otherwise all come back together.` }
  ],
  sources: [
    { t: 'AWS Builders\' Library: Timeouts, retries and backoff with jitter', u: 'https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/' },
    { t: 'AWS Architecture Blog: Exponential backoff and jitter', u: 'https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/' },
    { t: 'Google SRE book: Addressing cascading failures', u: 'https://sre.google/sre-book/addressing-cascading-failures/' }
  ]
});

SD.c({
  id: 'circuit-breaker',
  short: `A circuit breaker stops calling a service that keeps failing, so you fail fast. A bulkhead gives each dependency its own limited share of threads or connections.`,
  picture: `The fuse box at home. One faulty toaster trips its own fuse, and the rest of the house keeps its lights. A ship works in a similar way: walls divide the hull, so one hole fills one section and not the whole ship.`,
  why: `A dependency that is down is easy, because the error comes at once. One that is <em>slow</em> is dangerous. Your threads wait for it, one after another, until none is left for the pages that do not even use it. A small, unimportant service takes down the whole shop.`,
  how: `<p>Your shop has 200 threads. The product page calls a recommendation service, which normally answers in 50 ms. At 50 page views a second, that uses 2 or 3 threads.</p><p>Today the recommendation service hangs, and your timeout is 30 seconds. Now 50 calls a second × 30 s would need 1,500 threads. All 200 are stuck after about 4 seconds. Checkout, which does not need recommendations, is down too.</p><p><b>Step 1: a short timeout.</b> With 1 second you need 50 threads. Better, and still a lot of waste.</p><p><b>Step 2: a bulkhead.</b> Recommendations may use at most 20 threads. The 21st call is refused at once, and the page is shown without that box. Checkout always has the other 180.</p><p><b>Step 3: a circuit breaker.</b> It counts results and has three states:</p><ol><li><b>Closed</b>: calls go through. If, say, at least 20 calls were made and half of them failed, it opens.</li><li><b>Open</b>: for 30 seconds, no call is made. The caller gets an error in microseconds and uses a fallback. The broken service gets time to recover.</li><li><b>Half-open</b>: 3 test calls are let through. If they work, it closes. If not, it opens again.</li></ol><p>The <b>fallback</b> is a product decision. For recommendations, show best sellers from a cache. For a payment there is no harmless fallback, so tell the user honestly and keep the basket.</p><p>Breakers have a risk of their own. If only one of ten servers behind the address is broken, and the breaker counts them all together, it may block the nine healthy ones.</p>`,
  use: [`Calls to outside companies and to services that have failed before.`, `Optional parts of a page that can be left out.`, `Separate pools for slow reports and quick user requests, even against the same database.`],
  avoid: [`Around calls inside one process or to your only database. If it is down, there is nothing to fall back to.`, `Breakers that open after 2 errors. Normal noise would switch features off.`, `A fallback that nobody ever tests. It tends to be broken on the day you need it.`],
  confuse: [
    { m: `A circuit breaker replaces timeouts.`, fix: `It needs them. Without a timeout, a hanging call never counts as a failure, and the breaker sees nothing.` },
    { m: `Retries and breakers do the same thing.`, fix: `A retry hopes that the problem is over. A breaker assumes that it is not. Use retries for a blip and a breaker for an outage.` }
  ],
  senior: [
    { say: `What is the blast radius?`, mean: `If this part fails, how many other things fail with it?` },
    { say: `Can we degrade gracefully?`, mean: `Can we show a slightly worse page instead of an error page?` }
  ],
  work: `List the external calls made by your most important page. For each one, ask what the user should see if it is down for an hour. Then simulate one failure in a test environment by pointing its address at something that never answers, and watch what really happens.`,
  check: [
    { q: `Why is a slow dependency worse than a dead one?`, a: `A dead one fails at once. A slow one holds your threads until none are left.` },
    { q: `What is the half-open state for?`, a: `To test with a few calls whether the service has recovered, without sending it full traffic.` }
  ],
  sources: [
    { t: 'Martin Fowler: Circuit breaker', u: 'https://martinfowler.com/bliki/CircuitBreaker.html' },
    { t: 'Microsoft: Circuit breaker pattern', u: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/circuit-breaker' },
    { t: 'Microsoft: Bulkhead pattern', u: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/bulkhead' },
    { t: 'Resilience4j: CircuitBreaker', u: 'https://resilience4j.readme.io/docs/circuitbreaker' }
  ]
});

SD.c({
  id: 'rate-limiting',
  short: `Setting a maximum number of requests per caller in a period and refusing the rest, so one caller cannot use up the capacity that everybody shares.`,
  picture: `A child gets one euro of pocket money a week and can save up to five. On a good day she may spend all five at once. After that she must wait, and nobody has to discuss it each time. This is the token bucket.`,
  why: `One customer's faulty script sends 2,000 requests a second in a loop. The system has room for 3,000. Everybody else's pages become slow, and they did nothing wrong. The same limit also slows down people who try a million passwords.`,
  how: `<p><b>Fixed window</b> is the simplest: count requests per minute and reset at each full minute. The limit is 100. A client sends 100 at 12:00:59 and 100 more at 12:01:00. That is 200 in two seconds, and no rule was broken.</p><p><b>Sliding window</b> fixes this by looking at the last 60 seconds from <em>now</em>. The cheap version keeps two counters and mixes them. At 12:01:15 a quarter of this minute has passed, so it counts this minute's requests plus 75% of the previous minute's.</p><p><b>Token bucket</b> is the most common. The bucket holds 10 tokens and gets 5 new ones per second. Each request takes one.</p><ol><li>The client was quiet, so the bucket has 10.</li><li>It sends 12 requests at once. 10 pass and 2 get <code>429</code>.</li><li>One second later there are 5 tokens again.</li></ol><p>So there are two settings: how big a burst may be (10) and the long-term rate (5 a second). You store only two numbers per caller, the tokens and the time of the last update, and you calculate the refill when a request arrives.</p><p><b>Several servers.</b> If each of 4 servers allows 100, the caller gets 400. Keep the counter in a shared Redis, and make "read, check, subtract" one atomic step, because otherwise two servers both see the last token.</p><p>Decide what happens if Redis is down. Most APIs let requests through (<b>fail open</b>), because the limiter should not cause an outage itself. For login attempts you may choose the opposite.</p><p>When refusing, send <code>429</code> with <code>Retry-After</code>, so that good clients know when to come back.</p>`,
  code: `def allow(b, now, rate=5, size=10):
    b.tokens = min(size, b.tokens + (now - b.last) * rate)
    b.last = now
    if b.tokens >= 1:
        b.tokens -= 1
        return True
    return False          # answer 429`,
  use: [`Every public API, per API key or user.`, `Login, password reset and SMS endpoints, with a stricter limit.`, `Your own calls to a partner who has a limit, so that you slow down before they refuse you.`],
  avoid: [`Limiting by IP address alone. A whole office or mobile network can share one address.`, `Counting every request the same when some cost 100 times more. Give expensive ones a higher price in tokens.`, `Relying on it against a large attack. That has to be stopped earlier, at the CDN or the network.`],
  confuse: [
    { m: `Rate limiting and load shedding are the same.`, fix: `A rate limit is about <em>one caller's</em> fair share, even when the system is idle. Load shedding is about the <em>whole system</em> being full. See [[backpressure]].` },
    { m: `429 and 503 mean the same.`, fix: `<code>429</code> says "you are sending too much". <code>503</code> says "we are overloaded, and it is not your fault".` }
  ],
  senior: [
    { say: `What is the burst size?`, mean: `How many requests may arrive at once before we refuse? A page that loads 20 things needs at least 20.` },
    { say: `Fail open or fail closed?`, mean: `If the limiter itself is broken, do we let everybody in or nobody?` }
  ],
  work: `Find out whether your public endpoints have a limit, and where it is set (gateway, framework or not at all). Look at your login endpoint first. Then check whether your own client code reacts to <code>429</code> or simply tries again at once.`,
  check: [
    { q: `A bucket holds 20 tokens and gets 2 per second. How long after being emptied is it full?`, a: `10 seconds.` },
    { q: `Why can a fixed window let through double the limit?`, a: `A client can use the full limit just before the reset and again just after it.` }
  ],
  sources: [
    { t: 'Stripe: Scaling your API with rate limiters', u: 'https://stripe.com/blog/rate-limiters' },
    { t: 'Cloudflare: How we built rate limiting', u: 'https://blog.cloudflare.com/counting-things-a-lot-of-different-things/' },
    { t: 'AWS Builders\' Library: Fairness in multi-tenant systems', u: 'https://aws.amazon.com/builders-library/fairness-in-multi-tenant-systems/' },
    { t: 'MDN: 429 Too Many Requests', u: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/429' }
  ]
});

SD.c({
  id: 'observability',
  short: `Being able to find out what your system is doing from the outside. Metrics show that something is wrong, traces show where, and logs show why.`,
  picture: `A doctor. The thermometer says that you have a fever (a metric). Following the pain shows which part hurts (a trace). The detailed blood test names the cause (a log). Nobody does a full blood test on every person every minute.`,
  why: `On your laptop, you can stop the program and look inside. In production there are 40 copies, the failed request is already over, and the user says only "it did not work". Whatever you did not record is gone.`,
  how: `<p><b>Metrics</b> are numbers over time: requests per second, errors, p99 latency. They are small and cheap, so you keep them for everything and put alerts on them. <b>Traces</b> follow one request through all services and show the time spent in each. <b>Logs</b> are lines with details about one event.</p><p>One incident, using all three:</p><ol><li>14:02, an alert: the p99 of <code>POST /checkout</code> went from 400 ms to 3 s. A metric told you <em>that</em>.</li><li>You open a slow trace: 3,000 ms in total, of which 2,700 ms were in the stock service, inside one SQL call. Now you know <em>where</em>.</li><li>You search the logs for that <b>trace id</b>: "waiting for lock on product 7". A report started at 14:00 and holds the lock. That is <em>why</em>.</li></ol><p>This works only if every service passes the trace id on in a header and writes it in each log line.</p><p><b>What to measure first:</b> Google's four golden signals are latency, traffic, errors and saturation (how full the tightest resource is).</p><p><b>The expensive mistake is cardinality.</b> Every different combination of labels is its own time series. 5 endpoints × 4 status groups × 20 servers = 400 series, which is fine. Add <code>user_id</code> with a million users, and you may create 400 million. Put user ids in logs and traces, never in metric labels.</p><p><b>Sampling.</b> Storing every trace is costly. Keep 1% of the normal ones and, if your tool can decide at the end of a request, all that failed or were slow.</p>`,
  use: [`Alerts on what users feel, such as errors and slow pages. Use the rest for investigation.`, `Structured logs (JSON with fields), so you can search by <code>order_id</code>.`, `A trace id that is shown on the error page, so that support can send it to you.`],
  avoid: [`Alerts that need no action. After the tenth false alarm, people stop reading them.`, `Passwords, tokens, card numbers or personal details in logs.`, `Dashboards with 60 graphs. In an incident, you need five.`],
  confuse: [
    { m: `The average latency is fine, so users are fine.`, fix: `One user in a hundred may wait 5 seconds. Look at p95 and p99. See [[latency-throughput]].` },
    { m: `More logs mean better observability.`, fix: `Millions of lines without a trace id and without fields are hard to use and cost a lot. A few well-chosen ones help more.` }
  ],
  senior: [
    { say: `Is this alert actionable?`, mean: `If it wakes someone at 3 in the morning, is there something that this person must do now?` },
    { say: `What changed?`, mean: `Most incidents follow a deployment, a setting or a traffic change. Check those before building theories.` }
  ],
  work: `Take one failed request from yesterday and follow it from the first log line to the cause. Write down each moment when you were stuck: no id, no time, no connection to the next service. Each of those is a small, useful improvement you can propose.`,
  check: [
    { q: `Why should user_id not be a metric label?`, a: `Every user creates a new time series, and the monitoring system runs out of memory or money.` },
    { q: `Which of the three tells you where the time went?`, a: `A trace.` }
  ],
  sources: [
    { t: 'Google SRE book: Monitoring distributed systems', u: 'https://sre.google/sre-book/monitoring-distributed-systems/' },
    { t: 'OpenTelemetry: Observability primer', u: 'https://opentelemetry.io/docs/concepts/observability-primer/' },
    { t: 'Prometheus: Instrumentation (labels and cardinality)', u: 'https://prometheus.io/docs/practices/instrumentation/' },
    { t: 'AWS Builders\' Library: Instrumenting distributed systems', u: 'https://aws.amazon.com/builders-library/instrumenting-distributed-systems-for-operational-visibility/' }
  ]
});

SD.c({
  id: 'deployment',
  short: `Releasing new code so that a mistake reaches few users, is noticed quickly and can be undone in minutes, while old and new versions run side by side.`,
  picture: `A cook tries a new soup on two tables before it goes on the menu. If those guests make a face, only two tables had a bad evening, and the old soup is still warm on the stove.`,
  why: `Changes are the most common cause of outages, and no test environment is exactly like production. You cannot avoid every mistake. You can limit how many people meet it, and how long it lasts.`,
  how: `<p><b>Ways to release:</b></p><ul><li><b>Rolling</b>: replace 10 servers two at a time. Cheap and normal. Going back takes as long as going forward.</li><li><b>Blue-green</b>: start a complete second set, then switch the traffic. Going back is one switch. You pay for double capacity for a while.</li><li><b>Canary</b>: send 5% of traffic to the new version and compare its errors and speed with the old one. If it is fine, go to 25%, then to 100%.</li></ul><p>Why a canary is worth it: at 1,000 requests a second, a bug breaks 2% of them, and you notice after 10 minutes. With a full release, 12,000 requests fail. With a 5% canary, 600 do. It needs enough traffic, though. With 10 requests an hour, a canary tells you nothing.</p><p><b>Feature flags</b> separate <em>deploying</em> code from <em>releasing</em> it. The new checkout is on the servers but switched off. You turn it on for your own team, then for 1% of users. If it goes wrong, you turn it off in seconds, without a deployment.</p><p><b>The database is the hard part</b>, because old and new code use it at the same time. If you rename <code>name</code> to <code>full_name</code> in one step, every old server fails at once. Use <b>expand and contract</b>:</p><ol><li>Add the new column, empty.</li><li>Deploy code that writes both and reads the old one.</li><li>Copy the old values in small batches.</li><li>Deploy code that reads the new one.</li><li>When nothing uses the old column any more, stop writing it and then drop it.</li></ol><p>Each step can be undone by itself. It is slower and nobody notices it, which is the goal.</p>`,
  use: [`Canary plus automatic rollback for services with many users.`, `Flags for large features, so that you can merge small pieces early.`, `Expand and contract for every change of a table, an API or a message format.`],
  avoid: [`One release a month with 200 changes. When it breaks, nobody knows which one did it.`, `Old flags that stay for years. Each doubles the number of states to think about. Delete them after the release.`, `A migration and the code that needs it in the same step.`],
  confuse: [
    { m: `We can always roll back.`, fix: `Code, yes. But if the new version has already written data that the old one cannot read, or dropped a column, going back breaks things again.` },
    { m: `Deploying less often is safer.`, fix: `Small, frequent changes are easier to check, and it is obvious what to undo.` }
  ],
  senior: [
    { say: `Is it backwards compatible?`, mean: `For some minutes, old and new code run together. Can each read what the other writes?` },
    { say: `How do we roll this back?`, mean: `Ask this before the release. If the answer is "restore a backup", change the plan.` }
  ],
  work: `Ask how your team would undo yesterday's release, step by step, and how long it would take. Then look at the last database migration in the repository and check whether the version of the code before it would still have worked with the new table.`,
  check: [
    { q: `Why can you not rename a column in one step?`, a: `Old servers still use the old name while the new version is being rolled out.` },
    { q: `What does a feature flag give you that a canary does not?`, a: `You can switch one feature off in seconds without a deployment, and choose exactly who sees it.` }
  ],
  sources: [
    { t: 'Google SRE workbook: Canarying releases', u: 'https://sre.google/workbook/canarying-releases/' },
    { t: 'Martin Fowler\'s site: Parallel change (expand and contract)', u: 'https://martinfowler.com/bliki/ParallelChange.html' },
    { t: 'Martin Fowler\'s site: Feature toggles', u: 'https://martinfowler.com/articles/feature-toggles.html' },
    { t: 'AWS Builders\' Library: Ensuring rollback safety', u: 'https://aws.amazon.com/builders-library/ensuring-rollback-safety-during-deployments/' }
  ]
});

SD.c({
  id: 'authn-authz',
  short: `Authentication finds out who you are. Authorisation decides what you may do. Most serious leaks come from checking the first and forgetting the second.`,
  picture: `A hotel. At reception you show your passport (authentication) and get a key card. The card opens room 204 and the gym, but not room 205 (authorisation). If every card opened every door, the passport check at the desk would not help much.`,
  why: `HTTP forgets you after each request, so the server needs proof of who you are every time, without asking for your password again. And knowing who you are is only half of it. The server must also decide, for each single record, whether it is yours.`,
  how: `<p><b>The bug to remember.</b> Ana is logged in and opens <code>GET /invoices/1001</code>. She changes the number to 1002 and sees Ben's invoice. The login worked perfectly. The code did <code>SELECT * FROM invoices WHERE id = 1002</code> and never asked whose it is. The fix is one condition: <code>AND customer_id = :currentUser</code>. This type, broken access control, is first on the OWASP list of web risks.</p><p><b>Two ways to remember a login:</b></p><ul><li><b>Session.</b> The server stores a random id with the user in Redis or a table, and the browser keeps the id in a cookie. Each request costs a lookup of about 1 ms. Logging someone out means deleting the row, and it works at once.</li><li><b>Signed token (JWT).</b> The token itself contains "user 42, admin, valid until 10:15", plus a signature. Any service can check it with a key and no lookup. But nobody asks a central place, so a stolen token works <b>until it expires</b>. Firing an admin does not change the tokens that already exist.</li></ul><p>The usual answer to the JWT problem is two tokens. The <b>access token</b> lives about 15 minutes. The <b>refresh token</b> lives for days, is stored on the server side, and is used only to get a new access token. If you delete it, the user is out after at most 15 minutes. If that is too long, you need a list of blocked token ids that every service checks, and then you have built a session again.</p><p>Keep the browser's session id in a cookie marked <code>HttpOnly</code>, <code>Secure</code> and <code>SameSite</code>, so that scripts cannot read it.</p>`,
  use: [`Sessions for a normal website with one back end. Simple, and easy to cancel.`, `Short-lived tokens between many services or for mobile apps.`, `A well-tested library or identity provider for login, instead of your own.`],
  avoid: [`Hiding a button as the only protection. The API behind it must check too.`, `Secrets or personal data inside a JWT. It is signed, not encrypted, so anyone who holds it can read it.`, `Tokens without an expiry time, or ones that are valid for a year.`],
  confuse: [
    { m: `JWTs are more secure than sessions.`, fix: `They save a lookup. They are harder to cancel and easier to use wrongly.` },
    { m: `OAuth is a login system.`, fix: `OAuth 2.0 is for giving an app limited access to your data in another service. OpenID Connect is the layer on top that tells the app who you are.` }
  ],
  senior: [
    { say: `How do we revoke access?`, mean: `An employee leaves at 10:00. At what time do all their sessions and tokens stop working?` },
    { say: `Is that check on the object or on the route?`, mean: `"May open the invoice page" is one check. "May open <em>this</em> invoice" is another, and you need both.` }
  ],
  work: `On a test system, log in as two users. As user A, open a page with an id in the address or in an API call, then repeat the request with an id that belongs to user B. Try five endpoints. If one answers with B's data, tell your team lead privately today.`,
  check: [
    { q: `You delete a user. Their JWT is valid for another 10 minutes. Can they still call the API?`, a: `Yes, unless the services also check a block list or the user's status.` },
    { q: `401 or 403 when Ana asks for Ben's invoice?`, a: `403, because we know who she is. Many teams send 404, so as not to reveal that the invoice exists.` }
  ],
  sources: [
    { t: 'OWASP: Broken access control', u: 'https://top10.owasp.org/2025/A01_2025-Broken_Access_Control/' },
    { t: 'OWASP: Session management cheat sheet', u: 'https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html' },
    { t: 'RFC 7519: JSON Web Token', u: 'https://www.rfc-editor.org/rfc/rfc7519.html' },
    { t: 'RFC 9700: Best current practice for OAuth 2.0 security', u: 'https://www.rfc-editor.org/rfc/rfc9700.html' }
  ]
});

SD.c({
  id: 'encryption',
  short: `Encryption hides data so that only someone with the key can read it. Hashing cannot be turned back. Encoding only changes the format and protects nothing.`,
  picture: `Encryption is a locked box: with the key, you get the letter back. Hashing is a fruit mixer: you can compare two smoothies, but you cannot get the apple back. Encoding is writing the same letter in capitals. It looks different, and everyone can read it.`,
  why: `Data travels through networks that other people run, and it sits on disks that can be copied or stolen. You have to assume that one day somebody will get a copy. The question is whether they can read it.`,
  how: `<table><thead><tr><th></th><th>Can it be turned back?</th><th>Example</th></tr></thead><tbody><tr><td>Encoding</td><td>Yes, by anyone</td><td>Base64 in an email</td></tr><tr><td>Hashing</td><td>No</td><td>Stored passwords, file checksums</td></tr><tr><td>Encryption</td><td>Yes, with the key</td><td>HTTPS, a card number in a table</td></tr><tr><td>Signing</td><td>Not hidden at all. It proves the sender and that nothing changed</td><td>A JWT, a webhook</td></tr></tbody></table><p><b>Passwords are hashed and never encrypted.</b> You do not need the password back. You only need to compare. But an ordinary hash such as SHA-256 is built to be fast, and an attacker with graphics cards can try billions per second. So use a slow password hash such as Argon2id or bcrypt, with a random <b>salt</b> for each user. The salt makes two users with the password "summer1" have different hashes, so one table of precomputed answers does not fit all.</p><p><b>In transit: TLS.</b> The server proves its name with a certificate, both sides agree on a fresh key, and all data is encrypted with it. Use it between your own services too.</p><p><b>At rest.</b> Disk encryption protects you when a disk or a backup is stolen. It does not help against SQL injection, because the running database decrypts everything for whoever asks. For very sensitive fields, encrypt in the application.</p><p><b>Where does the key live?</b> If it lies next to the data, you have locked the door and left the key in it. In <b>envelope encryption</b>, each file gets its own data key. A key management service (KMS) encrypts that small key with a main key that never leaves it. To cut someone off, you remove their access to the KMS.</p>`,
  use: [`TLS for every connection, including internal ones.`, `A slow password hash, through a known library.`, `A secrets manager for API keys and database passwords, with regular rotation.`],
  avoid: [`Inventing your own method, or combining two because it feels safer.`, `Secrets in the source code. Git keeps them for ever, even after you delete the line. Change the secret at once.`, `Storing data that you do not need. What you never kept cannot leak.`],
  confuse: [
    { m: `Base64 hides the password.`, fix: `Anyone can decode it in a second. It exists to send binary data as text.` },
    { m: `The database is encrypted, so we are safe.`, fix: `Against a stolen disk, yes. Against a stolen login or an injection, no.` },
    { m: `A hash is always safe because it cannot be reversed.`, fix: `If there are few possible inputs, an attacker tries them all. All phone numbers of a country can be hashed in seconds.` }
  ],
  senior: [
    { say: `What is the threat model?`, mean: `Who are we protecting against: a thief with a disk, an employee, or someone on the network? Each needs something different.` },
    { say: `How do we rotate that key?`, mean: `When it leaks, can we replace it in an hour without downtime?` }
  ],
  work: `Search the repository for <code>password=</code>, <code>secret</code>, <code>BEGIN PRIVATE KEY</code>, <code>MD5</code> and <code>SHA1</code>. Then find the line that stores user passwords and look up which algorithm it uses. Report what you find privately, not in a public channel.`,
  check: [
    { q: `Should passwords be encrypted or hashed?`, a: `Hashed, with a slow algorithm and a salt for each user. Whoever steals an encryption key could read all of them.` },
    { q: `What does a salt do?`, a: `Equal passwords get different hashes, so an attacker has to attack each user separately.` }
  ],
  sources: [
    { t: 'OWASP: Password storage cheat sheet', u: 'https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html' },
    { t: 'OWASP: Secrets management cheat sheet', u: 'https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html' },
    { t: 'AWS: KMS cryptography essentials (envelope encryption)', u: 'https://docs.aws.amazon.com/kms/latest/developerguide/kms-cryptography.html' },
    { t: 'Cloudflare: What happens in a TLS handshake?', u: 'https://www.cloudflare.com/learning/ssl/what-happens-in-a-tls-handshake/' }
  ]
});

SD.c({
  id: 'microservices',
  short: `A monolith is one program that you deploy as a whole. Microservices are many small programs with their own data, so that teams can release without waiting for each other.`,
  picture: `One large kitchen against a street of food stalls. In the kitchen, the cooks pass things across the table in a second, but they get in each other's way. The stalls work independently, but if the burger stall needs an onion from the salad stall, someone has to walk over, and the salad stall may be closed.`,
  why: `With 5 developers, one program is comfortable. With 150 people in one codebase, releases wait for each other, one memory leak brings down everything, and nobody dares to change the shared tables. Splitting is mainly a cure for problems between <em>teams</em>.`,
  how: `<p>See what one split does to "place order".</p><p><b>Monolith.</b> <code>placeOrder()</code> calls <code>reserveStock()</code>. It takes less than a microsecond and cannot fail by itself. Both changes are in one [[transactions|transaction]]. An error shows you one complete stack trace.</p><p><b>Two services.</b> The order service sends an HTTP request to the stock service. The same step now:</p><ul><li>takes about 2 ms, and a page with 20 such calls in a row gains 40 ms</li><li>can time out, so you need [[retries]], [[idempotency]] and a [[circuit-breaker]]</li><li>has no shared transaction, so you need [[saga|a saga]] or [[outbox|an outbox]]</li><li>leaves its error in another team's logs, so you need tracing. See [[observability]].</li></ul><p>In return, the stock team can release ten times a day, choose its own database, and scale only its own part.</p><p><b>Two rules make or break it.</b> First, each service owns its data, and nobody else reads its tables. If two services share a table, neither can change it alone. Second, cut along business areas (orders, stock, payments) and not along technical layers. The test is: can a typical new feature be built by one team in one service? If every feature needs four services to be released together, you have a <b>distributed monolith</b>, with the costs of both and the benefits of neither.</p><p>The sensible path for most products is a <b>modular monolith</b>: one program with clear inner borders. When one module has a real reason, such as a different load or another team, move that one out.</p>`,
  use: [`Several teams that block each other's releases.`, `One part with very different needs, such as video processing that wants its own machines.`, `Parts that need stricter isolation, such as the handling of card data.`],
  avoid: [`A team of five with a new product. The borders are still guesses, and wrong borders are expensive to move.`, `When you do not yet have automatic deployment, monitoring and tracing.`, `Splitting in order to get speed. A network call is slower than a function call.`],
  confuse: [
    { m: `Monoliths do not scale.`, fix: `You can run 50 copies of a monolith behind a load balancer. Splitting it scales the <em>organisation</em> more than the machine.` },
    { m: `Microservices make the code simpler.`, fix: `Each service is simpler. The whole is harder, because the complexity has moved into the connections.` }
  ],
  senior: [
    { say: `That is a distributed monolith.`, mean: `We cut the code into pieces, but they still have to be released and tested together.` },
    { say: `Who owns that data?`, mean: `Exactly one service may write it. Everyone else asks that service or keeps a copy fed by its events.` }
  ],
  work: `Look at the last five features your team finished and count how many repositories or services each one touched. If it is nearly always the same two together, the border between them may be in the wrong place. Also check whether any two services connect to the same database.`,
  check: [
    { q: `What problem do microservices mainly solve?`, a: `Teams can change and release their part independently.` },
    { q: `Why should two services not share a table?`, a: `Any change to it then has to be coordinated, so the independence is gone.` }
  ],
  sources: [
    { t: 'Lewis and Fowler: Microservices', u: 'https://martinfowler.com/articles/microservices.html' },
    { t: 'Martin Fowler: Monolith first', u: 'https://martinfowler.com/bliki/MonolithFirst.html' },
    { t: 'Martin Fowler: Microservice prerequisites', u: 'https://martinfowler.com/bliki/MicroservicePrerequisites.html' },
    { t: 'microservices.io: Database per service', u: 'https://microservices.io/patterns/data/database-per-service.html' }
  ]
});

SD.c({
  id: 'cqrs',
  short: `CQRS uses one model for changing data and another for reading it. Event sourcing stores every change as an event and works out the current state from them.`,
  picture: `Your bank statement. The bank does not just store "70 euros". It stores every movement: plus 100, minus 30. The balance is calculated. The short overview in the app is a separate, convenient view of the same movements (this is the CQRS part).`,
  why: `Two different pains. First, the tables that make updates safe are often awkward for the screens people look at. Second, a row with <code>balance = 70</code> cannot tell you how it became 70, and once it is overwritten, the past is gone. Accountants, auditors and people who hunt bugs need the past.`,
  how: `<p>These are <b>two separate ideas</b>. You can use either one alone.</p><p><b>CQRS.</b> The order service writes to normalised tables. After each change, an event updates a second store shaped for reading, for example one document per customer with name, last orders and totals, or a search index. The customer page reads one document and joins nothing. The price: the read side is behind, usually by some milliseconds and sometimes by minutes. After saving, show the user the value they just entered, and do not read it back at once.</p><p><b>Event sourcing.</b> The truth is a list that you only add to:</p><table><thead><tr><th>Account</th><th>Version</th><th>Event</th></tr></thead><tbody><tr><td>A1</td><td>1</td><td>Opened</td></tr><tr><td>A1</td><td>2</td><td>Deposited 100</td></tr><tr><td>A1</td><td>3</td><td>Withdrew 30</td></tr></tbody></table><p>To get the balance, play them in order: 70. With 50,000 events that is slow, so save a <b>snapshot</b> every 1,000 events and play only the rest.</p><p>Two withdrawals at the same time both read version 3 and both try to add version 4. A unique key on (account, version) lets one win. The other reads again and checks the balance again. That is how the rule "never below zero" stays true.</p><p>Costs that people forget: old events stay for ever, so your code must understand every format you have ever used. You cannot correct a mistake by editing. You add a correcting event. And if a person asks you to delete their data, you need a plan, such as encrypting it with one key per person and destroying the key.</p>`,
  use: [`Event sourcing where history is part of the product: ledgers, bookings, medical or legal records.`, `CQRS when reads and writes differ strongly in shape or amount.`, `CQRS in its small form: a read-only view or table for one heavy screen.`],
  avoid: [`Either one for simple forms that create, show, edit and delete.`, `A whole company on event sourcing at once. Use it in the one area that needs it.`, `Asking the event store questions such as "all accounts with more than 1,000 euros". You need a read model for that.`],
  confuse: [
    { m: `CQRS needs event sourcing, or two databases.`, fix: `It can be two classes over one database. Events and a second store are optional extras.` },
    { m: `Publishing events to Kafka is event sourcing.`, fix: `Only if the events are the <em>source of truth</em>. If you can delete the events and lose nothing important, you have notifications.` }
  ],
  senior: [
    { say: `Can we rebuild the read model?`, mean: `Delete it, play all events again, and get the same result. If that works, you can fix bugs in the view without fear.` },
    { say: `An audit table would do.`, mean: `You want to see who changed what. A simple history table gives you that for a tenth of the effort.` }
  ],
  work: `Look for a screen that needs a very long SQL query, and consider what one prepared table for it would look like. Then look for tables with a history or audit companion, and ask who uses it. That shows where the past really matters in your business.`,
  check: [
    { q: `What is the source of truth in event sourcing?`, a: `The list of events. The current state is calculated from it and can be rebuilt.` },
    { q: `What is the main thing users notice with CQRS when the read side is updated later?`, a: `They may not see their own change for a moment.` }
  ],
  sources: [
    { t: 'Martin Fowler: CQRS', u: 'https://martinfowler.com/bliki/CQRS.html' },
    { t: 'Martin Fowler: Event sourcing', u: 'https://martinfowler.com/eaaDev/EventSourcing.html' },
    { t: 'Microsoft: CQRS pattern', u: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/cqrs' },
    { t: 'Microsoft: Event sourcing pattern', u: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/event-sourcing' }
  ]
});

SD.c({
  id: 'probabilistic',
  short: `Small data structures that give an almost right answer using very little memory, such as "probably seen before" or "about 2.1 million visitors".`,
  picture: `A doorman who remembers only hair colour and coat colour. If nobody with red hair and a blue coat has come in, he can say for certain that you are new. If somebody has, he can only say "I have probably seen you".`,
  why: `To know exactly whether you have seen a web address before, you must store all of them. One billion addresses of 100 bytes are 100 GB of memory. Often a small, known error is acceptable, and the memory drops by a factor of a hundred or far more.`,
  how: `<p><b>Bloom filter: have I seen this?</b> It is a row of bits, all 0, and a few hash functions. Here with two:</p><ol><li>Add "cat": the hashes give 2 and 7. Set these bits to 1.</li><li>Add "dog": 4 and 7. Set them.</li><li>Ask for "fox": 3 and 7. Bit 3 is 0, so fox was <b>certainly never added</b>.</li><li>Ask for "cow": 2 and 4. Both are 1, but cat and dog set them. The answer is "probably yes", and it is wrong.</li></ol><p>So "no" is always right, and "yes" is sometimes wrong. With 10 bits per item and 7 hashes, about 1% of the items that were never added still get a "yes". One billion addresses need 1.25 GB and not 100 GB. Databases use it to skip files that cannot contain a key. See [[storage-engines]].</p><p><b>HyperLogLog: how many different ones?</b> Hash each visitor and look at how many zeros the hash starts with. Ten zeros in a row happen about once in 1,024 different values, so seeing that suggests about a thousand visitors. One observation is a poor guess, so it combines thousands of them. In Redis this takes up to 12 KB, with a standard error of 0.81%, whether you count a thousand visitors or a billion. You can also merge Monday and Tuesday without counting anyone twice.</p><p><b>Count-min sketch: how often?</b> A small table of counters. Each item adds 1 in every row, at a place chosen by that row's hash. To read, take the smallest of its counters. Other items can only add to them, so the answer is <b>never too low</b> and sometimes too high. This is good for finding the most popular items. See [[q:top-k|top K]].</p>`,
  use: [`A quick check before an expensive one: "certainly not there" saves a trip to the disk.`, `Counting unique visitors per page and per day for millions of pages.`, `Finding popular items in a stream that is too large to count exactly.`],
  avoid: [`Money, votes, invoices, or anything a person can dispute.`, `Small amounts. An ordinary set of 10,000 ids takes about a megabyte and is exact.`, `A basic Bloom filter when you must remove items. Clearing a bit could remove others as well. Other kinds, such as cuckoo filters, allow it.`],
  confuse: [
    { m: `A Bloom filter may say "no" for something that is there.`, fix: `It never does. Only "yes" can be wrong. Plan for that side: after a "yes", check the real data if it matters.` },
    { m: `You can keep adding items for ever.`, fix: `A Bloom filter is built for a planned number. Beyond it, more and more bits are 1, and nearly every answer becomes "yes".` }
  ],
  senior: [
    { say: `What error rate can we accept?`, mean: `If 1% is fine for this number, we save a lot of memory. If the number goes on an invoice, it is not fine.` },
    { say: `Can we merge them?`, mean: `If each server keeps its own sketch, can we combine them for the total? For these three types, yes, if they have the same settings.` }
  ],
  work: `Look for <code>COUNT(DISTINCT ...)</code> in your slow queries, or for a large set in Redis that is used only for counting. On a test system, put the same ids in a HyperLogLog with <code>PFADD</code> and compare <code>PFCOUNT</code> and the memory with the exact version.`,
  check: [
    { q: `A Bloom filter answers "no". Do you need to check the database?`, a: `No. A "no" is always right.` },
    { q: `How much memory do 100 million items need in a Bloom filter with about 1% error?`, a: `About 10 bits each, so 1 billion bits or 125 MB.` }
  ],
  sources: [
    { t: 'Bloom filters by example (interactive)', u: 'https://llimllib.github.io/bloomfilter-tutorial/' },
    { t: 'Redis: Bloom filter', u: 'https://redis.io/docs/latest/develop/data-types/probabilistic/bloom-filter/' },
    { t: 'Redis: HyperLogLog', u: 'https://redis.io/docs/latest/develop/data-types/probabilistic/hyperloglogs/' },
    { t: 'Redis: Count-min sketch', u: 'https://redis.io/docs/latest/develop/data-types/probabilistic/count-min-sketch/' }
  ]
});

SD.c({
  id: 'geo-index',
  short: `A way to search by location. It divides the map into cells, so that "what is near me?" looks in a few cells and not through the whole world.`,
  picture: `The street map in an old atlas with squares such as D4. To find a café near you, you look at D4 and the squares around it. You do not read the list of every café in the country and measure each distance.`,
  why: `An ordinary index sorts by one value. A place has two, and they matter together. An index on latitude finds every shop in a band that runs around the whole planet, and most of those are thousands of kilometres away.`,
  how: `<p>The task: cafés within 500 m of a point in London, out of 10 million places.</p><p><b>The trick: turn two numbers into one.</b> A <b>geohash</b> cuts the world in half again and again and writes down which half you are in. The result is a short text, and each extra character makes the cell smaller. Places with the same beginning are in the same cell. For example, all places whose code starts with <code>gcpvj0</code> share a cell of at most about 1.2 km × 0.6 km. So a normal [[indexing|index]] on a text column can find them.</p><p><b>The search in three steps:</b></p><ol><li>Calculate the 6-character cell of the user.</li><li>Get the places in this cell <b>and its 8 neighbours</b>.</li><li>Calculate the exact distance to each, drop those over 500 m, and sort.</li></ol><p>Why the neighbours? You may stand right at the border of your cell, with the nearest café 20 metres away in the next one. Two points on the two sides of a border can even have completely different codes. Forgetting this is the classic bug.</p><p>Why step 3? Cells are rectangles and your search is a circle, so the cells always give too many results.</p><p><b>Other tools:</b></p><ul><li><b>Quadtree</b>: splits a cell only when it holds too many places. City centres get small cells, and the sea stays one large cell.</li><li><b>R-tree</b>: groups nearby shapes in boxes. PostGIS uses it, and it also handles areas such as delivery zones.</li><li><b>H3</b>: hexagons, made by Uber. All six neighbours are about equally far away, which suits prices or demand per area. Size 8 is about 0.74 km² per cell.</li></ul><p>For things that move, such as drivers, keep the latest position in memory. Redis has <code>GEOADD</code> and <code>GEOSEARCH</code> for this.</p>`,
  use: [`Finding the nearest shops, drivers, flats or friends.`, `Counting or pricing by area.`, `Checking whether a point is in a zone, with PostGIS.`],
  avoid: [`A few hundred places. Calculate all the distances, which takes less than a millisecond.`, `One fixed cell size for city and countryside. You get 5,000 results in one place and none in the other.`, `Writing every GPS update of every driver to your main database. Only the newest one matters for the search.`],
  confuse: [
    { m: `Places with similar geohashes are close, and close places have similar geohashes.`, fix: `Only the first half is true. Two neighbours at a cell border may share no characters at all.` },
    { m: `Straight-line distance is travel distance.`, fix: `The café may be across a river with no bridge. Use cells to find candidates and a routing service for the real time.` }
  ],
  senior: [
    { say: `What resolution are we using?`, mean: `How large is a cell? Too large gives too many results, and too small means asking for many cells.` },
    { say: `Did you handle the edges?`, mean: `Do you search the neighbouring cells too?` }
  ],
  work: `If your product has addresses or coordinates, find the query that uses them. Does it calculate the distance for every row? Run <code>EXPLAIN</code> on it. If you use PostgreSQL, try PostGIS with a GiST index and <code>ST_DWithin</code> on a copy and compare the times.`,
  check: [
    { q: `Why do you also search the 8 cells around yours?`, a: `The nearest place may be just over the border.` },
    { q: `Why is an index on latitude alone nearly useless?`, a: `It finds everything in a band around the Earth, and most of it is far away.` }
  ],
  sources: [
    { t: 'Redis: Geospatial', u: 'https://redis.io/docs/latest/develop/data-types/geospatial/' },
    { t: 'PostGIS workshop: Spatial indexing', u: 'https://postgis.net/workshops/postgis-intro/indexing.html' },
    { t: 'H3: Cell sizes by resolution', u: 'https://h3geo.org/docs/core-library/restable/' },
    { t: 'Wikipedia: Geohash', u: 'https://en.wikipedia.org/wiki/Geohash' }
  ]
});

SD.c({
  id: 'fanout',
  short: `One action reaches many people. Do the work when it happens (fan-out on write) and reading is cheap, or do it when somebody looks (fan-out on read) and writing is cheap.`,
  picture: `A village newspaper. Either the boy puts a copy in every letter box each morning (write), or there is one copy on the notice board and everyone walks there (read). Delivery is nicer for readers. It is a waste for the people who are on holiday, and it is hopeless if one paper has 30 million readers.`,
  why: `A social feed shows the newest posts of the 300 people you follow. Collecting them when you open the app means many lookups and a sort, for every user, many times a day. Preparing the list in advance makes opening instant, but then one post by a star means millions of writes.`,
  how: `<p><b>Fan-out on read.</b> A post is stored once. When Ana opens her feed, the system gets the latest posts of all 300 people she follows, merges them and takes the top 20. Writing is 1 operation. Reading is heavy and gets slower with each person she follows.</p><p><b>Fan-out on write.</b> Every user has a ready-made list of post ids in Redis. When Ben, who has 200 followers, posts, workers add the id to 200 lists. Ana's feed is one read.</p><p>Which one wins depends on the ratio. In 2013 Twitter spoke of about 300,000 timeline reads a second against 6,000 writes. With so many more reads, it pays to do the work once, on the write.</p><p><b>Where it breaks.</b> A star with 30 million followers posts. Even at 500,000 list updates a second, it takes a full minute until the last follower has it. Replies may arrive before the post itself, and all the normal posts wait in the same queue.</p><p><b>The hybrid</b> is the usual answer:</p><ol><li>Normal accounts: fan-out on write.</li><li>Accounts above a limit, say 100,000 followers: no fan-out. Store the post once.</li><li>When Ana opens her feed, take her ready list and merge in the latest posts of the few stars she follows. These are in a cache, because everybody wants them.</li></ol><p><b>Keep it small.</b> Store ids and not whole posts. 800 ids of 8 bytes are 6.4 KB per user, so 100 million active users need about 640 GB before overhead. Skip users who have been away for months, and build their list when they come back.</p><p>Deleting is simple if the list holds only ids: the post is missing when you load it, so you leave it out.</p>`,
  use: [`On write: feeds, inboxes and notifications, when reads are much more frequent and most authors have few followers.`, `On read: accounts with huge audiences, and users who rarely come back.`, `A queue in between, so that the author does not wait for the delivery. See [[message-queues]].`],
  avoid: [`Doing the fan-out inside the web request. The post should be saved, and the rest happens in the background.`, `Copying the full text to every list. An edit would need millions of updates.`, `A hybrid on day one. With 10,000 users, a good SQL query and an index are enough.`],
  confuse: [
    { m: `Fan-out on write is always faster.`, fix: `It is faster to <em>read</em>. In total it may do far more work, because many of the prepared lists are never opened.` },
    { m: `Fan-out exists only in social networks.`, fix: `A price change that updates 50 caches, and an event that 6 services read, have the same question in them.` }
  ],
  senior: [
    { say: `What is the fan-out factor?`, mean: `How many writes does one action cause, on average and in the worst case? The worst case breaks the system.` },
    { say: `That is the celebrity problem.`, mean: `A few accounts are so large that the normal path fails for them. They need a path of their own.` }
  ],
  work: `Look for a place where one action notifies many: an announcement, a price change, a comment on a shared document. Find out whether the list of receivers is worked out when it happens or when somebody looks, and what the largest case in production is. A simple <code>GROUP BY</code> with <code>MAX</code> will tell you.`,
  check: [
    { q: `A user with 5,000 followers posts. How many writes does each method need?`, a: `On write: 5,000 list updates plus the post. On read: 1.` },
    { q: `Why store ids and not full posts in the lists?`, a: `Less memory, and edits or deletions happen in one place.` }
  ],
  sources: [
    { t: 'High Scalability: How Twitter handled timelines (2013)', u: 'https://highscalability.com/the-architecture-twitter-uses-to-deal-with-150m-active-users/' },
    { t: 'InfoQ: Timelines at scale (talk)', u: 'https://www.infoq.com/presentations/Twitter-Timeline-Scalability/' },
    { t: 'Hello Interview: Design a news feed', u: 'https://www.hellointerview.com/learn/system-design/problem-breakdowns/fb-news-feed' }
  ]
});

SD.c({
  id: 'inverted-index',
  short: `A list of all words, each with the documents that contain it. It is how search engines find text quickly, the same way the index at the back of a book does.`,
  picture: `The word list at the end of a textbook: "osmosis: 12, 45, 210". You do not read the book to find osmosis. Somebody has already read it once for you and turned it around: from "page to words" into "word to pages".`,
  why: `<code>WHERE text LIKE '%running shoes%'</code> must open every row and read every letter, because a normal index is sorted from the first letter on. With 10 million products, that takes many seconds. It also misses "shoes for running", and it cannot tell which result is the best.`,
  how: `<p>Three products:</p><ul><li>1: "Red running shoes"</li><li>2: "Red winter coat"</li><li>3: "Shoes for trail running"</li></ul><p><b>Step 1: analyse.</b> Cut the text into words, make them lower case, and reduce them to a stem: <code>running</code> becomes <code>run</code> and <code>shoes</code> becomes <code>shoe</code>. Very common words may be dropped. The rules are simple, so "runner" may stay a separate word.</p><p><b>Step 2: turn it around.</b></p><table><thead><tr><th>Word</th><th>Documents</th></tr></thead><tbody><tr><td>red</td><td>1, 2</td></tr><tr><td>run</td><td>1, 3</td></tr><tr><td>shoe</td><td>1, 3</td></tr><tr><td>coat</td><td>2</td></tr></tbody></table><p><b>Step 3: search.</b> "Red shoe" becomes <code>red</code> and <code>shoe</code>. Take the lists 1, 2 and 1, 3. Both are sorted, so you can walk through them side by side and find what they share: document 1. No product text was read.</p><p><b>Step 4: rank.</b> A common formula is BM25. A word counts more if it is rare in the whole collection, and more if it appears often in this document, though the tenth time adds little. Short texts get a small bonus.</p><p><b>Updates</b> are the expensive side, since one new product changes many lists. Engines such as Elasticsearch write new documents into small files that never change, and merge the files later, much like an LSM tree in [[storage-engines]]. A new document becomes searchable only after a short delay, by default about one second.</p><p>The search query must go through the <b>same</b> analysis as the documents. If one side makes a stem and the other does not, you get no results and no error.</p>`,
  code: `-- PostgreSQL has this built in. Try it before adding a search server
ALTER TABLE products ADD COLUMN tsv tsvector
  GENERATED ALWAYS AS (to_tsvector('english', title)) STORED;
CREATE INDEX products_tsv ON products USING gin (tsv);

SELECT id, title FROM products
 WHERE tsv @@ plainto_tsquery('english', 'red shoe');`,
  use: [`Searching in titles, descriptions, messages, documents or logs.`, `Filters with many tags that can be combined freely.`, `PostgreSQL's own text search for small and medium needs, and Elasticsearch or OpenSearch when you need ranking control, typo tolerance or large volume.`],
  avoid: [`Looking up an exact id or email. A normal [[indexing|index]] is better.`, `Using the search engine as the source of truth. Keep the data in your database and make sure that you can build the index again.`, `Reading a document from the index right after saving it. It may not be visible yet.`],
  confuse: [
    { m: `Elasticsearch is a faster database.`, fix: `It is a copy of your data, arranged for search. It has no transactions over several documents, and it can lag behind. Feed it through [[outbox|an outbox]].` },
    { m: `A search index understands meaning.`, fix: `It compares words. "Sneakers" does not find "running shoes" unless you add synonyms, or a second kind of search that compares meaning (vectors).` }
  ],
  senior: [
    { say: `How do we reindex?`, mean: `When the rules change, every document must be processed again. Build a new index next to the old one and then switch over.` },
    { say: `Which analyser is on that field?`, mean: `The search gives strange results, and I suspect that the words were cut or changed in a way we did not expect.` }
  ],
  work: `Search your code for <code>LIKE '%</code> and <code>ILIKE '%</code>. Take one, run <code>EXPLAIN</code> on it, and look at the number of rows it reads. Then try the PostgreSQL example above, or your database's own full-text feature, on a copy of the table and compare both the time and the results.`,
  check: [
    { q: `Why can LIKE '%shoe%' not use a normal index?`, a: `The index is sorted by the beginning of the text, and the beginning is unknown.` },
    { q: `Which word says more in a search for "the osmosis": "the" or "osmosis"?`, a: `"Osmosis", because it is rare. Ranking formulas give rare words more weight.` }
  ],
  sources: [
    { t: 'Elastic: Elasticsearch from the bottom up', u: 'https://www.elastic.co/blog/found-elasticsearch-from-the-bottom-up' },
    { t: 'Elastic: Practical BM25, part 2', u: 'https://www.elastic.co/blog/practical-bm25-part-2-the-bm25-algorithm-and-its-variables' },
    { t: 'PostgreSQL: Full-text search introduction', u: 'https://www.postgresql.org/docs/current/textsearch-intro.html' },
    { t: 'PostgreSQL: GIN indexes', u: 'https://www.postgresql.org/docs/current/gin.html' }
  ]
});
