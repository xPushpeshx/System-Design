SD.q({
  id: 'distributed-cache',
  story: `A cook keeps salt, oil and onions on the counter and everything else in the cellar. Reaching for the salt takes a second; a walk to the cellar takes two minutes. The counter is small, so things that are rarely used go back down. Now imagine a kitchen with six counters and a rule that tells every cook on which counter each ingredient stands. A distributed cache is those counters: fast, small, shared, and never the only place where the food is stored.`,
  core: `Keeping pairs in memory is simple. What is hard is the rest: finding the right machine without asking a directory, throwing out the right things when memory is full, and <b>not showing old data</b> after the database has changed. And the more your system relies on the cache, the more dangerous it is when a part of the cache disappears.`,
  clarify: [
    { q: `Is this a cache, or the only place where the data lives?`, a: `A cache. Everything in it can be read again from a database.`, why: `It allows us to lose data sometimes, which is why we can be so fast. If someone stores the only copy here, the design is wrong for them.` },
    { q: `How much data should be in memory, and how many requests arrive?`, a: `200 million items of about 600 bytes, and 500,000 requests a second.`, why: `120 GB does not fit comfortably on one machine, so we have to split it. See [[sharding]].` },
    { q: `How old may the data be?`, a: `A few seconds for most things. Prices must be right at checkout, so checkout reads the database.`, why: `The allowed age decides how hard we must work on [[cache-invalidation|invalidation]]. It also shows which reads should not use the cache at all.` },
    { q: `Only strings, or also lists, counters and sorted sets?`, a: `Strings, hashes and counters.`, why: `Changing part of a value on the server is useful, but one large value can block all other requests on that machine.` },
    { q: `What should happen when memory is full?`, a: `Remove what is used least.`, why: `This is [[eviction]]. The other choice, refusing new writes, is right for a queue and wrong for a cache.` },
    { q: `If a machine fails, may we lose its newest writes?`, a: `Yes, the last second or so.`, why: `It lets the main copy answer without waiting for its replica.` }
  ],
  fr: [`<code>GET</code>, <code>SET</code> with a lifetime, <code>DEL</code>, and simple counters.`, `Spread keys over many machines, and find them in one step.`, `Remove expired keys, and make room when memory is full.`, `Keep working when one machine fails.`, `Add machines without stopping.`],
  out: [`Storing data for ever`, `Transactions across machines`, `Search inside values`, `How one LRU list works in code: see [[q:lru-cache|LRU cache]]`],
  nfr: [
    { k: 'Latency', v: 'Under 1 ms for 99% of requests, inside one data centre', why: 'If it is not clearly faster than the database, it is only extra work.' },
    { k: 'Throughput', v: '500,000 requests a second, and more by adding machines', why: 'The cache takes the traffic that would crush the database.' },
    { k: 'Availability', v: '99.9%, and a lost machine is replaced within about 20 seconds', why: 'While it is gone, its share of the requests falls on the database.' },
    { k: 'Freshness', v: 'Old data for at most 60 seconds, even if an update message is lost', why: 'Every invalidation method fails sometimes. A lifetime on each key limits the damage.' }
  ],
  est: {
    inputs: [
      { k: 'items', l: 'Items in the cache', v: 2e8, min: 1e4, max: 1e11 },
      { k: 'size', l: 'Bytes per item, with key and overhead', v: 600, min: 50, max: 100000, u: 'B' },
      { k: 'rps', l: 'Requests per second, at peak', v: 500000, min: 1000, max: 1e8 },
      { k: 'hit', l: 'Hit rate', v: 95, min: 10, max: 99.9, u: '%' },
      { k: 'mem', l: 'Memory used for data per machine', v: 2e10, min: 1e9, max: 2e11, u: 'B' },
      { k: 'cap', l: 'Requests per second per machine', v: 100000, min: 10000, max: 1e6 }
    ],
    rows: [
      { l: 'Memory for all items', f: v => v.items * v.size, u: 'B', n: 'Small values have a lot of overhead. The key and the bookkeeping can be 100 bytes.' },
      { l: 'Main machines needed for memory', f: v => Math.ceil(v.items * v.size / v.mem), n: 'We use 20 GB of a 32 GB machine. The rest is for copying, buffers and growth.' },
      { l: 'Main machines needed for traffic', f: v => Math.ceil(v.rps / v.cap), n: 'About 100,000 simple commands a second is a careful number for one Redis process.' },
      { l: 'Machines in total, with one replica each', f: v => 2 * Math.max(3, Math.ceil(v.items * v.size / v.mem), Math.ceil(v.rps / v.cap)), n: 'At least three main machines, because they vote about failures.' },
      { l: 'Database reads per second, normal day', f: v => v.rps * (1 - v.hit / 100), n: 'Only the misses reach it.' },
      { l: 'Database reads per second, one shard empty', f: v => v.rps * (1 - v.hit / 100) + v.rps * v.hit / 100 / Math.max(3, Math.ceil(v.items * v.size / v.mem), Math.ceil(v.rps / v.cap)), n: 'The same, plus all requests for keys that were on the lost machine.' }
    ],
    so: `At the default numbers, memory needs 6 main machines and traffic needs 5, so 6 it is, and 12 with replicas. Look at the last two rows. On a normal day the database sees 25,000 reads a second. If one shard is suddenly empty, it sees about 104,000, <b>four times as many</b>. That number, and not the speed of Redis, is what you should worry about. Try a hit rate of 99%: the cache is better, and the jump becomes much worse.`
  },
  api: [
    { sig: `GET user:42\n-> "{...}"   or nil`, d: `Returns the value, or nothing if the key is missing or expired. "Nothing" is a normal answer and not an error.` },
    { sig: `SET user:42 "{...}" EX 60\n-> OK`, d: `Stores a value for 60 seconds. Make it a habit to always give a lifetime. A key without one stays old for ever if an update is missed.` },
    { sig: `DEL user:42\n-> 1`, d: `Removes a key after the database has changed. Deleting is safer than writing the new value, as the invalidation section shows.` },
    { sig: `GET user:42        (sent to the wrong machine)\n-> MOVED 8106 10.0.0.12:6379`, d: `The answer when this machine does not own the key. The client goes to the address given and remembers it. (The slot number here is only an example.)` }
  ],
  data: [
    { t: 'main table, on each machine', store: 'Memory: a hash table', cols: [['key', 'bytes'], ['value', 'string, hash, number...'], ['last_used', '24 bits', 'A rough time, for eviction'], ['type and size', 'a few bytes']], why: `One lookup by key, whatever the number of keys. The small <code>last_used</code> field avoids a long linked list that would cost two extra pointers per key.` },
    { t: 'expiry table', store: 'Memory: a second hash table', cols: [['key', 'points to the main table'], ['expires_at', 'milliseconds']], why: `Kept apart, so that keys without a lifetime cost nothing extra.` },
    { t: 'slot map', store: 'Memory of every machine and every client', cols: [['slot', '0 to 16383'], ['machine', 'address of the owner'], ['replicas', 'addresses'], ['epoch', 'number', 'Higher means newer information']], why: `A small table that everyone can hold. It replaces a central directory.` }
  ],
  evolve: [
    { n: 'A map inside each app server', how: `Keep popular items in the memory of the app itself. It is the fastest cache there is, with no network at all.`, breaks: `With 40 app servers, the same item is stored 40 times and read from the database 40 times. After a change, some servers show the old value and some the new one.` },
    { n: 'One shared Redis', how: `All app servers use the same machine. One copy of each item, one place to delete it.`, breaks: `120 GB and 500,000 requests a second are too much for one process. If it restarts, the whole traffic falls on the database at once.` },
    { n: 'Split the keys into slots', how: `Every key belongs to one of 16,384 slots, calculated from its name. Each machine owns some slots. To grow, you move slots.`, breaks: `More machines means that some machine fails more often. Each failure empties one sixth of the cache.` },
    { n: 'Give each machine a replica', how: `The replica receives every change a moment later. If the main machine is silent for too long, the others vote and the replica takes its place.`, breaks: `One celebrity's profile gets 200,000 reads a second. It is one key, so it lives on one machine, and all the others stand idle.` },
    { n: 'Protect against hot keys and stampedes', how: `App servers keep the few hottest items in their own memory for one second. When a popular key is missing, only one request may refill it.`, breaks: `You are now back to having two layers, with the small risk of old data from the first step. The difference is that you limited it to one second on purpose.` }
  ],
  diagram: {
    nodes: [
      { id: 'l1', l: 'Tiny cache\nin the app', kind: 'cache', c: 0, r: 0, d: `Holds perhaps 1,000 of the hottest items for about one second, inside the app server itself.`, x: `It dies with the app server. Nothing is lost, the next read goes to Redis.` },
      { id: 'app', l: 'App server with\ncluster client', kind: 'service', c: 0, r: 1.5, d: `The client library knows the slot map. It calculates the slot of a key and talks directly to the right machine.`, x: `The load balancer uses other app servers.` },
      { id: 'p1', l: 'Main 1\nslots 0-5460', kind: 'cache', c: 2, r: 0, d: `Owns the first third of the slots and answers all writes for them. We draw three main machines. Our numbers need six.`, x: `After about 15 seconds of silence the others agree that it is dead, and replica 1 takes over.` },
      { id: 'p2', l: 'Main 2\nslots 5461-10922', kind: 'cache', c: 2, r: 1.5, d: `Owns the middle third. All machines talk to each other all the time to notice failures and to share the slot map.`, x: `Replica 2 is promoted. Until then, requests for these keys fail and go to the database.` },
      { id: 'p3', l: 'Main 3\nslots 10923-16383', kind: 'cache', c: 2, r: 3, d: `Owns the last third of the slots. Three is the smallest number that can hold a vote.`, x: `Replica 3 is promoted. If two of three main machines die at once, no vote is possible and the cluster stops.` },
      { id: 'r1', l: 'Replica 1', kind: 'cache', c: 3.5, r: 0, d: `A copy of main 1, in another building. It gets changes a moment later.`, x: `No visible effect, but main 1 now has no safety net.` },
      { id: 'r2', l: 'Replica 2', kind: 'cache', c: 3.5, r: 1.5, d: `A copy of main 2. It may also answer reads if slightly old data is fine.`, x: `No visible effect. Replace it soon.` },
      { id: 'r3', l: 'Replica 3', kind: 'cache', c: 3.5, r: 3, d: `A copy of main 3, ready to take over within seconds.`, x: `No visible effect. Replace it soon.` },
      { id: 'db', l: 'Database', kind: 'db', c: 0, r: 3, d: `The source of truth. It sees only misses and writes.`, x: `Cached items still work until they expire. Everything else fails.` },
      { id: 'inv', l: 'Change listener', kind: 'worker', c: 1, r: 4, d: `Reads the list of changes from the database and deletes the matching keys, on whichever machine owns them.`, x: `Old values stay until their lifetime ends, at most 60 seconds. When it restarts, it continues where it stopped.` }
    ],
    edges: [['app', 'l1', 'hottest'], ['app', 'p1'], ['app', 'p2', 'GET, SET'], ['app', 'p3'], ['p1', 'r1', 'copy', 1], ['p2', 'r2', 'copy', 1], ['p3', 'r3', 'copy', 1], ['p1', 'p2', 'alive?', 1], ['p2', 'p3', 'alive?', 1], ['app', 'db', 'miss, write'], ['db', 'inv', 'changes', 1], ['inv', 'p3', 'DEL key', 1]],
    flows: [
      { n: 'Read an item', steps: [['app', 'l1', 'Is it one of the very hot items? If yes, answer from local memory. Usually it is not.'], ['app', 'p2', 'The client calculates the slot of "user:42", sees that main 2 owns it, and asks main 2 directly.'], ['app', 'db', 'Only on a miss: read the row from the database.'], ['app', 'p2', 'Store it for 60 seconds, plus a few random seconds, so that many keys do not expire together.']] },
      { n: 'Change an item', steps: [['app', 'db', 'The user changes the name. The app writes to the database first.'], ['app', 'p3', 'Then it deletes the key in the cache. This key happens to live on main 3. The next reader will fetch the new value.'], ['db', 'inv', 'The change also appears in the change list of the database.'], ['inv', 'p3', 'The listener deletes the key again. This covers the case where the app crashed between the two steps.']] },
      { n: 'Main 1 dies', steps: [['p1', 'p2', 'Main 2 and main 3 get no answer from main 1 for 15 seconds. A majority agrees that it has failed.'], ['app', 'p1', 'During this time, requests for slots 0 to 5460 fail quickly because of a short timeout.'], ['app', 'db', 'The app reads these items from the database, with a limit on how many may ask at once.'], ['p1', 'r1', 'The main machines vote for replica 1. It now owns the slots. The newest changes that were not copied are lost.'], ['app', 'p2', 'The client asks main 2 and gets MOVED with the new address. It updates its map and works normally again.']] }
    ]
  },
  deep: [
    { t: 'Slots: how everyone knows where a key lives', h: `<p>The first idea, <code>hash(key) % machines</code>, moves almost every key when the number of machines changes. For a cache that means it is empty exactly when you were growing because of high traffic.</p><p>Redis Cluster puts a fixed layer in between. A key always belongs to the same one of <b>16,384 slots</b>: <code>CRC16(key) mod 16384</code>. Only the table "slot → machine" changes. To add a machine, you move some slots to it, one at a time, while everything keeps running. It solves the same problem as [[consistent-hashing]], with a table in place of a ring.</p><p>Clients keep a copy of the table. If it is out of date, the machine answers <code>MOVED</code> with the right address, and the client corrects itself. While a slot is being moved, there is a second answer, <code>ASK</code>: "try there for this one request, but do not change your table yet".</p><p>The price: commands with several keys work only if all keys are in the same slot. With braces you can force that. Only the part inside is hashed, so <code>cart:{42}</code> and <code>user:{42}</code> live together. Do not put everything under one tag, or you have built one overloaded machine.</p>`, code: `function slotOf(key) {
  const open = key.indexOf('{');
  if (open >= 0) {
    const close = key.indexOf('}', open + 1);
    if (close > open + 1) key = key.slice(open + 1, close); // only the tag
  }
  return crc16(key) % 16384;
}
const machine = slotMap[slotOf('cart:{42}')];  // same machine as user:{42}` },
    { t: 'Making room: expiry and eviction', h: `<p>Two different things remove keys, and beginners mix them up. <b>Expiry</b> removes a key because its time is over. <b>Eviction</b> removes a key that is still valid because memory is full.</p><p>For expiry, a timer for each of 200 million keys would be wasteful. Redis uses two simple tricks. When you read a key, it checks the time and deletes it if it is too old. And several times a second, it looks at a few random keys with a lifetime and deletes the expired ones.</p><p>For eviction, a perfect "least recently used" order needs a linked list through all keys, with extra memory and work on each read. Redis takes a <b>sample</b> instead: look at 5 random keys and remove the one that was not used for the longest time. With 10 samples the result is very close to the perfect one. This is a lovely lesson: an approximate answer, good enough, for almost nothing.</p><ul><li><code>allkeys-lru</code> is a good default for a cache.</li><li><code>allkeys-lfu</code> counts how <em>often</em> keys are used. Better if a nightly job reads a million old items once and would push out your popular ones.</li><li><code>noeviction</code> returns errors when full. Use it when the data must not disappear.</li></ul>` },
    { t: 'Invalidation, and the race nobody sees coming', h: `<p>The database changes. What do you do with the cached copy? The common answer: <b>write to the database, then delete the key</b>. Why delete and not update? If two writers finish in a different order in the cache than in the database, the cache keeps the wrong value. A delete has no such order.</p><p>Even so, this can happen:</p><ol><li>Reader R misses and reads the old price, 10, from the database.</li><li>Writer W changes the price to 12 and deletes the key.</li><li>R, a little slow, now stores 10 in the cache.</li></ol><p>The cache is wrong until the key expires. It is rare, but with billions of reads, rare things happen every day. Your options:</p><ul><li>A short lifetime, which limits the damage. Always do this.</li><li>Delete again a moment later, which our change listener does.</li><li>A <b>lease</b>, as described by Facebook for its memcache system. On a miss, the reader receives a token. A delete cancels the token. When R comes back with a cancelled token, its value is refused.</li></ul><p>The same token solves the stampede: the server gives it to only one reader at a time, and the rest wait a moment. Facebook reports that this cut the highest database load for a set of sensitive keys from 17,000 to 1,300 queries a second. See [[cache-invalidation]].</p>` },
    { t: 'One key that is too popular', h: `<p>A famous person posts something and one key gets 200,000 reads a second. Slots do not help, because one key is always in one slot on one machine. Redis runs commands one after the other on a single thread, so that machine is full and <em>all</em> other keys on it become slow too.</p><p>From cheap to expensive:</p><ol><li><b>Keep it in the app for one second.</b> With 40 app servers, 200,000 reads become 40 reads a second. This solves most cases.</li><li><b>Read from replicas.</b> Twice or three times the capacity, with slightly older data.</li><li><b>Store it under ten names</b>, <code>post:9#0</code> to <code>post:9#9</code>, and read a random one. They land on different machines. But a delete must now remove all ten.</li></ol><p>You first have to <em>notice</em> it. Count the keys in each app server by taking a small sample, or use <code>redis-cli --hotkeys</code>, which needs an LFU policy.</p><p>The relative of the hot key is the <b>big key</b>. A list with five million entries that is read or deleted in one command blocks the machine for a long time. Split large values, and delete them with <code>UNLINK</code>, which frees the memory in the background.</p>` },
    { t: 'Where does this stand in CAP?', h: `<p>People say "Redis is AP" or "Redis is CP". Neither is quite right, and explaining why shows that you understand both letters. See [[consistency]].</p><p><b>It is not strictly consistent.</b> The main machine answers "OK" before the replica has the change. If it dies in that moment, a confirmed write is gone. The command <code>WAIT 1 100</code> waits up to 100 ms for one replica, which makes the loss less likely but not impossible.</p><p><b>It is not fully available either.</b> Suppose the network cuts main 1 and one app server off from everyone else. The large side waits for the timeout, 15 seconds by default, then promotes replica 1. The small side stops accepting writes after the same time, because it sees only a minority. Until then it accepted writes, and these are thrown away when the network heals.</p><p>So it gives up a little of both in exchange for speed. For a cache, that is a good deal: the truth is in the database, and losing a second of writes means a few extra misses. It is a bad deal for a lock that protects money. See [[distributed-locks]].</p>` }
  ],
  decisions: [
    { q: `How does a client find the right machine?`, options: [{ n: 'A client that knows the slot map', good: 'One network trip. Nothing in the middle.', bad: 'Each language needs a good client library.' }, { n: 'A proxy in front', good: 'Clients stay simple. Saves connections.', bad: 'One more hop and one more thing that can fail.' }], pick: 0, why: `We want less than a millisecond, and good cluster clients exist for all common languages.`, flip: `With thousands of small processes, each opening connections to every machine, a proxy that shares connections is worth the hop.` },
    { q: `What do we do with the cache on a write?`, options: [{ n: 'Delete the key', good: 'No ordering problem between writers.', bad: 'The next read is a miss.' }, { n: 'Write the new value too', good: 'The next read is a hit.', bad: 'Two writers can leave the older value behind.' }, { n: 'Only wait for expiry', good: 'No code at all.', bad: 'Old data for the whole lifetime.' }], pick: 0, why: `One extra miss costs a few milliseconds. A wrong value costs trust and hours of debugging.`, flip: `For data where a minute of delay is fine, such as a list of countries, expiry alone is simpler and enough.` },
    { q: `Does the main machine wait for the replica?`, options: [{ n: 'No', good: 'Answers in well under a millisecond.', bad: 'The last writes are lost when it dies.' }, { n: 'Yes, with WAIT', good: 'Far fewer lost writes.', bad: 'Slower, and still not a full guarantee.' }], pick: 0, why: `Losing a cached value causes a miss. That is what the database is for.`, flip: `If it holds sessions or baskets, where a loss logs people out, wait for one replica, or store them in a real database.` },
    { q: `Redis or Memcached?`, options: [{ n: 'Redis', good: 'Rich data types, replicas and failover included.', bad: 'Commands run on one thread per process.' }, { n: 'Memcached', good: 'Uses many CPU cores. Very simple.', bad: 'Only plain values. No replicas, no failover.' }], pick: 0, why: `We need counters, replicas and automatic failover. With Memcached we would have to build the last two ourselves.`, flip: `For plain values on large machines with many cores, Memcached is an excellent and simple choice.` }
  ],
  failures: [
    { if: `A main machine dies at peak.`, then: `For about 20 seconds, one sixth of the requests miss. The database goes from 25,000 to about 104,000 reads a second. Limit the number of database reads in progress, and show old or reduced content for the rest. If you have never tested this, assume it will hurt.` },
    { if: `Someone restarts the whole cluster without replicas, and everything is empty.`, then: `The database receives 500,000 reads a second and dies. Then the cache cannot fill, because the database is down. Let in 10% of the users first, and more as the hit rate climbs. Or warm the cache from a list of popular keys.` },
    { if: `A million keys were loaded at midnight with a lifetime of exactly one hour.`, then: `They all expire at 01:00:00 and the database gets a wave every hour. Add a random extra time, such as 3,600 seconds plus 0 to 600.` },
    { if: `Two of the three main machines are in the same building, and it loses power.`, then: `One main machine is left. It cannot form a majority, so no replica is promoted and the cluster stops. Put main machines in three buildings, and each replica in a different building from its main machine.` },
    { if: `A developer runs <code>KEYS *</code> on the live system.`, then: `It walks through tens of millions of keys on the only command thread, and everything waits for seconds. Use <code>SCAN</code>, which works in small steps, and forbid dangerous commands for normal users.` },
    { if: `The delete after a database write fails because of a network error.`, then: `The cache shows the old value. The change listener deletes the key a moment later, and if that fails too, the 60 second lifetime ends the problem.` }
  ],
  mistakes: [
    { m: `Adding a cache before measuring.`, fix: `First check whether an index solves it. A cache adds old data and a new way to fail.` },
    { m: `Storing keys without a lifetime.`, fix: `Always set one. It is your last defence when an invalidation is lost.` },
    { m: `Praising a 99% hit rate and forgetting the other side.`, fix: `At 99%, losing the cache multiplies the database load by 100. Say how you survive that.` },
    { m: `Deleting the key first and then writing to the database.`, fix: `A reader in between puts the old value back, and it stays. Write first, then delete.` },
    { m: `Thinking that more machines solve a hot key.`, fix: `One key is on one machine. Copy it, or keep it in the app for a second.` },
    { m: `Treating the replica as a backup.`, fix: `It copies mistakes too, within milliseconds. A wrong <code>FLUSHALL</code> empties both.` }
  ],
  lld: {
    zoom: `We open the <b>App server with cluster client</b> box. The Redis machines are a product we run, not code we write. The code that decides whether this design survives a bad day runs inside every app server: finding the owner of a key, following <code>MOVED</code> and <code>ASK</code>, the one-second copy for hot keys, letting only one request refill a missing key, and treating a failing shard as a miss without drowning the database. The database, the network connections and the hot-key cache library stay outside, behind interfaces or small classes.`,
    flow: [
      `App code calls <code>ReadThroughCache.get("user:42", loader)</code>. The loader is a function that reads the row from the database; the cache never knows SQL.`,
      `<code>LocalHotCache</code> is checked first. For the few very hot keys, the answer comes from the app's own memory and the request is done.`,
      `Otherwise <code>ClusterClient.get</code> computes the slot with <code>Slots.slotOf</code>, asks <code>SlotMap</code> for the owner and sends the <code>Command</code> on that machine's <code>NodeConnection</code>.`,
      `If the machine answers <code>MOVED</code>, the client fixes that slot in <code>SlotMap</code>, starts one full refresh in the background, and tries the new owner. If it answers <code>ASK</code>, it goes there once without changing the map.`,
      `On a miss, or when the shard does not answer within 50 ms, <code>ReadThroughCache</code> checks <code>inFlight</code>: if another thread is already loading this key, it waits for that answer.`,
      `The one thread that loads must first take a permit from a <code>Semaphore</code>. No permit means the database is at its limit, and the caller shows reduced content.`,
      `It stores the value with a lifetime of 60 seconds plus up to 10 random seconds, and hands the same answer to every waiting thread.`
    ],
    classes: [
      { n: 'ReadThroughCache', kind: 'class', role: `What app code uses. It joins the cache-aside steps with the three protections from the page: hot keys, one refill per key, and a limit on database reads.`, has: ['ClusterClient cluster', 'LocalHotCache local', 'Semaphore dbPermits', 'ConcurrentHashMap<String, CompletableFuture<Optional<String>>> inFlight', 'Duration ttl', 'int jitterSeconds'], does: ['Optional<String> get(String key, Function<String, Optional<String>> loadFromDb)', 'void invalidate(String key)'] },
      { n: 'LocalHotCache', kind: 'class', role: `The tiny cache inside the app: about 1,000 entries for one second. It keeps a value only if its sample says the key is hot. A wrapper around a library such as Caffeine.`, does: ['Optional<String> get(String key)', 'void offer(String key, String value)'] },
      { n: 'ClusterClient', kind: 'class', role: `Turns "GET user:42" into one trip to the right machine, and follows redirects when the map is out of date.`, has: ['SlotMap slots', 'Function<String, NodeConnection> connect', 'Map<String, NodeConnection> conns'], does: ['Optional<String> get(String key)', 'void set(String key, String value, long seconds)', 'void del(String key)', 'Reply execute(Command cmd)'] },
      { n: 'SlotMap', kind: 'class', role: `The client's copy of "slot to machine", 16,384 entries. Fixed one slot at a time on <code>MOVED</code>, and fully refreshed in the background.`, has: ['AtomicReferenceArray<String> owners', 'AtomicBoolean refreshing', 'Supplier<Map<Integer, String>> fetchAll', 'Executor background'], does: ['String ownerOf(int slot)', 'void moved(int slot, String node)'] },
      { n: 'Slots', kind: 'class', role: `One static method: CRC16 of the key, or of the part inside braces, modulo 16,384. The Java twin of the deep dive's <code>slotOf</code>.`, does: ['static int slotOf(String key)'] },
      { n: 'NodeConnection', kind: 'interface', role: `A pooled connection to one machine. Every call has a 50 ms limit and throws <code>CacheUnavailableException</code> after it.`, does: ['Reply send(Command cmd)', 'Reply sendAfterAsking(Command cmd)  // ASKING, then the command'] },
      { n: 'Command', kind: 'record', role: `One Redis command. The key is separate, because it decides the slot.`, has: ['String name', 'String key', 'List<String> args'] },
      { n: 'Reply', kind: 'interface', role: `A sealed set of answers. The compiler makes sure that <code>execute</code> handles redirects.`, has: ['record Value(String value)', 'record Nil()', 'record Ok()', 'record Moved(int slot, String node)', 'record Ask(int slot, String node)'] }
    ],
    patterns: [
      { p: '[[cache-patterns|Cache-aside]] as a small facade', where: 'ReadThroughCache', why: `Every team would otherwise write "look, miss, load, store" by hand, and half of them would forget the lifetime or the random extra seconds. One class gets it right once.` },
      { p: 'Single flight', where: 'inFlight in ReadThroughCache', why: `It is the stampede fix from step 5 of the evolution: when a popular key disappears, one thread per app server loads it and the others wait for the same answer.` },
      { p: '[[backpressure|Bulkhead]]', where: 'The Semaphore dbPermits', why: `The estimate says one empty shard raises database reads from 25,000 to about 104,000 a second. A fixed number of permits per app server turns that into fast "reduced content" answers instead of a dead database.` },
      { p: '[[structural-patterns|Proxy]]', where: 'ClusterClient in front of many NodeConnections', why: `App code talks to one object as if there were one Redis. Routing and redirects are hidden behind it, which is the pick "a client that knows the slot map".` }
    ],
    code: { lang: 'Java 21', src: `public final class ReadThroughCache {
  private final ClusterClient cluster;
  private final LocalHotCache local;
  private final Semaphore dbPermits;                      // e.g. 50 database loads at once
  private final ConcurrentHashMap<String, CompletableFuture<Optional<String>>> inFlight =
      new ConcurrentHashMap<>();
  private final Duration ttl; private final int jitterSeconds;  // 60 s, plus 0 to 10 s at random

  public ReadThroughCache(ClusterClient c, LocalHotCache l, int permits, Duration ttl, int jitter) {
    this.cluster = c; this.local = l; this.dbPermits = new Semaphore(permits);
    this.ttl = ttl; this.jitterSeconds = jitter;
  }

  public Optional<String> get(String key, Function<String, Optional<String>> loadFromDb) {
    Optional<String> hot = local.get(key);                // 1. the one-second copy
    if (hot.isPresent()) return hot;
    try {
      Optional<String> cached = cluster.get(key);         // 2. one trip to the owner
      if (cached.isPresent()) { local.offer(key, cached.get()); return cached; }
    } catch (CacheUnavailableException e) {               // failing over: treat it as a miss
    }
    CompletableFuture<Optional<String>> mine = new CompletableFuture<>();
    CompletableFuture<Optional<String>> running = inFlight.putIfAbsent(key, mine);
    if (running != null) return running.join();           // 3. someone is loading it: wait
    try {
      if (!dbPermits.tryAcquire()) throw new OverloadedException(key);  // caller degrades
      Optional<String> fresh;
      try { fresh = loadFromDb.apply(key); } finally { dbPermits.release(); }
      fresh.ifPresent(v -> store(key, v));
      mine.complete(fresh);                               // wakes every waiting thread
      return fresh;
    } catch (RuntimeException e) {
      mine.completeExceptionally(e);                      // waiters fail too, never hang
      throw e;
    } finally {
      inFlight.remove(key, mine);                         // only our own entry
    }
  }

  /** Call after the database write has committed. Write first, then delete. */
  public void invalidate(String key) { cluster.del(key); }

  private void store(String key, String value) {
    long seconds = ttl.toSeconds() + ThreadLocalRandom.current().nextInt(jitterSeconds + 1);
    try { cluster.set(key, value, seconds); }
    catch (CacheUnavailableException e) { /* the next reader tries again */ }
  }
}

public final class ClusterClient {
  private static final int MAX_REDIRECTS = 5;
  private final SlotMap slots;
  private final Function<String, NodeConnection> connect;  // "10.0.0.12:6379" -> lazy pool
  private final Map<String, NodeConnection> conns = new ConcurrentHashMap<>();

  public ClusterClient(SlotMap s, Function<String, NodeConnection> c) { slots = s; connect = c; }

  public Optional<String> get(String key) {
    return switch (execute(new Command("GET", key, List.of()))) {
      case Reply.Value v -> Optional.of(v.value());
      case Reply.Nil n -> Optional.empty();
      case Reply other -> throw new IllegalStateException("unexpected " + other);
    };
  }
  public void set(String key, String value, long seconds) {
    execute(new Command("SET", key, List.of(value, "EX", Long.toString(seconds))));
  }
  public void del(String key) { execute(new Command("DEL", key, List.of())); }

  Reply execute(Command cmd) {
    String node = slots.ownerOf(Slots.slotOf(cmd.key()));
    boolean asking = false;
    for (int i = 0; i < MAX_REDIRECTS; i++) {
      NodeConnection c = conns.computeIfAbsent(node, connect);
      Reply r = asking ? c.sendAfterAsking(cmd) : c.send(cmd);   // 50 ms limit inside
      switch (r) {
        case Reply.Moved m -> {                           // new owner for good: fix the map
          slots.moved(m.slot(), m.node());
          node = m.node(); asking = false;
        }
        case Reply.Ask a -> { node = a.node(); asking = true; }  // slot is moving: once only
        default -> { return r; }
      }
    }
    throw new CacheUnavailableException("too many redirects for " + cmd.key());
  }
}

public final class SlotMap {
  private final AtomicReferenceArray<String> owners = new AtomicReferenceArray<>(16_384);
  private final AtomicBoolean refreshing = new AtomicBoolean();
  private final Supplier<Map<Integer, String>> fetchAll;  // CLUSTER SHARDS on any live node
  private final Executor background;

  public SlotMap(Supplier<Map<Integer, String>> fetchAll, Executor background) {
    this.fetchAll = fetchAll; this.background = background;
    fetchAll.get().forEach(owners::set);                  // the first full map, at start
  }

  public String ownerOf(int slot) { return owners.get(slot); }

  public void moved(int slot, String node) {
    owners.set(slot, node);                               // this request can go on at once
    if (refreshing.compareAndSet(false, true))            // after a failover 5,461 slots move:
      background.execute(() -> {                          // one full refresh, not 5,461 redirects
        try { fetchAll.get().forEach(owners::set); } finally { refreshing.set(false); }
      });
  }
}` },
    conc: `<p>One <code>ReadThroughCache</code> serves every request thread of the app server, so all its shared state is built for that.</p><ul><li><code>inFlight</code> is a <code>ConcurrentHashMap</code>. <code>putIfAbsent</code> is atomic, so of 300 threads that miss <code>user:42</code> together, exactly one gets <code>null</code> back and loads. <code>remove(key, mine)</code> removes only our own future, never a newer one.</li><li>The <code>Semaphore</code> counts database loads in progress without a lock around the load itself.</li><li><code>SlotMap</code> uses an <code>AtomicReferenceArray</code>, so a slot fixed by one thread is seen by the next. The <code>AtomicBoolean</code> lets one thread start the full refresh while others keep working with the old map.</li></ul><p>A stale map is never dangerous, only slower: the server owns the truth and answers <code>MOVED</code>. Single flight works per process, so with 40 app servers a hot miss still costs up to 40 database reads. Cutting that further needs the lease on the server side from the invalidation deep dive.</p>`,
    extend: `<p>The second twist, prices at most 1 second old, needs a version check on refill: <code>store</code> would send a small script that writes only if the cached version is older. That changes one private method. A proxy instead of a smart client, the flip of the first decision, is a new <code>NodeConnection</code> that always talks to the proxy and never sees <code>MOVED</code>; <code>ReadThroughCache</code> does not notice. This is dependency inversion from [[solid]]: the app depends on <code>ReadThroughCache</code>, not on Redis.</p><p>What we did not build: generics and serializers for every value type, a pluggable eviction policy for the local cache, or our own connection pool. Values are JSON strings here, and pools and local caches are solved problems in good libraries.</p>`,
    test: `<p><code>ReadThroughCache</code> takes a fake <code>ClusterClient</code> (a map that can be told to throw <code>CacheUnavailableException</code>), a fake <code>LocalHotCache</code> and a loader that counts its calls.</p><ul><li>A hit in Redis never calls the loader.</li><li>A failing shard falls through to the loader and still returns the value.</li><li>With 0 permits, a miss throws <code>OverloadedException</code> instead of calling the loader.</li><li>The stored lifetime is between 60 and 70 seconds.</li></ul><p>The concurrency test: a loader that blocks on a latch, 100 threads calling <code>get</code> for one key, then release the latch. The loader ran once and all 100 got the same value. For <code>ClusterClient</code>, a fake connection answers <code>MOVED</code> once, and the test checks that the second call goes straight to the new node. Finally, an integration test against a real three-machine Redis Cluster in containers, killing one main machine in the middle.</p>`
  },
  twists: [
    { q: `Now the product team wants to keep shopping baskets only in the cache, with no database behind them.`, a: `Go back to Ask. The clarify answer "everything can be read again from a database" is no longer true, so for baskets this is not a cache any more. The pick "the main machine does not wait for its replica" flips, as its flip said: losing the last second of writes empties someone's basket. Either baskets use WAIT for one replica and Redis writes to disk every second, which makes loss rare but still possible in a failover, or baskets go to a real database with Redis in front. For anything a customer would be angry to lose, I choose the second. Eviction must never remove a basket either, so baskets need their own machines with eviction switched off. Slots, clients and all other keys stay.` },
    { q: `Now prices shown anywhere must never be more than 1 second old.`, a: `Go back to Ask, then Go deep. The 60 second lifetime was the safety net for a lost invalidation. A 1 second lifetime would make nearly every price read a miss, so the safety must come from elsewhere. The change listener becomes the main path, not the backup: it follows the database log in order, and each cached price carries its database version, so a late refill with an old value cannot win. Lag in the listener becomes an alarm, and when it passes a second, price reads skip the cache and go to the database. The one-second copy in the app servers must go for prices, because it alone would break the rule. Slots, replicas and eviction stay.` },
    { q: `Now the budget allows only a quarter of the memory we planned.`, a: `Go back to Size. 120 GB becomes 30 GB, which cannot hold 200 million items. The hit rate falls, and the estimate shows the price: each point of hit rate lost adds 5,000 reads a second to the database. So be selective. Measure which keys are really read again and cache only those, since most traffic goes to a small share of items. Compress large values. For plain values, consider a cache that keeps hot items in memory and the rest on fast SSD, such as Memcached with its disk extension: far cheaper per gigabyte, a little slower, and it flips the Redis pick for those keys. Fewer machines also means each failure empties a larger share, so the limit on database reads matters more.` }
  ],
  pitch: `The cache holds about 120 gigabytes over six main machines, each with a replica in another building. Every key belongs to one of 16,384 slots, and clients know which machine owns each slot, so a read takes one trip. Each key has a lifetime, and when memory is full, Redis removes roughly the least recently used keys. On a change, we write to the database first and then delete the key, and a listener on the database changes deletes it again in case the first delete was lost. Copying to replicas is asynchronous, so we can lose the last moment of writes, which is fine for a cache. Hot keys are kept in the app servers for one second. The main risk is the database: if one shard is empty, it gets four times its normal load, so we limit parallel reads and test that case.`,
  asks: [
    { q: `Why is Redis fast if it uses only one thread for commands?`, a: `The work per command is tiny, a lookup in memory. Most of the time goes to the network, not the CPU. With one thread there are no locks, so every command is atomic for free. Newer versions use extra threads for reading and writing the network. To use more cores, I run more shards.` },
    { q: `What happens to requests during the 20 seconds of a failover?`, a: `Requests for those slots fail. I set a short timeout, about 50 ms, and treat a failure as a miss, with a limit on database reads. The other five sixths of the keys are not affected.` },
    { q: `Could you use this as a database?`, a: `You can write to disk and run replicas, and some people do for small data. But confirmed writes can be lost during a failover. I would do it for things that can be rebuilt, such as leaderboards, and not for orders.` },
    { q: `How would you find out that the cache shows wrong data?`, a: `I would take a small sample of reads, compare the cached value with the database in the background, and chart the share that differs. Without such a check, you hear about it from customers.` },
    { q: `How do you grow from six to eight main machines?`, a: `Start two empty ones, then move slots to them a few at a time, during quiet hours. Keys stay readable while they move. I expect a slightly higher latency and watch it, and I stop if it goes too far.` },
    { q: `How do you choose the lifetime?`, a: `I ask how long old data is acceptable if everything else fails. That is the upper limit. Then I check the hit rate: if going from 60 to 300 seconds only raises it from 95 to 95.5 per cent, I keep the shorter one.` },
    { q: `What about two regions?`, a: `Each region gets its own cache next to its own database copy. I would not copy the cache itself. The danger is that the delete arrives before the database change does, so a reader puts the old value back. So the listener in each region should follow the local database copy.` }
  ],
  quiz: [
    { q: `The hit rate is 95%. What happens to the database load if the whole cache is lost?`, o: ['It grows by the missing 5%', 'It doubles', 'It becomes 20 times higher', 'It stays the same'], a: 2, why: `The database normally sees 5% of the reads. Without the cache it sees 100%, which is 20 times as much.` },
    { q: `Why are there slots between keys and machines?`, o: ['To move data without changing the keys', 'To keep the keys in sorted order on disk', 'To make values smaller', 'To encrypt the traffic'], a: 0, why: `A key's slot never changes. Only the owner of a slot changes, so growing moves a few slots and not everything.` },
    { q: `What is the safest order when data changes?`, o: ['Delete the key, then write to the database', 'Write the new value to the cache only', 'Both at the same time', 'Write to the database, then delete the key'], a: 3, why: `If you delete first, a reader can fetch the old row and store it again before your write lands.` },
    { q: `A key is at its lifetime of 60 seconds, but memory is full after 20 seconds. What may happen?`, o: ['It is kept, because it is still valid', 'It is evicted early', 'The lifetime is extended', 'Redis writes it to the replica only'], a: 1, why: `A lifetime is a maximum and not a promise. When memory is full, valid keys are removed too.` },
    { q: `Main 1 says OK to a write and dies before copying it. Replica 1 takes over. What about the write?`, o: ['It is lost', 'The client library repeats it', 'The other main machines have it', 'It returns when main 1 restarts'], a: 0, why: `Copying is asynchronous. When the old machine returns, it becomes a replica and takes over the data of the new main machine.` },
    { q: `One key gets 200,000 reads a second. Which fix is the cheapest?`, o: ['Add ten machines', 'Give the key a much longer lifetime', 'Keep it in the app for a second', 'Move to a faster database'], a: 2, why: `Each app server then asks once a second. More machines do not help, because the key is still on only one of them.` }
  ],
  recap: [`A cache is an optimisation that turns into a dependency. Know what happens on the day it is empty.`, `Put a fixed layer between keys and machines, so that you can move data without changing the keys.`, `A random sample can be nearly as good as a perfect order, at a fraction of the cost.`, `After a change: write the truth first, then delete the copy, and always have a time limit.`, `Splitting data does not split one popular key.`, `Do not say "AP" or "CP". Say what is lost, and when.`],
  sources: [
    { t: 'Redis Cluster specification', u: 'https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/' },
    { t: 'Redis docs: key eviction', u: 'https://redis.io/docs/latest/develop/reference/eviction/' },
    { t: 'Scaling Memcache at Facebook (paper, 2013)', u: 'https://www.usenix.org/conference/nsdi13/scaling-memcache-facebook' },
    { t: 'Redis docs: the WAIT command and what it guarantees', u: 'https://redis.io/docs/latest/commands/wait/' },
    { t: 'Hello Interview: Design a distributed cache', u: 'https://www.hellointerview.com/learn/system-design/problem-breakdowns/distributed-cache' }
  ]
});
