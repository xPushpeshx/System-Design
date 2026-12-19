/* Concepts, part 1: foundations, getting requests in, storing data, caching */

SD.c({
  id: 'client-server',
  short: `The client asks, the server decides, and the database remembers. Almost every system is this triangle with extra parts added where it hurts.`,
  picture: `A restaurant. You (the client) read the menu and order. The waiter and kitchen (the server) check the order and do the work. The store room (the database) holds the ingredients. You never walk into the store room yourself, because then nobody could stop you from taking what you like.`,
  why: `If every user's computer held its own copy of the data, no two people would agree on what the data is. If every user could write to the shared database directly, anyone could change anything. Putting a server in the middle gives one place to check the rules and one place that holds the truth.`,
  how: `<p>Follow one click on "My orders":</p><ol><li>The browser sends <code>GET /orders</code> with a session cookie.</li><li>The server looks up the cookie and finds that this is user 42.</li><li>The server runs <code>SELECT ... FROM orders WHERE user_id = 42 ORDER BY created_at DESC LIMIT 20</code>.</li><li>The database returns 20 rows. The server turns them into JSON and replies with <code>200</code>.</li><li>The browser draws the page.</li></ol><p>Typical costs: 40 ms for the trip over the internet and back, 2 ms of server work, and 5 ms for the query. The network is the biggest part, so ten small requests one after another feel slow even when each is cheap.</p><p>The important line is the <b>trust boundary</b> between client and server. The client runs on somebody else's machine, so anything it sends may be forged. Suppose the checkout page sends <code>{"item": 7, "qty": 1, "price": 0.01}</code>. A server that uses that price has just sold a laptop for a penny. The server must look up the price of item 7 itself and ignore the one it was sent.</p><p>Checks in the browser are there to help honest users quickly. Checks on the server are there to protect the data. You need the second kind every time.</p>`,
  use: [`Any system where several people share the same data.`, `When rules must hold for everyone, such as prices, permissions and stock.`, `As the first drawing in any design discussion: three boxes, then add only what the numbers demand.`],
  avoid: [`Chatty pages: 30 small calls where one well-shaped call would do.`, `Putting a business rule only in the browser or the mobile app.`, `Waiting for the server when the client can safely do the work alone, such as sorting 50 rows that are already on screen.`],
  confuse: [
    { m: `"The server" is one particular machine.`, fix: `It is a role. The same program can be a server to the browser and a client of the database. In production the role is usually played by many copies. See [[stateless]].` },
    { m: `The form checks the input, so the API does not have to.`, fix: `Anyone can call the API without your form, using <code>curl</code>. Repeat every check on the server.` }
  ],
  senior: [
    { say: `Where is the source of truth for this?`, mean: `Several places show this value. Which one is right when they disagree? Every other copy must be rebuildable from that one.` },
    { say: `Never trust the client.`, mean: `Assume that each request was typed by hand by someone who wants to break the rules.` }
  ],
  work: `Open the browser developer tools on your company's app, go to the Network tab and click one button. For each request, find the function on the server that handles it and the SQL it runs. Then look for one value the client sends that the server should be working out for itself.`,
  check: [
    { q: `Why can the browser not talk to the database directly?`, a: `There would be no place to enforce rules. Anyone could read or change any row.` },
    { q: `A page makes 10 requests one after another and the round trip is 40 ms. How long is spent just travelling?`, a: `At least 400 ms. Combine the calls or send them in parallel.` }
  ],
  sources: [
    { t: 'MDN: Client-server overview', u: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Server-side/First_steps/Client-Server_overview' },
    { t: 'MDN: What is a web server?', u: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Howto/Web_mechanics/What_is_a_web_server' }
  ]
});

SD.c({
  id: 'http-apis',
  short: `HTTP is the shared language of requests and responses. REST, GraphQL and gRPC are three styles of using it to let programs talk to each other.`,
  picture: `Forms at a government office. Every form says what you want to do (the method), about which thing (the path), and has a stamp with the result (the status code). Because everybody uses the same kinds of form, a new clerk, or a proxy in the middle, understands them without asking you.`,
  why: `Two programs written by two teams need to agree on how to ask, how to answer and how to report failure. Inventing that for each pair of programs is slow. HTTP also lets machines in the middle, such as caches and load balancers, act correctly without knowing your business.`,
  how: `<p>A request has a <b>method</b>, a path, headers and sometimes a body. The method is a promise about behaviour:</p><table><thead><tr><th>Method</th><th>Changes data?</th><th>Safe to repeat?</th></tr></thead><tbody><tr><td>GET</td><td>No</td><td>Yes</td></tr><tr><td>PUT</td><td>Yes, replaces</td><td>Yes</td></tr><tr><td>DELETE</td><td>Yes</td><td>Yes</td></tr><tr><td>POST</td><td>Yes</td><td>No</td></tr></tbody></table><p>Why this matters: a client sends <code>POST /orders</code>, the server creates order 91, and the connection drops before the answer arrives. If the client retries, it creates order 92. Sending <code>PUT /orders/91/address</code> twice leaves the same address, so a retry is harmless. To make POST repeatable you need [[idempotency|an idempotency key]].</p><p>The <b>status code</b> says who should act: 2xx worked, 3xx look elsewhere, 4xx the caller must change something, 5xx the server failed and a retry may help.</p><p>Three common styles:</p><ul><li><b>REST</b>: paths name things (<code>/users/42/orders</code>) and methods act on them. Simple, and GET responses can be cached anywhere.</li><li><b>GraphQL</b>: one endpoint, and the client lists the fields it wants. Good for varied screens. It is harder to cache, and you must limit expensive queries.</li><li><b>gRPC</b>: calls that look like functions, with a strict schema and compact binary messages over HTTP/2. Good between your own services. A browser needs a proxy to use it.</li></ul>`,
  code: `POST /orders HTTP/1.1
Content-Type: application/json
Idempotency-Key: 5f1c-...-9a

{ "item": 7, "qty": 1 }

HTTP/1.1 201 Created
Location: /orders/91`,
  use: [`REST for public APIs and for ordinary web back ends.`, `gRPC between internal services that call each other very often.`, `GraphQL when many different screens need different slices of the same data.`],
  avoid: [`GET requests that change data. Crawlers and link previews will trigger them.`, `Returning <code>200</code> with <code>{"error": ...}</code> inside. Monitoring and retries will think all is well.`, `A response list without a limit. It works with 50 rows and fails with 500,000.`],
  confuse: [
    { m: `Safe to repeat means that the response is the same each time.`, fix: `It means that the <em>effect on the server</em> is the same. A second DELETE may return <code>404</code>, but the row is gone either way.` },
    { m: `401 and 403 mean the same thing.`, fix: `<code>401</code> means "I do not know who you are". <code>403</code> means "I know who you are, and you may not do this". See [[authn-authz]].` }
  ],
  senior: [
    { say: `Is that endpoint idempotent?`, mean: `If the network fails and the client sends it again, will we do the work twice?` },
    { say: `That is a breaking change.`, mean: `An existing client would stop working. Adding an optional field is usually safe. Removing or renaming one is not.` }
  ],
  work: `List the endpoints in one service at work. Mark each POST that would cause harm if it ran twice. Then search for handlers that catch an exception and still return 200.`,
  check: [
    { q: `The client gets a timeout on a POST. Was the order created?`, a: `It cannot know. The request or only the answer may have been lost. That is why POST needs an idempotency key.` },
    { q: `Which status range tells a client that retrying the same request is pointless?`, a: `4xx, because the request itself is the problem. 429 is the main exception: wait and then retry.` }
  ],
  sources: [
    { t: 'MDN: Overview of HTTP', u: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Overview' },
    { t: 'MDN: Idempotent methods', u: 'https://developer.mozilla.org/en-US/docs/Glossary/Idempotent' },
    { t: 'gRPC: Introduction', u: 'https://grpc.io/docs/what-is-grpc/introduction/' },
    { t: 'GraphQL: Learn', u: 'https://graphql.org/learn/' }
  ]
});

SD.c({
  id: 'latency-throughput',
  short: `Latency is how long one request takes. Throughput is how many requests finish per second. They are linked, and averages hide the bad cases.`,
  picture: `A motorway. Latency is how long your own trip takes. Throughput is how many cars pass a bridge each minute. A wider road raises throughput but does not make your trip shorter when the road is empty. When the road is nearly full, though, every trip becomes slow.`,
  why: `"The site is slow" can mean two different problems with two different cures. One person waiting too long needs less work per request. Too many people arriving needs more capacity, or fewer requests. If you do not measure which one you have, you may pay for servers that change nothing.`,
  how: `<p>Take a server with 8 worker threads, where each request needs 100 ms. Each thread completes 10 requests a second, so the limit is <b>80 requests a second</b>.</p><p>Little's law connects the numbers: <b>requests in progress = arrival rate × time each one takes</b>. At 60 a second and 0.1 s, about 6 are in progress, so 8 threads cope.</p><p>Now the database slows and each request takes 400 ms. The limit falls to 8 / 0.4 = 20 a second, while 60 still arrive. The queue grows by 40 every second. After 10 seconds 400 requests are waiting, and a new one waits about 20 seconds. Nobody sent more traffic. A latency problem became a capacity problem.</p><p><b>Percentiles</b> tell you what users feel. Of 100 requests, suppose 99 take 50 ms and one takes 2,000 ms. The average is about 70 ms, which describes nobody. The p50 (half are faster) is 50 ms. The <b>p99</b> is the time that 99% of requests beat or match, so it shows you where the slow tail begins.</p><p>The tail matters more as systems grow. If a page calls 10 services in parallel, and each is slow 1% of the time, then about 1 - 0.99<sup>10</sup> = <b>10% of pages</b> are slow. With 100 calls it is 63%.</p>`,
  use: [`Percentiles (p50, p95, p99) for anything a person waits for.`, `Throughput targets for background work, where nobody watches a single item.`, `Little's law to size thread pools and connection pools.`],
  avoid: [`Reporting only the average.`, `Planning to run at 95% of capacity. Small bumps in traffic then create long queues.`, `Batching more items to raise throughput when a user is waiting for the first one.`],
  confuse: [
    { m: `Adding servers makes each request faster.`, fix: `It helps only if requests were waiting in a queue. A query that takes 800 ms on an idle system takes 800 ms with ten servers too.` },
    { m: `You can average the p99 of five servers to get the overall p99.`, fix: `You cannot. Percentiles do not add up. Combine the raw measurements or histograms, then calculate. See [[observability]].` }
  ],
  senior: [
    { say: `What does the p99 look like?`, mean: `The average is fine, but I want to know about the unlucky 1%. They are often your heaviest users, because those have the most data.` },
    { say: `We are queueing.`, mean: `Work arrives faster than we finish it, so the waiting time is now larger than the working time.` }
  ],
  work: `Open your team's dashboard and find one endpoint that shows both p50 and p99. If p99 is more than ten times p50, find a slow request in the logs or traces and work out what was different about it.`,
  check: [
    { q: `A service has 50 threads and each request takes 250 ms. What is the most it can serve?`, a: `50 / 0.25 = 200 requests a second.` },
    { q: `Why does a slow database reduce how many requests the web server can take?`, a: `Each request holds a thread for longer, so the same threads finish fewer requests.` }
  ],
  sources: [
    { t: 'Dean and Barroso: The Tail at Scale', u: 'https://research.google/pubs/the-tail-at-scale/' },
    { t: 'Google SRE book: Monitoring distributed systems', u: 'https://sre.google/sre-book/monitoring-distributed-systems/' },
    { t: 'Wikipedia: Little\'s law', u: 'https://en.wikipedia.org/wiki/Little%27s_law' }
  ]
});

SD.c({
  id: 'estimation',
  short: `Quick arithmetic with rounded numbers that tells you which designs are possible and which parts you can ignore. Being within ten times is good enough.`,
  picture: `Planning a party. You do not count every peanut. You say "40 guests, three drinks each, so about 120 drinks". That is enough to know that one fridge is too small and that you do not need a lorry.`,
  why: `People argue for an hour about which database can handle the load, when two minutes of multiplication shows that the load is 12 writes a second. The opposite also happens: a design looks tidy until someone multiplies and finds that it stores 15 petabytes a year.`,
  how: `<p>The steps are always the same: people × actions ÷ seconds, then × size. Say the assumptions aloud, round hard, and finish with a decision.</p><p>Example: a photo app with 10 million daily users. Each uploads 2 photos of 2 MB and views 50.</p><ul><li><b>Uploads</b>: 20 million a day ÷ 86,400 seconds ≈ 230 a second. At peak, times 3, about 700.</li><li><b>Views</b>: 500 million a day ≈ 5,800 a second. At peak about 17,000.</li><li><b>Photo bytes</b>: 20 million × 2 MB = 40 TB a day, or about 15 PB a year.</li><li><b>Details about photos</b>: 20 million × 500 bytes = 10 GB a day, or about 3.7 TB a year.</li></ul><p>Now read what the numbers say. 15 PB a year cannot live in a relational database, so the bytes go to [[blob-storage]]. 3.7 TB a year of details can sit in a database, with [[sharding]] needed within a few years. There are 25 views for every upload, so [[caching]] and [[dns-cdn|a CDN]] come before anything clever on the write path.</p><p>Nobody needed the exact user count. If it were 5 million or 20 million, the same three decisions would stand. That is the test of a useful estimate: would the design change if this number were wrong by a factor of two? If it would, go and measure that number.</p>`,
  code: `Worth remembering
1 day          = 86,400 s, round to 100,000
1 million/day  = about 12 per second
1 KB x 1 million = 1 GB      1 MB x 1 million = 1 TB

Rough times
read from memory           about 100 ns
read from an SSD           about 100 us
trip inside a data centre  about 0.5 ms
trip Europe <-> US         about 100 ms`,
  use: [`At the start of a design, before choosing any technology.`, `When someone proposes a large piece of infrastructure, to check that the load justifies it.`, `To find the one resource that runs out first: CPU, disk, memory or network.`],
  avoid: [`Long calculations with three decimal places. They look precise and are still guesses.`, `Estimating when you can measure. If the system exists, read the dashboard.`, `Numbers that lead to no decision.`],
  confuse: [
    { m: `The average rate is what you design for.`, fix: `Traffic has a busy hour. Multiply by 2 to 5 for the peak, and much more for a ticket sale or a TV advert.` },
    { m: `The database size is rows × row size.`, fix: `Indexes, copies and free space often make it two to five times larger.` }
  ],
  senior: [
    { say: `What is the order of magnitude?`, mean: `Is it tens, thousands or millions? I do not need the exact figure to choose an approach.` },
    { say: `This fits on one box.`, mean: `The numbers are small enough for one database server. Do not bring in a distributed system.` }
  ],
  work: `Pick one table at work. Guess its number of rows, its growth per day and the peak queries per second on it. Then look up the real values. Doing this five times will improve your guesses more than any article.`,
  check: [
    { q: `100 million events a day is roughly how many per second?`, a: `About 1,200 on average, and perhaps 3,500 at peak.` },
    { q: `What makes an estimate useful?`, a: `It supports or rules out a design choice.` }
  ],
  sources: [
    { t: 'Google SRE workbook: Non-abstract large system design', u: 'https://sre.google/workbook/non-abstract-design/' },
    { t: 'Interactive latency numbers by year', u: 'https://colin-scott.github.io/personal_website/research/interactive_latency.html' },
    { t: 'System Design Primer', u: 'https://github.com/donnemartin/system-design-primer' }
  ]
});

SD.c({
  id: 'scaling',
  short: `Vertical scaling means a bigger machine. Horizontal scaling means more machines. Start with bigger, because it is simpler, and know when it stops working.`,
  picture: `A busy café. You can buy a faster coffee machine (vertical), or open a second counter with another barista (horizontal). The faster machine needs no new rules. The second counter serves more people and survives one broken machine, but now both counters have to share the milk and agree on what is sold out.`,
  why: `Traffic grows until one machine is full. A larger machine postpones the problem, but machines have a maximum size, and one machine is still one thing that can fail. Adding machines removes the size limit and creates a new question: how do they share work and data?`,
  how: `<p>Suppose one app server handles 300 requests a second comfortably, at about 60% CPU, and your peak is 2,400.</p><p><b>Horizontal</b> for the app layer: 2,400 / 300 = 8 servers. Add 2, so that losing one or deploying one does not hurt. That gives 10, behind [[load-balancing|a load balancer]]. This works only if any server can answer any request, which is why [[stateless]] comes first.</p><p>Now look at what you moved. Each of the 10 servers opens a pool of 20 database connections, which makes 200. PostgreSQL allows 100 by default. The app layer scaled and the database fell over. Scaling always pushes the limit to the next part, and you have to follow it.</p><p>For the <b>database</b>, go in order of cost:</p><ol><li>Fix the slow queries. One missing [[indexing|index]] can be worth more than ten servers.</li><li>Buy a bigger machine. Going from 4 cores to 32 takes an evening and changes no code.</li><li>Share connections through a pooler such as PgBouncer, and put [[caching|a cache]] in front.</li><li>Send reads to copies. See [[replication]].</li><li>Split the data. See [[sharding]]. This is the expensive one, because it changes how you write every query.</li></ol><p>More machines also give less than you expect. If 5% of the work can only be done one at a time, no number of machines can make it more than 20 times faster.</p>`,
  use: [`Vertical first for databases and for small products. Simplicity is worth real money.`, `Horizontal for stateless web servers and workers, even at small size, because it also survives failures.`, `Automatic scaling when load follows the clock, such as office hours.`],
  avoid: [`Sharding a 50 GB database. One server handles that easily.`, `Adding app servers when the database is the limit. You only send it more work.`, `Relying on automatic scaling for a spike that lasts 30 seconds. New servers take minutes to start.`],
  confuse: [
    { m: `Horizontal scaling is the modern, correct answer.`, fix: `It adds network failures, partial failures and data that disagrees. Pay that price when a bigger machine will not do, or when you need to survive losing one.` },
    { m: `Scalable and fast are the same.`, fix: `A scalable system keeps its speed as load grows. It can be slow for every user at any size.` }
  ],
  senior: [
    { say: `What is the bottleneck?`, mean: `Which one resource runs out first? Improving anything else changes nothing.` },
    { say: `Let us scale it up for now.`, mean: `A larger machine buys us a year for little money. We can use that year to learn what we really need.` }
  ],
  work: `Find out how many copies of your service run in production and what decides that number. Then find the size of each copy's database connection pool, multiply the two, and compare the result with the database's connection limit.`,
  check: [
    { q: `Ten servers each have a pool of 30 connections. What could go wrong?`, a: `The database sees up to 300 connections, which may be over its limit or use too much of its memory.` },
    { q: `Why is the database harder to scale out than the web servers?`, a: `It holds state. Copies have to agree with each other, while stateless servers have nothing to agree on.` }
  ],
  sources: [
    { t: 'The Twelve-Factor App: Concurrency', u: 'https://12factor.net/concurrency' },
    { t: 'PostgreSQL wiki: Number of database connections', u: 'https://wiki.postgresql.org/wiki/Number_Of_Database_Connections' },
    { t: 'System Design Primer', u: 'https://github.com/donnemartin/system-design-primer' }
  ]
});

SD.c({
  id: 'stateless',
  short: `A stateless service keeps nothing important in its own memory or disk between requests, so any copy can answer any request and any copy can be replaced.`,
  picture: `A bank with several clerks and one shared filing cabinet. You can go to any clerk, because your file is in the cabinet. If a clerk kept your file in their own pocket, you could only ever be served by that clerk, and only when they were at work.`,
  why: `With one server, keeping the logged-in user in a variable is easy and fast. Add a second server and half of the requests arrive at a machine that has never seen that user. Restart the first server for a deployment and everyone is logged out.`,
  how: `<p>Here is the failure, step by step, with two servers A and B:</p><ol><li>Ana logs in. The load balancer sends her to A, and A stores <code>sessions["x9"] = Ana</code> in memory.</li><li>Ana opens her basket. The load balancer sends her to B.</li><li>B looks for <code>x9</code>, finds nothing, and shows the login page.</li></ol><p>The fix is to move the state to a place that all copies can reach:</p><ul><li>Sessions go to Redis or the database. The cookie holds only the random id <code>x9</code>. It costs about 1 ms per request.</li><li>Or the server signs a token that contains the user id, and every server can verify it without a lookup. See [[authn-authz]] for the catch, which is that it is hard to cancel.</li><li>Uploaded files go to [[blob-storage]], never to the local disk.</li><li>Scheduled jobs need one owner. If each of three copies runs its own timer, customers receive three invoices. See [[distributed-locks]].</li></ul><p>Some teams use <b>sticky sessions</b> instead, where the load balancer always sends Ana to A. It hides the problem, but Ana still loses her session when A restarts, and one server can end up with all the heavy users.</p><p>Stateless does not mean that there is no state. The state has moved to systems built to protect it, so the app servers become easy to add, remove and replace.</p>`,
  use: [`Web and API servers, by default.`, `Workers that take jobs from a queue.`, `Anything you want to scale automatically or deploy during working hours.`],
  avoid: [`Forcing it on databases, caches and game servers. Their whole job is to hold state, so plan for moving it instead.`, `Fetching the same 5 MB of configuration on each request to stay "pure". A local copy that can be rebuilt is fine.`],
  confuse: [
    { m: `A stateless server may not cache anything in memory.`, fix: `It may, if losing the data costs only time and slightly old data is acceptable. The test is: can I kill this copy right now without anybody losing anything?` },
    { m: `Writing to the local disk makes it safe.`, fix: `In containers the disk usually disappears with the container, and the other copies cannot see it anyway.` }
  ],
  senior: [
    { say: `Can we kill any instance at any time?`, mean: `If we cannot, then deployments, crashes and scaling down will hurt customers.` },
    { say: `Treat servers as cattle, not pets.`, mean: `Do not repair one special machine by hand. Replace it with a fresh identical one.` }
  ],
  work: `Search your service for static or global maps, files written to a local folder, and timers such as <code>@Scheduled</code> or <code>setInterval</code>. For each, ask what happens with three copies running, and what happens if this one is killed now.`,
  check: [
    { q: `Why do sticky sessions not fully solve the problem?`, a: `The state still lives on one machine, so a restart or crash loses it, and load can become uneven.` },
    { q: `Is an in-memory cache of country names acceptable in a stateless service?`, a: `Yes. Every copy can rebuild it, and losing it costs only a little time.` }
  ],
  sources: [
    { t: 'The Twelve-Factor App: Processes', u: 'https://12factor.net/processes' },
    { t: 'AWS Well-Architected: Make systems stateless where possible', u: 'https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/rel_mitigate_interaction_failure_stateless.html' }
  ]
});

SD.c({
  id: 'dns-cdn',
  short: `DNS turns a name such as shop.example into an address. A CDN keeps copies of your files in many cities, so users load them from nearby.`,
  picture: `DNS is the contacts list in your phone: you tap a name and the phone finds the number. A CDN is a chain of local shops. Instead of every customer flying to the factory for a bottle of water, each town has a shop with the popular items on the shelf.`,
  why: `Light in a cable needs time. Sydney to London and back takes about 250 ms whatever you do to your code. Before the first byte arrives, the browser needs several of those trips. The only way to make the trip shorter is to move the content closer.`,
  how: `<p>A user in Sydney opens <code>shop.example</code>, whose server is in London.</p><ol><li><b>DNS.</b> The computer asks a resolver for the address. The answer carries a time to live (TTL), say 300 seconds, and is remembered that long by the resolver and the computer.</li><li><b>Connection.</b> One round trip for TCP, one for TLS 1.3, and one for the request itself. At 250 ms each, that is 750 ms before anything appears.</li></ol><p>With a CDN, DNS or network routing leads the user to a server in Sydney, about 10 ms away. The same three trips now take 30 ms. If the CDN has the file, London never hears about it. If not, the CDN fetches it once, stores it, and serves the next thousand visitors itself.</p><p><b>Pull or push.</b> That is a <b>pull CDN</b>: the CDN pulls each file from your server on the first request in each city and keeps it until its TTL ends. It is the usual choice for busy sites, because only files people ask for use CDN storage. With a <b>push CDN</b>, you upload files to the CDN yourself when they change, and it never asks your server. Use it for large files that change rarely and must be fast for the very first viewer, such as a game update released at 9:00, or for small sites whose content seldom changes. The cost: your deploy must upload, and later remove, every file.</p><p>You control this with the <code>Cache-Control</code> header:</p><ul><li><code>app.3f9a1c.js</code> has a hash of its content in its name. Send <code>max-age=31536000, immutable</code>. A new version gets a new name, so it can never be stale.</li><li><code>index.html</code> points to those files. Send <code>no-cache</code>, which means "you may store it, but check with me before using it".</li><li>The account page. Send <code>private, no-store</code>, so that a shared cache never keeps it.</li></ul><p>A CDN also helps with pages it cannot cache: the long trip runs over connections that are already open, and floods of junk traffic are absorbed far from your servers.</p>`,
  use: [`Images, video, scripts and styles for any public site.`, `API responses that are the same for everybody, even for 10 seconds. During a spike that removes most of the load.`, `DNS for coarse steering, such as sending users to the nearest region.`],
  avoid: [`Caching anything that depends on who is logged in, unless you are very sure about the cache key.`, `Relying on DNS for quick failover. Some resolvers and clients keep an old address longer than the TTL.`, `A CDN in front of an internal tool used in one office.`],
  confuse: [
    { m: `<code>no-cache</code> means "do not store".`, fix: `It means "store it if you like, but check before each use". The value that forbids storing is <code>no-store</code>.` },
    { m: `A changed DNS record works at once for everybody.`, fix: `Old answers live until their TTL runs out. Lower the TTL at least one old TTL before a planned move, then change the record.` }
  ],
  senior: [
    { say: `What is our offload?`, mean: `What share of requests does the CDN answer without touching our servers? Going from 90% to 95% halves the load on us.` },
    { say: `It is always DNS.`, mean: `A half-serious joke: when everything fails in a strange way, check name lookups early.` }
  ],
  work: `Open your company's site with the Network tab visible. Look at <code>Cache-Control</code>, <code>Age</code> and any header such as <code>X-Cache</code> on the images and scripts. Find one file that is downloaded again on each visit, and find out where its header is set.`,
  check: [
    { q: `Why put a hash of the content in a file name?`, a: `The file can be cached for a year, because changed content always has a new name.` },
    { q: `Your DNS TTL is 24 hours and you must move servers tomorrow. What do you do today?`, a: `Lower the TTL to a few minutes now, so that old 24-hour answers have run out by the time you switch.` }
  ],
  sources: [
    { t: 'Cloudflare: What is a CDN?', u: 'https://www.cloudflare.com/learning/cdn/what-is-a-cdn/' },
    { t: 'MDN: HTTP caching', u: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching' },
    { t: 'MDN: What is a domain name?', u: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Howto/Web_mechanics/What_is_a_domain_name' }
  ]
});

SD.c({
  id: 'load-balancing',
  short: `A load balancer spreads requests over several copies of a service and stops sending traffic to copies that look unhealthy.`,
  picture: `The person at the front of a supermarket queue who says "till 4, please". They can see which tills are open and which are moving. When a till breaks, they stop sending people there, and most customers never notice.`,
  why: `Once you have more than one server, something has to choose which one gets each request. Clients cannot do it well, because they do not know which servers exist today or which one crashed a minute ago.`,
  how: `<p>The balancer does two jobs: it <b>chooses</b> and it <b>checks</b>.</p><p><b>Choosing.</b> Take three servers and 90 requests a second. Round robin gives each one 30 a second. Normally a request takes 100 ms, so each server has about 3 in progress. Now server C has a bad disk and needs 2 seconds. It still gets 30 a second, so it soon holds 60 requests at once, runs out of threads, and one third of your users suffer.</p><p><b>Least connections</b> sends each request to the server with the fewest in progress. C fills up and is then mostly left alone. When there are many balancers, none of them sees all the traffic. Picking <b>two servers at random and using the less busy one</b> works nearly as well and needs no shared view.</p><p><b>Checking.</b> Every 10 seconds the balancer calls <code>/health</code> on each server. Three failures in a row mean that the server is out, so a dead one can get traffic for up to about 30 seconds. Retries cover that gap.</p><p>What should <code>/health</code> test? If it also queries the shared database, then one slow moment in the database makes <em>every</em> server fail together, and the balancer may remove them all. Let the check answer "can this copy do its job?", and watch shared dependencies with alerts instead.</p><p><b>Layer 4 or layer 7.</b> A <b>layer 4</b> balancer sees only the connection: IP addresses, ports, TCP or UDP. It picks a server when the connection opens, then passes the bytes through unread. It is fast and works for any protocol, but it cannot tell <code>GET /images/cat.jpg</code> from <code>POST /checkout</code>. A <b>layer 7</b> balancer ends the TLS connection and reads each HTTP request: host, path, headers, cookies. So it can send <code>/api</code> to the API servers and <code>/images</code> to the image servers, keep a user on one server by cookie, retry a failed GET elsewhere, and spread the requests inside one long connection. It costs more CPU and must hold your TLS certificates.</p>`,
  use: [`Any service with two or more copies.`, `Deploying without downtime: take one copy out, update it, put it back.`, `Round robin when requests cost about the same. Least connections when they vary a lot.`],
  avoid: [`Hiding a memory leak by letting the balancer remove sick servers. The rest will follow.`, `Plain layer 4 balancing for gRPC or other long-lived connections. One busy connection stays on one server for hours.`, `A single balancer with no standby. It becomes the new single point of failure.`],
  confuse: [
    { m: `Least connections is always better than round robin.`, fix: `A broken server that returns errors in 1 ms always has the fewest connections, so it attracts everything. Count errors as well as connections.` },
    { m: `The load balancer makes the system highly available.`, fix: `Only for the part behind it, and only if the remaining servers can carry the full load. Two servers at 80% each cannot lose one.` }
  ],
  senior: [
    { say: `What is the health check really checking?`, mean: `A check that always says OK is useless. A check that depends on everything can take the whole fleet down.` },
    { say: `Are we draining connections?`, mean: `Before stopping a server, do we stop new requests and let the current ones finish?` }
  ],
  work: `Find the health endpoint of your service and read its code. Write down what happens to all copies at once if the database is slow for 30 seconds. Then find out the check interval and how many failures are needed.`,
  check: [
    { q: `Checks run every 5 seconds and 3 failures are needed. How long can a dead server receive traffic?`, a: `Up to about 15 seconds, plus the timeout of the last check.` },
    { q: `Why can a health check that queries the database be dangerous?`, a: `One database problem makes every copy look unhealthy at the same time.` }
  ],
  sources: [
    { t: 'AWS Builders\' Library: Implementing health checks', u: 'https://aws.amazon.com/builders-library/implementing-health-checks/' },
    { t: 'nginx: HTTP load balancing', u: 'https://nginx.org/en/docs/http/load_balancing.html' },
    { t: 'Google SRE book: Load balancing in the datacenter', u: 'https://sre.google/sre-book/load-balancing-datacenter/' },
    { t: 'Mitzenmacher and others: The power of two random choices', u: 'https://www.eecs.harvard.edu/~michaelm/postscripts/handbook2001.pdf' }
  ]
});

SD.c({
  id: 'gateway',
  short: `A reverse proxy stands in front of your servers and forwards requests. An API gateway is one that also does shared work such as login checks, limits and routing.`,
  picture: `The reception desk of an office building. Visitors do not need to know which floor each team is on. Reception checks their badge, turns away people who cause trouble, and sends each visitor to the right floor. The teams can move floors without printing new business cards.`,
  why: `With one service, checking tokens and limiting callers lives in that service. With fifteen, each team writes it again, slightly differently, and one of them gets it wrong. Clients also end up knowing fifteen addresses, which you can then never change.`,
  how: `<p>A mobile app calls <code>GET https://api.shop.example/orders/91</code>.</p><ol><li>The gateway ends the TLS connection, so the certificate lives in one place.</li><li>It verifies the token and finds user 42. A bad token gets <code>401</code> here and never reaches a service.</li><li>It applies the limit of, say, 100 requests a minute for this user. Over that, the answer is <code>429</code>. See [[rate-limiting]].</li><li>It matches the path <code>/orders/*</code> to the order service and picks a healthy copy.</li><li>It forwards the request with a verified <code>X-User-Id: 42</code> and a trace id, and a timeout of 2 seconds.</li><li>It records the status and the time, and returns the answer.</li></ol><p>Two details decide whether this is safe. First, the gateway must <b>remove</b> any <code>X-User-Id</code> header that came from outside before adding its own. Otherwise anybody can claim to be user 1. Second, the gateway can answer "is this a real user?", but only the order service knows whether order 91 belongs to user 42. That check stays in the service. See [[authn-authz]].</p><p>The three names overlap. A <b>reverse proxy</b> (nginx, Envoy) forwards traffic. A <b>load balancer</b> is a proxy whose main job is to choose between copies. An <b>API gateway</b> adds rules per API and per caller. One product often does all three.</p>`,
  code: `# nginx as a small gateway
location /orders/ {
  limit_req zone=per_user burst=20 nodelay;
  proxy_set_header X-User-Id $verified_user;  # overwrites what the client sent
  proxy_read_timeout 2s;
  proxy_pass http://order_service;
}`,
  use: [`Several services that share one public address.`, `Work that is identical for all of them: TLS, token checks, limits, request logs.`, `Moving an endpoint from an old system to a new one without changing clients.`],
  avoid: [`Business rules in the gateway, such as discounts. Every team then waits for the gateway team.`, `A separate gateway product for one small service. Your framework or load balancer can already do this.`, `Routing internal service-to-service calls back out through the public gateway.`],
  confuse: [
    { m: `A forward proxy and a reverse proxy are the same.`, fix: `A forward proxy acts for the clients, such as a company's web filter. A reverse proxy acts for the servers.` },
    { m: `The gateway checked the token, so services can trust everything.`, fix: `It proved who is calling. Whether that person may see this exact record is still an open question.` }
  ],
  senior: [
    { say: `That belongs at the edge.`, mean: `Do it once in the gateway, before the request costs us anything.` },
    { say: `The gateway is in the critical path.`, mean: `If it fails, everything fails. It needs several copies, careful changes and very few dependencies.` }
  ],
  work: `Find the proxy or gateway configuration in your company (search for <code>proxy_pass</code>, <code>ingress</code> or <code>routes</code>). Trace one public URL to the service that answers it, and note the timeout at each step. The outer timeout should be longer than the inner one.`,
  check: [
    { q: `Why must the gateway overwrite an incoming X-User-Id header?`, a: `A caller could set it and pretend to be someone else.` },
    { q: `Name one check that a gateway cannot do for you.`, a: `Whether this user owns this record. Only the service that has the data knows.` }
  ],
  sources: [
    { t: 'Microsoft: API gateways in microservices', u: 'https://learn.microsoft.com/en-us/azure/architecture/microservices/design/gateway' },
    { t: 'microservices.io: API gateway pattern', u: 'https://microservices.io/patterns/apigateway.html' },
    { t: 'NGINX documentation: Reverse proxy', u: 'https://docs.nginx.com/nginx/admin-guide/web-server/reverse-proxy/' }
  ]
});

SD.c({
  id: 'realtime',
  short: `Ways to get new information to a browser quickly: ask again and again (polling), hold one answer open (SSE), or open a two-way line (WebSocket).`,
  picture: `Waiting for a parcel. Polling is walking to the post office every five minutes. Server-sent events is a radio that the post office speaks into, and you only listen. A WebSocket is a phone call that stays open, so both sides can talk at any time.`,
  why: `HTTP was built for "ask, answer, done". The server has no way to start a conversation. But chat messages, scores and progress bars change when the server learns something, and that is not when the user happens to ask.`,
  how: `<p><b>Polling.</b> The browser calls <code>GET /messages?after=812</code> every 5 seconds. With 100,000 users online that is 20,000 requests a second, and most answers are "nothing new". It is simple, it passes every proxy, and for 200 users it is the right choice.</p><p><b>Long polling.</b> The same request, but the server holds it open until there is news or 30 seconds pass.</p><p><b>Server-sent events (SSE).</b> One ordinary HTTP response that never ends. The server writes text lines as things happen. The browser's <code>EventSource</code> reconnects by itself and sends the <code>Last-Event-ID</code> it saw, so the server can replay what was missed, if you store recent events. Data flows one way, from server to browser. On HTTP/1.1 a browser allows only about 6 connections per site, shared by all tabs, so use HTTP/2.</p><p><b>WebSocket.</b> The browser sends an HTTP request with <code>Upgrade: websocket</code>, the server answers <code>101</code>, and from then on both sides send messages whenever they like, as text or binary. Nothing reconnects or replays for you. You write that part.</p><p><b>The hard part is the same for both.</b> Ben is connected to server B. Ana's message arrives at server A. A cannot write to Ben's connection, so it publishes the message to a shared channel such as Redis pub/sub, and B passes it on. Messages published while Ben is reconnecting are lost, so store them in a database first and let Ben ask for "everything after 812".</p>`,
  code: `const es = new EventSource('/orders/91/events');
es.onmessage = e => show(JSON.parse(e.data));

// what the server writes, with a blank line after each event
id: 813
data: {"status":"packed"}`,
  use: [`Polling for dashboards and for small numbers of users.`, `SSE for notifications, progress bars, live scores and AI answers that appear word by word.`, `WebSocket for chat, games and shared editing, where the client also sends often.`],
  avoid: [`WebSockets for data that changes once an hour.`, `Any open connection without a heartbeat. Phones disappear without saying goodbye. See [[heartbeats]].`, `Letting every client reconnect at the same moment after a deployment. Add a random delay.`],
  confuse: [
    { m: `Real time means WebSockets.`, fix: `If only the server has news, SSE is simpler and works with normal HTTP tools and login cookies.` },
    { m: `A WebSocket guarantees delivery.`, fix: `It guarantees order while the connection lives. When it drops, messages in flight are gone unless you number them and send them again.` }
  ],
  senior: [
    { say: `How many concurrent connections is that?`, mean: `With open connections the limit becomes memory per connection and file handles, even when hardly any messages are flowing.` },
    { say: `What happens on reconnect?`, mean: `How does the client find out what it missed, without gaps or duplicates?` }
  ],
  work: `Search the front end for <code>setInterval</code>, <code>refetchInterval</code>, <code>EventSource</code> and <code>WebSocket</code>. For one polling call, calculate users × calls per minute and check in the logs how often the answer has really changed.`,
  check: [
    { q: `50,000 users poll every 10 seconds. How many requests a second?`, a: `5,000.` },
    { q: `The server streams a progress bar and the browser sends nothing back. Which tool?`, a: `SSE. One direction is enough, and reconnecting is built in.` }
  ],
  sources: [
    { t: 'MDN: Using server-sent events', u: 'https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events' },
    { t: 'MDN: WebSocket API', u: 'https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API' },
    { t: 'RFC 6455: The WebSocket protocol', u: 'https://www.rfc-editor.org/rfc/rfc6455.html' }
  ]
});

SD.c({
  id: 'sql-nosql',
  short: `SQL databases store facts in tables and let you ask any question later. NoSQL stores shape the data around a few known questions to make those cheap at huge scale.`,
  picture: `A library against a set of packed lunch boxes. In the library, every book is in one place and you can combine them in ways nobody planned. Each lunch box is ready for one child: instant to grab, but "how many apples are there in total?" means opening every box.`,
  why: `Relational databases were built for one strong machine. When companies outgrew that machine, keeping joins and transactions working across hundreds of servers was the hard part. Some new stores gave those up, or limited them, in exchange for spreading data over many machines automatically.`,
  how: `<p>Take an online order: a customer, an address and three items.</p><p><b>Relational.</b> Rows in <code>orders</code>, <code>order_items</code> and <code>products</code>. To show the order you join them. Next month somebody asks "which customers bought product 7 in May?". You write a query, perhaps add an [[indexing|index]], and you are done. The database also refuses an item that points to a missing product.</p><p><b>Document or key-value.</b> One JSON document under the key <code>order#91</code> holds everything. Showing the order is one read of one key, and orders spread easily over many machines. But "who bought product 7?" is a question the layout did not plan for. You need a second index or a second copy of the data organised by product, and your code or the store has to keep it up to date.</p><p>"NoSQL" covers several families:</p><ul><li><b>Key-value</b> (DynamoDB, Redis): find by key, very fast.</li><li><b>Document</b> (MongoDB): JSON documents, with indexes on inner fields.</li><li><b>Wide-column</b> (Cassandra): rows grouped by a partition key and sorted inside it. Very good for heavy writes such as sensor readings.</li><li><b>Graph</b> (Neo4j): when the links between things are the question.</li></ul><p>The practical rule: if you do not know all the questions yet, choose relational. If you know the exact three questions and the volume is beyond one machine, design for those.</p>`,
  use: [`Relational as the default for business data: users, orders, money.`, `Key-value for sessions, baskets and very high-volume lookups by id.`, `Wide-column for event and time-ordered data at tens of thousands of writes a second.`],
  avoid: [`Choosing NoSQL because "we might be huge one day". One PostgreSQL server goes very far.`, `Joining in application code, with one query per row, because the store has no joins.`, `Running four kinds of database in a team of five. Each needs backups, upgrades and someone who understands it.`],
  confuse: [
    { m: `NoSQL databases have no transactions.`, fix: `Many do now, MongoDB and DynamoDB among them, with limits and extra cost. Read what the product promises instead of judging by the label.` },
    { m: `"Schemaless" means no schema to maintain.`, fix: `The schema moves into your code. Every reader must cope with every shape that was ever written.` }
  ],
  senior: [
    { say: `What are the access patterns?`, mean: `List the exact questions the app asks, and how often. That list chooses the database.` },
    { say: `Just use Postgres.`, mean: `The requirements are ordinary. Take the tool that everyone knows, which also handles JSON and text search well enough.` }
  ],
  work: `Choose one screen in your product and list the queries behind it. For each, write down what it searches by, how many rows it returns and how often it runs. That page is an access-pattern list, and it is the first thing a database discussion needs.`,
  check: [
    { q: `When does a document store clearly win?`, a: `When you nearly always read and write the whole thing by its key, and the volume is too large for one machine.` },
    { q: `What do you give up by storing the product name inside every order document?`, a: `A rename must be applied in many places. For an order this is often what you want, because it should show the name at the time of purchase.` }
  ],
  sources: [
    { t: 'AWS: NoSQL design for DynamoDB', u: 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-general-nosql-design.html' },
    { t: 'MongoDB: Data modelling', u: 'https://www.mongodb.com/docs/manual/data-modeling/' },
    { t: 'PostgreSQL: JSON types', u: 'https://www.postgresql.org/docs/current/datatype-json.html' },
    { t: 'Martin Fowler: Polyglot persistence', u: 'https://martinfowler.com/bliki/PolyglotPersistence.html' }
  ]
});

SD.c({
  id: 'indexing',
  short: `An index is a small, sorted copy of some columns that points to the full rows. It makes finding rows fast and makes every write a little slower.`,
  picture: `The index at the back of a cookbook. To find "lemon" you do not read 600 pages. You look in the sorted list, see "142, 310", and turn to those pages. The price is that someone has to update the list whenever a recipe is added.`,
  why: `Without help, a database has only one way to answer "which orders belong to user 42?": read every order and check. That is fine with 500 rows. With 10 million it takes seconds, and it happens again for each user who opens the page.`,
  how: `<p>Table <code>orders</code>: 10 million rows of 200 bytes, about 2 GB. The query wants the newest 20 orders of user 42.</p><p><b>Without an index</b> the database reads all 2 GB. At 1 GB a second, that is 2 seconds.</p><p><b>With an index on (user_id, created_at)</b> it walks a [[storage-engines|B-tree]]. Each 8 KB page holds about 300 entries, so three levels cover 300 × 300 × 300 = 27 million rows. It reads three small pages to reach user 42, then the 20 neighbouring entries, which are already in date order, then 20 rows. The whole thing takes well under a millisecond when the pages are in memory.</p><p><b>Column order matters.</b> The index is sorted by user first, then by date, like a phone book sorted by surname and then first name. It is excellent for "user 42" and for "user 42 since May". For "everything since May" it is poor, because May is scattered across all users. (PostgreSQL 18 and later can sometimes jump through such an index, but only when the first column has few different values.)</p><p><b>When an index is ignored:</b></p><ul><li>You wrap the column: <code>WHERE lower(email) = 'a@b.c'</code> cannot use a plain index on <code>email</code>. Create the index on <code>lower(email)</code>.</li><li>You search in the middle: <code>LIKE '%son'</code>. See [[inverted-index]].</li><li>Most rows match. Reading the table directly is then cheaper, and the database is right to do it.</li></ul>`,
  code: `CREATE INDEX CONCURRENTLY orders_user_date
  ON orders (user_id, created_at);   -- PostgreSQL: does not block writes

EXPLAIN ANALYZE
SELECT * FROM orders WHERE user_id = 42
ORDER BY created_at DESC LIMIT 20;
-- want: "Index Scan Backward using orders_user_date"
-- fear: "Seq Scan on orders"`,
  use: [`Columns you filter, join or sort by on large tables.`, `Foreign key columns. PostgreSQL does not index them for you.`, `A unique index to enforce a rule, such as one account per email.`],
  avoid: [`An index on every column. Each one must be updated on writes, and it takes disk and memory.`, `Indexing a column with two values, such as <code>is_active</code>, when both are common.`, `Two indexes where one covers the other: (user_id) is usually unnecessary if you have (user_id, created_at).`],
  confuse: [
    { m: `Two separate indexes work as well as one index on both columns.`, fix: `The database can combine them, but it has to read more and it loses the sorted order. For a common query, build one index in the right order.` },
    { m: `The query is fast on my machine, so it is fine.`, fix: `With 200 rows everything is fast. Read the plan with <code>EXPLAIN</code> on data of realistic size.` }
  ],
  senior: [
    { say: `Can you show me the query plan?`, mean: `Run EXPLAIN. I want to see whether it reads 20 rows or 10 million to return 20.` },
    { say: `That index is not selective.`, mean: `It narrows the search too little. Finding half of the table through an index is slower than reading the table.` }
  ],
  work: `Ask for the slow query log, or for <code>pg_stat_statements</code> if you use PostgreSQL. Take the query with the most total time and run <code>EXPLAIN</code> on a test copy. Compare the rows it reads with the rows it returns.`,
  check: [
    { q: `You have an index on (country, city). Does a search by city alone use it well?`, a: `Usually not. The entries are sorted by country first, so one city name is spread all over the index.` },
    { q: `Why not index everything?`, a: `Every insert has to update each index, and indexes compete with data for memory.` }
  ],
  sources: [
    { t: 'Use The Index, Luke: Multi-column indexes', u: 'https://use-the-index-luke.com/sql/where-clause/the-equals-operator/concatenated-keys' },
    { t: 'PostgreSQL: Multicolumn indexes', u: 'https://www.postgresql.org/docs/current/indexes-multicolumn.html' },
    { t: 'PostgreSQL: Using EXPLAIN', u: 'https://www.postgresql.org/docs/current/using-explain.html' }
  ]
});

SD.c({
  id: 'transactions',
  short: `A transaction groups several database changes so that either all of them happen or none do, even if the server crashes in the middle.`,
  picture: `Swapping football cards. You hold out yours, I hold out mine, and we let go at the same moment. If one of us pulls back, both keep their own card. There is never a moment when one person has both cards.`,
  why: `Moving money takes two updates. If the program crashes between them, the first has happened and the second has not, and 100 euros no longer exist. Handling every such gap in your own code would be nearly impossible. The database does it for you if you tell it where the group starts and ends.`,
  how: `<p>Ana sends 100 to Ben.</p><ol><li><code>BEGIN</code></li><li>Take 100 from Ana, only if she has it. If no row changed, roll back.</li><li>Add 100 to Ben.</li><li><code>COMMIT</code></li></ol><p>The database writes each change to a <b>write-ahead log</b> on disk before it touches the real tables. The commit is one short record at the end of that log, and the database says "done" only after that record is safely on disk. If the power fails before step 4, the restart finds changes without a commit record and ignores them. If it fails after step 4, the restart replays the log and nothing is lost.</p><p>The four letters in <b>ACID</b>:</p><ul><li><b>Atomicity</b>: all or nothing.</li><li><b>Consistency</b>: your rules, such as "balance is never negative", hold before and after. The database enforces the constraints you declare. The other rules are your own code's job.</li><li><b>Isolation</b>: transactions that run together do not see each other's half-finished work. How strictly is a setting, and the default surprises people. See [[concurrency-control]].</li><li><b>Durability</b>: once it says committed, a crash does not undo it.</li></ul><p>A transaction covers one database. It cannot take back an email or a call to a payment provider. If you call the provider inside the transaction and then roll back, the customer has paid and you have no record of it. See [[outbox]] and [[saga]].</p>`,
  code: `BEGIN;
UPDATE accounts SET balance = balance - 100
 WHERE id = 'ana' AND balance >= 100;   -- 0 rows changed? ROLLBACK
UPDATE accounts SET balance = balance + 100 WHERE id = 'ben';
INSERT INTO transfers (from_id, to_id, amount) VALUES ('ana', 'ben', 100);
COMMIT;`,
  use: [`Any change that touches two or more rows that must agree.`, `Checking a rule and acting on it, together with the right lock or constraint.`, `Batching many inserts. One commit per 1,000 rows is far faster than 1,000 commits.`],
  avoid: [`HTTP calls inside a transaction. Locks and a connection are held while you wait for someone else's server.`, `One giant transaction that updates 10 million rows. Work in batches.`, `Keeping a transaction open while a person fills in a form.`],
  confuse: [
    { m: `Wrapping code in a transaction makes it safe against other users.`, fix: `It makes it all-or-nothing. Two transactions can still both read "1 left" and both sell it. That needs a lock, a conditional update or a stricter isolation level.` },
    { m: `The C in ACID is the C in CAP.`, fix: `In ACID it means that your rules hold. In CAP it means that all copies behave like one. See [[consistency]].` }
  ],
  senior: [
    { say: `What is the transaction boundary?`, mean: `Exactly which changes succeed or fail together? Everything outside that line can be left half done.` },
    { say: `That transaction is too long.`, mean: `It holds locks and a connection while doing slow work, so others are queueing behind it.` }
  ],
  work: `Search for <code>@Transactional</code>, <code>BeginTransaction</code> or <code>BEGIN</code> in your codebase. Find one block that also makes an HTTP call or sends a message. Write down what the world looks like if the program dies just before the commit, and just after it.`,
  check: [
    { q: `The server loses power after COMMIT returned but before the tables were updated on disk. Is the data lost?`, a: `No. The log with the commit record is on disk and is replayed on restart.` },
    { q: `Why should you not send the confirmation email inside the transaction?`, a: `If the transaction rolls back afterwards, the email has already gone.` }
  ],
  sources: [
    { t: 'PostgreSQL tutorial: Transactions', u: 'https://www.postgresql.org/docs/current/tutorial-transactions.html' },
    { t: 'PostgreSQL: Write-ahead logging', u: 'https://www.postgresql.org/docs/current/wal-intro.html' },
    { t: 'MongoDB: Transactions', u: 'https://www.mongodb.com/docs/manual/core/transactions/' }
  ]
});

SD.c({
  id: 'concurrency-control',
  short: `When two transactions touch the same data at once, isolation levels and locks decide what each one sees and who has to wait or retry.`,
  picture: `Two people editing one paper form. With a lock, the first takes the form and the second waits. With a version number, both take photocopies, and the second one to hand it in is told "this form changed while you were writing, please start again".`,
  why: `Your code reads a value, thinks, and writes. Between the read and the write, someone else can change the value. The bug never appears on your laptop, where you are the only user. It appears on the day of the big sale.`,
  how: `<p>One ticket is left. Two buyers, default settings:</p><ol><li>A reads <code>stock = 1</code>. B reads <code>stock = 1</code>.</li><li>A writes 0 and commits. B writes 0 and commits.</li></ol><p>Two people bought one ticket. This is a <b>lost update</b>. Both were inside transactions. Three cures:</p><ul><li><b>One conditional statement</b> (first choice): <code>UPDATE ... SET stock = stock - 1 WHERE id = 7 AND stock &gt; 0</code>. B waits for A, the condition is checked again, and 0 rows change. Sold out.</li><li><b>Pessimistic lock</b>: <code>SELECT ... FOR UPDATE</code> makes B wait before reading.</li><li><b>Optimistic lock</b>: read <code>version = 5</code>, write <code>WHERE version = 5</code>. If 0 rows changed, reload and try again.</li></ul><p>The <b>isolation level</b> sets what can go wrong. This is PostgreSQL:</p><table><thead><tr><th>Can it happen?</th><th>Read committed (default)</th><th>Repeatable read</th><th>Serializable</th></tr></thead><tbody><tr><td>Reading uncommitted data</td><td>No</td><td>No</td><td>No</td></tr><tr><td>The same row changes between two reads</td><td>Yes</td><td>No</td><td>No</td></tr><tr><td>New matching rows appear</td><td>Yes</td><td>No</td><td>No</td></tr><tr><td>Lost update</td><td>Yes</td><td>No, one gets an error</td><td>No</td></tr><tr><td>Write skew</td><td>Yes</td><td>Yes</td><td>No, one gets an error</td></tr></tbody></table><p><b>Write skew</b>: two doctors are on call and the rule is that one must stay. Each checks "two on call", and each removes <em>herself</em>. They changed different rows, so nothing collided, and now nobody is on call. Only serializable, or a lock on a shared row, stops it.</p>`,
  code: `-- optimistic locking
UPDATE rooms SET status = 'booked', version = version + 1
 WHERE id = 12 AND version = 5;
-- 1 row: you won.   0 rows: someone was faster, reload and decide again

-- serializable: the database may refuse with error 40001.
-- Your code must then run the WHOLE transaction again.`,
  use: [`A conditional update or a unique constraint wherever it can express the rule.`, `Optimistic locking when clashes are rare, such as two people editing one profile.`, `Pessimistic locking when clashes are common and the work is short.`],
  avoid: [`Read in the app, calculate in the app, write back, with no version and no lock.`, `Holding row locks while calling another service.`, `Locking rows in a different order in different places. Two transactions then wait for each other forever (a deadlock), and the database kills one.`],
  confuse: [
    { m: `The names mean the same in every database.`, fix: `They do not. MySQL's default is called repeatable read and still allows the lost update above, because it does not raise an error. Oracle's "serializable" allows write skew. Read the manual of your own database.` },
    { m: `Serializable means that transactions run one at a time.`, fix: `The <em>result</em> is as if they had. They still run together, and some are refused and must be retried.` }
  ],
  senior: [
    { say: `That is a check-then-act race.`, mean: `You test something and then rely on the answer, but it can change in between. Make the test and the action one step.` },
    { say: `Do we retry on serialization failures?`, mean: `At stricter levels an error is normal operation. Without a retry, users will see it.` }
  ],
  work: `Find a place in your code that loads an object, changes a number or a status, and saves it. Open two database consoles, start a transaction in each, and play both sides by hand in the order shown above. Seeing the lost update yourself is worth an hour of reading.`,
  check: [
    { q: `Does read committed prevent two buyers from both reading stock = 1?`, a: `No. It only prevents reading uncommitted data. Both values were committed when they were read.` },
    { q: `Which anomaly survives PostgreSQL's repeatable read?`, a: `Write skew: both transactions read the same facts and then change different rows.` },
    { q: `Optimistic or pessimistic for a very popular concert seat?`, a: `Pessimistic or a conditional update. With many clashes, optimistic retries waste most of the work.` }
  ],
  sources: [
    { t: 'PostgreSQL: Transaction isolation', u: 'https://www.postgresql.org/docs/current/transaction-iso.html' },
    { t: 'Hermitage: what isolation levels really do in each database', u: 'https://github.com/ept/hermitage' },
    { t: 'PostgreSQL: Explicit locking', u: 'https://www.postgresql.org/docs/current/explicit-locking.html' },
    { t: 'A Critique of ANSI SQL Isolation Levels', u: 'https://www.microsoft.com/en-us/research/publication/a-critique-of-ansi-sql-isolation-levels/' }
  ]
});

SD.c({
  id: 'replication',
  short: `Keeping copies of the same data on several machines, so that one can fail without losing everything and reads can be shared between them.`,
  picture: `A teacher writes on the board and students copy it into their notebooks. If the board is wiped, a notebook still has the text. But a student who writes slowly is always a few lines behind, and whoever reads that notebook sees old news.`,
  why: `One disk will fail one day, and restoring a large backup takes hours. You want a second machine that is already up to date. Once it exists, it is natural to let it answer reads too, and that is where the surprises begin.`,
  how: `<p>In the common setup, one server (the <b>primary</b>, or leader) accepts all writes. It sends its log of changes to the <b>replicas</b>, which apply them in the same order.</p><p><b>Asynchronous</b> is the usual default. The primary says "done" without waiting for the copies. It is fast, with two consequences:</p><ul><li><b>Stale reads.</b> A user places an order, which commits at 0 ms. The page reloads at 50 ms and reads from a replica that is 200 ms behind. The order is missing, so the user orders again. The cure is called <em>read your own writes</em>: for a few seconds after a write, send that user's reads to the primary.</li><li><b>Lost writes.</b> The primary dies. The replica that takes over never received the last 200 ms. At 500 writes a second, about 100 confirmed writes are gone.</li></ul><p><b>Synchronous</b> means that the primary waits until at least one replica has the change. Nothing confirmed is lost when the primary dies, but each write is slower by one network trip. If you name exactly one synchronous replica and it dies, writes stop. So teams say "any one of these two".</p><p><b>Failover</b> is the risky moment. If the old primary was only unreachable and comes back, two servers accept writes: <b>split brain</b>. Something must firmly stop the old one first. See [[consensus]].</p><p>Other shapes exist. <b>Multi-leader</b> accepts writes in several places and then has to settle conflicts. <b>Leaderless</b> stores ask several copies each time. See [[quorum]].</p>`,
  use: [`Every production database that matters: at least one standby in another data centre or zone.`, `Read copies for heavy reports, so that they do not slow down the shop.`, `Copies near users in other regions, for reads that may be slightly old.`],
  avoid: [`Adding replicas to speed up writes. Each copy has to apply all of them.`, `Reading from a replica to make a decision, such as "is this seat still free?".`, `Treating a replica as a backup.`],
  confuse: [
    { m: `We have replicas, so we have backups.`, fix: `A wrong <code>DELETE</code> is copied to every replica within a second. A backup lets you go back to yesterday.` },
    { m: `Synchronous replication makes reads from the replica always fresh.`, fix: `Usually the replica has only <em>stored</em> the change when it confirms, and has not applied it yet. In PostgreSQL you need <code>synchronous_commit = remote_apply</code> for that.` }
  ],
  senior: [
    { say: `What is the replication lag?`, mean: `How far behind are the copies right now? Users see that number as missing data.` },
    { say: `What is our RPO and RTO?`, mean: `How many seconds of data may we lose in a disaster, and how long may recovery take?` }
  ],
  work: `Ask which queries in your service go to a read replica. Look for a separate connection string or an annotation such as <code>readOnly = true</code>. For each one, imagine that it is 10 seconds old and decide whether a user would notice.`,
  check: [
    { q: `A user saves a profile and sees the old name after a reload. What is a likely cause?`, a: `The read went to a replica that had not received the change yet.` },
    { q: `Why is one single synchronous replica risky?`, a: `If it dies, the primary waits for it and all writes stop.` }
  ],
  sources: [
    { t: 'PostgreSQL: Log-shipping standby servers', u: 'https://www.postgresql.org/docs/current/warm-standby.html' },
    { t: 'PostgreSQL: Comparison of replication solutions', u: 'https://www.postgresql.org/docs/current/different-replication-solutions.html' },
    { t: 'Werner Vogels: Eventually consistent, revisited', u: 'https://www.allthingsdistributed.com/2008/12/eventually_consistent.html' }
  ]
});

SD.c({
  id: 'sharding',
  short: `Splitting one big table over several databases by a chosen key, so that each holds only part of the data and takes only part of the writes.`,
  picture: `A school office that splits its files between four clerks by surname. Each clerk has a quarter of the work. But if half of the school is called Smith, one clerk drowns. And "list all pupils born in May" now means asking all four.`,
  why: `Copies help with reads, but every copy still has to store all the data and apply all the writes. When the writes or the size are too much for the largest sensible machine, the only way left is to give different machines different rows.`,
  how: `<p>You have 12 TB of orders and 20,000 writes a second, and one server handles about 5,000. Four servers would run at their limit, so plan for eight.</p><p><b>Choose the shard key.</b> It decides everything.</p><ul><li>By <b>date</b>: all of today's orders go to the newest shard. Seven servers sleep while one burns.</li><li>By <b>hash of user_id</b>: users spread evenly, and "orders of user 42" touches exactly one shard. But "all orders for product 7" must ask all eight and wait for the slowest. If each is slow 1% of the time, about 8% of those queries are slow.</li></ul><p><b>Leave room to grow.</b> If the shard is <code>hash % 8</code> and you add a ninth server, almost 90% of the rows have to move. Instead, create many small <b>logical shards</b>, say 480, and keep a map from logical shard to server. To grow, you move whole logical shards and update the map. Notion did this with 480 logical shards on 32 databases. [[consistent-hashing]] is another way to get the same effect.</p><p><b>Hot keys.</b> Even a good key fails when one value is extremely popular. A celebrity's like counter gets 5,000 writes a second, all on one row. Split that one key into <code>likes#0</code> to <code>likes#9</code>, write to a random one, and add up the ten when reading. For hot <em>reads</em>, use [[caching|a cache]] instead.</p><p><b>What you lose:</b> joins and transactions between shards, and unique constraints on anything except the shard key.</p>`,
  use: [`When writes or size exceed what one large server can do, after indexes, caches and archiving have been tried.`, `Systems that split naturally by customer, where almost every query names one customer.`, `Stores that do it for you, such as DynamoDB or Cassandra, if you know your queries.`],
  avoid: [`Sharding because of slow reads. Try an index, a cache or a replica first.`, `Keys that grow with time, such as a date or an auto-increment id, when you split by ranges.`, `Keys with few values, such as country. One of them will be far bigger than the rest.`],
  confuse: [
    { m: `Partitioning and sharding are the same.`, fix: `People mix the words. Partitioning often means splitting a table into pieces <em>inside one server</em>, which helps with deleting old data. Sharding puts the pieces on different servers.` },
    { m: `Hashing the key prevents hot spots.`, fix: `It spreads different keys. One very popular key still lands on one machine.` }
  ],
  senior: [
    { say: `What is the shard key, and which query does it break?`, mean: `Every choice makes one question cheap and others expensive. Tell me that you know which.` },
    { say: `We have a hot partition.`, mean: `One piece gets far more traffic than the others, so adding machines does not help until we split that key.` }
  ],
  work: `Take your largest table and pretend that you must split it by one column. List the five most common queries on it and mark which ones would still touch a single shard. You will quickly see which column is the natural key, and which screens would suffer.`,
  check: [
    { q: `Why is the order date a bad shard key for an order system?`, a: `All new orders go to the same shard, so writes are not spread.` },
    { q: `One counter gets 8,000 updates a second and a row can take 1,000. What do you do?`, a: `Split the counter into at least 10 sub-counters, write to a random one and sum them on read.` }
  ],
  sources: [
    { t: 'Notion: Lessons learned from sharding Postgres', u: 'https://www.notion.com/blog/sharding-postgres-at-notion' },
    { t: 'AWS: Designing partition keys in DynamoDB', u: 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-design.html' },
    { t: 'AWS: Write sharding for hot keys', u: 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-sharding.html' },
    { t: 'MongoDB: Sharding', u: 'https://www.mongodb.com/docs/manual/sharding/' }
  ]
});

SD.c({
  id: 'storage-engines',
  short: `How a database arranges bytes on disk. B-trees update pages in place and favour reads. LSM trees write new files in order and favour heavy writes.`,
  picture: `Two ways to keep an address book. B-tree: find the right page, rub out the old entry and write the new one. LSM tree: write each change on a sticky note and stack the notes. Every evening you merge the notes into a clean, sorted list. Taking notes is fast, but to look someone up you may have to check several stacks.`,
  why: `Disks, including SSDs, work in pages of several kilobytes and prefer long runs of writing to many small jumps. A database that receives small changes in random places has to either make those jumps or find a way to avoid them. The two designs answer that differently.`,
  how: `<p><b>B-tree</b> (PostgreSQL, MySQL). A sorted tree of pages, 8 KB each in PostgreSQL. Three or four levels reach any row in a huge table, so a read is cheap and predictable. To change a 100-byte row, the database adds it to the log and later writes the whole 8 KB page. In the worst case it writes 80 times what you changed.</p><p><b>LSM tree</b> (RocksDB, Cassandra).</p><ol><li>A write goes to a log, for safety, and to a sorted table in memory. Done.</li><li>When the memory table reaches, say, 64 MB, it is written to disk as one sorted file that never changes again.</li><li>In the background, <b>compaction</b> merges files, keeps the newest value of each key and throws the old ones away.</li></ol><p>To read key K, look in memory, then in the newest file, then in older ones. A [[probabilistic|Bloom filter]] per file says "K is certainly not here", which saves most of the useless reads. It does not help a range scan, which must look in every level.</p><p>Nothing is free. Each design pays with one of three <b>amplifications</b>:</p><ul><li><b>Write</b>: bytes written to disk per byte you stored. Compaction rewrites the same data again and again. The RocksDB guide works through an example that reaches about 33.</li><li><b>Read</b>: places checked per lookup.</li><li><b>Space</b>: old versions that are not cleaned up yet.</li></ul><p>You can tune an LSM tree to lower one of them, and another one rises.</p>`,
  use: [`B-tree stores for ordinary applications with mixed reads and writes.`, `LSM stores for constant heavy writes: metrics, events, messages.`, `Knowing the engine when you read a performance graph: regular bumps in disk use are often compaction.`],
  avoid: [`An LSM store as a queue. Each delete leaves a marker (a tombstone), and reads crawl over thousands of them.`, `Random UUIDs as the primary key in MySQL, where rows are stored in key order. Inserts land all over the tree. Use ids that grow with time.`, `Running an LSM store with a nearly full disk. Compaction needs free space to work.`],
  confuse: [
    { m: `LSM trees have low write amplification.`, fix: `Their first write is cheap and in order. Counting compaction, each byte may be rewritten 10 to 30 times. For many small random updates that can still beat a B-tree, so measure with your own data.` },
    { m: `A delete frees disk space at once.`, fix: `In both designs it only marks the row. Space comes back later, through compaction or vacuum.` }
  ],
  senior: [
    { say: `Compaction cannot keep up.`, mean: `New files arrive faster than they are merged, so reads slow down and the disk fills. The store may start to delay writes.` },
    { say: `What is the write amplification?`, mean: `We store 10 MB a second, but how much does the disk really write? That decides its speed limit and its lifetime.` }
  ],
  work: `Find out which engine your main database uses and what its primary keys look like. If you have PostgreSQL, look at <code>pg_stat_user_tables</code> and compare <code>n_dead_tup</code> with <code>n_live_tup</code> for a table that is updated often. Those dead rows are space amplification that you can see.`,
  check: [
    { q: `Why are LSM writes fast?`, a: `A write goes to a log and to memory. Sorting into files happens later, in long runs.` },
    { q: `How does a Bloom filter speed up an LSM read?`, a: `It lets the engine skip files that certainly do not contain the key.` }
  ],
  sources: [
    { t: 'RocksDB tuning guide: amplification factors', u: 'https://github.com/facebook/rocksdb/wiki/RocksDB-Tuning-Guide' },
    { t: 'PostgreSQL: B-tree indexes', u: 'https://www.postgresql.org/docs/current/btree.html' },
    { t: 'LevelDB: Implementation notes', u: 'https://github.com/google/leveldb/blob/main/doc/impl.md' },
    { t: 'O\'Neil and others: The log-structured merge-tree', u: 'https://www.cs.umb.edu/~poneil/lsmtree.pdf' }
  ]
});

SD.c({
  id: 'blob-storage',
  short: `A service that stores files of any size under a key and looks after disks and copies for you. Amazon S3 is the best known. Keep big files here and not in the database.`,
  picture: `A furniture warehouse with a numbered ticket. You hand in a sofa and get ticket K-77. At home you keep only the ticket in your notebook. The warehouse worries about space, fire and floods, and your notebook stays thin.`,
  why: `A 5 MB photo in a database row makes backups huge, fills the memory that should hold useful rows, and keeps a connection busy while the bytes travel. A local disk is no better: it fills up, it dies, and the other servers cannot see it.`,
  how: `<p>An object is a key (<code>videos/42/raw.mp4</code>), the bytes, and a little metadata. You can write it, read all or part of it, and delete it. You cannot change ten bytes in the middle. You replace the whole object. Folders do not really exist, only keys with slashes in them.</p><p>The trick that saves your servers is the <b>presigned URL</b>: a normal link with a signature and an expiry time, which lets the holder do one thing to one key.</p><ol><li>The client calls <code>POST /videos</code> with the name and the size.</li><li>Your server checks permission and the size limit, inserts a row with <code>status = 'uploading'</code>, and returns a link that is valid for 10 minutes.</li><li>The client sends 200 MB <b>straight to storage</b>. Your server never touches the bytes.</li><li>Storage sends an event. A worker checks the file and sets <code>status = 'ready'</code>.</li></ol><p>With 100 users uploading at once, that is 20 GB that did not pass through your app servers.</p><p>If the user closes the laptop in step 3, a row and perhaps some parts are left behind. A nightly job removes rows that have been <code>uploading</code> for a day, and a storage rule deletes unfinished parts. Large files go up in parts (<b>multipart upload</b>), so a dropped connection repeats one part and not the whole file.</p><p>S3 Standard is designed for 99.999999999% durability. Files practically never vanish by themselves. It does exactly what you ask, though, so if your code deletes them, they are gone unless versioning is on.</p>`,
  use: [`Photos, video, PDFs, exports, backups and logs.`, `Anything over about a megabyte that you read as a whole.`, `As the origin behind [[dns-cdn|a CDN]].`],
  avoid: [`Millions of tiny objects that you read together. Each is a separate paid request with tens of milliseconds of delay. Pack them into larger files.`, `Files that change a few bytes at a time, such as a database file.`, `Public buckets for private files. Use short-lived signed links.`],
  confuse: [
    { m: `S3 is eventually consistent, so a new file may not be visible yet.`, fix: `That was true years ago. S3 now gives strong read-after-write consistency. A CDN in front can still serve an old copy.` },
    { m: `Eleven nines of durability means that it is always reachable.`, fix: `Durability is "the bytes still exist". Availability is "I can get them right now", and the design target for that is 99.99%.` }
  ],
  senior: [
    { say: `Do not proxy the bytes.`, mean: `Let the client talk to storage directly with a signed link. Our servers should only decide who may.` },
    { say: `What is the lifecycle policy?`, mean: `When do old files move to cheaper storage, and when are they deleted? Without a rule, the bill only grows.` }
  ],
  work: `Find where your product handles an upload. Check whether the bytes pass through the app server, what limits the size, and what happens to the file when the database row is deleted. Orphaned files are almost always there.`,
  check: [
    { q: `What do you store in the database when the file lives in object storage?`, a: `The key, the owner, the size, the type and a status. Not the bytes.` },
    { q: `How can a private file be downloaded without going through your server?`, a: `Your server checks permission and returns a presigned URL that expires after a few minutes.` }
  ],
  sources: [
    { t: 'AWS: What is Amazon S3?', u: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html' },
    { t: 'AWS: Presigned URLs', u: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html' },
    { t: 'AWS: Multipart upload', u: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html' },
    { t: 'AWS: Data protection and durability in S3', u: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/DataDurability.html' }
  ]
});

SD.c({
  id: 'denormalization',
  short: `Normalising stores each fact once, so it cannot disagree with itself. Denormalising stores it again where it is read, to save work at read time.`,
  picture: `Your friend's phone number is in your contacts. If you also write it on ten sticky notes around the house, you never have to search for it. But when the number changes, you must find all ten notes, and you will forget the one on the fridge.`,
  why: `Storing a fact once makes updates simple and safe. But a page that needs facts from six tables has to gather them every time it is opened, perhaps 10,000 times for each change. At some point it is cheaper to gather once and keep the result.`,
  how: `<p><b>Normalised.</b> <code>posts(id, author_id, text)</code>, <code>users(id, name, avatar)</code> and <code>comments(id, post_id, ...)</code>. To show 20 posts you join the authors and count the comments. Ana changes her name: one row is updated, and every page is right at once.</p><p><b>Denormalised.</b> You add <code>author_name</code> and <code>comment_count</code> to <code>posts</code>. Showing 20 posts is now one read of one table. But Ana has 8,000 posts, so her new name means 8,000 updates. And each new comment must also change the count.</p><p>The danger is <b>drift</b>. The comment is inserted, then the program crashes before adding 1 to the count. The post says 41 and there are 42. To live with copies you need three things:</p><ol><li><b>One owner.</b> Decide that the <code>comments</code> table is the truth and <code>comment_count</code> is only a copy.</li><li><b>One way to update it.</b> In the same transaction if both are in one database, otherwise through events. See [[outbox]].</li><li><b>One way to repair it.</b> A nightly job counts again and fixes the differences. Log how many it found, because that number tells you whether step 2 works.</li></ol><p>A <b>materialised view</b> is the database doing this for you: it stores the result of a query as a table and refreshes it when you ask.</p><p>Some copies are not copies at all. The price on an order line is the price <em>at the time of purchase</em>. It must not change when the product does.</p>`,
  use: [`Normalised tables as the starting point for every new system.`, `Stored counts, totals and names on pages that are read far more often than the data changes.`, `Separate reporting tables, so that heavy questions do not touch the live ones.`],
  avoid: [`Copying before you have measured. A join of two indexed tables for 20 rows takes about a millisecond.`, `Copying facts that change often or that must be exact, such as an account balance.`, `A copy without a repair job.`],
  confuse: [
    { m: `Joins are slow.`, fix: `Joins without an index, or over millions of rows, are slow. A join that fetches 20 rows by primary key is cheap. See [[indexing]].` },
    { m: `Denormalised means badly designed.`, fix: `It is a deliberate trade: more work and more risk on writes for less work on reads. It is bad only when nobody decided it.` }
  ],
  senior: [
    { say: `Who owns this field?`, mean: `It appears in three tables. Which one is the original, and how do the others get their value?` },
    { say: `Can we rebuild it?`, mean: `If the copy turns out to be wrong, is there a script that recreates it from the source?` }
  ],
  work: `Look for columns with names such as <code>total</code>, <code>count</code>, <code>last_</code> or <code>_name</code> in tables that do not own that fact. Write a query that calculates the true value and compare. Finding a few wrong rows is common and makes a good first ticket.`,
  check: [
    { q: `Is storing the price on the order line duplication?`, a: `No. It records what was paid. The product table holds what it costs today.` },
    { q: `What three things does a safe copy need?`, a: `A clear owner, one update path and a repair job.` }
  ],
  sources: [
    { t: 'PostgreSQL: Materialized views', u: 'https://www.postgresql.org/docs/current/rules-materializedviews.html' },
    { t: 'Martin Fowler: Reporting database', u: 'https://martinfowler.com/bliki/ReportingDatabase.html' },
    { t: 'MongoDB: Data modelling', u: 'https://www.mongodb.com/docs/manual/data-modeling/' }
  ]
});

SD.c({
  id: 'caching',
  short: `Keeping a copy of an answer somewhere fast and close, so that you do not have to work it out or fetch it again the next time someone asks.`,
  picture: `Milk in your fridge. The shop has all the milk in the world, but it is ten minutes away. The fridge holds one bottle and answers most of your needs in seconds. Sometimes the bottle is empty, and sometimes it is too old.`,
  why: `In most products a small share of the data gets most of the requests: today's news, the popular products, your own profile. Asking the database to do the same work 10,000 times for an answer that has not changed is waste, and the database is the part that is hardest to grow.`,
  how: `<p>The most common pattern is <b>cache-aside</b>:</p><ol><li>Look in the cache for <code>product:7</code>.</li><li>Found (a <b>hit</b>): return it.</li><li>Not found (a <b>miss</b>): read the database, store the answer with a time to live (TTL) of 5 minutes, and return it.</li></ol><p>The <b>hit rate</b> decides what you gain. Say the cache takes 1 ms, the database 20 ms, and there are 10,000 requests a second:</p><table><thead><tr><th>Hit rate</th><th>Average time</th><th>Database load</th></tr></thead><tbody><tr><td>No cache</td><td>20 ms</td><td>10,000/s</td></tr><tr><td>90%</td><td>3 ms</td><td>1,000/s</td></tr><tr><td>99%</td><td>1.2 ms</td><td>100/s</td></tr></tbody></table><p>Read the last two rows again. A fall from 99% to 90% adds less than 2 ms to the average, but the database gets <b>ten times</b> the load. That is why a restarted, empty cache can bring down a healthy system. Know whether your database could survive without it.</p><p><b>The key must contain everything the answer depends on.</b> If a price depends on the country and the key is only <code>product:7</code>, a visitor from Japan sees the price in euros. If the answer depends on who is asking, a missing user id in the key shows one customer another customer's data. This is one of the worst bugs a cache can cause.</p><p>Caches exist at every layer: browser, [[dns-cdn|CDN]], memory inside each app server, a shared Redis, and the database's own memory. The closer to the user, the faster, and the harder to clear.</p>`,
  code: `def get_product(pid, country):
    key = f"product:{pid}:{country}"
    hit = redis.get(key)
    if hit is not None:
        return json.loads(hit)
    row = db.load_product(pid, country)
    ttl = 300 + random.randint(0, 60)     # spread the expiry times
    redis.set(key, json.dumps(row), ex=ttl)
    return row`,
  use: [`Data that is read much more often than it changes.`, `Results that are expensive to calculate, such as a home page or a report.`, `Answers from slow or paid outside services, such as weather or exchange rates.`],
  avoid: [`Data that must be exactly right at the moment of a decision, such as stock at checkout.`, `Data that is different on each request. You pay for the lookup and never get a hit.`, `Hiding a slow query that a missing index would fix. The first user after each expiry still waits.`],
  confuse: [
    { m: `A cache is a fast database.`, fix: `It may lose any entry at any time, and your system must still be correct. If losing it loses data, it is not a cache.` },
    { m: `A longer TTL is always better.`, fix: `It raises the hit rate and also how long users can see old data. The right TTL is a product question: how old may this be?` }
  ],
  senior: [
    { say: `What happens when the cache is cold?`, mean: `After a restart every request is a miss. Can the database take the full load, or do we need to warm the cache first?` },
    { say: `What is the hit rate?`, mean: `If it is low, the cache adds cost and complexity for nothing.` }
  ],
  work: `Find one cache in your code. Answer four questions about it: what is in the key, what is the TTL, who removes the entry when the data changes, and what happens if Redis is down. The last one is often "the page breaks", which is worth a ticket.`,
  check: [
    { q: `The cache takes 1 ms, the database 50 ms, and the hit rate is 80%. What is the average?`, a: `1 + 0.2 × 50 = 11 ms, because a miss pays for both.` },
    { q: `Why add a random amount to the TTL?`, a: `So that entries created together do not all expire together and send a wave to the database.` }
  ],
  sources: [
    { t: 'AWS Builders\' Library: Caching challenges and strategies', u: 'https://aws.amazon.com/builders-library/caching-challenges-and-strategies/' },
    { t: 'Microsoft: Cache-aside pattern', u: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/cache-aside' },
    { t: 'MDN: HTTP caching', u: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching' }
  ]
});

SD.c({
  id: 'cache-invalidation',
  short: `Getting rid of cached copies when the real data changes, and stopping a crowd of requests from hitting the database together when a copy disappears.`,
  picture: `A café writes today's soup on boards in three rooms. When the soup changes, someone has to wipe all three. If a board is wiped at the busiest moment, forty people walk into the kitchen together to ask what the soup is.`,
  why: `The cache does not know that the database changed. Somebody has to tell it, or the copy has to expire. Both have gaps, and those gaps produce bugs that appear once a week and cannot be repeated on your machine.`,
  how: `<p><b>The basic recipe:</b> update the database first, then <b>delete</b> the cache key, and always set a TTL as a safety net.</p><ul><li>Why delete and not write the new value? Two writers can finish in a different order in the cache than in the database, and the older value stays. With a delete, the next reader fetches the truth.</li><li>Why the database first? If you delete first, a reader can miss, read the <em>old</em> row and store it again before your update commits.</li></ul><p><b>A small race is still left:</b></p><ol><li>Reader misses and reads version 1 from the database.</li><li>Writer saves version 2 and deletes the key.</li><li>Reader, a little slow, now stores version 1.</li></ol><p>Version 1 stays until the TTL ends. With a TTL of 5 minutes you may accept that. If you cannot, store a version with the value and refuse to write an older one.</p><p><b>The stampede.</b> A key gets 5,000 requests a second, and building it takes 200 ms. It expires. During those 200 ms about 1,000 requests miss and run the same query. The database slows down, so the query takes longer, so more requests pile up.</p><p>Cures, often combined:</p><ul><li><b>One rebuilds, the rest wait</b> or use the old value. Facebook's memcache gives one client a "lease" to refill the key. For one set of sensitive keys, that cut peak database queries from 17,000 to 1,300 a second.</li><li><b>Serve old while refreshing.</b> Mark the value as old after 5 minutes but keep it for an hour. The first request after 5 minutes starts a refresh, and everyone else gets the old value at once.</li><li><b>Random TTLs</b>, so that keys do not expire together.</li></ul>`,
  use: [`A TTL only, when users do not mind data that is a few minutes old. It is the simplest choice and is often enough.`, `Delete on write plus a TTL, when people expect to see their own change.`, `Stampede protection for any key with hundreds of requests a second.`],
  avoid: [`Entries without a TTL. One missed delete and the wrong value lives forever.`, `Emptying the whole cache to fix one bad entry. You create a stampede for everything.`, `Deleting by pattern in production, such as <code>KEYS product:*</code>, which blocks Redis while it scans.`],
  confuse: [
    { m: `If we delete on every write, the cache is always correct.`, fix: `The delete can fail, the race above can happen, and somebody can change the table by hand. The TTL limits how long the mistake lasts.` },
    { m: `A stampede needs a lot of users.`, fix: `It needs one popular key and a slow query. A home page with 200 requests a second and a 3-second query sends 600 at once.` }
  ],
  senior: [
    { say: `How stale can this be?`, mean: `The answer, in seconds, decides between a simple TTL and something more complicated.` },
    { say: `We got a thundering herd on that key.`, mean: `A popular entry vanished, and all its readers hit the database in the same moment.` }
  ],
  work: `Choose one cached object and list every piece of code, script or admin screen that can change the underlying row. Check that each one clears the cache. The one that does not is the cause of some "it fixed itself after a while" bug report.`,
  check: [
    { q: `Why update the database before deleting the key?`, a: `Otherwise a reader can put the old value back between the delete and the update.` },
    { q: `A key gets 2,000 requests a second and takes 500 ms to rebuild. How many queries run when it expires without protection?`, a: `About 1,000.` }
  ],
  sources: [
    { t: 'Scaling Memcache at Facebook', u: 'https://www.usenix.org/conference/nsdi13/technical-sessions/presentation/nishtala' },
    { t: 'Meta Engineering: Cache made consistent', u: 'https://engineering.fb.com/2022/06/08/core-infra/cache-made-consistent/' },
    { t: 'AWS Builders\' Library: Caching challenges and strategies', u: 'https://aws.amazon.com/builders-library/caching-challenges-and-strategies/' },
    { t: 'Optimal probabilistic cache stampede prevention (paper)', u: 'https://www.vldb.org/pvldb/vol8/p886-vattani.pdf' }
  ]
});

SD.c({
  id: 'eviction',
  short: `The rule a full cache uses to decide what to throw out when something new arrives. The best known is LRU: remove what was used least recently.`,
  picture: `A small desk. When it is full and you need space for a new folder, you put one away. Most people put away the folder they have not touched for the longest time. That is LRU. If you put away the folder you open least often in general, that is LFU.`,
  why: `Memory is limited and costs far more than disk, so a cache holds only part of the data. A perfect cache would remove whatever will not be needed for the longest time. Nobody can see the future, so every policy is a guess based on the past.`,
  how: `<p>A cache with room for 3 items gets these requests: A, B, C, A, D.</p><ol><li>A, B and C are misses and fill the cache.</li><li>A is a hit. It moves to the front. From newest to oldest, the order is A, C, B.</li><li>D is new and the cache is full. <b>B</b> is oldest, so B goes. Now it holds D, A, C.</li></ol><p>A simple "first in, first out" queue would have removed A, the one item that had just proved useful.</p><p><b>How it is built.</b> A hash map finds an item at once, and a doubly linked list keeps the order. Reading an item unhooks it and puts it at the front. Removing takes the item at the back. Every step takes constant time. You can write it yourself in [[q:lru-cache|the LRU cache question]].</p><p><b>Where LRU fails.</b> A nightly report reads 1 million old rows once each. Every one of them is "recently used", so together they push out the 10,000 popular items, and the morning starts with an empty cache. <b>LFU</b> counts uses, so one-time visitors do not win. Its weakness is the opposite: last week's star has a high count and stays too long, unless counts fade with time. Modern caches such as Caffeine combine recency and frequency.</p><p><b>Redis</b> does not keep an exact list, because that costs memory. It picks a few random keys (5 by default) and removes the one unused for longest. That is close enough. Its default policy, <code>noeviction</code>, removes nothing: when memory is full, writes fail with an error. If you use Redis as a cache, set <code>maxmemory</code> and a policy such as <code>allkeys-lru</code>.</p>`,
  use: [`LRU as the default for most caches.`, `LFU when popularity is stable and large scans happen, as in a product catalogue.`, `A size limit on every cache inside your program, even if you expect it to stay small.`],
  avoid: [`A plain map as a cache. Without a limit it is a memory leak with a nice name.`, `Keeping a queue, locks or sessions in the same Redis as an evicting cache. The eviction may delete them.`, `Tuning the policy before checking the size. Doubling the memory often helps more.`],
  confuse: [
    { m: `Expiry and eviction are the same.`, fix: `Expiry (TTL) removes an entry because it is too <em>old</em>. Eviction removes it because the cache is too <em>full</em>. An entry can be evicted long before its TTL ends.` },
    { m: `LRU removes the least popular item.`, fix: `It removes the one whose last use was longest ago. An item with a million uses yesterday and none today goes before an item used once just now.` }
  ],
  senior: [
    { say: `What is the working set?`, mean: `How much data is in active use? If it is larger than the cache, every policy will struggle.` },
    { say: `We are seeing a lot of evictions.`, mean: `The cache is too small, or something is filling it with entries nobody asks for again.` }
  ],
  work: `If you use Redis, run <code>INFO stats</code> and <code>INFO memory</code> on a test or staging server and look at <code>evicted_keys</code>, <code>keyspace_hits</code>, <code>keyspace_misses</code> and <code>maxmemory_policy</code>. Then search your code for static maps used as caches and check that each has a maximum size.`,
  check: [
    { q: `Capacity 2, LRU, requests A, B, A, C. What is removed?`, a: `B. A was used more recently.` },
    { q: `Why does one big scan hurt LRU?`, a: `Every scanned item looks recent, so items that are used only once push out the popular ones.` },
    { q: `What does Redis do by default when it is full?`, a: `It refuses writes with an error. You have to choose an eviction policy.` }
  ],
  sources: [
    { t: 'Redis: Key eviction', u: 'https://redis.io/docs/latest/develop/reference/eviction/' },
    { t: 'Caffeine: Efficiency of eviction policies', u: 'https://github.com/ben-manes/caffeine/wiki/Efficiency' },
    { t: 'Memcached: Replacing the cache replacement algorithm', u: 'https://memcached.org/blog/modern-lru/' }
  ]
});
