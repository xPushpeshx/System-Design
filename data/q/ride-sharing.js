SD.q({
  id: 'ride-sharing',
  story: `Think of a taxi office in the old days. One person sits with a radio and a big map with pins. Drivers call in: "I am at the station now", and a pin moves. A customer rings. The person looks at the pins nearby, calls one driver and says "can you take this?", and <b>waits for the answer before offering that driver anything else</b>. If the driver says no, they call the next one. A ride service is that office, with a million pins moving at once.`,
  core: `Two very different problems meet here. Driver positions are a <b>flood of small updates that are worthless ten seconds later</b>. Trips are a <b>small number of records that must never be wrong</b>: one driver must not be sent to two riders, and one rider must not get two drivers. Each needs its own kind of storage, and the matching step sits between them.`,
  clarify: [
    { q: `How many drivers are online at once, and how often do they report?`, a: `1 million at the busiest time, each sending a position every 4 seconds.`, why: `That is 250,000 writes a second. It rules out saving every position as a row in the main database.` },
    { q: `Must we pick the closest driver?`, a: `No. Pick the assignment that keeps waiting times low for everybody.`, why: `It allows us to collect requests for a second or two and match them together. "Closest first" would force us to decide at once.` },
    { q: `Does a driver choose, or are they assigned?`, a: `They get an offer and 15 seconds to accept.`, why: `A person is now part of the workflow. We need a timer, a "no" path, and a guarantee that the driver sees one offer at a time.` },
    { q: `Is the price known before the ride?`, a: `Yes. We show a fixed price, and it holds for a few minutes.`, why: `The price becomes a saved promise with an id. How the multiplier is calculated is a separate problem, see [[q:surge-pricing|surge pricing]].` },
    { q: `What is worse: a slow match or a double match?`, a: `A double match. Two drivers at one door costs money and trust.`, why: `We choose correctness for the assignment and speed for positions. One system, two different promises. See [[consistency]].` },
    { q: `Do trips cross between cities?`, a: `Sometimes, but a trip belongs to the city where it starts.`, why: `A rider in Madrid never needs a driver in Oslo. That makes the city a natural line to split the system along.` }
  ],
  fr: [`Show a price and a waiting time before booking.`, `Collect live positions from all online drivers.`, `Find a suitable driver and offer the trip to one driver at a time.`, `Follow the trip from request to drop-off, including cancelling.`, `Show rider and driver where the other one is.`],
  out: [`Taking the payment (see [[q:payment-gateway|payment gateway]])`, `Calculating routes and arrival times (see [[q:eta-location|ETA]])`, `Driver sign-up and document checks`, `Shared rides with several passengers`],
  nfr: [
    { k: 'One driver, one trip', v: 'Never two active trips for a driver, never two drivers for a trip', why: 'This is a correctness rule. The database enforces it, whatever else fails.' },
    { k: 'Time to match', v: 'Under 30 seconds for 95% of requests', why: 'After that, people open a competitor\'s app. One refused offer costs up to 15 seconds, so we have room for about two tries.' },
    { k: 'Position age', v: 'Under 10 seconds when matching', why: 'At 50 km/h a car moves about 140 metres in 10 seconds. Much older data sends the wrong car.' },
    { k: 'Availability', v: '99.95% for requesting and for active trips', why: 'A rider standing in the rain at night depends on it. A failure in one city must not spread to others.' }
  ],
  est: {
    inputs: [
      { k: 'drivers', l: 'Drivers online at the busiest time', v: 1e6, min: 1000, max: 1e7 },
      { k: 'every', l: 'Seconds between position updates', v: 4, min: 1, max: 60, u: 's' },
      { k: 'bytes', l: 'Bytes per position update', v: 100, min: 30, max: 500, u: 'B' },
      { k: 'trips', l: 'Trips per day', v: 2e7, min: 1000, max: 1e8 },
      { k: 'share', l: 'Largest city\'s share of all traffic (%)', v: 5, min: 1, max: 50, u: '%' }
    ],
    rows: [
      { l: 'Position updates per second', f: v => v.drivers / v.every, n: 'The number that shapes the design. Far more than one ordinary database should write.' },
      { l: 'Memory for the latest position of every driver', f: v => v.drivers * v.bytes, u: 'B', n: 'Tiny. We only need the newest one, so the live map of the whole world fits in memory.' },
      { l: 'Position data per day, if all of it were kept', f: v => v.drivers / v.every * v.bytes * 86400, u: 'B', n: 'An upper bound: it assumes that the peak lasts all day.' },
      { l: 'Trip requests per second, average', f: v => v.trips / 86400, n: 'About a thousand times fewer than position updates.' },
      { l: 'Trip requests per second, at peak', f: v => v.trips / 86400 * 3, n: 'Friday evening. One well-run database could do this, even before splitting by city.' },
      { l: 'Position updates per second in the largest city', f: v => v.drivers / v.every * v.share / 100, n: 'If we split by city, this is the most that one part has to handle.' }
    ],
    so: `250,000 position updates a second, but only about 230 trip requests (700 at peak). So <b>keep positions in memory and trips in a proper database</b>. The live positions take about 100 MB, so the difficulty is the rate of change and not the size. The largest city produces about 12,500 updates a second, which one Redis server can handle. That makes the city a good unit for splitting.`
  },
  api: [
    { sig: `POST /v1/quotes\n{ "from": [52.52, 13.40], "to": [52.36, 13.50] }\n-> 201 { "quoteId": "q_7", "price": "24.80", "currency": "EUR", "pickupMin": 4, "expiresAt": "..." }`, d: `Calculates a price and saves it. The rider books by sending the <code>quoteId</code>, so the app can never invent its own price.` },
    { sig: `POST /v1/trips\nIdempotency-Key: 5f1c...\n{ "quoteId": "q_7" }\n-> 202 { "tripId": "t_9", "status": "requested" }`, d: `<code>202 Accepted</code> means "we are working on it". The match arrives later over the open connection. The [[idempotency]] key makes sure that a second tap on a bad network does not book a second car. Return <code>410 Gone</code> if the quote expired.` },
    { sig: `driver WebSocket, client -> server\n{ "type": "pos", "lat": 52.521, "lng": 13.402, "ts": 1718900000, "seq": 4411 }`, d: `One small message every 4 seconds over a connection that stays open. The driver's identity comes from the login on that connection, never from the message itself. <code>seq</code> lets the server drop updates that arrive late.` },
    { sig: `driver WebSocket, server -> client\n{ "type": "offer", "offerId": "o_3", "tripId": "t_9", "pickupMin": 4, "expiresInSec": 15 }`, d: `The offer. Sending it through the connection that is already open avoids asking the server every second. See [[realtime]].` },
    { sig: `POST /v1/offers/{offerId}/accept\n-> 200 { "tripId": "t_9", "status": "accepted" }\n-> 409 Conflict   (too late, or the rider cancelled)`, d: `Succeeds for one driver at most. A <code>409</code> is a normal result here, and the app shows "this trip is no longer available".` },
    { sig: `POST /v1/trips/{tripId}/events\n{ "event": "arrived" }        // arrived, started, completed, cancelled\n-> 200 { "status": "waiting" }`, d: `Moves the trip forward. The server checks that the step is allowed from the current state.` }
  ],
  data: [
    { t: 'driver positions', store: 'Redis, in memory, one set per city', cols: [['city:berlin', 'geo set', 'Driver id and position, searchable by distance'], ['seen:berlin', 'sorted set', 'Driver id and the time of the last update, to find drivers who went silent'], ['driver:42', 'hash', 'Status (free, offered, busy), car type, seq']], why: `Overwritten every 4 seconds and useless soon after. If we lose it, the drivers' phones fill it again within seconds. That is why memory is good enough here.` },
    { t: 'offer leases', store: 'Redis, with an expiry time', cols: [['offer:driver:42', 'string', 'Holds the offer id and disappears by itself after 20 seconds']], why: `"This driver is thinking about an offer." It must end even if the server that created it crashes, so it carries its own end time. See [[distributed-locks]].` },
    { t: 'trips', store: 'PostgreSQL, split by city', cols: [['id', 'bigint, primary key', 'Contains the city, so we know where to look'], ['rider_id, driver_id', 'bigint'], ['status', 'text', 'requested, offered, accepted, waiting, riding, completed, cancelled'], ['offer_id, offer_expires_at', 'text, timestamp', 'The offer that is open now'], ['quote_id', 'bigint', 'The promised price'], ['updated_at', 'timestamp']], why: `The truth about who drives whom. A unique rule on <code>driver_id</code> for active trips makes a double booking impossible, not merely unlikely.` },
    { t: 'quotes', store: 'Same database', cols: [['id', 'bigint, primary key'], ['rider_id', 'bigint'], ['price, currency', 'decimal, text'], ['multiplier', 'decimal', 'Kept so that support can explain the price later'], ['expires_at', 'timestamp']], why: `A promise to a customer belongs in durable storage.` },
    { t: 'trip_events', store: 'Append-only table, copied to a stream', cols: [['trip_id, seq', 'primary key'], ['event', 'text'], ['at', 'timestamp']], why: `The history of each trip. It feeds receipts, support and statistics without slowing the trip itself.` }
  ],
  evolve: [
    { n: 'One server, one database', how: `Drivers send their position to the app, which updates a row. To match, query the nearest free driver and set <code>trip.driver_id</code>.`, breaks: `It works for one small town. With 1 million drivers it means 250,000 row updates a second, nearly all of them for data that nobody will ever read.` },
    { n: 'Positions move to memory', how: `Keep only the newest position of each driver in Redis, which can search by distance. Trips stay in the database. Drivers hold an open WebSocket, so an update costs a few bytes instead of a whole HTTP request.`, breaks: `Two riders request at the same moment. Both matchers see driver 42 as the nearest free car, and both send an offer. The driver accepts one, and the other rider waits for nothing.` },
    { n: 'One offer at a time', how: `Before sending an offer, take a <b>lease</b> on the driver: a note in Redis that says "offered to trip 9" and deletes itself after 20 seconds. Only one matcher can create it. The database has the final word when the driver accepts.`, breaks: `No more double offers. But each request grabs the nearest car without looking at the others, so one rider's small gain can cost another rider a long wait.` },
    { n: 'Match in small batches', how: `Collect the requests of one city for about 2 seconds. For each request, find around 20 nearby drivers and ask for real driving times. Then choose the combination with the lowest total wait.`, breaks: `A problem in one busy city, such as New Year's Eve in London, can slow down the matching for the whole world.` },
    { n: 'Split by city', how: `Each city has its own set of positions, its own matcher and its own part of the trips database. Many small cities share one server, and a huge one gets its own.`, breaks: `Good for a worldwide service. The edges need care: a driver near a city border must be visible on both sides, and an airport may need its own queue rules.` }
  ],
  diagram: {
    nodes: [
      { id: 'rider', l: 'Rider app', kind: 'client', c: 0, r: 0.5, d: `Asks for a price, books, and then watches the car approach.`, x: `The trip continues without it. When the app opens again, it asks for the current state and redraws the screen.` },
      { id: 'driver', l: 'Driver app', kind: 'client', c: 0, r: 2, d: `Sends a position every 4 seconds and shows offers with a countdown.`, x: `After about 30 seconds of silence we stop offering trips to this driver. A trip that is already running stays assigned.` },
      { id: 'gw', l: 'Connection\ngateway', kind: 'lb', c: 1, r: 1.25, d: `Holds the open connections of all phones, checks who they are, and passes messages in both directions.`, x: `Its phones reconnect to another gateway. They must wait a random moment first, or a million phones arrive in the same second.` },
      { id: 'trip', l: 'Trip service', kind: 'service', c: 2, r: 0.5, d: `Owns quotes and trips. Every change of state goes through here, and this is where illegal steps are refused.`, x: `No new bookings in this city. Cars that are already driving carry on, and their apps send the missed events later.` },
      { id: 'db', l: 'Trips database', kind: 'db', c: 3, r: 0, d: `The source of truth for trips, offers and quotes. Its unique rule guarantees one active trip per driver.`, x: `A standby that has every confirmed write takes over, usually within a minute. Bookings wait during that time.` },
      { id: 'match', l: 'Matcher\n(one per city)', kind: 'worker', c: 3, r: 1, d: `Every 2 seconds, takes the open requests of its city and finds the best set of pairs.`, x: `Another copy takes over the city within seconds. Open requests are in the database, so none is lost.` },
      { id: 'lease', l: 'Offer leases\n(Redis)', kind: 'cache', c: 4, r: 1, d: `Marks a driver as "has an offer now". The mark removes itself after 20 seconds.`, x: `A driver might see two offers at once. The database still allows only one accepted trip, so this is ugly and not wrong.` },
      { id: 'eta', l: 'ETA service', kind: 'service', c: 4, r: 0, d: `Says how long each nearby driver needs by road. A car across the river can look close and still be 15 minutes away.`, x: `Fall back to straight-line distance with a typical city speed. The matches are worse, but riders still get cars.` },
      { id: 'loc', l: 'Location service', kind: 'service', c: 2, r: 2, d: `Takes the flood of positions, drops late or impossible ones, and writes the newest to memory.`, x: `The live map freezes. Other copies take over, and the next update from each phone repairs its position.` },
      { id: 'geo', l: 'Live driver map\n(Redis)', kind: 'cache', c: 3, r: 2, d: `The newest position of every driver in a city, ready for "who is within 3 km of here?".`, x: `We lose nothing that matters. A new empty server is full again in seconds, because every phone reports every 4 seconds.` },
      { id: 'stream', l: 'Event stream', kind: 'queue', c: 3, r: 3, d: `Carries a copy of positions to surge pricing, traffic estimates and the history store.`, x: `Those teams get late data. Matching does not depend on it.` }
    ],
    edges: [['rider', 'gw', 'book, watch'], ['driver', 'gw', 'position'], ['gw', 'trip'], ['gw', 'loc'], ['trip', 'db', 'state'], ['trip', 'match', 'request', 1], ['match', 'geo', 'who is near?'], ['match', 'lease', 'claim'], ['match', 'eta', 'drive times'], ['loc', 'geo', 'overwrite'], ['loc', 'stream', 'copy', 1]],
    flows: [
      { n: 'Drivers report', steps: [['driver', 'gw', 'The phone sends 100 bytes with its position over a connection that is already open.'], ['gw', 'loc', 'The gateway adds the driver id from the login and forwards the message.'], ['loc', 'geo', 'The new position replaces the old one, unless its sequence number is older than the one we have.'], ['loc', 'stream', 'A copy goes to the stream for traffic and pricing. Nobody waits for this.']] },
      { n: 'Book and match', steps: [['rider', 'gw', 'The rider accepts the price and books with a quote id.'], ['gw', 'trip', 'The trip service checks that the quote is still valid.'], ['trip', 'db', 'It saves trip 9 as "requested". From here on, the request cannot be lost.'], ['trip', 'match', 'It tells the matcher of this city. The matcher also looks in the database, in case this message is lost.'], ['match', 'geo', 'The matcher asks which free drivers are close to each waiting rider.'], ['match', 'eta', 'It gets real driving times for about 20 drivers per rider, then picks the pairs with the lowest total.'], ['match', 'lease', 'It claims driver 42 for 20 seconds. If someone else already has this driver, it takes the next best.'], ['match', 'trip', 'It asks the trip service to save the offer and send it to driver 42.']] },
      { n: 'Driver accepts', steps: [['trip', 'gw', 'The offer for trip 9 goes out with a 15-second countdown.'], ['gw', 'driver', 'The driver\'s phone rings. The driver taps "accept".'], ['driver', 'gw', 'The accept message comes back with the offer id.'], ['gw', 'trip', 'The trip service receives it.'], ['trip', 'db', 'One update: set the driver, but only if the trip is still offered to this driver and the offer has not expired. It changes one row, or none.'], ['gw', 'rider', 'The rider sees the name, the car and "4 minutes away".']] }
    ]
  },
  deep: [
    { t: 'Taking in 250,000 positions a second', h: `<p>The first idea is to save each position as a row. Look at what we would pay for: a disk write, a copy to the standby, an index update, and all of it for a value that is replaced 4 seconds later.</p><p>So we <b>overwrite in memory</b>. Redis has a set type for positions, with commands to add a point and to find points within a distance. One set per city keeps each set small. The largest city sends about 12,500 updates a second, which one Redis server can take.</p><p>Details that matter:</p><ul><li><b>Silent drivers.</b> A phone that loses its battery leaves a ghost car on the map. Keep a second list with the time of each driver's last update, skip anybody who has been quiet for more than 10 seconds when matching, and take them off the map after 30.</li><li><b>Late messages.</b> Mobile networks deliver old packets after new ones. Compare sequence numbers and drop the older one.</li><li><b>Nonsense.</b> A jump of 5 km in 4 seconds is a GPS error, or a driver faking their position. Ignore it and count it.</li><li><b>Send less.</b> A parked car need not report every 4 seconds. Letting the phone slow down when it stands still saves battery and load.</li></ul><p>Finding drivers in cells, and looking in neighbouring cells, works as in [[q:nearby-places|nearby places]]. The difference is that here the points move.</p>` },
    { t: 'One driver, one offer', h: `<p>Here is the failure we must prevent. Matcher A reads "driver 42 is free". Matcher B reads "driver 42 is free". Both send an offer. This is the same check-then-act gap you find in every booking system.</p><p>We close it twice, with two tools that have different jobs.</p><p><b>1. A lease keeps it tidy.</b> <code>NX</code> means "only create this if it does not exist", so exactly one matcher succeeds. <code>EX 20</code> means it disappears after 20 seconds. If the matcher crashes, the driver is free again without any cleaning job. The driver sees a 15-second countdown, and the lease is a little longer, so an answer sent in the last second is still safe.</p><p><b>2. The database makes it correct.</b> Redis can fail over and forget a lease. So the accept is a single conditional update. If the rider cancelled or the offer expired, zero rows change and the driver gets a <code>409</code>. A unique index on active trips stops a second trip for the same driver even if all the other code is wrong.</p><p>A lease makes conflicts rare. A constraint makes them impossible. You want both.</p>`, code: `# Redis: claim the driver. The answer is OK or nothing.\nSET offer:driver:42 o_3 NX EX 20\n\n-- Database: the accept. 1 row changed = success, 0 rows = too late.\nUPDATE trips\n   SET driver_id = 42, status = 'accepted'\n WHERE id = 9 AND status = 'offered'\n   AND offer_id = 'o_3' AND offer_expires_at > now();\n\n-- The last line of defence:\nCREATE UNIQUE INDEX one_active_trip ON trips (driver_id)\n WHERE status IN ('accepted', 'waiting', 'riding');` },
    { t: 'Greedy or batched matching', h: `<p><b>Greedy</b> means: take each request as it comes and give it the nearest car. Simple and instant. Now look at a small example with driving times in minutes.</p><table><thead><tr><th></th><th>Driver X</th><th>Driver Y</th></tr></thead><tbody><tr><td>Rider A (asked first)</td><td>2</td><td>4</td></tr><tr><td>Rider B (one second later)</td><td>3</td><td>9</td></tr></tbody></table><p>Greedy gives X to A (2 minutes) and leaves Y for B (9 minutes), 11 in total. If we wait one second and look at both, we give Y to A (4) and X to B (3), 7 in total. A waits a little longer and B waits much less.</p><p>Finding the cheapest set of pairs is a well-known problem, called the <b>assignment problem</b>, and libraries solve it. In our largest city, a 2-second batch holds about 70 requests at peak. With 20 drivers each, that is about 1,400 driving times to look up, which is manageable.</p><p>Uber says publicly that it evaluates nearby riders and drivers in one batch, a few seconds after a request, for exactly this reason. In a quiet village at night there is only one request in the batch, and the batch behaves just like greedy.</p>` },
    { t: 'The trip as a state machine', h: `<p>A trip can be in only one state at a time, and only some steps are legal:</p><p><code>requested → offered → accepted → waiting → riding → completed</code></p><p>From <code>offered</code> it goes back to <code>requested</code> if the driver refuses or the time runs out. It can go to <code>cancelled</code> from any state before <code>riding</code>.</p><p>Writing this down has real value. "Completed" must never follow "requested". A driver who taps "start" twice because of a bad network must not start two rides. Each change is an update with the expected old state in the <code>WHERE</code> clause, so a repeated or late message changes nothing.</p><p><b>Who watches the clock?</b> An offer must expire even if the server that sent it is gone. The time limit is stored in the trip row, and every matcher round first looks for offers whose time has passed and puts those trips back in the pool. A timer that exists only in one server's memory would die with that server.</p><p><b>Offline phones.</b> A driver in a tunnel ends the ride. The app stores the event with its time and sends it later. The server accepts it, because <code>riding → completed</code> is legal, and it uses the stored time for the receipt after checking that it is plausible.</p>` },
    { t: 'Splitting by city, and using the engine for food', h: `<p>All the data for one match belongs to one city: the rider, the drivers, the roads, the prices, and even the law. So we use the city as the [[sharding|shard]] key. Each city's matcher needs no other city. If one fails, the rest of the world does not notice. The trip id contains the city, so any server can find the right database.</p><p><b>The edges.</b> Cities touch. Cut the world into regions with a lot of quiet space between them, and not along a busy street. Near an edge, the matcher also reads the neighbour's live map. Leases and trips must still live in one agreed place per driver, so each driver has one home city at a time and changes it only while free.</p><p><b>Food couriers</b> use the same pieces: positions, leases, offers, states. Two things change:</p><ul><li><b>The food is not ready.</b> Sending the nearest courier at once means they stand in the restaurant for 12 minutes. The matcher should aim for the courier to arrive when the food is ready, so it needs a guess of the cooking time.</li><li><b>One courier can carry two orders.</b> The rule "one active trip" becomes "at most two, if the detour is short". The lease works as before, but the unique index must be replaced by a counted limit in a transaction.</li></ul>` }
  ],
  decisions: [
    { q: `Where do live positions go?`, options: [{ n: 'Main database', good: 'One system. History for free.', bad: '250,000 updates a second for data that is stale in seconds.' }, { n: 'Redis with geo search', good: 'Fast overwrite and distance search. No code to write.', bad: 'One more system. Content is lost in a crash.' }, { n: 'Own in-memory service', good: 'Fastest, and full control over cells.', bad: 'You must write and operate it.' }], pick: 1, why: `The weak point, losing data in a crash, does not hurt us here. Every phone sends a new position within 4 seconds.`, flip: `If one city grew far beyond 100,000 updates a second, I would split its map by cells, or write our own in-memory service.` },
    { q: `Greedy or batched?`, options: [{ n: 'Greedy', good: 'Instant answer. Very simple.', bad: 'Early riders can take cars that others need much more.' }, { n: 'Batched', good: 'Lower total waiting time. One place decides for a city.', bad: 'Adds up to 2 seconds and needs an assignment algorithm.' }], pick: 1, why: `A rider waits minutes for a car. Two extra seconds to save several minutes for somebody else is a good trade.`, flip: `For a first version in one town, greedy is right. With few riders and few cars, both give the same result.` },
    { q: `Offer to one driver or to several at once?`, options: [{ n: 'One at a time', good: 'Clear for drivers. No race to tap first.', bad: 'Each refusal costs up to 15 seconds.' }, { n: 'Several, first wins', good: 'Faster when many refuse.', bad: 'Most drivers are told "too late". They stop trusting the app.' }], pick: 0, why: `Drivers are customers too. Most accept quickly, so the average cost is far below 15 seconds.`, flip: `If drivers refused most offers, for example late at night, I would offer to two or three at once and let the database choose the winner.` },
    { q: `How do we stop double booking?`, options: [{ n: 'Redis lease only', good: 'Fast. Expires by itself.', bad: 'A failover can forget it, and then two drivers are sent.' }, { n: 'Database rule only', good: 'Always correct.', bad: 'Drivers may see two offers, and one of them fails.' }, { n: 'Both', good: 'Tidy in normal times and correct in bad times.', bad: 'Two mechanisms to explain.' }], pick: 2, why: `They solve different problems. The lease avoids confusing people. The constraint protects the truth.`, flip: `At small scale I would start with the database rule only, and add the lease when double offers become a real complaint.` }
  ],
  failures: [
    { if: `The live map server of a city crashes.`, then: `Start an empty one. It is full again within seconds. Until then the matcher finds few cars, so it should keep requests waiting and not answer "no cars available".` },
    { if: `The matcher dies after taking a lease but before the offer is sent.`, then: `The lease ends after 20 seconds and the driver is free again. The trip is still saved as "requested", so the new matcher picks it up in its next round.` },
    { if: `Two matchers believe that they own the same city.`, then: `Both may try to claim the same driver, and only one gets the lease. Both may try to offer the same trip, and only one conditional update succeeds. The result is wasted work and no double booking.` },
    { if: `The driver accepts in the same moment that the rider cancels.`, then: `Both are conditional updates on one row, so the database puts them in an order. If the cancel is first, the driver gets a 409. If the accept is first, the cancel follows the rules for an accepted trip, perhaps with a fee.` },
    { if: `A mobile network fails in half the city.`, then: `Thousands of drivers go silent. Keep their running trips. Stop new offers to them. When the network returns they all reconnect, so clients wait a random few seconds and the gateway limits new connections per second. See [[backpressure]].` },
    { if: `A stadium empties and 20,000 people request in five minutes.`, then: `There are not enough cars, and no matcher can change that. Put requests in a visible queue, show honest waiting times, and let [[q:surge-pricing|surge pricing]] bring more drivers.` }
  ],
  mistakes: [
    { m: `Writing every position to the main database.`, fix: `Ask what the value of a position is after 10 seconds. Keep the newest in memory, and send a copy to a stream if somebody needs the history.` },
    { m: `Reading "driver is free" and then assigning them.`, fix: `Between the read and the write, somebody else can do the same. Claim first, in one atomic step.` },
    { m: `A lock without an end time.`, fix: `If its owner crashes, the driver never gets another trip. Every claim needs an expiry.` },
    { m: `Using straight-line distance as if it were time.`, fix: `A river or a motorway changes everything. Use straight lines to find candidates and road times to choose between them.` },
    { m: `Keeping the offer countdown only in server memory.`, fix: `Save the end time in the trip. Any server can then notice that it has passed.` },
    { m: `Spending most of the time on maps and little on the trip states.`, fix: `Riders notice a wrong state, such as being charged for a cancelled ride, far more than a car drawn 20 metres off.` }
  ],
  lld: {
    zoom: `We open the <b>Matcher (one per city)</b> box. It is where both kinds of data meet: the fast, disposable live map and the slow, correct trips. One round, every 2 seconds, must expire old offers, read open requests from the database, find fresh drivers near each rider, ask for road times, choose pairs for the whole batch, claim each driver with a lease and hand the offer to the trip service. The live map, the ETA service, Redis leases and the trip service stay outside behind interfaces, and the pairing algorithm sits behind one more, so greedy and optimal can be swapped.`,
    flow: [
      `A scheduler calls <code>CityMatcher.runRound()</code> every 2 seconds, only on the instance that owns this city.`,
      `<code>TripService.expireOffers(city, now)</code> puts trips whose 15-second offer has passed back to "requested". The clock lives in the database row, so this works even if the server that sent the offer is gone.`,
      `<code>TripService.openRequests(city, 200)</code> reads the waiting requests from the database, not from messages, so a lost message loses nothing.`,
      `For each rider, <code>LiveMap.freeNear</code> returns up to 20 free drivers within 3 km. Drivers silent for more than 10 seconds are skipped. <code>EtaService.secondsTo</code> gives road times for those drivers only.`,
      `The matcher builds one cost table, riders by drivers, with "no route" where a driver is not near that rider, and asks the <code>Assigner</code> for pairs.`,
      `For each pair it calls <code>OfferLeases.claim(driver, offerId, 20 s)</code>. If another matcher holds the driver, that rider simply waits for the next round. Then <code>TripService.offer</code> moves the trip from requested to offered with a conditional update and sends the offer. If the rider cancelled meanwhile, the update changes nothing and the lease is released at once.`
    ],
    classes: [
      { n: 'CityMatcher', kind: 'class', role: `One round of batched matching for one city. It keeps nothing between rounds: everything it needs is read fresh, so another instance can take over the city at any time.`, has: ['String city', 'TripService trips', 'LiveMap map', 'EtaService eta', 'Assigner assigner', 'OfferLeases leases', 'Clock clock'], does: ['void runRound()'] },
      { n: 'GeoPoint, TripRequest, DriverSpot, Pair', kind: 'record', role: `Small immutable values: a position, a waiting rider, a driver on the live map, and one chosen match as row and column of the cost table.`, has: ['double lat, double lng  (GeoPoint)', 'long tripId, GeoPoint pickup, Instant requestedAt  (TripRequest)', 'long driverId, GeoPoint pos, Instant seenAt  (DriverSpot)', 'int rider, int driver  (Pair)'] },
      { n: 'Assigner', kind: 'interface', role: `"Given this table of pickup times, which pairs?" The matcher does not know which algorithm answers.`, does: ['List<Pair> assign(int[][] cost)'] },
      { n: 'GreedyAssigner', kind: 'class', is: 'Assigner', role: `Shortest pickup first across the whole batch. Simple and a fair baseline, and in a quiet village it is all you need.`, does: ['List<Pair> assign(int[][] cost)'] },
      { n: 'HungarianAssigner', kind: 'class', is: 'Assigner', role: `Solves the assignment problem exactly, using a library. For the 2+9 versus 4+3 example in the deep dive, this is the one that finds 7 minutes.`, does: ['List<Pair> assign(int[][] cost)'] },
      { n: 'LiveMap', kind: 'interface', role: `The Redis geo set of one city, plus the "last seen" times.`, does: ['List<DriverSpot> freeNear(GeoPoint p, double radiusKm, int limit)'] },
      { n: 'EtaService', kind: 'interface', role: `Road times from several drivers to one pickup. Falls back to straight-line distance at a typical city speed when the real service is down.`, does: ['int[] secondsTo(GeoPoint pickup, List<GeoPoint> drivers)'] },
      { n: 'OfferLeases', kind: 'interface', role: `<code>SET offer:driver:42 o_3 NX EX 20</code> behind two methods. Makes double offers rare.`, does: ['boolean claim(long driverId, String offerId, Duration ttl)', 'void release(long driverId, String offerId)  // only if it still holds this offer id'] },
      { n: 'TripService', kind: 'interface', role: `The owner of trip states. Every method is a conditional update in the trips database, which makes double booking impossible.`, does: ['int expireOffers(String city, Instant now)', 'List<TripRequest> openRequests(String city, int limit)', 'boolean offer(long tripId, long driverId, String offerId, Instant expiresAt)'] }
    ],
    patterns: [
      { p: '[[behavioural-patterns|Strategy]]', where: 'Assigner with GreedyAssigner and HungarianAssigner', why: `The decision "greedy or batched?" says greedy is right for a first town. Starting with <code>GreedyAssigner</code> and switching city by city to the optimal one is one line of wiring, and both can run side by side to compare total pickup times.` },
      { p: '[[distributed-locks|Lease]]', where: 'OfferLeases.claim with a 20-second expiry', why: `A driver must see one offer at a time, even if a matcher crashes. A lease that ends by itself needs no cleaning job, and the database rule still protects the truth if Redis forgets it.` },
      { p: 'Stateless worker', where: 'CityMatcher.runRound reads everything fresh', why: `When two instances briefly believe they own a city (a failure on the page), nothing in memory can disagree; both read the same database and lose the same races safely.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructor of CityMatcher', why: `Tests pass a live map with three drivers, a fixed ETA table and a lease store that refuses one driver, then check exactly which offers were made.` }
    ],
    code: { lang: 'Java 21', src: `public final class CityMatcher {
  static final int NEAR = 20, MAX_BATCH = 200, NO_ROUTE = Integer.MAX_VALUE;
  static final Duration FRESH = Duration.ofSeconds(10), LEASE = Duration.ofSeconds(20), OFFER = Duration.ofSeconds(15);
  private final String city;
  private final TripService trips;
  private final LiveMap map;
  private final EtaService eta;
  private final Assigner assigner;
  private final OfferLeases leases;
  private final Clock clock;

  public CityMatcher(String city, TripService trips, LiveMap map, EtaService eta,
                     Assigner assigner, OfferLeases leases, Clock clock) {
    this.city = city; this.trips = trips; this.map = map; this.eta = eta;
    this.assigner = assigner; this.leases = leases; this.clock = clock;
  }

  public void runRound() {                                    // every 2 seconds, by the city's owner
    Instant now = clock.instant();
    trips.expireOffers(city, now);                            // the countdown lives in the row, not in memory
    List<TripRequest> riders = trips.openRequests(city, MAX_BATCH);  // from the database: lost messages lose nothing
    if (riders.isEmpty()) return;

    List<DriverSpot> drivers = new ArrayList<>();             // column j of the cost table
    Map<Long, Integer> column = new HashMap<>();
    List<Map<Integer, Integer>> rows = new ArrayList<>();     // per rider: column -> seconds by road
    for (TripRequest r : riders) {
      List<DriverSpot> near = map.freeNear(r.pickup(), 3.0, NEAR).stream()
          .filter(d -> !d.seenAt().isBefore(now.minus(FRESH)))  // a silent phone is not a car
          .toList();
      int[] secs = eta.secondsTo(r.pickup(), near.stream().map(DriverSpot::pos).toList());
      Map<Integer, Integer> row = new HashMap<>();
      for (int k = 0; k < near.size(); k++) {
        DriverSpot d = near.get(k);
        int col = column.computeIfAbsent(d.driverId(), id -> { drivers.add(d); return drivers.size() - 1; });
        row.put(col, secs[k]);
      }
      rows.add(row);
    }
    if (drivers.isEmpty()) return;                            // keep them waiting; never answer "no cars" here

    int[][] cost = new int[riders.size()][drivers.size()];
    for (int i = 0; i < riders.size(); i++) {
      int[] line = cost[i];
      Arrays.fill(line, NO_ROUTE);                            // not near this rider
      rows.get(i).forEach((col, s) -> line[col] = s);
    }

    for (Pair p : assigner.assign(cost)) {
      long tripId = riders.get(p.rider()).tripId();
      long driverId = drivers.get(p.driver()).driverId();
      String offerId = "o_" + UUID.randomUUID();
      if (!leases.claim(driverId, offerId, LEASE)) continue;  // another matcher holds this driver: next round
      if (!trips.offer(tripId, driverId, offerId, now.plus(OFFER)))  // conditional: requested -> offered
        leases.release(driverId, offerId);                    // rider cancelled meanwhile: free the driver now
    }
  }
}

// Shortest pickup first across the whole batch. A baseline: for A-X 2, B-X 3, A-Y 4, B-Y 9
// it still picks 2 + 9 = 11, which is why busy cities use HungarianAssigner (4 + 3 = 7).
public final class GreedyAssigner implements Assigner {
  public List<Pair> assign(int[][] cost) {
    record Cell(int rider, int driver, int secs) {}
    List<Cell> cells = new ArrayList<>();
    for (int i = 0; i < cost.length; i++)
      for (int j = 0; j < cost[i].length; j++)
        if (cost[i][j] != CityMatcher.NO_ROUTE) cells.add(new Cell(i, j, cost[i][j]));
    cells.sort(Comparator.comparingInt(Cell::secs));
    boolean[] riderDone = new boolean[cost.length];
    boolean[] driverUsed = new boolean[cost.length == 0 ? 0 : cost[0].length];
    List<Pair> out = new ArrayList<>();
    for (Cell c : cells) {
      if (riderDone[c.rider()] || driverUsed[c.driver()]) continue;
      riderDone[c.rider()] = true;
      driverUsed[c.driver()] = true;
      out.add(new Pair(c.rider(), c.driver()));
    }
    return out;
  }
}` },
    conc: `<p>Inside one matcher there is no shared state: a round runs on one thread, and every list and map is local to that round. Rounds for one city never overlap, because the scheduler starts the next only when the last has finished.</p><p>The real concurrency is between machines. Two matchers (two cities near a border, or two instances during a takeover) may want the same driver. <code>OfferLeases.claim</code> uses Redis <code>SET NX</code>, so only one gets the driver; the other skips the pair and tries again in 2 seconds. Leases can be lost in a Redis failover, so the truth is in the database: <code>TripService.offer</code> changes the trip only if it is still "requested", and the accept later changes it only if the offer is still open, with a unique index on active trips per driver as the last guard. <code>release</code> deletes the lease only if it still holds this offer id, so a slow matcher can never free a driver that another matcher has claimed since.</p>`,
    extend: `<p>Switching a city to optimal matching is a different <code>Assigner</code>. Food delivery (from the deep dive) changes the cost, not the loop: the cost becomes "how far the courier's arrival is from the food being ready", which is a new way to fill the table. Shared rides (the third twist) change more: a driver column may already have a route, so the cost becomes the extra detour, and <code>TripService.offer</code> checks seats instead of "one active trip". That is Open/Closed from [[solid]] where it fits, and an honest rewrite where the core rule changes.</p><p>What we did not abstract: the batch window and the radius. They are constants per city, and the asks section says they are tuned by measuring, not by plugging in new classes.</p>`,
    test: `<p>Unit tests use an in-memory live map, a fixed ETA table, a lease fake backed by a map, a recording <code>TripService</code> and <code>Clock.fixed</code>. One behaviour per test: a driver last seen 12 seconds ago is never offered; two riders and two drivers produce two offers and no driver twice; a driver whose lease is already taken is skipped and the rider stays open; a rejected <code>offer</code> releases the lease; no drivers means no offers and no error. For <code>GreedyAssigner</code>, the table from the deep dive gives 11; for <code>HungarianAssigner</code>, the same table gives 7.</p><p>For concurrency, run two matchers against the same fakes for the same city in parallel threads many times and assert that no driver ever has two open offers in the recorded trip states.</p>`
  },
  twists: [
    { q: `Now a whole cloud region can fail, and riders in its cities must be matched again within a few minutes.`, a: `Go back to <b>Break it</b>. The split by city helps: each city gets a home region and a standby region. The trips database must be [[replication|copied]] to the standby all the time, because trips are the data that must never be wrong. If the copy is asynchronous, the last seconds of accepted trips can be missing, so the driver app keeps its current trip and sends it again after the switch. The live driver map is not copied at all. Phones send a position every 4 seconds, so the map in the new region fills itself. Offer leases are lost too, and the database rule still prevents double trips. The matcher, the batching and the state machine stay the same. See [[failover]].` },
    { q: `Now a regulator says every driver position must be kept for 90 days for safety investigations.`, a: `Go back to <b>Size</b>. The page's upper bound is about 2 TB of positions a day, so 90 days is roughly 200 TB, even if real days are quieter. The decision "Where do live positions go?" does not flip: Redis keeps only the newest position, because matching needs nothing older. A new part appears instead. A worker reads positions from the event stream and writes them in compressed batches to [[blob-storage|object storage]], one folder per city and hour, and a rule deletes files after 90 days. This is location data about real people, so it is [[encryption|encrypted]], every read is logged, and only the safety team can query it. The trips database still never sees a position.` },
    { q: `Now riders can share one car with strangers going the same way.`, a: `Go back to <b>Scope</b> and <b>Contract</b>, because the core rule changes. "One driver, one trip" becomes "one car, one route with up to three trips". The unique index on active trips per driver must go. In its place comes a <code>rides</code> table with the seats taken and the planned order of stops. Adding a second rider is a conditional update that checks free seats and the extra detour. The matcher has much more to do: for each request it tests whether adding a pickup and a drop-off to an existing route keeps every rider's delay under a limit, which needs many more ETA calls. Batching becomes even more valuable. The live map, the leases and the split by city stay the same.` }
  ],
  pitch: `There are two kinds of data. Driver positions arrive 250,000 times a second and are useless after ten seconds, so I keep only the newest in Redis, one geo set per city. Trips are few, about 700 a second at peak, and must be right, so they live in PostgreSQL. Every two seconds, a matcher for each city takes the open requests, finds about twenty free drivers near each, asks for road times and picks the pairs with the lowest total wait. Before offering, it takes a 20-second lease on the driver, so a driver sees one offer at a time. The accept is one conditional update, and a unique index allows one active trip per driver. The trip is a state machine, so repeated or late messages do no harm. Everything is split by city, which limits both load and damage. If the live map is lost, the phones refill it in seconds.`,
  asks: [
    { q: `What happens if Redis loses the lease during a failover?`, a: `A second matcher may offer the same driver another trip. The driver sees two offers, which is ugly. But accepting goes through the database, and the unique index allows only one active trip. So the worst case is a rejected accept, and never two riders waiting for one car.` },
    { q: `Why not let the database do the geo search as well?`, a: `For one town I would. PostGIS does it well. The problem is the write rate. Each position would be a durable, indexed and replicated write, 250,000 times a second, for data we throw away. Memory suits that better.` },
    { q: `How do you pick the batch window?`, a: `By measuring. A longer window gives the algorithm more choice, but everybody waits for it. I would start at 2 seconds, compare total pickup time for different values in similar cities, and stop where the gain becomes small. At night I would shorten it.` },
    { q: `How do you avoid offering a trip to a driver who is about to lose connection?`, a: `I cannot avoid it fully. I skip drivers whose last position is older than about 10 seconds, and I count on the offer expiring. If the phone does not confirm that it received the offer within 2 or 3 seconds, I can take the offer back early and move on.` },
    { q: `A driver crosses from one city's area into another. What happens?`, a: `During a trip, nothing. The trip stays with the city where it started. When the driver is free again, we move them: remove them from the old map, add them to the new one, and change the home city in a single record, so two matchers never both own the driver.` },
    { q: `What would you build first?`, a: `One city, one PostgreSQL with PostGIS, greedy matching and the unique index. That is a correct system. Then I would move positions to Redis when writes hurt, and add batching once there are enough riders for it to matter.` },
    { q: `How do you know that matching is healthy?`, a: `I would watch time to match, the share of offers accepted, the share of requests that end without a car, and the average pickup time, all per city. Server graphs can look fine while one city matches nobody, so I alert on the business numbers.` }
  ],
  quiz: [
    { q: `Why is it acceptable to keep driver positions only in memory?`, o: ['Redis never crashes', 'Positions are private data', 'Each phone sends a new one within seconds', 'The data is too small for a disk'], a: 2, why: `Data that its source repeats every 4 seconds does not need protection against loss. A trip does, because nobody sends it again.` },
    { q: `A matcher takes a lease on a driver and crashes. What frees the driver?`, o: ['The lease expires by itself', 'A nightly cleaning job', 'The driver restarts the app', 'The database rolls it back'], a: 0, why: `A lease carries its own end time. That is the whole difference between a lease and a plain lock.` },
    { q: `What finally guarantees that one driver has one active trip?`, o: ['The 2-second batch', 'The lease in Redis', 'The order of messages', 'A unique index in the trips database'], a: 3, why: `The lease makes conflicts rare but can be lost in a failover. The database rule holds even when the other parts misbehave.` },
    { q: `Why wait 2 seconds before matching, if a car is free right now?`, o: ['To let the driver rest', 'To compare several riders and drivers together', 'To reduce writes to the database', 'To give the rider time to cancel'], a: 1, why: `With one request in view you can only pick its nearest car. With many in view, you can find pairs with a lower total wait.` },
    { q: `The driver taps "accept" after the rider has cancelled. What should the server do?`, o: ['Accept it, because the driver was offered the trip', 'Charge the rider', 'Change nothing and answer 409', 'Offer the trip to someone else'], a: 2, why: `The update requires the state "offered". The trip is "cancelled", so no row changes, and the driver is told that the trip is gone.` },
    { q: `Why is the city a good key for splitting the system?`, o: ['Cities all have the same size', 'A match only ever needs data from one area', 'It makes the ids shorter', 'It removes the need for leases'], a: 1, why: `A good shard key keeps the data for one operation together. Cities are not equal in size, so small ones share a server and large ones get their own.` }
  ],
  recap: [`Separate data by its value over time. Fast and disposable goes to memory, rare and important goes to a database.`, `Claim first, then act. Reading "free" and writing "taken" in two steps always leaves a gap.`, `Use a lease to make conflicts rare and a database constraint to make them impossible.`, `Waiting a moment to decide several things together can beat deciding each one at once.`, `Write down the states and the allowed steps. Retries and late messages then become harmless.`, `Split along a line that your operations rarely cross, such as a city.`, `When people are part of a workflow, every step needs a time limit that survives a crash.`],
  sources: [
    { t: 'Uber: How matching works', u: 'https://www.uber.com/us/en/marketplace/matching/' },
    { t: 'Hello Interview: Design Uber', u: 'https://www.hellointerview.com/learn/system-design/problem-breakdowns/uber' },
    { t: 'Redis documentation: GEOSEARCH', u: 'https://redis.io/docs/latest/commands/geosearch/' },
    { t: 'Lyft Engineering: Matchmaking in Lyft Line', u: 'https://eng.lyft.com/matchmaking-in-lyft-line-9c2635fe62c4' },
    { t: 'Uber Engineering: H3, a hexagonal spatial index', u: 'https://www.uber.com/us/en/blog/h3/' }
  ]
});
