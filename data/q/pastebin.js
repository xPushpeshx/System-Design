SD.q({
  id: 'pastebin',
  story: `Think of a left-luggage office at a station. At the desk is a thin notebook: ticket number, shelf number, date to throw it away. The suitcases themselves stand on big cheap shelves in the back room. Nobody tries to squeeze a suitcase into the notebook. Pastebin works the same way. Small facts about a paste go in a database, and the text itself goes in cheap storage made for large things.`,
  core: `Saving text and showing it again is easy. Three things need thought: <b>where to put the big part and where to put the small part</b>, how to make a text really disappear when it expires, even from copies, and how to show text written by strangers without letting it attack your visitors.`,
  clarify: [
    { q: `How large can one paste be?`, a: `At most 1 MB. A typical one is about 10 KB.`, why: `The maximum decides the upload path. 1 MB can pass through our own server. 1 GB could not, and we would let the browser upload straight to storage.` },
    { q: `How many pastes are created, and how often is each one read?`, a: `10 million a month, with about 10 reads each.`, why: `This is a small number of requests but a steady pile of bytes. It tells us that storage, not speed, is the thing to plan.` },
    { q: `Can a paste be edited?`, a: `No. A change creates a new paste with a new link.`, why: `Text that never changes is the easiest thing in the world to copy and cache. We never have to ask "is this copy old?", only "is it still allowed to exist?".` },
    { q: `Do pastes expire?`, a: `The author picks 10 minutes, 1 day, 1 month or never.`, why: `Expiry must hold everywhere, including in copies on a [[dns-cdn|CDN]]. It also needs a cleaning job, or storage grows for ever.` },
    { q: `Who may read a paste?`, a: `Anyone who has the link. We also promise that links cannot be guessed.`, why: `The link works like a key. So it must be long and random, and a simple counter (1, 2, 3) is ruled out.` },
    { q: `What happens with stolen passwords, malware and other bad content?`, a: `We must be able to remove a paste within a few minutes, and limit how many one person creates.`, why: `Any site that stores text for strangers gets abused. Removal has to be in the design from the start, because copies will be spread around.` }
  ],
  fr: [`Save a block of text and get a link back.`, `Open the link and read the text, as a page or as raw text.`, `Choose when the paste expires.`, `Delete a paste early, with a secret delete key given to the author.`, `Let staff remove a paste that breaks the rules.`],
  out: [`User accounts and pastes that need a login`, `Editing and version history`, `Searching inside all pastes`, `Files such as images and videos (see [[q:photo-sharing|photo sharing]])`],
  nfr: [
    { k: 'Read speed', v: 'Under 200 ms for 99% of reads', why: 'A short wait is fine for a page of text. We do not need heroic speed, so the design can stay small.' },
    { k: 'Durability', v: 'A saved paste is not lost before its expiry date', why: 'People paste something and close the window. We may hold the only copy.' },
    { k: 'Expiry', v: 'Never shown later than 1 minute after its expiry time', why: 'People paste private things and trust the timer. So a cached copy must know its own end date.' },
    { k: 'Availability', v: '99.9%', why: 'About 43 minutes of downtime a month. It is a handy tool, not a hospital, so we do not pay for more.' }
  ],
  est: {
    inputs: [
      { k: 'n', l: 'New pastes per month', v: 1e7, min: 1e4, max: 1e9 },
      { k: 'ratio', l: 'Reads per paste', v: 10, min: 1, max: 1000 },
      { k: 'size', l: 'Average size of one paste', v: 10000, min: 100, max: 1e6, u: 'B' },
      { k: 'years', l: 'Years kept', v: 3, min: 1, max: 20 },
      { k: 'peak', l: 'Busy moment compared with average', v: 5, min: 1, max: 20, u: 'times' }
    ],
    rows: [
      { l: 'New pastes per second', f: v => v.n / 2.6e6, n: 'A month has about 2.6 million seconds. One server is enough for this.' },
      { l: 'Reads per second, at the busy moment', f: v => v.n * v.ratio / 2.6e6 * v.peak, n: 'Also small. Reading by primary key is the cheapest thing a database does.' },
      { l: 'Pastes stored', f: v => v.n * 12 * v.years, n: 'Upper limit: it pretends that nothing expires.' },
      { l: 'Size of all the text', f: v => v.n * 12 * v.years * v.size, u: 'B', n: 'This is the big part. It goes on the cheap shelves.' },
      { l: 'Size of the facts about the pastes', f: v => v.n * 12 * v.years * 300, u: 'B', n: 'About 300 bytes a row, with its index. This is the thin notebook.' },
      { l: 'Bytes sent per second, at the busy moment', f: v => v.n * v.ratio / 2.6e6 * v.peak * v.size, u: 'B', n: 'Any network card can do this. One very popular paste is a different story, as you will see.' }
    ],
    so: `About 4 new pastes and 40 reads a second, perhaps 190 at the busy moment. That is tiny. But the text grows to 3.6 TB, while the facts about it need only about 110 GB. <b>The text is more than 30 times bigger than the facts, so the two should not live in the same place.</b>`
  },
  api: [
    { sig: `POST /v1/pastes\n{ "text": "SELECT 1;", "expiresIn": "1d" }\n-> 201 { "url": "https://paste.example/k3Vb9QzX0aLm", "deleteKey": "x7..." }`, d: `Creates a paste. Return <code>413</code> if the text is over 1 MB and <code>429</code> if this caller creates too many. The delete key is shown once, and we store only its hash.` },
    { sig: `GET /k3Vb9QzX0aLm\n-> 200 text/html`, d: `The page for people. Return <code>404</code> when the paste is unknown, expired or removed. Using one answer for all three means a stranger cannot find out that a secret paste once existed.` },
    { sig: `GET https://raw.paste-content.example/k3Vb9QzX0aLm\n-> 200 text/plain; charset=utf-8`, d: `Only the text, for scripts. It lives on a <b>different domain</b> on purpose. The section on strangers' text explains why.` },
    { sig: `DELETE /v1/pastes/k3Vb9QzX0aLm\nX-Delete-Key: x7...\n-> 204`, d: `Removes it early. Sending the same request twice also gives <code>204</code>, so a phone with a bad connection can safely try again.` }
  ],
  data: [
    { t: 'pastes', store: 'PostgreSQL', cols: [['id', 'char(12), primary key', 'Random, and it is the link'], ['object_key', 'text', 'Where the text is stored'], ['size_bytes', 'integer'], ['created_at', 'timestamp'], ['expires_at', 'timestamp, null', 'Null means never'], ['removed_at', 'timestamp, null', 'Set when someone deletes or blocks it'], ['delete_key_hash', 'bytea']], why: `One row is one line in the notebook. Nearly every question is "find the row with this id". A second, small [[indexing|index]] on <code>expires_at</code> lets the cleaning job find old rows without reading the whole table.` },
    { t: 'paste text', store: 'Object storage such as Amazon S3', cols: [['object_key', 'for example p/k3Vb9QzX0aLm'], ['body', 'the text, compressed with gzip', 'Plain text often shrinks to about a third']], why: `[[blob-storage|Object storage]] is a service that keeps whole files under a name. It copies each file to several machines for you, it is cheaper per GB than database disks, and it never fills up.` }
  ],
  evolve: [
    { n: 'Put everything in one database table', how: `The table has the columns <code>id</code>, <code>text</code> and <code>expires_at</code>. One insert to save, one select to read. Saving is all or nothing, because it is a single row. For a tool inside your company this is the <b>right final design</b>.`, breaks: `After three years the table holds 3.6 TB, and nearly all of it is text that nobody searches. Each backup copies all of it. Restoring after an accident takes many hours instead of minutes.` },
    { n: 'Move the text to object storage', how: `The database keeps the small facts and a name that points to the text. Now the database is about 110 GB, so backups are quick. To read a paste, look up the row, check the expiry date, then fetch the text.`, breaks: `A paste of 1 MB is shared on a news site and gets 1,000 readers a second. That is 1 GB every second through your own servers, about 8 gigabits, and all of it is the same text.` },
    { n: 'Put a CDN in front', how: `A CDN keeps a copy of the page on servers close to the readers. The text never changes, so a copy is never wrong. Your servers now send a popular paste to each CDN location once, instead of to every reader.`, breaks: `A copy does not know that the paste has expired or was removed. Someone leaks a customer list, you delete it, and the CDN keeps showing it for hours. The old text also still fills your storage.` },
    { n: 'Teach copies to die, and clean up in the background', how: `Each answer carries a lifetime that is never longer than the time the paste has left. Removing a paste also tells the CDN to drop its copy. A [[message-queues|queue]] and a worker delete old text and check new pastes for malware, because no user is waiting for that.`, breaks: `Good for hundreds of millions of pastes. Much later the table itself can be split by <code>id</code>, which is easy, because every read already knows the id.` }
  ],
  diagram: {
    nodes: [
      { id: 'user', l: 'Browser', kind: 'client', c: 0, r: 0, d: `Sends text and opens links. Colouring the code (syntax highlighting) also happens here, so our servers do not have to do it.`, x: `One person is affected. Saved pastes are safe.` },
      { id: 'cdn', l: 'CDN', kind: 'lb', c: 1, r: 0, d: `Holds copies of popular pastes near the readers, each with an end time. Requests that save something pass straight through.`, x: `If it is gone, readers cannot connect. Large CDNs skip a broken location by themselves. Keep the steps ready to point your address straight at the load balancer.` },
      { id: 'lb', l: 'Load balancer', kind: 'lb', c: 2, r: 0, d: `Spreads requests over healthy servers. It also counts requests per address, so one caller cannot create a million pastes.`, x: `New and unpopular pastes are unreachable. Use a managed one, which runs on several machines.` },
      { id: 'app', l: 'Paste service\n(2+ copies)', kind: 'service', c: 2, r: 1, d: `Makes the id, checks the size, saves the text and the row, and checks expiry on every read. It keeps nothing in its own memory.`, x: `The load balancer uses the other copy. Two are enough for this traffic.` },
      { id: 'db', l: 'Paste facts\n(database)', kind: 'db', c: 3, r: 1, d: `One small row per paste: where the text is, when it expires, whether it was removed. It decides if a paste may be shown.`, x: `A standby copy takes over in a minute or two. Pastes held by the CDN stay readable. Others fail for that time.` },
      { id: 'blob', l: 'Paste text\n(object store)', kind: 'blob', c: 3, r: 2, d: `The text itself, one object per paste. Large, cheap and copied to several buildings by the provider.`, x: `No new pastes, and only CDN copies can be read. This is rare, and we accept it at a goal of 99.9%.` },
      { id: 'q', l: 'Job queue', kind: 'queue', c: 3, r: 0, d: `Holds notes such as "scan paste k3V" and "delete the text of paste 8fQ".`, x: `Scans and cleaning are late. Saving and reading go on. A nightly check finds jobs whose note was lost.` },
      { id: 'worker', l: 'Clean and scan\nworker', kind: 'worker', c: 4, r: 1, d: `Deletes expired text, looks for malware and leaked keys, and marks bad pastes as removed.`, x: `Old text uses space for longer. Expired pastes stay hidden anyway, because the paste service checks the date on each read.` }
    ],
    edges: [['user', 'cdn', 'HTTPS'], ['cdn', 'lb', 'not in cache'], ['lb', 'app'], ['app', 'db', 'facts'], ['app', 'blob', 'text'], ['app', 'q', 'scan this', 1], ['q', 'worker', 'take a job', 1], ['worker', 'db', 'mark, delete'], ['worker', 'blob', 'read, delete']],
    flows: [
      { n: 'Save a paste', steps: [['user', 'cdn', 'The browser sends the text and the chosen expiry.'], ['cdn', 'lb', 'A request that saves something is never answered from a copy, so it goes on.'], ['lb', 'app', 'The load balancer checks the limit for this caller and picks a server.'], ['app', 'blob', 'The service makes a random id, compresses the text and stores it first.'], ['app', 'db', 'Then it inserts the row. From this moment the paste exists.'], ['app', 'q', 'It adds a "scan this" note and answers with the link, without waiting for the scan.']] },
      { n: 'Read a paste', steps: [['user', 'cdn', 'The reader opens the link. If the CDN has a copy that is still valid, we are done here.'], ['cdn', 'lb', 'There is no copy, so the CDN asks our servers.'], ['lb', 'app', 'Any healthy server can answer.'], ['app', 'db', 'The service reads the row and checks that the paste is not expired and not removed.'], ['app', 'blob', 'It fetches the text.'], ['user', 'cdn', 'The answer goes back with a lifetime. The CDN keeps a copy for the next reader.']] },
      { n: 'An expired paste is cleaned', steps: [['worker', 'db', 'Every few minutes the worker asks for 1,000 rows whose expiry date has passed.'], ['worker', 'blob', 'It deletes the text first.'], ['worker', 'db', 'Only then does it delete the rows. If it crashes in between, the rows are still there and the next run repeats the work.']] }
    ]
  },
  deep: [
    { t: 'Two stores, one paste: the order of the steps', h: `<p>A paste now lives in two places, and no [[transactions|transaction]] covers both. A server can crash between the two writes. So choose the order in which a crash does the least harm.</p><ul><li><b>Row first, then text.</b> Crash in the middle, and the link works but the text is missing. The database says "this paste exists" and that is a lie.</li><li><b>Text first, then row.</b> Crash in the middle, and some text sits in storage that no row points to. No reader can ever see it. It costs a few KB.</li></ul><p>The second is clearly better. An object without a row is called an <b>orphan</b>. A weekly job lists stored objects that are older than a day and deletes those without a row. The "older than a day" part matters: an object that is two seconds old may simply be waiting for its row.</p><p>Deleting goes the other way round: first the text, then the row. If the worker crashes after the first step, the row still says what is left to do, and the next run tries again. Deleting an object that is already gone is not an error, so repeating is safe.</p><p>The general rule: <b>the row is the truth. Create it last and delete it last.</b></p>` },
    { t: 'How long must the link be?', h: `<p>We promised that links cannot be guessed. Let us check this with numbers, because "random" alone is not enough.</p><p>Take 8 characters from a-z, A-Z and 0-9. That gives 62<sup>8</sup>, about 218 trillion links. It sounds like plenty. But we store up to 360 million pastes, so about 1 guess in 600,000 hits a real one. A script that tries 1,000 links a second finds a stranger's paste about <b>every ten minutes</b>.</p><p>With 12 characters there are about 3.2 × 10<sup>21</sup> links. The same script needs close to 300 years for one hit. Four more characters cost nothing, so we take 12.</p><p>Two more rules:</p><ul><li>Use the <b>secure</b> random generator of your language. The ordinary one, such as <code>Math.random()</code>, can be predicted by someone who sees a few results.</li><li>Keep the primary key on <code>id</code>. Two equal ids are extremely unlikely at this length, and the key makes it certain: the second insert fails, and you try again with a new id.</li></ul><p>And be honest with users. A secret link is not a lock. People paste links into chats, and browsers keep them in their history. For real secrets, a login is needed.</p>`, code: `const { randomInt } = require('node:crypto');   // the secure generator
const A = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

function newId(length = 12) {
  let id = '';
  for (let i = 0; i < length; i++) id += A[randomInt(A.length)];
  return id;                                    // for example k3Vb9QzX0aLm
}` },
    { t: 'Making a paste disappear everywhere', h: `<p>One paste can exist in many places: the database, object storage, dozens of CDN locations and the reader's browser. "Delete" has to mean all of them.</p><p><b>Expiry</b> is known in advance, so we can plan for it. Every answer carries a <code>Cache-Control</code> header that says how long a copy may live. We set it to one hour, or to the time that is left, whichever is smaller. A paste with 4 minutes left gets 240 seconds. No copy outlives the paste.</p><p><b>Removal</b> is a surprise. First we set <code>removed_at</code> in the database, so our servers stop showing it. Then we call the CDN's purge function, which tells all its locations to drop the copy. If that call fails, we try again, and in the worst case the one-hour limit ends it.</p><p>Readers' browsers are out of our control, so we let them keep a copy for one minute only. The setting <code>s-maxage</code> speaks to shared caches such as a CDN, and <code>max-age</code> speaks to the browser.</p><p>Notice that correctness never depends on the cleaning job. The date check hides an old paste at once. The job only saves space. Separating "hide it now" and "delete the bytes later" is useful in many systems.</p>`, code: `function cacheHeader(expiresAt, now = Date.now()) {
  const left = expiresAt ? Math.floor((expiresAt - now) / 1000) : Infinity;
  const cdn = Math.max(0, Math.min(3600, left));    // at most one hour
  const browser = Math.min(60, cdn);                // at most one minute
  return \`public, max-age=\${browser}, s-maxage=\${cdn}\`;
}` },
    { t: 'Showing text that a stranger wrote', h: `<p>Someone saves a paste that contains <code>&lt;script&gt;steal(document.cookie)&lt;/script&gt;</code>. If your page puts that text straight into the HTML, the script runs in the browser of every reader, as if you had written it. This attack is called <b>cross-site scripting</b>, or XSS.</p><p>We use several layers, because one mistake should not be enough:</p><ul><li><b>Escape the text</b> on the page, so that <code>&lt;</code> is shown as a character and does not start a tag. Most template tools do this by default.</li><li><b>Raw text is sent as plain text</b>, with <code>Content-Type: text/plain</code> and <code>X-Content-Type-Options: nosniff</code>. The second header tells the browser not to guess that the text might be HTML.</li><li><b>Raw text lives on another domain.</b> A browser keeps each site's cookies and pages apart. If a script does run on the raw domain, it finds no login cookies and cannot touch the main site. GitHub moved the raw files of its users to a separate domain for this reason.</li></ul><p>The lesson is bigger than this page. Anything a user typed is data. The moment your system treats it as code, in HTML, in SQL or in a shell command, you have a security hole.</p>` }
  ],
  decisions: [
    { q: `Where does the text live?`, options: [{ n: 'In the database', good: 'One write, all or nothing. One system to run.', bad: 'Terabytes of text make backups and restores slow.' }, { n: 'In object storage', good: 'Cheap, endless, copied for you.', bad: 'Two writes that can half fail. A little slower per read.' }], pick: 1, why: `The text is over 30 times bigger than the facts and is never searched. Keeping it out leaves a small database that is quick to restore.`, flip: `With under about 100 GB in total, keep it in the database. PostgreSQL already moves large values out of the main table by itself.` },
    { q: `Does the text travel through our server when it is saved?`, options: [{ n: 'Yes, through our server', good: 'We can check the size and compress it. Simple for the browser.', bad: 'Our servers carry every byte.' }, { n: 'No, straight to storage with a signed link', good: 'Our servers carry nothing.', bad: 'More steps, and uploads that are started and never finished.' }], pick: 0, why: `4 pastes of 10 KB a second is 40 KB a second. There is nothing to save here.`, flip: `If people could save files of 100 MB, use a signed upload link, which lets a browser write one object for a short time.` },
    { q: `How are expired pastes deleted?`, options: [{ n: 'Check on read only', good: 'No extra job.', bad: 'A paste that nobody opens is stored for ever.' }, { n: 'Check on read, plus a cleaning worker', good: 'Hidden on time, and the space comes back.', bad: 'One more program to watch.' }, { n: 'Rules inside the object store', good: 'The provider does the work.', bad: 'Works in whole days, and the database rows stay.' }], pick: 1, why: `The check gives the correct answer on time. The worker can be late without anyone noticing.`, flip: `If the choices were only "7 days" and "30 days", a storage rule on two folders could do most of the work for free.` }
  ],
  failures: [
    { if: `The service crashes after saving the text and before inserting the row.`, then: `The author sees an error and saves again. A few KB of text stay behind that no link points to. The weekly job removes them.` },
    { if: `A paste goes viral and the CDN copy runs out.`, then: `Each CDN location may ask our servers at the same time. Most CDNs can join equal requests into one, so turn that on. Then it is a handful of requests, and not thousands.` },
    { if: `The cleaning worker stops for a week and nobody sees it.`, then: `Readers notice nothing, because the date is checked on each read. Storage grows. Set an alert on the age of the oldest expired row that still exists.` },
    { if: `A script creates 50,000 spam pastes in an hour.`, then: `The [[rate-limiting|limit]] per address answers 429. A patient attacker uses many addresses, so also ask unknown visitors to prove they are human when the total rate jumps.` },
    { if: `You remove a paste, but the call to the CDN fails.`, then: `The database already says "removed", so our servers refuse it. The purge is a job in the queue and is tried again. If it never works, the copy dies within an hour. This is the reason to keep that lifetime short.` }
  ],
  mistakes: [
    { m: `Using 1, 2, 3 as the link.`, fix: `Anyone can read all pastes by counting. Use a long random id from a secure generator.` },
    { m: `Adding Redis, shards and Kafka to the first drawing.`, fix: `The numbers say 4 writes and 40 reads a second. Say that aloud and leave them out.` },
    { m: `Caching every page for a day, whatever its expiry.`, fix: `The lifetime of a copy must never be longer than the time the paste has left.` },
    { m: `Trusting the cleaning job to hide expired pastes.`, fix: `Jobs are late and jobs fail. Check the date on each read, and let the job save space.` },
    { m: `Showing user text without escaping it.`, fix: `Treat it as data, send raw text as plain text, and put it on another domain.` }
  ],
  lld: {
    zoom: `We open the <b>Paste service</b> box. The traffic is tiny, so the interesting part is not speed but <b>getting the order of small steps right</b>: text before row, a random id that may collide, a delete key that is stored only as a hash, one "not found" for three different reasons, and a cache header that never outlives the paste. The database, the object store and the job queue stay outside behind three small interfaces. The CDN is not in the code at all; the service talks to it only through the <code>Cache-Control</code> header it returns and the purge job it queues.`,
    flow: [
      `<b>Save:</b> the controller calls <code>PasteService.create(text, expiry)</code>. The service counts the UTF-8 bytes and refuses anything over 1 MB before doing any work.`,
      `It makes an object key from a fresh UUID (not from the paste id, for a reason explained in the code), compresses the text and calls <code>BlobStore.put</code>. The text is now stored, but no link points to it yet.`,
      `It makes a random delete key, keeps only its SHA-256 hash, and asks <code>IdGenerator.next()</code> for a 12-character id. <code>PasteRepository.insertIfAbsent</code> inserts the row; if the id is already taken, it tries a new id with the same text.`,
      `Once the row exists, it calls <code>JobPublisher.scan(id)</code> without waiting and returns a <code>Created</code> with the id and the delete key.`,
      `<b>Read:</b> <code>read(id)</code> finds the row and asks the <code>Paste</code> itself whether it is visible now. Unknown, expired and removed all return empty, which the controller turns into the same 404.`,
      `For a visible paste it fetches and unzips the text and returns a <code>Served</code> with the text and the header from <code>CachePolicy</code>: at most one hour for the CDN, one minute for the browser, and never more than the time left.`,
      `<b>Delete:</b> <code>delete(id, key)</code> compares hashes in constant time, then <code>markRemoved</code> sets <code>removed_at</code> only if it was empty. Only the call that changed the row queues the purge job.`
    ],
    classes: [
      { n: 'PasteService', kind: 'class', role: `Holds the rules of the box: size limit, the order of writes, who may delete, and what may be shown. It talks only to interfaces.`, has: ['IdGenerator ids', 'PasteRepository repo', 'BlobStore blobs', 'JobPublisher jobs', 'Clock clock', 'SecureRandom random'], does: ['Created create(String text, Expiry expiry)', 'Optional<Served> read(String id)', 'void delete(String id, String deleteKey)'] },
      { n: 'Paste', kind: 'record', role: `One row in the notebook. It knows one rule about itself: whether it may be shown at a given moment.`, has: ['String id', 'String objectKey', 'int sizeBytes', 'Instant createdAt', 'Instant expiresAt (null = never)', 'Instant removedAt (null = not removed)', 'byte[] deleteKeyHash'], does: ['boolean visibleAt(Instant now)'] },
      { n: 'Expiry', kind: 'enum', role: `The four choices the author has. Turning a choice into a date lives here, so a fifth choice is one line.`, has: ['TEN_MINUTES, ONE_DAY, ONE_MONTH, NEVER', 'Duration length'], does: ['Instant from(Instant now)  // null for NEVER'] },
      { n: 'Created, Served', kind: 'record', role: `What the service gives back. <code>Created</code> holds the id and the delete key shown once. <code>Served</code> holds the text and its cache header.`, has: ['String id, String deleteKey  (Created)', 'String text, String cacheControl  (Served)'] },
      { n: 'CachePolicy', kind: 'class', role: `One pure function that decides how long copies may live. Kept apart because it is the rule most likely to be argued about and tuned.`, does: ['static String header(Instant expiresAt, Instant now)'] },
      { n: 'IdGenerator', kind: 'interface', role: `"Give me a new link id." The real one draws 12 characters from a secure random source.`, does: ['String next()'] },
      { n: 'PasteRepository', kind: 'interface', role: `The rows in PostgreSQL. Each method is one SQL statement whose condition does the important work.`, does: ['boolean insertIfAbsent(Paste p)  // primary key decides', 'Optional<Paste> find(String id)', 'boolean markRemoved(String id, Instant at)  // WHERE removed_at IS NULL'] },
      { n: 'BlobStore', kind: 'interface', role: `The cheap shelves: object storage such as S3. Deleting a missing object is not an error, so retries are safe.`, does: ['void put(String key, byte[] bytes)', 'byte[] get(String key)', 'void delete(String key)'] },
      { n: 'JobPublisher', kind: 'interface', role: `Puts notes in the job queue for the worker. Must return quickly and never block a save.`, does: ['void scan(String pasteId)', 'void purge(String pasteId)'] }
    ],
    patterns: [
      { p: 'Repository', where: 'PasteRepository and BlobStore', why: `Each hides one product behind a few methods. The twist with 1 GB files changes how bytes arrive, and only the <code>BlobStore</code> side grows; the rules in the service stay readable.` },
      { p: '[[behavioural-patterns|Strategy]]', where: 'IdGenerator', why: `The deep dive worked out that 12 random characters are needed. A test can pass a generator that returns a taken id first, which is the only way to test the retry.` },
      { p: 'Rich domain object', where: 'Paste.visibleAt and Expiry.from', why: `"May this be shown now?" is answered by the paste itself, in one place. The read path, a future "list my pastes" page and the cleaning worker all ask the same method, so they cannot disagree.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructor of PasteService', why: `The <code>Clock</code> is passed in, so a test can create a 10-minute paste, move time on by 11 minutes and check that it is gone, without sleeping.` }
    ],
    code: { lang: 'Java 21', src: `public enum Expiry {
  TEN_MINUTES(Duration.ofMinutes(10)), ONE_DAY(Duration.ofDays(1)), ONE_MONTH(Duration.ofDays(30)), NEVER(null);
  private final Duration length;
  Expiry(Duration length) { this.length = length; }
  Instant from(Instant now) { return length == null ? null : now.plus(length); }
}

public record Paste(String id, String objectKey, int sizeBytes, Instant createdAt,
                    Instant expiresAt, Instant removedAt, byte[] deleteKeyHash) {
  boolean visibleAt(Instant now) {
    return removedAt == null && (expiresAt == null || now.isBefore(expiresAt));
  }
}

public final class PasteService {
  static final int MAX_BYTES = 1_000_000, MAX_TRIES = 3;
  private final IdGenerator ids;
  private final PasteRepository repo;
  private final BlobStore blobs;
  private final JobPublisher jobs;
  private final Clock clock;
  private final SecureRandom random = new SecureRandom();   // safe to share between threads

  public PasteService(IdGenerator ids, PasteRepository repo, BlobStore blobs, JobPublisher jobs, Clock clock) {
    this.ids = ids; this.repo = repo; this.blobs = blobs; this.jobs = jobs; this.clock = clock;
  }

  public Created create(String text, Expiry expiry) {
    byte[] raw = text.getBytes(StandardCharsets.UTF_8);
    if (raw.length > MAX_BYTES) throw new PasteTooLargeException(raw.length);   // 413
    // Never name the object after the id: if the id turned out to be taken,
    // put() would overwrite a stranger's text before the insert could fail.
    String objectKey = "p/" + UUID.randomUUID();
    blobs.put(objectKey, gzip(raw));                  // text first: a crash leaves only an orphan
    byte[] secret = new byte[16];
    random.nextBytes(secret);
    String deleteKey = Base64.getUrlEncoder().withoutPadding().encodeToString(secret);
    Instant now = clock.instant();
    for (int i = 0; i < MAX_TRIES; i++) {
      Paste p = new Paste(ids.next(), objectKey, raw.length, now, expiry.from(now), null, sha256(deleteKey));
      if (repo.insertIfAbsent(p)) {                   // row last: from here on the paste exists
        jobs.scan(p.id());                            // nobody waits for the scan
        return new Created(p.id(), deleteKey);        // shown once; we keep only the hash
      }
    }
    throw new IllegalStateException("no free id after " + MAX_TRIES + " tries");
  }

  public Optional<Served> read(String id) {
    Instant now = clock.instant();
    Optional<Paste> row = repo.find(id).filter(p -> p.visibleAt(now));  // unknown, expired, removed: one answer
    if (row.isEmpty()) return Optional.empty();
    Paste p = row.get();
    String text = gunzip(blobs.get(p.objectKey()));
    return Optional.of(new Served(text, CachePolicy.header(p.expiresAt(), now)));
  }

  public void delete(String id, String deleteKey) {
    Optional<Paste> row = repo.find(id);
    if (row.isEmpty()) return;                        // already gone: 204 again
    if (!MessageDigest.isEqual(row.get().deleteKeyHash(), sha256(deleteKey)))
      throw new WrongDeleteKeyException();            // constant-time compare, then 403
    if (repo.markRemoved(id, clock.instant()))        // only the first call changes the row
      jobs.purge(id);                                 // CDN purge and byte cleanup, retried by the queue
  }

  static byte[] gzip(byte[] raw) {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    try (GZIPOutputStream gz = new GZIPOutputStream(out)) { gz.write(raw); }
    catch (IOException e) { throw new UncheckedIOException(e); }
    return out.toByteArray();                         // after close, so the gzip trailer is written
  }

  static String gunzip(byte[] bytes) {
    try (GZIPInputStream in = new GZIPInputStream(new ByteArrayInputStream(bytes))) {
      return new String(in.readAllBytes(), StandardCharsets.UTF_8);
    } catch (IOException e) { throw new UncheckedIOException(e); }
  }

  static byte[] sha256(String s) {
    try { return MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)); }
    catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
  }
}

final class CachePolicy {
  static String header(Instant expiresAt, Instant now) {
    long left = expiresAt == null ? Long.MAX_VALUE : Duration.between(now, expiresAt).getSeconds();
    long cdn = Math.max(0, Math.min(3600, left));     // at most one hour, never past expiry
    long browser = Math.min(60, cdn);                 // browsers are out of our reach: one minute
    return "public, max-age=" + browser + ", s-maxage=" + cdn;
  }
}` },
    conc: `<p>Request threads share one <code>PasteService</code>. Its fields are <code>final</code>, and the one object with internal state, <code>SecureRandom</code>, is documented as safe to share. Everything else in a request lives in local variables.</p><p>The races that matter happen between machines, so the database settles them. Two servers that draw the same id both call <code>insertIfAbsent</code>; the primary key lets one win and the other retries. Two delete requests for the same paste (a phone retrying on a bad connection) both pass the key check, but <code>markRemoved</code> runs <code>UPDATE ... SET removed_at = ? WHERE id = ? AND removed_at IS NULL</code>, so only one sees "1 row changed" and queues the purge. A read racing a delete may still show the text once, a few milliseconds before the row changes; that is the same promise as the expiry goal.</p><p>The <code>byte[]</code> inside the <code>Paste</code> record is never written after creation, which is what keeps the record safe to share.</p>`,
    extend: `<p>The private-from-us twist moves encryption into the browser. The service then stores bytes it cannot read: <code>create</code> takes a <code>byte[]</code> instead of a <code>String</code>, gzip moves to the browser, and the scan job is dropped. The order of writes, the delete key and <code>visibleAt</code> do not change. The 1 GB twist adds a second way in (a signed upload link plus a "complete" call that inserts the row), and the rule "row last" stays the same.</p><p>The Single Responsibility idea from [[solid]] is why these are small edits: the cache rule, the expiry choices and the visibility rule each live in one place. What we did not abstract: compression. There is one format, gzip, and an interface for it would be a guess about a future that may never come.</p>`,
    test: `<p>Build the service with an in-memory map as the repository, a map as the blob store, a list as the job publisher and <code>Clock.fixed</code>. One behaviour per test: text over 1 MB throws and stores nothing; a saved paste can be read back unchanged, including non-English text; a generator that returns a taken id first makes the service retry, and the first paste's text is untouched; a 10-minute paste is gone after 11 minutes; a removed paste returns empty; a wrong delete key throws; the second delete with the right key queues no second purge.</p><p>Test <code>CachePolicy.header</code> alone with a table of cases: 4 minutes left gives <code>s-maxage=240</code>, "never" gives 3600, already expired gives 0. An integration test against real PostgreSQL checks that <code>markRemoved</code> changes a row only once.</p>`
  },
  twists: [
    { q: `Now pastes must be private from us too: our servers may never be able to read the text.`, a: `Go back to <b>Contract</b>. The browser now makes a random key, encrypts the text, and uploads only the scrambled bytes. The key goes in the part of the link after <code>#</code>, which browsers never send to a server, so we store data we cannot read. See [[encryption]]. The scan worker loses its main job, because it cannot look for malware or leaked passwords. Abuse handling flips to reports: a person who reports a paste sends the full link, and staff remove it by id. Gzip moves to the browser too, before encryption. The two stores, random ids, expiry on copies and the separate raw domain stay.` },
    { q: `Now a paste may be a log file of up to 1 GB.`, a: `Go back to <b>Ask</b>, where the 1 MB limit set the upload path. The decision "Does the text travel through our server?" flips: the browser gets a signed upload link and sends the file straight to object storage in parts. Unfinished uploads become common, so a storage rule deletes them after a day, and the row is created only when the upload is complete. Reading changes too. The page shows the first 1 MB as a preview, and the raw link lets tools fetch byte ranges. Scanning 1 GB costs real time, so the worker scans in the background and limits work per file. Expiry, the CDN rules and the row as the truth stay.` },
    { q: `Now there are 1 billion pastes a month, 100 times more, mostly logs from build machines that nobody reads.`, a: `Go back to <b>Size</b>. Writes become about 385 a second, and over three years the text grows to about 360 TB and the facts to about 11 TB. The database is no longer small, so split the <code>pastes</code> table by id, which every read already knows. Cost now leads. Most pastes are never opened, so move text older than 30 days to a cheaper storage class, and make "1 month" the default expiry for machine callers, with an API key per caller and a quota. The cleaning worker becomes important, not optional. Reads stay tiny, so the CDN and the read path stay as they are. See [[sharding]].` }
  ],
  pitch: `A paste has a big part and a small part. The text goes into object storage, and one small row per paste goes into PostgreSQL with the expiry date and a pointer to the text. To save, I store the text first and the row last, so a crash can only leave unused text behind. Links are 12 random characters, so nobody can guess them. Reads go through a CDN. Pastes never change, so copies are never wrong, and I limit the lifetime of each copy to the time the paste has left. Every read that reaches us checks the expiry date, and a background worker deletes old text later. Traffic is tiny, about 4 writes and 40 reads a second, so two servers and one database are enough. The main risks are abuse and hostile text, so I limit callers, scan new pastes and serve raw text from a separate domain.`,
  asks: [
    { q: `Why not keep it all in PostgreSQL?`, a: `For a small site I would. It is simpler and one write covers everything. At 3.6 TB, backups and restores become painful, and all that weight is text we never search. The number that changes my mind is how long a restore takes.` },
    { q: `Do we need a cache such as Redis here?`, a: `No. Popular pastes are answered by the CDN, and the rest is perhaps 190 primary-key reads a second at the worst. I would rather not run another system for that.` },
    { q: `Two people paste the same text. Do you store it twice?`, a: `Yes. Storing it once means counting how many pastes use it before I may delete it, and mistakes there lose data. At this size the saving is not worth the risk.` },
    { q: `How would you build "delete after one reading"?`, a: `Those pastes must never reach the CDN, so I send no-store. The first reader must win alone, so I use one update: set removed_at where id matches and removed_at is null. If it changed one row, show the text. I also ask for a click first, because chat programs open links to build a preview.` },
    { q: `What if the law says content must be gone within the hour?`, a: `Removal hides it at once on our side, the purge clears the CDN, and the one-hour lifetime is the safety net. If one hour is the strict limit, I would lower that lifetime to ten minutes and accept more traffic.` },
    { q: `What do you watch in production?`, a: `Errors when saving, read time at the 99th percentile, the share of reads that the CDN answers, the age of the oldest expired row, and the number of new pastes per minute. A jump in the last one usually means spam.` }
  ],
  quiz: [
    { q: `Why are the text and the facts kept in two places?`, o: ['Databases cannot store text', 'It makes links shorter', 'The text is far larger, and it only needs to be fetched by name', 'It removes the need for backups'], a: 2, why: `Databases can store text well. Here the size of it makes the database slow to back up and restore, with no benefit in return.` },
    { q: `In which order do we save?`, o: ['The text, then the row', 'The row, then the text', 'Both at once, the order is not important', 'The CDN, then the row'], a: 0, why: `A crash in the middle then leaves only unused text. The other order leaves a link that leads to nothing.` },
    { q: `A paste expires in 3 minutes. How long may the CDN keep its copy?`, o: ['1 hour, as always', '1 day', 'It may not keep it at all', 'At most 3 minutes'], a: 3, why: `Take the smaller of the normal lifetime and the time left. Caching it for 3 minutes is safe and still useful.` },
    { q: `The cleaning worker has been down for two days. What do readers of expired pastes see?`, o: ['The old text', 'A "not found" page', 'A server error', 'An empty page'], a: 1, why: `Each read checks the expiry date. The worker only gives the space back.` },
    { q: `What is the point of serving raw text from a different domain?`, o: ['A script in the text cannot reach the cookies of the main site', 'It is faster', 'It costs less', 'It hides the text from search engines'], a: 0, why: `Browsers keep different sites apart. If something slips through, it lands in a place with nothing to steal.` }
  ],
  recap: [`Split big bytes from small facts. Give each the store that suits it.`, `With two writes and no shared transaction, pick the order in which a crash does the least harm.`, `Data that never changes is easy to copy anywhere.`, `A copy must never live longer than the thing it copies.`, `Hide now, delete later. Correctness belongs to the check, and space belongs to the job.`, `Work out how long a guess takes before you call a link secret.`, `Small numbers deserve a small design. Say so.`],
  sources: [
    { t: 'System Design Primer: Design Pastebin.com', u: 'https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/pastebin/README.md' },
    { t: 'GitHub: New user content domains (why raw files moved)', u: 'https://developer.github.com/changes/2014-04-25-user-content-security' },
    { t: 'Amazon S3: Managing the lifecycle of objects', u: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lifecycle-mgmt.html' },
    { t: 'PostgreSQL manual: TOAST, how large values are stored', u: 'https://www.postgresql.org/docs/current/storage-toast.html' },
    { t: 'MDN: Cache-Control, max-age and s-maxage', u: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control' }
  ]
});
