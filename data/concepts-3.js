/* Concepts, part 3: networking details, discovery, federation, cache patterns, failover, web security */

SD.c({
  id: 'tcp-udp',
  short: `TCP delivers every byte in order and waits for lost pieces. UDP just sends packets and lets the program cope. HTTP/1.1, HTTP/2 and HTTP/3 are different ways to carry web requests over them.`,
  picture: `TCP is a courier who numbers every page of a long letter, gets a signature for each one, and will not hand you page 5 until page 4 has arrived. UDP is calling out across a busy room: no setup and very fast, but if a word is lost, nobody repeats it. On a phone call that is fine. You would rather hear the next word than wait for the old one.`,
  why: `The internet itself only moves packets, and it loses, repeats and reorders some of them. Most programs want a clean stream of bytes, so TCP was built to hide the mess by resending and reordering. That costs time: a setup trip before the first byte, and a wait whenever one packet goes missing. The history of HTTP versions is a fight against that cost, as web pages grew from one file to a hundred.`,
  how: `<p><b>TCP</b> starts with a handshake (SYN, SYN-ACK, ACK), which costs one round trip before any data. TLS 1.3 adds one more. Every packet has a sequence number, the receiver confirms what arrived, and the sender resends what was not confirmed. Your program sees the bytes in exact order.</p><p><b>Head-of-line blocking</b> is the price of that order. If packet 4 of 10 is lost, packets 5 to 10 may already be there, but your program gets nothing until packet 4 is resent, about one round trip later.</p><p><b>UDP</b> has no handshake, no resending and no order. Each packet arrives or it does not, and the program decides what to do.</p><table><thead><tr><th>Version</th><th>How requests travel</th><th>What still hurts</th></tr></thead><tbody><tr><td>HTTP/1.1</td><td>Keep-alive reuses one TCP connection for many requests, but one at a time. Browsers open about 6 connections per site to download in parallel.</td><td>A slow response holds up the next one on its connection.</td></tr><tr><td>HTTP/2</td><td>One TCP connection carries many requests at once as separate streams, cut into small frames and mixed together (multiplexing). Headers are compressed.</td><td>One lost TCP packet stalls every stream, because TCP does not know they are separate.</td></tr><tr><td>HTTP/3</td><td>Runs on QUIC, which is built on UDP and resends lost data per stream. TLS is part of its handshake, so a new connection needs one round trip, not two.</td><td>Some networks block or slow down UDP, so browsers keep TCP as a fallback.</td></tr></tbody></table><p>In HTTP/3 a lost packet on stream 3 delays only stream 3. A QUIC connection is identified by an id, not by IP address and port, so it survives a phone moving from Wi-Fi to mobile data.</p>`,
  use: [`TCP, through HTTP, gRPC or a database driver, for almost everything where every byte matters: pages, APIs, payments, files.`, `UDP for live audio and video, where a late packet is worthless. Video calls in the browser (WebRTC) send media over UDP when the network allows it.`, `UDP for fast online games, which send each player's full position many times a second. A lost update is simply replaced by the next one.`, `UDP for DNS: one small question, one small answer, no handshake to pay for. Large answers fall back to TCP.`, `HTTP/2 or HTTP/3 between browsers and your CDN or load balancer, which usually gives you them by switching a setting.`],
  avoid: [`Building your own reliability on UDP for ordinary data. You will slowly write a worse TCP.`, `Old HTTP/1.1 tricks under HTTP/2, such as spreading files over several domains. It stops the one shared connection from doing its job.`, `Expecting HTTP/3 to fix a slow server. It saves round trips and helps on lossy mobile networks. It does nothing for a 2-second database query.`],
  confuse: [
    { m: `UDP is unreliable, so it is a bad choice.`, fix: `UDP leaves recovery to the program. On a good network most packets arrive anyway. It is the right choice when old data is useless, and QUIC shows that you can build reliability on top of it when you need it.` },
    { m: `HTTP/2 removed head-of-line blocking.`, fix: `It removed it at the HTTP level: one slow response no longer blocks the others. At the TCP level it is still there, so on a lossy mobile network HTTP/2 can do worse than six HTTP/1.1 connections. HTTP/3 removes the TCP level too.` }
  ],
  senior: [
    { say: `Are we reusing connections?`, mean: `Does our HTTP client keep a pool of open connections, or does it pay the TCP and TLS handshakes on every call? To another region that can be 100 ms or more before the request is even sent.` },
    { say: `That is head-of-line blocking.`, mean: `The item at the front of a line holds up everything behind it, even though the rest is ready. Seniors use it for queues and thread pools as well as networks.` }
  ],
  work: `Open your company's site with the Network tab visible, right-click the column headers and turn on <b>Protocol</b>. You will see <code>http/1.1</code>, <code>h2</code> or <code>h3</code> for each file. Then find the HTTP client your back end uses to call other services and check whether it keeps a connection pool, and how big it is.`,
  check: [
    { q: `The round trip to a server is 100 ms. How long until the response starts on a new HTTPS connection with TLS 1.3 over TCP, ignoring server time?`, a: `About 300 ms: one trip for TCP, one for TLS, one for the request. On a reused connection, about 100 ms.` },
    { q: `Why does a game send each player's full position instead of "moved 2 steps left"?`, a: `Over UDP some packets are lost. A full position makes each packet useful on its own, so a lost one never needs to be resent.` },
    { q: `Why can one lost packet stall every download on an HTTP/2 page?`, a: `All streams share one TCP connection, and TCP hands over bytes strictly in order.` }
  ],
  sources: [
    { t: 'MDN: Evolution of HTTP', u: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Evolution_of_HTTP' },
    { t: 'MDN: Head-of-line blocking', u: 'https://developer.mozilla.org/en-US/docs/Glossary/Head_of_line_blocking' },
    { t: 'High Performance Browser Networking: Building blocks of UDP', u: 'https://hpbn.co/building-blocks-of-udp/' },
    { t: 'RFC 9000: QUIC', u: 'https://www.rfc-editor.org/rfc/rfc9000.html' }
  ]
});

SD.c({
  id: 'service-discovery',
  short: `How one service finds the current addresses of another. Running copies are listed in a registry, unhealthy ones are removed, and callers look up a name instead of a fixed IP address.`,
  picture: `A hospital switchboard. You do not know which doctor is on duty tonight or which room they are in, so you call and ask for "the cardiologist on call". The switchboard keeps its list current as shifts change. If the list is out of date, you are put through to an empty room.`,
  why: `In the cloud, servers come and go all day. Autoscaling adds ten copies at lunchtime, a deploy replaces all of them, and a crashed copy restarts with a new IP address. An address written in a config file is wrong within hours. Something has to keep a live list of who is up, and callers need a way to ask it.`,
  how: `<p>There are three parts: a <b>registry</b> that holds the list, a way to <b>keep it current</b>, and a way for callers to <b>look it up</b>.</p><p><b>Keeping it current.</b> When a copy of the orders service starts, it is registered as "orders is at 10.0.3.17:8080", by itself or by the platform that started it. The registry then checks it every few seconds, or expects a [[heartbeats|heartbeat]], and removes the entry when the checks fail. A copy that shuts down cleanly removes itself first.</p><p><b>Looking it up.</b></p><ul><li><b>Client-side discovery.</b> The caller asks the registry for all healthy copies of <code>orders</code>, keeps the list for a while, and picks one itself. Netflix Eureka works this way. One less network hop, but every language you use needs the library.</li><li><b>Server-side discovery.</b> The caller sends to one stable address, and a [[load-balancing|load balancer]] or proxy that reads the registry chooses the copy. Callers stay simple; each request makes one extra hop.</li><li><b>DNS-based.</b> The registry answers DNS queries, so <code>orders.internal</code> returns the current addresses. Every program can use DNS, but answers are cached, so changes arrive late.</li></ul><p><b>Kubernetes</b> has this built in. A Service named <code>orders</code> in the namespace <code>shop</code> gets a stable virtual IP and the DNS name <code>orders.shop.svc.cluster.local</code>. Kubernetes tracks the pods behind it, and only pods whose <em>readiness probe</em> passes receive traffic. Your code calls <code>http://orders</code> and never sees a pod IP.</p><p><b>Stale entries</b> are the weak spot. Between a crash and its removal, callers are still handed the dead address. So callers need short timeouts and a retry on another copy.</p>`,
  use: [`Any system where copies change address: autoscaling groups, containers, Kubernetes.`, `The platform's own discovery, such as Kubernetes Services or a cloud load balancer, before adding a registry of your own.`, `Client-side discovery when the caller needs to choose per request, for example the copy that already holds a user's data in memory.`],
  avoid: [`Hard-coded IP addresses in config, even "just for now".`, `A second registry such as Consul or Eureka for services that all live inside one Kubernetes cluster. You get two lists that can disagree.`, `A registry on a single machine. If discovery is down, nothing can find anything, so it must be at least as available as the services it lists.`],
  confuse: [
    { m: `If a service is in the registry, it is alive.`, fix: `It was alive at the last check. An entry can be one check interval plus the removal delay out of date, and a caller's cached copy of the list is older still. Treat the list as a good guess.` },
    { m: `With DNS discovery, clients see a change when the TTL runs out.`, fix: `Many clients and language runtimes keep answers longer than the TTL, and a client holding an open connection never looks the name up again. Keep TTLs short and close long-lived connections now and then.` }
  ],
  senior: [
    { say: `What does the registry do when half the fleet stops checking in?`, mean: `A network problem can make many healthy copies miss their checks at once. Removing them all causes an outage. Eureka, for example, has a self-preservation mode that stops removing entries when too many disappear together.` },
    { say: `Is the readiness probe honest?`, mean: `Kubernetes sends traffic as soon as readiness passes. If the probe says "ready" before connections are open and caches are warm, the first users get errors.` }
  ],
  work: `Find out how your service finds the services it calls. Look in its config for host names: a Kubernetes service name, a Consul name, a load balancer address or, worst, a raw IP. Then find the readiness probe or health check that decides when a new copy gets traffic, and read what it really tests.`,
  check: [
    { q: `Client-side or server-side discovery: which needs a library in every language you use?`, a: `Client-side, because each caller talks to the registry and picks a copy itself.` },
    { q: `Checks run every 10 seconds and 2 failures remove a copy. It crashes. How long can callers still be sent to it?`, a: `About 20 seconds, plus however long callers cache the list. Retries on another copy cover the gap.` },
    { q: `In Kubernetes, what decides whether a pod gets traffic from a Service?`, a: `Its readiness probe. Pods that are not ready are left out of the Service's endpoints.` }
  ],
  sources: [
    { t: 'microservices.io: Client-side service discovery', u: 'https://microservices.io/patterns/client-side-discovery.html' },
    { t: 'microservices.io: Server-side service discovery', u: 'https://microservices.io/patterns/server-side-discovery.html' },
    { t: 'Kubernetes: Service', u: 'https://kubernetes.io/docs/concepts/services-networking/service/' },
    { t: 'Kubernetes: DNS for Services and Pods', u: 'https://kubernetes.io/docs/concepts/services-networking/dns-pod-service/' }
  ]
});

SD.c({
  id: 'federation',
  short: `Federation splits one database into several by feature, such as users, products and orders, each on its own server. Each is smaller and faster, but joins and transactions across them are gone.`,
  picture: `A small company keeps every paper in one filing cabinet. As it grows, the queue at the cabinet gets long, so HR, sales and finance each get their own cabinet in their own room. The queues are short again. But a question such as "which customers paid less than the salesperson's bonus?" now means walking between rooms and matching papers by hand.`,
  why: `One database server takes all the reads and all the writes, and one day it runs out of CPU, memory or disk speed. [[replication|Read replicas]] help with reads, not writes. Often the tables fall into groups that rarely meet in one query: accounts, the product catalogue, orders. Moving each group to its own server is the simplest way to split the load, long before you need [[sharding]].`,
  how: `<p>A shop runs one PostgreSQL server with 40 tables. It reaches 80% CPU at peak, and the nightly catalogue import slows down checkout. Federation moves the tables into three databases on three servers:</p><ul><li><b>users</b>: accounts, addresses, sessions</li><li><b>products</b>: products, prices, stock, reviews</li><li><b>orders</b>: orders, order lines, payments</li></ul><p><b>What you gain.</b> Each server carries part of the load, each data set fits better in memory, writes to different databases run in parallel, and the import can no longer hurt checkout. Each team can tune and upgrade its own database.</p><p><b>What you pay.</b></p><ul><li><b>No joins across databases.</b> "Orders with the customer's name" was one SQL query. Now the code reads the orders, collects the user ids, asks the users database in one batch, and joins in memory. Or the order keeps a copy of the name from the moment it was placed, which is [[denormalization|denormalising]].</li><li><b>No transactions across databases.</b> "Create the order and reduce stock" was one [[transactions|transaction]]. Now it is two writes, and one can fail after the other succeeded. You need a [[saga]], an [[outbox]], or a design where one database owns the whole step.</li><li><b>No foreign keys across databases</b>, so an order can point to a user who was deleted.</li><li>The code must know which database holds which table.</li></ul><p><b>Federation or sharding?</b> Federation splits by <em>kind</em> of data: different tables on different servers. Sharding splits by <em>rows</em>: one table divided, users 1 to 1 million here and the rest there. Federation is simpler, and stops helping when one feature alone is too big for a server. Then you shard that one. A [[microservices|microservice]] with its own database is federation with an API around it.</p>`,
  use: [`One database is near its limit, and the tables split naturally into groups that rarely join.`, `One feature has a very different load, such as heavy reporting or imports that hurt the checkout tables.`, `Teams that release on their own schedule and want to own their schema, as with microservices.`],
  avoid: [`Data that is joined all the time. One fast query becomes several calls and a join in your code.`, `Steps that must succeed or fail together, such as money moving between two accounts. Keep those tables in one database.`, `Splitting before you need to. One well-indexed database with read replicas carries far more than most people expect.`],
  confuse: [
    { m: `Federation and sharding are the same thing.`, fix: `Federation gives each feature its own database. Sharding divides the rows of one table over several databases. Teams often federate first and later shard the biggest piece.` },
    { m: `We can keep joining across servers with a database link.`, fix: `Some databases can query another server, but such joins are slow and tie the databases together again. Keep them for rare reports, never on the path of a user request.` }
  ],
  senior: [
    { say: `Who owns that table?`, mean: `Exactly one database, and one team, is the source of truth for each table. Everyone else asks through an API or keeps a copy fed by events.` },
    { say: `That join will hurt after the split.`, mean: `Every query that crosses the new boundary needs a new plan: a join in code, a copied column, or a read model built from events.` }
  ],
  work: `Take your service's database and group its tables by feature on paper. Then search the code for queries that join tables from two groups, and for transactions that write to two groups. Those are the places a split would break, and their number shows how tangled the data really is.`,
  check: [
    { q: `Orders and users are in different databases. How do you show 20 orders with the customers' names?`, a: `Load the 20 orders, collect their user ids, fetch those users in one batch call, and match them in code. Or store the name on the order when it is placed.` },
    { q: `When does federation stop helping?`, a: `When one feature's data or traffic is too big for a single server. Then that database needs sharding.` }
  ],
  sources: [
    { t: 'System Design Primer: Federation', u: 'https://github.com/donnemartin/system-design-primer#federation' },
    { t: 'Microsoft: Data partitioning guidance (functional partitioning)', u: 'https://learn.microsoft.com/en-us/azure/architecture/best-practices/data-partitioning' },
    { t: 'microservices.io: Database per service', u: 'https://microservices.io/patterns/data/database-per-service.html' }
  ]
});

SD.c({
  id: 'cache-patterns',
  short: `Five ways to connect a cache to a database: cache-aside, read-through, write-through, write-behind and refresh-ahead. They differ in who fills the cache, when the database is written, and what can be lost.`,
  picture: `An office with a secretary and a filing room. Cache-aside: you look on the secretary's desk, and if the file is missing you fetch it yourself and leave a copy. Read-through: you only ever ask the secretary, who fetches it when needed. Write-through: the secretary files your change before saying "done". Write-behind: the secretary says "done" at once and files it this afternoon, unless they go home ill first. Refresh-ahead: the secretary fetches fresh copies of popular files before the old ones get too old.`,
  why: `The basic [[caching|cache]] idea leaves two questions open. On a read miss, who fetches the data: your code or the cache? On a write, which is updated first, and does the user wait for both? Each answer gives a different mix of speed, freshness and risk of losing data, so the common answers got names.`,
  how: `<p>The key is <code>user:7</code> in every example.</p><p><b>Cache-aside</b> (also called lazy loading). Read: the app asks the cache; on a miss, the app reads the database, stores the row with a TTL and returns it. Write: the app updates the database, then deletes the key. What can go wrong: a short window of old data (see [[cache-invalidation]]), and every miss is slow.</p><p><b>Read-through.</b> Read: the app asks only the cache; on a miss, the <em>cache</em> calls a loader function you gave it, stores the row and returns it. The steps are those of cache-aside, but they live in one library, such as Caffeine's <code>LoadingCache</code>, instead of in every caller.</p><p><b>Write-through.</b> Write: the app writes to the cache, the cache writes to the database and waits, and only then is the user told "saved". A read right after the write finds fresh data. What can go wrong: every write pays for both, the cache fills with data nobody reads unless there is a TTL, and a crash between the two writes leaves them different.</p><p><b>Write-behind</b> (or write-back). Write: the app writes to the cache and returns at once; the cache writes to the database later, often in batches, so 100 updates to one counter can become one database write. What can go wrong: if the cache dies before it writes, those changes are <b>lost</b>, although the user saw "saved".</p><p><b>Refresh-ahead.</b> When a popular entry is read near the end of its TTL, say in the last minute of five, the cache reloads it in the background. Readers of hot keys never wait for a miss. What can go wrong: wasted reloads of keys nobody reads again.</p><table><thead><tr><th>Pattern</th><th>Who loads on a miss</th><th>User waits for</th><th>Data can be old</th><th>Can lose writes</th></tr></thead><tbody><tr><td>Cache-aside</td><td>Your code</td><td>Database</td><td>Briefly</td><td>No</td></tr><tr><td>Read-through</td><td>The cache</td><td>Depends on the write side</td><td>Briefly</td><td>No</td></tr><tr><td>Write-through</td><td>Pair it with one of the above</td><td>Cache and database</td><td>Rarely</td><td>No</td></tr><tr><td>Write-behind</td><td>The cache</td><td>Cache only</td><td>Database lags</td><td>Yes</td></tr><tr><td>Refresh-ahead</td><td>The cache, early</td><td>Not about writes</td><td>Up to the TTL</td><td>No</td></tr></tbody></table>`,
  use: [`Cache-aside as the default. It works with any cache, and when the cache is down things only get slower.`, `Read-through when many places read the same data and you want loading, TTL and stampede protection written once.`, `Write-through when data is read right after it is written, such as a profile page after the user edits it.`, `Write-behind for frequent writes where losing a few seconds is acceptable, such as view counts or "last seen" times.`, `Refresh-ahead for a few hot keys that are slow to build, such as the home page or exchange rates.`],
  avoid: [`Write-behind for orders, payments or anything a user was told is saved. Write to the database, and add a [[message-queues|queue]] if you need speed.`, `Write-through for data that is written often and read rarely. You pay two writes for nothing.`, `Refresh-ahead across a long tail of keys. The database spends its effort refreshing entries nobody will ask for.`],
  confuse: [
    { m: `With write-through, the cache and the database can never disagree.`, fix: `They are two systems, so a crash between the two writes leaves them different. Write-through narrows the window. A TTL and one clear source of truth still matter.` },
    { m: `Read-through behaves differently from cache-aside.`, fix: `The steps are the same. The difference is who runs them: your code in cache-aside, the cache library in read-through.` }
  ],
  senior: [
    { say: `Is the cache the source of truth here?`, mean: `With write-behind it is, until the flush. Then the cache needs persistence and replication, because losing it loses data.` },
    { say: `What fills the cache after a restart?`, mean: `Write-through only fills keys that are written. Keys that are read but rarely written need cache-aside or read-through as well.` }
  ],
  work: `List the caches in your service and name the pattern each one uses. For every write, check the order: database first, then the cache? The cache first? Does a background job write to the database later? Put the pattern's name in a code comment, so the next reader does not have to work it out.`,
  check: [
    { q: `The cache confirms a write and crashes two seconds later, before writing to the database. Which pattern loses the write?`, a: `Write-behind.` },
    { q: `Why is write-through usually combined with cache-aside or read-through?`, a: `It only fills entries when they are written. Without a read path that loads on a miss, data not written since a restart would never be cached.` },
    { q: `How does refresh-ahead differ from a plain TTL?`, a: `With a plain TTL the first reader after expiry waits for the reload. Refresh-ahead reloads a popular entry shortly before it expires.` }
  ],
  sources: [
    { t: 'AWS: Caching strategies (ElastiCache)', u: 'https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/Strategies.html' },
    { t: 'Oracle Coherence: Caching data sources (read-through, write-behind, refresh-ahead)', u: 'https://docs.oracle.com/en/middleware/standalone/coherence/15.1.1/develop-applications/caching-data-sources.html' },
    { t: 'System Design Primer: Cache update strategies', u: 'https://github.com/donnemartin/system-design-primer#cache-aside' },
    { t: 'Microsoft: Cache-aside pattern', u: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/cache-aside' }
  ]
});

SD.c({
  id: 'failover',
  short: `Failover moves work from a failed server to a standby. The hard parts are deciding that the old one is really dead, stopping it from still acting, and not losing the last writes.`,
  picture: `A theatre understudy. In active-passive, the understudy waits backstage in costume (hot), at home ready to come in (warm), or still has to learn the part (cold). In active-active, two actors share the role every night. The nightmare is two actors walking on stage at once, each sure that the other is ill.`,
  why: `Every machine, disk and data centre fails sometimes. [[replication|Replicas]] keep copies of the data, but a copy is useless until something decides to use it, sends traffic to it, and makes sure the old server does not wake up and keep writing. Doing that quickly and safely, without waking a person at 3 a.m., is failover.`,
  how: `<p><b>Two shapes.</b> In <b>active-passive</b>, one server takes all the traffic and a standby receives a copy of the data. In <b>active-active</b>, every server takes traffic, and when one dies the others take its share. That is easy for [[stateless]] web servers and hard for a database, where two writers can change the same row.</p><p><b>How ready is the standby?</b> <b>Hot</b>: running and up to date, takes over in seconds. <b>Warm</b>: running but small or a little behind, needs minutes to scale up. <b>Cold</b>: only backups and scripts, needs hours to build. The readier, the more it costs.</p><p><b>Deciding.</b> A monitor or the standby watches [[heartbeats]]. After, say, three missed beats, it declares the primary dead, promotes the standby, and moves traffic by a floating IP address, a DNS change or the service registry.</p><p><b>Split brain.</b> Silence does not prove death. Perhaps only the network between them broke, and the old primary still takes writes from some clients. Now two primaries accept different writes, and merging them later is painful or impossible. The cure is <b>fencing</b>: before promoting, make sure the old primary cannot act. Cut its power (called STONITH, "shoot the other node in the head"), take away its storage access, or give every new primary a higher term number and let storage reject writes with an old one. A majority vote among three or more nodes ([[consensus]]) stops a cut-off node from promoting itself.</p><p><b>Lost writes.</b> With asynchronous replication, the primary confirms a write before the standby has it. If the primary dies 200 ms later, that write is gone. Synchronous replication prevents this but makes every write wait for the standby.</p><p><b>Failback</b>, returning to the old primary, is a second failover with the same risks. The old server must rejoin as a replica first, and any writes it never shipped must be thrown away or repaired by hand.</p>`,
  use: [`Active-passive with a hot standby for a single primary database. Most managed databases offer it as an option.`, `Active-active for stateless services behind a [[load-balancing|load balancer]], and across regions when users are far apart.`, `Warm or cold standby for a whole second region, when hours of recovery are acceptable and a full copy costs too much.`, `Planned failover drills, so the steps are known to work before the real night.`],
  avoid: [`Automatic failover without fencing. A short network glitch can then create two primaries.`, `Failing over after a single missed heartbeat. Flipping back and forth is worse than a few seconds of waiting.`, `Assuming active-active doubles capacity. If both sides run at 70%, the survivor gets 140% when one fails.`],
  confuse: [
    { m: `With a hot standby, failover loses nothing.`, fix: `Only with synchronous replication. With asynchronous replication, the usual default, the last writes before the crash may never have reached the standby.` },
    { m: `Active-active is always better, because nothing sits idle.`, fix: `Each side still needs spare room for the other's load, and for data it brings write conflicts. Active-passive is simpler to reason about and often right for a database.` }
  ],
  senior: [
    { say: `What are our RPO and RTO?`, mean: `RPO: how much recent data we may lose, in seconds. RTO: how long we may be down. A hot standby with synchronous replication brings both near zero and costs the most.` },
    { say: `When did we last fail over on purpose?`, mean: `A failover path that has never been tested usually breaks when it is needed. Good teams practise in staging, then in production at a quiet hour.` },
    { say: `How do we fence the old primary?`, mean: `Show me what stops the old server from writing if it is alive but cut off.` }
  ],
  work: `Find out what happens when your main database server dies. Is there a standby? Is replication synchronous or asynchronous? Is promotion automatic, and what fences the old primary? When was it last tested? If nobody knows, that is the finding. Then read your cloud provider's page on failover for the database you use.`,
  check: [
    { q: `Why is silence from the primary not enough to promote the standby safely?`, a: `The primary may be alive but cut off. Without fencing, both accept writes: split brain.` },
    { q: `Replication is asynchronous with about 1 second of lag, and the primary dies. What may be lost?`, a: `Up to the last second of writes that users were told had succeeded.` },
    { q: `Two active-active servers each run at 60% CPU. Can they survive losing one?`, a: `No. The survivor would need 120%. Keep each below 50%, with some margin.` }
  ],
  sources: [
    { t: 'System Design Primer: Fail-over', u: 'https://github.com/donnemartin/system-design-primer#fail-over' },
    { t: 'PostgreSQL: Failover', u: 'https://www.postgresql.org/docs/current/warm-standby-failover.html' },
    { t: 'AWS: Disaster recovery options in the cloud', u: 'https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html' },
    { t: 'Martin Kleppmann: How to do distributed locking (fencing tokens)', u: 'https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html' }
  ]
});

SD.c({
  id: 'web-security',
  short: `A few mistakes cause most web breaches: injection, cross-site scripting, request forgery, missing ownership checks and leaked secrets. Each has a simple, standard defence.`,
  picture: `A block of flats. Parameterised queries are a letterbox that takes letters but not hands. Output escaping is reading a visitor's note aloud without doing what it says. Ownership checks are keys that open only your own flat. Keeping secrets out of code is not leaving the spare key under the mat, and least privilege is giving the cleaner a key to the kitchen and not to the safe.`,
  why: `Your server takes text from strangers and puts it into SQL queries, HTML pages and shell commands. If any of that text is treated as code instead of data, a stranger controls your system. Attackers do not need new tricks: automated tools try the old ones on every site every day. The OWASP Top 10, a list of the most common web risks updated every few years, shows the same mistakes near the top each time.`,
  how: `<p><b>Injection.</b> If you glue user input into SQL, the email <code>' OR '1'='1</code> turns "find this user" into "find every user". Use <b>parameterised queries</b>, as in the code below: the query and the values travel separately, so a value can never become SQL. ORMs do this for you, until you build a query string yourself.</p><p><b>Cross-site scripting (XSS).</b> A user posts the comment <code>&lt;script&gt;...&lt;/script&gt;</code>. If your page inserts it as HTML, the script runs in every reader's browser, as that reader. The cure is <b>escaping on output</b>, for the place the text goes: in HTML, <code>&lt;</code> becomes <code>&amp;lt;</code>. React, Angular and most server templates escape by default. The danger starts with <code>innerHTML</code>, <code>dangerouslySetInnerHTML</code> or a "raw" filter.</p><p><b>Cross-site request forgery (CSRF).</b> You are logged in to your bank. Another site contains a hidden form that posts to <code>bank.example/transfer</code>, and your browser adds your cookie. Defences: set session cookies with <code>SameSite=Lax</code> or <code>Strict</code>, so the browser leaves them off such requests; add a CSRF token to forms that change data; never change data on a GET.</p><p><b>Broken access control</b>, number one on the OWASP list: the server checks that you are logged in, but not that order 1002 is yours. Check ownership on the server for every object (see [[authn-authz]]).</p><p><b>Secrets out of code.</b> A password committed to Git can be read by everyone who ever clones the repository, even after you delete the line. Load secrets from the environment or a secret manager, and change any that leaked.</p><p><b>Least privilege.</b> The app's database user may read and write its own tables, not drop them. Then a successful attack does less damage.</p><p><b>Dependencies.</b> Most of your running code is libraries. Let a tool such as Dependabot or <code>npm audit</code> report known holes, and update often.</p>`,
  code: `# Wrong: the email becomes part of the SQL text
cur.execute("SELECT id FROM users WHERE email = '" + email + "'")

# Right: the SQL and the value travel separately,
# so the value is never read as SQL
cur.execute("SELECT id FROM users WHERE email = %s", (email,))`,
  use: [`Every place that accepts input: forms, query strings, headers, uploaded files, webhooks from partners.`, `Code review: look for SQL built from strings, HTML output without escaping, ids taken from the request without an owner check, and secrets in config files.`, `Before a release: run a dependency scan and walk through the OWASP Top 10 against the new feature.`],
  avoid: [`Filtering "dangerous" characters out of input as the main defence. Validation helps, but attackers find encodings you did not think of. Parameterise and escape.`, `Writing your own login, cryptography or HTML sanitiser. Use well-reviewed libraries.`, `Showing stack traces and detailed errors to users. They tell an attacker your table names and library versions.`],
  confuse: [
    { m: `HTTPS makes the site secure.`, fix: `HTTPS protects data on the way. Injection, XSS, CSRF and missing ownership checks all arrive through a perfectly encrypted connection. See [[encryption]].` },
    { m: `Cleaning input when it arrives stops XSS.`, fix: `The same text is safe in one place and dangerous in another: HTML, an attribute, a URL, a script. Store what the user typed, and escape it when you output it, for that exact place.` }
  ],
  senior: [
    { say: `Never trust the client.`, mean: `Everything in a request, including hidden fields, ids, prices and anything in a token you did not verify, can be changed by the user. The server decides.` },
    { say: `What is the blast radius if this key leaks?`, mean: `What could an attacker do with this credential? Least privilege and short-lived keys keep the answer small.` }
  ],
  work: `Search your codebase for SQL built by joining strings or by f-strings, for <code>innerHTML</code> or <code>dangerouslySetInnerHTML</code>, and for passwords or keys in committed config files. Then run your package manager's audit, such as <code>npm audit</code> or <code>pip-audit</code>, and read the high-severity items. Report anything real to your lead privately.`,
  check: [
    { q: `Why do parameterised queries stop SQL injection?`, a: `The query and the values are sent separately, so the database never reads a value as SQL.` },
    { q: `To prevent XSS, do you escape user text when you save it or when you show it?`, a: `When you show it, for the exact place it goes, such as HTML or an attribute.` },
    { q: `What does <code>SameSite=Lax</code> on a session cookie stop?`, a: `The browser does not send the cookie with POST requests started by other sites, which blocks most CSRF.` }
  ],
  sources: [
    { t: 'OWASP Top 10:2025', u: 'https://top10.owasp.org/2025/0x00_2025-Introduction/' },
    { t: 'OWASP: SQL injection prevention cheat sheet', u: 'https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html' },
    { t: 'OWASP: Cross-site scripting prevention cheat sheet', u: 'https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html' },
    { t: 'MDN: Cross-site request forgery (CSRF)', u: 'https://developer.mozilla.org/en-US/docs/Web/Security/Attacks/CSRF' }
  ]
});
