SD.q({
  id: 'likes-counter',
  story: `Think of counting the visitors of a huge concert. If one person with one notebook stands at one door, the queue reaches the next town. So you open twenty doors, and each has its own person with a counter. Every minute someone walks past all of them, adds up the numbers and writes the total on a board. The board is a few seconds old, and nobody minds. But each door also looks at the ticket, so that nobody is counted twice.`,
  core: `A like looks like the smallest feature there is: add 1 to a number. But when a star posts, thousands of people want to change <b>the same number in the same second</b>, and a database changes one row one step at a time. At the same time each person may count only once, however often they tap. And a million people who are looking at the post expect the number to move. Each of these three is easy alone. Together they need a small system.`,
  clarify: [
    { q: `Must the number be exact?`, a: `Not at once. It may be a few seconds behind, and large numbers are shown rounded, such as 1.2M. In the end it must be right.`, why: `The delay allows us to collect likes and add them in groups. This one answer makes the problem solvable at low cost.` },
    { q: `Can a person like a post more than once?`, a: `No. One like per person and post. They can take it back.`, why: `So we need a record of <em>who</em> liked what. A number alone cannot tell a new like from a double tap.` },
    { q: `Must my own like be visible to me immediately?`, a: `Yes. The heart turns red at once and stays red when I reload.`, why: `"Did I like it?" must be exact, while "how many?" may be old. These are two questions with two different answers.` },
    { q: `How extreme is a celebrity post?`, a: `100 million followers, of whom 3% like it within the first 10 minutes.`, why: `That is 5,000 changes a second to one number, and it decides how we count.` },
    { q: `Do we need live updates without reloading?`, a: `Yes, for people who have the post open. Every 2 seconds is fine.`, why: `We only push to those who are looking, and only a small number of times.` },
    { q: `Do we show who liked it?`, a: `A list of recent ones, loaded when somebody opens it.`, why: `It is a separate, rare question. It should not make every like more expensive.` }
  ],
  fr: [`Like a post, and take the like back.`, `Show the number of likes on every post.`, `Show whether I have liked it.`, `Update the number on screen while someone is looking at the post.`],
  out: [`Choosing which posts to show (see [[q:social-feed|social feed]])`, `Finding bought or fake likes`, `The notification "Ana liked your post" (see [[q:notification-system|notifications]])`, `Other reactions, which are the same design with one more column`],
  nfr: [
    { k: 'Response', v: 'A tap is confirmed in under 200 ms for 99%', why: 'The heart turns red before that, in the app. The server must follow quickly, so that a failure can be shown.' },
    { k: 'Uniqueness', v: 'One person never counts twice', why: 'Otherwise anyone could raise a number by tapping quickly, and the number becomes worthless.' },
    { k: 'Freshness', v: 'The shown number is less than 5 seconds old for 99%', why: 'A live number should feel alive. Nobody can check whether it is exact to the second.' },
    { k: 'Availability', v: '99.95%. If the count is missing, show the post without it', why: 'A heart is decoration. It must never stop a post from loading.' }
  ],
  est: {
    inputs: [
      { k: 'day', l: 'Likes per day, all posts', v: 2e9, min: 1e4, max: 1e11 },
      { k: 'fol', l: 'Followers of one star', v: 1e8, min: 1e3, max: 1e9 },
      { k: 'pct', l: 'Share who like within 10 minutes, in %', v: 3, min: 0.1, max: 50 },
      { k: 'row', l: 'Changes per second that one row can take', v: 500, min: 10, max: 10000 },
      { k: 'view', l: 'People looking at that post now', v: 1e6, min: 10, max: 5e7 },
      { k: 'secs', l: 'Seconds between two live updates', v: 2, min: 1, max: 60 }
    ],
    rows: [
      { l: 'Likes per second, average, all posts', f: v => v.day / 86400, n: 'Spread over many millions of posts. This is an ordinary load for a sharded database.' },
      { l: 'Likes per second on the star\'s post', f: v => v.fol * v.pct / 100 / 600, n: 'All of them want to change one number.' },
      { l: 'Rows needed if each like updates a row', f: v => Math.ceil(v.fol * v.pct / 100 / 600 / v.row), u: 'rows', n: 'Real limits depend on the database. Measure yours before you trust the number 500.' },
      { l: 'Live messages per second, one per like', f: v => v.fol * v.pct / 100 / 600 * v.view, n: 'Each like sent to each person who looks at the post. Not possible.' },
      { l: 'Live messages per second, with the total every few seconds', f: v => v.view / v.secs, n: 'Ten thousand times less, and it looks the same on the screen.' },
      { l: 'Storage for a year of likes', f: v => v.day * 365 * 40, u: 'B', n: 'About 40 bytes each: who, what and when. Indexes and copies come on top.' }
    ],
    so: `The total of 23,000 likes a second is not the problem, because it is spread over many rows. <b>The problem is 5,000 a second on one row.</b> So we split that number in parts and collect likes in groups. For the live view, sending each like to each viewer would be 5 billion messages a second. Sending only the newest total every 2 seconds makes it 500,000, which a handful of servers can do.`
  },
  api: [
    { sig: `PUT /v1/posts/{postId}/like\n-> 200 { "liked": true }\n\nDELETE /v1/posts/{postId}/like\n-> 200 { "liked": false }`, d: `<code>PUT</code> means "it should be liked" and not "add one". Ten taps or a repeated request end in the same state. A <code>POST /like</code> that flips the state would be wrong half of the time after a retry. See [[idempotency]].` },
    { sig: `GET /v1/posts/{postId}\n-> 200 { ..., "likes": 1204331, "likedByMe": true }`, d: `The count comes from a cache. <code>likedByMe</code> comes from the record of likes. The app turns 1204331 into "1.2M".` },
    { sig: `GET /v1/counts/stream?posts=77,78,81\n-> text/event-stream\n   data: { "77": 1204331 }`, d: `The app opens one stream for the posts on the screen. Every message has the <b>whole number</b> and not "+12", so a lost message is corrected by the next one.` },
    { sig: `GET /v1/posts/{postId}/likers?cursor=...`, d: `The list of people, newest first. It is read from its own table, and only when somebody opens it.` }
  ],
  data: [
    { t: 'likes', store: 'Database, sharded by user_id', cols: [['user_id, post_id', 'primary key', 'One row for each person and post. This is the rule "only once"'], ['created_at', 'timestamp']], why: `Sharding by <em>user</em> is the key idea. The 5,000 people who like the star's post live on many different shards, so their writes do not meet. "Which of these 20 posts did I like?" reads one shard.` },
    { t: 'like_events', store: 'Event log (Kafka), 64 partitions', cols: [['user_id', 'key', 'Decides the partition'], ['post_id', 'bigint'], ['change', '+1 or -1']], why: `Written only if a row in <code>likes</code> really changed. The key is the user and not the post. With the post as key, one star would fill one partition.` },
    { t: 'count_parts', store: 'Key-value store or PostgreSQL', cols: [['post_id, partition', 'primary key'], ['likes', 'bigint', 'The part of the count from this partition'], ['applied_offset', 'bigint', 'The last event that is included']], why: `Each part is written by only one worker, so nobody fights over it. <code>applied_offset</code> stops an event from being counted twice after a crash.` },
    { t: 'count:{post_id}', store: 'Redis', cols: [['value', 'integer', 'The sum of all parts']], why: `What everybody reads. If it is lost, add up the parts again.` },
    { t: 'likers', store: 'Wide-column store', cols: [['post_id, bucket', 'partition key', 'The bucket spreads busy posts'], ['created_at, user_id', 'sort key']], why: `The same facts, sorted by post. It is filled from the event log and may be some seconds behind.` }
  ],
  evolve: [
    { n: 'Count the rows', how: `Insert a row in <code>likes</code> and show <code>SELECT COUNT(*) WHERE post_id = 77</code>. It is always right, and for a small site it is all you need.`, breaks: `Counting 3 million rows for each view takes seconds. The post is viewed much more often than it is liked.` },
    { n: 'Store the number next to the post', how: `In one transaction: insert the like and add 1 to <code>posts.like_count</code>. Reading is free now.`, breaks: `At 5,000 likes a second, all transactions wait for the lock on one row. The waiting ones use up the database connections, and then <em>unrelated</em> pages fail as well.` },
    { n: 'Split the number into parts', how: `Keep 20 rows for the post and add 1 to a random one. The count is the sum of them. This is called a sharded counter.`, breaks: `It works, and many products stop here. But each like is still a separate write, every post needs extra rows, and 20 million quiet posts do not need them.` },
    { n: 'Count from a log, in groups', how: `The like is saved as a row. An event goes in a log. Workers read the log, add up one second of events for each post, and write one update: "post 77, +80".`, breaks: `The number is right, but people must reload the page to see it move.` },
    { n: 'Push the total to those who look', how: `Every second or two, a publisher adds up the parts of posts that changed, updates the cache and sends the new total to the servers whose viewers have the post open.`, breaks: `Good for billions of likes a day. What comes next is finding fake likes, and running it in several regions, where each counts its own part.` }
  ],
  diagram: {
    nodes: [
      { id: 'phone', l: 'Phone app', kind: 'client', c: 0, r: 1.5, d: `Turns the heart red immediately and adds 1 to the number on its own screen. If the server refuses, it goes back. The API gateway in front of the services is left out here.`, x: `If the tap was not sent, the app repeats it later. Sending "liked" twice does no harm.` },
      { id: 'like', l: 'Like service', kind: 'service', c: 1.2, r: 0.4, d: `Saves or deletes the row for this person and post. It does not touch any counter, so it is equally fast for a star and for your cousin.`, x: `Other copies take over. If all are down, hearts cannot be changed, and everything else works.` },
      { id: 'likes', l: 'Likes database', kind: 'db', c: 2.5, r: 0.4, d: `The truth: who likes what. Sharded by user, so that a popular post does not become a popular shard.`, x: `People on this shard cannot like until a replica takes over. All counts stay visible.` },
      { id: 'log', l: 'Like events', kind: 'queue', c: 3.8, r: 0.4, d: `Gets one event for each real change, read from the change log of the database. It keeps events for days, so counting can be repeated.`, x: `Likes are saved and counts stand still. When it returns, the database change log fills it up, and the counts catch up.` },
      { id: 'add', l: 'Counting workers', kind: 'worker', c: 3.8, r: 1.5, d: `Each reads some partitions of the log, adds up one second of changes for each post, and writes one update per post.`, x: `Another worker takes over the partition. It continues after the offset that is stored with each count, so nothing is counted twice.` },
      { id: 'parts', l: 'Count parts', kind: 'db', c: 3.8, r: 2.7, d: `One row per post and partition. The real count is the sum. Quiet posts have one or two rows, and the star's post has 64.`, x: `The shown numbers stop moving. The cache still has the last total.` },
      { id: 'pub', l: 'Count publisher', kind: 'worker', c: 2.5, r: 2.7, d: `Every second it takes the posts that changed, adds up their parts and sends the total to the cache and to the live channel.`, x: `Numbers stand still for some seconds until another copy takes over. Nothing is lost, as it only adds up what is stored.` },
      { id: 'cache', l: 'Count cache', kind: 'cache', c: 2.5, r: 1.5, d: `The newest total of each post in Redis. Very popular ones are also kept in the memory of each server for a second.`, x: `Read the parts from the database for a while, with a limit. Or show the post without a number.` },
      { id: 'post', l: 'Post service', kind: 'service', c: 1.2, r: 1.5, d: `Delivers posts, with the number from the cache, and the answer to "did I like it?" from the likes database.`, x: `Other copies take over. It keeps no state.` },
      { id: 'bus', l: 'Live channel\nby post', kind: 'queue', c: 1.9, r: 3.7, d: `Publish and subscribe. It passes the new total to the servers that have viewers for this post.`, x: `No live movement. The app asks for the count every 30 seconds instead.` },
      { id: 'edge', l: 'Stream servers', kind: 'service', c: 1.2, r: 2.7, d: `Hold the open connections of people who are looking. They send the newest total at most every 2 seconds.`, x: `The app reconnects to another server and gets the current total at once. It does not need what it missed.` }
    ],
    edges: [['phone', 'like', 'like, undo'], ['like', 'likes', 'one row'], ['likes', 'log', 'changes', 1], ['log', 'add', 'read', 1], ['add', 'parts', '+80 at once'], ['parts', 'pub', 'sum'], ['pub', 'cache', 'new total'], ['phone', 'post', 'open post'], ['post', 'cache', 'how many?'], ['post', 'likes', 'did I?'], ['pub', 'bus', 'new total', 1], ['bus', 'edge', 'to viewers', 1], ['phone', 'edge', 'live stream']],
    flows: [
      { n: 'Like a star\'s post', steps: [['phone', 'like', 'Ana taps the heart. It turns red on her phone before the request arrives.'], ['like', 'likes', 'The row (Ana, post 77) is inserted on Ana\'s shard. If it already exists, nothing happens and there is no event.'], ['phone', 'like', 'Ana gets "liked: true" after a few milliseconds.'], ['likes', 'log', 'The new row appears in the log as "+1 for post 77".'], ['log', 'add', 'A worker sees 80 events for post 77 in its partition during this second.'], ['add', 'parts', 'It writes one update: add 80 to its part of post 77.'], ['parts', 'pub', 'The publisher adds up the 64 parts.'], ['pub', 'cache', 'The new total, 1,204,331, is in the cache.']] },
      { n: 'Watch the number move', steps: [['phone', 'post', 'Ben opens post 77.'], ['post', 'cache', 'The number comes from the cache.'], ['post', 'likes', 'One lookup on Ben\'s shard shows that he has not liked it.'], ['phone', 'edge', 'The app opens a live stream for the posts on his screen.'], ['pub', 'bus', 'A second later there is a new total for post 77.'], ['bus', 'edge', 'It goes to all servers with viewers for it.'], ['phone', 'edge', 'Ben\'s app receives the total and lets the digits roll up to it.']] },
      { n: 'A counting worker crashes', steps: [['log', 'add', 'Worker 3 has added up events 500 to 580.'], ['add', 'parts', 'It writes "+80, applied up to 580" in one step, and crashes before it tells the log.'], ['log', 'add', 'A new worker gets the partition. The log believes that 500 is the next one, so it sends 500 to 580 again.'], ['add', 'parts', 'The worker reads "applied up to 580", skips those events and continues with 581. The count is right.']] }
    ]
  },
  deep: [
    { t: 'Why one row is so slow', h: `<p>A database keeps counts correct by letting one transaction at a time change a row. The others wait for its lock. If your transaction takes 2 ms, including the confirmation from the disk, one row allows about 500 changes a second. A larger machine does not help much, because this is waiting and not computing.</p><p>At 5,000 a second the line grows by 4,500 every second. Each waiting request holds a database connection. After a moment all connections are used, and then the login page fails too, although it has nothing to do with likes. This is the part that beginners miss: <b>a hot row does not stay a local problem</b>.</p><p>The quick repairs, in order of effort:</p><ul><li><b>Keep the transaction short.</b> Change the counter in the last step, just before the commit.</li><li><b>Count in Redis.</b> <code>INCR</code> reaches over 100,000 a second on one key. But if Redis crashes, the last changes may be gone, so you need a way to recount.</li><li><b>Split the row.</b> With N parts you get about N times the speed. Firestore's documentation recommends exactly this pattern, and DynamoDB's calls it write sharding.</li><li><b>Group the changes.</b> One update of +80 costs the same as one of +1.</li></ul><p>We use the last two together.</p>` },
    { t: 'Counting each person once', h: `<p>Three things can make one like count twice: an impatient double tap, a repeated request after a lost answer, and an event that is delivered twice. They are stopped at two places.</p><p><b>At the row.</b> The primary key is <code>(user_id, post_id)</code>. We insert and look whether a row was really added. Only then is there an event. There is no "check first, then insert", because two requests could both see "not there yet".</p><p><b>At the counter.</b> The log delivers at least once. So each part of the count stores the offset of the last event it includes, and both are written in the same atomic step. After a crash, events up to that offset are skipped. Netflix describes a related idea for its counters: each change has an idempotency key, and totals are built from stored events in the background.</p><p>What about like, unlike, like in two seconds? The user's id is the key of the log, so these three changes stay in one partition and in order: +1, -1, +1.</p>`, code: `// One worker owns one partition, so only it writes these rows.\nasync function addUp(partition, events) {          // events in order of offset\n  const sums = new Map();\n  for (const e of events) {\n    let s = sums.get(e.postId);\n    if (!s) {\n      const row = await parts.get(e.postId, partition); // { likes, appliedOffset } or null\n      s = { add: 0, from: row ? row.appliedOffset : -1, to: -1 };\n      sums.set(e.postId, s);\n    }\n    if (e.offset <= s.from) continue;               // already counted before a crash\n    s.add += e.change;                              // +1 or -1\n    s.to = e.offset;\n  }\n  for (const [postId, s] of sums)\n    // One atomic step, and only if the row is still at s.from (an old, slow worker changes nothing).\n    if (s.to >= 0) await parts.addIfAt(postId, partition, s.from, s.add, s.to);\n  await log.commit(partition, events.at(-1).offset); // only after everything is stored\n}` },
    { t: 'Pushing a number to a million people', h: `<p>The first idea is to send each like to all viewers. That is 5,000 times 1 million each second. The way out is to notice what a number is: <b>the newest one makes all older ones useless</b>. So we may skip as many as we like.</p><ul><li><b>Send the total and not the change.</b> If a message is lost, the next one repairs it. With "+12" every loss would stay as an error on the screen.</li><li><b>At most every 2 seconds.</b> The app lets the digits roll from the old value to the new one, so it looks like constant movement.</li><li><b>Do not send what is not visible.</b> At 1.2 million likes the screen says "1.2M". It changes after another 100,000 likes. The server can format the number and send nothing while the text is the same. That removes nearly all messages for the largest posts.</li><li><b>Only to those who look.</b> The app subscribes to the posts on the screen and leaves them when they scroll away.</li></ul><p>The path is the same as for [[q:live-comments|live comments]]: one channel per post, and stream servers that pass one message on to many connections. But it is easier here, because nobody needs to catch up. After a break, the current total is all you want.</p><p>In a feed with 10 posts, live streams are often too much. Loading new counts when the person scrolls or returns is usually enough.</p>` },
    { t: 'The small lie on your own phone', h: `<p>Ana taps, and her phone shows 1,204 → 1,205. Two seconds later an update arrives from the server, which does not contain her like yet, and says 1,204. The number jumps back, and Ana thinks that her like was lost. She taps again and removes it.</p><p>This problem has a name: you cannot <b>read your own writes</b>. See [[consistency]]. Possible cures:</p><ul><li>The app remembers "my like is not included yet" and adds 1 to what the server says, until the number has passed its own or ten seconds are over.</li><li>The app never lets the number go down within the first seconds after a tap.</li></ul><p>It is not worth making the whole system stricter. One person's view can be corrected on that person's device.</p><p>The heart itself is different. <code>likedByMe</code> must be exact, since after a reload an empty heart is clearly wrong. It is read from the likes table, from the main copy or from a replica that is up to date. This is cheap, because it is one shard and one key.</p><p>So one small button has two levels of strictness. Asking "which part must be exact, and for whom?" is useful far beyond likes.</p>` },
    { t: 'Keeping the count honest over the years', h: `<p>A count that is built from changes can drift away from the truth. A bug adds twice, an operator repeats the wrong file, an account with a million likes is deleted. Nobody notices, because a wrong number looks just like a right one.</p><p>So keep the facts (the rows in <code>likes</code>) and treat the count as something that can be <b>calculated again</b>:</p><ul><li>A nightly job reads a copy of the likes, groups them by post and compares. For sharding by user this is a full scan, so do it in the data warehouse and not on the live database.</li><li>If the difference is more than, say, 0.1%, correct it and raise an alert. The alert is the important part. Silent repair hides the bug.</li><li>To correct, add the difference as an event. Do not overwrite the number, because new likes arrive while you calculate.</li></ul><p>Deleted accounts create a burst: one person, perhaps 200,000 likes to remove. Put them in a slow queue with low priority.</p><p>And the count of a deleted post? Simply ignore events for posts that no longer exist.</p>` }
  ],
  decisions: [
    { q: `Where is the number kept?`, options: [{ n: 'Count the rows on each read', good: 'Always exact. Nothing can drift.', bad: 'Too slow beyond some thousand likes per post.' }, { n: 'One number per post', good: 'Simple, and exact in the same transaction.', bad: 'One row limits a popular post to some hundred likes a second.' }, { n: 'Parts, filled from a log', good: 'No fights over rows, and few writes.', bad: 'A few seconds behind, with more pieces to run.' }], pick: 2, why: `5,000 likes a second on one post rules out the first two, and the delay was accepted in the requirements.`, flip: `If no post ever gets more than about 50 likes a second, take the second option. It is one line of SQL.` },
    { q: `By what do we shard the likes table?`, options: [{ n: 'By post', good: '"Who liked this?" and recounting are easy.', bad: 'A star\'s post makes one shard hot.' }, { n: 'By user', good: 'Writes spread evenly. "Did I like these 20?" is one lookup.', bad: 'Questions about a post need a second table.' }], pick: 1, why: `People are spread evenly and posts are not. Choose the key that has no celebrities.`, flip: `In a company tool, where every page shows the list of people who liked it and nothing goes viral, shard by post, or do not shard at all.` },
    { q: `What do we send to people who are watching?`, options: [{ n: 'Every change (+1)', good: 'Small messages.', bad: 'Far too many, and each lost one leaves an error.' }, { n: 'The total, every 2 seconds', good: 'A lost message repairs itself. The rate does not depend on the number of likes.', bad: 'Not truly instant.' }, { n: 'Nothing, the app asks', good: 'No open connections.', bad: 'Slower, and many requests with no news.' }], pick: 1, why: `A total makes loss harmless, and 2 seconds cannot be noticed with a rolling animation.`, flip: `For an ordinary feed, let the app ask when a post comes into view. Open the live stream only for the single post that fills the screen.` },
    { q: `Count in Redis or from a log?`, options: [{ n: 'Redis INCR', good: 'Very fast and immediate. Little to build.', bad: 'Not tied to the likes row, so a crash in between leaves a wrong count.' }, { n: 'Log and workers', good: 'Can be repeated and checked. Grouping reduces writes.', bad: 'More machinery and some delay.' }], pick: 1, why: `The log comes from the database's own changes, so a saved like cannot be forgotten.`, flip: `For views or hearts in a live show, where nobody checks the result, Redis alone is fine.` }
  ],
  failures: [
    { if: `The log or the counting workers stop for 20 minutes.`, then: `People can like as before, because the row is saved without them. Counts stand still. Afterwards the workers read about 30 million events. Grouping helps here: they write the sum per post, so they catch up quickly. Watch how far they are behind.` },
    { if: `The same events are read twice after a crash.`, then: `Each part knows the last offset it includes and skips what is older. Without this, every restart would add some likes that do not exist.` },
    { if: `The cache loses its data while the star's post is popular.`, then: `Thousands of requests a second look for the total at once. One request per server adds up the 64 parts, and the others wait for it or show no number. See [[cache-invalidation]]. The publisher writes the fresh total within a second or two anyway.` },
    { if: `A script sends 1,000 likes a second from one account.`, then: `Each post counts once for that account, so the damage per post is one like. A [[rate-limiting|rate limit]], for example 60 a minute, stops the rest. Thousands of fake accounts are a different problem. Mark them and remove their likes later by events.` },
    { if: `A million viewers lose their live stream because a server group restarts.`, then: `The apps reconnect after a random wait. Since they need only the current total, there is nothing to catch up, and the servers have that number in memory.` },
    { if: `A bug in a release counts each unlike as +1 for one hour.`, then: `The rows are right, so the truth still exists. Fix the bug, set the workers back to the offset before the release, restore the parts from a snapshot of that moment, and count again. This is why the log keeps events for several days.` }
  ],
  mistakes: [
    { m: `<code>UPDATE posts SET likes = likes + 1</code> for every like, at any size.`, fix: `It is fine for small sites. Say so, and then say at which rate it breaks and why.` },
    { m: `Reading the number, adding 1 in the code, and writing it back.`, fix: `A reads 10, B reads 10, both write 11. One like is gone. Let the database do the adding.` },
    { m: `Keeping only a number and no record of who liked.`, fix: `Then you cannot stop double likes, show the red heart or repair the count.` },
    { m: `Using the post id as the key of the log.`, fix: `The star's post then fills one partition, and you have the hot row again in a new place.` },
    { m: `A button that flips the state on the server.`, fix: `After a lost answer, the retry undoes the like. Send the wanted state.` },
    { m: `Pushing "+1" to every viewer.`, fix: `Send the newest total every few seconds. It is cheaper and repairs itself.` }
  ],
  lld: {
    zoom: `We open the <b>Counting workers</b> box. The like service only inserts a row, and the publisher only adds up parts. The workers are where a number can quietly become wrong: an event read twice after a crash, two workers holding the same partition for a moment during a rebalance, a like and an unlike in the same second. The deep dive sketched the adding loop; here we design the classes around it, so that ownership of a partition, the memory of offsets and the order "store, then commit" are each in one clear place. Kafka, the parts table and the publisher stay behind interfaces.`,
    flow: [
      `When the log assigns partition 17 to this machine, <code>CountingWorker.onAssigned(17)</code> creates a <code>PartitionCounter</code> for it and starts it on its own virtual thread.`,
      `<code>PartitionCounter.run()</code> calls <code>EventLog.poll(17, 1 second)</code> and gets about one second of <code>LikeEvent</code>s, in offset order.`,
      `<code>countBatch</code> gives each post in the batch a <code>PostSum</code>. It starts from the offset already stored in that post's part, taken from a small in-memory cache or, the first time, from <code>CountPartStore.get</code>. Events at or below that offset are skipped: they were counted before a crash.`,
      `For each post with new events, it calls <code>CountPartStore.addIfAt(post, 17, from, delta, to)</code>: "add 80 and move the offset to 580, but only if the offset is still 500". One write per post per second, however many likes.`,
      `If one of those writes finds a different offset, another worker got there first. The counter forgets its cached offsets, rewinds the partition to the last committed position, and counts again. Offsets make the repeat harmless.`,
      `When every sum is stored, it tells <code>ChangedPosts</code> which totals moved, so the publisher re-adds only those, and calls <code>EventLog.commit</code>. If the commit is refused because the partition now belongs to someone else, the counter stops.`
    ],
    classes: [
      { n: 'CountingWorker', kind: 'class', role: `One per machine. Turns "the log gave me partition 17" or "took it away" into starting or stopping one counter. Nothing else.`, has: ['Function<Integer, PartitionCounter> factory', 'Map<Integer, PartitionCounter> running'], does: ['void onAssigned(int partition)', 'void onRevoked(int partition)'] },
      { n: 'PartitionCounter', kind: 'class', is: 'Runnable', role: `The single writer for all count parts of one partition. Reads a second of events, adds them up per post, stores the sums, then commits.`, has: ['int partition', 'EventLog log', 'CountPartStore parts', 'ChangedPosts changed', 'Map<Long, Long> offsets  // LRU, 100,000 posts', 'volatile boolean owned'], does: ['void run()', 'void revoke()', 'void countBatch(List<LikeEvent> batch)'] },
      { n: 'LikeEvent', kind: 'record', role: `One real change of a like row, from the database's change log. The key in the log is the user, so one person's like, unlike, like stay in order.`, has: ['long offset', 'long userId', 'long postId', 'int change  // +1 or -1'], does: [] },
      { n: 'PostSum', kind: 'class', role: `The running sum for one post inside one batch. Small and mutable, because it never leaves the counter's thread.`, has: ['final long from', 'long delta', 'long to'], does: ['void add(LikeEvent e)', 'boolean isEmpty()'] },
      { n: 'CountPart', kind: 'record', role: `One stored row of <code>count_parts</code>: the part of the count from one partition, and how far it has counted.`, has: ['long likes', 'long appliedOffset'], does: [] },
      { n: 'CountPartStore', kind: 'interface', role: `The parts table. <code>addIfAt</code> is one conditional write, so a slow or old worker can never add the same events twice.`, does: ['Optional<CountPart> get(long postId, int partition)', 'boolean addIfAt(long postId, int partition, long expectedOffset, long delta, long newOffset)'] },
      { n: 'EventLog', kind: 'interface', role: `Kafka for one partition, seen from the counter. <code>commit</code> answers false when the partition was given to another worker.`, does: ['List<LikeEvent> poll(int partition, Duration wait)', 'boolean commit(int partition, long offset)', 'void seekToCommitted(int partition)'] },
      { n: 'ChangedPosts', kind: 'interface', role: `A note to the count publisher: these totals moved. The publisher re-adds the parts of only those posts once a second.`, does: ['void changed(Collection<Long> postIds)'] }
    ],
    patterns: [
      { p: 'Single writer', where: 'PartitionCounter, one per partition', why: `Only one thread writes the parts of a partition, so it can cache their offsets and needs no locks. This is the same idea as sharding the likes table by user: arrange the work so nobody fights.` },
      { p: '[[idempotency|Idempotent consumer]]', where: 'PostSum.add and CountPartStore.addIfAt', why: `The log delivers at least once. The stored offset turns "at least once" into "counted once", which is the failure "a counting worker crashes" on the page.` },
      { p: 'Optimistic concurrency', where: 'addIfAt with expectedOffset', why: `During a rebalance two workers may hold partition 17 for a moment. Neither locks; each writes only if the row is where it expects, and the loser recounts from the log. See [[concurrency-control]].` },
      { p: '[[testable-code|Dependency injection]]', where: 'PartitionCounter constructor and the factory in CountingWorker', why: `A test builds a counter with a list as the log and a map as the parts table, then replays a crash by feeding the same events twice.` }
    ],
    code: { lang: 'Java 21', src: `public final class PartitionCounter implements Runnable {
  static final Duration WINDOW = Duration.ofSeconds(1);
  private final int partition;
  private final EventLog log;
  private final CountPartStore parts;
  private final ChangedPosts changed;
  private volatile boolean owned = true;                     // cleared when the partition is taken away
  private final Map<Long, Long> offsets =                    // post -> applied offset; only we write those rows
      new LinkedHashMap<>(16, 0.75f, true) {
        @Override protected boolean removeEldestEntry(Map.Entry<Long, Long> eldest) { return size() > 100_000; }
      };

  public PartitionCounter(int partition, EventLog log, CountPartStore parts, ChangedPosts changed) {
    this.partition = partition; this.log = log; this.parts = parts; this.changed = changed;
  }

  @Override public void run() {
    while (owned && !Thread.currentThread().isInterrupted()) {
      List<LikeEvent> batch = log.poll(partition, WINDOW);   // about one second of events
      if (!batch.isEmpty()) countBatch(batch);
    }
  }

  public void revoke() { owned = false; }                     // stops after the current batch

  void countBatch(List<LikeEvent> batch) {
    Map<Long, PostSum> sums = new LinkedHashMap<>();
    for (LikeEvent e : batch)                                 // in offset order
      sums.computeIfAbsent(e.postId(), id -> new PostSum(appliedOffset(id))).add(e);

    List<Long> moved = new ArrayList<>();
    for (Map.Entry<Long, PostSum> entry : sums.entrySet()) {
      long post = entry.getKey();
      PostSum s = entry.getValue();
      if (s.isEmpty()) continue;                              // all counted before a crash
      if (!parts.addIfAt(post, partition, s.from, s.delta, s.to)) {
        offsets.clear();                                      // another worker moved a row: our cache is stale
        log.seekToCommitted(partition);                       // read again; offsets skip what is stored
        return;
      }
      offsets.put(post, s.to);
      if (s.delta != 0) moved.add(post);                      // like + unlike in one second: no new total
    }
    changed.changed(moved);
    if (!log.commit(partition, batch.get(batch.size() - 1).offset()))  // only after every sum is stored
      owned = false;                                          // the log gave the partition away
  }

  private long appliedOffset(long post) {
    Long known = offsets.get(post);
    return known != null ? known
        : parts.get(post, partition).map(CountPart::appliedOffset).orElse(-1L); // -1: no part yet
  }
}

final class PostSum {
  final long from;                     // the part's offset when this batch started
  long delta;
  long to = -1;

  PostSum(long from) { this.from = from; }

  void add(LikeEvent e) {
    if (e.offset() <= from) return;    // already inside the stored part
    delta += e.change();               // +1 or -1
    to = e.offset();
  }

  boolean isEmpty() { return to < 0; }
}

public final class CountingWorker {    // one per machine; the log decides which partitions it gets
  private final Function<Integer, PartitionCounter> factory;
  private final Map<Integer, PartitionCounter> running = new ConcurrentHashMap<>();

  public CountingWorker(Function<Integer, PartitionCounter> factory) { this.factory = factory; }

  public void onAssigned(int partition) {
    PartitionCounter counter = factory.apply(partition);
    PartitionCounter old = running.put(partition, counter);
    if (old != null) old.revoke();
    Thread.ofVirtual().name("count-" + partition).start(counter);
  }

  public void onRevoked(int partition) {
    PartitionCounter counter = running.remove(partition);
    if (counter != null) counter.revoke();
  }
}` },
    conc: `<p>Inside one machine each partition has exactly one thread, its <code>PartitionCounter</code>. The offset cache and the <code>PostSum</code> objects are touched only by that thread, so they are plain, unsynchronised collections. Two fields cross threads: <code>owned</code> is <code>volatile</code>, because the rebalance callback sets it from another thread, and the <code>running</code> map is a <code>ConcurrentHashMap</code>.</p><p>Across machines there is no lock. During a rebalance, the old and the new owner of partition 17 may both run for a few seconds. The conditional write in <code>addIfAt</code> lets only one of them move each row, the other one rereads, and the offsets stop any double count. The old owner then fails to commit and stops itself.</p><p>The count parts are the only shared data, and each row has one writer at a time. The publisher only reads them, so it needs no coordination with the workers.</p>`,
    extend: `<p>The twist "only European rows in Europe" needs no change in this class: each region runs its own workers over its own log, and the publisher adds parts from all regions. A new kind of reaction, such as "love" next to "like", becomes a field in <code>LikeEvent</code> and a key in <code>PostSum</code>, and the offset logic stays as it is. That is the Single Responsibility idea from [[solid]]: ownership, summing and storing are separate, so a change to one does not touch the others.</p><p>We did not build a general "stream processing" layer, and we did not use Kafka's own transactions. One conditional write per post is easier to explain and to test, and it also protects against bugs in our own code.</p>`,
    test: `<p>Unit tests use a list-backed <code>EventLog</code> that can replay and refuse commits, an in-memory <code>CountPartStore</code>, and a recording <code>ChangedPosts</code>. One behaviour per test: 80 likes for one post become one write of +80; like, unlike, like gives +1; feeding the same batch twice, as after a crash, leaves the count unchanged; a post whose part is already at offset 580 ignores events up to 580; a failed <code>addIfAt</code> causes a rewind and no commit; a refused commit stops the counter; a batch with only like and unlike reports no changed post.</p><p>A concurrency test runs two counters on the same partition and the same store for a few seconds, then compares the parts with the number of events. An integration test does the same against real Kafka with a forced rebalance.</p>`
  },
  twists: [
    { q: `Now, for well-being reasons, only the author of a post may see its like count.`, a: `Go back to <b>Scope</b>. The live view for a million viewers disappears, and with it the stream servers and the live channel by post. The 500,000 messages a second become zero. The post service stops reading the count cache for viewers, so the cache now serves one reader per post, the author, and could even be dropped. What does not change is the hot row: 5,000 people a second still like the star's post. So the likes table sharded by user, the log, the counting workers and the parts all stay. <code>likedByMe</code> stays exact, because the heart is still shown to everyone.` },
    { q: `Now likes decide a paid contest that closes at exactly 20:00, and the final count must be exact.`, a: `Go back to <b>Ask</b>. "A few seconds behind" was the gift that made the design cheap, and for the winner it is gone. Keep the fast, approximate number on screen during the contest. At 20:00 the like service refuses new likes on contest posts, using the database clock, not the phone's. Then a new step appears: a closing job counts the rows in <code>likes</code> for each contest post, which are the facts, and does not trust the parts. Fake accounts now cost real money, so the contest also needs a fraud check before the result is published. Sharding, the log and the live view stay.` },
    { q: `Now the likes of European users must be stored only in Europe.`, a: `Go back to <b>Draw</b>. A like says who liked what, so it is personal data. European users' rows in <code>likes</code>, their events and their part of the log must live in a European region. A count is just a number about a post, so each region keeps its own count parts and only those parts are copied between regions, then added up. The hard part is the <code>likers</code> list. "Who liked this?" for an American post may include European people, so that list is now built by asking each region at read time, and is slower. The red heart, the parts and the live totals stay as they are.` }
  ],
  pitch: `A like is one row with the key user and post, so each person counts once. The table is sharded by user, because stars make posts hot but not users. We do not touch a counter in the request. When a row really changes, the database's change log puts an event in Kafka. Workers add up one second of events per post and write one update, such as +80, to their own part of the count. Each part also stores the last event offset, so a restart does not count twice. A publisher adds up the parts and puts the total in Redis, which all readers use. For live updates, people who have the post open get the new total at most every 2 seconds. A total is better than a change, because a lost message repairs itself. The count is a few seconds old, but my own heart is exact. Every night we compare with the rows and raise an alert if they differ.`,
  asks: [
    { q: `Why is the count not updated in the same transaction as the like?`, a: `Because then every like for a popular post waits for the same row. The like and the count have different needs. The like must be safe right now, and the count can follow a second later. For a small site I'd do it in one transaction and be happy.` },
    { q: `How do you know which posts need more parts?`, a: `I don't have to know. The number of parts comes from the log partitions in which likes for that post appear. A quiet post gets one or two rows, and a popular one fills up to 64 by itself. With classic sharded counters I would have to choose the number in advance or change it while running.` },
    { q: `Is adding up 64 parts on each read not slow?`, a: `Readers never do that. The publisher does it once a second for posts that changed and puts the result in Redis. So a million readers cost one addition.` },
    { q: `What if the product manager wants exact numbers?`, a: `I would ask for whom. The owner of a post might want an exact number in the statistics, and that can be calculated with a short delay. On the public page, even an exact number is old by the time it's drawn. I'd show the cost of both and let them choose.` },
    { q: `Why not use HyperLogLog to count unique likers?`, a: `It estimates with an error of about 1%, and it cannot remove anyone, so unlike would not work. Also I need the rows anyway for the red heart. It's a good tool for unique viewers, not for likes.` },
    { q: `How would this work in three regions?`, a: `Each region saves the likes of its own users and counts its own parts. The total is the sum over all regions, and only the parts are copied between them. Two regions never write the same part, so there are no conflicts. The numbers may differ by a second or so between regions.` },
    { q: `What do you measure?`, a: `How old the shown total is. I put a like on a test post every minute and measure when the number changes. Also how far the workers are behind, how many likes are refused, and the nightly difference between rows and counts. The last one should be zero, and it tells me about bugs.` }
  ],
  quiz: [
    { q: `Why does a faster server barely help when 5,000 people a second like one post?`, o: ['The network between the app and the server is too slow for that many requests', 'The changes wait for a lock on one row, one after the other', 'The disk is full', 'Likes are too large'], a: 1, why: `It is a waiting line. Only fewer changes, or more rows, make it shorter.` },
    { q: `Which key spreads the likes of a star's post over many shards?`, o: ['post_id', 'created_at', 'author_id', 'user_id'], a: 3, why: `The likers are millions of different people. Their post and its author are the same for all of them, and the time is nearly the same too.` },
    { q: `The app sends "liked" but hears no answer, so it sends it again. Why is this safe?`, o: ['The second request finds the row and changes nothing', 'The log removes repeats', 'The publisher notices the repeat and corrects the total later', 'It is not safe'], a: 0, why: `The request describes the wanted state. No row changes, so there is no event and nothing to count.` },
    { q: `Why send the total and not "+12" to viewers?`, o: ['Totals are shorter', 'It hides the real number of likes from people who might copy it', 'A lost message is repaired by the next one', 'Browsers cannot add'], a: 2, why: `Each total replaces all earlier messages. A lost "+12" would stay missing until the page is loaded again.` },
    { q: `What does the offset stored with each part of the count prevent?`, o: ['Likes from people whom the author has blocked', 'Events being counted twice after a restart', 'Two people liking at the same time', 'Old posts getting likes'], a: 1, why: `After a crash the log sends some events again. The worker sees which ones are already included.` },
    { q: `A post shows "1.2M" and gets 5,000 likes a second. How often must viewers get a message?`, o: ['5,000 times a second', 'Every 2 seconds', 'Once a day', 'Only when the shown text changes, about every 20 seconds'], a: 3, why: `From 1.2M to 1.3M takes 100,000 likes, which is 20 seconds at this rate. Until then the screen would look the same.` }
  ],
  recap: [`A hot row is a waiting line. Split it, or make fewer changes.`, `Choose a shard key that has no celebrities.`, `Save the fact now and calculate the number later.`, `Send the wanted state and not a command to flip, so that repeats are harmless.`, `Store your position together with the result, in one atomic step.`, `If only the newest value matters, skip the ones in between.`, `Ask which part must be exact and for whom. Often it is one person and one bit.`],
  sources: [
    { t: 'Firebase: distributed counters', u: 'https://firebase.google.com/docs/firestore/solutions/counters' },
    { t: 'Netflix: distributed counter abstraction', u: 'https://netflixtechblog.com/netflixs-distributed-counter-abstraction-8d0c45eb66b2' },
    { t: 'DynamoDB: using write sharding to spread the load', u: 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-sharding.html' },
    { t: 'InfoQ talk: Streaming a million likes per second (LinkedIn)', u: 'https://www.infoq.com/presentations/linkedin-play-akka-distributed-systems/' },
    { t: 'Redis: publish and subscribe', u: 'https://redis.io/docs/latest/develop/pubsub/' }
  ]
});
