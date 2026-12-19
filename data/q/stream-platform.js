SD.q({
  id: 'stream-platform',
  story: `Think of the logbook on a ship. Everything that happens gets one line, in order, with a number. Nobody rubs anything out. The captain reads it every hour, the engineer once a day, and an investigator may read last month's pages a year later. Each reader uses a bookmark, and one reader's bookmark does not disturb the others. An event streaming platform is this logbook, cut into many volumes so that many people can write and read at once, with copies on other ships in case one sinks.`,
  core: `A log is the simplest data structure there is: you only add at the end. The difficulty is keeping that simplicity at <b>half a million events a second</b>. You have to split the log without losing the order people need, copy it without losing confirmed events when machines die, and let hundreds of readers share the work while they come and go.`,
  clarify: [
    { q: `Why do we need a log and not a normal queue?`, a: `Billing, search, fraud and analytics all need the same events, and sometimes need old ones again.`, why: `A queue deletes a message when it is done. Here events stay, and each reader has its own position. If only one service needed them, a [[q:message-queue|queue]] would be easier.` },
    { q: `Which events must stay in order?`, a: `Events about the same customer or the same order. Nothing more.`, why: `Order inside a part of the log is free. One order over everything would force all events through one machine.` },
    { q: `How long do we keep events?`, a: `Seven days. Some topics for ever, but only the newest value per key.`, why: `At this volume, the number of days decides how many disks we buy. "For ever, newest per key" is a different way of cleaning, called compaction.` },
    { q: `May confirmed events be lost?`, a: `No, not if one machine dies. If a whole building burns down, we accept a small risk.`, why: `It leads to three copies, and to producers that wait for the copies.` },
    { q: `May a reader see an event twice?`, a: `Yes, after a failure. Readers must cope with it.`, why: `Like every system of this kind, we deliver at least once by default. See [[delivery-semantics]]. Exactly once is possible in a limited area, and we will be honest about the limit.` },
    { q: `How fresh must the data be for readers?`, a: `Within a second is fine. Usually it is a few milliseconds.`, why: `It allows us to collect events for some milliseconds and send them together, and this is the main reason why the system is fast.` }
  ],
  fr: [`Producers add events to a named topic, optionally with a key.`, `Events with the same key are read in the order they were written.`, `Several groups of readers read the same topic without disturbing each other.`, `Within a group, the readers share the work.`, `A reader can go back to an older position.`, `Delete events after some days, or keep only the newest one per key.`],
  out: [`Changing or deleting a single event`, `Searching events by content`, `Delaying one message or giving it priority (see [[q:message-queue|queues]])`, `Calculating on the stream, such as sums per minute (see [[batch-stream]])`],
  nfr: [
    { k: 'Throughput', v: '500,000 events a second on average, twice that at peak', why: 'One machine cannot take this, so everything must be able to spread out.' },
    { k: 'Durability', v: 'A confirmed event survives the loss of any one machine', why: 'Readers such as billing cannot ask the user to click again.' },
    { k: 'Delay', v: 'Under 50 ms from producer to reader for 99%', why: 'Fast enough for fraud checks and live screens.' },
    { k: 'Availability for writes', v: '99.95%', why: 'If the log does not accept events, every producer must store them itself or lose them.' },
    { k: 'Recovery', v: 'Under 10 seconds to a new leader', why: 'Producers keep events in memory while they try again, and that memory is limited.' }
  ],
  est: {
    inputs: [
      { k: 'rate', l: 'Events per second, average', v: 500000, min: 100, max: 1e8 },
      { k: 'size', l: 'Bytes per event', v: 1000, min: 50, max: 100000, u: 'B' },
      { k: 'days', l: 'Days kept', v: 7, min: 1, max: 365 },
      { k: 'copies', l: 'Copies of each event', v: 3, min: 1, max: 5 },
      { k: 'groups', l: 'Groups that read everything', v: 5, min: 1, max: 50 },
      { k: 'cons', l: 'Events per second one reader can process', v: 5000, min: 10, max: 200000 }
    ],
    rows: [
      { l: 'Incoming data per second', f: v => v.rate * v.size, u: 'B', n: 'Before copies.' },
      { l: 'Written to disks per second', f: v => v.rate * v.size * v.copies, u: 'B', n: 'All of it is added at the end of files, which disks do very well.' },
      { l: 'Outgoing data per second', f: v => v.rate * v.size * (v.groups + v.copies - 1), u: 'B', n: 'Each group reads everything once, and the copies also read from the leader.' },
      { l: 'Disk space', f: v => v.rate * v.size * 86400 * v.days * v.copies, u: 'B', n: 'A day has 86,400 seconds.' },
      { l: 'Machines needed for the disks', f: v => Math.ceil(v.rate * v.size * 86400 * v.days * v.copies / 2e13), n: 'With 20 TB of usable disk each.' },
      { l: 'Partitions needed at peak', f: v => Math.ceil(v.rate * 2 / v.cons), n: 'In one group, only one reader works on a partition. To use more readers, you need more partitions.' }
    ],
    so: `At the default numbers, 500 MB arrive each second and 3.5 GB leave. Seven days need about 900 TB, which means 46 machines, <b>almost only to hold old data</b>. If events older than one day move to cheap [[blob-storage|object storage]], the disks of 7 machines would be enough, and then network and safety decide: I would take about 10. And note the 200 partitions: they come from the speed of the <em>readers</em>, not from the speed of the log.`
  },
  api: [
    { sig: `send(topic="orders", key="order-88", value, acks="all")\n-> { partition: 12, offset: 90133 }`, d: `Adds an event. The key decides the partition. The answer comes when all copies that are up to date have it. The <b>offset</b> is the line number.` },
    { sig: `subscribe(topic="orders", group="billing")\npoll(maxWait=500ms)\n-> [ { partition: 12, offset: 90133, key, value }, ... ]`, d: `A reader joins a group and gets some of the partitions. It <em>asks</em> for events, so a slow reader is never flooded.` },
    { sig: `commit(group="billing", partition=12, offset=90134)`, d: `Saves the bookmark: "the next one I need is 90134". After a crash, another reader continues from here.` },
    { sig: `seek(partition=12, time="2027-03-01T00:00Z")`, d: `Moves the bookmark. This is how you calculate last week again after fixing a bug.` }
  ],
  data: [
    { t: 'partition', store: 'A folder of files, on three machines', cols: [['segment file', 'about 1 GB', 'Events, one after the other'], ['offset index', 'small file', 'For every few kilobytes: offset -> place in the file'], ['time index', 'small file', 'Time -> offset']], why: `Only the newest file is written. Old files never change, so deleting old events means deleting a whole file, which takes no time.` },
    { t: 'event', store: 'Inside a segment', cols: [['offset', 'number', 'Position in this partition'], ['key', 'bytes, optional'], ['value', 'bytes'], ['timestamp', 'milliseconds'], ['producer_id, sequence', 'numbers', 'To notice repeated sends']], why: `Events are stored in compressed batches, exactly as the producer sent them. Nobody has to unpack them on the way.` },
    { t: 'consumer offsets', store: 'An internal topic, keeping the newest value per key', cols: [['group, topic, partition', 'key'], ['offset', 'number']], why: `Bookmarks are events too. The platform uses its own log to store them, and gets copies and failover for free.` },
    { t: 'cluster metadata', store: 'A small log on 3 controllers', cols: [['partition', 'topic and number'], ['leader', 'machine'], ['copies', 'list of machines'], ['in_sync', 'list of machines', 'Who is up to date'], ['epoch', 'number', 'Goes up with each new leader']], why: `Everybody must agree on who the leader is, so this part uses [[consensus]]. It is tiny, and the events themselves do not go through it.` }
  ],
  evolve: [
    { n: 'One file on one machine', how: `Producers add lines at the end. Readers remember how far they have read. Adding at the end is so fast that one machine handles hundreds of megabytes a second.`, breaks: `One machine is too small for our volume, and when it dies, everything stops and may be lost.` },
    { n: 'Split the topic into partitions', how: `200 logs in place of one, spread over the machines. <code>hash(key) % 200</code> picks the log, so all events of one order are in the same one, in order.`, breaks: `Each partition still has only one copy. With 10 machines, one will fail every few months, and takes its partitions with it.` },
    { n: 'Three copies with a leader', how: `One machine leads each partition and takes all writes. Two followers read from it. An event counts as safe only when all up-to-date copies have it.`, breaks: `Who decides on the new leader when one dies? If two machines both believe they are the leader, there are two different histories.` },
    { n: 'A small group of controllers', how: `Three controllers keep the list of leaders in their own replicated log and must agree by majority. This is called KRaft in Kafka. Each leader has a number, its epoch, and the orders of an old leader are refused.`, breaks: `The log is now safe. But one reader cannot process 500,000 events a second.` },
    { n: 'Groups of readers', how: `Readers join a group, and the partitions are shared among them. When one leaves, its partitions go to the others. Each group has its own bookmarks.`, breaks: `Good for a very large size. What remains is the cost of old data, which you move to object storage, and the skill to run it all.` }
  ],
  diagram: {
    nodes: [
      { id: 'prod', l: 'Producers', kind: 'service', c: 0, r: 1.5, d: `Services that write events. They hash the key, collect events for some milliseconds, and send them as one compressed batch to the right leader.`, x: `Events still in its memory are lost. If that matters, write them to an [[outbox]] table first.` },
      { id: 'ctrl', l: 'Controllers\n(3, one active)', kind: 'db', c: 0.5, r: 0, d: `Keep the list of all partitions, leaders and up-to-date copies. Three machines agree by majority, using the Raft method.`, x: `One of three may die. If two die, reading and writing continue for now, but no new leader can be chosen.` },
      { id: 'b1', l: 'Broker 1\nleads partition 0', kind: 'queue', c: 2, r: 0, d: `Takes all writes for partition 0 and copies partitions led by others. Every broker leads some and follows some, so the load is spread.`, x: `The controller picks an up-to-date follower, within seconds. Producers ask who the new leader is and send again.` },
      { id: 'b2', l: 'Broker 2\nleads partition 1', kind: 'queue', c: 2, r: 1.5, d: `Leads partition 1, and is also the coordinator for the billing group: it knows which readers are alive and stores their bookmarks.`, x: `Another broker becomes leader and coordinator. The bookmarks are in a copied topic, so nothing is lost.` },
      { id: 'b3', l: 'Broker 3\nleads partition 2', kind: 'queue', c: 2, r: 3, d: `Leads partition 2 and follows partitions 0 and 1. We draw three brokers, the real cluster has about 10.`, x: `Same as the others. Events now have two copies, and the cluster should get a replacement soon.` },
      { id: 'obj', l: 'Object storage\n(old events)', kind: 'blob', c: 2, r: 4, d: `Finished files older than one day are moved here. It costs much less than disks with three copies.`, x: `New events are not affected. Only readers that go far back have to wait.` },
      { id: 'a1', l: 'Billing reader 1', kind: 'worker', c: 3, r: 0, d: `One member of the group "billing". It owns partition 0. Nobody else in this group reads it.`, x: `After some seconds without a sign of life, partition 0 goes to reader 2, which continues from the last bookmark.` },
      { id: 'a2', l: 'Billing reader 2', kind: 'worker', c: 3, r: 1.5, d: `The second member. It owns partitions 1 and 2. A third member would take one of them.`, x: `Reader 1 takes over its partitions. The last few events are processed again.` },
      { id: 'an', l: 'Analytics group', kind: 'worker', c: 3, r: 3, d: `A different group with its own bookmarks. It reads the same events, perhaps an hour later.`, x: `Billing does not notice. Analytics continues later, if it is back before the events are deleted.` },
      { id: 'db', l: 'Billing\ndatabase', kind: 'db', c: 4, r: 0.75, d: `Holds the results, together with the last offset processed for each partition.`, x: `The readers stop and wait. Events stay in the log for days, so there is plenty of time.` }
    ],
    edges: [['prod', 'b1', 'key A'], ['prod', 'b2', 'key B'], ['prod', 'b3', 'key C'], ['ctrl', 'b1', 'who leads', 1], ['b1', 'b2', 'copy', 1], ['b2', 'b3', 'copy', 1], ['b1', 'a1', 'poll'], ['b2', 'a2', 'poll, commit'], ['b3', 'a2', 'poll'], ['b3', 'an', 'poll'], ['b3', 'obj', 'old files', 1], ['a1', 'db', 'result'], ['a2', 'db', 'result']],
    flows: [
      { n: 'Write an event safely', steps: [['prod', 'b2', 'The key "order-88" hashes to partition 1. The producer sends a batch to its leader, broker 2.'], ['b2', 'b1', 'Broker 2 adds it to its log. Broker 1 asks for new events and copies it.'], ['b2', 'b3', 'Broker 3 copies it too. Now all up-to-date copies have the event.'], ['prod', 'b2', 'Broker 2 confirms: partition 1, offset 90133. Only now may readers see the event.']] },
      { n: 'Read and process', steps: [['b2', 'a2', 'Reader 2 asks for events after offset 90133 and gets a batch of 500.'], ['a2', 'db', 'It saves the results and the new offset in one database transaction.'], ['b2', 'a2', 'It also commits the bookmark to the broker, so that monitoring can see how far it is.'], ['b3', 'an', 'Meanwhile the analytics group reads old events at its own speed. Billing does not notice.']] },
      { n: 'A leader dies', steps: [['ctrl', 'b1', 'Broker 1 stops sending signs of life. The controllers notice after some seconds.'], ['b1', 'b2', 'Broker 2 was up to date for partition 0, so it becomes the leader, with a higher epoch.'], ['prod', 'b2', 'Producers get an error, ask for the new leader and send the unconfirmed batch again. Sequence numbers remove repeats.'], ['ctrl', 'b1', 'Broker 1 returns. It learns that its epoch is old, cuts off events that were never confirmed, and follows.']] },
      { n: 'A reader joins or leaves', steps: [['b1', 'a1', 'Billing reader 1 crashes and stops sending heartbeats.'], ['b2', 'a2', 'The coordinator on broker 2 gives partition 0 to reader 2.'], ['b2', 'a2', 'Reader 2 loads the last bookmark of partition 0 and continues there.'], ['a2', 'db', 'A few events come a second time. The stored offset shows that they are done, so they are skipped.']] }
    ]
  },
  deep: [
    { t: 'Why a log on disk can be this fast', h: `<p>"It writes everything to disk" sounds slow. Disks are slow when they jump around. Adding to the end of a file is a different world, many times faster.</p><p>Four more ideas do the rest:</p><ul><li><b>Batches.</b> A producer waits, say, 5 ms, and sends 200 events together. One network trip, one write, and compression works much better on 200 similar events than on one.</li><li><b>The operating system's memory.</b> A write goes into the page cache, memory that the system uses for files, and reaches the disk a little later. Readers who are up to date read from that memory. The disk is hardly read at all.</li><li><b>No unpacking.</b> The broker stores the batch exactly as it arrived and sends it on as it is. Linux can even move it from memory to the network directly, without passing through the program. This trick is lost when the connection is encrypted.</li><li><b>No bookkeeping per message.</b> The broker does not record who has read what. One number per group and partition is enough.</li></ul><p>To find offset 90,133, the broker picks the file by its name, which is its first offset. A small index gives a nearby place, and it reads forward from there. See [[storage-engines]].</p><p>Notice the risk in the second point. An event is confirmed when several machines have it in <em>memory</em>, not on disk. If one machine loses power, the others have it. If all three lose power in the same second, confirmed events can be lost. So put the copies in different buildings.</p>` },
    { t: 'What "acks=all" really means', h: `<p>The leader keeps a list of followers that are up to date, the <b>in-sync replicas</b> or ISR. A follower that falls behind for more than about 30 seconds is removed from the list, and comes back when it has caught up.</p><p>With <code>acks=all</code>, the leader confirms when <b>all copies on that list</b> have the event. Not all three. Not a majority. All on the list. Here is the trap:</p><ol><li>Two followers have problems and leave the list. The list is now only the leader.</li><li>"All" is one machine. The leader confirms.</li><li>The leader's disk dies. The confirmed event is gone.</li></ol><p>So you also set <code>min.insync.replicas=2</code>. If fewer than two are on the list, the leader refuses the write with an error. The producer waits and tries again. Three copies, a minimum of two, and <code>acks=all</code> is the usual safe setting.</p><p>Why not a majority, as in [[consensus|Raft]]? With a majority, surviving 2 failures takes 5 copies. With an ISR, it takes 3. At 500 MB a second, two fewer copies is a lot of money. The price is that the slowest copy on the list decides the speed.</p><p>And if no up-to-date copy is alive? Either you wait, or you allow an old copy to lead and lose events. By default Kafka waits.</p>`, code: `# topic
replication.factor=3
min.insync.replicas=2                  # fewer than 2 in sync: refuse writes
unclean.leader.election.enable=false   # never let an old copy lead

# producer
acks=all
enable.idempotence=true                # a repeated send is stored only once` },
    { t: 'Choosing keys and the number of partitions', h: `<p>The key does two jobs at once. It decides which events stay in order, and how evenly the work is spread. These goals can fight.</p><p>With the key "country", all events from India land in one partition. One reader drowns while the others sleep. With no key, the work is spread perfectly, and "order cancelled" may be read before "order created". With the key "order id", both are fine, because there are millions of orders and none is large. See [[sharding]].</p><p>One large customer can still overload a partition. Then use the key "customer id plus order id", if order per customer is not needed.</p><p><b>How many partitions?</b> At least as many as the readers you want in the largest group. Our estimate says 200. Take some more, because changing the number later hurts: <code>hash(key) % 200</code> and <code>% 250</code> give different answers. After the change, new events for an order go to another partition than the old ones, and their order is lost. If you keep a running state per key, it is suddenly in the wrong place.</p><p>But do not take 10,000 to be safe. Each partition means open files, memory, and one more leader to move when a machine dies.</p>` },
    { t: 'Rebalancing: when readers come and go', h: `<p>Each partition belongs to exactly one reader in a group. When a reader joins, leaves or goes silent, the partitions must be shared out again. This is a <b>rebalance</b>.</p><p>In the old way, everyone stopped, gave back all partitions, and waited for a new plan. In a group of 100 readers, one restart stopped all 100 for some seconds. During a deployment, when each one restarts in turn, that happens 100 times.</p><p>Since version 4.0, Kafka has a new protocol ready for production. The broker makes the plan, and only the partitions that actually move are paused. At the time of writing you have to switch it on in the reader with <code>group.protocol=consumer</code>.</p><p>The classic accident goes like this:</p><ol><li>A reader takes 500 events, and each needs 1 second because a database is slow.</li><li>After 5 minutes without asking for more, it counts as dead.</li><li>Its partition goes to another reader, which takes the same 500 events and is just as slow.</li></ol><p>The group is always busy and never moves forward. The fix: take fewer events at a time, or give the slow work to a [[q:message-queue|queue]].</p><p>And note that the first reader is <em>still working</em>. For a moment, two readers handle the same events. Only a check in the database protects you.</p>` },
    { t: '"Exactly once", and where it ends', h: `<p>Three separate problems hide behind this phrase.</p><ol><li><b>The producer sends twice.</b> The confirmation got lost, so it sends again. Solved: each producer has an id and numbers its batches, and the leader drops a number that it already has.</li><li><b>Read, calculate, write back to the log.</b> Solved with transactions: the results and the new bookmark become visible together or not at all. Readers must be set to ignore events from unfinished transactions.</li><li><b>Everything outside.</b> Your reader sends an email or charges a card, then crashes before saving the bookmark. The next reader does it again. <b>The platform cannot solve this</b>, because it does not control the email server.</li></ol><p>So "Kafka is exactly once" is true from Kafka to Kafka. The official documentation says the same: other systems have to cooperate.</p><p>For your own database, there is a simple and solid way. Save the result and the offset in the same transaction. After a restart, the reader asks the <em>database</em> where to continue. The check on the old offset also stops a frozen reader that wakes up too late.</p>`, code: `BEGIN;
UPDATE reader_position
   SET next_offset = 90634
 WHERE topic = 'orders' AND part = 1
   AND next_offset = 90134;       -- exactly where this batch starts
-- 0 rows changed: someone else did this batch. ROLLBACK and stop.
UPDATE invoices SET total = total + 120 WHERE customer = 42;
COMMIT;` },
    { t: 'Deleting old events, and compaction', h: `<p>There are two ways of cleaning, chosen per topic.</p><p><b>By age.</b> Delete files that are older than seven days. Simple and cheap. But a reader that is down for eight days finds that its next event no longer exists. It jumps to the oldest one still there, and a day of data is missing without any crash. Alert when a group falls more than a day behind.</p><p><b>By key, called compaction.</b> Keep at least the newest event for each key, and remove older ones in the background. The topic "customer address" then holds one line per customer, however many times they moved. A new service can read it from the start and build its own complete table. You get a copy of a database through a log. See [[streams]].</p><p>Details that surprise people:</p><ul><li>Offsets do not change. After cleaning there are gaps in the numbers, and that is fine.</li><li>To delete a key, send an event with that key and an empty value. This marker stays for a while, 24 hours by default, so that readers can see it, and then goes too. A reader that is further behind may miss it and keep the deleted customer.</li><li>For privacy laws this matters. "Delete my data" is not immediate in a log. Many teams encrypt personal data per customer and delete the key instead.</li></ul>` }
  ],
  decisions: [
    { q: `When is a write confirmed?`, options: [{ n: 'acks=1, the leader has it', good: 'Faster by some milliseconds.', bad: 'A crash of the leader loses confirmed events.' }, { n: 'acks=all with a minimum of 2', good: 'Survives the loss of one machine.', bad: 'Slower, and writes stop if only one copy is left.' }], pick: 1, why: `Billing reads this log. Events that disappear silently are the worst kind of error, because nobody notices for weeks.`, flip: `For click tracking or measurements, where losing a few does not matter, acks=1 is a fair choice.` },
    { q: `How do the copies agree?`, options: [{ n: 'Leader plus in-sync list', good: '3 copies survive 2 failures, if both followers were in sync.', bad: 'Needs an outside group to pick leaders. The slowest copy sets the speed.' }, { n: 'Majority for each partition (Raft)', good: 'No outside help. One slow copy does not matter.', bad: '5 copies are needed to survive 2 failures.' }], pick: 0, why: `The volume is huge, so each additional copy is expensive. The small list of leaders does use a majority, because there it costs nothing.`, flip: `With small data and a wish for simple, independent parts, use Raft everywhere. Quorum queues and some other streaming products do.` },
    { q: `How do readers get events?`, options: [{ n: 'They ask (pull)', good: 'Each reads at its own speed and can go back.', bad: 'Without new events they would ask in vain, so they need a waiting request.' }, { n: 'The broker sends (push)', good: 'A little less delay.', bad: 'The broker must know how fast each reader is.' }], pick: 0, why: `Our readers are very different: fraud needs milliseconds and analytics reads a whole day at once. Pull fits both.`, flip: `If you hand out single jobs to workers who are often idle, pushing from a queue is better.` },
    { q: `Where do old events live?`, options: [{ n: 'On the brokers', good: 'Simple and fast to read.', bad: '46 machines, mostly to store old data.' }, { n: 'Newest day on brokers, the rest in object storage', good: 'Much cheaper. New machines are filled quickly.', bad: 'Reading old events is slower, and there is one more system.' }], pick: 1, why: `Nearly all reads are for events of the last minutes. Paying for three fast copies of last Tuesday makes no sense.`, flip: `If you keep only one or two days, stay with local disks.` }
  ],
  failures: [
    { if: `A broker dies.`, then: `For each partition that it led, an up-to-date follower takes over within seconds. Nothing confirmed is lost. The remaining machines carry more load, so never run them above about 60%.` },
    { if: `A follower is so slow that it leaves the in-sync list, and then a second one does too.`, then: `With a minimum of two, writes to these partitions are refused. Producers hold events in memory, then fail. It is uncomfortable, and it is right: the other choice is confirming events that exist only once. Alert as soon as <em>one</em> copy is missing.` },
    { if: `One event in a partition makes the reader crash.`, then: `The reader restarts, reads the same event and crashes again. All events behind it wait. After a few attempts, write it to a separate "failed" topic, move on and alert someone. Think first whether skipping breaks the order for that key.` },
    { if: `The analytics group is down for eight days, and events are kept for seven.`, then: `The first day is gone. The reader starts at the oldest event that still exists, without an error. Watch the delay of each group, called <b>lag</b>, in hours and not only in number of events.` },
    { if: `Two of the three controllers are lost.`, then: `Brokers continue with the leaders they know. But nothing can change: no new leader, no new topic. The next broker failure then hurts for real. Bring back a majority first.` },
    { if: `A team doubles the number of partitions on a Friday evening.`, then: `Keys now map to other partitions. "Order cancelled" in the new one may be read before "order created" in the old one. Create a new topic with more partitions, and move producers and readers in a planned way.` }
  ],
  mistakes: [
    { m: `Choosing Kafka for 50 jobs a minute.`, fix: `A table or a simple queue does this with far less to run. Kafka pays off with large volume, many readers, or a need to read again.` },
    { m: `Saying "Kafka keeps messages in order".`, fix: `Only inside one partition. Say which key you use and why that order is enough.` },
    { m: `Setting <code>acks=all</code> and feeling safe.`, fix: `Without <code>min.insync.replicas=2</code>, "all" can mean one machine.` },
    { m: `Starting 50 readers for 10 partitions.`, fix: `40 of them do nothing. A partition goes to only one reader in a group.` },
    { m: `Saving the bookmark before the work is done.`, fix: `After a crash, those events are skipped for ever. Save it after the work, or together with the result.` },
    { m: `Promising exactly once for emails and card payments.`, fix: `The promise ends at the edge of the platform. Use an idempotency key on the other side.` }
  ],
  lld: {
    zoom: `We open one <b>Broker</b>, and inside it the object that leads one partition. Writing bytes to a file is the easy part, so it stays behind a <code>PartitionLog</code> interface. The hard part is the promise behind <code>acks=all</code>: track which followers are in sync, move the high watermark only when every in-sync copy has an event, refuse writes when too few copies are left, and drop a producer's repeated batch. The network layer, the controllers and the segment files stay outside.`,
    flow: [
      `A request thread calls <code>PartitionLeader.append(batch)</code>. If the producer's sequence number shows this is a resend of its last batch, the leader returns the offset it already gave, once that batch is safe.`,
      `If fewer than <code>minInsync</code> brokers are in the in-sync list (ISR), the write is refused with <code>NotEnoughReplicasException</code>. Otherwise the batch goes to <code>PartitionLog.append</code>, which returns the first offset.`,
      `The leader remembers the producer's last sequence in <code>ProducerState</code>, and parks a <code>Pending</code> entry with a future. The request thread is free again; the producer's answer waits in that future.`,
      `Each follower keeps calling <code>onFollowerFetch(id, fetchOffset)</code>. The offset it asks for tells the leader that it already has everything before it. A follower that has caught up joins the ISR again.`,
      `<code>advance()</code> sets the high watermark to the smallest end offset among the ISR. Readers see only events below it. Every pending batch that now lies below the watermark is complete, and its future gets the offset.`,
      `A timer calls <code>checkLaggards()</code>. A follower that has not caught up for 30 seconds leaves the ISR, so the leader stops waiting for it. The watermark may then move, and pending writes finish, or fail if too few copies are left.`
    ],
    classes: [
      { n: 'PartitionLeader', kind: 'class', role: `The rules of one partition on its leader: who is in sync, what is committed, which batches are repeats.`, has: ['int me', 'PartitionLog log', 'int minInsync', 'long maxLagMs', 'Clock clock', 'Map<Integer, ReplicaState> followers', 'Set<Integer> isr', 'Map<Long, ProducerState> producers', 'PriorityQueue<Pending> pending', 'long highWatermark'], does: ['CompletableFuture<Long> append(Batch b)', 'long onFollowerFetch(int id, long fetchOffset)', 'void checkLaggards()'] },
      { n: 'Batch', kind: 'record', role: `What a producer sends: many compressed events, stored exactly as they arrive. The id and sequence let the leader spot a resend.`, has: ['long producerId', 'int firstSeq', 'int count', 'ByteBuffer records'], does: ['int lastSeq()'] },
      { n: 'PartitionLog', kind: 'interface', role: `The segment files on disk. Appends to the active segment, through the page cache.`, does: ['long append(Batch b)  // returns the first offset', 'long endOffset()'] },
      { n: 'ReplicaState', kind: 'class', role: `What the leader knows about one follower: how far it has copied, and when it was last fully caught up.`, has: ['long logEndOffset', 'long caughtUpAtMs'] },
      { n: 'ProducerState', kind: 'record', role: `The last batch stored for one producer. Enough to answer a resend with the original offset.`, has: ['int lastSeq', 'long baseOffset', 'long endOffset'] },
      { n: 'Pending', kind: 'record', role: `A stored batch whose producer is still waiting for "all in-sync copies have it".`, has: ['long endOffset', 'long baseOffset', 'CompletableFuture<Long> done'] },
      { n: 'NotEnoughReplicasException', kind: 'class', is: 'RuntimeException', role: `The honest answer when "all copies" would mean too few machines. The producer waits and tries again.`, has: ['int inSync'] }
    ],
    patterns: [
      { p: 'Future as a parked request', where: 'Pending and its CompletableFuture', why: `A producer with <code>acks=all</code> must wait for followers, but a request thread must not. The future lets thousands of waiting writes cost a few objects instead of thousands of blocked threads.` },
      { p: 'Idempotent receiver', where: 'ProducerState in append', why: `Delivery from producer to broker is at least once. Checking the producer id and sequence turns a resend into the same answer, which is the <code>enable.idempotence=true</code> setting from the deep dive.` },
      { p: '[[testable-code|Dependency injection]]', where: 'PartitionLog and Clock in the constructor', why: `A test uses an in-memory log and a manual clock, so "a follower is silent for 31 seconds" takes a microsecond.` }
    ],
    code: { lang: 'Java 21', src: `public record Batch(long producerId, int firstSeq, int count, ByteBuffer records) {
  public int lastSeq() { return firstSeq + count - 1; }
}
record ProducerState(int lastSeq, long baseOffset, long endOffset) {}
record Pending(long endOffset, long baseOffset, CompletableFuture<Long> done) {}
final class ReplicaState { long logEndOffset; long caughtUpAtMs; }
public class NotEnoughReplicasException extends RuntimeException {
  public NotEnoughReplicasException(int inSync) { super("in sync: " + inSync); }
}

public final class PartitionLeader {
  private final int me;
  private final PartitionLog log;
  private final int minInsync;                          // 2
  private final long maxLagMs;                          // 30 seconds
  private final Clock clock;
  private final Map<Integer, ReplicaState> followers = new HashMap<>();
  private final Set<Integer> isr = new HashSet<>();     // includes the leader
  private final Map<Long, ProducerState> producers = new HashMap<>();
  private final PriorityQueue<Pending> pending = new PriorityQueue<>(Comparator.comparingLong(Pending::endOffset));
  private long highWatermark;                           // readers see only offsets below this

  public PartitionLeader(int me, List<Integer> followerIds, PartitionLog log, int minInsync, long maxLagMs, Clock clock) {
    this.me = me; this.log = log; this.minInsync = minInsync; this.maxLagMs = maxLagMs; this.clock = clock;
    isr.add(me);
    for (int f : followerIds) {
      ReplicaState r = new ReplicaState();
      r.caughtUpAtMs = clock.millis();                  // give each follower a fair start
      followers.put(f, r); isr.add(f);
    }
    highWatermark = log.endOffset();
  }

  public synchronized CompletableFuture<Long> append(Batch b) {     // acks=all
    ProducerState p = producers.get(b.producerId());
    if (p != null && b.lastSeq() == p.lastSeq()) return whenCommitted(p.baseOffset(), p.endOffset()); // a resend
    if (p != null && b.firstSeq() != p.lastSeq() + 1)
      return CompletableFuture.failedFuture(new IllegalStateException("OUT_OF_ORDER_SEQUENCE"));
    if (isr.size() < minInsync)                         // "all" would be too few machines
      return CompletableFuture.failedFuture(new NotEnoughReplicasException(isr.size()));
    long base = log.append(b);                          // page cache; followers make it safe
    long end = base + b.count();
    producers.put(b.producerId(), new ProducerState(b.lastSeq(), base, end));
    return whenCommitted(base, end);
  }

  public long onFollowerFetch(int id, long fetchOffset) {
    List<Pending> ready;
    int inSync;
    long hw;
    synchronized (this) {
      ReplicaState r = followers.get(id);
      r.logEndOffset = fetchOffset;                     // it has everything before this offset
      if (fetchOffset >= log.endOffset()) r.caughtUpAtMs = clock.millis();
      if (fetchOffset >= highWatermark) isr.add(id);    // caught up: back in the list
      ready = advance(); inSync = isr.size(); hw = highWatermark;
    }
    finish(ready, inSync);                              // outside the lock: callbacks may be slow
    return hw;                                          // the follower learns what is committed
  }

  public void checkLaggards() {                         // every few seconds, from a timer
    List<Pending> ready;
    int inSync;
    synchronized (this) {
      long now = clock.millis();
      for (Map.Entry<Integer, ReplicaState> e : followers.entrySet())
        if (now - e.getValue().caughtUpAtMs > maxLagMs) isr.remove(e.getKey()); // stop waiting for it
      ready = advance(); inSync = isr.size();
    }
    finish(ready, inSync);
  }

  private CompletableFuture<Long> whenCommitted(long base, long end) {   // caller holds the lock
    if (end <= highWatermark) return CompletableFuture.completedFuture(base);
    CompletableFuture<Long> done = new CompletableFuture<>();
    pending.add(new Pending(end, base, done));
    return done;
  }

  private List<Pending> advance() {                     // caller holds the lock
    long hw = log.endOffset();
    for (int id : isr) if (id != me) hw = Math.min(hw, followers.get(id).logEndOffset);
    if (hw > highWatermark) highWatermark = hw;         // never moves back
    List<Pending> ready = new ArrayList<>();
    while (!pending.isEmpty() && pending.peek().endOffset() <= highWatermark) ready.add(pending.poll());
    return ready;
  }

  private void finish(List<Pending> ready, int inSync) {
    for (Pending p : ready) {
      if (inSync >= minInsync) p.done().complete(p.baseOffset());
      else p.done().completeExceptionally(new NotEnoughReplicasException(inSync)); // stored, too few copies now
    }
  }
}` },
    conc: `<p>Three kinds of thread touch one <code>PartitionLeader</code>: request threads for producers, fetch threads for followers, and a timer. They share the ISR, the follower positions, the producer table, the pending queue and the watermark. One lock, the object itself, guards all of them, because these values must change together: moving the watermark while the ISR is half updated could confirm an event that exists once.</p><p>Futures are completed <em>after</em> the lock is released. Completing a future runs the code waiting on it, such as sending the network answer, and that must not run while every other thread of this partition waits.</p><p>The lock covers one partition, and a broker leads hundreds, so threads rarely meet. Disk writes happen inside the lock but only reach the page cache, which takes microseconds. What Java cannot protect is a leader that was cut off. That is the controllers' job, with epochs. Here, its followers stop fetching, so its watermark cannot move and it can confirm nothing.</p>`,
    extend: `<p>The rules are stable, so the likely changes are in the edges. Moving old segments to object storage, from the cost decision, is a new <code>PartitionLog</code> that keeps recent segments local and the rest remote; the leader does not change. Copies across buildings, from the second twist, need no code change here at all: they are a placement decision by the controllers. That is the dependency inversion idea from [[solid]]: the leader depends on what a log can do, not where it lives.</p><p>What we left out on purpose: transactions, the five-batch window Kafka keeps per producer, and leader epochs on each fetch. Each is real, and each would hide the one idea this class must teach: an event is committed when every in-sync copy has it, and "every" must never mean one.</p>`,
    test: `<p>Unit tests use an in-memory <code>PartitionLog</code>, a manual clock and two followers. One behaviour per test: an append completes only after both followers fetch past it; with one follower silent for 31 seconds, <code>checkLaggards</code> drops it and the append completes with two copies; with both followers dropped, a new append fails with <code>NotEnoughReplicasException</code>; a resent batch returns the same offset and the log grows only once; a gap in sequence numbers is refused; a follower that catches up rejoins the ISR; the watermark never moves backwards.</p><p>A concurrency test runs 8 producer threads and 2 fetching threads for 10 seconds and checks that every completed offset is below the final watermark and no offset is given twice.</p>`
  },
  twists: [
    { q: `Now an auditor says every event must be kept for ten years, not seven days.`, a: `Go back to <b>Size</b>. 500 MB a second is about 43 TB a day before copies, so ten years is roughly 160 PB. Keeping three copies on brokers is out of the question. The decision "Where do old events live?" stops being a saving and becomes the only option: brokers keep the newest day, and everything older lives in [[blob-storage|object storage]], which keeps its own copies more cheaply. Old files should move to an even cheaper storage class after some months. A new need appears: someone must be able to find the events of one customer in 2029, so a small index by key and date is built beside the files. Partitions, leaders and reader groups stay the same.` },
    { q: `Now a confirmed event must survive the loss of a whole building, not only one machine.`, a: `Go back to <b>Ask</b>, where we accepted a small risk for a fire. Now each partition puts its three copies in three different buildings, which cloud providers call availability zones. "acks=all with a minimum of 2" then means two buildings have the event before we confirm. Each write waits for a trip between buildings, often one or two milliseconds, which still fits inside 50 ms. A new cost appears: copies now cross buildings, about 1 GB a second, and clouds charge for that traffic. Readers should read from a copy in their own building to avoid paying twice. The three controllers also go in three buildings, so a majority survives. Keys, groups and bookmarks stay the same.` },
    { q: `Now the bank wants all ledger events in one global order, not just per customer.`, a: `Go back to <b>Ask</b>: "Which events must stay in order?" had the answer "per customer, nothing more", and that answer let us use 200 partitions. One global order means one partition for the ledger topic. Then one leader takes every write, and in a group only one reader can work on it. At 5,000 events a second per reader, that is the ceiling of the whole topic, however many machines we buy. So ask the bank again what they really need. Often it is "in order per account, and a total that balances". If one order is truly required, keep it to this one topic, make each event very cheap to process, and leave all other topics split by key.` }
  ],
  pitch: `The platform is a set of logs that you can only add to. A topic is split into about 200 partitions over roughly 10 machines, and the key, for example the order id, picks the partition, so events of one order stay in order. Each partition has a leader and two followers. A write is confirmed when all in-sync copies have it, and we refuse writes if fewer than two are in sync. A small group of three controllers agrees on who leads. Readers work in groups: each partition goes to one reader, and each group has its own bookmark, so billing and analytics do not disturb each other. Delivery is at least once, so readers save the result and the offset in one transaction. The newest day stays on fast disks, older events go to object storage. I would watch two things closely: partitions with a missing copy, and readers that fall behind.`,
  asks: [
    { q: `How is this different from RabbitMQ?`, a: `In RabbitMQ the broker follows each message and deletes it when it is done. Here the broker only keeps a log, and each group remembers a position. So we can read again and have many groups. But one slow event holds up its partition, and retries are our job. Kafka has begun to offer share groups, which confirm single records more like a queue.` },
    { q: `Why did Kafka remove ZooKeeper?`, a: `It was a second distributed system to learn, secure and upgrade, and after a failure the controller had to load all metadata from it, which was slow with many partitions. Now the controllers keep the metadata in their own log, with Raft, and the standby controllers already have it in memory.` },
    { q: `Can two brokers both think they are the leader?`, a: `For a short time, yes. An old leader that was cut off may still believe it. It cannot do harm, because its followers have moved to a higher epoch and no longer copy from it. With a minimum of two in-sync copies, it cannot confirm anything.` },
    { q: `How do you process one partition faster?`, a: `First I make each event cheaper, for example by writing 500 rows at once. Then I can split the work inside the reader by key, over several threads, and only save the bookmark up to the oldest unfinished event. If that is not enough, I need more partitions.` },
    { q: `How do you protect the cluster from one team that sends too much?`, a: `With quotas per client for bytes per second. The broker then slows that client's answers down. And I put a limit on the size of a message, because one 50 MB event hurts everyone.` },
    { q: `How would you handle two regions?`, a: `I would run one cluster in each and copy topics between them in the background. One cluster across an ocean would make each confirmed write wait for the slow link. The offsets are not the same on both sides, so after a switch readers may see some events again. That is fine if they handle repeats.` },
    { q: `How do you change the format of an event?`, a: `I register each format in a schema registry, which refuses changes that would break readers. New fields must be optional. Old events stay in the log for days, so readers must understand both forms anyway.` }
  ],
  quiz: [
    { q: `A topic has 10 partitions. A group has 15 readers. What happens?`, o: ['Each reader gets a bit of every partition', 'Five readers have nothing to do', 'The broker creates five more partitions', 'Events are read twice'], a: 1, why: `Within a group, a partition belongs to one reader. The number of partitions limits how many can work at once.` },
    { q: `Three copies, acks=all, min.insync.replicas=1. Both followers are behind. What can happen?`, o: ['Writes are refused', 'The write waits until both have caught up again', 'A confirmed event exists on only one machine', 'A follower becomes leader'], a: 2, why: `"All" means all in-sync copies, and here that is only the leader. A minimum of 2 would refuse the write.` },
    { q: `Why is it a problem to raise the number of partitions from 200 to 250?`, o: ['Keys move, so their order breaks', 'Old events are deleted', 'All brokers must restart at the same time', 'Offsets start again at zero'], a: 0, why: `The partition is hash(key) % count. Old events stay where they were, while new ones for the same key go elsewhere.` },
    { q: `A reader saves its bookmark and then crashes before doing the work. What is the result?`, o: ['The events are read twice', 'The broker notices and sends them again', 'The group stops', 'Those events are never processed'], a: 3, why: `The next reader starts at the bookmark and believes everything before it is done. So save the bookmark after the work.` },
    { q: `What does a compacted topic guarantee?`, o: ['Every event is kept for ever, but compressed', 'At least the newest event per key is kept', 'Events are sorted by key', 'Only one event per second is kept'], a: 1, why: `Older values for the same key are removed in the background. A new reader can therefore rebuild the latest state from the start.` },
    { q: `Your reader charges a card for each event. Which feature prevents double charges after a crash?`, o: ['Kafka transactions around the whole batch', 'acks=all', 'An idempotency key at the card provider', 'More partitions'], a: 2, why: `The card provider is outside the platform. Only the provider can notice that the same charge arrives for the second time.` }
  ],
  recap: [`A log plus one number per reader replaces a lot of complicated bookkeeping.`, `Ask for the smallest order you need. Order per key spreads over many machines, and total order does not.`, `"All copies" is only safe if you also say how few are too few.`, `Use expensive agreement for the small list of leaders, and cheap copying for the mass of data.`, `Batching turns a slow system into a fast one, at the price of some milliseconds.`, `Exactly once ends where your platform ends.`, `Choose the number of partitions from the speed of your readers, and choose it early.`],
  sources: [
    { t: 'Apache Kafka docs: design', u: 'https://kafka.apache.org/43/design/design/' },
    { t: 'Apache Kafka docs: the new consumer rebalance protocol', u: 'https://kafka.apache.org/43/operations/consumer-rebalance-protocol/' },
    { t: 'Apache Kafka docs: KRaft controllers', u: 'https://kafka.apache.org/43/operations/kraft/' },
    { t: 'Confluent: Exactly-once semantics in Apache Kafka', u: 'https://www.confluent.io/blog/exactly-once-semantics-are-possible-heres-how-apache-kafka-does-it/' },
    { t: 'LinkedIn: Benchmarking Kafka, 2 million writes a second on three cheap machines', u: 'https://engineering.linkedin.com/kafka/benchmarking-apache-kafka-2-million-writes-second-three-cheap-machines' }
  ]
});
