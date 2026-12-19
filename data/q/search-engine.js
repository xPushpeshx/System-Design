SD.q({
  id: 'search-engine',
  story: `Open a thick cookbook and look for every recipe with fennel. You do not read 900 pages. You turn to the index at the back, find "fennel: 45, 112, 310", and go straight there. If you want fennel <em>and</em> orange, you compare two short lists of page numbers and keep those in both. A search engine does this for the whole web. The book is so large that the index itself must be torn into a thousand parts, and a thousand helpers each look in their own part at the same moment.`,
  core: `Three jobs are hidden in one search box. <b>Collect</b> the pages, <b>prepare</b> an index that turns "which pages contain this word?" into a quick lookup, and <b>rank</b> millions of matches so that the best ten come first. The prepared index does not fit on one machine, so each search asks many machines at once, and the whole answer is only as fast as the slowest one you wait for.`,
  clarify: [
    { q: `How many pages must be searchable?`, a: `10 billion pages.`, why: `The index will be many terabytes. It must be split, and the way you split it is the main decision of the design.` },
    { q: `How many searches a day, and how fast?`, a: `200 million a day, with results in under half a second for nearly everyone.`, why: `It leaves about 100 ms for matching and ranking, so everything slow has to be prepared in advance or kept in memory.` },
    { q: `How fresh must the index be?`, a: `Most pages within a few days. News within minutes.`, why: `Two promises again. A large index that is rebuilt slowly and a small one that takes new pages at once.` },
    { q: `Must every matching page be found?`, a: `No. Nobody reads result 4,000. The first ten must be good.`, why: `This permits shortcuts: stop early, skip weak pages, and even leave out a machine that does not answer in time.` },
    { q: `Are results personal?`, a: `Only by language and country.`, why: `Shared results can be reused from a cache. Many people search for the same things.` },
    { q: `Do we build the crawler too?`, a: `Assume that it exists and delivers pages. We only describe what we need from it.`, why: `The crawler is a large design of its own. See [[q:web-crawler|web crawler]].` }
  ],
  fr: [`Search by one or more words and get ten results, best first.`, `Show title, address and a short piece of text with the words in it.`, `Take in new and changed pages, and drop removed ones.`, `Support exact phrases in quotes.`],
  out: [`The crawler itself`, `Suggestions while typing (see [[q:typeahead|typeahead]])`, `Adverts next to the results (see [[q:ads-system|ads system]])`, `Image and video search`],
  nfr: [
    { k: 'Speed', v: 'Under 500 ms for 99% of searches', why: 'Of this, about 200 ms is our own work. The rest is network and drawing the page.' },
    { k: 'Availability', v: '99.99%, with slightly worse results allowed', why: 'If one part of the index is missing, results from the other 999 parts are still useful. An error page is not.' },
    { k: 'Quality', v: 'The best page in the first ten', why: 'It is the reason people come. It cannot be proved, only measured, by what people click and by human judges.' },
    { k: 'Freshness', v: 'News in under 5 minutes, the rest within days', why: 'It decides how many indexes we keep.' }
  ],
  est: {
    inputs: [
      { k: 'docs', l: 'Pages in the index', v: 1e10, min: 1e5, max: 1e12 },
      { k: 'terms', l: 'Different words per page', v: 300, min: 50, max: 2000 },
      { k: 'bpp', l: 'Bytes per index entry, compressed', v: 4, min: 1, max: 20, u: 'B' },
      { k: 'queries', l: 'Searches per day', v: 2e8, min: 1e4, max: 1e10 },
      { k: 'per', l: 'Pages per index part (shard)', v: 1e7, min: 1e5, max: 1e8 },
      { k: 'qps', l: 'Searches per second one server can do', v: 500, min: 10, max: 5000 }
    ],
    rows: [
      { l: 'Size of the index, one copy', f: v => v.docs * v.terms * v.bpp, u: 'B', n: 'One entry for each pair of word and page.' },
      { l: 'Number of shards', f: v => Math.ceil(v.docs / v.per), n: 'Each shard holds a complete small index of its own pages.' },
      { l: 'Index per shard', f: v => v.per * v.terms * v.bpp, u: 'B', n: 'Should fit in the memory of one server, so that searching never waits for a disk.' },
      { l: 'Searches per second at peak', f: v => v.queries / 86400 * 3, n: 'Three times the average.' },
      { l: 'Copies of each shard', f: v => Math.ceil(v.queries / 86400 * 3 * 0.6 / v.qps), n: 'Assumes that a result cache answers 40% of searches. The others go to every shard.' },
      { l: 'Index servers in total', f: v => Math.ceil(v.docs / v.per) * Math.ceil(v.queries / 86400 * 3 * 0.6 / v.qps), n: 'Shards times copies. More pages and more searches multiply each other.' },
      { l: 'Searches that meet a slow server', f: v => 100 * (1 - Math.pow(0.99, v.docs / v.per)), u: '%', n: 'If each server is slow only once in 100 times, and we wait for all shards.' }
    ],
    so: `The index is about 12 TB, so 1,000 shards of 12 GB fit in memory. With 7,000 searches a second at peak we need 9 copies of each shard, about 9,000 servers. The last row is the surprise: if each server is slow only 1% of the time, <b>practically every search meets a slow one</b>. So you cannot wait for all the shards. That single fact shapes the read path.`
  },
  api: [
    { sig: `GET /search?q=orange+fennel+salad&page=1&lang=en\n-> 200 {\n  "results": [ { "title": "...", "url": "https://...", "snippet": "..." } ],\n  "complete": true\n}`, d: `The public call. <code>complete: false</code> means that some shards did not answer in time. We do not show this to the user, but we count it.` },
    { sig: `// inside: merger to one shard\nsearchShard({ terms: ["orange", "fennel", "salad"], k: 100, deadlineMs: 50 })\n-> [ { docId: 81723, score: 14.2 }, ... ]`, d: `Each shard returns only ids and scores, at most 100. Titles and texts are fetched later, for the ten winners only.` },
    { sig: `// inside: after ranking\ngetSnippets({ docIds: [81723, ...], terms: [...] })\n-> [ { title, url, snippet } ]`, d: `A second, small step. Building a text piece for every match would be a huge waste.` }
  ],
  data: [
    { t: 'inverted index', store: 'Files, held in memory by index servers', cols: [['term', 'string, key', 'A word in its basic form'], ['doc_count', 'integer', 'How many pages contain it'], ['postings', 'sorted list of (doc_id, count, positions)', 'Sorted by doc_id and compressed']], why: `It answers the one question that matters: which pages contain this word? Sorted lists can be compared in one pass. See [[inverted-index]].` },
    { t: 'doc_features', store: 'Memory of index servers', cols: [['doc_id', 'integer, key'], ['length', 'integer', 'Words on the page'], ['page_rank', 'float'], ['language', 'string'], ['deleted', 'bit']], why: `Small facts used to score a page. They sit next to the index, because scoring reads them for every match.` },
    { t: 'documents', store: 'Sharded key-value store on disk', cols: [['doc_id', 'integer, key'], ['url', 'text'], ['title', 'text'], ['text', 'compressed'], ['fetched_at', 'timestamp']], why: `Read ten times per search to build the text pieces, and read in full by the index builder.` },
    { t: 'links', store: 'Files in object storage', cols: [['from_url', 'hash'], ['to_url', 'hash'], ['anchor_text', 'text', 'The words of the link']], why: `Input for PageRank. The words that others use to link to a page also describe it well.` }
  ],
  evolve: [
    { n: 'Read all the pages', how: `For each search, go through the text of every page and look for the words. This is what <code>grep</code> or SQL <code>LIKE '%word%'</code> does.`, breaks: `Fine for a folder of notes. For 10 billion pages one search would take hours.` },
    { n: 'An inverted index on one server', how: `Prepare a list for every word: the ids of all pages that contain it. A search for two words compares two sorted lists.`, breaks: `The index is 12 TB. It does not fit in the memory of one server, and the list for a common word has billions of entries.` },
    { n: 'Split the pages over 1,000 servers', how: `Each server indexes its own 10 million pages. A search is sent to all of them, and each returns its best 100. A merger keeps the best overall. This is called scatter-gather.`, breaks: `If one server dies, 0.1% of the web is missing. If one is slow, every search is slow. And matching the words says nothing about which page is good.` },
    { n: 'Copies, time limits and better ranking', how: `Keep 9 copies of each shard. Ask a second copy when the first is slow, and give up after a deadline. Rank in two rounds: a cheap score for all matches, then an expensive one for the best few hundred.`, breaks: `Rebuilding the whole index takes days, so this morning's news cannot be found.` },
    { n: 'Add a small fresh index and a result cache', how: `New pages go into a small index within minutes. Each search asks the large and the small one. Popular searches are answered from a cache.`, breaks: `This works at very large scale. The next step is understanding meaning ("cheap flights" also matches "low-cost tickets"), which adds a vector index beside this one.` }
  ],
  diagram: {
    nodes: [
      { id: 'user', l: 'Browser', kind: 'client', c: 0, r: 1, d: `Sends the words the user typed and shows the ten results that come back.`, x: `One user is affected. Nothing for you to do.` },
      { id: 'cache', l: 'Result cache', kind: 'cache', c: 1, r: 0, d: `Finished answers for popular searches, kept for a few minutes. Every hit saves work on a thousand servers.`, x: `About 40% of searches no longer stop here, so the load on the index rises by two thirds. Keep room for that, or drop the less important work.` },
      { id: 'qs', l: 'Query service', kind: 'service', c: 1, r: 1, d: `Cleans up the words, checks the cache, asks the mergers, does the final ranking and collects the text pieces.`, x: `It keeps no data. The [[load-balancing|load balancer]] in front (not drawn) uses another copy.` },
      { id: 'agg', l: 'Mergers', kind: 'service', c: 2, r: 1, d: `Send the search to every shard at once, wait up to 50 ms and merge the best results. One merger for about 30 shards, and one above them.`, x: `The query service asks another merger. They hold nothing that can be lost.` },
      { id: 'idx', l: 'Main index\n1,000 shards', kind: 'db', c: 3, r: 0, d: `Each shard is a full index of 10 million pages, held in memory, with 9 copies.`, x: `Another copy answers. If all copies of a shard are gone, results miss 0.1% of pages, and almost nobody notices.` },
      { id: 'fresh', l: 'Fresh index', kind: 'db', c: 3, r: 1, d: `A small index of pages from the last few days. It accepts new pages all the time.`, x: `New pages cannot be found until another copy takes over. Everything else works.` },
      { id: 'files', l: 'Index files', kind: 'blob', c: 4, r: 1, d: `Finished index versions in object storage. A file never changes after it is written.`, x: `Running servers keep working. New servers and new versions must wait.` },
      { id: 'rank', l: 'Link analysis', kind: 'worker', c: 2, r: 2, d: `A large batch job that computes PageRank from all links, every few days.`, x: `We use the old scores. They change slowly, so a week of delay is hardly visible.` },
      { id: 'crawl', l: 'Crawler', kind: 'external', c: 0, r: 3, d: `Delivers new and changed pages, and tells us which are gone.`, x: `The index gets old, but search works. Alert when the newest page is more than an hour old.` },
      { id: 'docs', l: 'Document store', kind: 'db', c: 1, r: 3, d: `The text and title of each page. Used to build the index, and to make the text pieces for the results.`, x: `We can show title and address from a small cache, without a text piece. Copies make this rare.` },
      { id: 'build', l: 'Index builder', kind: 'worker', c: 3, r: 3, d: `Splits text into words and writes the lists. A large batch for the main index and a steady stream for the fresh one.`, x: `A failed part of the batch is run again. For the fresh index, new pages wait in line.` }
    ],
    edges: [['user', 'qs', 'search'], ['qs', 'cache', 'look up'], ['qs', 'agg', 'words'], ['agg', 'idx', 'ask all'], ['agg', 'fresh', 'ask all'], ['qs', 'docs', 'text pieces'], ['crawl', 'docs', 'pages', 1], ['docs', 'rank', 'links', 1], ['rank', 'build', 'PageRank', 1], ['docs', 'build', 'all text', 1], ['build', 'files', 'new version', 1], ['files', 'idx', 'load', 1], ['build', 'fresh', 'new pages', 1]],
    flows: [
      { n: 'Search for "orange fennel"', steps: [['user', 'qs', 'The browser sends the words.'], ['qs', 'cache', 'Has anyone searched for this in the last minutes? This time the answer is no.'], ['qs', 'agg', 'The words go to the mergers in their basic form.'], ['agg', 'idx', 'All 1,000 shards are asked at the same moment. Each one compares its two lists and returns its best 100.'], ['agg', 'fresh', 'The fresh index is asked as well, in parallel.'], ['qs', 'agg', 'After at most 50 ms the merger returns the best few hundred, even if some shards did not answer.'], ['qs', 'docs', 'A slower, better ranking picks ten. Only for these we load title and text.'], ['user', 'qs', 'The page arrives. The answer is also put in the cache.']] },
      { n: 'Build the main index', steps: [['crawl', 'docs', 'The crawler has delivered new versions of many pages.'], ['docs', 'rank', 'A batch job reads all links and computes a PageRank for each page.'], ['docs', 'build', 'Another job reads all texts and creates the word lists, shard by shard.'], ['rank', 'build', 'The scores are stored next to the lists.'], ['build', 'files', 'Each shard becomes a set of files that will never change.'], ['files', 'idx', 'Servers load the new version copy by copy, so most copies are always in service.']] },
      { n: 'A news story appears', steps: [['crawl', 'docs', 'The crawler visits news sites every few minutes and finds the story.'], ['docs', 'build', 'The page goes to the stream part of the builder at once.'], ['build', 'fresh', 'It is added to the fresh index within seconds.'], ['agg', 'fresh', 'The next search finds it. In the result, its age counts as a plus.']] }
    ]
  },
  deep: [
    { t: 'The inverted index, with a worked example', h: `<p>Take four tiny pages:</p><table><thead><tr><th>Page</th><th>Text</th></tr></thead><tbody><tr><td>1</td><td>cats chase mice</td></tr><tr><td>2</td><td>mice eat cheese</td></tr><tr><td>3</td><td>cats and dogs chase cats</td></tr><tr><td>4</td><td>dogs eat cheese</td></tr></tbody></table><p>Turn it round, so that each word points to its pages. These lists are called <b>posting lists</b>.</p><table><thead><tr><th>Word</th><th>Pages (count)</th></tr></thead><tbody><tr><td>cats</td><td>1 (1), 3 (2)</td></tr><tr><td>chase</td><td>1 (1), 3 (1)</td></tr><tr><td>cheese</td><td>2 (1), 4 (1)</td></tr><tr><td>dogs</td><td>3 (1), 4 (1)</td></tr><tr><td>mice</td><td>1 (1), 2 (1)</td></tr></tbody></table><p>For "cats dogs", walk through [1, 3] and [3, 4] together, and find page 3. Because both lists are sorted, one pass is enough. For phrases in quotes the lists also store word positions: "dogs chase" needs "chase" exactly one position after "dogs".</p><p>Two tricks make it small and fast. Store the <em>difference</em> to the previous id and not the id itself, because small numbers need fewer bytes. And add skip marks, so that a short list can jump through a long one.</p>`, code: `// both lists are sorted by page id\nfunction intersect(a, b) {\n  const out = [];\n  let i = 0, j = 0;\n  while (i < a.length && j < b.length) {\n    if (a[i] === b[j]) { out.push(a[i]); i++; j++; }\n    else if (a[i] < b[j]) i++;   // a is behind, move it on\n    else j++;\n  }\n  return out;\n}\nintersect([1, 3], [3, 4]);       // [3]` },
    { t: 'BM25: how well does the page match the words?', h: `<p>BM25 is the standard formula for scoring text, and the default in Elasticsearch. It is built on three ideas that you can explain without maths.</p><ul><li><b>Rare words count more.</b> In the search "the axolotl", nearly all pages contain "the". With 10 billion pages, a word on 9 billion of them gets a weight of about 0.1. A word on 1 million pages gets about 9.2.</li><li><b>Repeating a word helps less and less.</b> With normal settings and a page of average length, one appearance gives 1.0, two give 1.4, ten give 2.0, and it can never pass 2.2. So writing "cheap cheap cheap" 500 times gains little.</li><li><b>Long pages get a small penalty.</b> A word that appears once in a tweet says more than once in a novel.</li></ul><p>The score of a page is the sum over all words of the search: weight of the word times the value for repetition. The settings are called <code>k1</code> (how fast repetition stops helping, usually 1.2) and <code>b</code> (how strong the length penalty is, usually 0.75).</p><p>BM25 looks only at the text. It cannot tell a trusted medical site from a page that copied the same words.</p>` },
    { t: 'PageRank: how much do others trust the page?', h: `<p>The founders of Google described this idea in 1998. A link is a recommendation. A link from a page that is itself recommended by many counts more.</p><p>Imagine a person who clicks on random links for ever. In 85% of cases they follow a link on the page. In 15% they get bored and jump to any random page. <b>PageRank is the share of time that this person spends on each page.</b></p><p>Example with three pages: A links to B and C, B links to C, and C links to A. Give each 1/3 and repeat the sharing until the numbers stop moving. You get A 0.39, B 0.21 and C 0.40. C wins because two pages point to it. A is nearly as strong with only one link, because that link comes from C.</p><p>It does not depend on the search words, so a batch job can compute it in advance. The final score combines it with BM25 and other signals: freshness, language, page speed, and what people click. Modern engines use many signals and a trained model. PageRank alone has been a target for cheating for decades, with whole networks of pages that exist only to link to each other.</p>`, code: `// links[p] = list of pages that p links to\nfunction pageRank(links, rounds = 50, d = 0.85) {\n  const n = links.length;\n  let r = new Array(n).fill(1 / n);\n  for (let t = 0; t < rounds; t++) {\n    const next = new Array(n).fill((1 - d) / n);\n    links.forEach((out, p) => {          // assumes every page has a link\n      for (const q of out) next[q] += d * r[p] / out.length;\n    });\n    r = next;\n  }\n  return r;\n}\npageRank([[1, 2], [2], [0]]);            // about [0.39, 0.21, 0.40]` },
    { t: 'Split by page or split by word?', h: `<p>There are two ways to cut the index, and this is the question a senior will press on.</p><ul><li><b>By page (document sharding).</b> Shard 7 has a full index of its own 10 million pages. Every search goes to all shards, but each does little work and returns 100 small results.</li><li><b>By word (term sharding).</b> Shard 7 has the complete lists for some of the words. A search for two words touches only two shards. That sounds better, but to compare the lists, one must be sent to the other. The list for "orange" may have 100 million entries of 4 bytes, so 400 MB over the network, for one search.</li></ul><p>Term sharding has more problems. The shard that holds a popular word is overloaded. Adding one page with 300 words means changing up to 300 shards. With document sharding it is one.</p><p>Google's description of its early cluster shows index shards that each hold a random selection of pages. Random matters: if you split by language or by date, some shards would do all the work.</p><p>Merging is correct here. Each page lives in one shard and gets its complete score there, so the best ten overall must be among the best of each shard.</p>` },
    { t: 'When you ask 1,000 servers, one is always slow', h: `<p>A server can be slow for a moment for many reasons: another program, memory cleaning, a full network. Say it happens in 1 of 100 requests. If you ask one server, 1% of users notice. If you ask 100 and wait for all, 63% of users notice (1 minus 0.99 to the power of 100). With 1,000, it is everyone. This is the <b>tail latency</b> problem, described by Google engineers in "The Tail at Scale".</p><p>You cannot make each server perfect, so build a fast whole from unreliable parts:</p><ul><li><b>Ask a second copy.</b> If a shard has not answered within the time that 95% of requests need, send the same question to another copy and take whichever answers first. This adds only about 5% more load.</li><li><b>Good enough.</b> At 50 ms, stop waiting. 995 of 1,000 shards give practically the same ten results.</li><li><b>Merge in levels.</b> One merger for about 30 shards, and one above. No machine has to handle 1,000 answers at once.</li></ul><p>A second request is only safe if it is cancelled when the first one answers, and if you limit it. If <em>all</em> shards are slow because of overload, doubling the questions makes it worse. See [[retries]].</p>` },
    { t: 'Changing an index that never changes', h: `<p>A compressed sorted list is quick to read and painful to change. To insert one page id in the middle you must rewrite the list. So index files are never changed. You write new ones and merge them later, the same idea as in [[storage-engines|LSM trees]].</p><ul><li><b>New page:</b> goes into a small new piece in the fresh index. A search asks all pieces.</li><li><b>Changed page:</b> the old version is marked as deleted with one bit, and the new one is added like a new page. The bit must be checked for each match.</li><li><b>Clean-up:</b> small pieces are merged into larger ones in the background, and deleted pages disappear for real. The next full build takes everything into the main index.</li></ul><p>When the same page is in the main and the fresh index, the merger keeps the newer version. Without this rule users would see the same page twice.</p><p>A new version of the main index goes out copy by copy. First one copy in one location, then compare its results with the old version for a few thousand known searches, then the rest. An index build with a bug is as dangerous as a code release with a bug.</p>` }
  ],
  decisions: [
    { q: `How do we split the index?`, options: [{ n: 'By page', good: 'Little network traffic, simple updates, and a lost shard costs 0.1% of pages.', bad: 'Every search uses every shard.' }, { n: 'By word', good: 'A search touches only a few shards.', bad: 'Huge lists move over the network, and popular words create hot shards.' }], pick: 0, why: `Local work in memory is cheap, while moving lists between machines is slow. And losing one shard makes results slightly worse, not wrong: with word sharding, a lost shard means that some words find nothing.`, flip: `If most searches are a single rare word over a huge archive, for example ids in log files, word sharding avoids asking 1,000 machines for nothing.` },
    { q: `How do we rank?`, options: [{ n: 'One formula for all matches', good: 'Simple and easy to explain.', bad: 'It must be cheap, so it is never very good.' }, { n: 'Two rounds', good: 'An expensive model on a few hundred pages instead of millions.', bad: 'A good page that loses in round one never gets a second chance.' }], pick: 1, why: `The first round only has to avoid losing good pages. The second can then spend a hundred times more effort per page.`, flip: `For the search box of a company wiki, BM25 plus a bonus for recent pages is enough.` },
    { q: `How do new pages get in?`, options: [{ n: 'Rebuild everything, often', good: 'One index, one code path.', bad: 'Reads 10 billion pages to add a few million. Takes days.' }, { n: 'Update the one index in place', good: 'Always fresh.', bad: 'Slow writes into compressed lists disturb the searches.' }, { n: 'Large index plus small fresh index', good: 'The large one stays fast, the small one stays current.', bad: 'Two places to search, and double results to remove.' }], pick: 2, why: `It matches what we promised: minutes for news, days for the rest.`, flip: `Below about 100 million documents, Elasticsearch does this merging of pieces for you. Use it and build nothing.` },
    { q: `What do we do when a shard is late?`, options: [{ n: 'Wait for it', good: 'Complete results.', bad: 'Nearly every search becomes slow.' }, { n: 'Continue without it', good: 'Steady speed.', bad: 'A few pages may be missing now and then.' }], pick: 1, why: `The user cannot see that one of ten billion pages was not considered. They do see a delay of a second.`, flip: `In a legal or medical search, where every match must be found, wait for all shards and tell the user if one is missing.` }
  ],
  failures: [
    { if: `An index server dies.`, then: `The merger uses one of the other eight copies. A new server loads 12 GB from the index files, which takes a minute or two.` },
    { if: `A new index version contains a bug and good pages vanish.`, then: `Only one copy has it at first. The comparison with known searches raises an alarm and the version is stopped. The old files still exist, so going back means loading them again.` },
    { if: `The result cache is emptied at peak time.`, then: `The index gets 7,000 searches a second instead of about 4,200. Nine copies can handle 4,500, so they are overloaded. Lower the work per search for a few minutes: ask for fewer results and skip the second ranking round, until the cache is warm.` },
    { if: `One search makes a shard run out of memory, for example 500 very common words.`, then: `If it is repeated on other copies, it kills those too. Limit the number of words and the time per search, and do not repeat a search that has already crashed two servers.` },
    { if: `A network of sites links to itself to reach the top.`, then: `Give such groups little or no PageRank, limit how much one host can pass on, and use other signals. This is a fight without an end, so plan people for it.` }
  ],
  mistakes: [
    { m: `Putting the pages in a SQL table and using LIKE.`, fix: `A normal index helps with the start of a text, not with a word in the middle. You need a list per word.` },
    { m: `Choosing word sharding because "it asks fewer machines".`, fix: `Count the bytes that move. Sending lists with millions of entries costs far more than asking 1,000 machines a small question.` },
    { m: `Adding up average times and forgetting the slowest server.`, fix: `With a thousand parallel calls the slowest one decides. Always say how you deal with the late ones.` },
    { m: `Loading titles and texts for all matches.`, fix: `Rank with ids and scores, and load the text for the ten winners at the end.` },
    { m: `Explaining only PageRank.`, fix: `PageRank knows nothing about the search words. You need the text score first, and then a way to combine them.` },
    { m: `Forgetting deleted pages.`, fix: `Use a deleted bit that is checked during the search, and clean up when pieces are merged.` }
  ],
  lld: {
    zoom: `We open the <b>Mergers</b> box. The index shards do simple, well-known work: walk sorted lists and add up BM25. The merger is where the tricky decisions from the deep dives become code: ask 30 shards at once, ask a second copy when one is slow, stop at 50 ms, drop a page that both indexes returned twice, and keep the best 100. The shards, the timer and the latency statistics stay outside behind small interfaces, so the logic can be tested without a network.`,
    flow: [
      `The query service calls <code>Merger.search(query)</code> with the words in their basic form and <code>k = 100</code>.`,
      `The merger calls <code>ShardGroup.ask(query)</code> on every group at once: one group per shard, plus one for the fresh index. Each call returns a <code>CompletableFuture</code> straight away, so nothing waits yet.`,
      `Inside <code>ShardGroup</code>, the request goes to one of the 9 copies, chosen in turn. A timer is set to the time that 95% of answers need, read from <code>LatencyTracker</code>.`,
      `If that copy fails, the group asks the next copy at once. If it is only slow and the timer fires, the group asks <code>HedgeBudget</code> for permission and then asks the next copy. Whichever copy answers first wins, and the other call is cancelled.`,
      `Back in the merger, every future has a deadline of 50 ms. A shard that has not answered by then counts as missing, not as an error.`,
      `The merger drops pages on the <code>RemovalList</code>, keeps the newer <code>Hit</code> when the same page came from both indexes, and keeps the best 100 with a small heap.`,
      `It returns a <code>MergeResult</code> with the hits and how many groups answered. The query service turns <code>answered &lt; asked</code> into <code>complete: false</code>.`
    ],
    classes: [
      { n: 'Merger', kind: 'class', role: `Scatter-gather with a deadline. It owns the rule "late means missing" and the rules for combining answers.`, has: ['List<ShardGroup> groups', 'RemovalList removed', 'Duration deadline'], does: ['MergeResult search(ShardQuery q)', 'static List<Hit> topK(Collection<Hit> hits, int k)'] },
      { n: 'ShardGroup', kind: 'class', role: `All copies of one shard. It picks a copy, and asks a second copy when the first is slow or fails.`, has: ['List<ShardClient> replicas', 'LatencyTracker latency', 'HedgeBudget budget', 'ScheduledExecutorService timer', 'AtomicInteger turn'], does: ['CompletableFuture<List<Hit>> ask(ShardQuery q)'] },
      { n: 'ShardClient', kind: 'interface', role: `One network call to one index server. The real one uses gRPC or HTTP. It must stop its call when the future is cancelled.`, does: ['CompletableFuture<List<Hit>> search(ShardQuery q)'] },
      { n: 'ShardQuery', kind: 'record', role: `The question sent to every shard. Immutable, so 31 threads can read it at once.`, has: ['List<String> terms', 'int k'] },
      { n: 'Hit', kind: 'record', role: `One match: a page id and its score. Text and title are fetched later, for ten winners only.`, has: ['long docId', 'double score', 'long version  // when this copy of the page was indexed'] },
      { n: 'MergeResult', kind: 'record', role: `The best hits, and how many groups were asked and answered, so the caller can count incomplete searches.`, has: ['List<Hit> hits', 'int asked', 'int answered'], does: ['boolean complete()'] },
      { n: 'LatencyTracker', kind: 'interface', role: `Keeps recent answer times for one group and reports the 95th percentile. A small histogram is enough.`, does: ['void record(Duration d)', 'Duration p95()'] },
      { n: 'HedgeBudget', kind: 'interface', role: `Allows second requests for at most about 5% of calls. It stops hedging from doubling the load when every shard is overloaded.`, does: ['boolean tryAcquire()'] },
      { n: 'RemovalList', kind: 'interface', role: `Page ids that must not be shown, copied to every merger within minutes.`, does: ['boolean contains(long docId)'] }
    ],
    patterns: [
      { p: 'Scatter-gather', where: 'Merger.search', why: `It follows from splitting by page: every shard holds part of the answer, so every shard is asked. Doing the calls as futures means 31 questions cost the time of the slowest one that we wait for, not the sum.` },
      { p: 'Hedged request', where: 'ShardGroup.ask with HedgeBudget', why: `The estimate showed that almost every search meets a slow server. A second request after the 95th percentile fixes the slow tail for about 5% extra load. The budget is the safety catch that the [[retries]] concept warns about.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructors of Merger and ShardGroup', why: `The timer, the latency numbers and the shard clients all arrive from outside. A test can give a shard that never answers, or a p95 of 1 ms, and check the behaviour without a real network or real waiting.` }
    ],
    code: { lang: 'Java 21', src: `public record ShardQuery(List<String> terms, int k) {}
public record Hit(long docId, double score, long version) {}
public record MergeResult(List<Hit> hits, int asked, int answered) {
  public boolean complete() { return answered == asked; }
}

public final class Merger {
  private final List<ShardGroup> groups;           // about 30 main shards plus the fresh index
  private final RemovalList removed;
  private final Duration deadline;                 // 50 ms

  public Merger(List<ShardGroup> groups, RemovalList removed, Duration deadline) {
    this.groups = List.copyOf(groups); this.removed = removed; this.deadline = deadline;
  }

  public MergeResult search(ShardQuery q) {
    List<CompletableFuture<Optional<List<Hit>>>> calls = new ArrayList<>();
    for (ShardGroup g : groups) {
      calls.add(g.ask(q)
          .thenApply(Optional::of)
          .exceptionally(e -> Optional.empty())                       // all copies failed
          .completeOnTimeout(Optional.empty(), deadline.toMillis(), TimeUnit.MILLISECONDS)); // late = missing
    }
    CompletableFuture.allOf(calls.toArray(new CompletableFuture<?>[0])).join(); // done by the deadline

    Map<Long, Hit> best = new HashMap<>();
    int answered = 0;
    for (CompletableFuture<Optional<List<Hit>>> call : calls) {
      Optional<List<Hit>> hits = call.join();
      if (hits.isEmpty()) continue;
      answered++;
      for (Hit h : hits.get()) {
        if (removed.contains(h.docId())) continue;                  // court order, still in the files
        best.merge(h.docId(), h, (a, b) -> a.version() >= b.version() ? a : b); // newer copy wins
      }
    }
    return new MergeResult(topK(best.values(), q.k()), groups.size(), answered);
  }

  static List<Hit> topK(Collection<Hit> hits, int k) {
    PriorityQueue<Hit> heap = new PriorityQueue<>(Comparator.comparingDouble(Hit::score)); // weakest on top
    for (Hit h : hits) {
      heap.offer(h);
      if (heap.size() > k) heap.poll();                             // never hold more than k
    }
    List<Hit> out = new ArrayList<>(heap);
    out.sort(Comparator.comparingDouble(Hit::score).reversed());
    return out;
  }
}

public final class ShardGroup {
  private final List<ShardClient> replicas;        // the 9 copies of one shard
  private final LatencyTracker latency;
  private final HedgeBudget budget;
  private final ScheduledExecutorService timer;
  private final AtomicInteger turn = new AtomicInteger();

  public ShardGroup(List<ShardClient> r, LatencyTracker l, HedgeBudget b, ScheduledExecutorService t) {
    this.replicas = List.copyOf(r); this.latency = l; this.budget = b; this.timer = t;
  }

  public CompletableFuture<List<Hit>> ask(ShardQuery q) {
    int i = Math.floorMod(turn.getAndIncrement(), replicas.size());  // round robin, safe after overflow
    ShardClient backup = replicas.get((i + 1) % replicas.size());
    CompletableFuture<List<Hit>> answer = new CompletableFuture<>();
    AtomicBoolean hedged = new AtomicBoolean();      // at most one second request
    long start = System.nanoTime();

    CompletableFuture<List<Hit>> primary = replicas.get(i).search(q);
    primary.whenComplete((hits, err) -> {
      if (err == null) {
        latency.record(Duration.ofNanos(System.nanoTime() - start));
        answer.complete(hits);
      } else if (hedged.compareAndSet(false, true)) {
        sendTo(backup, q, answer);                   // failed fast: no reason to wait
      }
    });
    ScheduledFuture<?> slow = timer.schedule(() -> {
      if (!answer.isDone() && budget.tryAcquire() && hedged.compareAndSet(false, true))
        sendTo(backup, q, answer);                   // slow: ask a second copy
    }, latency.p95().toNanos(), TimeUnit.NANOSECONDS);
    answer.whenComplete((hits, err) -> { slow.cancel(false); primary.cancel(true); }); // stop the loser
    return answer;
  }

  private static void sendTo(ShardClient c, ShardQuery q, CompletableFuture<List<Hit>> answer) {
    CompletableFuture<List<Hit>> call = c.search(q);
    call.whenComplete((hits, err) -> { if (err == null) answer.complete(hits); }); // first answer wins
    answer.whenComplete((hits, err) -> call.cancel(true));
  }
}` },
    conc: `<p>One merger handles hundreds of searches at once, and each search has 31 calls in flight, so answers arrive on many threads. Every search builds its own futures, map and heap, so nothing in that part is shared. <code>ShardQuery</code> and <code>Hit</code> are records and are read by many threads safely.</p><p>Inside one <code>ask</code>, two threads can race: the timer thread and the thread that delivers a failure. The <code>AtomicBoolean hedged</code> with <code>compareAndSet</code> lets only one of them send the second request. <code>CompletableFuture.complete</code> is also first-wins, so if both copies answer, the later answer is simply ignored.</p><p>The round-robin counter is an <code>AtomicInteger</code>, and <code>floorMod</code> keeps it correct after it overflows. <code>LatencyTracker</code> and <code>HedgeBudget</code> are shared by all searches and must be thread-safe themselves, for example with <code>LongAdder</code> buckets and a token bucket.</p>`,
    extend: `<p>The second merger level, one above 30 groups, needs no new code if a lower merger is wrapped as a <code>ShardClient</code>: the upper merger cannot tell a shard from a merger. That is the Liskov idea from [[solid]]. A new kind of index, such as a vector index for meaning, is one more <code>ShardGroup</code> in the list. Changing how hedging is limited means a new <code>HedgeBudget</code>, and <code>ShardGroup</code> stays closed for modification.</p><p>What we did not build: a general plug-in system for merge rules. There are two rules, "newer copy wins" and "removed pages are dropped", and they fit in four lines. Make them pluggable when a third real rule appears.</p>`,
    test: `<p>Unit tests use fake <code>ShardClient</code>s that return a fixed list, fail, or never answer, and a fake <code>LatencyTracker</code> with a fixed p95. One behaviour per test: a shard that never answers gives <code>answered = asked - 1</code> after the deadline and no exception; the same page from both indexes appears once, with the newer version; a removed page never appears; <code>topK</code> returns the best k in order.</p><p>For hedging, use a primary that answers after 30 ms and a p95 of 5 ms: the backup is called once and its answer wins. With a budget that says no, the backup is never called. A failing primary calls the backup at once. A load test then checks that hedges stay near 5% of calls.</p>`
  },
  twists: [
    { q: `Now results must be personal: what each user clicked before changes the order.`, a: `Go back to <b>Ask</b>, because we assumed results depend only on language and country. The result cache was built on that answer. If whole result pages became personal, it would stop answering 40% of searches, and each shard would need about 14 copies instead of 9. So keep personal data out of the shards. The shards and the first ranking round stay the same for everyone, and the cache now stores that shared list of a few hundred candidates per search. Only the final ranking step adds the user's history, read from a small per-user store. A new part appears, that user store, and the main index does not change at all.` },
    { q: `Now it is a search over court documents, and every matching document must be found.`, a: `Go back to <b>Ask</b> and <b>Break it</b>. We had assumed "nobody reads result 4,000", and that answer allowed the shortcuts. Now they are wrong. The decision "What do we do when a shard is late?" flips to "wait for it", which is exactly its flip. If a shard has no healthy copy, the page tells the user that results are incomplete, instead of hiding it. Stopping early and skipping weak pages are no longer allowed. Ranking matters less than counting: lawyers often sort by date. The collection is also far smaller than 10 billion web pages, so fewer shards help keep the wait for the slowest one short. The inverted index and splitting by page stay the same.` },
    { q: `Now a court can order a page removed from results, and it must vanish within one hour.`, a: `Go back to <b>Go deep</b>. The main index is a set of files that are only rebuilt every few days, so we cannot edit it in place. A new part appears: a small removal list of page ids, copied to every merger within minutes. The merger drops those ids before it returns results, and asks for a few extra results so the page still shows ten. The result cache must also be emptied for searches that showed the page, or it keeps serving it. The next index build leaves the page out, and then the id can leave the removal list. It is a deleted bit kept in one small place, instead of in 9,000 index servers. Splitting by page, the shards and the ranking stay the same.` }
  ],
  pitch: `A crawler delivers the pages. Offline, a builder turns them into an inverted index, a sorted list of page ids for every word, and a batch job computes PageRank from the links. The index is about 12 terabytes, so I split it by page into 1,000 shards that fit in memory, with nine copies each. A search goes to all shards at once. Each compares its lists, scores the matches with BM25 and PageRank, and returns its best hundred ids. A merger combines them, a better model ranks the top few hundred, and only then we load titles and text for ten results. With a thousand parallel calls somebody is always slow, so we ask a second copy when a shard is late, and stop waiting after 50 milliseconds. A small fresh index covers news, and a cache answers popular searches.`,
  asks: [
    { q: `Why does every search go to all shards? Is that not wasteful?`, a: `It is the price for splitting by page. Each shard does a small job in memory. The alternative is to send long lists between machines, and that costs more. To reduce the work, I would keep the best pages in a first set of shards and ask the others only when the first set has too few results.` },
    { q: `How do you find exact phrases?`, a: `The lists also store the position of each word. For "new york" I find pages with both words and check that the positions are next to each other. It makes the index several times larger, so for very common pairs it can pay to index the pair as one word.` },
    { q: `How do you know that a ranking change is better?`, a: `First offline: human judges have rated pages for a few thousand searches, and I compare the order. Then an [[q:ab-testing|A/B test]] with real users. I would look at how often people click a result and do not come straight back.` },
    { q: `How do you store words: "run", "running", "ran"?`, a: `The same steps run on pages and on searches: lower case, split into words, and reduce to a basic form. It must be the same code on both sides. If the rules differ, words exist in the index and can never be found.` },
    { q: `Would you use Elasticsearch for this?`, a: `For a product or a company site, yes, without hesitation. It uses the same ideas: an inverted index, document shards, BM25 and scatter-gather. At 10 billion pages I would expect to need my own builder and ranking.` },
    { q: `What about searching by meaning?`, a: `I would add a second index of vectors, in which texts with a similar meaning are near each other, and merge both result lists before the final ranking. I would keep the word index, because it is better for names, codes and rare words.` },
    { q: `How would you run this in several regions?`, a: `Each region gets a full copy of the index, because searches only read. The build happens in one place, and the files are copied. It costs storage, but a whole region can fail and users are sent to the next one.` }
  ],
  quiz: [
    { q: `What does an inverted index store?`, o: ['For each page, all the words on it', 'For each word, its pages', 'For each user, their earlier searches', 'All pages in reverse order of age'], a: 1, why: `The question at search time starts with a word. So the word must be the key.` },
    { q: `Each server is slow in 1% of cases. You ask 100 and wait for all. How many searches are slow?`, o: ['1%', '10%', 'Nearly two thirds', 'None, the work is shared'], a: 2, why: `All 100 are fast with a chance of 0.99 to the power of 100, about 37%. So 63% meet at least one slow server.` },
    { q: `Why is word sharding usually the worse choice for web search?`, o: ['Long lists must travel between machines', 'Words cannot be hashed evenly over the shards', 'It needs several times more disk space', 'PageRank stops working'], a: 0, why: `To find pages with both words, the two lists must meet in one place. With page sharding they are already on the same machine.` },
    { q: `A page repeats "cheap flights" 500 times. What does BM25 do?`, o: ['Multiplies the score of the page by 500', 'Removes the page from the index as spam', 'Ignores these words on this page', 'Gives it a little more'], a: 3, why: `The value of repetition levels off. After about ten times there is almost nothing more to gain.` },
    { q: `Two pages have the same text score. One has many links from trusted sites. What decides?`, o: ['The page with fewer words', 'PageRank, computed before the search', 'The page that comes first in the index', 'The shard with the lower number'], a: 1, why: `Links show what others think of the page. The score does not depend on the search words, so it is ready in advance.` },
    { q: `How does a page from five minutes ago get into the results?`, o: ['The main index is rebuilt for each new page', 'The result cache is emptied', 'A small fresh index is searched too', 'The browser adds it to the results'], a: 2, why: `Rebuilding takes days. A small index can take new pages at once, and the merger combines both.` }
  ],
  recap: [`Turn the data round so that the question becomes the key. That is all an index is.`, `Split data so that each machine can finish its part alone. Moving data between machines is the slow part.`, `With many parallel calls the slowest decides. Plan for the late ones with second requests and deadlines.`, `Rank in rounds: cheap for many, expensive for few.`, `Keep large files unchanged, put new data in a small place and merge later.`, `Decide what you may leave out. Slightly incomplete and fast can be better than complete and slow.`],
  sources: [
    { t: 'Google paper: Web Search for a Planet, the Google Cluster Architecture', u: 'https://research.google/pubs/web-search-for-a-planet-the-google-cluster-architecture/' },
    { t: 'Brin and Page: The Anatomy of a Large-Scale Hypertextual Web Search Engine', u: 'https://research.google/pubs/the-anatomy-of-a-large-scale-hypertextual-web-search-engine/' },
    { t: 'The Tail at Scale, summarised by Adrian Colyer', u: 'https://blog.acolyer.org/2015/01/15/the-tail-at-scale/' },
    { t: 'Elastic: The BM25 algorithm and its variables', u: 'https://www.elastic.co/blog/practical-bm25-part-2-the-bm25-algorithm-and-its-variables' }
  ]
});
