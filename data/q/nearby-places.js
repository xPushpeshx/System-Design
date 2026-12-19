SD.q({
  id: 'nearby-places',
  story: `Imagine a city map with a grid printed on it, like the ones in old street atlases. To find a café near you, you do not read the list of every café in the country. You find your square, look at the cafés written in it, and then glance at the eight squares around it in case the closest one is just over the line. Almost every "near me" system works this way.`,
  core: `Databases are good at sorting things in <b>one</b> order: by name, by date, by price. A place on a map has <b>two</b> numbers, and "near" depends on both at once. The hard part is turning two numbers into something an index can search, without missing the shop that is ten metres away on the other side of a line.`,
  clarify: [
    { q: `Do the places move?`, a: `No. Shops and restaurants stay put. Details such as opening hours change now and then.`, why: `This is the most important question. Fixed places mean few writes, so we can build a heavy index and copy it to many machines. Moving drivers need a different design, see [[q:ride-sharing|ride sharing]].` },
    { q: `How many places, and how many searches?`, a: `100 million places worldwide. 100 million people a day, each searching about 3 times.`, why: `It tells us whether the index fits in the memory of one machine. If it does, we can copy it instead of splitting it.` },
    { q: `How far may the user search?`, a: `From 100 metres to 50 kilometres. The default is 1 km.`, why: `The radius decides how big our map squares should be. Squares that suit 1 km are far too small for 50 km.` },
    { q: `Is it "closest first" or "best first"?`, a: `Best first: a mix of distance, rating and how well it matches.`, why: `If it were only distance we could stop at the first 20 found. A mix means we must collect a larger group of candidates, score them, and then cut to 20.` },
    { q: `Can users filter, for example "open now" or "vegan"?`, a: `Yes: category, open now, price, and words in the name.`, why: `The search must combine a location with ordinary filters and with text. That pushes us towards a search engine rather than a simple lookup table.` },
    { q: `When an owner changes opening hours, how soon must it show?`, a: `Within a minute in search. At once on the place's own page.`, why: `A minute of slack lets us update the search index in the background. See [[consistency]].` }
  ],
  fr: [`Given a point and a radius, return the best nearby places.`, `Filter by category, price, "open now" and words in the name.`, `Show the details page of one place.`, `Let owners add and edit a place.`],
  out: [`Writing and moderating reviews. We only read an average rating.`, `Directions and travel time (see [[q:eta-location|ETA]])`, `Personal recommendations`, `Things that move, such as drivers or friends`],
  nfr: [
    { k: 'Search speed', v: 'Under 200 ms at the server for 99% of searches', why: 'People move the map and expect the pins to follow. Phone networks already add their own delay.' },
    { k: 'Availability', v: '99.99% for searching', why: 'Someone is standing in the street, hungry. An index that is a few minutes old is much better than an error page.' },
    { k: 'Freshness', v: 'Edits visible in search within 1 minute', why: 'Places change rarely, so a small delay hurts nobody.' },
    { k: 'No silent misses', v: 'Every matching place inside the radius is considered', why: 'A shop missing because of a grid line is a bug that nobody reports and the owner never forgives.' }
  ],
  est: {
    inputs: [
      { k: 'users', l: 'People searching per day', v: 1e8, min: 1e5, max: 1e9 },
      { k: 'per', l: 'Searches per person per day', v: 3, min: 1, max: 30 },
      { k: 'places', l: 'Places in the world', v: 1e8, min: 1e5, max: 1e9 },
      { k: 'entry', l: 'Bytes per place in the index', v: 64, min: 24, max: 500, u: 'B' },
      { k: 'detail', l: 'Bytes per place in the database', v: 2000, min: 200, max: 20000, u: 'B' },
      { k: 'edits', l: 'Places changed per day', v: 1e6, min: 1000, max: 1e8 }
    ],
    rows: [
      { l: 'Searches per second, average', f: v => v.users * v.per / 86400, n: 'A day has 86,400 seconds.' },
      { l: 'Searches per second, at peak', f: v => v.users * v.per / 86400 * 3, n: 'Everyone looks for lunch at the same time. Three times the average is a fair guess.' },
      { l: 'Place edits per second', f: v => v.edits / 86400, n: 'Tiny. One ordinary database is plenty for writing.' },
      { l: 'Searches for each edit', f: v => v.users * v.per / v.edits, n: 'A very read-heavy system. Work done while writing is paid back hundreds of times.' },
      { l: 'Size of a minimal location index', f: v => v.places * v.entry, u: 'B', n: 'Id, position, category, rating and price. With names and text it grows several times.' },
      { l: 'Size of the main database', f: v => v.places * v.detail, u: 'B', n: 'Text only. Photos live in object storage.' }
    ],
    so: `About 3,500 searches a second, 10,400 at peak, against only 12 edits a second. The location index is about 6.4 GB, so <b>the whole world fits in the memory of one server</b>. The problem is therefore the number of searches, not the amount of data. You solve that with copies ([[replication]]), and you do not need to split the map between machines.`
  },
  api: [
    { sig: `GET /v1/places/search?lat=52.52&lng=13.40&radius=1000&category=cafe&openNow=true&limit=20\n-> 200 { "places": [{ "id": "p_81", "name": "Kaffee Eck", "distanceM": 240, "rating": 4.6 }],\n         "next": "eyJz..." }`, d: `The main call. <code>next</code> is a cursor: an opaque marker that says where the next page starts. Reject a radius over 50 km with <code>400</code>, because one careless client asking for the whole planet would be very expensive. Coordinates are personal data, so do not keep them in full in the access logs.` },
    { sig: `GET /v1/places/{id}\n-> 200 { "id": "p_81", "name": "Kaffee Eck", "hours": [...], "phone": "..." }`, d: `The details page. It reads the database, not the search index, so an owner sees an edit at once.` },
    { sig: `PUT /v1/places/{id}\nIf-Match: "v7"\n{ "hours": [...] }\n-> 200   or   412 Precondition Failed`, d: `An owner edits a place. <code>If-Match</code> carries the version they were looking at, so two people editing together cannot silently overwrite each other.` }
  ],
  data: [
    { t: 'places', store: 'PostgreSQL with the PostGIS extension', cols: [['id', 'bigint, primary key'], ['name', 'text'], ['location', 'geography(Point)', 'A real map type with a spatial index, not two plain number columns'], ['category', 'text'], ['hours', 'json', 'Opening times in local time, plus the time zone name'], ['rating_sum, rating_count', 'bigint', 'Keep both, so the average can be updated and weighted'], ['version', 'int', 'Goes up by one on every edit']], why: `The source of truth. It is small (about 200 GB), it is written 12 times a second, and we want [[transactions]] for edits. Any team can run this.` },
    { t: 'place_changes', store: 'Same database (an outbox table)', cols: [['seq', 'bigint, primary key'], ['place_id', 'bigint'], ['version', 'int']], why: `Written in the same transaction as the edit, so a change can never be saved without also being announced. This is the [[outbox]] pattern.` },
    { t: 'place index', store: 'OpenSearch or Elasticsearch, several copies', cols: [['id', 'keyword'], ['name', 'text', 'Searchable by word'], ['location', 'geo_point', 'The engine builds a tree over positions'], ['category, price', 'keyword'], ['rating, hours', 'numbers', 'Used for filtering and scoring']], why: `Only what is needed to filter, rank and draw one line in a list. It can be rebuilt from the database at any time, so losing it is annoying and not a disaster.` }
  ],
  evolve: [
    { n: 'Two number columns and an index', how: `Store <code>lat</code> and <code>lng</code>, add an index on <code>(lat, lng)</code>, and ask for rows between two latitudes and two longitudes.`, breaks: `The index sorts by latitude first. A range on latitude selects a thin belt around the entire planet, and the database must then throw away everything in that belt with the wrong longitude. With 100 million places, it reads tens of thousands of rows to return forty.` },
    { n: 'A real spatial index in the database', how: `Turn on PostGIS and create a spatial index on the point. It groups nearby points into boxes, and boxes into bigger boxes, so a search opens only the boxes that touch your circle.`, breaks: `Correct and fast. For a city guide or an internal tool, <b>stop here</b>. At 10,400 searches a second, with text search and scoring on top, one database is too busy, and heavy searches slow down the owners' edits.` },
    { n: 'A separate search index, with copies', how: `Copy the searchable fields into a search engine. It combines words, filters and distance in one query. Add as many copies as the traffic needs. A worker keeps it up to date from the database.`, breaks: `In a busy square at noon, thousands of people run nearly the same search. Their coordinates differ by a few metres, so a cache keyed by exact position never gets a hit.` },
    { n: 'Cache by map cell, not by exact position', how: `Round the user's position to a small grid cell. Cache the list of <em>candidates</em> for that cell and those filters for a minute. Then compute the true distance and ranking for each user from that list.`, breaks: `This covers one region well. For a worldwide service, run the same read path on several continents, each with a full copy of the index. Edits still go to one place.` }
  ],
  diagram: {
    nodes: [
      { id: 'user', l: 'Phone', kind: 'client', c: 0, r: 1.25, d: `Sends its position, the radius and the filters. It waits until the map stops moving before it asks, so a drag does not cause thirty searches.`, x: `One user is affected. Nothing for you to do.` },
      { id: 'lb', l: 'Load balancer', kind: 'lb', c: 1, r: 1.25, d: `Sends searches and page views to healthy copies of the right service.`, x: `Everything stops, so run at least two, or use the managed one from your cloud.` },
      { id: 'search', l: 'Search service', kind: 'service', c: 2, r: 0.5, d: `Turns the position into a cell, collects candidates, checks the exact distance, scores them and returns the top 20. It keeps no state of its own.`, x: `Other copies take over. If all are down, search fails but place pages still open.` },
      { id: 'cache', l: 'Cell cache\n(Redis)', kind: 'cache', c: 3, r: 0, d: `Holds candidate lists by cell and filters, for about a minute. Busy city centres are answered from here.`, x: `All searches reach the index. Plan enough index copies to survive this, and test it.` },
      { id: 'index', l: 'Place index', kind: 'db', c: 3, r: 1, d: `Answers "which places match these words and filters near this point?". Every copy holds the whole data set.`, x: `If one copy dies, the others serve. If all die, search is down until it is rebuilt from the database, which can take hours. Keep snapshots to make that faster.` },
      { id: 'place', l: 'Place service', kind: 'service', c: 2, r: 2, d: `Shows one place and saves edits. Reads here are simple lookups by id.`, x: `Owners cannot edit and details pages fail. Search results still appear.` },
      { id: 'db', l: 'Places database', kind: 'db', c: 3, r: 2, d: `The source of truth for every place. If the index disagrees with it, the database is right.`, x: `A standby is promoted. Edits fail for about a minute. Searching does not notice.` },
      { id: 'replica', l: 'Read replica', kind: 'db', c: 3, r: 3, d: `A copy that serves details pages and can take over if the main database fails.`, x: `Reads move to the main database, which can carry them for a while.` },
      { id: 'stream', l: 'Change queue', kind: 'queue', c: 4, r: 2, d: `Carries "place 81 changed" messages from the outbox table to whoever needs them.`, x: `Edits stay safe in the outbox table and are sent later. Search results go stale meanwhile.` },
      { id: 'indexer', l: 'Indexer', kind: 'worker', c: 4, r: 1, d: `Reads the changes, builds the search document and writes it to the index. It ignores a change that is older than what is already there.`, x: `Search shows old data until it restarts. Alert when the oldest waiting change is more than a minute old.` }
    ],
    edges: [['user', 'lb', 'HTTPS'], ['lb', 'search'], ['lb', 'place'], ['search', 'cache', 'by cell'], ['search', 'index', 'on a miss'], ['place', 'db', 'edit'], ['place', 'replica', 'read'], ['db', 'replica', 'copy', 1], ['db', 'stream', 'outbox', 1], ['stream', 'indexer', '', 1], ['indexer', 'index', 'update', 1]],
    flows: [
      { n: 'Search near me', steps: [['user', 'lb', 'The phone asks for cafés within 1 km of where it stands.'], ['lb', 'search', 'Any copy of the search service can take the request.'], ['search', 'cache', 'It rounds the position to a cell and looks for "cafés around this cell". In a busy area, somebody asked seconds ago.'], ['search', 'index', 'On a miss, it asks the index for matching places around the whole cell, then stores that list for a minute.'], ['user', 'lb', 'The service measures the exact distance from this user, drops anything outside the circle, scores the rest and returns 20.']] },
      { n: 'Open a place', steps: [['user', 'lb', 'The user taps on a result.'], ['lb', 'place', 'The request goes to the place service, which is separate from search.'], ['place', 'replica', 'One lookup by primary key. Full opening hours, phone number and links to photos come back.']] },
      { n: 'Owner edits hours', steps: [['user', 'lb', 'The owner saves new opening hours.'], ['lb', 'place', 'The place service checks that this person owns the place.'], ['place', 'db', 'One transaction saves the new hours and writes a row in the outbox table.'], ['db', 'stream', 'A relay reads the outbox and publishes "place 81 is now version 8".'], ['stream', 'indexer', 'The indexer picks up the change within seconds.'], ['indexer', 'index', 'It replaces the search document. The cached cells forget the old version within a minute.']] }
    ]
  },
  deep: [
    { t: 'Geohash: turning two numbers into one', h: `<p>A geohash cuts the world in half again and again. First question: is the point in the west half or the east half? Write 0 or 1. Then: south or north? Write 0 or 1. Then halve again. After a few dozen steps you have one long number that names a small box.</p><p>The useful property is that <b>points in the same box share the same beginning</b>. Written as text, every place in one part of Berlin starts with <code>u33d</code>. "Find everything in this box" becomes "find everything that starts with u33d", and an ordinary sorted index does that very well.</p><p>The length of the text sets the size of the box. 5 characters is about 5 km wide, 6 is about 1.2 km by 0.6 km, and 7 is about 150 metres.</p><p>Redis works this way inside. It stores positions as 52-bit geohash numbers in a sorted set, so <code>GEOSEARCH</code> is really a few range reads plus a distance check.</p>`, code: `// Returns the box as a string of 0s and 1s. More steps = smaller box.\nfunction geoBits(lat, lng, steps) {\n  const la = [-90, 90], lo = [-180, 180];\n  let out = '';\n  for (let i = 0; i < steps; i++) {\n    const even = i % 2 === 0;            // take turns: longitude, latitude\n    const range = even ? lo : la, x = even ? lng : lat;\n    const mid = (range[0] + range[1]) / 2;\n    if (x >= mid) { out += '1'; range[0] = mid; }\n    else          { out += '0'; range[1] = mid; }\n  }\n  return out;\n}` },
    { t: 'The border problem, and the fix', h: `<p>You stand at the edge of your box. The best café is 10 metres away, but it lies in the next box. If you only search your own box, you never see it. Worse, two neighbouring boxes can have names that share <b>nothing</b> at the beginning, because a line from one of the first cuts runs between them. So "take a shorter prefix" is not a safe cure either.</p><p>The standard fix has three steps:</p><ol><li>Choose a box size at least as wide as your radius.</li><li>Search your own box <b>and its eight neighbours</b>. A circle of that radius cannot reach beyond them.</li><li>Measure the true distance to every candidate and drop those outside the circle. Nine boxes cover far more ground than the circle does, so most candidates are dropped here.</li></ol><p>Step 3 needs the distance on a sphere (the <em>haversine</em> formula). Do not use plain <code>x² + y²</code> on degrees: one degree of longitude is about 111 km at the equator and about 68 km in Berlin.</p><p>Spatial indexes in PostGIS and in search engines handle all of this for you. You should still know it, because you will meet the same bug wherever somebody rounds coordinates by hand.</p>` },
    { t: 'Quadtree, S2 and H3: the other names you will hear', h: `<p>A <b>geohash</b> box has the same size in Manhattan and in the desert. One box holds 5,000 places and another holds none. The alternatives treat this, or the shape of the boxes, differently.</p><ul><li><b>Quadtree.</b> Start with one square for the world. When a square holds more than, say, 100 places, split it into four. Cities end up with tiny squares and oceans with one huge one. It usually lives in memory, and you build it yourself.</li><li><b>R-tree.</b> Groups nearby objects in boxes that may overlap. PostGIS uses this idea. It also handles shapes, such as a park or a delivery zone, and not only points.</li><li><b>S2</b> (from Google). Wraps the globe in a cube and cuts each face into four again and again. Each cell has one 64-bit number, and cells nest exactly.</li><li><b>H3</b> (from Uber). Uses hexagons. All six neighbours of a hexagon are the same distance from its centre, while a square has near ones at its sides and far ones at its corners. That makes hexagons good for <b>counting and smoothing</b>, as in [[q:surge-pricing|surge pricing]]. The price is that small hexagons do not fit exactly inside a big one.</li></ul><p>For "find shops near me", all of them work. Use what your database already offers. More in [[geo-index]].</p>` },
    { t: 'From candidates to a good top 20', h: `<p>Finding places is half the job. Ordering them is the half users notice.</p><p><b>Filter early, score late.</b> Category and price cut the list cheaply inside the index. "Open now" depends on the time in the place's own time zone, so compare with local opening hours at the moment of the search. Never cache the answer to "open now" for long.</p><p><b>Do not trust a plain average.</b> One review of 5.0 should not beat 500 reviews with an average of 4.6. A common trick is to pretend that every place starts with, say, 10 reviews at the overall average of 3.8. The single 5.0 becomes (38 + 5) / 11 = 3.9. The busy place becomes (38 + 2300) / 510 = 4.6. Order restored.</p><p><b>Mix the signals.</b> For example: score = rating part + word match part − distance part. Start with weights chosen by hand, then adjust them by testing with real users.</p><p><b>Empty areas.</b> In a village, 1 km may contain nothing. If fewer than 20 places come back, double the radius and try again, up to the 50 km limit. Tell the user that you widened the search.</p>` }
  ],
  decisions: [
    { q: `How do we index positions?`, options: [{ n: 'Geohash text in an ordinary index', good: 'Works in any database. Easy to explain and to cache.', bad: 'You handle neighbours and exact distance yourself. Fixed box size.' }, { n: 'Built-in spatial index', good: 'Handles borders and distance for you. Well tested.', bad: 'Needs PostGIS or a search engine.' }, { n: 'Own quadtree in memory', good: 'Adapts to crowded and empty areas. Very fast.', bad: 'You write, test and rebuild it after each restart.' }], pick: 1, why: `The hard cases, such as borders and shrinking degrees, are already solved by people who do only that. Our places hardly change, so we need nothing special.`, flip: `If the points moved every few seconds, like drivers, I would use plain cells in memory, because moving a point between two cells is very cheap.` },
    { q: `Search in the main database or in a separate search engine?`, options: [{ n: 'Main database', good: 'One system. Edits are visible at once.', bad: 'Heavy searches compete with edits. Text ranking is basic.' }, { n: 'Separate search engine', good: 'Text, filters and distance in one query. Copies are easy to add.', bad: 'A second copy of the data that is always slightly behind.' }], pick: 1, why: `We have 10,400 searches a second at peak, with text and scoring, and a minute of delay is allowed.`, flip: `Below a few hundred searches a second, PostGIS with one read replica does the job and gives you one less system to operate.` },
    { q: `Copy the whole index, or split it by area?`, options: [{ n: 'Full copy on every machine', good: 'Any machine answers any search. Simple to grow.', bad: 'Every machine stores everything.' }, { n: 'Split by region', good: 'Each machine holds less.', bad: 'Uneven load: Tokyo is busy while the ocean sleeps. Searches near an edge need two machines.' }], pick: 0, why: `The location part is about 6.4 GB, and perhaps a few tens of GB with names and text. That fits on one machine, so splitting would add problems and solve none.`, flip: `If we indexed billions of items, or full review texts, it would no longer fit and I would split. I would split by a hash of the place id, so that no single machine owns a busy city.` },
    { q: `What is the cache key?`, options: [{ n: 'Exact position', good: 'No rounding logic.', bad: 'Two people never stand on the same centimetre. Almost no hits.' }, { n: 'Map cell plus filters', good: 'Neighbours share one entry.', bad: 'You must fetch a bit more than the circle and re-check distances.' }], pick: 1, why: `A cache only helps when different requests share a key. Rounding creates the sharing. The exact distance check afterwards keeps the answer correct.`, flip: `If traffic were low or spread thin, the hit rate would be poor and I would drop this cache completely.` }
  ],
  failures: [
    { if: `The cell cache goes down at lunchtime.`, then: `Every search reaches the index. Keep enough index copies for the full peak, not for "peak minus cache". If it still struggles, limit the search to fewer candidates instead of failing.` },
    { if: `The indexer stops for three hours.`, then: `Search keeps working with old data. Nothing is lost, because the changes wait in the queue. Alert on the age of the oldest waiting change, since no user will report it.` },
    { if: `An update arrives twice, or an old one arrives after a newer one.`, then: `Each document carries the version number from the database. The index refuses a write with a lower version. Doing the same write twice gives the same result, so it is harmless. See [[idempotency]].` },
    { if: `A new index version has wrong settings and ranks badly.`, then: `Build it beside the old one, compare answers for a set of known searches, then switch a name (an alias) from old to new. If something is wrong, switch back in seconds.` },
    { if: `A client asks for a 50 km radius around central Tokyo.`, then: `Tens of thousands of places match. Cap the number of candidates the index returns, for example 500 already sorted by a rough score, and set a time limit on the query.` },
    { if: `Someone copies our whole database by searching every square of the map.`, then: `Limit calls per account and per address (see [[q:rate-limiter|rate limiter]]), limit how many pages deep a search can go, and watch for callers who move across the map in a straight line.` }
  ],
  mistakes: [
    { m: `Putting an index on latitude and another on longitude and calling it solved.`, fix: `Each index finds a belt around the world. The database must still compare two huge lists. Use an index that understands both numbers together.` },
    { m: `Searching only the cell the user is in.`, fix: `Always include the neighbours, then check the exact distance.` },
    { m: `Calculating the distance to every place and sorting.`, fix: `That is 100 million calculations per search. First use the index to get a few hundred candidates, then calculate.` },
    { m: `Splitting the data by city because "it is a map".`, fix: `Look at the size first. A few gigabytes fit on one machine, and city shards are very unevenly loaded.` },
    { m: `Caching "open now" results for an hour.`, fix: `The answer changes with the clock. Cache the opening hours and compare with the time on each request.` },
    { m: `Treating degrees as metres.`, fix: `A degree of longitude shrinks as you move away from the equator. Use a library function or a map type.` }
  ],
  lld: {
    zoom: `We open the <b>Search service</b> box. It holds no data, but every rule that makes the answer right lives here: which cells to ask for, how not to miss a café across a border, why "open now" is never cached, how a rating of 5.0 from one review is tamed, and what to do in an empty village. The search engine and the Redis cell cache stay outside behind one <code>PlaceIndex</code> interface. The place service and the indexer are other boxes and are not involved in a search.`,
    flow: [
      `The controller turns the URL into a <code>SearchQuery</code> and calls <code>SearchService.search(q)</code>. A radius outside 1 m to 50 km is refused before any work.`,
      `<code>CellGrid.cellAndNeighbours(lat, lng, radius)</code> picks a cell size at least as wide as the radius and returns the user's cell plus its 8 neighbours: 9 cell ids.`,
      `For each cell, the service calls <code>PlaceIndex.candidates(cell, category, words, 200)</code>. In production this is a <code>CellCachedIndex</code>: it answers from Redis if somebody asked about this cell in the last minute, and otherwise asks the search engine and stores the list.`,
      `For every <code>Candidate</code>, it computes the true distance with <code>CellGrid.metresBetween</code> (the haversine formula) and drops those outside the circle. Most are dropped here.`,
      `If the user asked for "open now", <code>Candidate.openAt(now)</code> checks the opening hours in the <b>place's</b> time zone. This happens after the cache, because the answer changes with the clock.`,
      `<code>Ranker.score</code> mixes the smoothed rating, the word match and the distance. The service sorts, keeps the top 20 as <code>PlaceHit</code>s, and returns a <code>SearchPage</code>.`,
      `If fewer than 20 came back, <code>search</code> doubles the radius and tries again, up to 50 km. <code>SearchPage.radiusUsedM</code> tells the app that the search was widened.`
    ],
    classes: [
      { n: 'SearchService', kind: 'class', role: `Runs one search from cells to the top 20. It keeps no state between requests.`, has: ['CellGrid grid', 'PlaceIndex index', 'Ranker ranker', 'Clock clock'], does: ['SearchPage search(SearchQuery q)'] },
      { n: 'SearchQuery', kind: 'record', role: `What the user asked for. Coordinates are personal data, so this object is never logged as a whole.`, has: ['double lat, lng', 'int radiusM', 'String category', 'String words', 'boolean openNow', 'int limit'] },
      { n: 'Candidate', kind: 'record', role: `One place as the index returns it: only what we need to filter, rank and draw a line in the list.`, has: ['long id', 'String name', 'double lat, lng', 'long ratingSum, ratingCount', 'double textMatch  // 0 to 1, from the index', 'ZoneId zone', 'int[] openMinutes  // pairs, minutes since Monday 00:00'], does: ['boolean openAt(Instant t)'] },
      { n: 'PlaceHit', kind: 'record', role: `One result line for the app. The distance is rounded to whole metres.`, has: ['long id', 'String name', 'int distanceM', 'double rating', 'double score'] },
      { n: 'SearchPage', kind: 'record', role: `The answer: the places, and the radius that was really used, so the app can say "nothing within 1 km, showing 4 km".`, has: ['List<PlaceHit> places', 'int radiusUsedM'] },
      { n: 'CellGrid', kind: 'class', role: `Geohash cells: chooses the longest length whose cells are at least as wide and as tall as the radius (5 characters, about 4.9 km, for a 1 km search, because 6-character cells are only about 0.6 km tall), finds the 8 neighbours, and measures true distance on a sphere. A thin wrapper around a tested library.`, does: ['List<String> cellAndNeighbours(double lat, double lng, int radiusM)', 'static double metresBetween(double lat1, double lng1, double lat2, double lng2)'] },
      { n: 'PlaceIndex', kind: 'interface', role: `"Give me up to n places in this cell that match these filters, best rating first." The real one builds an OpenSearch query.`, does: ['List<Candidate> candidates(String cell, String category, String words, int max)'] },
      { n: 'CellCachedIndex', kind: 'class', is: 'PlaceIndex', role: `Wraps the real index. The key is cell, category and words, never the exact position, so neighbours share entries. Entries live one minute.`, has: ['PlaceIndex inner', 'RedisClient redis', 'Duration ttl'], does: ['List<Candidate> candidates(String cell, String category, String words, int max)'] },
      { n: 'Ranker', kind: 'class', role: `The hand-tuned score: smoothed rating plus word match minus distance. Weights are fields, so a test can change them.`, has: ['double priorCount, priorMean', 'double wRating, wText, wDistance'], does: ['double rating(Candidate c)', 'double score(Candidate c, double distanceM, int radiusM)'] }
    ],
    patterns: [
      { p: '[[structural-patterns|Decorator]]', where: 'CellCachedIndex wraps the real PlaceIndex', why: `The service asks for candidates and does not know whether they came from Redis or from the search engine. The decision "What is the cache key?" lives in exactly one class, and when traffic is low you remove the cache by changing one line of wiring.` },
      { p: '[[structural-patterns|Adapter]]', where: 'The OpenSearch implementation of PlaceIndex', why: `The search engine's query language (geo filters, scoring scripts, aliases) stays in one class. If the decision "main database or search engine?" flips to PostGIS for a small city, only the adapter changes.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Clock and PlaceIndex in the constructor', why: `"Open now" depends on the time. A fixed clock set to Sunday 23:30 in Berlin lets a test check a café that closes at midnight, without waiting for Sunday.` }
    ],
    code: { lang: 'Java 21', src: `public final class SearchService {
  private static final int MAX_RADIUS_M = 50_000;
  private static final int PER_CELL = 200;                  // busy centres: the best 200 by rating per cell
  private final CellGrid grid;
  private final PlaceIndex index;                           // in production: CellCachedIndex around OpenSearch
  private final Ranker ranker;
  private final Clock clock;

  public SearchService(CellGrid grid, PlaceIndex index, Ranker ranker, Clock clock) {
    this.grid = grid; this.index = index; this.ranker = ranker; this.clock = clock;
  }

  public SearchPage search(SearchQuery q) {
    if (q.radiusM() < 1 || q.radiusM() > MAX_RADIUS_M)
      throw new IllegalArgumentException("radius must be between 1 m and 50 km");
    int radius = q.radiusM();
    while (true) {
      List<PlaceHit> hits = searchWithin(q, radius);
      if (hits.size() >= q.limit() || radius == MAX_RADIUS_M) return new SearchPage(hits, radius);
      radius = Math.min(radius * 2, MAX_RADIUS_M);          // a village: widen, and the page says so
    }
  }

  private List<PlaceHit> searchWithin(SearchQuery q, int radius) {
    Instant now = clock.instant();
    Map<Long, Candidate> found = new HashMap<>();
    for (String cell : grid.cellAndNeighbours(q.lat(), q.lng(), radius))   // 9 cells: no border misses
      for (Candidate c : index.candidates(cell, q.category(), q.words(), PER_CELL))
        found.putIfAbsent(c.id(), c);

    List<PlaceHit> hits = new ArrayList<>();
    for (Candidate c : found.values()) {
      double d = CellGrid.metresBetween(q.lat(), q.lng(), c.lat(), c.lng());
      if (d > radius) continue;                             // 9 cells cover far more than the circle
      if (q.openNow() && !c.openAt(now)) continue;          // after the cache: it changes with the clock
      hits.add(new PlaceHit(c.id(), c.name(), (int) Math.round(d), ranker.rating(c), ranker.score(c, d, radius)));
    }
    hits.sort(Comparator.comparingDouble(PlaceHit::score).reversed()
        .thenComparingLong(PlaceHit::id));                  // a stable order makes paging repeatable
    return hits.size() > q.limit() ? List.copyOf(hits.subList(0, q.limit())) : hits;
  }
}

public record Candidate(long id, String name, double lat, double lng, long ratingSum, long ratingCount,
                        double textMatch, ZoneId zone, int[] openMinutes) {
  /** openMinutes holds pairs [from, to) in minutes since Monday 00:00, local time.
   *  Sunday 22:00 to Monday 02:00 is stored as two pairs. */
  public boolean openAt(Instant t) {
    ZonedDateTime local = t.atZone(zone);                   // the PLACE's time zone, not the user's
    int m = (local.getDayOfWeek().getValue() - 1) * 1440 + local.getHour() * 60 + local.getMinute();
    for (int i = 0; i + 1 < openMinutes.length; i += 2)
      if (m >= openMinutes[i] && m < openMinutes[i + 1]) return true;
    return false;
  }
}

public final class Ranker {
  private final double priorCount = 10, priorMean = 3.8;    // every place "starts" with 10 average reviews
  private final double wRating = 1.0, wText = 0.5, wDistance = 1.0;

  public double rating(Candidate c) {                       // one 5.0 review -> 3.9; 500 reviews at 4.6 -> 4.6
    return (priorMean * priorCount + c.ratingSum()) / (priorCount + c.ratingCount());
  }
  public double score(Candidate c, double distanceM, int radiusM) {
    return wRating * rating(c) / 5 + wText * c.textMatch() - wDistance * distanceM / radiusM;
  }
}

// From CellGrid: true distance on a sphere. Never x² + y² on degrees.
static double metresBetween(double lat1, double lng1, double lat2, double lng2) {
  double p1 = Math.toRadians(lat1), p2 = Math.toRadians(lat2);
  double dLat = p2 - p1, dLng = Math.toRadians(lng2 - lng1);
  double a = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(p1) * Math.cos(p2) * Math.pow(Math.sin(dLng / 2), 2);
  return 2 * 6_371_000 * Math.asin(Math.sqrt(a));           // Earth radius in metres
}` },
    conc: `<p>A search touches no shared changing state. <code>SearchService</code>, <code>Ranker</code> and <code>CellGrid</code> have only <code>final</code> fields, and every request builds its own <code>found</code> map and <code>hits</code> list, so hundreds of threads can run searches at once without any lock. <code>Candidate</code> is a record; its <code>int[]</code> is never written after the index adapter creates it, so treat it as read-only.</p><p>The shared state is outside Java. Redis holds the cell entries; two requests that miss the same cell at once may both ask the search engine and both write the same list, which is harmless. With heavy traffic, add the "one loader per key" trick from the [[q:lru-cache|LRU cache]] page. The search engine copies are read-only from our side. Edits arrive through the indexer, and the version check there, not here, stops old updates from winning.</p>`,
    extend: `<p>The likely change is ranking: product wants to test new weights or a learned model on 5% of users. Today <code>Ranker</code> is a plain class. When the second real ranking appears, extract an interface and inject the right one per request, which is the Open-Closed idea from [[solid]]. We did not add that interface on day one, because one implementation behind an interface teaches nothing.</p><p>The privacy twist moves the distance check and ranking to the phone. Because they are in <code>Ranker</code> and <code>metresBetween</code>, with no I/O, the same logic can be shipped in a shared library. The live "sold out" twist adds one more collaborator that reads live fields for the final few hundred ids, between filtering and ranking.</p>`,
    test: `<p>Unit tests use a fake <code>PlaceIndex</code> that returns hand-made candidates per cell, and <code>Clock.fixed</code>. One behaviour per test: a café 10 metres away in a neighbouring cell is found; a candidate 1,100 m away is dropped from a 1 km search; a place with one 5.0 review ranks below one with 500 reviews at 4.6; "open now" uses the place's zone (a Tokyo café at 09:00 Tokyo time is open even if the server runs in UTC); a village with 3 places widens until it finds 20 or reaches 50 km and reports the radius used.</p><p>Test <code>metresBetween</code> against known pairs, such as one degree of longitude at the equator (about 111 km) and at Berlin (about 68 km). One integration test runs the OpenSearch adapter against a container with a few places on each side of a cell border.</p>`
  },
  twists: [
    { q: `Now the index must hold 5 billion items, including every address and bus stop, with full text.`, a: `Go back to <b>Size</b>. The location part alone grows to about 320 GB, and with names and text it reaches several terabytes. It no longer fits on one machine, so the decision "Copy the whole index, or split it by area?" flips to splitting, as its <code>flip</code> predicted. Split by a hash of the place id, not by city, so Tokyo does not land on one machine. Every search now asks all parts and merges their top lists, which makes the cell cache more valuable than before. Each part still has several copies for traffic. The database as the truth, the outbox and the exact distance check stay.` },
    { q: `Now a privacy rule says the server may never receive the user's exact position.`, a: `Go back to <b>Contract</b>. The search call changes: the phone rounds its own position to a cell of about 1 km and sends only the cell id. The server returns candidates for that cell and its eight neighbours, perhaps 300 instead of 20. The last step, "measure the exact distance and drop what is outside the circle", moves from the search service to the phone, which also does the final ranking. Answers get larger, so trim each candidate to a few fields. A nice side effect: the cell cache now hits even more often, because the key is exactly what the phone sends. The index and the outbox stay.` },
    { q: `Now places show live facts, such as "sold out" or the current waiting time, which change every few seconds.`, a: `Go back to <b>Ask</b>, where we allowed edits to take a minute. That is too slow now, but sending every change through the outbox and the search index would also be wrong: the index is built for rare writes. So split the data. A new fast store, such as Redis, holds only the live fields per place id, written directly by the owners' app. The search service gets candidates from the index and cell cache as before, then reads the live fields for those few hundred ids in one call before ranking. The minute-long cell cache stays, because it holds only slow-changing fields.` }
  ],
  pitch: `It is a read-heavy search over places that do not move: about 3,500 searches a second against 12 edits. The places live in PostgreSQL, which is the source of truth. A worker copies the searchable fields into a search engine that has a spatial index, using an outbox so no edit is lost. A search takes the user's position, asks the index for candidates around it with the filters applied, measures the exact distance, scores by rating, text match and distance, and returns 20. The location index is only a few gigabytes, so I keep a full copy on every search machine and add copies for traffic. In busy areas I cache candidates by map cell instead of exact position, and I still check the real distance for each user. The classic bug is missing a place just across a cell border, so we always look at neighbouring cells.`,
  asks: [
    { q: `Why is a normal index on latitude and longitude not enough?`, a: `A normal index sorts by the first column and then the second. A range on latitude gives me a strip around the whole globe, and the longitude part can only filter inside that strip. So it reads tens of thousands of rows to return a few dozen. A spatial index keeps things that are close on the map close in the index.` },
    { q: `Geohash or quadtree?`, a: `Geohash is simple and works in any sorted store, but all boxes have the same size. A quadtree splits busy areas into smaller boxes, so each box holds a similar number of places, but I would have to build and maintain it. In practice I would use the spatial index in PostGIS or the search engine before writing either.` },
    { q: `What would change if the places were moving?`, a: `The balance of reads and writes flips. Drivers report every few seconds, so I would hold only the latest position in memory, in simple cells, and not save every move to the main database. Losing that index is fine, because drivers report again within seconds.` },
    { q: `How do you make sure the index and the database agree?`, a: `The edit and the outbox row are saved in one transaction, so no change goes missing. Versions stop old updates from winning. And once a night a job compares samples, or counts per area, and repairs differences, because over the years something always slips through.` },
    { q: `A user scrolls to page 2 and sees the same café again. Why?`, a: `Probably because we page by position, such as "skip 20", and the ranking changed between the two calls. I would use a cursor that remembers the score and id of the last item and continue from there. It is not perfect if scores change, but duplicates become rare.` },
    { q: `How would you support "cafés along my route"?`, a: `I would cut the route into short pieces, find the cells each piece passes through, collect the places in those cells, and rank them by how much detour they add. The index stays the same. Only the shape we ask for changes.` },
    { q: `What do you monitor?`, a: `Search time at the 99th percentile, the share of searches with zero results, the cache hit rate, and how old the index is compared with the database. A sudden rise in empty results usually means that the index is broken even though every server looks healthy.` }
  ],
  quiz: [
    { q: `Why is an index on (lat, lng) slow for "within 1 km of me"?`, o: ['Numbers cannot be indexed', 'It narrows by latitude only, so it reads a belt around the globe', 'It is too large for memory', 'Latitude changes too often'], a: 1, why: `The first column of a range search narrows the rows. The second can then only filter what is left, and what is left is a strip around the planet.` },
    { q: `You search only the user's own cell. What goes wrong?`, o: ['The search becomes slow', 'Results are sorted wrongly', 'The cache overflows', 'Close places across the border are missed'], a: 3, why: `The user may stand at the edge of the cell. A place ten metres away can be in the next one, so you must include the neighbours.` },
    { q: `The index is 6.4 GB and there are 10,400 searches a second. How do you scale?`, o: ['Run several full copies', 'Split it by country', 'Split it by category', 'Move it to disk'], a: 0, why: `The data fits on one machine. The traffic does not. Copies solve a traffic problem, and splitting solves a size problem.` },
    { q: `Why do hexagons (H3) suit counting things per area?`, o: ['They use less memory', 'They nest exactly inside each other', 'All neighbours are equally far from the centre', 'They follow city borders'], a: 2, why: `Equal distances make it fair to blend a cell with its neighbours. Exact nesting is what hexagons give up, and squares keep.` },
    { q: `Thousands of people in one square search for coffee. What makes a cache useful here?`, o: ['A longer lifetime', 'Rounding the position to a cell in the cache key', 'Storing the final sorted top 20 for each user', 'A bigger Redis server'], a: 1, why: `Exact positions never repeat, so nobody would share an entry. A cell gives many people the same key, and the exact distance is computed afterwards.` },
    { q: `The process that updates the index has been dead for an hour. What do users see?`, o: ['Errors on every search', 'Empty results', 'Slightly old results', 'Missing details pages'], a: 2, why: `The index keeps answering with what it has. That is why you need an alert: the failure is silent.` }
  ],
  recap: [`Ask whether things move. It decides between a heavy, copied index and a light one in memory.`, `An ordinary index sorts one thing. For maps, turn two numbers into one cell id, or use a spatial index.`, `Cells give candidates. Exact distance gives answers. You always need both steps.`, `Check the neighbours, because users do not stand in the middle of your boxes.`, `Data that fits on one machine should be copied before it is split.`, `To make a cache useful, round the key so that different people share it.`, `A search index is a copy that can be rebuilt. Keep the truth in the database.`],
  sources: [
    { t: 'Redis documentation: GEOSEARCH', u: 'https://redis.io/docs/latest/commands/geosearch/' },
    { t: 'PostGIS workshop: spatial indexing', u: 'https://postgis.net/workshops/postgis-intro/indexing.html' },
    { t: 'Uber Engineering: H3, a hexagonal spatial index', u: 'https://www.uber.com/us/en/blog/h3/' },
    { t: 'S2 Geometry: the S2 cell hierarchy', u: 'https://s2geometry.io/devguide/s2cell_hierarchy' },
    { t: 'Hello Interview: Design Yelp', u: 'https://www.hellointerview.com/learn/system-design/problem-breakdowns/yelp' },
    { t: 'Wikipedia: Geohash', u: 'https://en.wikipedia.org/wiki/Geohash' }
  ]
});
