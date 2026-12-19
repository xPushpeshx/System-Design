SD.q({
  id: 'nested-comments',
  story: `Think of a family tree drawn on a long roll of paper. Every person points to one parent, so the tree is easy to write down. Reading it is harder: to show one branch neatly you must find the children of the children of the children, and if the roll is very long you cannot unroll all of it on the table at once. Nested comments are the same. Storing "this is a reply to comment 42" is trivial. Showing a big thread quickly, in a sensible order, one screen at a time, is the real work.`,
  core: `A relational table is flat and a thread is a tree. The hard parts are reading a whole branch without hundreds of queries, choosing which few hundred of possibly 50,000 comments to show first, ranking replies fairly when some have 2 votes and others 2,000, and keeping all of this fast on the few threads that everyone is reading at the same moment.`,
  clarify: [
    { q: `How big do threads get?`, a: `Most have under 100 comments. A few have 50,000 or more.`, why: `The typical thread can be loaded whole. The rare giant one decides the design, because it is also the one everybody is reading. We must handle both without two separate systems.` },
    { q: `How deep can replies go?`, a: `No hard limit in storage. We show about 8 levels, then a "continue this thread" link.`, why: `Deep chains break narrow phone screens and make one page load unbounded. A display limit keeps every page small, while the data keeps the full depth.` },
    { q: `Which sort orders do we need?`, a: `Best, top and new. Best is the default.`, why: `New only needs the creation time. Best needs a score per comment that changes with every vote. That is where most of the write traffic and caching effort goes.` },
    { q: `Must vote counts be exact and instant?`, a: `Your own vote must show at once. The public count may be a few seconds behind.`, why: `"A few seconds behind" lets us count votes in batches through a queue instead of updating a hot row thousands of times a second.` },
    { q: `What happens when someone deletes a comment that has replies?`, a: `The replies stay. The deleted comment shows as "[deleted]".`, why: `So we never really delete the row. A hard delete would leave replies pointing to a parent that no longer exists.` },
    { q: `Can a comment move to another parent or another post?`, a: `No. Once posted, its place in the tree is fixed.`, why: `This removes the main weakness of several tree models, which is moving a whole branch. It is a big simplification, so ask.` },
    { q: `How much traffic comes from logged-out readers?`, a: `Most of the reads on popular threads.`, why: `Logged-out readers all see the same page, so we can cache the finished page for a few seconds. Logged-in readers need their own votes shown on top.` }
  ],
  fr: [`Post a top-level comment or a reply to any comment.`, `Show a thread as a tree, sorted by best, top or new.`, `Load more replies, and continue deep branches, a piece at a time.`, `Vote up or down, change the vote, or take it back.`, `Delete your own comment while keeping the replies under it readable.`],
  out: [`Spam detection and moderator tools`, `Search inside comments (see [[q:search-engine|search]])`, `Notifications when someone replies (see [[q:notification-system|notifications]])`, `Comments appearing live without a refresh (see [[q:live-comments|live comments]])`],
  nfr: [
    { k: 'Thread load time', v: 'First page in under 200 ms at the server for 99% of requests', why: 'People open a thread to read. A slow comments section loses readers, and the biggest threads are the most read.' },
    { k: 'Own actions visible', v: 'Your new comment and your vote appear immediately for you', why: 'If you post and your reply is missing, you post it again. Everyone else may see it a few seconds later.' },
    { k: 'Score freshness', v: 'Public counts and order within about 10 seconds', why: 'Nobody can tell whether a count is 10 seconds old. This slack pays for batching and caching.' },
    { k: 'Availability', v: '99.9% for reading threads', why: 'About 9 hours of downtime a year. Reading matters most, so it must keep working from cache even if writes are briefly paused.' }
  ],
  est: {
    inputs: [
      { k: 'comments', l: 'New comments per day', v: 5e6, min: 1e4, max: 1e9 },
      { k: 'votes', l: 'Votes per comment', v: 10, min: 1, max: 1000 },
      { k: 'views', l: 'Thread page loads per day', v: 2e8, min: 1e5, max: 1e11 },
      { k: 'bytes', l: 'Bytes per comment with its text', v: 1000, min: 200, max: 10000, u: 'B' },
      { k: 'depth', l: 'Average depth of a comment', v: 3, min: 1, max: 50 },
      { k: 'big', l: 'Comments in the biggest thread', v: 50000, min: 100, max: 1e7 }
    ],
    rows: [
      { l: 'Comments written per second', f: v => v.comments / 86400, n: 'A day is 86,400 seconds. One database handles this easily.' },
      { l: 'Votes per second', f: v => v.comments * v.votes / 86400, n: 'Ten times the comment rate. Each vote changes a score, so this is the busiest write.' },
      { l: 'Thread page loads per second, at peak', f: v => v.views / 86400 * 3, n: 'Three times the average for the busy hour. Reads beat writes by about 40 to 1.' },
      { l: 'Comment storage over five years', f: v => v.comments * 365 * 5 * v.bytes, u: 'B', n: 'Too much for one comfortable server, so we split by post.' },
      { l: 'Closure table rows over five years', f: v => v.comments * 365 * 5 * (v.depth + 1), n: 'One row for each ancestor, plus one for the comment itself. Compare with the number of comments.' },
      { l: 'Biggest thread, sent with all its text', f: v => v.big * v.bytes, u: 'B', n: 'Far too much for one page load. This is why we page.' },
      { l: 'Biggest thread, skeleton only', f: v => v.big * 40, u: 'B', n: 'About 40 bytes per comment: id, parent id, score, time, status. Small enough to cache and sort in memory.' }
    ],
    so: `At the default numbers, writes are small: about 60 comments and 580 votes a second. Reads are about 2,300 thread pages a second and near 7,000 at peak. Nine terabytes over five years needs a few shards, split by post so a thread lives in one place. Two numbers steer the design. A closure table would hold about 36 billion rows, four for every comment. And sending a 50,000-comment thread whole would be 50 MB, while its <b>skeleton</b> of ids and scores is only 2 MB. So we keep the skeleton in memory and fetch text only for what is on screen.`
  },
  api: [
    { sig: `GET /v1/posts/{postId}/comments?sort=best&limit=200\n-> 200 { "comments": [ { "id": "c1", "parentId": null, "depth": 0,\n      "body": "...", "author": "ana", "score": 412, "myVote": 1,\n      "replies": [ ... ] } ],\n    "more": [ { "parentId": "c1", "count": 37, "ids": ["c88","c91", ...] } ] }`, d: `The first page of a thread, already shaped as a tree. Where we stopped early, a <code>more</code> stub says how many replies are hidden and carries their ids in display order.` },
    { sig: `POST /v1/posts/{postId}/comments/more\n{ "ids": ["c88","c91","c97"], "sort": "best" }\n-> 200 { "comments": [ ... ], "more": [ ... ] }`, d: `Loads the replies behind a stub. Asking by id, not by "page 2", means the result does not shift when votes reorder the thread in between.` },
    { sig: `GET /v1/comments/{id}/thread?sort=best\n-> 200 { "comments": [ ... ] }`, d: `"Continue this thread": the subtree under one deep comment, shown as if that comment were the top.` },
    { sig: `POST /v1/posts/{postId}/comments\n{ "parentId": "c1", "body": "..." }\n-> 201 { "id": "c205", "depth": 1 }`, d: `Adds a comment. Returns <code>404</code> if the parent is not in this post, and <code>410 Gone</code> if the parent was removed and replies are closed.` },
    { sig: `PUT /v1/comments/{id}/vote\n{ "value": 1 }      // 1 up, -1 down, 0 none\n-> 204`, d: `Sets your vote. It is a PUT that sets a value, not "add one", so a double click or a retry gives the same result. This is [[idempotency]] by design.` },
    { sig: `DELETE /v1/comments/{id}\n-> 204`, d: `Soft delete: the text and author are cleared and the row stays, so replies keep their parent.` }
  ],
  data: [
    { t: 'comments', store: 'PostgreSQL, sharded by post_id', cols: [['id', 'bigint, primary key', 'From an id generator, roughly time-ordered (see [[q:unique-id|unique IDs]])'], ['post_id', 'bigint', 'Shard key. Every comment knows its thread.'], ['parent_id', 'bigint, null', 'Null for a top-level comment'], ['path', 'text', 'Ids from the top, such as 1/2/3. Used for subtree reads.'], ['depth', 'smallint'], ['author_id', 'bigint'], ['body', 'text'], ['status', 'live, deleted or removed'], ['ups, downs', 'int', 'Copied from the votes table in batches'], ['best', 'real', 'Wilson lower bound, recomputed when votes change'], ['created_at', 'timestamp']], why: `Index <code>(post_id)</code> loads a whole thread in one range read on one shard. Storing <code>post_id</code> on every row, not only on top-level comments, is a small piece of [[denormalization]] that removes almost every recursive query.` },
    { t: 'votes', store: 'Same database, sharded by post_id', cols: [['post_id', 'bigint', 'Shard key, same as the comments'], ['comment_id', 'bigint'], ['user_id', 'bigint', 'Primary key is (comment_id, user_id)'], ['value', 'smallint', '1 or -1; the row is deleted for 0'], ['updated_at', 'timestamp']], why: `The truth about who voted what. One row per person per comment makes double votes impossible. An index on (post_id, user_id) answers "my votes in this thread" on one shard. The counts in <code>comments</code> are a copy that can always be rebuilt from here.` },
    { t: 'thread skeleton', store: 'Redis, one key per post', cols: [['key', 'thread:{post_id}'], ['value', 'packed array', 'For each comment: id, parent id, best, ups minus downs, created_at, status'], ['version', 'int', 'Bumped on every change, used in page cache keys']], why: `About 40 bytes per comment. It holds everything needed to sort and choose what to show, and nothing needed to display it. Text comes later, only for the chosen ids. See [[caching]].` }
  ],
  evolve: [
    { n: 'One table with parent_id, recursive query', how: `Each comment row points to its parent. To show a thread, a recursive query starts from the top-level comments and adds one level of replies per round.`, breaks: `Fine for a small forum. On a big thread the query returns tens of thousands of rows with all their text, then the app throws most of them away. Sorting "best" at every level inside SQL is also awkward.` },
    { n: 'Load the thread by post_id and build the tree in code', how: `Every row also stores <code>post_id</code>. One indexed query fetches the whole thread, and the app links children to parents in memory and sorts each list. No recursion at all.`, breaks: `A 50,000-comment thread is 50 MB of text on every page load, and the busiest threads are exactly the biggest ones.` },
    { n: 'Split the skeleton from the text, and page', how: `First read only ids, parents and scores, choose about 200 comments to show, then fetch text for those 200. Where a list is cut, return a "more" stub holding the remaining ids. Stop at depth 8 with "continue this thread".`, breaks: `Each page load still reads the skeleton from the database, and every vote updates a row in the hottest thread on the site.` },
    { n: 'Cache skeletons and pages, count votes in batches', how: `Keep each thread's skeleton in Redis and cache the finished first page for logged-out readers for a few seconds. Votes are recorded at once, and a worker adds them up through a queue and refreshes the scores every few seconds. Comments are [[sharding|sharded]] by post.`, breaks: `Good for a large site. A thread with millions of comments would make even the skeleton too big for one key. See the twists.` }
  ],
  diagram: {
    nodes: [
      { id: 'user', l: 'Browser or app', kind: 'client', c: 0, r: 1, d: `Shows the tree, keeps your own votes and new comments on screen immediately, and asks for more replies by id.`, x: `One reader is affected. Nothing to do.` },
      { id: 'lb', l: 'Load balancer', kind: 'lb', c: 1, r: 1, d: `Spreads requests over the comment service copies and drops copies that fail health checks.`, x: `Run at least two. A managed cloud load balancer does this for you.` },
      { id: 'api', l: 'Comment service', kind: 'service', c: 2, r: 1, d: `Builds the tree from the skeleton, sorts it, picks what fits on one page, fetches text for those ids and adds the reader's own votes. Stateless, so any copy can serve any request.`, x: `The load balancer sends traffic to the other copies.` },
      { id: 'cache', l: 'Thread cache\n(Redis)', kind: 'cache', c: 3, r: 0, d: `Holds skeletons of active threads, comment text by id, and finished first pages for logged-out readers.`, x: `Every load falls to the database. Small threads cope. For big ones, let only one request per thread rebuild the skeleton while the others wait.` },
      { id: 'cdb', l: 'Comments DB\n(by post_id)', kind: 'db', c: 3, r: 1, d: `The source of truth for comments, split by post so a whole thread is one range read on one shard.`, x: `A replica is promoted within a minute. Cached threads stay readable; new comments fail meanwhile.` },
      { id: 'votes', l: 'Votes table', kind: 'db', c: 2, r: 2, d: `One row per person per comment. Answers "did I vote on these 200 comments?" and is the truth for every count.`, x: `Voting fails and shows an error. Reading threads still works.` },
      { id: 'q', l: 'Vote queue', kind: 'queue', c: 3, r: 2, d: `Carries small "this comment changed by +1 up, -1 down" messages so the vote request does not wait for counting.`, x: `Scores stop moving. Votes are safe in the votes table, and a recount job can rebuild the totals.` },
      { id: 'worker', l: 'Score worker', kind: 'worker', c: 4, r: 1, d: `Adds up a few seconds of vote changes per comment, writes new counts and best scores once, and patches the cached skeleton.`, x: `Messages wait in the queue. When it restarts, it catches up.` }
    ],
    edges: [['user', 'lb', 'HTTPS'], ['lb', 'api'], ['api', 'cache', 'skeleton'], ['api', 'cdb', 'text, insert'], ['api', 'votes', 'upsert vote'], ['api', 'q', 'vote change', 1], ['q', 'worker', 'batch', 1], ['worker', 'cdb', 'new scores'], ['worker', 'cache', 'patch']],
    flows: [
      { n: 'Open a thread', steps: [['user', 'lb', 'The reader opens a post with 12,000 comments, sorted by best.'], ['lb', 'api', 'Any copy of the comment service takes the request.'], ['api', 'cache', 'It reads the thread skeleton from Redis: 12,000 entries of ids and scores, about 480 KB.'], ['api', 'cdb', 'Only on a cache miss, it loads the skeleton from the post\'s shard with one indexed query and stores it.'], ['api', 'cache', 'It sorts in memory, picks about 200 comments, and fetches their text by id. Misses come from the database.'], ['api', 'votes', 'For a logged-in reader, it asks which of those 200 they voted on, to colour the arrows.'], ['user', 'lb', 'The reader gets a tree with "load more" stubs. Logged-out readers get a cached copy of the same page.']] },
      { n: 'Vote', steps: [['user', 'lb', 'The reader clicks the up arrow. The app turns it orange at once.'], ['lb', 'api', 'The service receives "set my vote on c42 to 1".'], ['api', 'votes', 'It upserts the row. If the old value was -1, the change is +1 up and -1 down.'], ['api', 'q', 'It sends that change to the queue and returns 204 without waiting.'], ['q', 'worker', 'The worker collects all changes for the next few seconds.'], ['worker', 'cdb', 'It writes the new ups, downs and best score for c42 once.'], ['worker', 'cache', 'It patches c42 in the cached skeleton, so the next page load sorts it correctly.']] },
      { n: 'Reply', steps: [['user', 'lb', 'The reader replies to comment c42.'], ['lb', 'api', 'The service checks the parent is in this post and not removed.'], ['api', 'cdb', 'It inserts the row with post_id, parent_id, path and depth copied from the parent plus one.'], ['api', 'cache', 'It appends the new comment to the cached skeleton, or deletes the key if that fails.'], ['user', 'lb', 'The app shows the reply under c42 immediately, without waiting for any cache.']] }
    ]
  },
  deep: [
    { t: 'Five ways to store a tree, on one small thread', h: `<p>One post, five comments. 1 and 4 are top-level, 2 and 5 reply to 1, and 3 replies to 2. Here is what each model stores for comment 3.</p><table><thead><tr><th>Model</th><th>Stored for 3</th><th>All replies under 1</th><th>Add a reply</th></tr></thead><tbody><tr><td>Adjacency list</td><td><code>parent_id = 2</code></td><td>Recursive query, one level per round</td><td>1 row</td></tr><tr><td>Materialised path</td><td><code>path = 1/2/3</code></td><td><code>path LIKE '1/%'</code>, indexed and already in display order</td><td>1 row, parent's path plus own id</td></tr><tr><td>Nested sets</td><td><code>lft 3, rgt 4</code></td><td><code>lft BETWEEN 1 AND 8</code></td><td>Renumber everything to the right</td></tr><tr><td>Closure table</td><td>(1,3,2), (2,3,1), (3,3,0)</td><td>Join on <code>ancestor = 1</code></td><td>Depth + 1 rows</td></tr></tbody></table><p><b>Nested sets</b> number each comment on the way into and out of a walk of the tree: 1 is (1, 8), 2 is (2, 5), 3 is (3, 4), 5 is (6, 7), 4 is (9, 10). Everything under a comment has numbers inside its pair. Reads are elegant, but one new reply under 2 shifts every number after 5, so on a busy thread each reply rewrites much of the thread.</p><p>The <b>closure table</b> keeps one row per (ancestor, descendant, distance). It answers "all ancestors" and "all descendants" with one join, but costs about four rows per comment at our depth. Because comments never move, path and closure lose their usual weakness, which is moving a branch.</p>`, code: `-- Adjacency list: all replies under comment 1, with a recursive CTE\nWITH RECURSIVE sub AS (\n  SELECT id, parent_id, 0 AS lvl FROM comments WHERE id = 1\n  UNION ALL\n  SELECT c.id, c.parent_id, s.lvl + 1\n  FROM comments c JOIN sub s ON c.parent_id = s.id   -- one level per round\n  WHERE s.lvl < 8                                    -- stop runaway depth\n)\nSELECT * FROM sub;` },
    { t: 'Why we rarely need a tree query', h: `<p>All four models answer "give me the subtree under X" inside the database. But the question we ask most is "give me the whole thread", and the thread is already a natural group: every comment belongs to one post. Put <code>post_id</code> on every row, index it, and one range read returns the whole thread from one shard. Building the tree from a flat list is a few lines of code and takes about a millisecond for 10,000 comments.</p><p>So the plan is an adjacency list plus <code>post_id</code>, plus a <code>path</code> column for one job: "continue this thread" on a giant post, where loading the subtree by path prefix is cheaper than loading 50,000 skeleton entries. The path also gives depth for free.</p><p>Keep the recursive query in your pocket. It is the right tool for a small forum, and it is how you answer "show me this comment and everything above it" for a permalink when no cache is warm.</p>`, code: `// rows: flat list from the skeleton, any order\nfunction buildTree(rows, sortKey) {\n  const byId = new Map(rows.map(r => [r.id, { ...r, replies: [] }]));\n  const roots = [];\n  for (const n of byId.values()) {\n    const parent = byId.get(n.parentId);\n    (parent ? parent.replies : roots).push(n);   // orphans become roots\n  }\n  const sortAll = list => { list.sort((a, b) => b[sortKey] - a[sortKey]); list.forEach(n => sortAll(n.replies)); };\n  sortAll(roots);\n  return roots;\n}` },
    { t: 'Sorting by best: the Wilson lower bound, simply', h: `<p>Two obvious scores are wrong. <b>Ups minus downs</b> puts a 5,500 up, 4,500 down comment (55% liked) above a 600 up, 400 down one (60% liked). <b>Percentage liked</b> puts a comment with 2 ups and 0 downs (100%) above one with 90 ups and 10 downs (90%), though two votes prove almost nothing.</p><p>The fix asks: "given these votes, what is the <em>lowest</em> share of readers who probably like this comment?" Few votes means a wide range of possible truths, so the cautious low end is low. Many votes narrow the range, so the low end rises towards the real share. With 95% confidence, 2 ups and 0 downs scores about 0.34, while 90 ups and 10 downs scores about 0.83. The well-tested comment wins, and the new one can still climb as votes arrive.</p><p>Reddit's open-source code calls this the confidence sort and uses a lower confidence of 80%, which is gentler on new comments. The score depends only on ups and downs, not time, so we compute it when votes change and store it. <b>New</b> sorts by <code>created_at</code> and needs nothing extra.</p>`, code: `// Lower bound of the Wilson score interval. z = 1.96 for 95%, 1.28 for 80%.\nfunction best(ups, downs, z = 1.96) {\n  const n = ups + downs;\n  if (n === 0) return 0;\n  const p = ups / n;\n  const centre = p + z * z / (2 * n);\n  const spread = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));\n  return (centre - spread) / (1 + z * z / n);\n}\n// best(2, 0)  -> 0.34      best(90, 10) -> 0.83` },
    { t: 'Paging a huge or very deep thread, and deleted parents', h: `<p>One page holds about 200 comments. The service walks the sorted tree and spends that budget: up to 20 top-level comments, then at each level only the first few replies (say 5, then 3, then 2), and nothing below depth 8. Wherever it stops, it emits a stub: "37 more replies" with the next ids in sorted order. A depth cut becomes a "continue this thread" link to that comment.</p><p>Why ids and not <code>?page=2</code>? Scores change between your two clicks. With offsets, a comment that rose would appear twice and one that fell would be skipped. The stub freezes the list you were offered. Offsets or a keyset cursor such as <code>(created_at, id)</code> are fine only for "new" on a flat list, because that order never changes.</p><p><b>Deleted parents.</b> A soft delete clears the text and author and sets <code>status = deleted</code>. When building the page, a deleted comment with live replies shows as "[deleted]" so the conversation still makes sense. A deleted comment with no live replies is simply left out. Moderator removal works the same way with a different label.</p>` },
    { t: 'Votes and hot threads', h: `<p>A vote does two things with different deadlines. The voter must see it now, and it must never be counted twice: the <code>votes</code> row, keyed by (comment, user), handles both. The public count can wait a few seconds: a change message goes to a [[message-queues|queue]], and a worker sums changes per comment and writes each comment once. On a thread getting 2,000 votes a second, that turns 2,000 row updates into a handful.</p><p>Hot threads are a read problem. Three layers help:</p><ul><li><b>Skeleton in Redis</b>, patched by the worker every few seconds rather than rebuilt on every vote.</li><li><b>Finished first page</b> per sort order for logged-out readers, cached for 10 to 30 seconds under a key that includes the skeleton version. Thousands of readers share one build.</li><li><b>Comment text by id</b>, which almost never changes and caches very well.</li></ul><p>A logged-in reader gets the same cached page plus one small query for their own votes on those 200 ids. Their own new comment is added by the app straight away, so they never wait for a cache to refresh. See [[cache-invalidation]] for the stampede risk when a hot key expires.</p>` }
  ],
  decisions: [
    { q: `How do we store the tree?`, options: [{ n: 'Adjacency list plus post_id and path', good: 'One-row inserts. Whole thread in one query. Subtree by path prefix.', bad: 'Path and depth are copies that must be set correctly on insert.' }, { n: 'Nested sets', good: 'Very fast subtree reads.', bad: 'One reply renumbers much of the thread. Terrible for busy threads.' }, { n: 'Closure table', good: 'Any ancestor or descendant question is one join.', bad: 'About four rows per comment, and a second table to keep correct.' }], pick: 0, why: `Our main read is "the whole thread", which post_id answers without any tree query. Inserts must stay cheap because comments arrive constantly. The path covers the one subtree query we need.`, flip: `If items moved between parents often, or you asked "all ancestors" constantly, as in a folder tree or an organisation chart, a closure table would earn its rows.` },
    { q: `Where do we build and sort the tree?`, options: [{ n: 'In SQL, per page load', good: 'No extra cache. Always fresh.', bad: 'Recursive queries with sorting at every level are slow and hard to page.' }, { n: 'In the service, from a cached skeleton', good: 'One small read, sorting in memory, text only for what is shown.', bad: 'The skeleton must be kept up to date and can be a few seconds stale.' }], pick: 1, why: `The skeleton of even a 50,000-comment thread is about 2 MB, and sorting it in memory takes milliseconds. Fetching text for 200 comments instead of 50,000 is the real saving.`, flip: `For a small forum with a few hundred comments per thread, sort in SQL and skip the skeleton cache.` },
    { q: `How do vote counts get updated?`, options: [{ n: 'Update the comment row on each vote', good: 'Exact at once.', bad: 'A hot thread fights over a few rows thousands of times a second.' }, { n: 'Record the vote now, count in batches', good: 'Voter sees it immediately. One write per comment every few seconds.', bad: 'Public counts lag a few seconds. A queue and a worker to run.' }], pick: 1, why: `We agreed public counts may be 10 seconds behind. The votes table still guarantees one vote per person, so nothing is lost.`, flip: `At a few votes a second, update the row in the same transaction and skip the queue.` },
    { q: `How does "load more" ask for the next replies?`, options: [{ n: 'Offset (page 2)', good: 'Simplest to build.', bad: 'Duplicates and gaps when scores change between clicks.' }, { n: 'Keyset cursor', good: 'Stable for a fixed order such as time.', bad: 'Still shifts when the sort key itself changes, as best does.' }, { n: 'Stub with the remaining ids', good: 'Exactly what the reader was offered, whatever votes do.', bad: 'Stubs carry lists of ids, and those comments may be deleted meanwhile.' }], pick: 2, why: `"Best" order moves all the time. Freezing the list of ids is the only way the second click continues the first.`, flip: `For the "new" sort on a flat list, a keyset cursor on (created_at, id) is simpler and just as correct.` }
  ],
  failures: [
    { if: `A news megathread reaches 200,000 comments and 5,000 readers a second.`, then: `The skeleton is 8 MB and changes constantly. Do not rebuild per request: patch it every few seconds, cache the finished first page per sort for logged-out readers, and cap how many readers may rebuild it at once. Readers see order a few seconds old, which nobody notices.` },
    { if: `Redis loses the skeleton of a hot thread.`, then: `Hundreds of requests miss together and all run the same big query. Let one request per post rebuild it while the others wait briefly or get a slightly older page.` },
    { if: `The vote worker falls behind.`, then: `Scores and order freeze, but every vote is safe in the votes table. The worker catches up from the queue. A nightly recount from the votes table fixes any drift in the copied counts.` },
    { if: `A parent is deleted while someone is writing a reply.`, then: `The insert checks the parent's status in the same transaction. A user delete still allows replies under "[deleted]". A moderator removal can close the branch and return <code>410</code>.` },
    { if: `The shard holding a hot post fails.`, then: `A replica is promoted, usually within a minute. Reading continues from cached skeletons, pages and text. Posting and voting on that post fail until promotion finishes.` },
    { if: `A user double-clicks the up arrow, or the app retries after a timeout.`, then: `The PUT sets the vote to 1 twice. The second time nothing changes and no change message is sent, so the count stays right.` }
  ],
  mistakes: [
    { m: `Running one query per comment to fetch its replies.`, fix: `That is thousands of queries per page. Load the thread by post_id in one query and build the tree in code.` },
    { m: `Hard-deleting a comment that has replies.`, fix: `Soft delete. Keep the row, clear the text, and show "[deleted]" if anything hangs under it.` },
    { m: `Sorting by ups minus downs, or by percentage liked.`, fix: `Use the Wilson lower bound, which rewards a high share of likes only when there are enough votes to trust it.` },
    { m: `Paging "best" with OFFSET.`, fix: `Scores move between clicks. Hand out the remaining ids in a stub.` },
    { m: `Choosing nested sets because the reads look elegant.`, fix: `Count the writes. Comments are written constantly, and nested sets renumber on every insert.` },
    { m: `Updating counters on the comment row inside every vote request.`, fix: `Record the vote, then count in batches. Ask which number the user is actually waiting for.` }
  ],
  lld: {
    zoom: `We open the <b>Comment service</b> box, and inside it the read path: turning a flat skeleton of 12,000 entries into one page of about 200 comments shaped as a tree. This is where the tricky rules live: sort order, the per-level and total budget, the depth cut, "load more" stubs that freeze the order, and deleted comments that must stay when they have live replies. Redis, the comment shards and the votes table stay outside behind two small interfaces. The vote path is simple by comparison and is not shown.`,
    flow: [
      `<code>ThreadService.firstPage(postId, BEST, viewerId)</code> asks <code>SkeletonStore.load(postId)</code> for the skeleton: a list of <code>SkeletonEntry</code> records (id, parent, depth, best, score, time, status). Redis answers; on a miss, one indexed query on the post's shard does.`,
      `It creates a <code>PageBuilder(skeleton, BEST)</code>. The constructor groups entries by parent, sorts every sibling list with <code>SortOrder.BEST.comparator()</code>, and works out which comments are visible: live ones, plus deleted ones that still have a live reply below them.`,
      `<code>build(List.of(), 0)</code> chooses what to show, breadth first: all top-level comments up to 20, then up to 5 replies under each, then 3, then 2, until 200 are chosen or depth 8 is reached. Breadth first means the first long argument cannot eat the whole page.`,
      `It then assembles <code>PageNode</code>s. Under each parent, chosen children become nodes and the rest become one <code>MoreStub</code> with their ids in display order. A node at depth 8 with replies gets <code>continueThread = true</code>.`,
      `<code>ThreadService</code> collects the chosen ids and calls <code>CommentStore.bodies</code> for their text, and, for a logged-in reader, <code>CommentStore.myVotes</code> for the arrows. Deleted nodes are shown as "[deleted]".`,
      `"Load more" calls <code>ThreadService.more(postId, ids, BEST, viewerId)</code>. It builds with <code>build(ids, depth)</code>: the ids keep the order from the stub, so votes in between cannot cause duplicates or gaps. The reply limits count from where this piece starts, so up to 20 hidden replies appear, while the depth cut still uses the real depth. "Continue this thread" starts at level 0, as a fresh view.`
    ],
    classes: [
      { n: 'ThreadService', kind: 'class', role: `The entry point. Loads the skeleton, asks a PageBuilder for the shape, then fills in text and the reader's own votes.`, has: ['SkeletonStore skeletons', 'CommentStore comments'], does: ['ThreadPage firstPage(long postId, SortOrder sort, Long viewerId)', 'ThreadPage more(long postId, List<Long> ids, SortOrder sort, Long viewerId)', 'ThreadPage continueThread(long commentId, SortOrder sort, Long viewerId)'] },
      { n: 'PageBuilder', kind: 'class', role: `Decides the shape of one page from the skeleton. Pure logic, no I/O. Built once per skeleton version and sort, then only read.`, has: ['Map<Long, SkeletonEntry> byId', 'Map<Long, List<SkeletonEntry>> children', 'Set<Long> visible'], does: ['PageNode build(List<Long> firstLevel, int startLevel)'] },
      { n: 'SkeletonEntry', kind: 'record', role: `About 40 bytes per comment: everything needed to sort and choose, nothing needed to display. <code>parentId</code> 0 means top level.`, has: ['long id', 'long parentId', 'int depth', 'double best', 'int score', 'long createdAt', 'CommentStatus status'] },
      { n: 'CommentStatus', kind: 'enum', role: `Live, deleted by the author, or removed by a moderator. Rows are never hard-deleted, so replies keep their parent.`, has: ['LIVE, DELETED, REMOVED'] },
      { n: 'SortOrder', kind: 'enum', role: `Best, top and new, each with its comparator. Ties are broken by id, so the same skeleton always gives the same page.`, has: ['Comparator<SkeletonEntry> order'], does: ['Comparator<SkeletonEntry> comparator()'] },
      { n: 'PageNode', kind: 'record', role: `One comment on the page with its chosen replies, an optional stub for the rest, and a flag for "continue this thread".`, has: ['long id', 'CommentStatus status', 'List<PageNode> replies', 'MoreStub more (may be null)', 'boolean continueThread'] },
      { n: 'MoreStub', kind: 'record', role: `"37 more replies": the parent and the remaining ids in the order the reader was offered.`, has: ['long parentId', 'List<Long> ids'], does: ['int count()'] },
      { n: 'SkeletonStore', kind: 'interface', role: `Cache-aside over Redis and the comment shard. Also returns a version, used in the key of cached pages.`, does: ['List<SkeletonEntry> load(long postId)', 'long version(long postId)'] },
      { n: 'CommentStore', kind: 'interface', role: `Reads by id from the post's shard: text for the chosen comments and the reader's votes on them.`, does: ['Map<Long, String> bodies(long postId, Collection<Long> ids)', 'Map<Long, Integer> myVotes(long postId, long userId, Collection<Long> ids)'] }
    ],
    patterns: [
      { p: '[[behavioural-patterns|Strategy]]', where: 'SortOrder, an enum whose values carry a comparator', why: `Best, top and new are three strategies for one decision. The "hot" twist is one more enum value with its comparator, and <code>PageBuilder</code> does not change.` },
      { p: '[[creational-patterns|Builder]]', where: 'PageBuilder assembling PageNode trees', why: `The page is built in two passes (choose, then assemble), and the result is an immutable tree of records. The caller never sees a half-built page.` },
      { p: '[[testable-code|Dependency injection]]', where: 'SkeletonStore and CommentStore into ThreadService', why: `<code>PageBuilder</code> needs no fakes at all, because it takes a list and returns a tree. The service needs two small fakes. Most tests never touch Redis.` }
    ],
    code: { lang: 'Java 21', src: `public record SkeletonEntry(long id, long parentId, int depth, double best, int score,
                            long createdAt, CommentStatus status) {}       // parentId 0 = top level
public record PageNode(long id, CommentStatus status, List<PageNode> replies, MoreStub more, boolean continueThread) {}
public record MoreStub(long parentId, List<Long> ids) { public int count() { return ids.size(); } }

public enum SortOrder {
  BEST(Comparator.comparingDouble(SkeletonEntry::best).reversed()),
  TOP(Comparator.comparingInt(SkeletonEntry::score).reversed()),
  NEW(Comparator.comparingLong(SkeletonEntry::createdAt).reversed());

  private final Comparator<SkeletonEntry> order;
  SortOrder(Comparator<SkeletonEntry> order) { this.order = order.thenComparingLong(SkeletonEntry::id); }
  public Comparator<SkeletonEntry> comparator() { return order; }
}

public final class PageBuilder {
  private static final int BUDGET = 200;                   // comments per page
  private static final int MAX_DEPTH = 8;                  // deeper: "continue this thread"
  private static final int[] PER_LEVEL = {20, 5, 3, 2};    // replies per parent by level; deeper uses 2
  private final Map<Long, SkeletonEntry> byId = new HashMap<>();
  private final Map<Long, List<SkeletonEntry>> children = new HashMap<>();
  private final Set<Long> visible = new HashSet<>();

  public PageBuilder(List<SkeletonEntry> skeleton, SortOrder sort) {
    for (SkeletonEntry e : skeleton) {
      byId.put(e.id(), e);
      children.computeIfAbsent(e.parentId(), k -> new ArrayList<>()).add(e);
    }
    children.values().forEach(list -> list.sort(sort.comparator()));
    List<SkeletonEntry> deepestFirst = new ArrayList<>(skeleton);
    deepestFirst.sort(Comparator.comparingInt(SkeletonEntry::depth).reversed());
    for (SkeletonEntry e : deepestFirst)                   // children are decided before their parents
      if (e.status() == CommentStatus.LIVE || visible.contains(e.id())) {
        visible.add(e.id());
        visible.add(e.parentId());                         // keep a deleted parent as "[deleted]"
      }
  }

  /** firstLevel: ids from a stub, in the order offered; empty means the top of the thread. */
  public PageNode build(List<Long> firstLevel, int startLevel) {
    List<SkeletonEntry> start = firstLevel.isEmpty() ? visibleChildren(0L)
        : firstLevel.stream().map(byId::get).filter(e -> e != null && visible.contains(e.id())).toList();
    Set<Long> chosen = choose(start, startLevel);
    List<PageNode> top = new ArrayList<>();
    List<Long> leftOut = new ArrayList<>();
    for (SkeletonEntry e : start) {
      if (chosen.contains(e.id())) top.add(assemble(e, startLevel, chosen));
      else leftOut.add(e.id());
    }
    return new PageNode(0, CommentStatus.LIVE, top, leftOut.isEmpty() ? null : new MoreStub(0, leftOut), false);
  }

  /** Breadth first, so the first long argument cannot use up the whole budget. */
  private Set<Long> choose(List<SkeletonEntry> start, int startLevel) {
    record Group(List<SkeletonEntry> siblings, int level) {}
    Set<Long> chosen = new HashSet<>();
    ArrayDeque<Group> queue = new ArrayDeque<>(List.of(new Group(start, startLevel)));
    while (!queue.isEmpty() && chosen.size() < BUDGET) {
      Group g = queue.poll();
      int limit = PER_LEVEL[Math.min(g.level() - startLevel, PER_LEVEL.length - 1)]; // "more": 20 again
      for (SkeletonEntry e : g.siblings().subList(0, Math.min(limit, g.siblings().size()))) {
        if (chosen.size() == BUDGET) break;
        chosen.add(e.id());
        if (g.level() + 1 < MAX_DEPTH) queue.add(new Group(visibleChildren(e.id()), g.level() + 1));
      }
    }
    return chosen;
  }

  private PageNode assemble(SkeletonEntry e, int level, Set<Long> chosen) {
    List<SkeletonEntry> kids = visibleChildren(e.id());
    boolean cut = level + 1 >= MAX_DEPTH && !kids.isEmpty();            // "continue this thread"
    List<PageNode> replies = new ArrayList<>();
    List<Long> leftOut = new ArrayList<>();
    if (!cut) for (SkeletonEntry k : kids) {
      if (chosen.contains(k.id())) replies.add(assemble(k, level + 1, chosen));
      else leftOut.add(k.id());                                         // display order, for "load more"
    }
    return new PageNode(e.id(), e.status(), replies, leftOut.isEmpty() ? null : new MoreStub(e.id(), leftOut), cut);
  }

  private List<SkeletonEntry> visibleChildren(long id) {
    return children.getOrDefault(id, List.of()).stream().filter(k -> visible.contains(k.id())).toList();
  }
}` },
    conc: `<p><code>PageBuilder</code> does all its writing in the constructor. After that its maps are only read, and they sit in <code>final</code> fields, so Java guarantees that every thread sees them fully built. That makes one builder safe to share: cache it in memory per (post, skeleton version, sort), and thousands of readers of a hot thread reuse it instead of sorting 12,000 entries each. <code>build</code> creates its own lists and returns immutable records.</p><p>The changing state lives outside Java. The skeleton in Redis is patched by the score worker; readers may see one that is a few seconds old, which we accepted. A rebuild after a cache miss must be done by one request per post while others wait, or a hot thread stampedes the shard. A reply inserted while a page is being built simply appears on the next build. Votes are protected by the database: the primary key (comment, user) makes a double vote impossible, whatever the threads do.</p>`,
    extend: `<p>Each class has one reason to change, the Single Responsibility idea from [[solid]]. A new sort ("hot", or "controversial") is one enum value. A different page shape for phones, say 100 comments and depth 5, means making <code>BUDGET</code>, <code>MAX_DEPTH</code> and <code>PER_LEVEL</code> constructor arguments, which we would do when the second shape is real. The 10-million-comment twist replaces the <code>SkeletonStore</code> with per-parent keyset reads, while <code>PageNode</code>, <code>MoreStub</code> and the API keep their shape.</p><p>What we did not abstract: rendering. Turning nodes into JSON with text, author and "[deleted]" stays in the controller, because there is only one format.</p>`,
    test: `<p><code>PageBuilder</code> is pure, so tests just build small skeletons by hand. One behaviour per test: 30 top-level comments give 20 nodes and a stub with 10 ids in order; a deleted comment with no replies disappears; a deleted comment with one live grandchild stays; a chain of 12 replies stops at depth 8 with <code>continueThread</code>; a first comment with 500 replies does not push the second top-level comment off the page; the same input always gives the same output.</p><p>Test the stub property directly: build a page, change scores so the order flips, call <code>build(stub.ids(), level)</code>, and assert no comment from the first page appears again. A property test with random trees checks that no id ever appears twice on one page and that the page never exceeds 200.</p>`
  },
  twists: [
    { q: `Now add a "hot" sort that favours recent comments.`, a: `Go back to the sorting stop. Best depends only on votes, so we stored it. Hot depends on votes and age, so it changes even when nobody votes. Reddit's open-source hot formula adds the logarithm of the score to the posting time divided by 45,000 seconds, which makes the order stable between votes because all comments age equally. So hot can also be computed once per vote change and stored. If your formula instead decays with time since now, compute it at read time from the skeleton, which already holds the score and time. Storage, paging stubs and caching stay the same.` },
    { q: `Now one thread may hold 10 million comments, such as a year-long live thread.`, a: `Go back to "where do we build the tree". A 400 MB skeleton no longer fits in one cache key or one request. The decision flips: read each level from the database with an index on (post_id, parent_id, best) and keyset paging per parent, and use the path column to load any one branch. Precomputed first pages become essential. The thread may even need its own shard, because one post is now a [[sharding|hot key]]. Votes, soft deletes and the Wilson score stay the same.` },
    { q: `Now new replies must appear live, without a refresh.`, a: `Add a push path after the insert. The service publishes "new comment under c42" to a channel per post, and readers hold a server-sent events or WebSocket connection (see [[realtime]]). Readers only receive ids, then fetch text in small batches, so a burst does not flood every phone. Readers who scrolled past that branch can ignore it. For a thread with 100,000 readers this becomes the fan-out problem in [[q:live-comments|live comments]]. The storage model does not change.` }
  ],
  pitch: `Comments live in one table with parent_id, and every row also stores post_id, so a whole thread is one indexed read on one shard. We never send the whole thread. The service reads a compact skeleton of ids, parents and scores, about 40 bytes per comment and cached in Redis, builds the tree in memory, sorts it and spends a budget of about 200 comments per page. Where it stops it returns a stub listing the remaining ids, so "load more" is stable while votes change. Deep chains stop at depth 8 with "continue this thread". "Best" is the Wilson lower bound, which needs enough votes before trusting a high share. Votes are written at once to a votes table, which prevents doubles, and counted in batches through a queue. Deleted comments are soft-deleted so replies keep their parent. Hot threads serve a cached first page to logged-out readers.`,
  asks: [
    { q: `Why not a closure table? It answers every tree question.`, a: `It does, but at our depth it is about four rows per comment, so around 36 billion extra rows in five years. And our main question is "whole thread", which post_id already answers. I would pick it if items moved between parents, like folders.` },
    { q: `What happens if two people reply to the same comment at the same moment?`, a: `Nothing special. Each insert is one new row pointing to the parent. Nothing else is renumbered, which is exactly why I avoided nested sets.` },
    { q: `How do you stop the cached page showing a comment that was just removed for abuse?`, a: `Removal deletes the cached text for that id and bumps the skeleton version, so the next page build skips it. The cached first page lives for at most 30 seconds, and for urgent cases we can purge that key directly.` },
    { q: `Why is a new comment always at the bottom under best?`, a: `With zero votes the lower bound is zero, so yes. That is the known weakness. Options are a lower confidence level, as Reddit's code uses, showing one or two new comments in each page, or offering the new sort. I would measure which keeps people reading.` },
    { q: `Are the vote counts exact?`, a: `The votes table is exact, one row per person per comment. The number on screen is a copy that may be a few seconds old, and a nightly recount repairs any drift.` },
    { q: `What would you watch in production?`, a: `p99 thread load time split by thread size, skeleton cache hit rate, vote queue lag, and how many page builds run at once for the same post. The last one warns of a stampede before the database feels it.` }
  ],
  quiz: [
    { q: `Why store post_id on every comment, not only on top-level ones?`, o: ['The foreign key on parent_id requires it', 'One indexed read then loads the whole thread', 'It lets votes be counted per post instead', 'Comments can then be sorted by time'], a: 1, why: `Every comment knows its thread, so the thread is one range read on one shard. The tree is built in memory afterwards.` },
    { q: `Comment A has 2 ups and 0 downs. Comment B has 90 ups and 10 downs. Which ranks higher by Wilson lower bound?`, o: ['A, because 100% beats 90%', 'They tie, as both are mostly liked', 'Whichever was posted first', 'B, as its estimate is surer'], a: 3, why: `Two votes leave a wide range of possible truths, so A's cautious estimate is about 0.34. B's is about 0.83.` },
    { q: `Which model makes every new reply expensive on a busy thread?`, o: ['Nested sets', 'Adjacency list', 'Materialised path', 'Closure table'], a: 0, why: `Nested sets store numbers from a walk of the whole tree, so an insert shifts the numbers of everything after it.` },
    { q: `Why does "load more" send ids instead of a page number?`, o: ['Ids are shorter to send over the network', 'Page numbers cannot be cached by a CDN', 'Votes reorder the list between clicks', 'The database cannot count rows quickly'], a: 2, why: `The order under "best" moves with every vote. With offsets, a comment that rose appears twice and one that fell is skipped. Ids freeze the list the reader was offered.` },
    { q: `A comment with five replies is deleted by its author. What should the page show?`, o: ['"[deleted]" with the replies under it', 'Nothing; the replies disappear too', 'The replies, moved to the top level', 'An error message for the whole thread'], a: 0, why: `Soft delete keeps the row so replies keep their parent. Only the text and author are cleared.` },
    { q: `Votes on a hot thread arrive 2,000 a second. What keeps the database calm?`, o: ['A much bigger database server', 'Switching the default sort to new', 'Counting votes in batches', 'A lock around each comment row'], a: 2, why: `Each vote is still recorded at once as a cheap row. Batching turns thousands of counter updates on a few rows into a handful.` }
  ],
  recap: [`Find the natural group in your data (here, the post) and store it on every row. It can remove whole classes of hard queries.`, `Separate the small data you need to decide (ids, scores) from the big data you need to display (text). Fetch the big part only for what is shown.`, `Every tree model trades read cost against write cost. Count your writes before choosing.`, `Rank by a cautious estimate when sample sizes differ, not by a raw ratio or difference.`, `Page by stable ids or keys, never by offset, when the order can change under you.`, `Soft delete anything other rows point to.`, `Split "the user sees their own action now" from "everyone sees the total soon". They need different machinery.`],
  sources: [
    { t: 'Evan Miller: How Not To Sort By Average Rating', u: 'https://evanmiller.org/how-not-to-sort-by-average-rating.html' },
    { t: 'Reddit source code: confidence and hot sorts', u: 'https://github.com/reddit-archive/reddit/blob/master/r2/r2/lib/db/_sorts.pyx' },
    { t: 'PostgreSQL docs: recursive WITH queries', u: 'https://www.postgresql.org/docs/current/queries-with.html' },
    { t: 'PostgreSQL docs: ltree, a materialised path type', u: 'https://www.postgresql.org/docs/current/ltree.html' },
    { t: 'Bill Karwin: Models for Hierarchical Data (slides)', u: 'https://www.slideshare.net/slideshow/models-for-hierarchical-data/4179181' },
    { t: 'Wikipedia: Nested set model', u: 'https://en.wikipedia.org/wiki/Nested_set_model' }
  ]
});
