SD.q({
  id: 'url-shortener',
  story: `Think of the cloakroom at a theatre. You hand over a big coat and get a small numbered ticket. Later you show the ticket and get the coat back. A URL shortener does the same thing: you hand over a long link, it gives you a small ticket such as <code>bit.ly/3xK9aZ</code>, and anyone who shows that ticket is sent to the long link.`,
  core: `Two things are hard. First, handing out tickets that are short and <b>never repeated</b>, even when many servers hand them out at once. Second, answering "where does this ticket go?" very fast, because links are opened far more often than they are created.`,
  clarify: [
    { q: `How many links are created, and how many times is each one opened?`, a: `Assume 100 million new links a month and about 100 opens per link.`, why: `The ratio matters more than the totals. 100 reads for every write tells you to spend your effort on the read path, which points to [[caching]].` },
    { q: `How short must the code be, and which characters are allowed?`, a: `7 characters from a-z, A-Z and 0-9.`, why: `That is 62 possible characters per position. 62<sup>7</sup> is about 3.5 trillion codes, so running out is not a concern.` },
    { q: `Can a user choose their own code, such as /summer-sale?`, a: `Yes, if it is free.`, why: `Custom codes share one namespace with generated ones, so the database must reject duplicates. You cannot rely on the generator alone for uniqueness.` },
    { q: `Do links expire?`, a: `Optional expiry date. The default is never.`, why: `The redirect must check the date, and something has to clean up old rows later. It also limits how long you may cache an entry.` },
    { q: `Do we need click statistics?`, a: `Yes, a simple count per link. It may be a minute behind.`, why: `"May be behind" is a gift. It lets you count in the background instead of slowing every redirect.` },
    { q: `What is worse: a redirect that fails, or a new link that takes a second to work?`, a: `A failed redirect is much worse.`, why: `It tells you to choose availability over perfect freshness on the read path. See [[consistency]].` }
  ],
  fr: [`Given a long URL, return a short URL.`, `Given a short URL, redirect to the long URL.`, `Let the user pick a custom code and an expiry date.`, `Show how many times a link was opened.`],
  out: [`User accounts and billing`, `Editing a link after it is created`, `Detailed analytics by country or device (see [[q:web-analytics|web analytics]])`],
  nfr: [
    { k: 'Redirect speed', v: 'Under 50 ms at the server for 99% of requests', why: 'The user wants the target page. Every millisecond here is pure waiting.' },
    { k: 'Availability', v: '99.99% for redirects', why: 'A dead shortener breaks every link ever shared, including printed ones. That is about 52 minutes of downtime a year.' },
    { k: 'Uniqueness', v: 'One code never points to two URLs', why: 'This is a correctness rule, not a performance goal. No trade-off is allowed.' },
    { k: 'Durability', v: 'Links survive for years', why: 'So the source of truth must be a replicated database on disk, not a cache.' }
  ],
  est: {
    inputs: [
      { k: 'links', l: 'New links per month', v: 1e8, min: 1e5, max: 1e10 },
      { k: 'ratio', l: 'Opens per link', v: 100, min: 1, max: 10000 },
      { k: 'bytes', l: 'Bytes stored per link', v: 500, min: 100, max: 2000, u: 'B' },
      { k: 'years', l: 'Years kept', v: 5, min: 1, max: 20 }
    ],
    rows: [
      { l: 'Writes per second', f: v => v.links / 2.6e6, n: 'A month is about 2.6 million seconds. One ordinary database handles this number easily.' },
      { l: 'Redirects per second, average', f: v => v.links * v.ratio / 2.6e6, n: 'This is the number that shapes the design.' },
      { l: 'Redirects per second, at peak', f: v => v.links * v.ratio / 2.6e6 * 3, n: 'Traffic is never flat. Three times the average is a fair guess for the busy hour.' },
      { l: 'Total links stored', f: v => v.links * 12 * v.years, n: 'Compare with 3.5 trillion possible 7-character codes.' },
      { l: 'Storage', f: v => v.links * 12 * v.years * v.bytes, u: 'B', n: 'A few terabytes fits on one large disk, before copies and indexes.' },
      { l: 'Memory to cache one busy day', f: v => v.links / 30 * v.ratio * 0.2 * v.bytes, u: 'B', n: 'Upper bound: assumes 20% of a day\'s opens are for different links.' }
    ],
    so: `At the default numbers, writes are tiny (about 40 a second) and reads are moderate (about 4,000 a second, 12,000 at peak). <b>You do not need a sharded database on day one.</b> You need one good database, read copies and a cache. Saying this out loud is what separates estimating from reciting.`
  },
  api: [
    { sig: `POST /v1/links\n{ "url": "https://...", "custom": "summer-sale", "expiresAt": "2027-01-01" }\n-> 201 { "code": "3xK9aZ", "shortUrl": "https://sho.rt/3xK9aZ" }`, d: `Creates a link. Return <code>409 Conflict</code> if the custom code is taken. Return <code>400</code> if the URL is not http or https, because links such as <code>javascript:</code> are an attack.` },
    { sig: `GET /{code}\n-> 302 Location: https://the-long-url...`, d: `The redirect. Return <code>404</code> if the code is unknown and <code>410 Gone</code> if it expired.` },
    { sig: `GET /v1/links/{code}/stats\n-> 200 { "opens": 18234 }`, d: `Reads the count. Slightly old numbers are fine.` }
  ],
  data: [
    { t: 'links', store: 'PostgreSQL or DynamoDB', cols: [['code', 'varchar(16), primary key', 'The lookup key. The primary key gives both speed and the uniqueness rule.'], ['long_url', 'text'], ['owner_id', 'bigint, null', 'Who made it'], ['created_at', 'timestamp'], ['expires_at', 'timestamp, null']], why: `There is one query that matters: find a row by <code>code</code>. No joins, no ranges. Either a relational or a key-value store works. Pick the one your team already runs.` },
    { t: 'link_stats', store: 'Same database', cols: [['code', 'varchar(16), primary key'], ['opens', 'bigint', 'Updated in batches by a worker']], why: `Kept separate from <code>links</code> so that constant counter updates do not lock or bloat the table every redirect depends on.` }
  ],
  evolve: [
    { n: 'One server, one database', how: `A single app inserts a row, gets an auto-increment id such as 125, and converts it to base 62 to make the code. A redirect looks the row up by its primary key.`, breaks: `It works, and it is correct. But if the server restarts, every link on the internet is dead. One machine is a single point of failure.` },
    { n: 'Several servers behind a load balancer', how: `The app keeps no state, so you can run three copies and let a [[load-balancing|load balancer]] share the traffic. The database gets a standby copy that can take over.`, breaks: `Every redirect still goes to the database. A viral link sends 10,000 identical queries a second for the same row.` },
    { n: 'Add a cache', how: `Keep <code>code → long_url</code> in Redis. Check there first and go to the database only on a miss. Links almost never change, so this is the ideal thing to cache.`, breaks: `Creating codes from one database counter means all writes depend on one machine. The codes are also guessable: after <code>/abc1</code> comes <code>/abc2</code>.` },
    { n: 'Hand out ranges of ids, count clicks in the background', how: `Each app server reserves a block of 1,000 ids and uses them from memory. A reversible shuffle turns each id into a random-looking code. Redirects drop a "clicked" message in a queue and a worker adds up the counts.`, breaks: `Good for billions of links. Past that, [[sharding|shard]] the table by code and put servers on several continents.` }
  ],
  diagram: {
    nodes: [
      { id: 'user', l: 'Browser', kind: 'client', c: 0, r: 1, d: `Sends <code>GET /3xK9aZ</code> and follows the redirect it gets back.`, x: `One user is affected. Nothing for you to do.` },
      { id: 'lb', l: 'Load balancer', kind: 'lb', c: 1, r: 1, d: `Spreads requests over healthy app servers and stops sending traffic to one that fails its health check.`, x: `Everything stops, so run at least two. Cloud load balancers already do this for you.` },
      { id: 'app', l: 'Link service', kind: 'service', c: 2, r: 1, d: `Creates codes and answers redirects. It keeps nothing important in memory, so any copy can answer any request.`, x: `The load balancer sends traffic to the other copies. Up to 1,000 reserved ids are lost, which is fine because we have trillions.` },
      { id: 'ids', l: 'ID range\nallocator', kind: 'db', c: 2, r: 0, d: `One row holding "next free block". A server adds 1,000 to it in one atomic step and then owns that block.`, x: `Servers keep going with the ids they already hold. Nobody can create links once blocks run out, but redirects are untouched.` },
      { id: 'cache', l: 'Redis cache', kind: 'cache', c: 3, r: 0, d: `Holds popular <code>code → long_url</code> pairs in memory. An answer takes well under a millisecond, plus the network trip.`, x: `Every redirect falls through to the database. It must survive this, so test it, and limit how many requests may query the database at once.` },
      { id: 'db', l: 'Links database', kind: 'db', c: 3, r: 1, d: `The source of truth. If the cache and the database disagree, the database is right.`, x: `A standby is promoted, usually within a minute. Cached links keep working during the gap. New links fail.` },
      { id: 'replica', l: 'Read replica', kind: 'db', c: 4, r: 1, d: `A copy that receives changes a moment after the main database. It serves cache misses and can take over.`, x: `Reads go to the main database until a new copy is built.` },
      { id: 'q', l: 'Click queue', kind: 'queue', c: 2, r: 2, d: `Stores "this code was opened" messages so that the redirect does not wait for counting.`, x: `Counts are lost or delayed. Redirects must not fail because of it, so the app sends clicks without waiting for an answer.` },
      { id: 'worker', l: 'Count worker', kind: 'worker', c: 3, r: 2, d: `Reads a batch of clicks, adds them up per code and writes one update per code instead of one per click.`, x: `Messages wait in the queue. When it restarts, it catches up.` }
    ],
    edges: [['user', 'lb', 'HTTPS'], ['lb', 'app'], ['app', 'ids', 'get block'], ['app', 'cache', 'look up'], ['app', 'db', 'miss, write'], ['db', 'replica', 'copy', 1], ['app', 'q', 'clicked', 1], ['q', 'worker', 'batch', 1], ['worker', 'db', 'add count']],
    flows: [
      { n: 'Open a link', steps: [['user', 'lb', 'The browser asks for /3xK9aZ.'], ['lb', 'app', 'The load balancer picks any healthy copy of the service.'], ['app', 'cache', 'The service looks for the code in Redis. For popular links it is there, and we skip the database.'], ['app', 'db', 'On a miss, it reads the row by primary key and stores the answer in Redis for next time.'], ['app', 'q', 'It drops a "clicked" message in the queue and does not wait.'], ['user', 'lb', 'The browser receives "302, go to the long URL" and leaves. Done in a few milliseconds.']] },
      { n: 'Create a link', steps: [['user', 'lb', 'The user submits a long URL.'], ['lb', 'app', 'Any copy of the service can handle it.'], ['app', 'ids', 'Only if its block is used up, the service reserves the next 1,000 ids. Most requests skip this step.'], ['app', 'db', 'It turns the id into a 7-character code and inserts the row. The primary key rejects any duplicate.'], ['db', 'replica', 'The new row is copied to the replica a few milliseconds later.']] },
      { n: 'Count clicks', steps: [['app', 'q', 'Thousands of click messages arrive each second.'], ['q', 'worker', 'The worker takes 1,000 messages at a time.'], ['worker', 'db', 'It writes "add 830 to 3xK9aZ" once, instead of 830 separate updates.']] }
    ]
  },
  deep: [
    { t: 'Making a short code that is never repeated', h: `<p>There are three common ways, and you should be able to compare them.</p><ul><li><b>Hash the URL</b> (for example SHA-256) and keep the first 7 characters. Simple, but two URLs can give the same 7 characters. With a billion links stored in a space of 3.5 trillion, roughly 1 new code in 3,500 collides, so you must check and retry.</li><li><b>Random code.</b> The same collision problem and the same fix. Codes cannot be guessed.</li><li><b>Counter, converted to base 62.</b> Ids never repeat, so codes never collide. You need a way to share the counter between servers, and you should shuffle the result so codes are not guessable.</li></ul><p>Base 62 is just another way to write a number, the way binary uses two digits. Whichever way you pick, keep the primary key on <code>code</code>. It is the last line of defence if your generator has a bug.</p>`, code: `const A = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';\nfunction toBase62(n) {          // 125 -> "21"\n  let s = '';\n  do { s = A[n % 62] + s; n = Math.floor(n / 62); } while (n > 0);\n  return s;\n}` },
    { t: 'Why 302 and not 301', h: `<p>Both status codes redirect. The difference is what the browser remembers.</p><ul><li><b>301 Moved Permanently</b>: the browser may remember the answer and never ask you again. Less traffic for you, but you stop seeing clicks, and you cannot expire or block the link for that person.</li><li><b>302 Found</b>: by default the browser asks you every time. You pay for more traffic and get correct counts, working expiry, and the power to disable a link that turns out to be a scam.</li></ul><p>We promised counts and expiry, so 302 follows directly from the requirements. This is a good example of a tiny technical choice that is really a product choice.</p>` },
    { t: 'What the cache does, and how it goes wrong', h: `<p>The pattern is called <b>cache-aside</b>: look in the cache, on a miss read the database, then put the answer in the cache. A small share of links gets most of the opens, so even a modest cache answers most requests.</p><p>Three problems to mention before anyone asks:</p><ul><li><b>Expiry.</b> Set the cache lifetime to the smaller of one day and the time left before the link expires. Otherwise an expired link keeps working.</li><li><b>Stampede.</b> When a very hot entry disappears, thousands of requests miss together and all query the database. Let one request refill it while the others wait. See [[cache-invalidation]].</li><li><b>Codes that do not exist.</b> Bots try random codes. Each one misses the cache and hits the database. Cache the answer "not found" for a minute too.</li></ul>` },
    { t: 'When one database is no longer enough', h: `<p>At the default numbers you reach about 6 billion rows and 3 TB in five years. That still fits on one large server, but backups and index rebuilds become slow. This is when you split the table, which is called [[sharding]].</p><p>Shard by a hash of <code>code</code>. Every redirect knows the code, so every redirect goes to exactly one shard. The cost appears elsewhere: "show all links made by user 42" now has to ask every shard, or needs a second table organised by owner. Choosing a shard key always means choosing which question stays cheap.</p>` }
  ],
  decisions: [
    { q: `How do we generate codes?`, options: [{ n: 'Hash and cut', good: 'No shared state. The same URL can give the same code.', bad: 'Collisions need a check and a retry on every write.' }, { n: 'Counter with blocks', good: 'No collisions, and almost no coordination.', bad: 'Needs a small allocator, and a shuffle to stop guessing.' }, { n: 'Random', good: 'Very simple. Cannot be guessed.', bad: 'Collisions grow as the space fills up.' }], pick: 1, why: `Writes stay simple and never need a retry. Losing part of a block in a crash costs nothing, because we have far more codes than links.`, flip: `If links are private, unguessable codes matter more than avoiding retries. Choose random and make the code longer.` },
    { q: `Which database?`, options: [{ n: 'PostgreSQL', good: 'Well known, unique keys, easy extra queries later.', bad: 'You have to shard it yourself at very large sizes.' }, { n: 'DynamoDB or Cassandra', good: 'Splits data across machines for you. Great at key lookups.', bad: 'Awkward for any question you did not plan for.' }], pick: 0, why: `40 writes a second and a few terabytes is comfortable for one server. Choose the simple tool until the numbers say otherwise.`, flip: `If the estimate were 100 times larger, or the team already ran DynamoDB, a key-value store would be the better choice.` },
    { q: `How do we count clicks?`, options: [{ n: 'Update the row on each redirect', good: 'Exact and immediate.', bad: 'Every read becomes a write. A viral link fights over one row.' }, { n: 'Queue and batch', good: 'The redirect stays fast. One write covers thousands of clicks.', bad: 'Counts are behind by seconds. One more part to run.' }], pick: 1, why: `The requirement said a minute of delay is fine. Use the slack you were given.`, flip: `For an internal tool with ten clicks a second, update the row directly and skip the queue.` }
  ],
  failures: [
    { if: `Redis goes down at peak.`, then: `12,000 lookups a second fall on the database. Primary-key reads are cheap, so replicas may cope, but do not hope. Load-test it, keep a tiny in-process cache in each app server for the hottest links, and cap concurrent database queries.` },
    { if: `The main database fails.`, then: `A standby takes over. Copying is usually asynchronous, so the last few links created may be missing. If you told a user "created" and the row is gone, that is a broken promise. Wait for one standby to confirm each write if that matters to you.` },
    { if: `One link goes viral and gets 100,000 opens a second.`, then: `All of them hit one cache key on one Redis machine. This is a hot key. The in-process cache fixes it: each app server asks Redis once every few seconds.` },
    { if: `Someone uses us to hide links to malware.`, then: `Check new URLs against a safe-browsing list, limit how many links one caller may create (see [[q:rate-limiter|rate limiter]]), and be able to switch a link off at once. That last part only works because we chose 302.` }
  ],
  mistakes: [
    { m: `Starting with "we will use Kafka and Cassandra".`, fix: `Start with the questions and the numbers. At 40 writes a second, that choice needs a reason you do not have.` },
    { m: `Saying "hashes are unique".`, fix: `A full hash practically is. The first 7 characters of one are not.` },
    { m: `Generating a code, checking that it is free, then inserting it.`, fix: `Two servers can both see "free". Insert first and let the primary key reject the duplicate.` },
    { m: `Putting click counting inside the redirect.`, fix: `Ask what the user is waiting for. They are not waiting for your statistics.` },
    { m: `Forgetting peak traffic.`, fix: `Multiply the average by 2 to 5 and say why.` }
  ],
  lld: {
    zoom: `We open the <b>Link service</b> box from the diagram. Everything interesting happens there: making a code, saving it safely, and answering a redirect from the cache or the database. The load balancer, Redis and the database stay outside as things we talk to through small interfaces, so the core logic never depends on a specific product.`,
    flow: [
      `<b>Create:</b> the HTTP controller turns JSON into a call to <code>LinkService.shorten(url, custom, expiresAt)</code>. Checking the URL happens here, before any work.`,
      `LinkService asks its <code>CodeGenerator</code> for a code, unless the user chose one. It does not know <em>how</em> codes are made: that is the generator's job.`,
      `It builds an immutable <code>Link</code> and calls <code>LinkRepository.insertIfAbsent</code>. The database primary key decides. If the code is taken, a generated code is retried and a custom code returns "taken".`,
      `<b>Redirect:</b> <code>LinkService.resolve(code)</code> looks in <code>LinkCache</code> first. On a miss it reads <code>LinkRepository.find</code> and fills the cache, including a short "not found" entry.`,
      `If the link exists and has not expired, it tells <code>ClickPublisher</code> "clicked" without waiting, and returns the long URL. The controller turns that into a 302.`
    ],
    classes: [
      { n: 'LinkService', kind: 'class', role: `The heart of the box. It holds the rules: validate, generate, save, resolve, expire. It only talks to interfaces.`, has: ['CodeGenerator generator', 'LinkRepository repo', 'LinkCache cache', 'ClickPublisher clicks', 'Clock clock'], does: ['Link shorten(String url, String custom, Instant expiresAt)', 'Optional<String> resolve(String code)'] },
      { n: 'Link', kind: 'record', role: `One short link. Immutable, so it can be cached and shared between threads without locks.`, has: ['String code', 'URI target', 'Instant createdAt', 'Instant expiresAt (may be null)'], does: ['boolean expiredAt(Instant now)'] },
      { n: 'CodeGenerator', kind: 'interface', role: `"Give me the next code." The service does not care whether it is a counter or random.`, does: ['String next()'] },
      { n: 'CounterBlockGenerator', kind: 'class', is: 'CodeGenerator', role: `Hands out ids from a reserved block of 1,000, then reserves the next block. Turns ids into base 62 codes.`, has: ['BlockAllocator allocator', 'long next, end'], does: ['synchronized String next()'] },
      { n: 'RandomCodeGenerator', kind: 'class', is: 'CodeGenerator', role: `The alternative for private links: random, unguessable codes. Swapping it in changes no other class.`, has: ['SecureRandom random', 'int length'], does: ['String next()'] },
      { n: 'BlockAllocator', kind: 'interface', role: `Reserves a range of ids in the shared allocator row with one atomic database update.`, does: ['long reserve(int size)  // returns the first id'] },
      { n: 'LinkRepository', kind: 'interface', role: `Saving and finding links. The real one talks to PostgreSQL. Tests use an in-memory map.`, does: ['boolean insertIfAbsent(Link link)', 'Optional<Link> find(String code)'] },
      { n: 'LinkCache', kind: 'interface', role: `Cache-aside over Redis, plus a tiny in-process cache for the hottest links.`, does: ['Optional<Optional<Link>> get(String code)  // empty = not cached', 'void put(String code, Optional<Link> link, Duration ttl)'] },
      { n: 'ClickPublisher', kind: 'interface', role: `Sends "this code was opened" to the queue. Must never block or fail the redirect.`, does: ['void clicked(String code)'] }
    ],
    patterns: [
      { p: '[[behavioural-patterns|Strategy]]', where: 'CodeGenerator, with CounterBlockGenerator and RandomCodeGenerator', why: `The decision "counter or random" from the deep dive becomes one line of wiring. The twist "now links are private" is handled by passing a different strategy, and LinkService does not change.` },
      { p: 'Repository', where: 'LinkRepository', why: `Hides SQL behind two methods. The service reads like the business rules, and tests run without a database.` },
      { p: '[[structural-patterns|Decorator]]', where: 'LinkCache in front of LinkRepository (optional)', why: `You could also write a <code>CachedLinkRepository</code> that wraps the real repository. We kept the cache visible in the service because the expiry rule needs both.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructor of LinkService', why: `Every collaborator, even the <code>Clock</code>, arrives through the constructor. A test can freeze time and check expiry without waiting.` }
    ],
    code: { lang: 'Java 21', src: `public final class LinkService {
  private static final int MAX_TRIES = 3;
  private final CodeGenerator generator;
  private final LinkRepository repo;
  private final LinkCache cache;
  private final ClickPublisher clicks;
  private final Clock clock;

  public LinkService(CodeGenerator g, LinkRepository r, LinkCache c, ClickPublisher p, Clock clock) {
    this.generator = g; this.repo = r; this.cache = c; this.clicks = p; this.clock = clock;
  }

  public Link shorten(String url, String custom, Instant expiresAt) {
    URI target = URI.create(url);                       // throws on garbage
    if (!"http".equals(target.getScheme()) && !"https".equals(target.getScheme()))
      throw new IllegalArgumentException("only http and https links");
    Instant now = clock.instant();
    if (custom != null) {                               // the user chose the code
      Link link = new Link(custom, target, now, expiresAt);
      if (!repo.insertIfAbsent(link)) throw new CodeTakenException(custom);
      return link;
    }
    for (int i = 0; i < MAX_TRIES; i++) {               // a generated code can collide
      Link link = new Link(generator.next(), target, now, expiresAt);
      if (repo.insertIfAbsent(link)) return link;       // the primary key decided
    }
    throw new IllegalStateException("could not find a free code");
  }

  public Optional<String> resolve(String code) {
    Optional<Link> link = cache.get(code).orElseGet(() -> {   // empty: not in cache
      Optional<Link> fromDb = repo.find(code);
      cache.put(code, fromDb, fromDb.isPresent() ? Duration.ofDays(1) : Duration.ofMinutes(1));
      return fromDb;                                    // "not found" is cached too
    });
    Instant now = clock.instant();
    if (link.isEmpty() || link.get().expiredAt(now)) return Optional.empty();
    clicks.clicked(code);                               // fire and forget
    return Optional.of(link.get().target().toString());
  }
}

public record Link(String code, URI target, Instant createdAt, Instant expiresAt) {
  public boolean expiredAt(Instant now) { return expiresAt != null && !now.isBefore(expiresAt); }
}

public final class CounterBlockGenerator implements CodeGenerator {
  private static final String ABC = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  private static final int BLOCK = 1_000;
  private final BlockAllocator allocator;
  private long next = 0, end = 0;                        // guarded by "this"

  public CounterBlockGenerator(BlockAllocator allocator) { this.allocator = allocator; }

  @Override public synchronized String next() {
    if (next == end) { next = allocator.reserve(BLOCK); end = next + BLOCK; }
    return toBase62(scramble(next++));
  }
  static long scramble(long id) { return (id * 0x9E3779B97F4A7C15L) & 0xFFFFFFFFFFL; } // odd multiplier: one-to-one on 40 bits
  static String toBase62(long n) {
    StringBuilder s = new StringBuilder();
    do { s.append(ABC.charAt((int) (n % 62))); n /= 62; } while (n > 0);
    return s.reverse().toString();
  }
}` },
    conc: `<p>Many request threads call <code>LinkService</code> at once, so it keeps no changing state of its own: its fields are <code>final</code> and point to thread-safe collaborators. <code>Link</code> is a record, which is immutable, so the cache can hand the same object to a thousand threads.</p><p>The one piece of shared changing state is the counter inside <code>CounterBlockGenerator</code>. <code>next()</code> is <code>synchronized</code>, so two threads can never receive the same id. The lock is held for nanoseconds, except once per 1,000 codes when it waits for the database. If that ever matters, reserve the next block in the background before the current one runs out.</p><p>Uniqueness across <em>servers</em> is not a Java problem at all: blocks never overlap, and the primary key is the final judge.</p>`,
    extend: `<p>Each rule lives in one place, which is the Single Responsibility idea from [[solid]]. To make links private, pass a <code>RandomCodeGenerator</code>: no other class changes (open for extension, closed for modification). To add link editing, add <code>retarget(code, url)</code> to the service and a cache delete after the database write. To move from PostgreSQL to DynamoDB, write a new <code>LinkRepository</code>. The service depends on interfaces, not on products.</p><p>What we did <em>not</em> add: an abstract factory for generators, or an interface for every class. Add structure when a second real implementation appears, not before.</p>`,
    test: `<p>Unit tests build <code>LinkService</code> with fakes: an in-memory map as the repository, a map as the cache, a list as the click publisher, and <code>Clock.fixed(...)</code>. Then check one behaviour per test: a custom code that is taken throws, a collision makes the service try again, an expired link resolves to empty, a second resolve does not touch the repository, and "not found" is cached.</p><p>For the generator, call <code>next()</code> from 8 threads, 100,000 times in total, and assert there are no duplicates. A separate integration test runs the real repository against a real PostgreSQL in a container, to prove that <code>insertIfAbsent</code> really relies on the primary key.</p>`
  },
  twists: [

    { q: `Now links point to private documents, so nobody may find a working link by guessing codes.`, a: `Go back to <b>Ask</b>. This is the flip of "How do we generate codes?". Counter blocks give codes that follow each other, and even shuffled ones come from a small, dense range. Choose random codes and make them longer, say 12 characters: 62<sup>12</sup> is so large that guessing a real code is hopeless. Random codes can collide, so insert first and let the primary key refuse a duplicate, then retry. The ID range allocator disappears. Bots that try codes now always miss, so caching "not found" and [[rate-limiting|rate limits]] matter even more. The cache, the 302, the click queue and the single database stay the same.` },
    { q: `Now traffic is 100 times larger: 10 billion new links a month.`, a: `Go back to <b>Size</b>. Writes grow to about 4,000 a second and redirects to about 400,000 a second, 1.2 million at peak. Five years of links is about 600 billion rows and roughly 300 TB. This is the flip of "Which database?": a key-value store that splits data across machines by itself, such as DynamoDB or Cassandra. Shard by code, so each redirect still goes to exactly one place. The cache now carries most of the load, so it becomes a cluster, and the in-process cache for viral links is no longer optional. The click queue needs partitions too. Counter blocks still work, because each server takes a new block only every 1,000 links.` },
    { q: `Now owners can change where a link points, and the change must work within 5 seconds.`, a: `Go back to <b>Go deep</b>, to the cache. We cached freely because links almost never change. Now an entry can be wrong after an edit. So an edit writes the database first, then deletes the key in Redis, the same order as any [[cache-invalidation|cache invalidation]]. The tiny in-process cache on each server must live under 5 seconds, or it serves the old target. A delete can fail, so give Redis entries a short lifetime as a safety net. The decision on 302 helps here: browsers ask again each time, while a 301 would have kept the old target for ever. A small history table of old targets appears, because people will ask why a link changed.` }
  ],
  pitch: `It is a read-heavy lookup service, about 100 redirects for each new link. App servers are stateless behind a load balancer. To create a link, a server takes the next id from a block it reserved, turns it into a 7-character base 62 code and inserts it, with the primary key guarding uniqueness. Redirects check Redis first and fall back to the database, and return a 302 so we keep click counts and can disable links. Clicks go through a queue and are added up in batches, because counts may lag. One replicated database is enough at this size. I would shard by code if we passed a few billion rows. The main risk is losing the cache at peak, so the database must be tested to survive that.`,
  asks: [
    { q: `Why not just hash the URL?`, a: `It works, but a hash cut to 7 characters collides, so each write needs a check and a retry. The counter avoids that. If we wanted the same URL to always return the same code, I would reconsider the hash.` },
    { q: `What happens to the counter if a server crashes?`, a: `We lose what is left of its block, at most 1,000 ids out of trillions. We accept gaps in exchange for not talking to a central counter on every write.` },
    { q: `Do you really need the cache?`, a: `At 4,000 reads a second, strictly no. A replicated database could serve primary-key lookups at that rate. I add it for viral spikes and lower latency, and I would be comfortable launching without it.` },
    { q: `How do you delete expired links?`, a: `The redirect checks the date, so correctness does not depend on cleaning up. A nightly job deletes old rows in small batches to save space, so it never locks the table for long.` },
    { q: `How would you run this in two regions?`, a: `Redirects are easy: copy the data to both and read locally. For creation, give each region its own id ranges so they can never produce the same code. Custom codes are the hard part, because both regions could accept the same word. I would send those to one home region.` },
    { q: `How do you know it is working?`, a: `I would watch redirect latency at the 99th percentile, the error rate, the cache hit rate and the age of the oldest message in the click queue. An alert on the hit rate warns us before the database is in trouble.` }
  ],
  quiz: [
    { q: `Reads are 100 times more common than writes. What does that suggest first?`, o: ['Shard the database', 'Add a cache and read copies', 'Use a message queue for writes', 'Switch to microservices'], a: 1, why: `Caches and replicas both make repeated reads cheap. Sharding mainly helps when writes or data size are the problem.` },
    { q: `Why return 302 instead of 301?`, o: ['302 is faster', '301 does not work on phones', '301 may be remembered by the browser, so we would miss later clicks', '302 is more secure'], a: 2, why: `We promised click counts and expiry, so the browser has to keep asking us.` },
    { q: `Two servers generate the same custom code in the same millisecond. What stops a duplicate?`, o: ['The primary key in the database', 'Checking the cache first', 'The load balancer', 'Base 62'], a: 0, why: `Only one place sees both writes: the database. A check before the insert leaves a gap between checking and writing.` },
    { q: `A server crashes holding 600 unused ids. What should we do?`, o: ['Recover them from its log', 'Reuse them after an hour', 'Stop creating links until it returns', 'Nothing'], a: 3, why: `There are trillions of codes. Recovering 600 of them would add complexity for no benefit.` },
    { q: `Bots request random codes that do not exist. What protects the database?`, o: ['A longer code', 'Caching the "not found" answer for a short time, plus rate limits', 'A second load balancer', 'Returning 301'], a: 1, why: `Missing codes are never in the cache, so each one reaches the database unless you cache the miss itself.` }
  ],
  recap: [`Find the read-to-write ratio first. It decides where the effort goes.`, `Counter blocks give unique codes with almost no coordination.`, `The database constraint guarantees uniqueness. Application code only makes duplicates rare.`, `Move work the user is not waiting for, such as counting, out of the request.`, `A small choice such as 301 or 302 can be a product decision in disguise.`, `State what you would <em>not</em> build yet, and which number would change your mind.`],
  sources: [
    { t: 'Hello Interview: Design Bit.ly', u: 'https://www.hellointerview.com/learn/system-design/problem-breakdowns/bitly' },
    { t: 'System Design Primer: Pastebin and Bit.ly solution', u: 'https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/pastebin/README.md' },
    { t: 'RFC 9110: HTTP redirect status codes', u: 'https://www.rfc-editor.org/rfc/rfc9110.html#name-redirection-3xx' }
  ]
});
