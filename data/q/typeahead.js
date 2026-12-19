SD.q({
  id: 'typeahead',
  story: `Think of a good waiter in a café where you are a regular. You say "I'll have the ch..." and he already says "cheesecake?". He is not searching the kitchen while you speak. Before his shift he learned which dishes people order most, so for every way a sentence can start he has a short list ready. A typeahead system does the same: it prepares the answers in advance and only looks them up while you type.`,
  core: `There is a request for almost every key press, and an answer that arrives after about 100 ms is already late, because the user has typed the next letter. So there is no time to count, sort or search. All of that work has to happen <b>before</b> the question is asked. The second difficulty is keeping those prepared answers fresh and free of phrases you never want to show.`,
  clarify: [
    { q: `What do we suggest: popular searches, or real items such as products and people?`, a: `Popular searches that other people have typed.`, why: `Searches are phrases with a count, which can be prepared in advance and shared by everyone. Suggesting "my friends" would need a different list per user.` },
    { q: `Do we match only the start of the phrase?`, a: `Yes. "new y" finds "new york weather". We do not correct spelling in this version.`, why: `Matching the start means the answer depends only on the prefix, so it can be one dictionary lookup. Matching in the middle or fixing typos needs a real search index.` },
    { q: `How many suggestions, and in what order?`, a: `Ten, ordered by popularity, with recent searches counting more.`, why: `A fixed small number lets us store a ready list per prefix and forget the rest.` },
    { q: `How fresh must they be?`, a: `A normal phrase may take a day to appear. A breaking topic should appear within about 15 minutes.`, why: `Two different promises allow two different paths: a cheap daily rebuild for most phrases and a small fast path for trends.` },
    { q: `Are the suggestions personal?`, a: `No, the same for everyone who uses the same language. The user's own past searches may be added later.`, why: `Shared answers can be cached near the user and reused by thousands of people. This one answer removes most of the load.` },
    { q: `Which phrases must never appear?`, a: `Hateful, sexual and dangerous phrases, and anything that looks like private data. Staff must be able to remove a phrase within 10 minutes.`, why: `It means the filter cannot live only in the daily rebuild. Something must check at the moment of answering too.` }
  ],
  fr: [`Given the first letters of a search, return up to ten popular phrases that start with them.`, `Learn new phrases from what people actually search for.`, `Lift fast-rising topics within minutes.`, `Let staff block a phrase quickly.`],
  out: [`The search results page itself (see [[q:search-engine|search engine]])`, `Spelling correction and matches in the middle of a phrase`, `Personal suggestions, apart from a short note on how to add them`],
  nfr: [
    { k: 'Speed', v: 'Under 100 ms from key press to visible list, for 99% of requests', why: 'The network takes most of that, so our server gets about 10 ms. Facebook reported that slower results make the list visibly stutter.' },
    { k: 'Availability', v: '99.9%, and it must fail quietly', why: 'The search box still works without suggestions. A broken typeahead should show nothing, never an error.' },
    { k: 'Freshness', v: 'Trends within 15 minutes, everything else within a day', why: 'It decides how often we rebuild, and whether a second path is needed.' },
    { k: 'Safety', v: 'A blocked phrase is gone within 10 minutes', why: 'A harmful suggestion looks as if the company wrote it. This goal limits how long we may cache.' }
  ],
  est: {
    inputs: [
      { k: 'users', l: 'People searching per day', v: 1e8, min: 1e5, max: 2e9 },
      { k: 'searches', l: 'Searches per person per day', v: 5, min: 1, max: 30 },
      { k: 'reqs', l: 'Suggestion requests per search', v: 4, min: 1, max: 25 },
      { k: 'phrases', l: 'Phrases worth suggesting', v: 5e7, min: 1e5, max: 1e9 },
      { k: 'pfx', l: 'New prefixes per phrase', v: 8, min: 1, max: 25 },
      { k: 'row', l: 'Bytes per prefix entry', v: 400, min: 50, max: 2000, u: 'B' }
    ],
    rows: [
      { l: 'Finished searches per second', f: v => v.users * v.searches / 86400, n: 'Each one is written to the search log. This is the input to the counting.' },
      { l: 'Suggestion requests per second, average', f: v => v.users * v.searches * v.reqs / 86400, n: 'Waiting for a short pause in typing cuts about 20 letters to about 4 requests.' },
      { l: 'Suggestion requests per second, at peak', f: v => v.users * v.searches * v.reqs / 86400 * 3, n: 'Three times the average. Before any edge cache.' },
      { l: 'Prefix entries', f: v => v.phrases * v.pfx, n: 'A phrase of 20 letters has 20 prefixes, but short ones such as "ne" are shared by many phrases.' },
      { l: 'Size of the prefix index', f: v => v.phrases * v.pfx * v.row, u: 'B', n: 'About 15 candidate phrases of 25 bytes in each entry. We keep 15 so that ten are left after filtering.' },
      { l: 'Servers to hold one copy in memory', f: v => Math.ceil(v.phrases * v.pfx * v.row / 5e10), n: 'Assumes 50 GB of useful memory per server. Multiply by three for spare copies.' }
    ],
    so: `The index is about 160 GB, which is four servers for one copy and twelve with spares. So memory is cheap here and we can afford to store a ready answer for every prefix. The large number is traffic: about 23,000 requests a second on average and 70,000 at peak, all asking for things that thousands of others ask too. <b>That points to caching close to the user, and to sending fewer requests from the browser in the first place.</b>`
  },
  api: [
    { sig: `GET /v1/suggest?q=new%20y&lang=en\n-> 200 { "q": "new y", "items": ["new york weather", "new york times"] }\n   Cache-Control: public, max-age=300`, d: `The only call users make. It returns <code>q</code> so that the browser can tell which letters an answer belongs to. <code>public, max-age=300</code> lets any cache on the way reuse the answer for five minutes. An unknown prefix returns an empty list, not a 404.` },
    { sig: `POST /internal/blocklist\n{ "phrase": "...", "match": "exact" | "contains", "reason": "..." }\n-> 201`, d: `For staff. Suggestion servers reload the list every minute. Keep who added it and why, because people will ask.` }
  ],
  data: [
    { t: 'prefix_index', store: 'Memory, loaded from a snapshot file', cols: [['lang_prefix', 'string, key', 'Normalised: lower case, single spaces. Example: en:new y'], ['items', 'list of 15 (phrase, score)', 'Already sorted, best first']], why: `The only question at read time is "what is the list for this prefix?". One key, one read, no sorting.` },
    { t: 'hot_prefixes', store: 'Redis, entries live 2 hours', cols: [['lang_prefix', 'string, key'], ['items', 'list of (phrase, score)', 'Only phrases that are rising now']], why: `Small and rewritten every few minutes. Keeping it apart means a mistake in the trend code can never damage the main index.` },
    { t: 'search_log', store: 'Event log, then files in object storage', cols: [['phrase', 'string'], ['lang', 'string'], ['user_hash', 'string', 'Only used to count different people. Deleted after 30 days.'], ['searched_at', 'timestamp']], why: `The raw truth. If the scoring rule changes, we can run the new rule over old data.` },
    { t: 'phrase_scores', store: 'Files in object storage', cols: [['phrase', 'string'], ['lang', 'string'], ['score', 'float', 'Searches, with recent ones weighing more'], ['people', 'integer', 'How many different users typed it']], why: `The result of the daily count. It is also where rare phrases are dropped, before they can be shown to anyone.` },
    { t: 'blocklist', store: 'PostgreSQL', cols: [['phrase', 'text'], ['match', 'exact or contains'], ['added_by', 'text'], ['created_at', 'timestamp']], why: `A few thousand rows that staff edit. Every suggestion server keeps a full copy in memory.` }
  ],
  evolve: [
    { n: 'Ask the database on every key press', how: `Keep a table of phrases with a count. For "new y" run <code>WHERE phrase LIKE 'new y%' ORDER BY count DESC LIMIT 10</code>. An index on <code>phrase</code> finds the matching range.`, breaks: `Fine for an internal tool with 10,000 phrases. But for the prefix "n" the index finds millions of rows, and the database has to sort all of them by count to return ten. The shortest prefixes are the most common and the slowest.` },
    { n: 'Keep the phrases in a trie', how: `A trie is a tree with one letter per step, so "new" and "next" share the path n, e. Walking to the right node takes as many steps as there are letters.`, breaks: `Finding the node is fast, but the ten best phrases can be anywhere below it. For "n" you still walk millions of nodes.` },
    { n: 'Store the top list for every prefix', how: `Compute in advance the best phrases for every prefix and store them as the value. Now reading is one lookup, whatever the prefix. This is [[denormalization|storing the same thing many times to make reads cheap]].`, breaks: `If each search updated counts in the lists of all its prefixes, one 20-letter search would cause 20 writes, and popular prefixes such as "a" would be written thousands of times a second.` },
    { n: 'Rebuild once a day from the log', how: `Searches go to a log. A daily job counts them, builds a new index file and the servers load it. Reads and writes never touch each other.`, breaks: `A big news story this morning is missing until tomorrow. And every key press still travels to our servers.` },
    { n: 'Add a small hot list and cache at the edge', how: `A stream job keeps a tiny list of phrases that rose in the last hour, and the service merges it in. Answers are cached for five minutes in the browser and on a [[dns-cdn|CDN]].`, breaks: `This is enough for a very large site. Next you would want personal suggestions and spelling correction, which cannot be cached for everyone and so need more servers.` }
  ],
  diagram: {
    nodes: [
      { id: 'user', l: 'Search box', kind: 'client', c: 0, r: 0, d: `Waits for a short pause in typing, then asks for suggestions. Remembers the answers it has already seen.`, x: `One user is affected. If our side is down, the box simply shows no list.` },
      { id: 'edge', l: 'Edge cache', kind: 'cache', c: 1, r: 0, d: `A CDN near the user. Short prefixes such as "we" are asked all the time, so most of them are answered here.`, x: `Requests go to another edge location or to our servers. Load can rise several times, so we keep spare capacity for it.` },
      { id: 'svc', l: 'Suggest service', kind: 'service', c: 2, r: 0, d: `Normalises the text, reads the two lists, merges them, removes blocked phrases and returns ten.`, x: `The [[load-balancing|load balancer]] in front (not drawn) sends traffic to the other copies.` },
      { id: 'idx', l: 'Prefix index', kind: 'cache', c: 4, r: 0, d: `All prefixes with their best 15 phrases, in memory, split over four servers by a hash of the prefix. Three copies of each part.`, x: `Another copy of the same part answers. A new server loads its part from the snapshot file.` },
      { id: 'hot', l: 'Hot list', kind: 'cache', c: 3, r: 1, d: `A small Redis store with phrases that are rising right now. Entries disappear by themselves after two hours.`, x: `Suggestions still work, but breaking topics are missing. The service must skip it after a few milliseconds and carry on.` },
      { id: 'block', l: 'Block list', kind: 'db', c: 2, r: 1, d: `Phrases that must never be shown. Each suggest server copies the list into memory every minute.`, x: `Servers keep using the copy they have. Nobody can add a new block until it is back.` },
      { id: 'search', l: 'Search service', kind: 'external', c: 0, r: 2, d: `The real search. When a user presses Enter it answers, and it also records what was searched.`, x: `No results for users, which is a bigger problem than suggestions. We also learn nothing new during that time.` },
      { id: 'log', l: 'Search log', kind: 'queue', c: 1, r: 2, d: `An append-only log of finished searches. Two readers use it at their own speed: the trend job and the daily job.`, x: `Suggestions continue with the last index. Some searches are not counted, which barely changes the ranking.` },
      { id: 'trend', l: 'Trend worker', kind: 'worker', c: 2, r: 2, d: `Counts phrases over the last hour and compares with their normal level. Writes the ones that jump to the hot list.`, x: `The hot list slowly empties. The daily index still answers everything.` },
      { id: 'build', l: 'Daily builder', kind: 'worker', c: 2, r: 3, d: `Adds up the counts, drops rare and blocked phrases, and works out the best 15 phrases for every prefix.`, x: `Yesterday's index stays in use. Alert someone if the index is more than two days old.` },
      { id: 'snap', l: 'Index snapshots', kind: 'blob', c: 4, r: 3, d: `Finished index files in object storage, one per day. Servers download the newest one that passed its checks.`, x: `Running servers are not affected. New servers cannot start until it is back.` }
    ],
    edges: [['user', 'edge', 'letters'], ['edge', 'svc', 'miss'], ['svc', 'idx', 'top 15'], ['svc', 'hot', 'rising'], ['svc', 'block', 'every minute', 1], ['user', 'search', 'Enter'], ['search', 'log', 'searched', 1], ['log', 'trend', 'last hour', 1], ['log', 'build', 'all days', 1], ['trend', 'hot', 'update'], ['build', 'snap', 'new file'], ['snap', 'idx', 'load', 1]],
    flows: [
      { n: 'Type "new y"', steps: [['user', 'edge', 'The user pauses for 100 ms after "new y". The browser has no saved answer, so it asks.'], ['edge', 'svc', 'The CDN has no fresh copy either and passes the request on. Often the trip ends one step earlier.'], ['svc', 'idx', 'One read by key returns the prepared 15 phrases.'], ['svc', 'hot', 'At the same time it asks for rising phrases with this prefix. Usually there are none.'], ['svc', 'edge', 'It merges the two lists, removes blocked phrases and returns ten. The CDN keeps the answer for five minutes.'], ['edge', 'user', 'The list appears. If the user has typed another letter by now, the browser throws this answer away.']] },
      { n: 'Build the daily index', steps: [['search', 'log', 'All day, each finished search adds one line to the log.'], ['log', 'build', 'At night the builder adds today\'s counts to the older, faded ones.'], ['build', 'snap', 'It writes a new index file, and checks its size and a few hundred known prefixes before marking it as good.'], ['snap', 'idx', 'Servers load the new file one at a time and switch over when it is ready in memory.']] },
      { n: 'A topic suddenly rises', steps: [['user', 'search', 'Thousands of people start searching for the same new phrase.'], ['search', 'log', 'Each search is logged within a second.'], ['log', 'trend', 'The trend worker sees 50 times the normal count for this phrase.'], ['trend', 'hot', 'It writes the phrase under each of its prefixes in the hot list.'], ['svc', 'hot', 'The next request for that prefix finds it and mixes it into the list.']] }
    ]
  },
  deep: [
    { t: 'Trie or a plain dictionary of prefixes?', h: `<p>Both can hold a ready list for each prefix. They differ in memory and in effort.</p><ul><li><b>Dictionary (hash map).</b> The key is the whole prefix, the value is the list. One read. You can use Redis, or any [[sql-nosql|key-value store]], and you can split it over servers by hashing the key. The cost is repetition: "new york w" and "new york we" store nearly the same list twice.</li><li><b>Trie with lists in the nodes.</b> Shared beginnings are stored once, so it is smaller. But you need your own server process, and a simple trie with one object per letter wastes memory on pointers. Real products use packed versions. Elasticsearch's completion suggester, for example, keeps its phrases in a compact structure called an FST that is loaded into memory.</li></ul><p>At our size the dictionary is 160 GB, or four servers. That is cheap compared with writing and operating a custom trie server. Choose the dictionary and say what you are paying for it.</p><p>Two limits keep it small. Do not index prefixes longer than about 20 letters, because by then the user has nearly finished. And drop phrases that fewer than 50 different people typed.</p>` },
    { t: 'How the top lists are built', h: `<p>The daily job has three steps, and the order matters.</p><ol><li><b>Count.</b> Group the log by phrase, so each phrase has one total.</li><li><b>Fan out.</b> For each phrase write one pair per prefix. "news" with score 900 gives n, ne, new and news, each with ("news", 900).</li><li><b>Keep the best.</b> Group the pairs by prefix and keep the 15 highest.</li></ol><p>Worked example. The scores are news 900, new york 700, netflix 950, nest 100. With lists of two, the prefix "ne" gets netflix and news. The prefix "new" gets news and new york. Nest is in neither, but it is first for "nes".</p><p>Because step 1 finishes before step 3, each phrase arrives with its full score. If you took the top list of each log file first and merged those, a phrase that is fairly popular in every file could be lost. See [[q:top-k|top K]] for why.</p>`, code: `// step 3: keep the best K phrases for one prefix\nfunction topK(pairs, k) {            // pairs: [phrase, score]\n  const best = [];                   // always sorted, highest first\n  for (const p of pairs) {\n    if (best.length === k && p[1] <= best[k - 1][1]) continue;\n    best.push(p);\n    best.sort((a, b) => b[1] - a[1]);\n    if (best.length > k) best.pop();\n  }\n  return best;                       // k is 15, so sorting is cheap\n}` },
    { t: 'What the browser should do', h: `<p>Much of the speed comes from code in the page, before any server is involved.</p><ul><li><b>Debounce.</b> Wait until the user has stopped for about 100 ms, then send one request. Someone typing "weather" quickly sends one or two requests instead of seven. A longer wait saves more traffic but feels slow.</li><li><b>Ignore late answers.</b> You type "ne", then "net". The answer for "ne" can arrive second and replace the right list with the wrong one. Cancel the old request, and check that the answer is for the text now in the box.</li><li><b>Remember answers.</b> When the user deletes a letter, show the list you already had.</li></ul><p>Without the second point the box works in tests and misbehaves on a phone in a train, because slow networks deliver answers out of order.</p>`, code: `let timer, ctrl;\ninput.oninput = () => {\n  clearTimeout(timer);\n  timer = setTimeout(async () => {\n    const q = input.value.trim();\n    if (ctrl) ctrl.abort();               // drop the older request\n    if (!q) return show([]);\n    ctrl = new AbortController();\n    try {\n      const url = '/v1/suggest?q=' + encodeURIComponent(q);\n      const res = await fetch(url, { signal: ctrl.signal });\n      const data = await res.json();\n      if (input.value.trim() === q) show(data.items);\n    } catch (e) { /* no suggestions is fine */ }\n  }, 100);\n};` },
    { t: 'Keeping suggestions fresh without rebuilding all the time', h: `<p>Popularity changes. Last December's gift searches should not lead in March. So old searches must fade. A common rule is to halve the weight of a search every seven days: a search today counts 1, last week 0.5, two weeks ago 0.25. You do not need to read all old logs again. Each night: <code>new score = old score × 0.906 + today's count</code>, because 0.906 multiplied by itself seven times is about 0.5.</p><p>Breaking topics need a faster path. The trend worker compares the last hour with what is normal for that phrase. "Weather" is searched all the time, so a high count there is no news. A phrase that jumps from 20 an hour to 1,000 is. Only such phrases go to the hot list, so it stays small.</p><p>The hot score and the daily score are not on the same scale. The simple and safe choice is to reserve places: at most two of the ten suggestions may come from the hot list. This also limits the harm if a group of people tries to push a phrase by searching for it again and again.</p>` },
    { t: 'Phrases you must not show', h: `<p>A suggestion feels like advice from your company, so bad ones cause real harm and bad press. Use several layers, because each one misses something.</p><ul><li><b>A minimum number of different people.</b> If only three people typed a phrase, it may be a home address or a medical detail. Requiring 50 different users removes most private data, and most junk too.</li><li><b>Automatic filters in the daily job.</b> Word lists and a text classifier drop whole groups of phrases before they reach the index.</li><li><b>The block list at answer time.</b> When a bad phrase gets through, nobody wants to wait for tonight's rebuild. The service checks the list in memory on every answer.</li></ul><p>Caches set the real delay. The service reloads the list within one minute, and a cached answer can live for five more. So the phrase is gone after about six minutes, inside the ten we promised. If someone asks for "five seconds", you would have to clear the CDN as well.</p><p>Google describes a similar mix of automatic systems and people who remove what those systems miss.</p>` }
  ],
  decisions: [
    { q: `How do we store the prepared lists?`, options: [{ n: 'Dictionary of prefixes', good: 'One read, easy to split over servers, uses ordinary tools.', bad: 'Repeats the same phrases many times.' }, { n: 'Trie with lists in the nodes', good: 'Much less memory.', bad: 'A custom server to write, test and operate.' }, { n: 'Search engine with a suggester', good: 'Ready-made, and can also handle typos.', bad: 'A whole cluster to run, with less control over ranking.' }], pick: 0, why: `The memory bill is four servers per copy. Saving half of that is not worth a custom system that only one person understands.`, flip: `If you already run Elasticsearch for your products and have under a few million phrases, use its suggester and build nothing.` },
    { q: `When do we update the index?`, options: [{ n: 'On every search', good: 'Always up to date.', bad: 'About 20 writes per search, with all of them fighting over short prefixes.' }, { n: 'Daily rebuild only', good: 'Simple. A bad build can be undone by loading the old file.', bad: 'Misses today\'s news.' }, { n: 'Daily rebuild plus a small hot list', good: 'Cheap for the mass of phrases and quick for the few that change.', bad: 'Two paths to run, and a merge rule to explain.' }], pick: 2, why: `Very few phrases change within a day. Pay for speed only for those.`, flip: `For a shop or a help centre, whose phrases barely change, the daily rebuild alone is enough.` },
    { q: `Where do the answers get cached?`, options: [{ n: 'Only in our servers', good: 'Full control. A block takes effect at once.', bad: 'Every key press crosses the world to reach us.' }, { n: 'Browser and CDN, 5 minutes', good: 'Short trips for users and far less traffic for us.', bad: 'Old answers live for up to five minutes.' }], pick: 1, why: `Most of the 100 ms is network distance. Only a cache close to the user can remove it.`, flip: `If suggestions are personal or must respect permissions, a shared cache could show one user's data to another. Then answer from your own servers.` }
  ],
  failures: [
    { if: `The daily build produces a broken index, for example with half the phrases missing.`, then: `Servers must not load it. The builder compares the size and some known prefixes with yesterday. If they differ too much, the file is not marked as good. If a bad one gets out anyway, load the older file again.` },
    { if: `The CDN loses its cached answers and all traffic arrives at once.`, then: `Up to 70,000 requests a second reach the service. Lookups in memory are cheap, so size the service for this number, and test it. If it is still overloaded, return an empty list quickly. The search box keeps working.` },
    { if: `One of the index servers dies.`, then: `The prefixes on it are served by its two copies. A new server downloads its part, about 40 GB, which takes several minutes. Three copies mean that a second failure in that time is survivable.` },
    { if: `A group searches the same insult thousands of times to push it into the suggestions.`, then: `Count each person once per phrase per day, not each search. Limit the hot list to two places. Then the block list removes what still gets through.` },
    { if: `Redis with the hot list becomes slow, not dead.`, then: `This is worse than a crash, because every request waits for it. Give that read a limit of 5 ms and answer without it. See [[retries|timeouts]].` }
  ],
  mistakes: [
    { m: `Describing a trie for ten minutes and never saying where the top ten come from.`, fix: `Finding the node is the easy part. The key idea is to store the finished list for each prefix.` },
    { m: `Updating the counts in the index on every search.`, fix: `Write the search to a log and do the counting later. The person searching is not waiting for your statistics.` },
    { m: `Sending a request for every letter.`, fix: `Wait for a pause of about 100 ms. It cuts traffic by several times and users do not notice.` },
    { m: `Forgetting that answers can arrive in the wrong order.`, fix: `Cancel the old request, and compare the answer's text with what is in the box now.` },
    { m: `Suggesting everything that anyone ever typed.`, fix: `Require many different people before a phrase can be shown. Otherwise you may publish someone's private data.` }
  ],
  lld: {
    zoom: `We open the <b>Suggest service</b> box. The daily builder is a batch job and the index servers are plain key lookups, but the service is where every request meets every rule: normalising the text, asking two sources at once with a strict time limit on one of them, merging with the "at most two hot phrases" rule, and removing blocked phrases with a list that changes every minute. The prefix index, the hot list in Redis and the block list table stay outside, behind small interfaces.`,
    flow: [
      `The HTTP controller calls <code>SuggestService.suggest("New  Y", "en")</code>. <code>QueryKey.of</code> lowers the case and squeezes double spaces, giving the prefix <code>new y</code> and the index key <code>en:new y</code>. A trailing space is kept, because "new " should not suggest "news".`,
      `The service first <em>starts</em> the slow, optional call: <code>HotList.rising(key)</code> returns a future and runs in the background. A 5 ms limit is attached to it.`,
      `While that runs, it reads the main list with <code>PrefixIndex.top(key)</code>: 15 ready-sorted <code>Candidate</code> phrases. If this fails, it returns an empty list at once, because no suggestions is an acceptable answer.`,
      `It takes one snapshot of the block list from <code>BlockListCache.current()</code>, so the whole request uses the same version even if a reload happens halfway.`,
      `It adds at most two rising phrases first, then fills up to ten with daily phrases. A phrase that is blocked, already in the list, or does not start with the full prefix is skipped.`,
      `The controller sends the ten phrases with <code>Cache-Control: public, max-age=300</code>. Separately, a scheduler calls <code>BlockListCache.reload()</code> every minute.`
    ],
    classes: [
      { n: 'SuggestService', kind: 'class', role: `The rules of one answer: normalise, ask both sources, merge, filter, cut to ten. It has no changing state, so one object serves every thread.`, has: ['PrefixIndex index', 'HotList hot', 'BlockListCache blocks'], does: ['List<String> suggest(String raw, String lang)'] },
      { n: 'QueryKey', kind: 'record', role: `The normalised question. Putting normalisation in one place guarantees that the builder and the service produce the same keys; if they differ, every lookup misses.`, has: ['String lang', 'String prefix'], does: ['static QueryKey of(String raw, String lang)', 'String indexKey()  // "en:new y", cut to 20 letters', 'boolean isEmpty()'] },
      { n: 'Candidate', kind: 'record', role: `One phrase with its score, as stored in the index or the hot list.`, has: ['String phrase', 'double score'] },
      { n: 'PrefixIndex', kind: 'interface', role: `"The best 15 phrases for this key." The real one hashes the key to pick one of the four index servers and tries another copy on failure.`, does: ['List<Candidate> top(String indexKey)'] },
      { n: 'HotList', kind: 'interface', role: `Rising phrases from Redis. Asynchronous, because the service must be able to stop waiting for it.`, does: ['CompletableFuture<List<Candidate>> rising(String indexKey)'] },
      { n: 'BlockList', kind: 'class', role: `An immutable snapshot of blocked phrases: exact matches, and single words that block any phrase containing them.`, has: ['Set<String> exact', 'Set<String> words'], does: ['boolean blocks(String phrase)'] },
      { n: 'BlockListCache', kind: 'class', role: `Holds the current snapshot and replaces it every minute. Refuses to start without a list, so a new server can never show unfiltered phrases.`, has: ['BlockListSource source', 'volatile BlockList current'], does: ['BlockList current()', 'void reload()'] },
      { n: 'BlockListSource', kind: 'interface', role: `Reads the <code>blocklist</code> table from PostgreSQL and builds a new <code>BlockList</code>.`, does: ['BlockList load()'] }
    ],
    patterns: [
      { p: 'Immutable snapshot, swapped atomically', where: 'BlockList inside BlockListCache', why: `Thousands of requests read the list while one thread replaces it. Building a new object and swapping one <code>volatile</code> reference means readers never see a half-loaded list, and nobody takes a lock. See [[thread-safety]].` },
      { p: '[[structural-patterns|Adapter]]', where: 'PrefixIndex and HotList', why: `The service speaks in prefixes and candidates. The adapters translate that to "hash to server 3, copy 2" and to Redis commands. If the twist with a billion phrases moves the index to a trie server, only the adapter changes.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructor of SuggestService', why: `A test can pass a hot list whose future never completes and prove that the answer still comes back within the time limit.` }
    ],
    code: { lang: 'Java 21', src: `public record QueryKey(String lang, String prefix) {
  static final int MAX_INDEXED = 20;                       // longer prefixes are not in the index

  public static QueryKey of(String raw, String lang) {
    // lower case, squeeze runs of spaces; a trailing space is kept on purpose
    String p = raw.stripLeading().toLowerCase(Locale.ROOT).replaceAll(" +", " ");
    return new QueryKey(lang, p);
  }
  public String indexKey() { return lang + ":" + prefix.substring(0, Math.min(prefix.length(), MAX_INDEXED)); }
  public boolean isEmpty() { return prefix.isBlank(); }
}

public final class SuggestService {
  private static final int SHOW = 10, MAX_HOT = 2;
  private static final long HOT_BUDGET_MS = 5;
  private final PrefixIndex index;
  private final HotList hot;
  private final BlockListCache blocks;

  public SuggestService(PrefixIndex index, HotList hot, BlockListCache blocks) {
    this.index = index; this.hot = hot; this.blocks = blocks;
  }

  public List<String> suggest(String raw, String lang) {
    QueryKey key = QueryKey.of(raw, lang);
    if (key.isEmpty()) return List.of();
    CompletableFuture<List<Candidate>> rising = hot.rising(key.indexKey())   // starts now, in parallel
        .completeOnTimeout(List.of(), HOT_BUDGET_MS, TimeUnit.MILLISECONDS) // slow: answer without it
        .exceptionally(e -> List.of());                                     // broken: same
    List<Candidate> daily;
    try {
      daily = index.top(key.indexKey());
    } catch (RuntimeException e) {
      return List.of();                                    // fail quietly; search still works
    }
    BlockList blocked = blocks.current();                  // one snapshot for the whole answer
    LinkedHashSet<String> out = new LinkedHashSet<>();     // keeps order, ignores duplicates
    for (Candidate c : rising.join()) {
      if (out.size() == MAX_HOT) break;                    // trends get at most two places
      if (fits(c, key, blocked)) out.add(c.phrase());
    }
    for (Candidate c : daily) {
      if (out.size() == SHOW) break;
      if (fits(c, key, blocked)) out.add(c.phrase());
    }
    return List.copyOf(out);
  }

  private static boolean fits(Candidate c, QueryKey key, BlockList blocked) {
    return c.phrase().startsWith(key.prefix())             // matters when the key was cut to 20
        && !blocked.blocks(c.phrase());
  }
}

public final class BlockList {
  private final Set<String> exact;
  private final Set<String> words;

  public BlockList(Collection<String> exact, Collection<String> words) {
    this.exact = Set.copyOf(exact); this.words = Set.copyOf(words);   // immutable copies
  }
  public boolean blocks(String phrase) {
    if (exact.contains(phrase)) return true;
    for (String w : phrase.split(" ")) if (words.contains(w)) return true;
    return false;
  }
}

public final class BlockListCache {
  private final BlockListSource source;
  private volatile BlockList current;                      // readers always see a whole list

  public BlockListCache(BlockListSource source) {
    this.source = source;
    this.current = source.load();                          // no list, no start: never serve unfiltered
  }
  public BlockList current() { return current; }

  public void reload() {                                   // one scheduler thread, every minute
    try { current = source.load(); }                       // build fully, then swap one reference
    catch (RuntimeException e) { /* keep the old copy and raise an alert */ }
  }
}` },
    conc: `<p>About 70,000 requests a second at peak run through one <code>SuggestService</code> object. It has only <code>final</code> fields and keeps everything else in local variables, so threads cannot disturb each other.</p><p>The block list is the one piece of shared state that changes. <code>BlockList</code> is immutable, and <code>BlockListCache</code> replaces it by assigning a <code>volatile</code> field. <code>volatile</code> guarantees that a reader on another core sees the new list completely built, never half filled. Each request reads the field once, so it uses one version from start to end.</p><p>The hot-list call runs on the Redis client's threads. <code>completeOnTimeout</code> finishes the future with an empty list after 5 ms; the Redis call itself must also have a short timeout in the adapter, or slow calls pile up behind it. The index servers are read-only between daily loads, so they need no locks.</p>`,
    extend: `<p>Personal suggestions are the likely next step. Add a third source, <code>RecentSearches</code>, merged in front with its own small cap. The merge rule grows, but each source stays a small interface, which is the Interface Segregation idea from [[solid]]. Those answers can no longer be cached at the edge, so the controller would send <code>private</code> for signed-in users.</p><p>If staff need "contains" rules for several words, or the list grows to hundreds of thousands, replace the word set inside <code>BlockList</code> with an Aho-Corasick matcher. Nothing outside the class notices.</p><p>We did not make the merge rule a pluggable strategy. There is one rule today; extract it when a second one is really tested, for example in an A/B test.</p>`,
    test: `<p>Unit tests use a map as the <code>PrefixIndex</code>, a hot list returning a completed future, and a fixed block list. One behaviour each: "New  Y" and "new y" give the same key; "new " does not return "news"; at most two hot phrases appear; a phrase in both lists appears once; a blocked word removes the phrase; a 25-letter query reads the 20-letter key and filters by the full prefix.</p><p>Time-limit test: the hot list returns a future that never completes; assert the answer arrives in well under 50 ms and contains the daily phrases. Failure test: the index throws, and the result is an empty list, not an exception.</p><p>For <code>BlockListCache</code>: a failing reload keeps the old list, and a failing first load stops start-up.</p>`
  },
  twists: [
    { q: `Now the box must suggest the user's own emails and files, not popular searches.`, a: `Go back to <b>Ask</b>, because the first answer flips. The phrases are now private, different for each person, and change every minute. The shared prefix index, the daily builder and the trend worker all stop making sense. The decision "Where do the answers get cached?" takes its flip: a shared edge cache could show one person's email subject to someone else, so answers come from our own servers, after a permission check. A small index per user appears, built as their items change, and kept on a server chosen by user id, or even in the browser for recent items. The browser's pause before asking, the 100 ms goal and failing quietly stay the same.` },
    { q: `Now a breaking topic must appear within 30 seconds, not 15 minutes.`, a: `Go back to <b>Go deep</b>. The trend worker counts over the last hour and the edge keeps answers for 5 minutes, so the edge alone can hide a new topic for longer than the whole new budget. Shorten the trend window to a few minutes of counting, updated every few seconds. Then cut the edge cache time to about 20 seconds for short prefixes, where news shows up. That sends more requests to the suggest service, perhaps several times today's peak of 70,000 a second, so it needs more copies. Lookups are in memory, so this costs servers, not new parts. The daily build, the block list and the prefix index stay the same.` },
    { q: `Now there are 1 billion phrases worth suggesting, not 50 million.`, a: `Go back to <b>Size</b>. The prefix index grows twenty times, from about 160 GB to about 3.2 TB. That is about 64 servers for one copy and nearly 200 with spares. The decision "How do we store the prepared lists?" now leans towards its other option. Saving half the memory was not worth a custom trie at four servers, but it is worth a lot at two hundred. A trie with lists in the nodes, or a dictionary that stores phrase ids instead of whole phrases, both cut the repeats. Splitting by a hash of the prefix still keeps every lookup on one server. The edge cache, the hot list and the block list stay the same.` }
  ],
  pitch: `The user expects a list within 100 milliseconds of a key press, so I do all the hard work in advance. Every finished search goes to a log. A daily job counts the phrases, gives recent ones more weight, and works out the best 15 phrases for every prefix. The result is a dictionary from prefix to list, about 160 GB, held in memory on four servers with three copies. Answering is one lookup. A small stream job adds topics that are rising right now. The browser waits for a pause before asking, and answers are cached for five minutes at the edge, because everyone gets the same list. A block list is checked on each answer, so a bad phrase is gone in about six minutes. If anything fails, we show no suggestions and search still works. Personal suggestions would come next.`,
  asks: [
    { q: `Why not just use a SQL query with LIKE?`, a: `For a small list I would. An index handles a prefix well. The trouble is sorting by popularity: the prefix "n" matches millions of rows, and we need the best ten of them every time. Storing the ten in advance removes that work.` },
    { q: `How do you split the index over servers?`, a: `By a hash of the prefix. If I split by first letter, the server for "s" would be far busier than the one for "x". With a hash the load is even, and each request still goes to exactly one server, because one prefix is the whole question.` },
    { q: `How would you add personal suggestions?`, a: `I would keep the shared list as it is and add the user's own recent searches on top. Those can live in the browser, or in a small store by user id. Only that small part is personal, so the shared part stays cacheable.` },
    { q: `What about typing mistakes?`, a: `It is out of scope here. A cheap first step uses our own logs: people who type "wether" often search again for "weather", so we can store that pair as a correction. Real fuzzy matching needs a search index and costs more time per request.` },
    { q: `How do you know that the suggestions are good?`, a: `I would measure how often people pick one, at which position, and how many letters they typed before. A ranking change goes out as an [[q:ab-testing|A/B test]]. I would also watch how often the list is empty.` },
    { q: `What if the suggestions make themselves popular?`, a: `That is a real effect. People click what we show, so it gets more counts and stays on top. I would log whether a search was typed or picked from the list, and give picked ones less weight.` },
    { q: `How do you handle languages?`, a: `The language is part of the key, and each one has its own index. Cutting into letters also has to be done carefully. Japanese users type sounds first and convert them, so we would index both forms.` }
  ],
  quiz: [
    { q: `A trie finds the node for "n" in one step. Why is that not enough?`, o: ['Tries cannot hold phrases that contain spaces', 'The best phrases can be anywhere below it', 'A trie must be read from disk one letter at a time', 'Two users cannot walk through it at once'], a: 1, why: `Reaching the node is quick. Finding the most popular phrases under it needs a walk over the whole subtree, unless the list was stored in advance.` },
    { q: `The user types "ne", then "net". The answer for "ne" arrives last. What should happen?`, o: ['Show it, because it is the newer answer', 'Merge both lists and sort them', 'Ask the server for "net" once more', 'Ignore it'], a: 3, why: `Networks do not keep requests in order. The page must check which letters an answer belongs to.` },
    { q: `Why are the counts not updated in the index during each search?`, o: ['One search would rewrite the lists of about 20 prefixes', 'Redis cannot increase a number without locking the whole store', 'Users would see the numbers change while typing', 'It would make the index several times larger'], a: 0, why: `Writing to a log is one cheap step. Updating all prefixes would turn a read system into a heavy write system.` },
    { q: `Why must a phrase be typed by at least 50 different people?`, o: ['To save network traffic between the servers', 'To keep the trie balanced and quick to walk', 'To avoid showing private phrases', 'To make the order of the list exact'], a: 2, why: `A phrase that only a few people typed may be a name with an address. A minimum number of people is a simple privacy protection.` },
    { q: `Suggestions become personal for each user. Which part of the design suffers most?`, o: ['The daily search log', 'The edge cache', 'The list of blocked phrases', 'The daily index builder'], a: 1, why: `The CDN works because everybody gets the same answer. Personal answers cannot be shared, so more requests reach our servers.` },
    { q: `The hot list answers in 800 ms today. What is the right behaviour?`, o: ['Wait, because trends matter to users', 'Return an error so the browser can try again', 'Retry up to three times, then give up', 'Use the daily list alone'], a: 3, why: `An answer after 800 ms is useless to someone who is typing. The optional part must never delay the main part.` }
  ],
  recap: [`When there is no time to compute, compute earlier and store the answer.`, `Count in the background from a log. Keep the read path free of writes.`, `Answers that are the same for everyone belong in a cache close to the user.`, `Use a slow cheap path for most data and a small quick path for the few things that change.`, `An optional feature should fail silently and have a strict time limit.`, `The client is part of the design: waiting for a pause and dropping late answers matter as much as the server.`],
  sources: [
    { t: 'Facebook Engineering: The life of a typeahead query', u: 'https://engineering.fb.com/2010/05/17/web/the-life-of-a-typeahead-query/' },
    { t: 'Google: How Google autocomplete predictions work', u: 'https://support.google.com/websearch/answer/7368877' },
    { t: 'Redis creator: Auto complete with Redis', u: 'https://oldblog.antirez.com/post/autocomplete-with-redis.html' },
    { t: 'Elasticsearch: Suggesters, including the completion suggester', u: 'https://www.elastic.co/guide/en/elasticsearch/reference/current/search-suggesters.html' }
  ]
});
