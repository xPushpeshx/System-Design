SD.q({
  id: 'fleet-coordination',
  story: `A city wants to photograph every street once. Ten thousand volunteers sign up, get a badge, and are given a simple rule: "look at the street name, do the sum on your card, and if the result is your number, the street is yours". Nobody has to phone the office for each street, and no street is done twice. If the city says stop, everyone stops. And a volunteer who has not heard from the office for a few minutes stops as well, just in case.`,
  core: `Some companies ask this as "design a distributed botnet". Say this first: <b>a real botnet uses other people's machines without their consent. That is a crime, and you will not design one.</b> Then offer the honest version of the same problem: coordinate 10,000 machines that your organisation owns, or whose owners enrolled them. A good interviewer is glad to hear it, because noticing this is part of the job.<br><br>The technical core is interesting: how do 10,000 machines share a job so that each piece is done once, while they talk as little as possible, and how do we keep control of such a powerful tool?`,
  clarify: [
    { q: `Whose machines are these?`, a: `Ours, or machines whose owners enrolled them, can see what runs, and can leave at any time.`, why: `This must be the first question. If the answer were "other people's, and they do not know", the conversation ends here. It also gives us a real way to identify each machine.` },
    { q: `What is the job?`, a: `Fetch 10 billion public web pages once within a month, for a search index.`, why: `About 3,900 pages a second in total, which is only one page every 2 or 3 seconds for each machine. So the machines are nearly idle. Coordination is the problem, and not power.` },
    { q: `Must each page be fetched exactly once?`, a: `Once in normal running. After a machine fails, repeating a few minutes of its work is fine.`, why: `"Exactly once" across failures would need a central record for each page. Accepting a little repetition removes nearly all of the talking. See [[delivery-semantics]].` },
    { q: `Which rules do the websites set?`, a: `We obey robots.txt, say clearly who we are, and ask one site at most once per second in total.`, why: `The limit is per <b>site</b>, over the complete fleet. That is easiest if one machine is responsible for the whole site.` },
    { q: `How often do machines come and go?`, a: `About 2% leave or fail each day, and others take their place.`, why: `That is 200 machines a day. The way we split the work must survive this without moving everything around.` },
    { q: `How fast must we be able to stop everything?`, a: `Within 3 minutes, even for machines that we cannot reach.`, why: `10,000 machines with one mistake can hurt a website. So a machine must stop <b>by itself</b> when it no longer hears from us.` }
  ],
  fr: [`Enrol a machine with the consent of its owner, and give it an identity.`, `Split the sites over the machines, and split again when machines come and go.`, `Fetch each page once, and respect robots.txt and the limit of each site.`, `Pass newly found links to the machine that is responsible for them.`, `Give out signed jobs and updates in stages.`, `Stop one machine, one site or the whole fleet quickly.`],
  out: [`Anything on machines whose owner has not agreed`, `Pages behind a login, or pages that a site does not want crawled`, `Building the search index itself (see [[q:search-engine|search engine]])`, `The details of reading HTML (see [[q:web-crawler|web crawler]])`],
  nfr: [
    { k: 'Little talking', v: 'Under 1 KB per second for each machine, besides the pages', why: 'This is the condition that interviewers add: communication is expensive. It rules out asking a centre about each link.' },
    { k: 'Stop time', v: 'All fetching ends within 3 minutes', why: 'It is the upper limit for the damage of any mistake.' },
    { k: 'Politeness', v: 'At most 1 request per second to a site from the complete fleet', why: 'Ten thousand polite machines together can still be an attack. The limit must hold for the sum.' },
    { k: 'Trust', v: 'A machine runs only jobs that carry a valid signature', why: 'If our server is broken into, the thief must not receive 10,000 machines as a gift.' }
  ],
  est: {
    inputs: [
      { k: 'pages', l: 'Pages to fetch', v: 1e10, min: 1e6, max: 1e11 },
      { k: 'm', l: 'Machines', v: 10000, min: 10, max: 100000 },
      { k: 'days', l: 'Days for one round', v: 30, min: 1, max: 365 },
      { k: 'links', l: 'Links found on a page', v: 50, min: 1, max: 500 },
      { k: 'out', l: 'Links that lead to another site', v: 20, min: 1, max: 100, u: '%' },
      { k: 'churn', l: 'Machines that leave per day', v: 2, min: 0.1, max: 50, u: '%' }
    ],
    rows: [
      { l: 'Pages per second, complete fleet', f: v => v.pages / v.days / 86400, n: 'One strong data centre could do this with a few dozen servers. The fleet is wide, not busy.' },
      { l: 'Seconds between two pages on one machine', f: v => v.m * v.days * 86400 / v.pages, u: 's', n: 'A machine is waiting most of the time.' },
      { l: 'Questions per second if we ask a centre about every link', f: v => v.pages / v.days / 86400 * v.links, n: '"Has anybody seen this link?" This is the naive design.' },
      { l: 'Links per second that must reach another machine', f: v => v.pages / v.days / 86400 * v.links * v.out / 100, n: 'Links inside a site stay where they are, because the same machine owns the site.' },
      { l: 'Bytes per second sent by one machine for this', f: v => v.pages / v.days / 86400 * v.links * v.out / 100 * 100 / v.m, u: 'B', n: 'With 100 bytes per link, before compression and before removing repeats.' },
      { l: 'Requests per second to the control service', f: v => v.m / 60, n: 'Each machine asks once a minute: "am I still allowed, and who else is here?"' },
      { l: 'Machines that leave per day', f: v => v.m * v.churn / 100, n: 'Leaving is a normal event. The design has to treat it like one.' }
    ],
    so: `Asking a central server about each link would mean about 193,000 questions a second. If one machine owns a complete site, only about 39,000 links a second have to move, which is <b>under 400 bytes a second for each machine</b>. The control service gets about 170 small requests a second. So the idea that wins is a rule that each machine can calculate by itself.`
  },
  api: [
    { sig: `POST /v1/enrol\n{ "token": "one-time, given by an administrator", "csr": "public key of this machine" }\n-> 201 { "machineId": "m-0412", "certificate": "valid for 24 hours" }`, d: `The machine makes its own key pair, and the private key never leaves it. The token works once and expires after an hour.` },
    { sig: `GET /v1/fleet?have=881            (mutual TLS, once a minute)\n-> 200 { "version": 882, "issuedAt": "...", "stop": false, "job": "crawl-31",\n         "added": ["m-9001"], "removed": ["m-0077"], "signature": "..." }`, d: `The heartbeat and the permission in one. Only the differences are sent. A machine that has had no fresh answer for 3 minutes stops fetching.` },
    { sig: `GET /v1/jobs/crawl-31             (signed document)\n{ "type": "fetch-public-pages", "version": 31, "expires": "2026-12-31",\n  "seeds": "...", "maxPerSitePerSecond": 1, "userAgent": "ExampleBot (+https://...)",\n  "signatures": ["key-A", "key-B"] }`, d: `A job is <b>data</b> for a known job type. There is no field for a command to run, on purpose. Two signatures are required.` },
    { sig: `POST /v1/fleet/stop\n{ "scope": "site:example.org", "reason": "owner complained", "by": "maria" }\n-> 202`, d: `Scope can be one site, one machine, one job, or everything. Stopping needs one person. Starting again needs two.` }
  ],
  data: [
    { t: 'machines', store: 'PostgreSQL at the control service', cols: [['machine_id', 'uuid, primary key'], ['owner', 'text', 'Who agreed, and when'], ['cert_serial', 'text'], ['ring', 'test, early, all', 'Which update wave'], ['last_seen', 'timestamp'], ['state', 'active, paused, revoked']], why: `The list of who belongs to us. 10,000 rows. The owner column is as important as the key, because it documents the permission.` },
    { t: 'mailbox', store: 'Cassandra or DynamoDB', cols: [['bucket', 'int, partition key', '0 to 99,999'], ['batch_id', 'time-ordered id'], ['links', 'compressed list']], why: `Sites are grouped in 100,000 buckets, about 10 for each machine. Found links are put into the bucket of their site. The owner fetches its buckets once a minute, so two machines never have to be online at the same time, and never have to accept a connection from each other.` },
    { t: 'progress', store: 'Same store, by bucket', cols: [['bucket', 'int, partition key'], ['owner, epoch', 'text, bigint', 'Claimed with a conditional write. An older epoch may not write'], ['file', 'text', 'Where the list of finished pages is stored'], ['saved_at', 'timestamp', 'Every 10 minutes']], why: `The handover note for the next owner. Without it, a lost machine would mean starting its sites again.` },
    { t: 'seen pages', store: 'Memory and local disk of the owner', cols: [['url_hash', '8 bytes'], ['fetched_at', 'timestamp']], why: `About one million pages for each machine. As 8-byte hashes that is 8 MB, so it simply fits into memory. No shared list is needed.` }
  ],
  evolve: [
    { n: 'One list in the middle', how: `A central database holds all URLs. Each machine asks for the next one and reports when it is done.`, breaks: `Correct and easy to understand. But every link that is found must be checked there, about 193,000 times a second, and nobody works when it is down.` },
    { n: 'Split by machine number', how: `No list. Machine number <code>hash(site) % 10000</code> owns the site. Each machine can calculate it.`, breaks: `No questions any more. But 200 machines leave each day. With 9,999 machines, nearly every result of the division changes, and almost all sites move to new owners who know nothing about them.` },
    { n: 'Consistent hashing', how: `Place the machines on a circle, and give each bucket to the next machine on it. When one leaves, only its own buckets move. Owners save their progress for the next one.`, breaks: `The work goes on by itself, and that is now the danger. If the job has a mistake, 10,000 machines repeat it, and some of them do not hear us.` },
    { n: 'Permission that runs out', how: `A small control service gives out a signed list of machines each minute. Without a fresh list, a machine stops after 3 minutes. Jobs are signed by two people and grow in stages.`, breaks: `Good for one job and one organisation. For many jobs with different priorities, add a real scheduler (see [[q:job-scheduler|job scheduler]]).` }
  ],
  diagram: {
    nodes: [
      { id: 'ops', l: 'Operators\n(two people)', kind: 'client', c: 0, r: 0, d: `One person proposes a job, and another one approves it. Each of them can press stop alone.`, x: `No new jobs. The running one ends on its expiry date.` },
      { id: 'ctl', l: 'Control service', kind: 'service', c: 1, r: 0, d: `Publishes the signed list of machines, the current job and the stop flag. It does not hand out pages. Runs in several places, because everyone needs it.`, x: `After 3 minutes, the whole fleet stops fetching. We chose this: a crawl can wait, and a fleet without an owner must not run.` },
      { id: 'kms', l: 'Signing keys\nin hardware', kind: 'external', c: 1, r: 1, d: `Signs jobs and updates. The keys cannot be copied out, and they are not on the control service.`, x: `Nothing new can be signed. Signed jobs go on until they expire.` },
      { id: 'ca', l: 'Enrolment and\ncertificates', kind: 'service', c: 1, r: 2, d: `Checks the one-time token and gives each machine a certificate for 24 hours. Machines renew it themselves.`, x: `No new machines. The others have several hours until their certificate ends, because they renew early.` },
      { id: 'a', l: 'Machine A', kind: 'worker', c: 2, r: 1, d: `One of 10,000. It calculates which sites are its own, fetches their pages slowly, and remembers what it has fetched.`, x: `After 5 minutes it is off the list. The next machine on the circle takes its buckets and reads the last saved progress.` },
      { id: 'prog', l: 'Mailboxes and\nprogress', kind: 'db', c: 2, r: 2, d: `A shared store with one mailbox per bucket for new links, and one progress note. Machines only talk through it.`, x: `Machines continue with the links they have, and keep new ones on their disk. They stop after an hour without saving.` },
      { id: 'b', l: 'Machine B', kind: 'worker', c: 2, r: 3, d: `Exactly like machine A, with other sites. It picks up the links that A has found for it.`, x: `The same as for A. No machine is special.` },
      { id: 'web', l: 'Public websites', kind: 'external', c: 3, r: 1, d: `Belong to other people. They tell us in robots.txt what we may fetch, and we ask slowly.`, x: `If a site is slow or returns errors, we slow down first and then pause it for hours. We may be the cause.` },
      { id: 'store', l: 'Page store', kind: 'blob', c: 3, r: 2, d: `Object storage for the fetched pages, written in large files.`, x: `Machines keep pages on their disk for a while, and then pause.` },
      { id: 'watch', l: 'Limits watch', kind: 'service', c: 2, r: 0, d: `Adds up the reports of all machines: requests per site, errors, total traffic. It sets the stop flag when a limit is passed.`, x: `The limits inside each machine still hold. Raise an alert, and start no new stage without it.` }
    ],
    edges: [['ops', 'ctl', 'approve, stop'], ['ctl', 'kms', 'sign'], ['a', 'ctl', 'every minute'], ['a', 'ca', 'renew'], ['a', 'web', 'GET, slowly'], ['a', 'prog', 'links, notes', 1], ['b', 'prog', 'my mailbox', 1], ['a', 'store', 'pages', 1], ['b', 'store', 'pages', 1], ['a', 'watch', 'counts', 1], ['watch', 'ctl', 'stop!']],
    flows: [
      { n: 'A machine joins', steps: [['a', 'ca', 'An administrator has installed the agent with a one-time token. The machine makes a key and sends the public half.'], ['a', 'ca', 'It gets a certificate with its name, valid for 24 hours.'], ['a', 'ctl', 'It connects with this certificate. Both sides prove who they are.'], ['ctl', 'a', 'It gets the signed list with 10,000 names, and the job with two signatures. It checks all of them before doing anything.'], ['a', 'prog', 'It calculates its buckets, waits 3 minutes so that the old owners have surely let go, claims them in the shared store, and reads their progress notes.']] },
      { n: 'Fetch a site, pass a link on', steps: [['a', 'web', 'Machine A owns example.org. It reads robots.txt first and keeps the answer for at most a day.'], ['a', 'web', 'It fetches one page, and waits at least one second before the next one.'], ['a', 'store', 'The page goes to object storage, together with others.'], ['a', 'prog', 'Forty links stay inside example.org, so A keeps them. Ten lead to other sites, and are put into the mailboxes of their buckets.'], ['prog', 'b', 'Within a minute, machine B finds one of them in its mailbox. It has seen this page before, so it drops it.']] },
      { n: 'Stop everything', steps: [['a', 'watch', 'Reports show that one site is getting far more requests than allowed.'], ['watch', 'ctl', 'The limit is passed. The stop flag is set for this site, and a person is told.'], ['a', 'ctl', 'Within a minute, all machines ask for the list and see the flag.'], ['a', 'web', 'They stop fetching from that site. A machine that cannot reach us stops too, because its permission is older than 3 minutes.']] }
    ]
  },
  deep: [
    { t: 'A coordinator, or a rule that everybody can calculate', h: `<p>A coordinator that hands out work is easy to reason about. It knows everything, can balance the load, and can repair mistakes. But it must be asked all the time.</p><p>The other way is a <b>rule</b>. If each machine has the same list of machines and the same hash function, then each one can calculate who owns <code>example.org</code>, and all get the same answer without a single message. Researchers showed this for crawling in the UbiCrawler project: the machines use consistent hashing and need no central decision.</p><p>Why [[consistent-hashing|consistent hashing]] and not <code>hash % n</code>? When one of 10,000 machines leaves, the division changes nearly every answer. On the circle, only the buckets of the missing machine move, about 1 in 10,000.</p><p>Why own a <b>site</b> and not a page? Most links stay inside a site, so they need no message. Robots.txt is read once. And the limit of one request per second is a simple local timer. If 50 machines shared a site, they would have to agree all the time.</p><p>The price is balance. With about 10 buckets each, some machines have a third more work than others. They are nearly idle, so we accept it. One very large site is the harder case: split it by path over 4 machines, and give each of them a quarter of the allowed speed.</p>`, code: `// ring: sorted array of { point, machine }, built from the signed list\nfunction ownerOf(site, ring) {\n  const bucket = hash(site) % 100000;\n  const h = hash('bucket:' + bucket);\n  let lo = 0, hi = ring.length;               // first point >= h\n  while (lo < hi) {\n    const mid = (lo + hi) >> 1;\n    if (ring[mid].point < h) lo = mid + 1; else hi = mid;\n  }\n  return ring[lo % ring.length].machine;      // after the last, start again\n}` },
    { t: 'When machines come and go', h: `<p>The rule gives one answer only if everybody has the <b>same list</b>. But news needs time. For a minute, machine A may still use list 881, while B has 882. Both could think that they own a site, and together they would break its limit.</p><p>We solve it with waiting, which costs no messages:</p><ul><li>A list is valid for 3 minutes. A machine without a newer one stops fetching.</li><li>A machine that gets a <b>new</b> bucket waits 3 minutes before it starts.</li></ul><p>So the old owner has surely stopped or heard the news before the new one begins. This is a lease (see [[distributed-locks]]). It relies on both machines measuring three minutes about equally well, and that is safe to assume when they use a clock that only runs forward.</p><p>A machine that is silent for 5 minutes is removed from the list. Not earlier, because a reboot should not move anything.</p><p>Could we do without a centre here too? Yes, with [[heartbeats|gossip]]: each machine tells a few others what it knows, and the news reaches all in a handful of rounds. It is a fine answer if there is really no central place. But then nobody is in charge, and lists differ for longer. We <em>want</em> someone to be in charge. 170 requests a second is a small price for that.</p>` },
    { t: 'Fetching each page once, honestly', h: `<p>As long as a site has one owner, "once" is easy. The owner keeps a set of the pages it has seen. No other machine fetches from that site, so nobody needs to be asked.</p><p>People like to answer "Bloom filter" here. A [[probabilistic|Bloom filter]] saves memory, but it sometimes says "seen" about a page that is new, and then you <b>never</b> fetch that page. First do the sum: one million pages at 8 bytes are 8 MB. Use a normal set. With a hundred times more pages per machine, the filter starts to make sense.</p><p>Two more things make pages appear twice:</p><ul><li><b>Different addresses for one page.</b> <code>/a?x=1&amp;y=2</code> and <code>/a?y=2&amp;x=1</code>. Bring every address into one standard form before you hash it. Compare the content as well.</li><li><b>A failed machine.</b> The next owner reads the last progress note, which is up to 10 minutes old. It may fetch about 230 pages again, at one page every 2 to 3 seconds. Saving more often would reduce this, and cost more talking. For a crawl, 10 minutes is fine.</li></ul><p>So the honest promise is: once in normal running, and a few hundred repeated pages after a failure. Say it like that. Nobody who promises "exactly once" here has thought about the failure.</p>` },
    { t: 'Who may give orders: identity and signatures', h: `<p>This is how every software agent in a company should work: monitoring, backup, device management. Such an agent sits on every machine, so it is a tempting target.</p><p><b>The machine proves who it is.</b> It is enrolled once, with the agreement of its owner, and gets a certificate that ends after 24 hours. With mutual TLS, both sides check each other. To remove a machine, we simply do not renew. SPIFFE is an open standard for such short identities.</p><p><b>The order proves where it comes from.</b> The connection is not enough, because the server itself may be broken into. So each job and each update carries a signature that was made somewhere else, with a key in special hardware, and after two people agreed. The agent checks five things: both signatures, the expiry date, that the version is <b>higher</b> than the last one, that the job type is known, and that it is addressed to this fleet.</p><p>Why the version? Otherwise a thief could send you an old, correctly signed update that has a known hole. The Update Framework (TUF) describes this and many similar traps, and it is better to use it than to invent your own.</p><p><b>The agent can do little.</b> It knows "fetch public pages", and has no "run this command". It runs as a user without rights, and its owner can see it, pause it and remove it.</p>`, code: `function accept(job, me) {\n  if (countValid(job.signatures, me.trustedKeys) < 2) return 'not signed by two';\n  if (Date.parse(job.expires) < Date.now())           return 'expired';\n  if (job.version < me.lastVersion)                   return 'older than known';\n  if (!['fetch-public-pages'].includes(job.type))     return 'unknown type';\n  if (job.maxPerSitePerSecond > 1)                    return 'over built-in limit';\n  me.lastVersion = job.version;\n  return 'ok';\n}` },
    { t: 'Kill switch, stages and blast radius', h: `<p>Ask of every powerful system: "what is the worst thing it can do in ten minutes, and who can stop it?"</p><ul><li><b>A permission that runs out.</b> A stop command must reach the machine, and some machines will not hear it. So turn it around. Fetching is allowed only while a fresh, signed permission exists. Silence means stop. Our own outage therefore stops the fleet, and for a crawl that is the right choice.</li><li><b>Built-in limits.</b> The limit per site is in the program as well as in the job. A wrong job cannot raise it.</li><li><b>Stages.</b> A new job or version goes to 10 test machines, then 1%, 10% and all. Between the stages, the limits watch must say "fine" for some hours. See [[deployment]].</li><li><b>Small cells.</b> Split the fleet into groups with their own settings. A wrong setting should reach one group.</li><li><b>A name and an address.</b> Each request carries our real name and a page with a contact. A site owner who is unhappy can write to us, and one person can exclude the site at once.</li></ul><p>And practise it. Press stop once a month in the middle of the day, and measure how long the last machine needs. A kill switch that was never used is a wish.</p>` },
    { t: 'How defenders find and dismantle real botnets', h: `<p>It is useful to know the other side, at least in outline, because you may have to protect systems from it.</p><p><b>Finding it.</b> One infected computer looks almost normal. A thousand of them behave <em>alike</em>, and that is what defenders look for: many machines that contact the same strange address, or wake up together. Network providers, security companies and national response teams share such observations. Within your own company, the same idea works with your own [[observability|metrics and logs]]: a server that suddenly talks to an address that no other server knows deserves a look.</p><p><b>Taking it apart.</b> This is done by the police and courts together with companies, and not by a developer alone. With a court order, they seize the servers and the domain names from which the orders come. The names are then pointed to a server of the defenders, called a <b>sinkhole</b>. The infected machines now report to the good side, which learns who is affected and can have the owners warned. Arrests and cleaning of the machines follow. The Shadowserver Foundation publishes reports about such operations.</p><p><b>What we learn for our fleet.</b> Be the opposite in everything: consent, a visible name, known addresses, a short permission, and an owner who answers the phone. If a security team asks what this traffic is, they should have the answer in five minutes.</p>` }
  ],
  decisions: [
    { q: `How is the work divided?`, options: [{ n: 'A central queue of pages', good: 'Perfect balance. One view of everything.', bad: 'Asked about 193,000 times a second. All stop when it stops.' }, { n: 'Consistent hashing by site', good: 'No questions. Limits per site are local.', bad: 'Uneven work. Very large sites need special care.' }], pick: 1, why: `The condition was to talk as little as possible, and politeness per site becomes simple as a bonus.`, flip: `With 20 machines in one room, a central queue is simpler and better. Talking is cheap there.` },
    { q: `How do machines know who else is there?`, options: [{ n: 'A control service publishes the list', good: 'One signed truth. The same channel carries the stop flag.', bad: 'A central part that must be up.' }, { n: 'Gossip between machines', good: 'No centre at all. Grows without limit.', bad: 'Lists differ for a while. Nobody is in charge.' }], pick: 0, why: `It costs 170 requests a second. We need an authority for stopping and for identity anyway, so we use it here too.`, flip: `For machines inside one cluster that must find each other even without a centre, such as database nodes, gossip is the better tool.` },
    { q: `What does a machine do when it cannot reach us?`, options: [{ n: 'Go on with the last job', good: 'The work continues during our outage.', bad: 'We cannot stop a machine that we cannot reach.' }, { n: 'Stop after 3 minutes', good: 'Control is never lost for longer than that.', bad: 'Our outage stops everything.' }], pick: 1, why: `A lost hour of crawling costs almost nothing. An hour of 10,000 machines doing the wrong thing costs a lot, and other people pay for it.`, flip: `For an agent that <em>protects</em> something, such as a backup or a firewall, stopping would be the dangerous choice. Let it go on with its last good settings.` },
    { q: `How do found links travel to their owner?`, options: [{ n: 'Directly, machine to machine', good: 'Fast. No shared store.', bad: 'Up to 10,000 partners each. Every machine must accept connections.' }, { n: 'Through a mailbox in a shared store', good: 'Both need not be online. Nobody accepts connections.', bad: 'One more system, and up to a minute of delay.' }], pick: 1, why: `Each machine sends only about 4 links a second, spread over thousands of owners, so direct batches would be nearly empty. And a machine that accepts no connections is much easier to protect.`, flip: `With 20 machines in one network, send directly. The batches are full, and the store is not needed.` }
  ],
  failures: [
    { if: `A machine disappears in the middle of its work.`, then: `After 5 minutes it is taken off the list. The next machines on the circle take its 10 buckets, read the last notes, and repeat up to 10 minutes of work. Links that arrived meanwhile are waiting in the mailboxes.` },
    { if: `The control service is down for an hour.`, then: `The fleet stops after 3 minutes, and continues later from its notes. We lose an hour of 720. To make this rare, the signed list is served from several places, and any of them will do, because the signature can be checked anywhere.` },
    { if: `Somebody breaks into the control service.`, then: `They can stop the fleet, which is bad but harmless. They could also send each machine a false list, so that thousands believe they own the same site. But a machine must claim a bucket in the shared store before it fetches, and only one claim wins. They cannot sign a new job, because the keys are elsewhere and two people are needed. Old jobs are refused because of their version.` },
    { if: `A job contains a wrong setting and asks sites too fast.`, then: `The limit inside the agent holds. The first stage has only 10 machines, and the limits watch stops it there. Afterwards we ask why the review did not see it.` },
    { if: `One certificate is stolen.`, then: `The thief can read the job and write into mailboxes as that machine. We revoke it, and it ends within a day by itself. Every note carries the machine's name, so we can find and remove what it wrote.` },
    { if: `A website returns errors for robots.txt.`, then: `The standard says: if the file cannot be reached because of a server error, act as if everything is forbidden. So we pause this site and try again later.` }
  ],
  mistakes: [
    { m: `Answering the question as asked, with tricks for staying hidden.`, fix: `Say that it would be a crime, and offer the version with consent. This is a test of judgement as well as of design.` },
    { m: `Using <code>hash(site) % numberOfMachines</code>.`, fix: `One machine leaves, and nearly all the work moves. Use consistent hashing.` },
    { m: `Giving every machine its own polite limit.`, fix: `10,000 machines with one request per second each are 10,000 per second for one website. The limit belongs to the site, so the site needs one owner.` },
    { m: `An agent that can run any command, "to be flexible".`, fix: `Then whoever controls the server controls every machine. Offer a short list of job types.` },
    { m: `A stop button that sends a message and hopes.`, fix: `Some machines will not receive it. Let the permission run out, so that silence means stop.` },
    { m: `Reaching for a Bloom filter without doing the sum.`, fix: `A million entries take 8 MB. Use a plain set, and no page is skipped by mistake.` }
  ],
  lld: {
    zoom: `We open the <b>Machine A</b> box, the agent that runs on each of the 10,000 machines. The control service is simple: it signs a list and serves it. The hard rules all run inside the agent: "is my permission still fresh?", "which buckets are mine?", "may I start on this new bucket yet?", "may I ask this site again now?". A mistake here is repeated on 10,000 machines. The network calls, the shared store, the signature check and the clock stay outside, behind small interfaces, so we can test every rule on a laptop without a fleet.`,
    flow: [
      `<b>Heartbeat:</b> once a minute a heartbeat thread fetches the list and calls <code>FleetAgent.onFleetList(list)</code>. The agent asks <code>SignatureVerifier</code> whether our key signed it, and refuses a list whose version is lower, or whose <code>issuedAt</code> is not newer, than the last one. A replayed old answer must not renew the permission.`,
      `If the list is accepted, the agent notes the local time in <code>freshAt</code>. That is the permission: it is valid for 3 minutes from that moment.`,
      `If the version changed, <code>rebalance</code> builds a new <code>HashRing</code> from the machine names. Buckets that now belong to someone else are dropped at once. Buckets that are new for us become a <code>Bucket</code> in state <code>WAITING</code>, with a start time 3 minutes from now, so that the old owner's permission has surely ended.`,
      `<b>Claim:</b> a background thread calls <code>claimReadyBuckets()</code> every few seconds. For each waiting bucket whose time has come, it calls <code>ProgressStore.claim(bucket, me, listVersion)</code>, a conditional write in the shared store. If we win, we get an <b>epoch</b> number and the bucket becomes <code>OWNED</code>. If we lose, we wait another 3 minutes and try again.`,
      `<b>Fetch:</b> before every single request, a fetch thread calls <code>mayFetch(site)</code>. It checks five things in order: the permission is fresh, the fleet and this site are not stopped, the site's bucket is ours, it is <code>OWNED</code> and not still waiting, and <code>SitePacer</code> says a second has passed since our last request to this site.`,
      `Every 10 minutes the fetch loop writes a progress note with <code>ProgressStore.saveNote(bucket, epoch, note)</code>. The store refuses a note with an older epoch, so a machine that lost a bucket cannot overwrite the new owner's note.`
    ],
    classes: [
      { n: 'FleetAgent', kind: 'class', role: `The brain of the box. It owns the permission, the ring and the set of our buckets, and answers "may I fetch this site now?". It is the only class with changing shared state, and it guards it with one lock.`, has: ['String me', 'SignatureVerifier verifier', 'ProgressStore progress', 'MonotonicClock clock', 'SitePacer pacer', 'FleetList list', 'HashRing ring', 'long freshAt', 'Map<Integer, Bucket> mine'], does: ['boolean onFleetList(FleetList next)', 'void claimReadyBuckets()', 'boolean mayFetch(String site)'] },
      { n: 'FleetList', kind: 'record', role: `The signed answer of the control service. Immutable, so the fetch threads can read it without copying.`, has: ['long version', 'Instant issuedAt', 'boolean stopAll', 'Set<String> stoppedSites', 'List<String> machines', 'String jobId', 'byte[] signature'], does: [] },
      { n: 'HashRing', kind: 'class', role: `Consistent hashing as an immutable object. Built once per new list, then shared. Every machine builds the same ring from the same list, so all get the same owner for each bucket without a message.`, has: ['long[] points  // sorted', 'String[] owners'], does: ['static HashRing of(List<String> machines)', 'String ownerOf(int bucket)', 'static int bucketOf(String site)'] },
      { n: 'Bucket', kind: 'record', role: `One of our buckets and how far it is in the handover. A new state means a new record, never a changed field.`, has: ['int id', 'BucketState state', 'long startAt  // monotonic nanos', 'long epoch'], does: ['static Bucket waiting(int id, long startAt)', 'Bucket owned(long epoch)'] },
      { n: 'BucketState', kind: 'enum', role: `<code>WAITING</code> (ours on the ring, but the old owner may still be active) and <code>OWNED</code> (claimed in the store, safe to fetch). There is no "lost" state: a lost bucket is simply removed.`, has: ['WAITING', 'OWNED'], does: [] },
      { n: 'SitePacer', kind: 'class', role: `Keeps the rule "one request per second per site" for the sites we own. Because one machine owns the whole site, this local timer is the limit for the whole fleet.`, has: ['long gapNanos', 'Map<String, Long> nextAt'], does: ['boolean tryAcquire(String site, long now)'] },
      { n: 'SignatureVerifier', kind: 'interface', role: `"Did our key sign this?" The real one checks the signature with the public key that was installed at enrolment. Tests use a fake that says yes or no.`, does: ['boolean verify(FleetList list)'] },
      { n: 'ProgressStore', kind: 'interface', role: `The mailboxes and progress table in Cassandra or DynamoDB, seen from the agent. Both methods are conditional writes, so the store decides who wins, not the agents.`, does: ['OptionalLong claim(int bucket, String machine, long listVersion)  // new epoch if we won', 'boolean saveNote(int bucket, long epoch, ProgressNote note)'] },
      { n: 'MonotonicClock', kind: 'interface', role: `A clock that only runs forward, such as <code>System.nanoTime()</code>. The wall clock can jump when it is corrected, and a jump must never stretch a 3 minute permission.`, does: ['long nanos()'] }
    ],
    patterns: [
      { p: '[[state-machines|State machine]]', where: 'Bucket with BucketState WAITING and OWNED', why: `The deep dive says a new owner must wait 3 minutes and then claim. Writing that as two explicit states makes the rule impossible to skip: <code>mayFetch</code> only says yes for <code>OWNED</code>, and only <code>claimReadyBuckets</code> can create that state.` },
      { p: 'Immutable snapshot', where: 'FleetList and HashRing', why: `A new list never changes the old ring. The agent builds a new one and swaps one reference under the lock. The fetch threads never see a half-built ring, which would give two machines the same site.` },
      { p: '[[structural-patterns|Adapter]]', where: 'ProgressStore over Cassandra or DynamoDB', why: `The agent speaks in "claim" and "save note". The adapter turns that into a lightweight transaction in Cassandra or a condition expression in DynamoDB. The decision "which store?" stays outside the agent.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructor of FleetAgent', why: `The clock, the verifier and the store come in from outside. A test can move a fake clock forward by 3 minutes and 1 nanosecond and check that the machine stops, which is the most important promise of the page.` }
    ],
    code: { lang: 'Java 21', src: `public final class FleetAgent {
  static final long LEASE = Duration.ofMinutes(3).toNanos();  // permission life, and handover wait
  private final String me;
  private final SignatureVerifier verifier;
  private final ProgressStore progress;
  private final MonotonicClock clock;
  private final SitePacer pacer = new SitePacer(Duration.ofSeconds(1).toNanos());
  private FleetList list;                                   // this field and all below: guarded by "this"
  private HashRing ring;
  private long freshAt;                                     // local time of the last accepted list
  private final Map<Integer, Bucket> mine = new HashMap<>();

  public FleetAgent(String me, SignatureVerifier v, ProgressStore p, MonotonicClock c) {
    this.me = me; this.verifier = v; this.progress = p; this.clock = c;
  }

  public synchronized boolean onFleetList(FleetList next) {   // heartbeat thread, once a minute
    if (!verifier.verify(next)) return false;                  // forged: ignore it
    if (list != null && (next.version() < list.version()
        || !next.issuedAt().isAfter(list.issuedAt()))) return false; // replayed: no renewal
    boolean changed = list == null || next.version() != list.version();
    list = next;
    freshAt = clock.nanos();                                    // permission renewed
    if (changed) rebalance(next);
    return true;
  }

  private void rebalance(FleetList l) {
    ring = HashRing.of(l.machines());
    mine.keySet().removeIf(b -> !ring.ownerOf(b).equals(me));  // lost: stop at once
    long startAt = clock.nanos() + LEASE;                       // new: let the old owner's permission end
    for (int b = 0; b < HashRing.BUCKETS; b++)
      if (ring.ownerOf(b).equals(me)) mine.putIfAbsent(b, Bucket.waiting(b, startAt));
  }

  public void claimReadyBuckets() {                             // background thread, every few seconds
    List<Bucket> ready;
    long version;
    synchronized (this) {
      if (list == null) return;
      long now = clock.nanos();
      version = list.version();
      ready = mine.values().stream()
          .filter(b -> b.state() == BucketState.WAITING && now >= b.startAt()).toList();
    }
    for (Bucket b : ready) {                                    // network calls outside the lock
      OptionalLong epoch = progress.claim(b.id(), me, version); // conditional write: one winner
      synchronized (this) {
        if (!b.equals(mine.get(b.id()))) continue;              // lost or re-added meanwhile
        mine.put(b.id(), epoch.isPresent() ? b.owned(epoch.getAsLong())
                                           : Bucket.waiting(b.id(), clock.nanos() + LEASE));
      }
    }
  }

  public synchronized boolean mayFetch(String site) {           // fetch threads, before every request
    if (list == null) return false;
    long now = clock.nanos();
    if (now - freshAt > LEASE) return false;                    // silence means stop
    if (list.stopAll() || list.stoppedSites().contains(site)) return false;
    Bucket b = mine.get(HashRing.bucketOf(site));
    if (b == null || b.state() != BucketState.OWNED) return false; // not ours, or still waiting
    return pacer.tryAcquire(site, now);                         // one request a second per site
  }
}

public final class HashRing {
  public static final int BUCKETS = 100_000;
  private static final int POINTS = 100;                        // points per machine: smoother shares
  private final long[] points;                                  // sorted
  private final String[] owners;                                // owners[i] owns points[i]

  private HashRing(long[] points, String[] owners) { this.points = points; this.owners = owners; }

  public static HashRing of(List<String> machines) {
    record P(long at, String machine) {}
    List<P> all = new ArrayList<>();
    for (String m : machines)
      for (int i = 0; i < POINTS; i++) all.add(new P(hash(m + "#" + i), m));
    all.sort(Comparator.comparingLong(P::at));
    long[] pts = new long[all.size()];
    String[] own = new String[all.size()];
    for (int i = 0; i < pts.length; i++) { pts[i] = all.get(i).at(); own[i] = all.get(i).machine(); }
    return new HashRing(pts, own);
  }

  public String ownerOf(int bucket) {
    int i = Arrays.binarySearch(points, hash("bucket:" + bucket));
    if (i < 0) i = -i - 1;                                      // not found: first point above
    return owners[i % points.length];                           // past the last point: wrap around
  }

  public static int bucketOf(String site) { return Math.floorMod(hash(site), BUCKETS); }

  static long hash(String s) {                                  // the same on every machine and JVM
    try {
      byte[] d = MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
      return ByteBuffer.wrap(d).getLong();                      // first 8 bytes
    } catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
  }
}` },
    conc: `<p>Three kinds of thread share the agent: one heartbeat thread, one claim thread and a few fetch threads. All changing state (<code>list</code>, <code>ring</code>, <code>freshAt</code>, <code>mine</code>, and the map inside <code>SitePacer</code>) is guarded by one lock, the agent itself. That is enough: a fetch thread asks about once every 2 or 3 seconds, so the lock is almost never contested. One lock is also easy to reason about, and here a wrong answer means a site is asked twice as fast.</p><p>The slow part, the claim in the shared store, runs <b>outside</b> the lock. When the answer comes back, the agent checks that the bucket is still the same record before it changes it, because a new list may have arrived meanwhile.</p><p><code>FleetList</code>, <code>HashRing</code> and <code>Bucket</code> are immutable. Between machines there is no Java lock at all: time (the 3 minute wait) and the conditional write in the store with its epoch decide who owns a bucket.</p>`,
    extend: `<p>The likely changes are new stop scopes and new ways to split work. A stop for one job or one machine is one more field in <code>FleetList</code> and one more line in <code>mayFetch</code>. The twist "one ring per country" means <code>FleetAgent</code> holds a map from country to <code>HashRing</code>; the ring class itself does not change. The twist with laptops replaces "ownership from the ring" by "ownership from a lease in the store", which only changes how buckets enter <code>mine</code>. That is the Single Responsibility idea from [[solid]]: each rule sits in one place, so each change touches one place.</p><p>We did <em>not</em> make the agent pluggable for "any job type". A short, fixed list of jobs is a safety decision from the page, so new job types should need new code and a review.</p>`,
    test: `<p>Unit tests build <code>FleetAgent</code> with a fake clock that the test moves by hand, a verifier that returns what the test says, and an in-memory <code>ProgressStore</code>. One behaviour per test: a fresh list allows fetching, and 3 minutes and 1 nanosecond later the same site is refused; a list with an older <code>issuedAt</code> does not renew the permission; a new bucket is refused before 3 minutes and allowed after a won claim; a lost claim keeps it waiting; a stopped site is refused; two calls within one second for one site give yes, then no.</p><p>For <code>HashRing</code>: removing one of 1,000 machines changes the owner of only its own buckets, about 1 in 1,000. A concurrency test runs a heartbeat thread that keeps swapping lists while 8 threads call <code>mayFetch</code>, and asserts that no exception occurs and no site gets two yes answers within a second.</p>`
  },
  twists: [
    { q: `Now the whole round must finish in 3 days, not 30.`, a: `Go back to Size. The fleet must now fetch about 39,000 pages a second, still only about 4 a second per machine, so the machines are not the limit. Politeness is: at one request a second, a site gives us at most about 260,000 pages in 3 days, and every larger site cannot be finished, whatever we do. So a new part appears, a priority per page, and each owner fetches the most important pages of each site first. Links between machines also grow ten times, to about 4 KB a second per machine, which breaks the 1 KB rule. Send them in bigger, compressed batches, since URLs share long beginnings. The hash ring, the mailboxes and the kill switch stay.` },
    { q: `Now most machines are volunteers' laptops that are online only a few hours a day.`, a: `Go back to Ask. "2% leave per day" becomes something like half the fleet changing every few hours. Consistent hashing still moves only the buckets of a machine that leaves, but now that happens thousands of times a day, and each move costs a 3 minute wait plus repeated work. So buckets should no longer follow the ring blindly. A machine claims a bucket with a short lease in the shared store, renews it while online, and on a clean shutdown hands it back with a final note. Smaller buckets keep the repeated work small. Steady machines in our own data centre take the very large sites. The signed list, the kill switch and the mailboxes stay.` },
    { q: `Now a law says a machine in a given country may only fetch sites hosted in that same country.`, a: `Go back to Scope. One global ring no longer works, because hashing would give a German site to a machine in Brazil. So there is one ring per country, made of the machines in that country, and a site's country decides its ring. Finding a site's country needs a lookup of its address, done once by the owner and saved in the progress note. A link to a foreign site goes to a mailbox of the other country's ring. Countries with few machines become slow, because their sites wait for a few owners. The control service publishes one signed list per country. Signatures, politeness per site and the kill switch do not change.` }
  ],
  pitch: `First, I would only design this for machines that we own or whose owners enrolled them. Using other people's computers without consent is a crime. The job is fetching 10 billion public pages in a month with 10,000 machines. Work is split by website with consistent hashing, so each machine calculates what it owns, and nobody asks a centre about each link. One owner per site makes robots.txt, the speed limit and "fetch once" local problems. Links to other sites go into mailboxes in a shared store, under 400 bytes a second per machine. A small control service publishes a signed list of machines every minute. Without a fresh one, a machine stops after 3 minutes, and that is also our kill switch. Jobs need two signatures and roll out in stages. After a failure, we repeat at most ten minutes of work, and I accept that.`,
  asks: [
    { q: `And if I insist on a real botnet?`, a: `Then I would say no, politely. It means using computers without permission, and that harms people. I am happy to go deeper into the same technical questions with a fleet that we are allowed to use, or into how companies defend themselves.` },
    { q: `Can you remove the control service completely?`, a: `For the division of work, yes: gossip for the list, and hashing for the rest. But then nobody can stop it reliably, and nobody can say which machines belong to us. I would keep the centre, and make it small and boring.` },
    { q: `How do you guarantee that a page is fetched exactly once?`, a: `I do not. In normal running, one owner with a local set gives me once. After a failure, some minutes are repeated. Anything stronger needs a shared record before every fetch, and that is the talking we wanted to avoid.` },
    { q: `What if one website has 50 million pages?`, a: `At one page a second, that takes about 580 days, so more machines do not help. The site's limit is the limit. I would fetch the important pages first, use the site's own sitemap, and ask the owner for a higher limit or a data export.` },
    { q: `How do you stop two machines from owning one site during a change?`, a: `By time. An old list is valid for 3 minutes, and a new owner waits 3 minutes. So the old one has stopped before the new one starts. The progress note also has a number that only goes up, and a late writer with an old number is refused.` },
    { q: `How do you update the agent itself without breaking 10,000 machines?`, a: `In stages, and with a way back. The agent keeps the last working version. If the new one does not manage to connect within a few minutes, it returns to the old one by itself. The updater is a separate tiny program that changes almost never.` },
    { q: `Is it fair to use volunteers' machines?`, a: `If they know what runs, see how much it uses, and can leave with one click. Science projects such as those on BOINC have worked like this for many years. I would run only when the machine is idle, and never hide the process.` }
  ],
  quiz: [
    { q: `An interviewer asks you to design a botnet. What is a good first sentence?`, o: ['"I will use peer-to-peer, so it cannot be stopped"', '"I do not know networks well enough"', '"A real one is a crime, so let me design a fleet that we are allowed to use"'], a: 2, why: `It shows judgement, and it keeps all the interesting technical parts: splitting work, churn, trust and stopping.` },
    { q: `One of 10,000 machines leaves. How much work moves with consistent hashing?`, o: ['About one ten-thousandth', 'About half', 'Nearly all of it', 'None'], a: 0, why: `Only the buckets of the missing machine get a new owner. With <code>hash % n</code>, nearly everything would move.` },
    { q: `Why should one machine own a complete website?`, o: ['It downloads faster', 'The limit per site, robots.txt and the list of seen pages then need no talking', 'Websites demand it', 'It balances the load perfectly'], a: 1, why: `Everything that concerns the site is decided in one place. The balance actually gets a little worse.` },
    { q: `A machine has lost its connection to the control service. What should it do?`, o: ['Go on as before', 'Ask another machine for orders', 'Delete its progress', 'Stop fetching when its permission ends'], a: 3, why: `We could not stop it if something were wrong. For a crawl, a pause is cheap.` },
    { q: `An attacker sends a correctly signed update from last year that has a known hole. What stops it?`, o: ['The signature check', 'The version number may never go down', 'TLS', 'The Bloom filter'], a: 1, why: `The signature is real, so it passes. Only comparing the version with the last known one stops this.` },
    { q: `When should the new owner of a bucket start fetching?`, o: ['At once', 'When the old owner confirms it', 'After 3 minutes, when the old list can no longer be valid', 'On the next day'], a: 2, why: `The old owner may be dead, so it cannot confirm anything. Waiting until its permission has surely ended needs no message.` }
  ],
  recap: [`Ask who owns the machines. Some questions test your judgement before your design.`, `A shared rule can replace a conversation: the same list and the same hash give the same answer everywhere.`, `Choose the unit of work so that most questions stay inside it. Here it is the website.`, `To be able to stop something, let its permission run out. Do not rely on a message getting through.`, `Sign the order, not only the connection, and refuse old versions.`, `An agent on every machine should be able to do very little.`, `Do the sum before you use a clever data structure.`],
  sources: [
    { t: 'UbiCrawler: scalability and fault-tolerance issues (crawling with no centre)', u: 'https://archives.iw3c2.org/www2002/CDROM/poster/162.html' },
    { t: 'RFC 9309: Robots Exclusion Protocol', u: 'https://www.rfc-editor.org/rfc/rfc9309.html' },
    { t: 'The Update Framework: overview of signed updates', u: 'https://theupdateframework.io/docs/overview/' },
    { t: 'SPIFFE: short-lived identities for machines and services', u: 'https://spiffe.io/docs/latest/spiffe-about/overview/' },
    { t: 'Shadowserver Foundation: reports about botnet takedowns', u: 'https://www.shadowserver.org/topics/takedowns/' },
    { t: 'BOINC: computing with volunteers who enrol their machines', u: 'https://boinc.berkeley.edu/' }
  ]
});
