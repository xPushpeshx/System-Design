SD.q({
  id: 'scale-an-app',
  story: `Think of a tiny café. On day one, one person takes the order, makes the coffee and washes the cups. That is the right way to start. When a queue forms, the owner does not buy a bigger building on the first day. She looks at what is slow. If the coffee machine is slow, a second cashier will not help. Growing a web app works the same way: watch, find the one thing that is holding everybody up, fix that, and look again.`,
  core: `The hard part is not knowing the names of the boxes. The hard part is <b>knowing when you need each one</b>. Every piece you add makes one problem go away and brings a new way to fail. On this page we start with one server and add a piece only when something breaks, and each time we say exactly what broke.`,
  clarify: [
    { q: `What does the app do, in one sentence?`, a: `A person signs up, writes tasks, ticks them off, and sees the same list on every device. They can also ask for an export of all their tasks by email.`, why: `A small list of features shows which work must be instant (ticking a task) and which can wait (the export email). That split returns later as a [[message-queues|queue]].` },
    { q: `How many people will use it, and how soon?`, a: `10 people this week. Perhaps 1 million in two years.`, why: `We design for today, and we check that today's design does not block tomorrow's. We do not build for 1 million people who have not arrived.` },
    { q: `Does "1 million users" mean signed up, or using it at this moment?`, a: `1 million signed up. About 20% open the app on a given day.`, why: `These are very different numbers. One million accounts may be only a few hundred requests a second, which is far less scary than it sounds.` },
    { q: `Do people read more than they write?`, a: `Yes, about 9 reads for every write.`, why: `Reads can be answered from copies. Writes are harder to spread out. So a read-heavy app is the easier kind to grow.` },
    { q: `Can people share a list with each other?`, a: `Not in this version.`, why: `If each task belongs to one person, every query can say "where user_id = 42". That keeps queries fast, and it gives us an easy way to split the data later.` },
    { q: `How bad is it if the app is down for ten minutes? How bad is it if we lose tasks?`, a: `Ten minutes of downtime is annoying. Losing tasks is not acceptable.`, why: `So we protect the data from the first day with backups, and we spend money on avoiding downtime a little later.` }
  ],
  fr: [`Sign up and log in.`, `Add, edit, tick off and delete a task.`, `See the same list on a phone and a laptop.`, `Ask for an export of all tasks, sent by email.`],
  out: [`Shared lists and live editing (see [[q:collab-docs|collaborative documents]])`, `Reminders at a set time (see [[q:notification-system|notification system]])`, `Working offline`, `The details of passwords and login (see [[q:login-system|login system]])`],
  nfr: [
    { k: 'Speed', v: 'The list opens in under 300 ms at the server for 95% of requests', why: 'People open this app many times a day. We say "95% of requests" because an average can hide the slow ones.' },
    { k: 'Availability', v: '99.9%', why: 'That allows about 43 minutes of downtime a month. It is a sensible goal for a small team. Each extra 9 costs much more work.' },
    { k: 'Durability', v: 'After a disaster, lose at most 5 minutes of changes', why: 'A to-do app that forgets tasks has no reason to exist. This number decides how we do backups.' },
    { k: 'Simplicity', v: '3 developers can run it', why: 'Every extra part must be updated, watched and fixed at night by someone. A small team should own few parts.' }
  ],
  est: {
    inputs: [
      { k: 'users', l: 'People signed up', v: 1e6, min: 100, max: 1e8 },
      { k: 'active', l: 'Open the app on a given day', v: 20, min: 1, max: 100, u: '%' },
      { k: 'per', l: 'Requests per active person per day', v: 50, min: 5, max: 500 },
      { k: 'peak', l: 'Busy moment compared with average', v: 5, min: 1, max: 20, u: 'times' },
      { k: 'one', l: 'Requests per second one app server can handle', v: 200, min: 20, max: 5000 },
      { k: 'tasks', l: 'Tasks per person', v: 200, min: 10, max: 5000 }
    ],
    rows: [
      { l: 'People using it each day', f: v => v.users * v.active / 100, n: 'Always turn "users" into "active users" first.' },
      { l: 'Requests per second, average', f: v => v.users * v.active / 100 * v.per / 86400, n: 'A day has 86,400 seconds. Round it to 100,000 when you do this in your head.' },
      { l: 'Requests per second, at the busy moment', f: v => v.users * v.active / 100 * v.per / 86400 * v.peak, n: 'People plan their day at 9 in the morning. This is the number you build for.' },
      { l: 'App servers, with one spare', f: v => Math.ceil(v.users * v.active / 100 * v.per / 86400 * v.peak / v.one) + 1, u: 'servers', n: 'The spare means one server can break, or be updated, at the busy moment.' },
      { l: 'Writes per second, at the busy moment', f: v => v.users * v.active / 100 * v.per / 86400 * v.peak * 0.1, n: 'One request in ten is a write. One good database server can handle thousands of small writes a second.' },
      { l: 'Size of all tasks', f: v => v.users * v.tasks * 300, u: 'B', n: 'Assumes 300 bytes per task. Compare it with a 1 TB disk.' }
    ],
    so: `One million sign-ups becomes about 116 requests a second on average and about 580 at the busy moment. The tasks need about 60 GB. <b>Four ordinary app servers and one good database can serve that.</b> Now drag the first input down to 10,000 people: about 6 requests a second, which one server does easily. The word "million" is much bigger than the work behind it.`
  },
  api: [
    { sig: `GET /v1/tasks?done=false&limit=50\n-> 200 { "tasks": [ { "id": 981, "title": "Buy milk", "done": false } ], "next": "eyJpZCI6OTMxfQ" }`, d: `Returns one page of tasks. The <code>limit</code> matters: without it, a person with 5,000 tasks downloads all of them each time the app opens. Send <code>next</code> back to get the following page.` },
    { sig: `POST /v1/tasks\n{ "title": "Buy milk" }\n-> 201 { "id": 982, "title": "Buy milk", "done": false }`, d: `Adds a task. The server takes the user from the login session, never from the request body. Otherwise anyone could write into another person's list.` },
    { sig: `PATCH /v1/tasks/982\n{ "done": true }\n-> 200 { "id": 982, "done": true }`, d: `Changes a task. The app sends "done is true" and not "flip it". If the phone sends the request twice, the result is still correct. This idea is called [[idempotency]].` },
    { sig: `POST /v1/exports\n-> 202 { "status": "we will email you" }`, d: `Starts an export. The code <code>202 Accepted</code> means "I have noted it and will do it soon". The person does not wait.` }
  ],
  data: [
    { t: 'users', store: 'PostgreSQL', cols: [['id', 'bigint, primary key'], ['email', 'text, unique', 'The database refuses a second account with the same email'], ['password_hash', 'text', 'Never the password itself']], why: `An ordinary relational database is the right first choice for nearly every app. It is well known, it protects your data, and it can answer questions you have not thought of yet.` },
    { t: 'sessions', store: 'PostgreSQL, with a copy in Redis later', cols: [['token_hash', 'text, primary key', 'Found by a cookie that the browser sends'], ['user_id', 'bigint'], ['expires_at', 'timestamp']], why: `It answers "who is asking?" on every request. It lives in a shared place so that <b>any</b> app server can answer any person. You will see why in stage 3.` },
    { t: 'tasks', store: 'PostgreSQL', cols: [['id', 'bigint, primary key'], ['user_id', 'bigint', 'The owner'], ['title', 'text'], ['done', 'boolean'], ['created_at', 'timestamp']], why: `The main question is "give me the open tasks of this user, newest first". So we add one [[indexing|index]] on <code>(user_id, done, created_at)</code>, which keeps exactly those rows next to each other in order.` }
  ],
  evolve: [
    { n: 'Everything on one server (your first users)', how: `One machine runs the app and the database. The browser asks, the app reads the database, the app answers. Turn on an automatic backup that is stored on a <em>different</em> machine. This costs little, one person can understand all of it, and it can serve thousands of people.`, breaks: `Nothing is slow yet. The danger is something else. If the disk dies, the app and its data die together. And one heavy report can use all the memory, which slows the database and the app at the same moment.` },
    { n: 'Give the database its own machine', how: `Move the database to a separate server. Most teams rent a managed one from a cloud company, which makes the backups for them. Now each machine has one job, and you can make each one bigger when it needs it. Buying a bigger machine is called vertical [[scaling]], and it is often the cheapest fix of all.`, breaks: `There is still one app server. Each time you release a new version, the app is gone for a minute. If that server crashes at night, it stays down until someone wakes up.` },
    { n: 'Two app servers and a load balancer', how: `Run the same app on two or more machines. Put a [[load-balancing|load balancer]] in front, which sends each request to a healthy one. Before this works, the app must stop keeping logins in its own memory. They move to the <code>sessions</code> table. Now the servers are [[stateless]]: any of them can answer anyone.`, breaks: `App servers are now easy to add, but they all ask the same database. When you have ten times more people, the database is the part that gets slow. Each server also wastes time sending the same logo and scripts.` },
    { n: 'Take work away from the database', how: `Do it in this order, cheapest first. <b>One:</b> find the slow queries and add the missing index. <b>Two:</b> serve images and scripts from a [[dns-cdn|CDN]], a network of servers close to your users. <b>Three:</b> keep often-read answers in [[caching|a cache]]. <b>Four:</b> add a [[replication|replica]], a second copy of the database that can answer reads and can take over if the first one dies.`, breaks: `Building an export and sending the email takes several seconds, and it happens inside the request. One morning the email company is slow. Every app server is soon stuck waiting for it, and even ticking a task stops working.` },
    { n: 'Do slow work in the background (1 million users)', how: `The app writes a small note, "export for user 42", into a queue and answers at once. A separate program, called a worker, picks up the note and does the slow part. If the email company is slow, notes wait in the queue and nobody using the app feels it.`, breaks: `This can carry you well past 1 million people. Much later, the writes or the data may become too big for one database. Then you split the tasks by <code>user_id</code> over several databases, which is called [[sharding]]. Wait as long as you can, because it makes daily work harder.` }
  ],
  diagram: {
    nodes: [
      { id: 'user', l: 'Browser or\nphone', kind: 'client', c: 0, r: 1, d: `Shows the list and sends a request for each change.`, x: `Only that person is affected. Their tasks are safe on the server, so they can continue on another device.` },
      { id: 'cdn', l: 'CDN', kind: 'lb', c: 1, r: 0, d: `Keeps copies of images, styles and scripts close to the user. These files are the same for everyone, so your app servers should not spend time on them.`, x: `The page loads without its scripts, or not at all. CDN companies run many locations, so one broken location is normally skipped.` },
      { id: 'files', l: 'Static files', kind: 'blob', c: 2, r: 0, d: `The original images and scripts. The CDN fetches each one from here once and then keeps a copy.`, x: `Files the CDN already has keep working. New versions cannot be published until it returns.` },
      { id: 'lb', l: 'Load balancer', kind: 'lb', c: 1, r: 1, d: `The single address that the world talks to. It gives each request to an app server that passed its last health check. A health check is a small request that asks "are you well?".`, x: `Nothing gets in. Use the managed one from your cloud company, which already runs on several machines.` },
      { id: 'app', l: 'App servers\n(4 copies)', kind: 'service', c: 2, r: 1, d: `Runs your code: checks who is asking, applies the rules, talks to the database. It remembers nothing between two requests.`, x: `The load balancer notices within seconds and uses the other three. A few requests fail, and the person tries again.` },
      { id: 'cache', l: 'Redis cache', kind: 'cache', c: 3, r: 0, d: `Keeps sessions and recently opened lists in memory, so that most reads never reach the database.`, x: `All reads go to the database. The app becomes slower and stays correct, because everything in the cache also exists in the database.` },
      { id: 'db', l: 'Main database', kind: 'db', c: 3, r: 1, d: `The only place where the truth lives. Every write goes here.`, x: `Nobody can save until the replica takes over. A managed service often does that in one or two minutes.` },
      { id: 'replica', l: 'Replica', kind: 'db', c: 4, r: 1, d: `A live copy that follows the main database, usually less than a second behind. It can answer reads that may be slightly old, and it can become the main database.`, x: `The main database carries on alone. Build a new replica soon, because now there is no spare.` },
      { id: 'q', l: 'Job queue', kind: 'queue', c: 2, r: 2, d: `A waiting line of small notes such as "export for user 42". It lets the app answer before the slow work is done.`, x: `New exports cannot be requested. Tasks still work, as long as the app treats the queue as optional.` },
      { id: 'worker', l: 'Worker', kind: 'worker', c: 3, r: 2, d: `A program with no web address. It takes a note, reads the tasks, builds the file and sends the email.`, x: `Notes wait in the queue. When the worker is back it continues, and emails arrive late.` },
      { id: 'mail', l: 'Email company', kind: 'external', c: 4, r: 2, d: `An outside service that delivers email. You do not control it, so expect it to be slow or down sometimes.`, x: `The worker tries again later. People using the app do not notice.` }
    ],
    edges: [['user', 'cdn', 'images'], ['cdn', 'files', 'first time'], ['user', 'lb', 'HTTPS'], ['lb', 'app'], ['app', 'cache', 'look here 1st'], ['app', 'db', 'read, write'], ['db', 'replica', 'copy', 1], ['app', 'q', 'add a note', 1], ['q', 'worker', 'take a note', 1], ['worker', 'db', 'read tasks'], ['worker', 'mail', 'send']],
    flows: [
      { n: 'Open the app', steps: [['user', 'cdn', 'The phone loads images and scripts from a CDN server nearby.'], ['user', 'lb', 'It asks for the list of open tasks.'], ['lb', 'app', 'The load balancer picks any healthy app server.'], ['app', 'cache', 'The server checks who is asking and looks for this person\'s list in the cache.'], ['app', 'db', 'If the list is not in the cache, the server reads it from the database and stores a copy for next time.'], ['user', 'lb', 'The list travels back the same way and appears on the screen.']] },
      { n: 'Tick off a task', steps: [['user', 'lb', 'The phone sends "task 982, done is true".'], ['lb', 'app', 'Any app server can handle it, because none of them keeps private memory of this person.'], ['app', 'db', 'The change is saved in the main database. Now it is safe.'], ['app', 'cache', 'The server deletes the old copy of this list, so the next read gets the new one.'], ['db', 'replica', 'A moment later the replica receives the same change.']] },
      { n: 'Ask for an export', steps: [['user', 'lb', 'The person clicks "Export my tasks".'], ['lb', 'app', 'The request reaches an app server.'], ['app', 'q', 'The server adds a note to the queue and answers "202, we will email you". This takes a few milliseconds.'], ['q', 'worker', 'A worker takes the note when it is free.'], ['worker', 'db', 'It reads all tasks of that person and builds a file.'], ['worker', 'mail', 'It sends the file. If that fails, the note goes back in the queue for another try.']] }
    ]
  },
  deep: [
    { t: 'Look before you fix: the missing index', h: `<p>The list page has become slow. Many beginners now say "we need a cache". First, look at what the database is doing.</p><p>Without an index, the database has no idea where the tasks of user 42 are. It reads <b>every</b> row in the table and throws away the ones that do not match. With 1,000 tasks you never notice. With 200 million tasks it takes many seconds, and it makes everyone else wait as well.</p><p>An [[indexing|index]] is a sorted side list, like the one at the back of a book. The database jumps straight to user 42 and reads 50 rows. The same query now takes a few milliseconds.</p><p>You can see the difference yourself. Put <code>EXPLAIN ANALYZE</code> in front of a query and the database tells you how it found the rows. "Seq Scan" on a big table means it read everything. "Index Scan" means it jumped.</p><p>The cost is small: the index uses disk space, and each write has to update it too. So add indexes for the questions you really ask, not for every column.</p>`, code: `-- The query behind the list page
SELECT id, title FROM tasks
WHERE user_id = 42 AND done = false
ORDER BY created_at DESC
LIMIT 50;

-- The index that fits it: same columns, same order
CREATE INDEX tasks_open ON tasks (user_id, done, created_at DESC);` },
    { t: 'Why app servers must forget you', h: `<p>With one server, it is tempting to keep logins in a variable: "session abc belongs to user 42". It is fast, and it works.</p><p>Now add a second server. You log in, and server A remembers you. Your next click goes to server B. Server B has never heard of you and shows the login page. You log in again, the next click goes to A, and so on. This is a very common first bug after adding a load balancer.</p><p>There are two ways out.</p><ul><li><b>Sticky sessions.</b> The load balancer always sends you to the same server. Easy, but when that server restarts, everyone on it is logged out. That happens at every release.</li><li><b>Shared sessions.</b> Both servers look in the same place, the <code>sessions</code> table. Any server can answer you, and any server can disappear.</li></ul><p>We choose the second. A server that keeps nothing between requests is called [[stateless]]. The same rule covers uploaded files: if server A saves a picture on its own disk, server B cannot find it. Put it in shared storage instead.</p><p>This one habit is what makes it possible to add and remove servers freely.</p>` },
    { t: 'What to put in the cache, and how to keep it honest', h: `<p>A cache is a small, very fast memory that holds copies. The steps are simple. Look in the cache. If the answer is there, use it. If not, read the database and leave a copy for next time.</p><p>The difficult question is what happens when the data changes. Suppose you tick a task, the database is updated, and the cache still holds the old list. You refresh the page and the task is back. People find this very annoying, and they stop trusting the app.</p><p>Our rule has two parts:</p><ul><li>After every write, <b>delete</b> that person's list from the cache. The next read puts in a fresh copy.</li><li>Give every entry a time limit, for example 5 minutes. If a delete is ever missed because of a crash or a bug, the mistake heals itself.</li></ul><p>Delete after the database write, not before. If you delete first, another request can read the old row and put it back before your write is saved. Even the right order leaves a very small gap, and the time limit covers that. [[cache-invalidation]] tells the whole story.</p>`, code: `async function getOpenTasks(userId) {
  const key = 'open-tasks:' + userId;
  const hit = await cache.get(key);
  if (hit) return JSON.parse(hit);
  const rows = await db.openTasks(userId);
  await cache.set(key, JSON.stringify(rows), { EX: 300 }); // 5 minutes
  return rows;
}
async function finishTask(userId, taskId) {
  await db.markDone(userId, taskId);      // save first
  await cache.del('open-tasks:' + userId); // then forget the old copy
}` },
    { t: 'The replica is always a little late', h: `<p>A replica is a copy of the database that follows the main one. It helps in two ways: it can answer some reads, and it can take over when the main database dies.</p><p>It has one surprise. The copy arrives a moment later, usually well under a second, but sometimes more when the database is busy. Watch what can happen:</p><ol><li>You add "Buy milk". It is saved in the main database.</li><li>The app reloads your list and reads it from the replica.</li><li>The replica has not received "Buy milk" yet. Your new task is missing.</li></ol><p>Nothing is lost, but it looks broken. The simple fix is a rule: <b>after a person writes something, read their data from the main database for the next few seconds</b>. Other reads, such as exports and reports, can use the replica, because nobody minds if a report is one second old.</p><p>Also remember what a replica is not. It is not a backup. If a bug deletes all tasks, the replica copies that mistake at once. You still need real backups, and you need to practise restoring one. A backup nobody has ever restored is only a hope.</p>` }
  ],
  decisions: [
    { q: `The server is too slow. Buy a bigger one, or add more?`, options: [{ n: 'A bigger machine', good: 'No code changes. Done in an hour.', bad: 'There is a largest size, and it is still one machine that can fail.' }, { n: 'More machines', good: 'Survives the loss of one. You can keep adding.', bad: 'Needs a load balancer and servers that keep nothing in memory.' }], pick: 1, why: `For <b>app servers</b> we add more, mainly so that one can crash or be updated without anybody noticing. Speed is the second reason.`, flip: `For the <b>database</b>, choose the bigger machine first. Splitting a database is far harder than renting more memory for a while.` },
    { q: `Where do we keep logins?`, options: [{ n: 'In the memory of each server', good: 'Fast and very simple.', bad: 'Works only with one server. Every restart logs people out.' }, { n: 'In the shared database, with a cached copy', good: 'Any server can answer anyone. You can end a session at once.', bad: 'One extra lookup on each request.' }, { n: 'In a signed token that the browser holds', good: 'No lookup at all.', bad: 'Hard to cancel before it expires.' }], pick: 1, why: `The lookup takes about a millisecond, and "log me out everywhere" works immediately.`, flip: `If many separate services each need to know who is asking, signed tokens save a lot of lookups. See [[q:login-system|login system]].` },
    { q: `Should we use separate small services from the beginning?`, options: [{ n: 'One application', good: 'One thing to run, test and release. Easy to change.', bad: 'With very many developers, people get in each other\'s way.' }, { n: 'Microservices', good: 'Teams can release on their own.', bad: 'Function calls become network calls that can fail. Much more to run.' }], pick: 0, why: `Three developers and one database do not need network calls between their own code. The worker is the same code base, started with a different command.`, flip: `When several teams keep waiting for each other to release, split along the lines between the teams. See [[microservices]].` }
  ],
  failures: [
    { if: `One app server crashes at the busy moment.`, then: `The load balancer stops using it after a failed health check or two. The other three share about 580 requests a second, about 193 each, which is just under the 200 we assumed. That is exactly why we counted one spare.` },
    { if: `The main database dies.`, then: `The replica becomes the main database, and the app connects to it. For a minute or two nobody can save. The last second of changes may be missing, because the copy was slightly behind. We promised to lose at most 5 minutes, so this keeps the promise.` },
    { if: `Someone runs DELETE without a WHERE and all tasks are gone.`, then: `The replica deletes them too. Only a backup helps. With a daily copy plus the saved log of every change since then, you can restore the database as it was one minute before the mistake.` },
    { if: `The cache loses all its data.`, then: `Every read goes to the database for a few minutes. At 580 requests a second, short indexed queries are fine, so the app gets slower and then recovers. At ten times that size it could fall over, so test this on purpose before you grow.` },
    { if: `You add many app servers and suddenly see "too many connections".`, then: `Each app server keeps some database connections open, and the database allows a limited number. PostgreSQL allows 100 by default. 4 servers with 20 each is 80, and 6 servers is 120, so it refuses some. Keep fewer per server, or put a connection pooler such as PgBouncer in between.` }
  ],
  mistakes: [
    { m: `Drawing ten boxes before asking how many users there are.`, fix: `Start with one server and say what would make you add the next box. That shows more understanding than the full picture.` },
    { m: `Hearing "1 million users" and thinking "1 million requests a second".`, fix: `Do the small calculation: active people, times requests, divided by 86,400. Here it gives about 116.` },
    { m: `Adding a cache because a query is slow.`, fix: `Look for a missing index first. A cache hides a slow query, and the slow query comes back every time the cache is empty.` },
    { m: `Saving uploads or logins on the app server itself.`, fix: `Anything that must still exist at the next request belongs in shared storage.` },
    { m: `Believing that a replica is a backup.`, fix: `A replica copies mistakes too. Keep real backups in another place, and practise restoring one.` },
    { m: `Adding more app servers when the database is the slow part.`, fix: `More servers then send even more queries to the same tired database. Measure first, and fix the part that is full.` }
  ],
  lld: {
    zoom: `So far we drew boxes. Now we open one, the <b>App servers</b> box, and look at the code inside. This is the code you already write at work: a service class with a few methods. It is worth a look because three ideas from this page live here in a few lines each: delete the cache <em>after</em> saving, read from the main database just after your own write, and put slow work in a queue. The database, the cache and the queue stay outside. The service only talks to small interfaces, so it does not know which products are behind them.`,
    flow: [
      `The web framework checks the login and finds the user id in the <code>sessions</code> table. It then calls a method on <code>TaskService</code>, always with that user id, never with one from the request body.`,
      `<b>Open the list:</b> <code>openTasks(userId)</code> asks <code>ListCache</code> first. Most of the time the list is there and we are done.`,
      `On a miss, it asks <code>RecentWrites</code>: did this person save something in the last 5 seconds? If yes, it reads from the main database; if not, from the replica. Then it puts the list in the cache for 5 minutes.`,
      `<b>Tick a task:</b> <code>setDone(userId, taskId, true)</code> saves the change in the main database. The update only matches a task of this user, so nobody can tick someone else's task.`,
      `After the save, <code>afterWrite</code> deletes the cached list and notes "this person just wrote" for 5 seconds. Then the request ends.`,
      `<b>Export:</b> <code>requestExport(userId)</code> only adds a note to the <code>JobQueue</code> and returns. A worker does the slow part later.`
    ],
    classes: [
      { n: 'TaskService', kind: 'class', role: `The rules of the app in one place. It keeps nothing in its own memory between requests, which is what makes the app servers stateless.`, has: ['TaskRepository primary', 'TaskRepository replica', 'ListCache cache', 'RecentWrites recent', 'JobQueue jobs'], does: ['List<Task> openTasks(long userId)', 'Task add(long userId, String title)', 'void setDone(long userId, long taskId, boolean done)', 'void requestExport(long userId)'] },
      { n: 'Task', kind: 'record', role: `One task. A record cannot be changed after it is made, so it is safe to keep in the cache and share between threads.`, has: ['long id', 'long userId', 'String title', 'boolean done', 'Instant createdAt'] },
      { n: 'TaskRepository', kind: 'interface', role: `Talks to PostgreSQL. We create it twice: once for the main database and once for the replica. The service picks which one to ask.`, does: ['List<Task> openTasks(long userId, int limit)', 'Task insert(long userId, String title)', 'boolean setDone(long userId, long taskId, boolean done)'] },
      { n: 'ListCache', kind: 'interface', role: `Keeps each person's open list in Redis. If Redis is down, <code>get</code> returns empty and the app is slower but still correct.`, does: ['Optional<List<Task>> get(long userId)', 'void put(long userId, List<Task> tasks, Duration ttl)', 'void delete(long userId)'] },
      { n: 'RecentWrites', kind: 'interface', role: `Remembers for a few seconds who just saved something. It must be shared by all servers, so it is a small Redis key, not a variable.`, does: ['void mark(long userId, Duration ttl)', 'boolean wroteWithin(long userId)  // true if unsure'] },
      { n: 'JobQueue', kind: 'interface', role: `Adds a note for the worker. The app does not wait for the work to happen.`, does: ['void add(String type, long userId)'] }
    ],
    patterns: [
      { p: 'Repository', where: 'TaskRepository', why: `The SQL lives behind three methods. Because the replica is just a second object with the same interface, "read from the replica" is a choice of object, not a second copy of every query.` },
      { p: 'Cache-aside', where: 'openTasks and afterWrite', why: `Look in the cache, fall back to the database, leave a copy. Writes delete the copy after saving. This is the code form of the deep dive on keeping the cache honest. See [[cache-patterns]].` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructor of TaskService', why: `Every collaborator comes in through the constructor. A test can pass a map instead of Redis and a list instead of a database, and run in milliseconds.` }
    ],
    code: { lang: 'Java 21', src: `public record Task(long id, long userId, String title, boolean done, Instant createdAt) {}

public final class TaskService {
  private static final Duration CACHE_TIME = Duration.ofMinutes(5);
  private static final Duration READ_OWN_WRITES = Duration.ofSeconds(5);
  private final TaskRepository primary;    // the main database: every write goes here
  private final TaskRepository replica;    // a copy, perhaps a second behind
  private final ListCache cache;
  private final RecentWrites recent;
  private final JobQueue jobs;

  public TaskService(TaskRepository primary, TaskRepository replica, ListCache cache,
                     RecentWrites recent, JobQueue jobs) {
    this.primary = primary; this.replica = replica; this.cache = cache;
    this.recent = recent; this.jobs = jobs;
  }

  // userId always comes from the login session, never from the request body.
  public List<Task> openTasks(long userId) {
    Optional<List<Task>> hit = cache.get(userId);
    if (hit.isPresent()) return hit.get();                       // most reads end here
    TaskRepository db = recent.wroteWithin(userId) ? primary : replica;  // just saved? read the main copy
    List<Task> tasks = db.openTasks(userId, 50);                 // uses the index on (user_id, done, created_at)
    cache.put(userId, tasks, CACHE_TIME);                        // the time limit heals a missed delete
    return tasks;
  }

  public Task add(long userId, String title) {
    if (title == null || title.isBlank() || title.length() > 500)
      throw new IllegalArgumentException("a title has 1 to 500 characters");
    Task task = primary.insert(userId, title.strip());
    afterWrite(userId);
    return task;
  }

  public void setDone(long userId, long taskId, boolean done) {
    // "done is true", not "flip it": sending it twice gives the same result.
    if (!primary.setDone(userId, taskId, done))                  // WHERE id = ? AND user_id = ?
      throw new TaskNotFoundException(taskId);                   // not yours, or does not exist: 404
    afterWrite(userId);
  }

  public void requestExport(long userId) {
    jobs.add("export", userId);                                  // the person is not waiting: answer 202
  }

  private void afterWrite(long userId) {
    cache.delete(userId);                                        // after the save, never before
    recent.mark(userId, READ_OWN_WRITES);
  }
}` },
    conc: `<p>Each app server handles many requests at the same time, on many threads, and they all share one <code>TaskService</code>. That is safe because the service has no fields that change: all five are <code>final</code> and are set once in the constructor. Everything a request needs lives in local variables. <code>Task</code> is a record, so it cannot be changed after it is made, and one cached list can be read by many threads at once.</p><p>The interesting races are between servers, and the shared places handle them. Two phones tick the same task: both run the same update, and the result is the same, because the request says "done is true". The small gap in cache-aside (an old list put back just after a delete) is covered by the 5-minute limit. If Redis cannot answer, <code>wroteWithin</code> says "true", so we read from the main database. When unsure, choose the answer that is correct, even if it is slower.</p>`,
    extend: `<p>Each change you would expect next lands in one place. Shared lists (the first twist) add a <code>listId</code> and a membership check, and the cache key becomes the list. Moving from Redis to another cache means writing a new <code>ListCache</code>; <code>TaskService</code> does not change. This is the Dependency Inversion idea from [[solid]]: the rules depend on small interfaces, and products plug in behind them.</p><p>What we did not build: a separate class for every small rule, a factory, or an interface for <code>TaskService</code> itself. With one implementation and three developers, that would only be more files to read. Add structure when a second real need appears.</p>`,
    test: `<p>Build the service with simple fakes: a map as the cache, a map as <code>RecentWrites</code>, a list as the queue, and two in-memory repositories so you can see which one was asked. One behaviour per test: a second <code>openTasks</code> call does not touch either repository; a read right after <code>setDone</code> goes to the primary, and one after 5 seconds goes to the replica; <code>setDone</code> on another user's task throws and leaves the cache alone; a blank title is refused; <code>requestExport</code> adds exactly one note and reads no tasks.</p><p>One integration test runs the real repository against PostgreSQL in a container and checks with <code>EXPLAIN</code> that the list query uses the index.</p>`
  },
  twists: [
    { q: `Now a team of up to 50 people can share one list and tick tasks off together.`, a: `Go back to <b>Ask</b>, because we assumed "no sharing". A task no longer belongs to one person, so "where user_id = 42" stops being the whole story. A <code>lists</code> table and a <code>list_members</code> table appear, and every query first checks that the person is a member. The cache key changes from the user to the list, and one tick must clear the cached list for all 50 people. If we ever split the database, we split by list id, not by user id, or one team's list would sit on several machines. People now expect to see a colleague's tick quickly, so a [[realtime|push channel]] may appear. The load balancer, the stateless app servers and the queue stay the same.` },
    { q: `Now the business says no saved change may ever be lost, even if a whole data centre burns down.`, a: `Go back to <b>Break it</b>. The durability goal moves from "lose at most 5 minutes" to "lose nothing". The replica in the same building is not enough, and an asynchronous copy can miss the last second. So the main database waits for a copy in a second data centre to confirm each write before it answers "saved". This is synchronous [[replication]]. Each save gets slower by the round trip between the two sites, often a few milliseconds, which is fine at about 58 writes a second at the busy moment. If the second site cannot be reached, you must choose: stop saving, or accept the old risk for a while. Backups still matter, because a bad DELETE is copied too. The app servers, cache and queue stay the same.` },
    { q: `Now half the users are in Europe, and the law says their tasks must be stored in Europe.`, a: `Go back to <b>Scope</b> and <b>Draw</b>. One database in one country no longer works. Each user gets a home region when they sign up, and their tasks, sessions and exports live only there. This is easy here because of an early answer: each task belongs to exactly one person, so data never has to be joined across regions. Each region runs its own copy of the whole picture: load balancer, app servers, database, replica, queue and worker. A small global directory maps an email to a home region, so login knows where to send you. The CDN can stay shared, because static files hold no personal data. The code does not change, only where it runs.` }
  ],
  pitch: `I start with one server and a managed database with backups, because that serves the first thousands of people. The first real problem is safety, not speed, so I run several copies of the app behind a load balancer and keep sessions in a shared place, so any copy can answer anyone. After that the database is the bottleneck. I add the missing index first, then a CDN for static files, then a cache, then a replica that can also take over. Slow work, such as building and emailing an export, goes to a queue and a worker. One million sign-ups is only about 580 requests a second at the busy moment and 60 GB of tasks, so four app servers and one good database are enough. I would not split the database until the numbers force me, and then I would split it by user.`,
  asks: [
    { q: `How do you know which part is the bottleneck?`, a: `I look at graphs for each part: processor, memory, disk, and how long requests take. Then I look at the slowest database queries. The part that is full while the others are bored is the bottleneck. If I cannot see it, I add measurements before I add servers.` },
    { q: `Do you really need the cache at 1 million users?`, a: `Probably not. 580 requests a second with good indexes is comfortable for one database. I would add the cache when the database is clearly busy, and I could explain the app without it.` },
    { q: `How do you release a new version without downtime?`, a: `I update one server at a time. The load balancer stops sending it new requests, it finishes the current ones, it restarts with the new version, and it returns after a health check. For a short time both versions run, so database changes must work with both.` },
    { q: `What happens if the same export note is processed twice?`, a: `The person gets two emails. That is acceptable here. If the job were a payment, I would give each job an id and record finished ids, so a second run does nothing.` },
    { q: `Is the load balancer not a single point of failure?`, a: `If we ran one ourselves, yes. The managed one from a cloud company is several machines behind one name, so I rely on that instead of building my own pair.` },
    { q: `What would you do at 100 million users?`, a: `About 58,000 requests a second and 6 TB of tasks. By then I would split tasks by user id over several databases. It fits well, because each person only reads their own tasks, so every request goes to one database.` }
  ],
  quiz: [
    { q: `You add a second app server. Now people are logged out at random. What is the most likely reason?`, o: ['The database is too slow', 'Sessions are kept in the memory of each server', 'The load balancer is broken', 'Their passwords were deleted'], a: 1, why: `The server that remembers you is not always the server that answers you. Move sessions to a shared place.` },
    { q: `The list page takes 4 seconds, and the database is at 100% processor. What do you check first?`, o: ['Whether the slow query has an index it can use', 'Whether we need more app servers', 'Whether to move to microservices', 'Whether the CDN is turned on'], a: 0, why: `A missing index makes the database read every row. Fixing it is often one line, and it can make the query hundreds of times faster.` },
    { q: `Why is the export done by a worker and not inside the request?`, o: ['Workers are faster machines', 'Emails need a special port', 'Queues make the data safer', 'The person is not waiting for it, and it can be slow'], a: 3, why: `When slow work is inside the request, it holds an app server. Enough of them together stop everything else.` },
    { q: `A bug deletes every task. You have a replica and daily backups with a log of changes. What saves you?`, o: ['The replica', 'The cache', 'The backup and the log', 'The second app server'], a: 2, why: `The replica copied the delete within a second. Only the backup still knows the past.` },
    { q: `1 million people signed up. 20% are active, with 50 requests each per day. About how many requests per second is that on average?`, o: ['About 10', 'About 116', 'About 10,000', 'About 1 million'], a: 1, why: `200,000 people times 50 is 10 million requests a day. Divide by 86,400 seconds.` },
    { q: `You add a task, the page reloads, and the task is missing. One second later it is there. Why?`, o: ['The reload was answered by a replica that was slightly behind', 'The task was saved twice', 'The index is missing', 'The queue is full'], a: 0, why: `Copying to a replica takes a moment. Read from the main database just after a write.` }
  ],
  recap: [`Start simple. Add a piece only when you can name the thing that broke.`, `Turn "users" into "requests per second" before you decide anything.`, `Protect the data on day one. Speed can wait, lost data does not come back.`, `App servers that remember nothing are easy to add, replace and update.`, `The database is usually the first real bottleneck. Try an index before a cache, and a cache before splitting.`, `If the user is not waiting for it, do it in the background.`, `A replica helps when a machine dies. A backup helps when a person makes a mistake. You need both.`],
  sources: [
    { t: 'System Design Primer: a system that scales to millions of users, step by step', u: 'https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/scaling_aws/README.md' },
    { t: 'AWS Startups Blog: Scaling on AWS, one million users', u: 'https://aws.amazon.com/blogs/startups/scaling-on-aws-part-4-one-million-users' },
    { t: 'The Twelve-Factor App: stateless processes', u: 'https://12factor.net/processes' },
    { t: 'Nick Craver: Stack Overflow, the architecture, 2016 edition (a very large site on few servers)', u: 'https://nickcraver.com/blog/2016/02/17/stack-overflow-the-architecture-2016-edition/' },
    { t: 'PostgreSQL manual: Hot standby, reading from a copy', u: 'https://www.postgresql.org/docs/current/hot-standby.html' }
  ]
});
