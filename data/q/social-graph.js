SD.q({
  id: 'social-graph',
  story: `At a large party, you want to meet someone across the room. You ask your friends whether they know her. If nobody does, each friend asks their friends, and soon half the room is asking around. It is much faster if she also asks her friends at the same time, and you meet in the middle. And if you want ideas for new people to meet, the best hint is someone that several of your friends know, but you do not.`,
  core: `Three things are hard. Every extra hop multiplies the work by a few hundred, so a naive search for "3rd degree" touches millions of people. The graph is too big for one machine, and its edges do not split neatly, so almost every hop crosses machines. And "people you may know" means counting mutual friends across the whole graph, which is far too much work to do while someone waits.`,
  clarify: [
    { q: `How many members, and how many connections each?`, a: `About 1 billion members, 250 connections on average. We cap connections at 30,000.`, why: `250 is the fan-out per hop, and every estimate below grows from it. The cap limits the worst case, which matters more than the average for a graph.` },
    { q: `Are connections two-way, like LinkedIn, or one-way, like following?`, a: `Two-way. Both people must accept.`, why: `A two-way edge means we can store it on both people's records and treat the graph as undirected. A follow graph has separate follower and following lists and far bigger hubs.` },
    { q: `Which questions must be fast?`, a: `The 1st, 2nd or 3rd badge next to every name in search and on profiles, the mutual connections for a 2nd-degree person, and the suggestions list.`, why: `Badges are asked for 20 people at a time on every search page, so they are the busiest read. Anything beyond 3rd degree is not shown, so we never search further.` },
    { q: `How fresh must suggestions be?`, a: `Recomputed daily, but a brand-new connection should bring new suggestions within minutes.`, why: `Daily lets us use a big offline job. "Within minutes" adds a small online step on top. Asking turns one impossible requirement into two easy ones.` },
    { q: `Can members hide their connections, or block others?`, a: `Yes to both. A block must take effect at once everywhere.`, why: `"At once" means privacy rules cannot live only in a nightly job. They must be checked when we serve every answer.` },
    { q: `What is the read and write mix?`, a: `About 350 new connections a second, hundreds of thousands of badge lookups a second.`, why: `Writes are tiny and reads are enormous. That suggests doing extra work on reads only where we must, and caching what we compute for an active viewer.` }
  ],
  fr: [`Send, accept and remove connections.`, `Show whether another member is a 1st, 2nd or 3rd degree connection.`, `Show the mutual connections with a 2nd-degree member.`, `Suggest "people you may know", with a reason such as "12 mutual connections".`, `Let members hide their connection list and block other members.`],
  out: [`The news feed built on top of the graph (see [[q:social-feed|news feed]])`, `Messaging between members`, `Search ranking by job title or skills`, `Exact shortest paths beyond 3 hops`],
  nfr: [
    { k: 'Badge lookup', v: 'Under 50 ms at p99 for a batch of 20 people', why: 'Badges sit on every search page. If they are slow, the whole page waits or appears with holes.' },
    { k: 'Blocks and hidden lists', v: 'Respected in every response, immediately', why: 'A privacy leak cannot be undone. This rule wins over freshness, speed and suggestion quality.' },
    { k: 'Connection visible', v: 'Both people see the new connection within a few seconds', why: 'People connect and then immediately look at each other\'s profiles. A badge that still says 2nd looks broken.' },
    { k: 'Suggestions', v: 'Refreshed daily, plus fresh candidates within minutes of a new connection', why: 'Suggestions are a nice-to-have list. Slightly old is fine, missing an obvious new colleague is not.' }
  ],
  est: {
    inputs: [
      { k: 'members', l: 'Members', v: 1e9, min: 1e5, max: 5e9 },
      { k: 'deg', l: 'Average connections per member', v: 250, min: 5, max: 5000 },
      { k: 'newc', l: 'New connections per day', v: 3e7, min: 1e3, max: 1e9 },
      { k: 'bytes', l: 'Bytes per stored neighbour id', v: 8, min: 2, max: 32, u: 'B' }
    ],
    rows: [
      { l: 'Neighbour ids stored', f: v => v.members * v.deg, n: 'Each connection is stored twice, once in each person\'s list, so every list is one read.' },
      { l: 'Memory for all adjacency lists', f: v => v.members * v.deg * v.bytes, u: 'B', n: 'Fits in RAM across a few dozen servers, before copies. Not on one.' },
      { l: 'People 2 hops away (upper bound)', f: v => Math.min(v.deg * v.deg, v.members), n: 'Real numbers are a bit lower because friends share friends. Still tens of thousands.' },
      { l: 'People 3 hops away (upper bound)', f: v => Math.min(v.deg ** 3, v.members), n: 'This is why a one-sided search to 3rd degree is hopeless.' },
      { l: 'New connections per second', f: v => v.newc / 86400, n: 'Tiny. Writing the edges is not the problem.' },
      { l: 'Writes per second if everyone\'s 2nd degree were precomputed', f: v => v.newc / 86400 * 2 * v.deg, n: 'Each new edge changes the 2nd-degree set of every connection of both people.' },
      { l: 'Pairs a naive mutual-friend job would emit', f: v => v.members * v.deg * (v.deg - 1) / 2, n: 'Every pair of my connections might know each other. This is why the job is offline and skips hubs.' }
    ],
    so: `A billion members with 250 connections each is 250 billion stored neighbour ids, about 2 TB as 8-byte ids. That fits in the memory of a few dozen servers, but not one, so we must [[sharding|shard]]. Writes are tiny, about 350 new connections a second. The trouble is fan-out: 250 people at one hop, 62,500 at two, over 15 million at three. Precomputing everyone's second degree would turn 350 writes a second into about 170,000. A naive "count mutual friends" job emits about 31 trillion pairs, which is why it runs offline and skips the biggest hubs.`
  },
  api: [
    { sig: `POST /v1/invitations { "to": "m_ben" }\n-> 201 { "invitationId": "inv_77" }\nPOST /v1/invitations/inv_77/accept\n-> 200 { "connected": true }`, d: `Accepting creates the edge. Accepting twice returns the same result, so a retried request does no harm.` },
    { sig: `DELETE /v1/connections/{memberId}\n-> 204`, d: `Removes the edge from both lists. The other person is not told.` },
    { sig: `POST /v1/degrees\n{ "targets": ["m_1", "m_2", ... up to 50] }\n-> 200 { "m_1": 1, "m_2": 3, "m_3": null }`, d: `Badges for a whole search page in one call. <code>null</code> means further than 3, or hidden by a block. Both look the same on purpose.` },
    { sig: `GET /v1/members/{id}/mutual?limit=10\n-> 200 { "count": 12, "shown": [ { "id": "m_ana", "name": "Ana" } ] }`, d: `Mutual connections with a 2nd-degree member. Only members who allow their connections to be seen are named. The rest only add to the count.` },
    { sig: `GET /v1/members/{id}/connections?cursor=...\n-> 200 { "items": [...], "next": "..." }`, d: `Browse someone's list. Returns <code>403</code> if they hid it and you are not them.` },
    { sig: `GET /v1/suggestions?limit=20\n-> 200 [ { "id": "m_cara", "reason": "12 mutual connections" } ]\nPOST /v1/suggestions/{id}/dismiss -> 204`, d: `People you may know, with a short reason. Dismissing stops that person appearing again.` },
    { sig: `POST /v1/blocks { "member": "m_dan" }\n-> 204`, d: `Blocks in both directions. Also removes any connection and pending invitation between the two.` }
  ],
  data: [
    { t: 'connections', store: 'MySQL or PostgreSQL, sharded by member_id', cols: [['member_id', 'bigint', 'Shard key'], ['other_id', 'bigint', 'Primary key is (member_id, other_id)'], ['created_at', 'timestamp'], ['source', 'invitation, import, ...']], why: `The source of truth. Each connection is two rows: (Ana, Ben) on Ana's shard and (Ben, Ana) on Ben's. That doubles storage, and makes "all of Ana's connections" one read on one shard instead of a query on two columns across every shard.` },
    { t: 'adjacency (in memory)', store: 'Graph serving shards, built from the change log', cols: [['member_id', 'bigint', 'Key'], ['neighbours', 'sorted array of int64', 'Sorted, so two lists can be intersected with a single merge pass'], ['log_offset', 'bigint', 'How far in the change log this copy has read']], why: `A badge lookup must not hit disk. Sorted integer arrays are compact and make "do these two people share a connection?" a fast merge.` },
    { t: 'suggestions', store: 'Key-value store (for example Cassandra)', cols: [['member_id', 'bigint', 'Key'], ['candidates', 'list of (id, score, reason)', 'Top 200, written by the nightly job'], ['computed_at', 'timestamp']], why: `Built offline in bulk, read by key. No joins, no updates in place. A plain key-value store is ideal.` },
    { t: 'blocks and privacy', store: 'Same database as connections, cached', cols: [['member_id', 'bigint'], ['blocked_id', 'bigint', 'Stored in both directions, like connections'], ['connections_hidden', 'boolean', 'In a separate settings table']], why: `Checked on every response, so it must be small, fast and always current. It is never trusted to the nightly job.` }
  ],
  evolve: [
    { n: 'One table and self-joins', how: `A <code>connections</code> table on one database. 2nd degree is a join of the table with itself: my connections' connections. Fine for a company directory with 100,000 people.`, breaks: `3rd degree is a triple join touching millions of rows, and badges are needed for 20 people on every search page. Soon the table no longer fits on one machine either.` },
    { n: 'An in-memory graph service with bidirectional search', how: `Load adjacency lists into memory as sorted arrays. Compute a badge by searching from both ends and meeting in the middle: 2nd degree is the overlap of two lists of 250.`, breaks: `2 TB of lists does not fit on one server. As soon as we split it, every hop becomes many network calls.` },
    { n: 'Shard by member, batch by shard, cache per viewer', how: `Split lists over about 100 shards by a hash of member id. Group lookups by shard so a hop is one request per shard, not one per person. Cache an active viewer's 2nd-degree set for their session.`, breaks: `Badges are fast now, but "people you may know" needs mutual-friend counts for everyone, which is far too much work to do on request.` },
    { n: 'Offline suggestions, fresh signals, filters at serve time', how: `A nightly job counts mutual connections over a snapshot of the graph and stores the top 200 per member. On request we add candidates from today's new connections and remove anyone blocked, connected or dismissed.`, breaks: `This is a solid design. What remains is tuning: hubs, the ranking model, and privacy edge cases.` }
  ],
  diagram: {
    nodes: [
      { id: 'user', l: 'Web or app', kind: 'client', c: 0, r: 1, d: `Asks for badges in batches, shows suggestions and sends invitations.`, x: `One member is affected. Nothing for us to do.` },
      { id: 'lb', l: 'Load balancer', kind: 'lb', c: 1, r: 1, d: `Spreads requests over copies of the graph service.`, x: `Run at least two. Managed cloud load balancers already do.` },
      { id: 'gsvc', l: 'Graph service', kind: 'service', c: 2, r: 1, d: `Answers degrees, mutual connections and suggestions. Groups lookups by shard, applies privacy and block rules, and caches each active viewer's 2nd-degree set.`, x: `Stateless apart from per-viewer caches, so other copies take over. Those viewers rebuild their cache on the next request.` },
      { id: 'conndb', l: 'Connections DB', kind: 'db', c: 2, r: 0, d: `The source of truth for edges, sharded by member id, with two rows per connection.`, x: `A replica is promoted. Reads still work from the in-memory shards; new connections fail for a minute.` },
      { id: 'log', l: 'Change log', kind: 'queue', c: 3, r: 0, d: `Every added or removed edge as an ordered event (see [[streams]]). Memory shards and the archive read it at their own pace.`, x: `Memory shards stop updating, so new connections show late. Nothing is lost; readers resume from their saved offset.` },
      { id: 'shards', l: 'Adjacency shards\n(in memory)', kind: 'cache', c: 3, r: 1, d: `About 100 shards, each holding sorted neighbour lists for 1% of members, with 2 or 3 copies each.`, x: `Its copies serve. A rebuilt copy loads a snapshot and replays the change log from that point.` },
      { id: 'snap', l: 'Graph snapshots', kind: 'blob', c: 4, r: 0, d: `Daily copies of all edges in object storage, built from the change log, read by batch jobs.`, x: `The nightly job cannot run, so members see yesterday's suggestions. No user-facing outage.` },
      { id: 'batch', l: 'Suggestion job', kind: 'worker', c: 4, r: 2, d: `A nightly batch job that counts mutual connections, adds other signals, ranks candidates and writes the top 200 per member.`, x: `Suggestions get a day older. Retry tomorrow, or rerun it when fixed.` },
      { id: 'sugg', l: 'Suggestions store', kind: 'db', c: 3, r: 2, d: `Key-value store: member id to a ranked candidate list.`, x: `Suggestions show only fresh candidates computed on request, or an empty box. Badges are unaffected.` },
      { id: 'blocks', l: 'Blocks and\nprivacy', kind: 'db', c: 1, r: 2, d: `Who blocked whom, and who hid their connection list. Small, cached and checked on every response.`, x: `Fail closed: if we cannot check blocks, hide badges, mutual names and suggestions rather than risk a leak.` }
    ],
    edges: [['user', 'lb', 'HTTPS'], ['lb', 'gsvc'], ['gsvc', 'conndb', 'write edge'], ['conndb', 'log', 'changes', 1], ['log', 'shards', 'apply', 1], ['gsvc', 'shards', 'friend lists'], ['log', 'snap', 'archive', 1], ['snap', 'batch', 'daily read', 1], ['batch', 'sugg', 'top 200', 1], ['gsvc', 'sugg', 'suggestions'], ['gsvc', 'blocks', 'check blocks']],
    flows: [
      { n: 'Badges on a search page', steps: [['user', 'lb', 'A search returns 20 people. The page asks for all 20 badges in one call.'], ['lb', 'gsvc', 'The graph service gets the viewer id and 20 target ids.'], ['gsvc', 'blocks', 'It removes targets in a block relation with the viewer. They get no badge.'], ['gsvc', 'shards', 'It reads the viewer\'s list and the 20 targets\' lists, sending one request per shard, not one per person.'], ['gsvc', 'shards', 'For targets that are not 1st or 2nd, it checks their lists against the viewer\'s cached 2nd-degree set to find 3rd.'], ['user', 'lb', 'The page shows 1st, 2nd, 3rd or nothing next to each name.']] },
      { n: 'Accept a connection', steps: [['user', 'lb', 'Ben accepts Ana\'s invitation.'], ['lb', 'gsvc', 'The graph service handles the write.'], ['gsvc', 'conndb', 'It writes (Ben, Ana) on Ben\'s shard, then (Ana, Ben) on Ana\'s. Both writes are idempotent, so a failed second write is simply retried.'], ['conndb', 'log', 'Both rows appear in the change log.'], ['log', 'shards', 'The memory shards apply them within a second or two. Both badges now say 1st.'], ['log', 'snap', 'The event is archived for tomorrow\'s batch job.']] },
      { n: 'People you may know', steps: [['log', 'snap', 'Each night a complete snapshot of the graph is ready.'], ['snap', 'batch', 'The job counts mutual connections for people two hops apart, skipping huge hubs, and adds company and school signals.'], ['batch', 'sugg', 'It ranks candidates and stores the top 200 per member.'], ['user', 'lb', 'Ana opens "people you may know".'], ['lb', 'gsvc', 'The graph service builds her list.'], ['gsvc', 'sugg', 'It reads her stored list from last night.'], ['gsvc', 'shards', 'It adds fresh candidates: connections of Ben, whom she connected with an hour ago.'], ['gsvc', 'blocks', 'It removes anyone blocked either way, already connected, invited or dismissed, then returns 20.']] }
    ]
  },
  deep: [
    { t: 'Degrees of separation: meet in the middle', h: `<p>Breadth-first search (BFS) explores a graph ring by ring: first everyone 1 hop away, then 2, then 3. With 250 connections each, the rings hold about 250, 62,500 and 15.6 million people. Searching from the viewer alone to 3 hops means reading 62,500 lists and touching 15 million ids, for one badge.</p><p><b>Bidirectional BFS</b> grows a small ring from each end and checks where they touch:</p><ul><li><b>2nd degree</b>: do the viewer's 250 and the target's 250 share anyone? Two list reads and one merge of 500 ids.</li><li><b>3rd degree</b>: does any of the target's 250 appear in the viewer's 2-hop ring? 250 reads to build that ring once, then 250 lookups per target.</li><li><b>4th degree</b> would be the viewer's 2-hop ring against the target's: about 500 list reads instead of 15 million.</li></ul><p>The viewer's 2-hop ring is about 500 KB as 8-byte ids. Building it once per session and reusing it for every badge on every page is what makes badges cheap. Always expand the smaller side first: if one end is a hub with 30,000 connections, check the other person's 250 against it, not the reverse.</p>`, code: `// Returns 1, 2, 3, or null for "further". friends(id) returns a Set of ids.\nasync function degree(viewer, target, friends, ring2) {\n  const v1 = await friends(viewer);              // about 250 ids\n  if (v1.has(target)) return 1;\n  const t1 = await friends(target);              // about 250 ids\n  for (const id of t1) if (v1.has(id)) return 2;  // a mutual connection\n  const v2 = await ring2(viewer);                // about 62,500 ids, cached per session\n  for (const id of t1) if (v2.has(id)) return 3;  // viewer, x, y, target\n  return null;\n}` },
    { t: 'Storing the graph', h: `<p>Three honest options:</p><ul><li><b>Relational table</b> of (member, other) rows. Simple, transactional, and everyone knows how to run it. 2nd degree is a self-join, which gets slow and is impossible across shards.</li><li><b>Adjacency lists in a key-value store or in memory</b>: member id to a sorted array of neighbour ids. One read per person, and intersections are fast merges. You write the traversal code yourself.</li><li><b>A graph database</b>: traversals are built in and queries are short to write. But at hundreds of billions of edges it must also be split across machines, so it meets the same cross-machine hop problem, and you are operating it at a size few teams have tried.</li></ul><p>Big companies mostly combine the first two. Facebook's TAO paper describes a graph-shaped API and cache in front of a sharded relational database. LinkedIn built its own in-memory graph database, LIquid, and reports about 270 billion edges and 2 million queries a second. Its engineers also note that storing everyone's 2nd degree costs about 250 writes for every new edge, which matches our estimate. Our plan copies the pattern: relational rows as the truth, sorted lists in memory for serving, fed by a change log.</p>` },
    { t: 'Sharding a graph and the cross-shard hop', h: `<p>Split lists over 100 shards by a hash of member id: about 20 GB each, held in memory, with 2 or 3 copies. One person's list is always one read on one shard.</p><p>The catch: a person's 250 connections land on about 92 of the 100 shards. Building one 2-hop ring touches almost every shard. Three rules keep that bearable:</p><ul><li><b>Batch by shard.</b> Group the 250 ids by shard and send 92 requests in parallel, not 250 one after another.</li><li><b>Mind the slowest shard.</b> The answer waits for the slowest of 92. Use copies, send a second request if the first is late, and set a deadline. If it passes, show no 3rd-degree badge rather than a slow page.</li><li><b>Cache the ring</b> per active viewer, so the 92-way fan-out happens once per session, not once per badge.</li></ul><p>Could we place friends on the same shard, for example by country or company? It cuts cross-shard hops, but shards become uneven, people change jobs, and one large company overloads its shard. Another option is to compress the lists until the whole graph fits on every serving machine. That removes hops completely, and is worth checking when the graph is a few hundred gigabytes.</p>` },
    { t: 'People you may know', h: `<p>The strongest simple signal is <b>closing triangles</b>: if Ana knows Ben and Ben knows Cara, Ana may know Cara, and more so with every extra shared connection. LinkedIn's engineers list triangle-closing queries among those behind their own suggestions feature.</p><p>The nightly job works like this. For each member, take every pair of their connections that are not connected to each other, and emit "this pair shares one connection". Then add up per pair. At our numbers that is about 31 trillion pairs, so the job must cut corners on purpose:</p><ul><li><b>Skip hubs.</b> A member with 30,000 connections alone produces 450 million pairs, and "you both know a recruiter" says little. Skip or down-weight them.</li><li><b>Keep only the top few hundred candidates</b> per member before ranking.</li><li><b>Add other signals</b>: same company at the same time, same school, same city, an imported address book.</li><li><b>Rank</b> with a model trained on which suggestions people accepted, and store the top 200.</li></ul><p>On request, the service adds <b>fresh candidates</b>, such as the connections of someone you connected with an hour ago, then applies filters. A brand-new member has no triangles, so they rely on company, school and contacts.</p>` },
    { t: 'Privacy, blocks and celebrities', h: `<p><b>Hidden connections.</b> If Ana hides her list, nobody can browse it. The graph still uses her edges to compute badges, because "2nd" reveals a distance, not a name. But "Ana is a mutual connection" does reveal an edge, so we name only members who allow it and fold the rest into a count.</p><p><b>Blocks.</b> A block must work at once, everywhere. The nightly job is up to a day old, so it cannot be trusted with this. Every response passes through a block check: suggestions, badges, mutual names and invitations. A blocked pair simply looks unconnected, with no badge and no suggestion, in both directions. If the block service cannot answer, fail closed and hide names.</p><p><b>Celebrities.</b> Our cap of 30,000 keeps connection lists bounded, but a 30,000-id list is still 120 times the average. It is read constantly, because many people view that profile. Copy the lists of the top hubs into every graph service's local cache. In searches, always expand from the smaller side. In suggestions, down-weight hubs so they do not drown out real triangles. If the product later adds following, keep followers in a separate graph that badges never walk.</p>` }
  ],
  decisions: [
    { q: `Where does the graph live?`, options: [{ n: 'Relational rows plus in-memory lists', good: 'Familiar, durable truth. Fast serving from memory.', bad: 'Two copies to keep in step through a change log.' }, { n: 'A graph database', good: 'Traversals built in. Short queries.', bad: 'Still splits across machines at this size. Few teams run one this big.' }, { n: 'Key-value lists only', good: 'Simple, one read per person.', bad: 'No easy ad hoc queries. Writing both directions is up to you.' }], pick: 0, why: `Writes are tiny and must be durable, which a relational database does well. Reads are huge and need memory speed, which plain sorted arrays give. A change log connects the two.`, flip: `For a graph of tens of millions of edges, with many kinds of relationship and analysts writing queries, a graph database on one machine is simpler and quicker to build.` },
    { q: `How do we answer degree badges?`, options: [{ n: 'Precompute everyone\'s 2nd degree', good: 'A badge is one lookup.', bad: 'About 170,000 writes a second, and 500 KB per member, for a billion members.' }, { n: 'Bidirectional search on request, ring cached per viewer', good: 'Nothing stored for inactive members. Writes stay tiny.', bad: 'The first page of a session pays for building the ring.' }], pick: 1, why: `Most members are not online on a given day. Paying only for active viewers, once per session, is far cheaper than keeping every member's ring current.`, flip: `If badges were needed only for a small fixed set of members, such as company employees, precomputing their rings would be fine.` },
    { q: `How do we compute suggestions?`, options: [{ n: 'On request, from the live graph', good: 'Always fresh.', bad: 'Counting mutual friends over 62,500 people per request is too slow.' }, { n: 'Nightly batch plus fresh signals and filters on request', good: 'Heavy work offline. New connections still count within minutes.', bad: 'Two code paths. Batch results are up to a day old.' }], pick: 1, why: `Suggestions may be a day old, but blocks may not. Splitting the heavy counting from the light serving step gives each the right freshness.`, flip: `If the product demanded suggestions that react to every connection everywhere within a minute, move the counting to a stream processor (see the twists).` },
    { q: `How do we split the graph across machines?`, options: [{ n: 'Hash of member id', good: 'Even shards, easy to add more.', bad: 'Almost every hop crosses shards.' }, { n: 'Group by country or company', good: 'More friends on the same shard.', bad: 'Uneven shards that change as people move jobs.' }, { n: 'Whole graph on every server', good: 'No hops across machines at all.', bad: 'Needs the compressed graph to fit in one machine\'s memory.' }], pick: 0, why: `At 2 TB a full copy per server is not practical, and grouping makes hot, uneven shards. Hashing plus batching plus a per-viewer cache is predictable.`, flip: `If compression brought the graph under a few hundred gigabytes, a full copy on every server would remove the hop problem entirely.` }
  ],
  failures: [
    { if: `One adjacency shard becomes slow.`, then: `Building a 2-hop ring waits on the slowest of about 92 shards. Send a second request to another copy after a short wait, and set a deadline. Past it, show only 1st and 2nd badges rather than slow down the page.` },
    { if: `Ben's row is written but Ana's mirror row fails.`, then: `The connection is half there. The write is retried until both rows exist, and both writes are idempotent. A daily check compares the two directions and repairs any edge that exists only once.` },
    { if: `The nightly suggestion job fails.`, then: `Members see yesterday's list plus fresh candidates. Because filters run on request, a block made today still removes that person.` },
    { if: `A memory shard copy restarts empty.`, then: `It loads the latest snapshot, then replays the change log from that snapshot's offset. Its other copies serve meanwhile. Test that rebuild time, because two copies failing together leaves one.` },
    { if: `The block service is unreachable.`, then: `Fail closed: return badges as unknown, hide mutual names and suggestions. A few minutes of missing features is better than one leak.` },
    { if: `A famous member's profile is viewed 50,000 times a second.`, then: `Their list is a hot key on one shard. Copies of the top hub lists live in every graph service's local memory, refreshed from the change log.` }
  ],
  mistakes: [
    { m: `Running BFS from one side only, three hops deep.`, fix: `That touches millions of ids for one badge. Grow both ends and meet in the middle.` },
    { m: `Storing each connection once and querying with "member_a = ? OR member_b = ?".`, fix: `That cannot be answered from one shard. Store both directions, so every list is one read.` },
    { m: `Precomputing everyone's 2nd-degree network.`, fix: `Each new edge then costs hundreds of writes. Compute rings for active viewers only, and cache them.` },
    { m: `Fetching 250 friend lists one by one across the network.`, fix: `Group by shard and send one request per shard, in parallel.` },
    { m: `Applying blocks only in the nightly job.`, fix: `A block must work immediately. Filter every response at serve time.` },
    { m: `Letting hubs dominate suggestions.`, fix: `Down-weight or skip members with huge degree. "You both know a famous person" is weak evidence.` },
    { m: `Choosing a graph database just because the data is a graph.`, fix: `Start from the queries and the numbers. Ours are two-hop lookups that sorted arrays answer well.` }
  ],
  lld: {
    zoom: `We open the <b>Graph service</b>, and inside it the busiest job: badges for 20 people on a search page in under 50 ms. This is where the deep dives become code: check blocks first and fail closed, read lists with one request per shard, find 2nd degree with one merge, and find 3rd degree against the viewer's 2-hop ring, built once and cached. The adjacency shards, the block store and the cache library stay behind interfaces. Suggestions and writes are separate, simpler paths in the same service.`,
    flow: [
      `The API handler calls <code>DegreeService.degrees(viewer, targets)</code> with up to 50 member ids.`,
      `<code>BlockChecker.blockedWith</code> returns the targets in a block relation with the viewer. If the check itself fails, every target gets <code>Degree.FAR</code>, which the page shows as no badge. That is failing closed.`,
      `<code>AdjacencyReader.fetch</code> groups the viewer and the remaining targets by shard and sends one request per shard, in parallel, with a deadline. It returns a <code>NeighbourList</code> (a sorted array of ids) for each member it could reach.`,
      `For each target: in the viewer's list means <code>FIRST</code>. A shared id in both lists, found by <code>NeighbourList.sharesAny</code> in one merge pass, means <code>SECOND</code>.`,
      `The rest need the viewer's <code>TwoHopRing</code>. <code>RingCache</code> usually has it. If not, the service fetches the lists of all 250 connections (about 92 shard requests), merges them into one sorted array of about 62,500 ids, and caches it if no shard was missing.`,
      `A target is <code>THIRD</code> if any of its connections is in the ring. Otherwise it is <code>FAR</code>. The handler turns the map into the JSON answer.`
    ],
    classes: [
      { n: 'DegreeService', kind: 'class', role: `Answers "how far is each of these people from me?". It owns the order of checks and the privacy rule.`, has: ['AdjacencyReader graph', 'RingCache rings', 'BlockChecker blocks'], does: ['Map<Long, Degree> degrees(long viewer, List<Long> targets)'] },
      { n: 'Degree', kind: 'enum', role: `FIRST, SECOND, THIRD or FAR. FAR covers "further than 3", "blocked" and "unknown", so the answer never reveals which.`, has: ['FIRST', 'SECOND', 'THIRD', 'FAR'] },
      { n: 'NeighbourList', kind: 'record', role: `One member's connections as a sorted array of ids. Sorted arrays are small and make intersections a single pass.`, has: ['long member', 'long[] sorted'], does: ['boolean contains(long id)', 'boolean sharesAny(NeighbourList other)'] },
      { n: 'TwoHopRing', kind: 'record', role: `Everyone within two hops of one viewer, about 62,500 ids or 500 KB. Built once per session, never changed.`, has: ['long viewer', 'long[] sorted'], does: ['boolean contains(long id)'] },
      { n: 'AdjacencyReader', kind: 'class', role: `Reads many lists at once: groups ids by shard, one parallel request per shard, one deadline for all. A late shard is left out, not waited for.`, has: ['List<ShardClient> shards', 'Duration deadline'], does: ['Map<Long, NeighbourList> fetch(Collection<Long> members)', 'int shardOf(long member)'] },
      { n: 'ShardClient', kind: 'interface', role: `One network call to one adjacency shard. The real one picks a healthy copy.`, does: ['CompletableFuture<Map<Long, long[]>> lists(List<Long> members)'] },
      { n: 'RingCache', kind: 'interface', role: `Per-viewer rings in local memory, removed after 30 minutes without use, and when the change log shows the viewer connected or disconnected.`, does: ['Optional<TwoHopRing> get(long viewer)', 'void put(TwoHopRing ring)', 'void evict(long viewer)'] },
      { n: 'BlockChecker', kind: 'interface', role: `Which of these members are blocked by, or have blocked, the viewer. Backed by a small cache of the blocks table.`, does: ['Set<Long> blockedWith(long viewer, Collection<Long> others)'] }
    ],
    patterns: [
      { p: 'Scatter-gather by shard', where: 'AdjacencyReader.fetch', why: `A person's 250 connections live on about 92 shards. Grouping ids by shard turns 250 calls into 92, and running them in parallel makes the cost the slowest shard, not the sum.` },
      { p: 'Cache-aside', where: 'RingCache in DegreeService', why: `Building the ring is the expensive step. Caching it per viewer is the decision "search on request, ring cached per viewer" from the page, and only complete rings are cached, so one slow shard does not spoil a whole session.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructors of DegreeService and AdjacencyReader', why: `Tests can build a tiny graph in memory, make one shard time out, or make the block check throw, and see the exact badges.` }
    ],
    code: { lang: 'Java 21', src: `public enum Degree { FIRST, SECOND, THIRD, FAR }   // FAR is shown as no badge

public record NeighbourList(long member, long[] sorted) {
  public boolean contains(long id) { return Arrays.binarySearch(sorted, id) >= 0; }
  public boolean sharesAny(NeighbourList o) {         // one merge pass over two sorted arrays
    int i = 0, j = 0;
    while (i < sorted.length && j < o.sorted.length) {
      if (sorted[i] == o.sorted[j]) return true;
      if (sorted[i] < o.sorted[j]) i++; else j++;
    }
    return false;
  }
}

public record TwoHopRing(long viewer, long[] sorted) {
  public boolean contains(long id) { return Arrays.binarySearch(sorted, id) >= 0; }
}

public final class DegreeService {
  private final AdjacencyReader graph;
  private final RingCache rings;
  private final BlockChecker blocks;

  public DegreeService(AdjacencyReader graph, RingCache rings, BlockChecker blocks) {
    this.graph = graph; this.rings = rings; this.blocks = blocks;
  }

  public Map<Long, Degree> degrees(long viewer, List<Long> targets) {
    Map<Long, Degree> out = new HashMap<>();
    Set<Long> blocked;
    try { blocked = blocks.blockedWith(viewer, targets); }
    catch (RuntimeException e) {                       // cannot check blocks: fail closed
      targets.forEach(t -> out.put(t, Degree.FAR));
      return out;
    }
    List<Long> ask = new ArrayList<>(List.of(viewer));
    for (Long t : targets) if (!blocked.contains(t)) ask.add(t);
    Map<Long, NeighbourList> lists = graph.fetch(ask);  // viewer and targets in one batch
    NeighbourList mine = lists.get(viewer);

    List<Long> unresolved = new ArrayList<>();
    for (Long t : targets) {
      NeighbourList theirs = lists.get(t);
      if (blocked.contains(t) || mine == null || theirs == null) out.put(t, Degree.FAR); // blocked looks unconnected
      else if (mine.contains(t)) out.put(t, Degree.FIRST);
      else if (mine.sharesAny(theirs)) out.put(t, Degree.SECOND);
      else unresolved.add(t);
    }
    if (unresolved.isEmpty()) return out;

    TwoHopRing ring = rings.get(viewer).orElseGet(() -> buildRing(mine));
    for (Long t : unresolved) {
      boolean third = false;
      for (long x : lists.get(t).sorted())
        if (ring.contains(x)) { third = true; break; }  // viewer, a, x, target
      out.put(t, third ? Degree.THIRD : Degree.FAR);
    }
    return out;
  }

  private TwoHopRing buildRing(NeighbourList mine) {
    List<Long> friends = Arrays.stream(mine.sorted()).boxed().toList();
    Map<Long, NeighbourList> lists = graph.fetch(friends);   // about 92 shard requests, once per session
    long[] all = lists.values().stream()
        .flatMapToLong(l -> Arrays.stream(l.sorted()))
        .sorted().distinct().toArray();
    TwoHopRing ring = new TwoHopRing(mine.member(), all);
    if (lists.size() == friends.size()) rings.put(ring);    // never cache a ring with holes
    return ring;
  }
}

public final class AdjacencyReader {
  private final List<ShardClient> shards;              // index = shard number
  private final Duration deadline;

  public AdjacencyReader(List<ShardClient> shards, Duration deadline) {
    this.shards = List.copyOf(shards); this.deadline = deadline;
  }

  public Map<Long, NeighbourList> fetch(Collection<Long> members) {
    Map<Integer, List<Long>> byShard = new HashMap<>();
    for (Long m : members) byShard.computeIfAbsent(shardOf(m), s -> new ArrayList<>()).add(m);
    List<CompletableFuture<Map<Long, long[]>>> calls = new ArrayList<>();
    for (Map.Entry<Integer, List<Long>> e : byShard.entrySet())
      calls.add(shards.get(e.getKey()).lists(e.getValue()));   // all shards asked at once
    long until = System.nanoTime() + deadline.toNanos();       // one deadline for the whole batch
    Map<Long, NeighbourList> out = new HashMap<>();
    for (CompletableFuture<Map<Long, long[]>> call : calls) {
      try {
        long left = Math.max(0, until - System.nanoTime());
        call.get(left, TimeUnit.NANOSECONDS).forEach((id, ids) -> out.put(id, new NeighbourList(id, ids)));
      } catch (TimeoutException | ExecutionException ex) {
        call.cancel(true);                             // a missing shard: callers see the gap
      } catch (InterruptedException ex) {
        Thread.currentThread().interrupt();
        break;
      }
    }
    return out;
  }

  int shardOf(long member) { return Math.floorMod(Long.hashCode(member), shards.size()); }
}` },
    conc: `<p>Many requests run through one <code>DegreeService</code> at once. It keeps no changing state of its own, and each request builds its own maps and lists.</p><p><code>NeighbourList</code> and <code>TwoHopRing</code> are records holding arrays. Java cannot make an array immutable, so the rule is a convention: nobody writes to an array after it is built. Under that rule, one cached ring can be read by every request of that viewer, from any thread, without locks.</p><p><code>RingCache</code> is shared and must be thread-safe, for example Caffeine on top of a <code>ConcurrentHashMap</code>. Two first requests from the same viewer may both build the ring. That wastes one build and is harmless, because both results are equal. If it mattered, the cache's "compute if absent" would build it once.</p><p>Freshness is handled outside Java: a consumer of the change log calls <code>evict(viewer)</code> when that viewer gains or loses a connection, so their next page builds a new ring.</p>`,
    extend: `<p>The twist "show the full path" changes one thing: the ring must remember which 1st-degree connection led to each id. That is a new ring type, such as a map from id to first hop, plus a privacy check on the path. <code>AdjacencyReader</code> and the shards do not change. Moving from hashed shards to a full graph on every server replaces only <code>AdjacencyReader</code>, because <code>DegreeService</code> depends on what it returns, not on how it gets it. This is the dependency inversion idea from [[solid]].</p><p>What we did not abstract: the meaning of degrees. There is no generic "graph query engine" here, because we only ever ask three fixed questions. A general engine would be harder to read and slower.</p>`,
    test: `<p>Build a small graph in memory: Viewer-A, A-B, B-C, C-D, and a fake <code>ShardClient</code> per shard. One behaviour per test: A is FIRST, B is SECOND, C is THIRD, D is FAR; a blocked C is FAR; a block checker that throws makes every target FAR; a shard that never answers makes its members FAR but the call still returns within the deadline; a ring built while a shard was missing is not cached, so the next call builds it again.</p><p>Test <code>sharesAny</code> on empty arrays, on arrays with only the last element shared, and on a 30,000-id hub. A load test on real shards checks 20 badges in under 50 ms at the 99th percentile with a warm ring.</p>`
  },
  twists: [
    { q: `Now it is a follow graph, like Twitter: one-way, no cap, and some accounts have 100 million followers.`, a: `Go back to the data model. Each member now has two lists, following and followers, and the edge is stored once on each side under different names. The cap is gone, so hubs dominate everything. Their follower lists must be split into chunks across machines and never walked by a search. Degree badges lose meaning, because everyone is two hops from everyone through a celebrity, so they are usually dropped. Suggestions shift from mutual friends towards "followed by people you follow", with hubs heavily down-weighted. The change log and offline job stay. See [[q:social-feed|the news feed]].` },
    { q: `Now show the full path for a 3rd-degree member: You, Ana, Ben, Cara.`, a: `Go back to the bidirectional search. We must now keep, for each id in the viewer's 2-hop ring, which 1st-degree connection led there, which doubles the cached ring. When the target's list meets the ring, we know the middle two people. Then privacy returns: every person on the path must allow being shown, and must not be in a block relation with the viewer or the target. If the first path fails that test, try another, up to a small limit. The sharding, storage and suggestion parts stay as they are.` },
    { q: `Now suggestions must react within a minute to every new connection, for everyone affected.`, a: `Go back to the suggestions decision. The nightly batch can no longer be the main engine. When Ana and Ben connect, each of Ana's 250 connections gains Ben as a candidate with one more mutual, and each of Ben's gains Ana. That is about 500 counter updates per new edge, so about 170,000 a second at our rate. A stream processor reading the change log keeps those counts per member (see [[batch-stream]]). The nightly job stays to rebuild everything from scratch and correct drift. Serving and filters do not change.` }
  ],
  pitch: `Connections are stored twice, once in each person's list, in a relational database sharded by member id. A change log copies every edge into about 100 in-memory shards of sorted neighbour lists, which serve all reads. Fan-out is the enemy: 250 people at one hop, 62,500 at two, 15 million at three. So badges use bidirectional search. Second degree is the overlap of two lists. Third degree checks the target's list against the viewer's 2-hop ring, which we build once per session by batching one request per shard and then cache. People you may know comes from a nightly job that counts mutual connections, skips hubs, adds company and school signals and stores the top 200 per member. On request we add fresh candidates and filter out blocked, connected and dismissed people. Privacy is checked on every response, never trusted to the batch job.`,
  asks: [
    { q: `Why not just use a graph database?`, a: `It would be my choice for a smaller graph with many kinds of query. At 250 billion edges it must be split across machines too, so it hits the same hop problem. Our hot queries are simple two-hop lookups, and sorted arrays in memory answer them very well.` },
    { q: `How long does building the 2-hop ring take?`, a: `About 92 parallel requests, one per shard, each returning a few lists. Within one data centre that is a few milliseconds plus the slowest shard. We do it once per session, so it is rarely on the critical path twice.` },
    { q: `What if two people both have 30,000 connections?`, a: `Then 2nd degree is a merge of two 30,000-id sorted arrays, still well under a millisecond. 3rd degree from a hub is where it hurts, so we always expand from the smaller side and accept a deadline.` },
    { q: `How do you keep the two copies of an edge consistent?`, a: `Both writes are idempotent and retried until both succeed, and the change log carries both. A daily job compares directions and repairs edges that exist only once. For a moment a badge may disagree, which is acceptable here.` },
    { q: `How would you know suggestions are good?`, a: `Measure how many shown suggestions lead to an accepted invitation, and run A/B tests on ranking changes. Also watch dismissals and reports, because a suggestion can be accurate and still unwelcome.` },
    { q: `Can suggestions reveal something private?`, a: `Yes. Suggesting someone because you share one unusual contact can expose a relationship. That is why we name only mutual connections who allow it, apply blocks at serve time, and let people dismiss or opt out.` }
  ],
  quiz: [
    { q: `Each member has about 250 connections. Roughly how many people are within 2 hops?`, o: ['About 500', 'Tens of thousands', 'About 250 million', 'About a billion'], a: 1, why: `250 times 250 is 62,500, a bit less because friends share friends. Three hops would be millions.` },
    { q: `Why store each connection twice, once per person?`, o: ['So the edge survives a disk failure', 'So each list is one read on one shard', 'Because SQL cannot index two columns', 'So connections can be counted faster'], a: 1, why: `With one row, "Ana's connections" means searching two columns on every shard. Two rows put each list on its owner's shard.` },
    { q: `How does bidirectional search find a 2nd-degree connection?`, o: ['It reads the whole graph', 'It asks the target to accept', 'It finds a shared id in both people\'s lists', 'It walks 3 hops from the viewer'], a: 2, why: `Two lists of about 250 ids, one merge. That is the whole cost.` },
    { q: `Why is "people you may know" computed by a nightly job?`, o: ['The counting is trillions of pairs', 'Most members only log in during the evening', 'Batch jobs are better at keeping data private', 'The database is read-only during the day'], a: 0, why: `The heavy counting cannot run while someone waits. Fresh candidates and filters are added on request.` },
    { q: `Ana blocked Dan this morning. Last night's suggestions list Dan for Ana. What stops him appearing?`, o: ['Nothing until tomorrow', 'The nightly job reruns', 'Dan\'s account is deleted', 'A block check on every response'], a: 3, why: `Privacy rules are applied when serving, because batch results can be a day old.` },
    { q: `Why are hubs skipped or down-weighted in the mutual-friend job?`, o: ['They are usually fake or bot accounts', 'Lots of work, little evidence', 'Their connection lists are always hidden', 'Their lists do not fit in one shard'], a: 1, why: `A member with 30,000 connections emits about 450 million pairs, and knowing the same famous person says little about knowing each other.` }
  ],
  recap: [`Estimate the fan-out per hop first. It tells you how many hops you can afford.`, `Meet in the middle: two small searches beat one huge one.`, `Store relationships on both sides so every list is a single read on one shard.`, `When the work is too big to do on request, precompute in a batch, then add a small fresh step at request time.`, `Rules that protect people, such as blocks and privacy, belong at serve time, not only in batch jobs.`, `Watch the long tail: one huge node or one slow shard decides your worst latency.`, `Choose the tool from the queries and numbers, not from the shape of the data.`],
  sources: [
    { t: 'System Design Primer: Data structures for a social network', u: 'https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/social_graph/README.md' },
    { t: 'LinkedIn Engineering: LIquid, the soul of a new graph database, part 1', u: 'https://www.linkedin.com/blog/engineering/graph-systems/liquid-the-soul-of-a-new-graph-database-part-1' },
    { t: 'LinkedIn Engineering: How LIquid connects everything', u: 'https://www.linkedin.com/blog/engineering/graph-systems/how-liquid-connects-everything-so-our-members-can-do-anything' },
    { t: 'TAO: Facebook\'s distributed data store for the social graph (USENIX ATC 2013)', u: 'https://www.usenix.org/conference/atc13/technical-sessions/presentation/bronson' }
  ]
});
