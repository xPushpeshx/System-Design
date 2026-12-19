SD.q({
  id: 'key-value-store',
  story: `Imagine a village where every family keeps copies of its important papers with three neighbours. To find out who holds your papers, you follow one simple rule: start at your own house number and take the next three houses. Nobody needs a central register. If one neighbour is on holiday, the fourth house keeps the papers with a note, "give these to number 12 when she is back". A distributed key-value store is this village: each key has a place, three keepers, and a plan for the day one of them is away.`,
  core: `A dictionary with <code>put</code> and <code>get</code> is easy on one machine. The hard part starts when the data is spread over many machines and <b>some of them are always broken or unreachable</b>. You must decide where each key lives, how many copies must answer before you say "done", and what to do when two copies disagree. Every answer trades correctness against being available.`,
  clarify: [
    { q: `How big are the values, and how many keys are there?`, a: `About 1 KB on average, at most 1 MB. 5 billion keys.`, why: `5 TB of data, before copies, is more than one machine should hold. So we must split it. Very large values belong in [[blob-storage|object storage]], with only the address kept here.` },
    { q: `Do we need searches, joins or ranges, such as "all keys from A to F"?`, a: `No. Only get, put and delete by exact key.`, why: `This permission is what makes the system easy to spread. We may scatter keys by hash, which destroys their order.` },
    { q: `If machines cannot talk to each other, should a write fail or be accepted?`, a: `Accept it. A basket that refuses items loses money.`, why: `This is the most important answer. It puts us on the "available" side of [[consistency|CAP]] and means that copies can disagree for a while.` },
    { q: `May a read return a slightly old value?`, a: `Sometimes yes, but the caller should be able to ask for a stronger answer.`, why: `We can make it a setting per request: how many copies must answer. See [[quorum]].` },
    { q: `What if two people change the same key at the same moment?`, a: `For most data, the newest wins. Some data, such as baskets, must not lose either change.`, why: `"Newest wins" silently deletes one of the two writes. We need to know where that is acceptable.` },
    { q: `Must data survive the loss of a machine, or of a building?`, a: `Both.`, why: `Three copies, each in a different data centre building (a zone) of the same region.` }
  ],
  fr: [`<code>put(key, value)</code>, <code>get(key)</code> and <code>delete(key)</code>.`, `Split data over many machines automatically.`, `Keep several copies of each key.`, `Add and remove machines while the system is running.`, `Let the caller choose how many copies must confirm a read or write.`],
  out: [`Transactions over several keys`, `"Write only if nobody changed it", which needs [[consensus]] for each key`, `Queries by anything except the key`, `Copies on other continents`],
  nfr: [
    { k: 'Availability', v: '99.99% for reads and writes', why: 'Other systems build on this one, so its downtime becomes their downtime. Losing one machine must not be visible at all.' },
    { k: 'Latency', v: 'Under 10 ms for 99% of requests, inside one region', why: 'A web page may make dozens of these calls, so the slow ones decide how the page feels.' },
    { k: 'Durability', v: 'A confirmed write is on at least 2 machines', why: 'A single disk can die one second after you said "saved".' },
    { k: 'Growth', v: 'Twice the machines gives about twice the capacity', why: 'It is the reason for building this at all. One bottleneck in the middle would spoil it.' }
  ],
  est: {
    inputs: [
      { k: 'keys', l: 'Keys', v: 5e9, min: 1e6, max: 1e12 },
      { k: 'size', l: 'Bytes per key and value', v: 1000, min: 50, max: 1e6, u: 'B' },
      { k: 'reads', l: 'Reads per second, at peak', v: 200000, min: 100, max: 1e8 },
      { k: 'writes', l: 'Writes per second, at peak', v: 50000, min: 10, max: 1e8 },
      { k: 'n', l: 'Copies of each key', v: 3, min: 1, max: 7 },
      { k: 'disk', l: 'Data one machine should hold', v: 2e12, min: 1e11, max: 2e13, u: 'B' }
    ],
    rows: [
      { l: 'Data before copies', f: v => v.keys * v.size, u: 'B', n: 'Too much for comfort on one machine.' },
      { l: 'Data with copies', f: v => v.keys * v.size * v.n, u: 'B', n: 'Copies are the price of surviving failures.' },
      { l: 'Machines needed for storage', f: v => Math.ceil(v.keys * v.size * v.n / v.disk), n: 'We fill only half of a 4 TB disk, because merging files in the background needs free space.' },
      { l: 'Operations inside the cluster per second', f: v => v.writes * v.n + v.reads * Math.ceil((v.n + 1) / 2), n: 'A write goes to every copy. A read asks a majority of the copies.' },
      { l: 'Machines needed for traffic', f: v => Math.ceil((v.writes * v.n + v.reads * Math.ceil((v.n + 1) / 2)) / 20000), n: 'Assumes 20,000 operations a second per machine. Measure this with your own value sizes.' },
      { l: 'Hours to rebuild one lost machine', f: v => v.keys * v.size * v.n / Math.max(Math.ceil(v.keys * v.size * v.n / v.disk), Math.ceil((v.writes * v.n + v.reads * Math.ceil((v.n + 1) / 2)) / 20000)) / 2e8 / 3600, u: 'hours', n: 'Copying its share at 200 MB a second. During this time some keys have one copy fewer.' }
    ],
    so: `At the default numbers, storage needs 8 machines, but traffic needs 28. <b>Traffic decides the size of the cluster, not data.</b> People often calculate only the terabytes and buy far too few machines. With 28 machines, each holds about 540 GB, and a lost one is rebuilt in about three quarters of an hour.`
  },
  api: [
    { sig: `PUT /kv/{key}?w=2\nX-Version: <version from your last read, optional>\n<bytes>\n-> 204`, d: `Stores the value. <code>w</code> is how many copies must confirm before we answer. Sending back the version you read tells us that your write is based on that value.` },
    { sig: `GET /kv/{key}?r=2\n-> 200\nX-Version: A:2,B:1\n<bytes>`, d: `Reads the value. <code>r</code> is how many copies we ask. <code>r=1</code> is fastest and may be old.` },
    { sig: `GET /kv/{key}\n-> 300 Multiple Choices\n[ {"version":"A:2", "value":...}, {"version":"A:1,B:1", "value":...} ]`, d: `Only for tables that keep conflicts. Two people changed the key at the same time, and the store does not know which one is right. The caller joins them and writes the result.` },
    { sig: `DELETE /kv/{key}\n-> 204`, d: `Does not erase anything at once. It writes a marker that says "deleted", called a tombstone. The section on repair explains why.` }
  ],
  data: [
    { t: 'the ring', store: 'Memory of every machine, spread by gossip', cols: [['position', 'number from 0 to 2^64', 'Sorted'], ['machine', 'text', 'Each machine appears about 100 times'], ['zone', 'text', 'So copies land in different buildings'], ['state', 'up, down, joining, leaving']], why: `Any machine can work out where a key lives without asking anyone. There is no central directory that could fail.` },
    { t: 'a stored record', store: 'On disk, in sorted files', cols: [['key', 'bytes'], ['value', 'bytes, or a "deleted" marker'], ['version', 'timestamp or vector clock', 'To decide which copy is newer'], ['checksum', 'int', 'Finds bytes that the disk damaged']], why: `The version travels with the value. Without it, two different copies would be impossible to judge.` },
    { t: 'hints', store: 'On disk, on the stand-in machine', cols: [['for_machine', 'text', 'Who should really have this'], ['key, value, version', 'bytes'], ['created_at', 'timestamp']], why: `A to-do list: what to hand over when the missing machine returns. Hints are deleted after a few hours, because a long absence needs a full repair instead.` }
  ],
  evolve: [
    { n: 'One machine, a map in memory and a log on disk', how: `Each <code>put</code> is added to the end of a file, then stored in a hash map. After a restart, you replay the file. This is a real design and it is very fast.`, breaks: `It holds only what fits in memory, and when the machine dies, all data is unavailable.` },
    { n: 'Split the keys with hash(key) % number of machines', how: `With 10 machines, key "user:42" goes to machine <code>hash % 10</code>. Every client can calculate this.`, breaks: `Add one machine and the formula becomes <code>% 11</code>. About 90% of all keys now belong somewhere else, so terabytes move at once. And each key still has only one copy.` },
    { n: 'Put machines and keys on a ring, with three copies', how: `With [[consistent-hashing]], a key belongs to the next machine clockwise, and the copies go to the two after it. Adding an eleventh machine moves only about 1/11 of the data.`, breaks: `A write now goes to three machines. If you wait for all three, a single slow or dead machine blocks writes. If you wait for one, a reader may ask a copy that has not heard of it.` },
    { n: 'Quorums and stand-ins', how: `Wait for 2 of 3 on writes and 2 of 3 on reads. The two groups always share at least one machine, so a read normally meets the newest value. If a machine is down, the next one on the ring stores its copy with a note.`, breaks: `Copies slowly drift apart: missed writes, lost notes, replaced disks. Two writes at the same time create two versions.` },
    { n: 'Versions and repair', how: `Each value has a version, so we can see which is newer or that they conflict. Copies are fixed when they are read, and a background job compares whole ranges.`, breaks: `This is close to what Amazon described for Dynamo in 2007 and what Cassandra does. The remaining pain is one very popular key, which no amount of splitting helps.` }
  ],
  diagram: {
    nodes: [
      { id: 'app', l: 'Your service', kind: 'client', c: 0, r: 1, d: `Calls get and put through a small library. The library may know the ring and go straight to the right machine.`, x: `Not our problem. Retries are safe, because putting the same value twice gives the same result.` },
      { id: 'co', l: 'Coordinator\n(any machine)', kind: 'service', c: 1, r: 1, d: `The machine that receives the request. It finds the three keepers on the ring, asks all of them, and waits for enough answers.`, x: `The client tries another machine. All machines have the same role, so any of them can do this.` },
      { id: 'a', l: 'Machine A\nzone 1', kind: 'db', c: 2.5, r: 0, d: `Holds the first copy of the key, and thousands of other key ranges.`, x: `B and C still answer, so reads and writes continue. D takes A's new writes.` },
      { id: 'b', l: 'Machine B\nzone 2', kind: 'db', c: 2.5, r: 1, d: `Holds the second copy, in a different building.`, x: `Same as A. If two of the three are lost at once, reads that need 2 answers fail until stand-ins or repairs help.` },
      { id: 'c', l: 'Machine C\nzone 3', kind: 'db', c: 2.5, r: 2, d: `Holds the third copy. It is often the slowest of the three, and we do not wait for it.`, x: `Its writes go to D with a note. Reads use A and B.` },
      { id: 'd', l: 'Machine D,\nthe stand-in', kind: 'db', c: 1, r: 3, d: `The next machine on the ring. It normally has other work. It keeps writes for C in a separate place while C is away.`, x: `The notes are lost. The background comparison finds and fixes the missing writes later.` },
      { id: 'log', l: 'Commit log\non disk', kind: 'blob', c: 4, r: 0, d: `Every write is first added to the end of this file. Adding at the end is the fastest thing a disk can do.`, x: `If the disk dies, this copy of the data is gone and is rebuilt from B and C.` },
      { id: 'mem', l: 'Sorted table\nin memory', kind: 'cache', c: 4, r: 1, d: `The newest writes, sorted by key. When it is full, it is written to disk as one sorted file.`, x: `Lost in a power cut. The machine fills it again from the commit log.` },
      { id: 'sst', l: 'Sorted files\non disk', kind: 'blob', c: 4, r: 2, d: `Files that are never changed, only merged. Each has a small filter that can say "this key is certainly not here".`, x: `Damage is noticed by the checksum. The machine takes that range from another copy.` }
    ],
    edges: [['app', 'co', 'get, put'], ['co', 'a', 'copy 1'], ['co', 'b', 'copy 2'], ['co', 'c', 'copy 3'], ['co', 'd', 'if C is down'], ['d', 'c', 'hand over', 1], ['a', 'log', '1. add'], ['a', 'mem', '2. store'], ['mem', 'sst', 'when full', 1], ['b', 'c', 'compare', 1]],
    flows: [
      { n: 'Write a value', steps: [['app', 'co', 'put("cart:42", ...) arrives at any machine.'], ['co', 'a', 'The ring says A, B and C. The write goes to all three at the same time.'], ['a', 'log', 'A first adds the write to its log, so that it survives a crash of the process.'], ['a', 'mem', 'Then A updates its table in memory and confirms.'], ['co', 'b', 'B confirms too. That makes two, which is enough.'], ['app', 'co', 'The client gets "saved". C will confirm a moment later, and nobody waits for it.']] },
      { n: 'Read a value and repair it', steps: [['app', 'co', 'get("cart:42") with r=2.'], ['co', 'b', 'B returns the version from 12:04:10.'], ['co', 'c', 'C returns an older version, from 11:58:00. It missed a write.'], ['app', 'co', 'The client receives the newer value, from B.'], ['co', 'c', 'In the background, the coordinator sends the newer value to C. This is called read repair.']] },
      { n: 'Machine C is down', steps: [['app', 'co', 'A put arrives while C is restarting.'], ['co', 'a', 'A stores it and confirms.'], ['co', 'b', 'B confirms. Two are enough, so the client is already happy.'], ['co', 'd', 'D stores the third copy with the note "belongs to C".'], ['d', 'c', 'C returns. D hands over everything it kept, then deletes its own copy.']] },
      { n: 'Compare copies in the background', steps: [['b', 'c', 'B and C exchange one hash that summarises a whole key range. It differs.'], ['b', 'c', 'They compare the hashes of the two halves, then of the half that differs, and so on.'], ['b', 'c', 'After about 20 steps they find the one key out of a million that is different, and copy only that one.']] }
    ]
  },
  deep: [
    { t: 'The ring, and why each machine is on it 100 times', h: `<p>Imagine a circle of numbers. Hash each machine's name to get its place on the circle. Hash a key to get its place too. The key belongs to the first machine you meet when walking clockwise, and its copies belong to the next two.</p><p>If you put each machine on the circle only once, two things go wrong. The gaps are uneven, so one machine may get three times as much data as another. And when a machine dies, <em>all</em> its work falls on the single next machine, which may die as well.</p><p>So each machine takes about 100 places, called <b>virtual nodes</b>. Now the gaps even out. When a machine dies, its 100 small ranges go to many different machines, and each gets only a little more work. A stronger machine can simply take more places.</p><p>One detail matters when you walk: skip places that belong to a machine you already have, and prefer a different zone. Otherwise "three copies" could be three places on the same computer.</p>`, code: `// ring: sorted array of { pos, machine }, about 100 entries per machine
function keepersOf(key, ring, n) {
  let i = firstIndexAtOrAfter(ring, hash(key)); // binary search
  const found = [];                             // past the end: i % length is 0
  for (let step = 0; step < ring.length && found.length < n; step++) {
    const m = ring[(i + step) % ring.length].machine;
    if (!found.includes(m)) found.push(m);      // skip the same computer
  }
  return found;
}` },
    { t: 'What "2 of 3" promises, and what it does not', h: `<p>Call the number of copies N, the confirmations for a write W, and the answers for a read R. If <b>R + W is larger than N</b>, the machines you read from and the machines you wrote to overlap in at least one. With 3, 2 and 2, a reader always meets someone who knows the last confirmed write. The Dynamo paper names this as the common setting at Amazon.</p><table><thead><tr><th>N, W, R</th><th>Good for</th><th>Price</th></tr></thead><tbody><tr><td>3, 2, 2</td><td>General use</td><td>Survives one lost machine</td></tr><tr><td>3, 1, 1</td><td>Fastest, for data you can lose</td><td>Often returns old values</td></tr><tr><td>3, 3, 1</td><td>Many reads, few writes</td><td>One dead machine stops all writes</td></tr></tbody></table><p>Many people stop here and say "so it is strongly consistent". It is not, and a senior will ask. Three ways it goes wrong:</p><ul><li>With stand-ins, a write may be confirmed by A and D. A reader who asks B and C sees the old value. This is called a <b>sloppy quorum</b>.</li><li>A write that reached only one machine and then failed was reported as an error. A later read may still return it.</li><li>While a write is on its way, one reader can see the new value and the next reader the old one.</li></ul><p>If you need "one truth at every moment", for example for a bank balance, use a system built on [[consensus]].</p>` },
    { t: 'Two writes at the same time: who wins?', h: `<p><b>Last write wins.</b> Each value carries a timestamp, and the larger one stays. Simple, and Cassandra works this way. The problem is that machine clocks differ. If the clock of A is 5 seconds ahead, then a write at A beats a later write at B, and the later one disappears without any error. See [[clocks]].</p><p><b>Vector clocks.</b> Each value carries a small counter per machine that handled a write. Follow one basket:</p><ol><li>Milk is added through A. Version <code>A:1</code>.</li><li>The network splits. Your phone adds eggs through A: <code>A:2</code>. Your laptop, which had also seen <code>A:1</code>, adds bread through B: <code>A:1, B:1</code>.</li><li>Is one newer? <code>A:2</code> is ahead on A, and the other is ahead on B. Neither contains the other, so this is a real conflict.</li><li>The next read returns both. The shop joins them, milk, eggs and bread, and writes <code>A:3, B:1</code>, which is newer than both.</li></ol><p>Nothing is lost, but the application has to write the joining code. It also has a funny side effect: if you removed the milk on the phone, joining can bring it back.</p><p>Conflicts are rare. In the Dynamo paper, 99.94% of basket reads saw exactly one version in a day. Rare is not never, so decide per table.</p>` },
    { t: 'Three levels of repair, and why deleting is hard', h: `<p>Copies drift apart. Each tool below fixes what the one before it misses:</p><ul><li><b>Hinted handoff</b> covers short absences. The stand-in hands over what was missed.</li><li><b>Read repair</b> fixes a key when someone reads it. Keys that nobody reads stay wrong.</li><li><b>Merkle trees</b> cover the rest. Each machine builds a tree of hashes over a key range: hashes of keys at the bottom, hashes of hashes above. If two machines have the same top hash, a million keys are equal, proven with a few bytes. If not, they walk down only where the hashes differ.</li></ul><p>Now the trap. You delete key X while C is down. If A and B simply erase it, then C returns, still has X, and the repair says "you are missing this key" and copies it back. The deleted data returns from the dead.</p><p>So a delete writes a <b>tombstone</b>, a record that means "deleted at 12:04". It wins against the older value on C. Tombstones use space, so they are removed after a waiting time, often 10 days. That leads to an important rule for operators: a machine that was away for longer than that must be wiped and filled again, never simply switched on.</p>` },
    { t: 'Inside one machine: why writes are so fast', h: `<p>A classic database changes a page in the middle of a file. We do something different, an <b>LSM tree</b> (see [[storage-engines]]):</p><ol><li>Add the write to the end of a log file. No searching.</li><li>Put it in a sorted table in memory, and confirm.</li><li>When the table reaches, say, 128 MB, write it to disk as one sorted file. That file is never changed again.</li></ol><p>A read looks in memory first and then in the files, newest first. With 10 files that would be 10 disk reads for a key that does not exist. So each file has a <b>Bloom filter</b>: a small bit table that answers "certainly not here" or "maybe here". Most files are skipped without touching the disk. See [[probabilistic]].</p><p>Old versions collect in the files. A background job, <b>compaction</b>, merges files, keeps the newest version of each key and drops old tombstones. It is the weak spot of this design: it uses disk speed and free space. If writes arrive faster than compaction can merge, the number of files grows and reads become slower hour by hour. Watch the number of waiting compactions, not only the free disk space.</p>` }
  ],
  decisions: [
    { q: `Who is in charge of a key?`, options: [{ n: 'One leader per key range', good: 'One order of writes. No conflicts.', bad: 'When a leader dies, its keys cannot be written for some seconds.' }, { n: 'No leader, any copy accepts writes', good: 'Writes continue when machines fail.', bad: 'Conflicts and repair are now your job.' }], pick: 1, why: `The first requirement was to accept writes even when machines cannot reach each other. Only a design without a leader does that.`, flip: `If you need "write only if unchanged", counters or locks, choose leaders with [[consensus]]. Many modern stores do.` },
    { q: `How do we settle conflicts?`, options: [{ n: 'Last write wins', good: 'No work for the application.', bad: 'Silently loses one of two writes at the same time.' }, { n: 'Vector clocks, the application joins', good: 'Loses nothing.', bad: 'Every reader must be able to handle two values.' }], pick: 0, why: `For profiles, sessions and settings, the newest value is what people expect. We offer the second way as a setting per table.`, flip: `For anything that people build up step by step, such as baskets or shared lists, keep both versions.` },
    { q: `How do we split the keys?`, options: [{ n: 'hash % machines', good: 'One line of code.', bad: 'Nearly all data moves when the number changes.' }, { n: 'Ring with virtual nodes', good: 'Only a small part moves. Load is spread evenly.', bad: 'No range queries.' }, { n: 'Sorted ranges', good: 'You can read keys in order.', bad: 'New keys in order, such as dates, all hit one machine.' }], pick: 1, why: `We only look up exact keys, so losing the order costs us nothing.`, flip: `If you need "all orders of March", choose sorted ranges and pick the keys with care.` },
    { q: `Which storage engine on each machine?`, options: [{ n: 'LSM tree', good: 'Very fast writes. Good compression.', bad: 'Background merging uses disk speed and space.' }, { n: 'B-tree', good: 'Steady and fast reads.', bad: 'Each write changes pages in the middle of files.' }], pick: 0, why: `Each write arrives at three machines, and repair adds more. Cheap writes matter most here.`, flip: `If nearly everything is reads and the data rarely changes, a B-tree is simpler to operate.` }
  ],
  failures: [
    { if: `One machine dies and does not come back.`, then: `No request fails. Stand-ins take its writes for a few hours. Then an operator, or automation, declares it gone, and its ranges are copied to others from the remaining two copies, in about 45 minutes. Do not start this after 10 seconds, or each restart would move half a terabyte.` },
    { if: `The network splits the cluster into a small and a large part.`, then: `With stand-ins, both parts accept writes, and both believe they are fine. After the network heals, versions are compared and conflicts settled. With "last write wins", some writes from one side vanish. This is the price we chose.` },
    { if: `The clock of one machine jumps an hour ahead.`, then: `With last write wins, its values beat every other write for an hour, and even deletes do not work on them. Monitor clock differences and take a machine out of service when it is off by more than, say, half a second.` },
    { if: `One key gets 100,000 reads a second.`, then: `It lives on three machines only, and adding more machines does not help. Put a small cache in the application, or store the same value under ten keys and read a random one. See [[sharding]].` },
    { if: `Compaction cannot keep up with a large import.`, then: `Files pile up, reads must look in more and more of them, and the disk fills. Slow the import down at the door. It is better to refuse some writes now than to lose the machine tonight. See [[backpressure]].` },
    { if: `A machine returns after three weeks in a cupboard.`, then: `The tombstones of the last weeks are already gone elsewhere, so it would bring deleted data back to life. Wipe it and let it join as a new, empty machine.` }
  ],
  mistakes: [
    { m: `Saying "R + W > N, so it is strongly consistent".`, fix: `Say that a read normally meets the latest write, then name an exception, such as stand-ins or writes at the same time.` },
    { m: `Using <code>hash % n</code> to place keys.`, fix: `Ask what happens when you add a machine. Then explain the ring.` },
    { m: `Counting only terabytes.`, fix: `Count operations too, and multiply writes by the number of copies. Here that gives 28 machines and not 8.` },
    { m: `Erasing data at once on delete.`, fix: `A copy that was away will bring it back. Write a tombstone.` },
    { m: `Putting all three copies in one building.`, fix: `Copies protect you only from failures they do not share. Use different zones.` },
    { m: `Choosing last write wins without saying what it loses.`, fix: `Describe the two writes and which one disappears. Then say why that is fine for this data.` }
  ],
  lld: {
    zoom: `We open the <b>Coordinator</b> box, the part of every machine that receives a request and talks to the keepers. All the promises of the page are kept or broken here: send to three, answer after two, use a stand-in with a hint when a keeper is down, merge the answers by version, and repair old copies. The storage engine inside each machine (log, memory table, sorted files) stays behind the <code>ReplicaClient</code> interface, and the ring and the failure detector arrive by gossip and are only read here.`,
    flow: [
      `<b>Write:</b> the HTTP layer calls <code>Coordinator.put(key, value, basedOn, w)</code>. The coordinator makes the new version: the client's <code>VectorClock</code> with its own counter raised by one, plus a timestamp for tables that use last write wins. A <code>null</code> value is a tombstone.`,
      `It asks <code>Ring.preferenceList(key, 5)</code> for five different machines in clockwise order: three keepers and two possible stand-ins. For each keeper that <code>FailureDetector</code> says is up, it calls <code>ReplicaClient.write</code>. For a keeper that is down, it writes to the next stand-in with a hint, "this belongs to C".`,
      `All writes start at the same time. <code>awaitQuorum</code> returns as soon as <code>w</code> of them succeed, or throws <code>QuorumException</code> once too many failed or 50 ms passed. The slow third copy finishes on its own.`,
      `<b>Read:</b> <code>get(key, r, policy)</code> calls <code>ReplicaClient.read</code> on the keepers that are up and waits for <code>r</code> answers. Each answer is a list, because a keeper may itself hold two conflicting versions.`,
      `<code>reconcile</code> drops every version that another version <b>supersedes</b>. What "supersedes" means is the table's <code>ConflictPolicy</code>: a larger timestamp, or a vector clock that has seen everything the other has. One version left is the answer; several are the "300 Multiple Choices" answer.`,
      `For every keeper whose answer lacks a winning version, even one that answers after we have returned, the coordinator writes that version back in the background. That is read repair.`
    ],
    classes: [
      { n: 'Coordinator', kind: 'class', role: `Runs on every machine. Turns one client request into parallel calls to the keepers, waits for a quorum, merges and repairs. It stores no data itself.`, has: ['String self', 'Ring ring', 'FailureDetector detector', 'ReplicaClient replicas', 'Clock clock'], does: ['VectorClock put(String key, byte[] valueOrNull, VectorClock basedOn, int w)', 'List<Versioned> get(String key, int r, ConflictPolicy policy)', 'static List<Versioned> reconcile(List<Versioned> all, ConflictPolicy p)'] },
      { n: 'Versioned', kind: 'record', role: `A value as it travels between machines: the bytes, or <code>null</code> for a tombstone, plus both kinds of version.`, has: ['byte[] value', 'VectorClock clock', 'long timestamp'], does: ['boolean isTombstone()'] },
      { n: 'VectorClock', kind: 'record', role: `One counter per machine that handled a write. Immutable: <code>increment</code> returns a new clock.`, has: ['Map<String, Long> counters'], does: ['VectorClock increment(String node)', 'boolean covers(VectorClock other)'] },
      { n: 'ConflictPolicy', kind: 'enum', role: `The decision "how do we settle conflicts?" as a setting per table. <code>LAST_WRITE_WINS</code> compares timestamps. <code>KEEP_CONCURRENT</code> compares vector clocks and keeps both versions when neither covers the other.`, has: ['LAST_WRITE_WINS', 'KEEP_CONCURRENT'], does: ['boolean supersedes(Versioned newer, Versioned older)'] },
      { n: 'Ring', kind: 'interface', role: `An immutable picture of the ring, swapped when gossip brings news. Returns distinct machines, spread over zones, as in the deep dive.`, does: ['List<NodeId> preferenceList(String key, int count)'] },
      { n: 'NodeId', kind: 'record', role: `A machine and its zone. The zone lets the ring put the three copies in three different buildings.`, has: ['String name', 'String zone'], does: [] },
      { n: 'ReplicaClient', kind: 'interface', role: `Calls to the storage engine of another machine, or of this one. <code>hintFor</code> is <code>null</code> for a normal write and names the real keeper for a stand-in write.`, does: ['CompletableFuture<Void> write(NodeId to, String key, Versioned v, NodeId hintFor)', 'CompletableFuture<List<Versioned>> read(NodeId from, String key)'] },
      { n: 'FailureDetector', kind: 'interface', role: `"Is this machine probably up?" Fed by gossip and missed answers. It can be wrong, and the code must survive that.`, does: ['boolean isUp(NodeId n)'] },
      { n: 'QuorumException', kind: 'class', is: 'RuntimeException', role: `Not enough answers in time. For a write it means "unknown", not "nothing was written": some copies may have it, as the deep dive warns.`, has: ['int needed', 'int got'], does: [] }
    ],
    patterns: [
      { p: '[[behavioural-patterns|Strategy]]', where: 'ConflictPolicy, an enum with one method per constant', why: `The decision on the page says "newest wins by default, keep both for baskets". That is one value in the table's settings. <code>reconcile</code> and read repair are written once and work for both.` },
      { p: 'Scatter-gather', where: 'Coordinator.put, get and awaitQuorum', why: `Send to all keepers at once and return after the first <code>w</code> or <code>r</code>. Waiting for the fastest two of three is what keeps the 99th percentile under 10 ms when one machine is slow.` },
      { p: 'Immutable values', where: 'Versioned, VectorClock and the Ring snapshot', why: `The same version object is handed to three network calls and to a background repair at once. Because nothing can change it, no thread can see a half-updated clock.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructor of Coordinator', why: `A fake <code>ReplicaClient</code> can be slow, fail or return old versions on purpose, which is how the sloppy-quorum and repair cases are tested.` }
    ],
    code: { lang: 'Java 21', src: `public final class Coordinator {
  static final int N = 3, STANDINS = 2;
  static final Duration TIMEOUT = Duration.ofMillis(50);
  private final String self;
  private final Ring ring;
  private final FailureDetector detector;
  private final ReplicaClient replicas;
  private final Clock clock;

  public Coordinator(String self, Ring ring, FailureDetector d, ReplicaClient r, Clock clock) {
    this.self = self; this.ring = ring; this.detector = d; this.replicas = r; this.clock = clock;
  }

  public VectorClock put(String key, byte[] valueOrNull, VectorClock basedOn, int w) {
    VectorClock version = basedOn.increment(self);               // newer than what the client read
    Versioned v = new Versioned(valueOrNull, version, clock.millis()); // null value: a tombstone
    List<NodeId> walk = ring.preferenceList(key, N + STANDINS);  // distinct machines, zones spread
    Deque<NodeId> standIns = new ArrayDeque<>(walk.subList(N, walk.size()));
    List<CompletableFuture<Void>> calls = new ArrayList<>();
    for (NodeId home : walk.subList(0, N)) {
      if (detector.isUp(home)) calls.add(replicas.write(home, key, v, null));
      else if (!standIns.isEmpty()) calls.add(replicas.write(standIns.poll(), key, v, home)); // hint
    }
    awaitQuorum(calls, w);
    return version;
  }

  public List<Versioned> get(String key, int r, ConflictPolicy policy) {
    Map<NodeId, CompletableFuture<List<Versioned>>> calls = new LinkedHashMap<>();
    for (NodeId n : ring.preferenceList(key, N))
      if (detector.isUp(n)) calls.put(n, replicas.read(n, key));
    List<List<Versioned>> answers = awaitQuorum(List.copyOf(calls.values()), r);
    List<Versioned> latest = reconcile(answers.stream().flatMap(List::stream).toList(), policy);
    calls.forEach((node, call) -> call.thenAccept(theirs -> {     // read repair, late answers too
      for (Versioned v : latest)
        if (theirs.stream().noneMatch(t -> policy.supersedes(t, v)))
          replicas.write(node, key, v, null);                     // fire and forget
    }));
    return latest;                     // empty: never written. The API turns a tombstone into 404.
  }

  static List<Versioned> reconcile(List<Versioned> all, ConflictPolicy policy) {
    List<Versioned> latest = new ArrayList<>();
    for (Versioned v : all) {
      if (latest.stream().anyMatch(l -> policy.supersedes(l, v))) continue; // older, or the same
      latest.removeIf(l -> policy.supersedes(v, l));                        // v makes these old
      latest.add(v);
    }
    return latest;                     // one value, or versions that conflict: the 300 answer
  }

  private static <T> List<T> awaitQuorum(List<CompletableFuture<T>> calls, int need) {
    if (calls.size() < need) throw new QuorumException(need, calls.size()); // fail fast
    List<T> ok = Collections.synchronizedList(new ArrayList<>());
    AtomicInteger failed = new AtomicInteger();
    CompletableFuture<Void> enough = new CompletableFuture<>();
    for (CompletableFuture<T> call : calls)
      call.whenComplete((value, error) -> {                       // runs on network threads
        if (error == null) {
          ok.add(value);
          if (ok.size() >= need) enough.complete(null);          // do not wait for the slowest
        } else if (failed.incrementAndGet() > calls.size() - need) {
          enough.completeExceptionally(error);                    // a quorum is now impossible
        }
      });
    try {
      enough.orTimeout(TIMEOUT.toMillis(), TimeUnit.MILLISECONDS).join();
    } catch (CompletionException e) {
      throw new QuorumException(need, ok.size());
    }
    synchronized (ok) { return new ArrayList<>(ok); }           // the list's own lock guards the copy
  }
}

public record VectorClock(Map<String, Long> counters) {
  public static final VectorClock EMPTY = new VectorClock(Map.of());
  public VectorClock { counters = Map.copyOf(counters); }

  public VectorClock increment(String node) {
    Map<String, Long> next = new HashMap<>(counters);
    next.merge(node, 1L, Long::sum);
    return new VectorClock(next);
  }

  /** True if this clock has seen every write the other has seen. Neither way round: a conflict. */
  public boolean covers(VectorClock other) {
    for (Map.Entry<String, Long> e : other.counters.entrySet())
      if (counters.getOrDefault(e.getKey(), 0L) < e.getValue()) return false;
    return true;
  }
}

public enum ConflictPolicy {
  LAST_WRITE_WINS { boolean supersedes(Versioned a, Versioned b) { return a.timestamp() >= b.timestamp(); } },
  KEEP_CONCURRENT { boolean supersedes(Versioned a, Versioned b) { return a.clock().covers(b.clock()); } };
  abstract boolean supersedes(Versioned newer, Versioned older);
}` },
    conc: `<p>Each request runs on its own thread, and the coordinator keeps no changing state between requests: its fields are <code>final</code>, and the ring is an immutable snapshot that gossip replaces as a whole. Inside one request, the answers arrive on network threads at the same moment. The list of good answers is a synchronized list, the failure count is an <code>AtomicInteger</code>, and <code>CompletableFuture.complete</code> is safe to call twice, so two answers arriving together cannot both "win" in a harmful way.</p><p>Everything else is not a Java problem at all. Two clients writing the same key at the same moment on two different coordinators is exactly the conflict the versions are for. No lock in one JVM could prevent it, and the design chose not to prevent it, because that would need a leader per key. Order between copies is settled later by <code>reconcile</code>, read repair and the Merkle tree comparison.</p>`,
    extend: `<p>A third conflict rule, for example "add both numbers" for counters, is one more constant in <code>ConflictPolicy</code>; <code>Coordinator</code> does not change. That is open for extension, closed for modification, from [[solid]]. The twist with three regions adds a second write step: after the local quorum, send the same <code>Versioned</code> to one machine per remote region in the background. The twist "write only if unchanged" does <em>not</em> fit here; it replaces this class with a leader that runs [[consensus]].</p><p>We did not add a retry loop inside <code>put</code>. A failed write may already be on one copy, so only the caller can decide whether to try again.</p>`,
    test: `<p>Unit tests use a fake <code>ReplicaClient</code> backed by three in-memory maps, where each machine can be told to answer slowly, fail, or return an old version. One behaviour per test: <code>w=2</code> returns while the third machine is still slow; with one keeper down, the write goes to the first stand-in with the right hint; with two keepers failing, <code>put</code> throws <code>QuorumException</code>; a read that gets an old and a new version returns the new one and writes it back to the old machine; two concurrent vector clocks give two versions under <code>KEEP_CONCURRENT</code> and one under <code>LAST_WRITE_WINS</code>.</p><p><code>VectorClock</code> gets its own small tests: increment, covers, and the basket example from the deep dive. A cluster test with five real nodes kills one during writes and checks that every confirmed write can be read afterwards.</p>`
  },
  twists: [
    { q: `Now callers need "write only if nobody changed it", for counters and locks.`, a: `Go back to <b>Ask</b> and <b>Contract</b>. This was out of scope, and it changes the heart of the design. The decision "Who is in charge of a key?" flips to one leader per key range, with the copies agreeing through [[consensus]] such as Raft. Only the leader orders writes, so a compare-and-set is safe. Stand-ins and sloppy quorums disappear, because a stand-in cannot be part of the group that agrees. Vector clocks and conflict joining disappear too. The price: during a network split, the smaller side refuses writes, and a dead leader blocks its ranges for a few seconds. The ring, three zones, the LSM tree and Merkle repair stay.` },
    { q: `Now the store must run in three regions on different continents, and users write in all of them.`, a: `Go back to <b>Ask</b> and <b>Draw</b>, because copies on other continents were left out. A round trip across an ocean takes 100 to 200 ms, so waiting for 2 of 3 copies worldwide breaks the 10 ms goal. Keep three copies in each region, wait for 2 of the 3 local ones, and send writes to the other regions in the background. Storage triples to about 45 TB with copies. Conflicts become normal, not rare: two regions can change the same key in the same second. Last write wins now depends on clocks on different continents, so tables such as baskets must keep both versions. The ring, hints and repair stay, once per region. See [[replication]].` },
    { q: `Now a law says a deleted key must be gone from every disk within 24 hours.`, a: `Go back to <b>Go deep</b>, to the section on repair. Today a delete writes a tombstone and the old bytes stay in the sorted files until compaction, and tombstones live 10 days. Both break the rule. Force a compaction of any file that holds a tombstone older than a few hours, and shorten the tombstone wait. That tightens the operator rule: a machine away for more than a day must be wiped, not switched on. Backups are the hard part, because you cannot rewrite them. So a new part appears: encrypt each person's values with their own key and destroy that key on delete. See [[encryption]]. The ring, quorums and versions stay.` }
  ],
  pitch: `It is a dictionary spread over about 28 machines with equal roles. A hash puts each key on a ring, and the next three machines, in different zones, keep a copy. Any machine can coordinate. It sends a write to all three and answers after two confirm, and a read also waits for two, so it normally sees the newest value. If a machine is away, the next one on the ring keeps its writes and hands them over later. Reads repair old copies, and a background job compares hash trees to find the rest. I choose availability over strict consistency, so two writes at the same time can conflict. By default the newest wins, and tables such as baskets can keep both versions. On disk, each machine uses an LSM tree, because writes are multiplied by three. The weak points are very hot keys and clocks that are wrong.`,
  asks: [
    { q: `What happens if I read right after my own write?`, a: `With two of three on both sides, you will nearly always see it. The exception is when a stand-in confirmed your write. If the product must show people their own changes, I send their reads to the same machine for a minute, or keep the value in their session.` },
    { q: `How does a new machine join?`, a: `It picks about 100 places on the ring and tells one existing machine. The news spreads by gossip: each machine tells a few others every second. Then the new one copies its ranges from the current owners, slowly enough not to hurt traffic, and only starts answering reads when a range is complete.` },
    { q: `How does a machine know that another one is dead?`, a: `It never knows for sure. It notices that answers are missing, and that other machines notice too. For requests this is enough: it just tries the next machine. Moving data permanently is expensive, so that decision waits longer, often for a person.` },
    { q: `Could you do "increase this counter by one"?`, a: `Not safely with get and put. Two clients read 5 and both write 6. I would need a special counter type, where each machine keeps its own part and a read adds the parts, or a store with one leader per key.` },
    { q: `Why not just use Redis or PostgreSQL?`, a: `For most companies that is the right answer. PostgreSQL on one good server holds a few terabytes and gives you transactions. I would build or run this kind of store only when one server cannot take the writes, or when losing a leader for 30 seconds is not acceptable.` },
    { q: `Why 3 copies and not 2 or 5?`, a: `With 2 copies there is no majority when one is lost. With 3 you can lose one and still have two that agree. With 5 you can lose two, but you pay for five times the storage. Three is the usual balance inside one region.` },
    { q: `What would you put on the dashboard?`, a: `Latency at the 99th percentile for reads and writes, the number of waiting hints, waiting compactions, the largest clock difference, and the load of the busiest machine compared with the average. The last one shows a hot key early.` }
  ],
  quiz: [
    { q: `You have 10 machines with hash % 10 and add one more. About how much of the data must move?`, o: ['None', '9%', '50%', '91%'], a: 3, why: `A key stays only if hash % 10 equals hash % 11, which is true for about 1 key in 11. On a ring, only about 1/11 would move.` },
    { q: `Three copies, W = 1 and R = 1. What can a reader see right after a confirmed write?`, o: ['The old value', 'Always the new value', 'An error', 'Both values joined'], a: 0, why: `The write may be on A only, and the reader may ask B. 1 + 1 is not larger than 3, so the two groups need not overlap.` },
    { q: `Versions are A:3,B:1 and A:2,B:2. What does this mean?`, o: ['The first is newer', 'They are a conflict', 'The second is newer', 'One of them is damaged'], a: 1, why: `The first is ahead on A, the second is ahead on B. Neither one includes the other, so they were written without knowing about each other.` },
    { q: `Why does a delete write a record instead of removing one?`, o: ['Removing is slower', 'So that users can undo the delete for a few days', 'So that an old copy cannot bring the key back', 'To keep the files sorted'], a: 2, why: `A machine that missed the delete still has the value. The tombstone is newer and wins when copies are compared.` },
    { q: `Why does each machine have about 100 places on the ring?`, o: ['So that each key has 100 copies on different machines', 'To make hashing faster', 'To spread the work of a dead machine over many others', 'Because names may be equal'], a: 2, why: `With one place, all work of a dead machine goes to its single neighbour. With many small ranges, everyone takes a little.` },
    { q: `Machine C was down for 20 minutes. What brings it up to date first?`, o: ['The stand-in hands over what it kept', 'A full copy of its data', 'A new place on the ring', 'The clients write everything again'], a: 0, why: `Hinted handoff is made for short absences. It sends only the missed writes, which is far less than half a terabyte.` }
  ],
  recap: [`Ask early what should happen when machines cannot reach each other. The rest of the design follows from that answer.`, `If everyone can calculate where data lives, you do not need a central directory.`, `Overlapping majorities make reads meet writes. Know the exceptions before you call it consistent.`, `Accepting writes everywhere means you need a plan for conflicts.`, `Fix small problems quickly and cheaply, and run a slow job that finds everything the quick way missed.`, `Deleting in a distributed system means writing "this is deleted".`, `Size a cluster by operations as well as by bytes.`],
  sources: [
    { t: 'Dynamo: Amazon\'s Highly Available Key-value Store (paper, 2007)', u: 'https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf' },
    { t: 'Werner Vogels: Amazon\'s Dynamo, the paper as a web page', u: 'https://www.allthingsdistributed.com/2007/10/amazons_dynamo.html' },
    { t: 'Apache Cassandra docs: Dynamo-style architecture', u: 'https://cassandra.apache.org/doc/latest/cassandra/architecture/dynamo.html' },
    { t: 'Apache Cassandra docs: storage engine', u: 'https://cassandra.apache.org/doc/latest/cassandra/architecture/storage-engine.html' }
  ]
});
