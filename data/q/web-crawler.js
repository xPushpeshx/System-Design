SD.q({
  id: 'web-crawler',
  story: `Imagine you want to copy every notice board in a country. You start with ten boards you know. Each notice mentions other boards, so you write those down and visit them next. Soon you have helpers, and you need rules: keep one shared list so nobody goes to the same board twice, do not send fifty helpers to one small village at once, respect the sign that says "do not copy this", and come back to the busy boards more often. A web crawler is that team of helpers, for web pages.`,
  core: `Downloading a page is easy. The hard part is <b>deciding what to download next</b>. The crawler must be fast in total but slow for each single website, it must remember tens of billions of addresses it has already seen, and it must notice when a site is feeding it endless or repeated pages. The web is also full of broken, slow and hostile servers, and none of them may stop the crawl.`,
  clarify: [
    { q: `What are the pages for: a search index, an archive, or training data?`, a: `For a search index. We store the raw HTML, and another team builds the index.`, why: `It sets the output: raw pages in storage. It also means that pages must be visited again, because a search index gets old.` },
    { q: `How many pages, and in what time?`, a: `10 billion pages in 30 days.`, why: `That is nearly 4,000 pages a second, every second. One machine with a loop cannot do it, so the work must be split.` },
    { q: `Do we need images, video and PDF files?`, a: `HTML only.`, why: `Pages are small and media is huge. Leaving it out cuts the bandwidth by a large factor.` },
    { q: `Do we run the JavaScript on the page?`, a: `No, except for a short list of important sites.`, why: `A real browser needs far more processor time per page than a plain download. Make it a separate, smaller path.` },
    { q: `How polite must we be?`, a: `Obey robots.txt, and never more than one request at a time to a host, with a pause of about 5 seconds.`, why: `This is the rule that shapes everything. We can only be fast by visiting many different hosts at the same time.` },
    { q: `How fresh must the copies be?`, a: `News pages within hours, most pages within a month.`, why: `So each page has its own next visit time, and the crawl never really ends.` }
  ],
  fr: [`Start from a list of known addresses and follow links to find new ones.`, `Download each page and store the raw HTML.`, `Obey each site's robots.txt and limit the request rate per host.`, `Skip addresses and contents that we already have.`, `Visit pages again, at a rate that fits how often they change.`],
  out: [`Building the search index and ranking (see [[q:search-engine|search engine]])`, `Images, video and other media`, `Pages behind a login, which we must not enter`],
  nfr: [
    { k: 'Throughput', v: 'About 4,000 pages per second on average', why: 'It comes directly from 10 billion pages in 30 days.' },
    { k: 'Politeness', v: 'One open request per host, about 5 s apart', why: 'A small shop on a cheap server can be knocked over by us. Then its owner blocks us, and may call a lawyer.' },
    { k: 'Robustness', v: 'No page or site can stop the crawl', why: 'With billions of pages, every strange case will happen: endless pages, 2 GB files, servers that send one byte a second.' },
    { k: 'Resumable', v: 'A crash loses at most minutes of work', why: 'A crawl runs for weeks. Starting again from the first page is not an option.' }
  ],
  est: {
    inputs: [
      { k: 'pages', l: 'Pages to fetch', v: 1e10, min: 1e5, max: 1e11 },
      { k: 'days', l: 'Days for one full crawl', v: 30, min: 1, max: 365 },
      { k: 'size', l: 'HTML size per page', v: 1e5, min: 1e4, max: 2e6, u: 'B' },
      { k: 'secs', l: 'Seconds to fetch one page', v: 2, min: 0.1, max: 30 },
      { k: 'delay', l: 'Seconds between requests to one host', v: 5, min: 1, max: 60 },
      { k: 'known', l: 'Different URLs known per page fetched', v: 5, min: 1, max: 50 }
    ],
    rows: [
      { l: 'Pages per second', f: v => v.pages / (v.days * 86400), n: 'The speed we must keep up day and night.' },
      { l: 'Download per second', f: v => v.pages / (v.days * 86400) * v.size, u: 'B', n: 'Multiply by 8 for bits: about 3 gigabits per second. A few good network cards are enough.' },
      { l: 'Connections open at the same time', f: v => v.pages / (v.days * 86400) * v.secs, n: 'Most of those two seconds is waiting. So use non-blocking network code, not one thread per page.' },
      { l: 'Hosts we must visit at the same time', f: v => v.pages / (v.days * 86400) * v.delay, n: 'Each host gives us one page per pause. This is the number that politeness forces on us.' },
      { l: 'Raw HTML, compressed 5 to 1', f: v => v.pages * v.size / 5, u: 'B', n: 'HTML is repetitive text and compresses well. This belongs in object storage.' },
      { l: 'Memory for a Bloom filter of known URLs', f: v => v.pages * v.known * 10 / 8, u: 'B', n: '10 bits per URL gives about 1% wrong "seen before" answers.' }
    ],
    so: `Bandwidth is not the problem. The problem is the third and fourth rows: about 7,700 connections open at once, spread over more than <b>19,000 different hosts</b>, none of them visited too often. And we must check each link we find against 50 billion known addresses, whose Bloom filter alone takes about 63 GB. So the real design work is the to-do list and the "have we seen this?" check, and both must be split over machines.`
  },
  api: [
    { sig: `POST /internal/seeds\n{ "urls": ["https://example.org/"], "priority": 8 }\n-> 202 Accepted`, d: `Adds starting addresses. <code>202</code> means "noted, we will do it later", which is honest, because the fetch may happen hours from now.` },
    { sig: `next(partition) -> { url, host, etag?, lastModified? }\ndone(url, { status, contentHash?, retryAfter? })`, d: `The contract between the to-do list and a fetcher. <code>next</code> only returns a URL whose host may be visited now. <code>done</code> starts the pause for that host.` },
    { sig: `GET https://shop.example/page\nUser-Agent: ExampleBot/1.0 (+https://example.org/bot)\nIf-None-Match: "abc123"\n-> 200 (new page) | 304 (not changed)`, d: `What we send to websites. Say who we are and where to complain. <code>If-None-Match</code> lets the site answer "nothing changed" without sending the page again.` }
  ],
  data: [
    { t: 'urls', store: 'Cassandra, or another store that splits by key', cols: [['host', 'text, partition key', 'All URLs of one host live together'], ['url_hash', 'bytes(16), key', 'Hash of the cleaned URL'], ['url', 'text'], ['priority', 'integer'], ['next_fetch_at', 'timestamp', 'When to visit next. Now for new URLs.'], ['etag', 'text, null'], ['content_hash', 'bigint, null', 'Simhash of the last version'], ['fail_count', 'integer']], why: `The long-term memory of the crawl. If every other part is lost, we can rebuild the to-do list from this table.` },
    { t: 'visit_plan', store: 'Same store as urls', cols: [['partition_hour', 'text, partition key', 'Crawl partition plus hour. Example: p17/2027-03-02T14'], ['priority', 'integer, sort key'], ['url_hash', 'bytes(16)'], ['host', 'text']], why: `The scheduler asks "which URLs are due this hour?". The urls table is arranged by host and cannot answer that without reading everything, so we keep a second copy arranged by time.` },
    { t: 'frontier', store: 'Local disk and memory of each crawl partition', cols: [['host', 'text'], ['queue', 'list of URLs', 'First in, first out'], ['next_allowed_at', 'timestamp', 'Earliest time for the next request to this host']], why: `The short-term to-do list, organised by host so that the pause is easy to obey. It holds only a few hours of work.` },
    { t: 'host_rules', store: 'Memory, with a copy on disk', cols: [['host', 'text, key'], ['robots', 'parsed rules', 'Kept for at most 24 hours'], ['ip', 'address', 'Kept as long as DNS allows'], ['delay', 'seconds']], why: `Needed before every fetch. Asking DNS and robots.txt again for each page would triple our requests.` },
    { t: 'pages', store: 'Object storage', cols: [['key', 'host / url_hash / date'], ['body', 'compressed HTML'], ['headers', 'text'], ['fetched_at', 'timestamp']], why: `Large, written once and read in bulk. That is exactly what [[blob-storage|object storage]] is cheap for. Pack many pages into one big file, because billions of tiny files are slow and costly.` },
    { t: 'fingerprints', store: 'Key-value store', cols: [['simhash_part', 'integer, key'], ['simhash', 'bigint'], ['url_hash', 'bytes(16)']], why: `Finds pages whose text is almost the same as one we have, even when the address is different.` }
  ],
  evolve: [
    { n: 'A loop with a queue and a set', how: `Take a URL from a queue, download it, find the links, and add those that are not in the <code>seen</code> set. This is breadth-first search from your algorithms course.`, breaks: `It is correct for one small site. But one page takes about 2 seconds, so 10 billion pages would take over 600 years.` },
    { n: 'Thousands of downloads at once', how: `Most of the two seconds is waiting for the other server. Non-blocking network code lets one machine keep thousands of connections open.`, breaks: `A page has many links to its own site. The queue fills up with one host, and we send it 500 requests at once. That looks like an attack.` },
    { n: 'One queue per host, with a pause', how: `Sort URLs into a queue for each host and remember when each host may be visited again. Workers take the host whose time has come. Read robots.txt first.`, breaks: `One machine cannot hold 50 billion seen addresses or the queues of millions of hosts. And if it crashes, weeks of progress are gone.` },
    { n: 'Split by host over many machines', how: `A hash of the host name decides which partition owns it. That partition keeps the host's queue, pause, robots rules and IP address. The known URLs live in a replicated database.`, breaks: `We still waste effort. The same article appears under five addresses, and a web calendar offers a "next month" link for ever.` },
    { n: 'Detect copies and traps, and plan return visits', how: `Clean up URLs, compare content fingerprints, limit the number of pages per host, and give each page its own next visit time based on how often it changed before.`, breaks: `This is a good crawler for billions of pages. Next come pages that need JavaScript, and crawling from several continents to be near the servers.` }
  ],
  diagram: {
    nodes: [
      { id: 'rules', l: 'Robots and\nDNS cache', kind: 'cache', c: 0, r: 0, d: `Remembers each host's robots.txt for up to 24 hours and its IP address. Checked before every download.`, x: `We fetch robots.txt and DNS again, which slows us for some minutes. We never skip the check.` },
      { id: 'web', l: 'Websites', kind: 'external', c: 1, r: 0, d: `Servers that belong to other people. Some are slow, some are broken, some send nonsense on purpose.`, x: `If one site is down, we try later with growing pauses. Other hosts are not affected.` },
      { id: 'front', l: 'URL frontier', kind: 'queue', c: 0, r: 1, d: `The to-do list. One queue for each host, plus the time when each host may be visited again. Split into partitions by a hash of the host.`, x: `Another machine takes over the partition and refills the queues from the URL table. Some pages are fetched twice, which is harmless.` },
      { id: 'fetch', l: 'Fetchers', kind: 'worker', c: 1, r: 1, d: `Download pages with thousands of open connections. Strict limits: 30 seconds, 10 MB, 5 redirects.`, x: `Its URLs are handed out again after a time limit. Nothing is lost.` },
      { id: 'pages', l: 'Page store', kind: 'blob', c: 2, r: 1, d: `Compressed HTML in object storage. This is the product that the search team uses.`, x: `Fetchers must stop, because downloading pages we cannot store wastes other people's servers too.` },
      { id: 'pq', l: 'Parse queue', kind: 'queue', c: 2, r: 2, d: `Messages that say "this page is stored, please read it". It lets downloading and reading run at different speeds.`, x: `Fetchers pause when they cannot add messages. Pages already stored can be listed again later.` },
      { id: 'parse', l: 'Parsers', kind: 'worker', c: 3, r: 2, d: `Read the HTML, compute the content fingerprint and pull out the links.`, x: `Messages wait and another parser takes them. A page that crashes the parser three times is put aside.` },
      { id: 'fp', l: 'Fingerprints', kind: 'db', c: 4, r: 2, d: `Short numbers that describe the text of each page. Nearly equal text gives nearly equal numbers.`, x: `We continue without the check and store some copies. The index team can remove them later.` },
      { id: 'link', l: 'Link filter', kind: 'worker', c: 2, r: 3, d: `Cleans each URL and drops the unwanted ones. A [[probabilistic|Bloom filter]] then tells which are surely new.`, x: `Links wait in the queue. The filter is saved every few minutes and can be rebuilt from the URL table.` },
      { id: 'urls', l: 'URL table', kind: 'db', c: 1, r: 3, d: `Every URL we know, with its priority and the time of the next visit. Seeds are added here too. Three copies of each row.`, x: `With one copy down, the others answer. If all are gone, the crawl stops after the frontier is empty, so this store needs backups.` },
      { id: 'sched', l: 'Visit scheduler', kind: 'worker', c: 0, r: 3, d: `Looks for URLs whose visit time has come, and tops up the host queues with the most important ones.`, x: `The frontier has hours of work left. Restart it within that time and nobody notices.` }
    ],
    edges: [['front', 'fetch', 'next URL'], ['fetch', 'rules', 'allowed?'], ['fetch', 'web', 'GET'], ['fetch', 'pages', 'store'], ['fetch', 'pq', 'stored', 1], ['pq', 'parse', '', 1], ['pages', 'parse', 'read'], ['parse', 'fp', 'seen text?'], ['parse', 'link', 'links', 1], ['link', 'urls', 'new URLs'], ['fetch', 'urls', 'result'], ['urls', 'sched', 'due now'], ['sched', 'front', 'refill', 1]],
    flows: [
      { n: 'Fetch one page', steps: [['front', 'fetch', 'The frontier gives out a URL of a host whose pause is over.'], ['fetch', 'rules', 'Is this path allowed by robots.txt, and what is the IP address? Both are usually in the cache.'], ['fetch', 'web', 'It sends one GET request and stops reading after 30 seconds or 10 MB.'], ['fetch', 'pages', 'The HTML is compressed and stored.'], ['fetch', 'urls', 'It records the status and sets the time of the next visit.'], ['fetch', 'pq', 'Last, it announces that the page is ready to be read.']] },
      { n: 'Find new links', steps: [['pq', 'parse', 'A parser takes the message.'], ['pages', 'parse', 'It loads the stored HTML.'], ['parse', 'fp', 'Is there already a page with nearly the same text? If yes, it marks this one as a copy and stops.'], ['parse', 'link', 'If not, it sends on all links, about 50 for an average page.'], ['link', 'urls', 'Links are cleaned, checked in the Bloom filter, and the new ones are inserted with "visit now".']] },
      { n: 'Come back later', steps: [['urls', 'sched', 'The scheduler asks for URLs whose visit time has passed. A news front page returns every hour.'], ['sched', 'front', 'It puts them in the queue of their host, the important ones first.'], ['front', 'fetch', 'The fetcher gets the URL together with the old ETag.'], ['fetch', 'web', 'The site answers 304, not changed. We saved a download, and double the time until the next visit.']] }
    ]
  },
  deep: [
    { t: 'The frontier: fast in total, slow for each host', h: `<p>A normal queue answers "what is next?". The frontier must answer "what is next <em>that I am allowed to fetch now</em>?". The classic design comes from a crawler called Mercator and has two layers.</p><ul><li><b>Priority.</b> The scheduler decides which URLs enter the host queues first. A page that many sites link to goes before page 900 of a forum.</li><li><b>Politeness.</b> There is one queue for each host, and a heap (a structure that always gives you the smallest item) of hosts ordered by the time they may be visited again.</li></ul><p>A fetcher takes the host with the earliest time, waits until that time, takes one URL from its queue and downloads it. Only when the download is finished does the host go back into the heap, with a new time. So there can never be two requests to one host at once.</p><p>How long is the pause? A simple rule is twice as long as the last download took, but at least 5 seconds. Some crawlers are more careful and wait ten times as long. If a server is struggling, its answers become slower, and we back off without anybody telling us.</p>`, code: `async function worker() {\n  while (true) {\n    const h = heap.popMin();             // host with the earliest time\n    await sleepUntil(h.nextAllowedAt);\n    const url = h.queue.shift();\n    const t0 = Date.now();\n    try { await fetchAndStore(url); }\n    catch (e) { recordFailure(url, e); } // never let one page stop us\n    const took = Date.now() - t0;\n    h.nextAllowedAt = Date.now() + Math.max(5000, 2 * took);\n    if (h.queue.length) heap.push(h);    // only now may others take it\n  }\n}` },
    { t: 'Robots.txt and DNS, the two hidden costs', h: `<p>Each site can place a file at <code>/robots.txt</code> that says which paths a crawler may visit. The standard, RFC 9309, also answers the awkward questions:</p><ul><li>You may keep the file in a cache, but normally not for more than <b>24 hours</b>.</li><li>If it answers with a 4xx code such as 404, there are no rules and you may crawl.</li><li>If it answers with a 5xx code or the server cannot be reached, you must assume that <b>everything is forbidden</b>. Beginners often get this one the wrong way round.</li></ul><p>DNS turns a host name into an IP address. One question can take from a few milliseconds to more than a second. At 4,000 pages a second we would overload the DNS server of any provider, so run your own and keep the answers in memory.</p><p>Splitting the work by host helps both. All pages of a host are handled by the same partition, so its rules and address are kept in one place and used again and again.</p><p>One security rule: after the DNS lookup, refuse private addresses such as <code>10.x.x.x</code>. Otherwise a stranger can publish a link that makes our crawler read our own internal servers.</p>` },
    { t: 'Have we seen this address before?', h: `<p>First make equal addresses look equal. <code>HTTP://Shop.com:80/a?utm_source=x#top</code> and <code>http://shop.com/a</code> are the same page. Lower the case of the host, remove the default port, the part after <code>#</code> and known tracking parameters.</p><p>Then check against 50 billion known URLs, about 190,000 times a second (50 links on each of 3,900 pages). Asking a database each time is too much. A <b>Bloom filter</b> is a large row of bits that answers one of two things: "surely new" or "probably seen". With 10 bits per URL, it takes 63 GB, split over the partitions, and it wrongly says "seen" for about 1 in 100 new URLs.</p><p>What does that mistake cost? We miss about 1% of new pages. You might hope that an important page gets in anyway, since many pages link to it. It does not: the filter gives the same wrong answer for the same URL every time. So for URLs with a high priority, confirm "probably seen" in the URL table. For the rest, accept the loss.</p>` },
    { t: 'Have we seen this text before?', h: `<p>Different addresses often show the same article: a print version, a mirror, a copy with another advert. An ordinary hash such as SHA-256 finds only exact copies. Change one date, and the hash is completely different.</p><p><b>Simhash</b> is made for this. Every word votes on each of 64 bits, and the majority wins. Changing a few words changes few votes, so the result differs in only a few bits. A Google paper tested it on 8 billion pages and found that 64 bits, with at most 3 bits of difference, was a good setting.</p><p>How do you find a number within 3 bits without comparing with all of them? Cut the 64 bits into 4 parts. If only 3 bits differ, at least one part is exactly the same. So store each number under each of its 4 parts and compare only with those that share a part. With billions of pages these groups are still large, so the paper uses more tables with longer keys.</p>`, code: `// hash64(word) returns an array of 64 values, each 0 or 1\nfunction simhash(words) {\n  const votes = new Array(64).fill(0);\n  for (const w of words) {\n    const h = hash64(w);\n    for (let i = 0; i < 64; i++) votes[i] += h[i] ? 1 : -1;\n  }\n  return votes.map(v => (v > 0 ? 1 : 0));\n}\nconst distance = (a, b) => a.filter((bit, i) => bit !== b[i]).length;\n// distance(...) <= 3 means: treat as the same text` },
    { t: 'Traps, and when to come back', h: `<p>A <b>trap</b> is a place with endless pages. Usually nobody planned it. A calendar has a "next month" link for ever. A shop has a URL for each combination of 12 filters. Every one of these URLs is new, so the Bloom filter does not help. Use simple limits:</p><ul><li>a budget of pages per host, larger for important hosts;</li><li>a maximum URL length, and a maximum number of links followed from a seed;</li><li>if the last 100 pages of a path were nearly all copies, stop following that path.</li></ul><p><b>Return visits.</b> You cannot revisit everything every day. Learn from each visit: if the page changed, halve the waiting time, and if not, double it, between one hour and 60 days. After a few visits each page has found its own rhythm. Compare simhashes to decide "changed", because many pages contain a clock or a counter that is different each time.</p><p>Use <code>If-None-Match</code> or <code>If-Modified-Since</code> on return visits. The site can then answer 304 with no body, which is cheaper for both sides.</p>` }
  ],
  decisions: [
    { q: `How do we split the work between machines?`, options: [{ n: 'By host', good: 'Pause, robots rules and DNS for a host are all in one place.', bad: 'A giant site makes one partition heavy.' }, { n: 'By a hash of the URL', good: 'Perfectly even load.', bad: 'Many machines hit the same host, so each request needs a shared lock.' }], pick: 0, why: `Politeness is a rule about hosts, so the host must have one owner. A very large site does not create much more load, because its pace is limited by the pause in any case.`, flip: `If you crawl only a few huge sites with their permission and a high agreed rate, split by URL and share a [[rate-limiting|rate limiter]] per site.` },
    { q: `How do we remember which URLs we know?`, options: [{ n: 'Only the URL table', good: 'Always exact.', bad: 'About 190,000 lookups a second, nearly all answering "known".' }, { n: 'Only a Bloom filter', good: 'Small and very fast.', bad: 'Loses some pages, and cannot store visit times.' }, { n: 'Bloom filter first, then the table', good: 'The filter answers most questions and the table keeps the facts.', bad: 'Two things to keep in step.' }], pick: 2, why: `We need the table anyway for return visits. The filter only protects it from useless questions.`, flip: `Under about 100 million URLs a database with a unique key is enough. Leave the filter out.` },
    { q: `Where does reading the links happen?`, options: [{ n: 'Inside the fetcher', good: 'One part less, and no second read of the page.', bad: 'A slow or crashing parser blocks downloads.' }, { n: 'In separate workers after a queue', good: 'Each part scales alone. Stored pages can be parsed again after a bug fix.', bad: 'A queue to run, and an extra read from storage.' }], pick: 1, why: `Downloading waits for the network and parsing uses the processor. They need different machines and fail for different reasons.`, flip: `For a crawler of a few thousand pages a day, do both in one process.` }
  ],
  failures: [
    { if: `A fetcher crashes with 5,000 URLs in progress.`, then: `Each URL was lent out for two minutes, not given away. When no result comes, the frontier hands it out again. A few pages are downloaded twice, and storing the same page twice is harmless because the key is the same.` },
    { if: `The machine that owns a frontier partition dies.`, then: `Another machine takes the partition and asks the URL table for due URLs of those hosts. The exact pause times are lost, so it waits one full pause before the first request to each host.` },
    { if: `A website answers very slowly or sends endless data.`, then: `The fetcher stops at 30 seconds or 10 MB. After several failures the host gets a pause of an hour, then a day. Other hosts are not affected, because no thread is blocked.` },
    { if: `A site puts us on its block list and returns 403 or 429.`, then: `Slow down for this host and respect <code>Retry-After</code>. Do not change the IP address to get around it. Tell a person if an important site blocks us.` },
    { if: `A bug in the parser loses all links for a day.`, then: `The raw pages are still stored. Fix the bug and put the pages of that day in the parse queue again. This is the main reason to store first and parse later.` },
    { if: `A trap produces ten million new URLs on one host.`, then: `The host's budget stops it. Its URLs fill rows in the table, but they cannot push out other hosts, because each host has its own queue.` }
  ],
  mistakes: [
    { m: `Drawing one big queue of URLs.`, fix: `Links come in groups from the same site. Without a queue per host you will flood some server.` },
    { m: `Saying that the Bloom filter tells you whether a URL was seen.`, fix: `It can only be sure about "new". "Seen" may be wrong, so decide what that mistake costs you.` },
    { m: `Treating a robots.txt that returns a 500 error as "no rules".`, fix: `The standard says the opposite: assume that everything is forbidden until the file can be read.` },
    { m: `Detecting copies with a normal hash only.`, fix: `One changed date gives a new hash. Use a fingerprint that stays close when the text is close.` },
    { m: `Thinking the crawl ends.`, fix: `Pages change and disappear. Return visits are normal work, so store the next visit time from the start.` },
    { m: `Using one thread for each download.`, fix: `A download is mostly waiting. Non-blocking code keeps thousands open on one machine.` }
  ],
  lld: {
    zoom: `We open the <b>URL frontier</b> box, one partition of it. Fetchers, parsers and the Bloom filter are simple by comparison: each handles one item and forgets it. The frontier is where many threads meet one rule, "never two requests to one host at once, and a pause between them", together with lent URLs that may never come back, sites that say "slow down", and endless sites that must be cut off. Robots rules and DNS stay in the fetcher, and the URL table stays outside: the frontier only holds the next few hours of work.`,
    flow: [
      `The visit scheduler calls <code>Frontier.add(url, host)</code>. The frontier finds or creates the <code>HostQueue</code> for that host, checks the host's page budget, and appends the URL. If the host was IDLE, it goes into the <code>ready</code> delay queue with the time it may next be visited.`,
      `A fetcher thread calls <code>Frontier.next()</code>. <code>DelayQueue.take()</code> blocks until some host's pause is over and hands that host to exactly one thread.`,
      `Under that host's lock, the frontier takes the first URL, marks the host FETCHING and creates a <code>UrlLease</code> that expires in 2 minutes. The lease also goes into a second delay queue, <code>leases</code>. The host is now in neither queue, so no other thread can reach it.`,
      `The fetcher downloads the page and calls <code>done(lease, outcome)</code>. If the lease is still the host's current one, <code>Pacing.pauseAfter</code> picks the pause: twice the download time, at least 5 seconds, or what <code>Retry-After</code> asked for, or longer after failures.`,
      `<code>release</code> stores the next allowed time and puts the host back into <code>ready</code>, or marks it IDLE if its queue is empty. The time is kept even while IDLE, so a new URL cannot skip the pause.`,
      `If a fetcher crashes, nobody calls <code>done</code>. The <code>expireLeases</code> thread takes the lease from its queue after 2 minutes, sees it is still current, puts the URL back at the front, and releases the host with a failure pause.`
    ],
    classes: [
      { n: 'Frontier', kind: 'class', role: `The to-do list of one partition. It hands out URLs only for hosts whose pause is over, and takes them back when a fetcher disappears.`, has: ['ConcurrentHashMap<String, HostQueue> hosts', 'DelayQueue<HostQueue> ready', 'DelayQueue<UrlLease> leases', 'Pacing pacing', 'int pagesPerHost'], does: ['void add(String url, String host)', 'UrlLease next()', 'void done(UrlLease lease, FetchOutcome outcome)', 'void expireLeases()'] },
      { n: 'HostQueue', kind: 'class', is: 'Delayed', role: `Everything about one host: its URLs in order, its state, when it may be visited again, the URL that is lent out, and how many pages and failures it had. Its own lock guards all of it.`, has: ['String host', 'ArrayDeque<String> urls', 'HostState state', 'long readyAtNanos', 'UrlLease current', 'int fetched, failures'], does: ['long getDelay(TimeUnit unit)', 'int compareTo(Delayed other)'] },
      { n: 'HostState', kind: 'enum', role: `Where a host is right now. Exactly one of: nothing to do, waiting in the ready queue, or lent to a fetcher.`, has: ['IDLE', 'WAITING', 'FETCHING'] },
      { n: 'UrlLease', kind: 'record', is: 'Delayed', role: `"You may fetch this URL; bring an answer within 2 minutes." Compared by identity, so a late answer to an old lease is recognised and ignored.`, has: ['String url', 'HostQueue host', 'long expiresAtNanos'], does: ['long getDelay(TimeUnit unit)', 'int compareTo(Delayed other)'] },
      { n: 'FetchOutcome', kind: 'record', role: `What happened: the status code, how long it took, and the <code>Retry-After</code> the site asked for, if any.`, has: ['int status', 'long tookMillis', 'long retryAfterMillis'], does: ['boolean ok()', 'static FetchOutcome TIMEOUT'] },
      { n: 'Pacing', kind: 'interface', role: `"How long must this host rest now?" Kept apart so the politeness rule can be changed or made stricter for one site without touching the queues.`, does: ['Duration pauseAfter(FetchOutcome outcome, int failures)'] },
      { n: 'PolitePacing', kind: 'class', is: 'Pacing', role: `The rule from the page: twice the download time but at least 5 seconds, obey <code>Retry-After</code>, and double the pause after each failure, up to one day.`, does: ['Duration pauseAfter(FetchOutcome outcome, int failures)'] }
    ],
    patterns: [
      { p: '[[state-machines|State machine]]', where: 'HostState in HostQueue', why: `The politeness rule is really "a host is in exactly one place". Naming the three states, and changing them only under the host's lock, makes double scheduling impossible rather than unlikely.` },
      { p: '[[behavioural-patterns|Strategy]]', where: 'Pacing, with PolitePacing', why: `The asks section suggests a faster rate for large sites that answer quickly. That is a second <code>Pacing</code>, chosen per host, and the frontier does not change.` },
      { p: 'Lease with lazy expiry', where: 'UrlLease in the leases DelayQueue', why: `A URL is lent, not given, so a crashed fetcher cannot lose it. Expired entries are not removed from the queue when <code>done</code> arrives; the expiry thread just ignores leases that are no longer current, which keeps both paths short.` }
    ],
    code: { lang: 'Java 21', src: `public final class Frontier {
  private static final long LEASE_NANOS = Duration.ofMinutes(2).toNanos();
  private final ConcurrentHashMap<String, HostQueue> hosts = new ConcurrentHashMap<>();
  private final DelayQueue<HostQueue> ready = new DelayQueue<>();   // hosts by next allowed time
  private final DelayQueue<UrlLease> leases = new DelayQueue<>();   // lent URLs by expiry
  private final Pacing pacing;
  private final int pagesPerHost;                                   // budget: stops traps

  public Frontier(Pacing pacing, int pagesPerHost) { this.pacing = pacing; this.pagesPerHost = pagesPerHost; }

  public void add(String url, String host) {
    HostQueue h = hosts.computeIfAbsent(host, HostQueue::new);
    synchronized (h) {
      if (h.fetched + h.urls.size() >= pagesPerHost) return;      // the calendar that never ends
      h.urls.addLast(url);
      if (h.state == HostState.IDLE) {                             // keeps its old readyAt: no skipping the pause
        h.state = HostState.WAITING;
        ready.put(h);
      }
    }
  }

  public UrlLease next() throws InterruptedException {
    while (true) {
      HostQueue h = ready.take();                    // blocks until some host's pause is over
      synchronized (h) {
        String url = h.urls.pollFirst();
        if (url == null) { h.state = HostState.IDLE; continue; }
        h.state = HostState.FETCHING;                // in no queue now: no other thread can get this host
        h.fetched++;
        h.current = new UrlLease(url, h, System.nanoTime() + LEASE_NANOS);
        leases.put(h.current);
        return h.current;
      }
    }
  }

  public void done(UrlLease lease, FetchOutcome outcome) {
    HostQueue h = lease.host();
    synchronized (h) {
      if (h.current != lease) return;                // too late: it expired and was handed out again
      h.current = null;
      h.failures = outcome.ok() ? 0 : h.failures + 1;
      release(h, System.nanoTime() + pacing.pauseAfter(outcome, h.failures).toNanos());
    }
  }

  public void expireLeases() throws InterruptedException {   // one background thread, for ever
    while (true) {
      UrlLease lease = leases.take();                // waits for the next lease whose 2 minutes are over
      HostQueue h = lease.host();
      synchronized (h) {
        if (h.current != lease) continue;            // done() arrived in time: stale entry
        h.current = null;
        h.urls.addFirst(lease.url());                // the fetcher vanished: try this URL again first
        h.fetched--;
        h.failures++;
        release(h, System.nanoTime() + pacing.pauseAfter(FetchOutcome.TIMEOUT, h.failures).toNanos());
      }
    }
  }

  private void release(HostQueue h, long readyAtNanos) {     // caller holds h's lock
    h.readyAtNanos = readyAtNanos;                   // changed only while h is in no queue
    if (h.urls.isEmpty()) { h.state = HostState.IDLE; return; }
    h.state = HostState.WAITING;
    ready.put(h);
  }
}

final class HostQueue implements Delayed {
  final String host;
  final ArrayDeque<String> urls = new ArrayDeque<>();        // all fields below: guarded by "this"
  HostState state = HostState.IDLE;
  long readyAtNanos;                                         // 0: a new host may start at once
  UrlLease current;
  int fetched, failures;

  HostQueue(String host) { this.host = host; }
  @Override public long getDelay(TimeUnit unit) { return unit.convert(readyAtNanos - System.nanoTime(), TimeUnit.NANOSECONDS); }
  @Override public int compareTo(Delayed o) { return Long.compare(getDelay(TimeUnit.NANOSECONDS), o.getDelay(TimeUnit.NANOSECONDS)); }
}

public final class PolitePacing implements Pacing {
  private static final Duration MIN = Duration.ofSeconds(5), MAX = Duration.ofDays(1);

  @Override public Duration pauseAfter(FetchOutcome o, int failures) {
    if (o.retryAfterMillis() > 0) return clamp(Duration.ofMillis(o.retryAfterMillis()));   // the site told us
    if (failures == 0) return clamp(Duration.ofMillis(2 * o.tookMillis()));                // slow site: longer pause
    return clamp(MIN.multipliedBy(1L << Math.min(failures, 20)));                         // 10 s, 20 s, 40 s ...
  }
  private static Duration clamp(Duration d) { return d.compareTo(MIN) < 0 ? MIN : d.compareTo(MAX) > 0 ? MAX : d; }
}` },
    conc: `<p>Hundreds of fetcher threads call <code>next()</code> and <code>done()</code> at once. There is no global lock. <code>DelayQueue</code> is thread-safe and gives each ready host to exactly one taker. After that, every change to a host happens inside <code>synchronized (h)</code>, so the lock is per host and two threads only wait for each other when they touch the same site, which politeness makes rare anyway.</p><p>One subtle rule: a <code>DelayQueue</code> is a heap sorted by <code>getDelay</code>, so a host's <code>readyAtNanos</code> must never change while the host is inside it. The code only changes it in <code>release</code>, when the host is in no queue. Writing it before <code>ready.put</code> also makes it visible to the thread that takes the host later.</p><p>Across machines there is nothing to lock: a hash of the host picks one partition, and only that partition's frontier ever lends URLs of that host.</p>`,
    extend: `<p>The JavaScript twist makes one page load several requests to the same host. Those requests go through the same <code>HostQueue</code>, so the rule still holds; the renderer simply holds the lease longer, which may need a longer lease time for rendered hosts. A faster rate for large sites that answer quickly is a new <code>Pacing</code>, chosen per host. Both are the Open/Closed idea from [[solid]].</p><p>Priority inside a host (home page before page 900) would change <code>ArrayDeque</code> to a <code>PriorityQueue</code>, inside <code>HostQueue</code> only.</p><p>We did not save the frontier to disk on every change. It can be rebuilt from the URL table, so losing it costs one extra pause per host, which the failures section already accepts.</p>`,
    test: `<p>Use <code>Pacing</code> fakes with tiny pauses so tests run in milliseconds. One behaviour each: two URLs of one host are never lent at the same time (the second <code>next()</code> blocks until <code>done</code>); URLs of two different hosts are lent at once; a new URL for an IDLE host still waits for the old pause; a late <code>done</code> for an expired lease changes nothing; an expired lease puts its URL back at the front; the page budget drops URL number 101 when the budget is 100.</p><p>For <code>PolitePacing</code>: a 3-second download gives 6 seconds, a 1-second one gives 5, <code>Retry-After: 120</code> gives 120, and 30 failures give one day. A stress test runs 200 threads over 50 hosts and records start and end times per host, asserting that no two requests to one host overlap.</p>`
  },
  twists: [
    { q: `Now all 10 billion pages must be fetched every day, not every 30 days.`, a: `Go back to <b>Size</b>. That is about 116,000 pages a second, roughly 90 Gbit/s, and nearly 600,000 hosts in progress at once. Bandwidth and fetchers can grow. Politeness cannot: at one page every 5 seconds, a host gives us at most about 17,000 pages a day, so any larger site can never be fetched daily without its permission. So go back to <b>Ask</b> too: does every page really need a daily visit? Usually the honest answer is a smarter schedule. Use sitemaps, ask with <code>If-Modified-Since</code> so unchanged pages cost a tiny answer, and visit pages by how often they change. The frontier, splitting by host and the Bloom filter stay the same.` },
    { q: `Now every page must be run in a real browser, because most sites build their content with JavaScript.`, a: `Go back to <b>Ask</b>, where we said "only a short list of sites". Rendering costs many times more processor time per page than a plain download, so a large rendering farm becomes the biggest cost. It replaces simple fetchers for most pages. Politeness gets harder: one page now loads scripts, styles and API calls, often from the same host, so each of those requests must count against the host's pause. Cache shared scripts and fonts, and block images and media, which we never wanted. The decision "Where does reading the links happen?" still holds: the browser stores the finished HTML, and parsers read it after the queue. The frontier and the URL table stay the same.` },
    { q: `Now the pages are used for AI training, and a site owner can opt out at any time, also for pages we already have.`, a: `Go back to <b>Scope</b>. Until now robots.txt was checked once, before fetching. Now a "no" can arrive weeks later, so the page store must be able to forget. A new part appears: an opt-out table by host, checked by the fetcher and also by anyone who reads the page store. A deletion job removes stored pages of hosts that opted out. Our key is host, then URL hash, then date, so pages of one host lie together and are cheap to delete. Copies of those pages already inside the training data are a harder problem, which the lawyers must settle. The frontier, the pause per host and the fingerprints stay the same.` }
  ],
  pitch: `We need about 4,000 pages a second, but only one request every five seconds to any one site, so we must work on about 19,000 sites at once. The centre of the design is the frontier: one queue per host, and a heap that says which host may be visited next. A hash of the host name picks the machine that owns it, so the pause, the robots rules and the IP address are in one place. Fetchers store the raw page first and put a message in a queue. Parsers read the page, skip it if a fingerprint shows that we have nearly the same text, and pull out the links. A Bloom filter drops links we have seen, and the new ones go into the URL table with a visit time. A scheduler refills the frontier from that table, for new pages and return visits. Budgets per host protect us from endless sites.`,
  asks: [
    { q: `What happens when a very large site has 100 million pages?`, a: `At one page every five seconds we get about 17,000 a day, so we would never finish it. I would raise the rate for large sites that answer quickly, use their sitemap to pick the pages that changed, and for the biggest ones ask for a data feed.` },
    { q: `How do you choose which page comes first?`, a: `By a priority with a few inputs: how many other sites link to it, how important its host is, and how often it changed before. I would start with these simple signals. Later the search team can send back a real quality score.` },
    { q: `Where is the bottleneck?`, a: `Usually not bandwidth. It is the number of different hosts ready at any moment. If the frontier has many URLs but few hosts, we sit and wait. So I would watch the number of ready hosts more closely than the queue length.` },
    { q: `How many fetcher machines do you need?`, a: `We need about 7,700 open connections and 3 gigabits a second. Three machines could do that on paper. I would run perhaps ten, so that losing one does not matter and there is room for peaks and encryption work.` },
    { q: `How do you handle pages that need JavaScript?`, a: `I would send them to a separate, small group of real browsers. It costs many times more per page. So I would do it only for important hosts where the plain HTML has nearly no text.` },
    { q: `Is a page ever fetched twice?`, a: `Yes, after a crash, and I accept that. To prevent it fully I would need a transaction around a call to a stranger's server, which is not possible. Storing is [[idempotency|safe to repeat]], so the only cost is one extra request.` },
    { q: `How do you know it is healthy?`, a: `I would graph pages per second, errors by type, ready hosts, the age of the oldest message in the parse queue and the share of copies. A sudden rise in copies means a trap. A rise in 429 answers means that we are not polite enough.` }
  ],
  quiz: [
    { q: `You need 4,000 pages a second and may ask each host once every 5 seconds. What follows?`, o: ['You need 4,000 machines, one for each page', 'About 20,000 hosts must be in progress', 'You must shorten the pause to one second', 'You need a network that is 20 times faster'], a: 1, why: `Each host gives 0.2 pages a second. 4,000 divided by 0.2 is 20,000 hosts.` },
    { q: `robots.txt answers with status 503. What may you crawl?`, o: ['Everything, since there are no rules', 'Only the home page', 'Nothing until the file can be read', 'Whatever the last visitor crawled'], a: 2, why: `With a server error the rules are unknown. RFC 9309 says to assume a full ban. A 404 is different: then there are no rules.` },
    { q: `The Bloom filter says "probably seen" for a URL that is in fact new. What is the result?`, o: ['We skip a page we never fetched', 'We fetch the same page twice', 'The filter notices and repairs itself later', 'The crawler stops until it is checked'], a: 0, why: `Wrong answers go only in this direction. The filter never calls a known URL new, so it does not cause double work.` },
    { q: `Why are URLs assigned to machines by host?`, o: ['It spreads the load most evenly over the machines', 'It makes the stored URLs shorter', 'It avoids the need for a database', 'One owner can obey the pause alone'], a: 3, why: `If ten machines shared a host, they would need a common lock before each request. With one owner a local clock is enough.` },
    { q: `Two pages differ only in the date at the top. How do you notice that they are copies?`, o: ['Compare their SHA-256 hashes bit by bit', 'Compare their URLs after cleaning them', 'Compare their simhashes', 'Compare their sizes and titles'], a: 2, why: `Simhash changes little when the text changes little. SHA-256 is built to change completely.` },
    { q: `A calendar page always links to the next month. What protects the crawler?`, o: ['A limit on pages per host', 'The Bloom filter of known URLs', 'A larger queue for this host', 'Shorter pauses between the requests'], a: 0, why: `Each month has a new URL, so a "seen before" check never triggers. Only a budget ends it.` }
  ],
  recap: [`When a rule is about one thing (a host), give that thing one owner. Then you do not need a shared lock.`, `Being fast in total and slow for each target is possible if you work on many targets at once.`, `Put a small approximate check in front of a large exact store, and know which way it can be wrong.`, `Store raw input first and process it later. Then a bug can be repaired by running again.`, `Keep the long-term truth in a database and treat queues as something you can rebuild.`, `Anything from outside can be endless, slow or hostile. Put a limit on time, size and count.`],
  sources: [
    { t: 'RFC 9309: Robots Exclusion Protocol', u: 'https://datatracker.ietf.org/doc/html/rfc9309' },
    { t: 'Google paper: Detecting Near-Duplicates for Web Crawling', u: 'https://research.google/pubs/detecting-near-duplicates-for-web-crawling/' },
    { t: 'Stanford CS276 slides: Crawling and the URL frontier', u: 'https://web.stanford.edu/class/cs276/19handouts/lecture18-crawling-1per.pdf' },
    { t: 'Hello Interview: Design a web crawler', u: 'https://www.hellointerview.com/learn/system-design/problem-breakdowns/web-crawler' }
  ]
});
