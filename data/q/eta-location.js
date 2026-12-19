SD.q({
  id: 'eta-location',
  story: `A friend is driving to your house and calls you along the way: "I just passed the petrol station." You know the road, you know that it is Friday at five, so you think "about ten minutes" and put the kettle on. This system does the same three things: it <b>hears where the car is</b>, it <b>knows the roads and the traffic</b>, and it <b>keeps telling you a new guess</b> without you having to call.`,
  core: `GPS is noisy, so a raw position may lie in a river or on the wrong side of a motorway. The fastest route through a map with tens of millions of road pieces must be found in milliseconds. And the answer is out of date as soon as you give it, because the car and the traffic keep moving. The design is about doing the heavy work <b>before</b> anyone asks, and then pushing small updates.`,
  clarify: [
    { q: `Who watches whom?`, a: `A rider watches the driver of their own trip. A rider may also share the trip with a friend by link.`, why: `One or two viewers per car. This is the opposite of a live sports match, so we need many small channels and not one big broadcast.` },
    { q: `How often should the car move on the screen?`, a: `It should look smooth. The data may arrive every 4 seconds.`, why: `Smooth movement can be drawn by the phone between two real points. We do not need 30 updates a second from the server.` },
    { q: `How exact must the arrival time be?`, a: `Within about 2 minutes for most city trips, and it must not jump up and down.`, why: `People plan with this number. A steady guess that is slightly wrong feels better than a jumpy one.` },
    { q: `Do we have our own map?`, a: `Yes, we use OpenStreetMap data and our own traffic measurements.`, why: `If we bought ETA from a provider, the routing part of this page would shrink to one API call, plus caching and a bill.` },
    { q: `May we keep the location history?`, a: `Raw points for 30 days, for disputes and safety. After that only anonymous road speeds.`, why: `Where a person drives reveals where they live, pray and see a doctor. The law and common sense both demand a deletion date.` },
    { q: `What should happen when the driver has no signal?`, a: `Keep showing the last position and say how old it is.`, why: `A frozen car without an explanation looks like a bug, or like a driver who has stopped for lunch.` }
  ],
  fr: [`Receive positions from drivers during a trip.`, `Show the car moving on the rider's map.`, `Show a pickup or arrival time and keep it up to date.`, `Estimate a time for a trip that has not started, for prices and matching.`, `Share a trip with a friend through a link that stops working at the end.`],
  out: [`Choosing the driver (see [[q:ride-sharing|ride sharing]])`, `Turn-by-turn voice directions`, `Drawing the map itself`, `Buses and trains with timetables`],
  nfr: [
    { k: 'Position delay', v: 'Under 2 seconds from the driver\'s phone to the rider\'s screen, for 95% of updates', why: 'At 50 km/h a car moves about 28 metres in 2 seconds. That is close enough to spot it in the street.' },
    { k: 'ETA speed', v: 'Under 100 ms for one estimate', why: 'Matching asks for about 20 estimates for each rider, so slow answers add up.' },
    { k: 'ETA quality', v: 'Average error under 2 minutes on city trips', why: 'This is measured against what really happened. A fast wrong answer has no value.' },
    { k: 'Battery', v: 'Only a few percent per hour for location on the driver\'s phone', why: 'Drivers work for ten hours. An app that empties the phone will be switched off.' },
    { k: 'Privacy', v: 'Only people in the trip can see it, and only during the trip', why: 'A leak here can put a real person in danger.' }
  ],
  est: {
    inputs: [
      { k: 'trips', l: 'Trips running at the same time, at peak', v: 5e5, min: 1000, max: 1e7 },
      { k: 'every', l: 'Seconds between position updates', v: 4, min: 1, max: 30, u: 's' },
      { k: 'viewers', l: 'People watching each trip', v: 1.2, min: 1, max: 5 },
      { k: 'reeta', l: 'Seconds between new ETAs for a trip', v: 20, min: 1, max: 120, u: 's' },
      { k: 'bytes', l: 'Bytes stored per position', v: 50, min: 16, max: 500, u: 'B' },
      { k: 'conn', l: 'Open connections one server can hold', v: 50000, min: 1000, max: 1000000 }
    ],
    rows: [
      { l: 'Positions received per second', f: v => v.trips / v.every, n: 'Small messages, but a lot of them.' },
      { l: 'Positions pushed to viewers per second', f: v => v.trips / v.every * v.viewers, n: 'Nearly the same number, because each car has about one viewer. There is no big fan-out here.' },
      { l: 'ETA updates per second', f: v => v.trips / v.reeta, n: 'If each one searched the whole road map, this would need a huge number of machines.' },
      { l: 'Open connections', f: v => v.trips * (1 + v.viewers), n: 'One for each driver and one for each viewer.' },
      { l: 'Servers just to hold connections', f: v => Math.ceil(v.trips * (1 + v.viewers) / v.conn), u: 'servers', n: 'Add spare ones, so that the rest can take over when one fails.' },
      { l: 'Location history per day', f: v => v.trips / v.every * v.bytes * 86400, u: 'B', n: 'Upper bound, as if the peak lasted all day. Kept for 30 days and then deleted.' }
    ],
    so: `At the default numbers, 125,000 positions arrive each second and about 150,000 go out. That is simple work that can be spread over many servers. The dangerous number is <b>25,000 ETA updates a second</b>. A plain search over a large road map takes seconds, so this is only possible if we prepare shortcuts in advance, and if most updates reuse the route that we already know.`
  },
  api: [
    { sig: `POST /v1/trips/{tripId}/positions\n{ "points": [ { "lat": 52.5201, "lng": 13.4049, "ts": 1718900000, "speed": 11.2, "accuracyM": 8, "seq": 311 } ] }\n-> 204 No Content`, d: `The driver sends one point, or several after a tunnel. <code>accuracyM</code> is the phone's own guess of its error, and the map matching uses it. In practice this travels over the driver's open connection, not as a new request each time.` },
    { sig: `GET /v1/trips/{tripId}/live\nAccept: text/event-stream\n-> 200\nevent: position\ndata: { "lat": 52.5203, "lng": 13.4061, "heading": 84, "ts": 1718900004 }\n\nevent: eta\ndata: { "arrivesAt": 1718900520 }`, d: `The rider's live channel, with server-sent events: one long HTTP answer that never finishes. The first event is a full snapshot, so a phone that reconnects is correct at once. See [[realtime]].` },
    { sig: `GET /v1/eta?from=52.52,13.40&to=52.50,13.45&depart=now\n-> 200 { "seconds": 540, "meters": 4100 }`, d: `Used by matching and pricing, inside our own network. Precise positions of people should not appear in public web addresses, because addresses end up in logs.` },
    { sig: `POST /v1/trips/{tripId}/share\n-> 201 { "url": "https://ride.example/s/9fQ2xL...", "expiresAt": "trip end" }`, d: `Creates a link with a long random token. Whoever has the link can watch, so it must be impossible to guess and must die when the trip ends.` }
  ],
  data: [
    { t: 'trip live state', store: 'Redis, in memory', cols: [['trip:9', 'hash', 'Last matched position, heading, time, seq, arrival time'], ['trip:9:route', 'list of road pieces', 'The route we expect the driver to follow'], ['trip:9', 'publish channel', 'Tells the push servers that something changed']], why: `Only the newest value matters. If it is lost, the next position rebuilds it within seconds.` },
    { t: 'road graph', store: 'Files, loaded into the memory of each ETA server', cols: [['node', 'int', 'A junction'], ['edge', 'from, to, length, road type', 'A piece of road in one direction'], ['shortcut', 'from, to, middle', 'A prepared jump over several edges']], why: `The network changes slowly, perhaps once a day. Each server holds a full copy of its region, so a search never waits for a network call.` },
    { t: 'segment speeds', store: 'Redis or a similar fast store, copied into the ETA servers', cols: [['edge_id', 'int'], ['live_speed', 'float', 'Average of the last few minutes, if enough cars passed'], ['usual_speed', 'float × 168', 'One value for each hour of the week'], ['updated_at', 'timestamp']], why: `Two speeds per road: what is happening now, and what is normal at this hour. Most small roads have no car on them right now, so the normal value is the one used most.` },
    { t: 'location history', store: 'Object storage, partitioned by day', cols: [['trip_id', 'bigint'], ['day', 'date', 'Deleting one day means deleting one folder'], ['points', 'compressed list']], why: `Written once, read rarely, deleted after 30 days. It needs to be cheap and easy to delete, not fast.` },
    { t: 'share links', store: 'PostgreSQL', cols: [['token_hash', 'char(64), primary key', 'A hash of the token, so a stolen table does not open any link'], ['trip_id', 'bigint'], ['ended_at', 'timestamp, null']], why: `Who may watch is a security question. It belongs in durable storage where access can be taken back.` }
  ],
  evolve: [
    { n: 'The rider asks every few seconds', how: `The driver posts positions to the server. The rider's app asks "where is the car?" every 3 seconds. The time is the straight-line distance divided by 30 km/h.`, breaks: `It works for a demonstration. But most answers are "nothing new", each question costs a full request and battery, and a river between the two makes the time nonsense.` },
    { n: 'Push, and follow real roads', how: `The rider keeps one connection open and the server sends changes. The time comes from a search through the road map with normal speeds.`, breaks: `Raw GPS puts the car inside buildings and on parallel roads. If the server believes that the car is on the motorway and not on the street beside it, the time is wrong by ten minutes.` },
    { n: 'Snap to the road, and prepare shortcuts', how: `Map matching finds the road piece that fits the last several points. The road map gets precomputed shortcuts, so one search takes around a millisecond. During the trip we mostly add up the rest of the known route.`, breaks: `The normal speeds know nothing of today's accident. Everybody is told "12 minutes" and arrives after 30.` },
    { n: 'Learn the traffic from the cars themselves', how: `All matched positions go to a stream. A worker computes the average speed per road piece over the last minutes. When there are too few cars, it falls back to the usual speed for this hour of the week.`, breaks: `Still biased in a regular way: nobody counts the two minutes needed to find the right entrance at the airport.` },
    { n: 'Let a model correct the rest', how: `A small machine learning model sees the route time, the place, the hour and the kind of trip, and predicts how wrong the route time usually is. We add that correction.`, breaks: `Good. From here on the work is about measuring: compare every estimate with what really happened, and look for cities, hours and places where it is bad.` }
  ],
  diagram: {
    nodes: [
      { id: 'rider', l: 'Rider app', kind: 'client', c: 0, r: 0, d: `Draws the car and glides it smoothly from one point to the next, so a point every 4 seconds looks like constant movement.`, x: `The driver is not affected. When the app opens again, it gets a fresh snapshot.` },
      { id: 'push', l: 'Push servers', kind: 'service', c: 1, r: 0, d: `Hold one open connection per viewer, check that this viewer may see this trip, and forward changes.`, x: `Viewers reconnect to another push server after a short random wait and get a snapshot. No data lives here.` },
      { id: 'live', l: 'Live trip state\n(Redis)', kind: 'cache', c: 2, r: 0, d: `The newest position and arrival time for each trip. It also tells push servers when a value changed.`, x: `Cars freeze on the map for some seconds. New positions fill an empty server again. The app shows "updated 10 seconds ago".` },
      { id: 'driver', l: 'Driver app', kind: 'client', c: 0, r: 1.5, d: `Reads GPS and sends a point every 4 seconds while driving, and less often while standing still.`, x: `The last known position stays on the rider's map with its age. After a tunnel, the app sends the points it saved.` },
      { id: 'loc', l: 'Location service', kind: 'service', c: 1, r: 1.5, d: `Accepts points, drops old or impossible ones, and snaps the rest to the road.`, x: `Other copies take over. They need the last few points of a trip for matching, and they read those from the live state.` },
      { id: 'eta', l: 'ETA service', kind: 'service', c: 2, r: 1, d: `Finds routes and adds up travel times, with the road map in its own memory.`, x: `Riders keep seeing the last arrival time. For new trips, fall back to distance divided by a typical speed, and mark it as rough.` },
      { id: 'model', l: 'Correction model', kind: 'service', c: 3, r: 0.2, d: `Predicts how far the route time usually is from reality, for this place and this hour.`, x: `Use the route time without the correction. It is a little worse, and still useful.` },
      { id: 'graph', l: 'Road map and\nspeeds', kind: 'db', c: 3, r: 1.25, d: `The road network with its shortcuts, plus the current and usual speed for each road piece.`, x: `ETA servers continue with the copy in their memory. It slowly gets out of date, so alert on its age.` },
      { id: 'stream', l: 'Position stream', kind: 'queue', c: 2, r: 2.25, d: `Carries every matched position to the jobs that learn from it. The trip itself does not wait for them.`, x: `Live tracking goes on. Traffic speeds become old, and the ETA falls back to the usual speeds.` },
      { id: 'traffic', l: 'Traffic worker', kind: 'worker', c: 3, r: 2.25, d: `Groups the last minutes of positions by road piece and works out how fast cars really move there.`, x: `Speeds stop updating. After some minutes we must ignore the old live values and use the usual ones.` },
      { id: 'hist', l: 'Location history', kind: 'blob', c: 2, r: 3.25, d: `Raw points by day, for disputes and for training the model. Deleted after 30 days.`, x: `Points wait in the stream until it is back. Nobody in a car notices.` }
    ],
    edges: [['rider', 'push', 'live channel'], ['push', 'live', 'subscribe'], ['driver', 'loc', 'GPS points'], ['loc', 'live', 'position'], ['loc', 'eta', 'progress'], ['eta', 'live', 'arrival time'], ['eta', 'graph', 'route, speed'], ['eta', 'model', 'correct'], ['loc', 'stream', 'copy', 1], ['stream', 'traffic', '', 1], ['traffic', 'graph', 'speeds', 1], ['stream', 'hist', '', 1]],
    flows: [
      { n: 'The car moves', steps: [['driver', 'loc', 'The phone sends a point with its time and its own guess of the error.'], ['loc', 'live', 'The service snaps the point to the road and overwrites the position of trip 9.'], ['live', 'push', 'Redis tells the push server that holds this rider\'s connection: "trip 9 changed".'], ['push', 'rider', 'The rider receives about 100 bytes, and the car glides to the new place.']] },
      { n: 'The arrival time changes', steps: [['loc', 'eta', 'Every 20 seconds, or at once if the car leaves the expected route, the ETA service is asked for a new time.'], ['eta', 'graph', 'On the known route it only adds up the remaining road pieces. After a wrong turn, it searches for a new route.'], ['eta', 'model', 'The model adds its correction, for example "+90 seconds, this station is always slow".'], ['eta', 'live', 'The new arrival time is saved if it differs by more than half a minute from the one on the screen.'], ['live', 'push', 'The change is announced to the push server.'], ['push', 'rider', 'The rider sees "arriving at 18:42".']] },
      { n: 'Learning the traffic', steps: [['loc', 'stream', 'Each matched position is also copied to the stream, without slowing the trip.'], ['stream', 'traffic', 'A worker collects the positions of the last five minutes for each road piece.'], ['traffic', 'graph', 'If at least a handful of different cars passed, it saves the new speed. ETA servers pick it up within a minute.'], ['stream', 'hist', 'Another reader stores the raw points by day, so they can be deleted by day.']] }
    ]
  },
  deep: [
    { t: 'Map matching: which road is the car really on?', h: `<p>A phone's GPS is often wrong by 5 to 20 metres, and by more between tall buildings. "Take the nearest road" fails exactly where it matters: a motorway with a service road beside it, or a bridge over a street.</p><p>The trick is to look at a <b>series</b> of points and ask which path explains all of them best. For each point, list the few roads nearby. Then give every possible step two scores:</p><ul><li><b>How close?</b> A road 4 metres from the point is more likely than one 18 metres away.</li><li><b>How possible?</b> Between two points the car moved about 50 metres. If getting from road A to road B needs an 800-metre detour, the car did not do that.</li></ul><p>Then choose the chain of roads with the best total. This method is known as a hidden Markov model. The word sounds harder than the idea: the real road is hidden, the GPS points are the clues.</p><p>Live tracking cannot wait for future points. So we match on the last few points, show the best guess now, and allow a correction when the next point arrives. The phone hides a small correction by gliding.</p><p>After matching we store "road piece 8812, 40% along it". That is far more useful than two numbers, because traffic and arrival time are both questions about road pieces.</p>` },
    { t: 'Finding a route in a millisecond', h: `<p>A road map is a graph: junctions are points, roads are lines between them, and each line has a travel time. The classic method (Dijkstra) spreads out from the start like water until it reaches the goal. Across a country it may touch millions of junctions and take seconds.</p><p>Think about how you plan a long trip. You take small streets to the main road, the main road to the motorway, and the same in reverse at the end. You never consider the village streets in the middle.</p><p><b>Contraction hierarchies</b> give the computer this habit. Before anyone asks, they go through junctions from the least to the most important. They take one out, and if the fastest way between two of its neighbours went through it, they add a <b>shortcut</b> that remembers that time. At the end there are many shortcuts that jump over whole areas.</p><p>A search then runs from both ends at once and only ever climbs to more important junctions. The two meet near the top after looking at a few hundred or thousand junctions. Each shortcut remembers what it skips, so the real route can be unfolded.</p><p><b>The catch:</b> the shortcuts contain travel times, and traffic changes those. A later version splits the preparation in two. The slow part depends only on the shape of the network and runs once a day. The fast part fills in the current times and can run every minute or so for a region.</p>` },
    { t: 'From route time to a believable arrival time', h: `<p>During a trip we rarely need a search. We know the route, so we add up what is left.</p><p><b>Which speed?</b> For the next few kilometres, the live speed is best. For a road you will reach in 40 minutes, today's jam may be gone, so the usual speed for <em>that</em> hour is better. Mix the two, with less weight on live data the further ahead you look.</p><p><b>What the sum misses.</b> Parking, gates, people who walk slowly to the car. A model learns the difference between the sum and reality. This splits the work nicely: the route does the physics, the model learns the habits. Uber describes this approach, where the model predicts only the leftover error of the routing engine. If the model is down, the sum still works.</p><p><b>Do not let the number dance.</b> Send the arrival <em>time</em> (18:42), not the minutes left. The phone counts down by itself. Update only when the change is worth it, for example more than 30 seconds.</p><p><b>Measure.</b> Save each estimate with its trip. Later compare it with the real arrival, per city, hour and length. Look at lateness separately: arriving 3 minutes early and 3 minutes late are not the same to a person in the rain.</p>`, code: `// Remaining time on a known route. Speeds in metres per second.\nfunction secondsLeft(route, pos, now) {\n  let t = 0;\n  for (let i = pos.index; i < route.length; i++) {\n    const seg = route[i];\n    const metres = i === pos.index ? seg.length * (1 - pos.fraction) : seg.length;\n    const trust = Math.max(0, 1 - t / 1800);   // live data counts less further ahead\n    const usual = seg.usualSpeedAt(now + t);   // speed at the hour we get there\n    const live = seg.liveSpeed ?? usual;       // few cars: no live value\n    t += metres / (trust * live + (1 - trust) * usual);\n  }\n  return t;                                    // the model adds its correction later\n}` },
    { t: 'Pushing the position to the rider', h: `<p>Polling means asking again and again. With push, the server speaks when it has something to say. We use server-sent events because the data flows in one direction. A WebSocket is the other option, and it is a fair choice if the app already has one open for chat.</p><p><b>Finding the right server.</b> The driver's message arrives at one machine, and the rider's connection is on another. So the push server subscribes to the channel "trip 9" when the rider connects. The location service publishes there and does not need to know who is listening.</p><p><b>Slow phones.</b> If a phone on a weak network cannot keep up, do not queue twenty old positions. Keep only the newest one. Old positions have no value.</p><p><b>Reconnecting.</b> Mobile connections drop all the time. Each new connection starts with the full current state, so it never depends on what was missed.</p><p><b>Smooth movement.</b> The phone plays the car one step behind: it glides from point 1 to point 2 while point 3 is on its way. You pay about 4 seconds of delay on the screen and get calm movement. For the last metres before pickup, ask the driver's phone for a point every second or two.</p>` },
    { t: 'Battery and privacy are design inputs', h: `<p><b>Battery.</b> The GPS chip and the mobile radio use the most power. Ask for exact positions only during a trip. While the car stands still, the motion sensor can tell us to slow down. Between trips, one point every 10 to 30 seconds is enough. On weak networks, collect a few points and send them together, because waking the radio costs more than the bytes.</p><p><b>Privacy</b> becomes a short list of rules that the system enforces:</p><ul><li>The rider sees the driver only between "accepted" and "completed". The push server checks this on connecting <b>and</b> closes the channel when the state changes.</li><li>A share link has a long random token, shows only this trip, and ends with it.</li><li>A road speed is published only if several different cars passed. With a single car, the "speed of the street" is really the path of one person.</li><li>Raw points are deleted after 30 days, including the copies in backups and test systems. People forget those.</li><li>Employees need a reason to look up a trip, and every look is recorded.</li></ul><p>Decide these on the first day. Adding a deletion date to years of scattered location data is a painful project.</p>` }
  ],
  decisions: [
    { q: `How does the position reach the rider?`, options: [{ n: 'Polling every few seconds', good: 'Very simple. Works everywhere.', bad: 'Many empty answers, more battery, more delay.' }, { n: 'Server-sent events', good: 'One-way push over normal HTTP. Reconnects by itself in browsers.', bad: 'Only from server to client.' }, { n: 'WebSocket', good: 'Both directions, low cost per message.', bad: 'More code for reconnecting and for proxies.' }], pick: 1, why: `Positions flow one way only. The shared link also opens in a plain browser, and browsers support this without any library.`, flip: `If the app already had a WebSocket for chat and offers, I would send positions through it and not open a second connection.` },
    { q: `How do we find routes?`, options: [{ n: 'Plain Dijkstra or A*', good: 'No preparation. Traffic can change at any moment.', bad: 'Far too slow for long trips at 25,000 a second.' }, { n: 'Prepared shortcuts', good: 'About a millisecond for each search.', bad: 'Needs preparation, and extra work to include live traffic.' }, { n: 'Buy an ETA service', good: 'Good quality on day one.', bad: 'You pay for each call, and you depend on their limits.' }], pick: 1, why: `The map changes daily and is searched thousands of times a second. Preparing once and using it often is the right trade.`, flip: `With a few thousand trips a day I would buy it. The salaries of a routing team cost far more than the invoices.` },
    { q: `When do we compute a new ETA?`, options: [{ n: 'On every position', good: 'Always the newest.', bad: '125,000 a second, mostly for changes of one second.' }, { n: 'Every 20 seconds, or when the car leaves the route', good: 'Five times less work. A calm number.', bad: 'A jam may appear 20 seconds late on the screen.' }], pick: 1, why: `Nobody plans by the second. A wrong turn, which changes everything, still triggers an update at once.`, flip: `For the last minute before pickup I would update more often, because then people are walking to the door.` },
    { q: `Where is the model used?`, options: [{ n: 'Model predicts the whole time', good: 'Can learn anything in the data.', bad: 'Can give absurd answers in new places. Hard to explain.' }, { n: 'Route time plus a learned correction', good: 'Always has a sensible base. Works without the model.', bad: 'Two parts to keep running.' }], pick: 1, why: `The route already knows the physics. The model only has to learn the rest, which is easier and fails more gently.`, flip: `With huge amounts of trips in every area, a model for the whole trip may be more exact. I would have to see that in a test before switching.` }
  ],
  failures: [
    { if: `The driver enters a tunnel for three minutes.`, then: `The phone saves points and sends them later. The rider sees the last position with "updated 1 minute ago". The arrival time keeps counting down, because the app knows the target time. Do not invent movement on the map for minutes.` },
    { if: `Old points arrive after new ones.`, then: `Compare the sequence number. Points with a lower number go to the history, but they do not move the car backwards on the screen.` },
    { if: `The traffic worker has been dead for an hour.`, then: `Live speeds from an hour ago are worse than none. Each speed has a time. The ETA service ignores values older than about 10 minutes and uses the usual speed for this hour.` },
    { if: `Redis with the live state restarts empty.`, then: `Within 4 seconds each driver sends a new point. The route and arrival time are computed again at the next update, which creates a wave of route searches. Spread it over some seconds and serve trips close to pickup first.` },
    { if: `A push server with 50,000 viewers crashes.`, then: `All of them reconnect at once. Each app waits a random time of a few seconds first, and the other servers must have spare room. See [[retries]].` },
    { if: `A new map version has a missing bridge.`, then: `Suddenly all routes across the river are 20 minutes longer. Test each new map against a few thousand known trips before release, roll it out city by city, and keep the old one ready.` },
    { if: `Someone posts a shared trip link in public.`, then: `Strangers can watch until the trip ends. The rider needs a "stop sharing" button that marks the token as ended, and push servers must close channels that are already open.` }
  ],
  mistakes: [
    { m: `Trusting raw GPS.`, fix: `Snap to roads, using several points together. Say what you do when the result is unclear.` },
    { m: `"We run Dijkstra for each update."`, fix: `Multiply: 25,000 a second times a search that can take seconds. Prepare shortcuts, and reuse the known route.` },
    { m: `Saving every point in the main database.`, fix: `Keep the newest in memory. Send the history through a stream to cheap storage with a deletion date.` },
    { m: `Sending "8 minutes left" again every minute.`, fix: `Send the time of arrival once. The phone can count.` },
    { m: `Forgetting the privacy rules until somebody asks.`, fix: `Say early who may see the position, from when until when, and how long you keep it. It changes the tables.` },
    { m: `Never checking if the ETA was right.`, fix: `Store the estimate and the real arrival. Without this comparison, you cannot tell an improvement from a bug.` }
  ],
  lld: {
    zoom: `We open the <b>Location service</b>. It sits between a noisy phone and everything else, and 125,000 points a second pass through it. Its decisions shape what every rider sees: which points to ignore, how to keep the car from jumping backwards, when a point is "on the road", and when to spend an expensive ETA update. The map matching algorithm itself, Redis, the ETA service and the position stream stay outside, behind interfaces. The deep dive explains map matching; here it is one method on an interface, so the rules around it stay readable.`,
    flow: [
      `The driver's connection hands a batch to <code>LocationService.onPoints(tripId, points)</code>. Usually it is one <code>GpsPoint</code>; after a tunnel it can be forty.`,
      `<code>LiveStateStore.load</code> returns the <code>TripState</code>: the last sequence number, the last five matched positions, and the route edges the ETA service wrote. No state means the trip is not active, and the points are refused.`,
      `The points are sorted by <code>seq</code>. For each one: if it is older than what we have, or <code>PlausibilityFilter</code> says it is impossible (300 m accuracy, or 2 km in 4 seconds), it is not matched.`,
      `Otherwise <code>MapMatcher.match(recent, point)</code> returns a <code>MatchedPosition</code>: road piece, fraction along it, heading. <code>TripState.with</code> makes a new state and counts how many points in a row were off the expected route.`,
      `Every point, matched or not, goes to <code>PositionStream.publish</code> for history and traffic. It never waits.`,
      `The service decides whether an ETA update is due: 20 seconds since the last one, or two points in a row off the route. It stores that time in the state, then calls <code>LiveStateStore.savePosition</code>, which writes only if this sequence number is newer and tells the push servers.`,
      `Only if the save won does it call <code>EtaClient.requestUpdate</code>, with "reroute" set after a wrong turn.`
    ],
    classes: [
      { n: 'LocationService', kind: 'class', role: `The rules of the box: order, plausibility, matching, saving, and when to ask for a new ETA. It keeps nothing between calls; any copy can handle any trip.`, has: ['LiveStateStore live', 'PlausibilityFilter filter', 'MapMatcher matcher', 'EtaClient eta', 'PositionStream stream', 'Clock clock'], does: ['void onPoints(long tripId, List<GpsPoint> batch)'] },
      { n: 'GpsPoint', kind: 'record', role: `One raw point exactly as the phone sent it. Never changed, so it can go to history untouched.`, has: ['double lat', 'double lng', 'Instant ts', 'double speed', 'double accuracyM', 'long seq'] },
      { n: 'MatchedPosition', kind: 'record', role: `A point after snapping: "road piece 8812, 40% along it". Traffic and ETA both think in road pieces, so this is the useful form.`, has: ['long edgeId', 'double fraction', 'double lat', 'double lng', 'int heading', 'Instant ts', 'long seq'] },
      { n: 'TripState', kind: 'record', role: `Everything the service needs about one trip, loaded and saved each time. Immutable: <code>with</code> returns a new copy.`, has: ['long tripId', 'long lastSeq', 'List<MatchedPosition> recent', 'Set<Long> routeEdges', 'int offRouteCount', 'Instant lastEtaAt'], does: ['Optional<MatchedPosition> last()', 'TripState with(MatchedPosition m, int window)', 'TripState etaAskedAt(Instant t)'] },
      { n: 'PlausibilityFilter', kind: 'class', role: `Cheap checks before the expensive matching: accuracy too poor, a timestamp in the future, or a speed no car reaches. Uses a small <code>Geo.metresBetween</code> helper.`, has: ['Clock clock'], does: ['boolean plausible(Optional<MatchedPosition> last, GpsPoint p)'] },
      { n: 'MapMatcher', kind: 'interface', role: `The hidden Markov model from the deep dive, using the last few points. Empty when no road fits well enough.`, does: ['Optional<MatchedPosition> match(List<MatchedPosition> recent, GpsPoint p)'] },
      { n: 'LiveStateStore', kind: 'interface', role: `The Redis hash per trip. <code>savePosition</code> is a small Lua script: write the position fields only if <code>seq</code> is higher, then publish "trip 9 changed". The ETA service writes the route fields of the same hash.`, does: ['Optional<TripState> load(long tripId)', 'boolean savePosition(TripState s)'] },
      { n: 'EtaClient', kind: 'interface', role: `Asks the ETA service for a new arrival time, without waiting for it. The answer goes to the live state, not back to us.`, does: ['void requestUpdate(long tripId, MatchedPosition at, boolean reroute)'] },
      { n: 'PositionStream', kind: 'interface', role: `The producer for the position stream. Buffers and sends in batches; never blocks the live path.`, does: ['void publish(long tripId, GpsPoint raw, Optional<MatchedPosition> matched)'] }
    ],
    patterns: [
      { p: '[[behavioural-patterns|Strategy]]', where: 'MapMatcher', why: `"Nearest road" is a fine first version, the hidden Markov model is better, and a city with tall buildings may need a third. Swapping the matcher changes no rule in the service, and lets you run two side by side to compare.` },
      { p: 'Immutable value objects', where: 'GpsPoint, MatchedPosition, TripState', why: `A point is a fact that never changes. Making the state a record means a half-updated trip cannot exist: either the new copy is saved, or the old one stays.` },
      { p: 'Optimistic concurrency (compare and set)', where: 'LiveStateStore.savePosition', why: `Two copies of the service can hold points of one trip after a reconnect. The sequence check in Redis lets the newer one win without any lock, which is the failure "old points arrive after new ones".` }
    ],
    code: { lang: 'Java 21', src: `public final class LocationService {
  private static final Duration ETA_EVERY = Duration.ofSeconds(20);
  private static final int WINDOW = 5;                   // points that map matching looks at
  private final LiveStateStore live;
  private final PlausibilityFilter filter;
  private final MapMatcher matcher;
  private final EtaClient eta;
  private final PositionStream stream;
  private final Clock clock;

  public LocationService(LiveStateStore l, PlausibilityFilter f, MapMatcher m,
                         EtaClient e, PositionStream s, Clock clock) {
    live = l; filter = f; matcher = m; eta = e; stream = s; this.clock = clock;
  }

  /** One point, or many after a tunnel. */
  public void onPoints(long tripId, List<GpsPoint> batch) {
    TripState before = live.load(tripId)
        .orElseThrow(() -> new TripNotActiveException(tripId));   // no trip, no tracking
    TripState state = before;
    for (GpsPoint p : batch.stream().sorted(Comparator.comparingLong(GpsPoint::seq)).toList()) {
      Optional<MatchedPosition> m = Optional.empty();
      if (p.seq() > state.lastSeq() && filter.plausible(state.last(), p))
        m = matcher.match(state.recent(), p);           // several points decide, not one
      stream.publish(tripId, p, m);                     // history keeps even late points
      if (m.isPresent()) state = state.with(m.get(), WINDOW);
    }
    if (state == before) return;                        // only old or impossible points

    boolean reroute = state.offRouteCount() >= 2;       // two points in a row off the route
    Instant now = clock.instant();
    boolean due = state.lastEtaAt() == null || !now.isBefore(state.lastEtaAt().plus(ETA_EVERY));
    if (reroute || due) state = state.etaAskedAt(now);  // saved together with the position

    if (!live.savePosition(state)) return;              // another copy saved a newer point
    if (reroute || due) eta.requestUpdate(tripId, state.last().orElseThrow(), reroute);
  }
}

public record TripState(long tripId, long lastSeq, List<MatchedPosition> recent,
                        Set<Long> routeEdges, int offRouteCount, Instant lastEtaAt) {

  public Optional<MatchedPosition> last() {
    return recent.isEmpty() ? Optional.empty() : Optional.of(recent.get(recent.size() - 1));
  }

  /** A new copy with one more point. Keeps only the last few, for matching. */
  public TripState with(MatchedPosition m, int window) {
    List<MatchedPosition> r = new ArrayList<>(recent);
    r.add(m);
    if (r.size() > window) r.remove(0);
    boolean onRoute = routeEdges.isEmpty() || routeEdges.contains(m.edgeId());
    return new TripState(tripId, m.seq(), List.copyOf(r), routeEdges,
                         onRoute ? 0 : offRouteCount + 1, lastEtaAt);
  }

  public TripState etaAskedAt(Instant t) {
    return new TripState(tripId, lastSeq, recent, routeEdges, offRouteCount, t);
  }
}

public final class PlausibilityFilter {
  private static final double MAX_SPEED = 70;           // m/s, about 250 km/h
  private static final double MAX_ACCURACY = 100;       // metres; worse is a guess, not a point
  private final Clock clock;

  public PlausibilityFilter(Clock clock) { this.clock = clock; }

  public boolean plausible(Optional<MatchedPosition> last, GpsPoint p) {
    if (p.accuracyM() > MAX_ACCURACY) return false;
    if (p.ts().isAfter(clock.instant().plusSeconds(5))) return false;   // phone clock is wrong
    if (last.isEmpty()) return true;                    // first point of the trip
    MatchedPosition prev = last.get();
    double seconds = Math.max(1, Duration.between(prev.ts(), p.ts()).toSeconds());
    double metres = Geo.metresBetween(prev.lat(), prev.lng(), p.lat(), p.lng());
    return metres / seconds <= MAX_SPEED;               // 2 km in 4 s is a GPS jump, not a car
  }
}` },
    conc: `<p><code>LocationService</code> has only <code>final</code> fields and keeps nothing between calls, so thousands of request threads share one instance. Each call works on its own <code>TripState</code> copy, which is immutable.</p><p>The shared state is the Redis hash per trip, and two writers touch it. Several copies of this service may hold points of the same trip, for example right after the driver's phone reconnects to a different server. Redis runs a Lua script without interruption, so "write only if <code>seq</code> is higher" is atomic and the newest point wins without any lock in Java. The ETA service writes different fields of the same hash (route and arrival time), so the two never overwrite each other. The route we read may be one update old, which only delays a reroute by a point.</p><p>Two copies may both decide that an ETA is due and ask twice. That costs one extra search and changes nothing for the rider. <code>MapMatcher</code> reads the road graph, which is immutable in memory and replaced as a whole when a new map is loaded.</p>`,
    extend: `<p>Each likely change lands in one place. A better matcher is a new <code>MapMatcher</code>, and can be compared with the old one on the same points. The privacy twist (no raw positions stored) changes only the <code>PositionStream</code> adapter: it drops the raw point and strips trip and driver ids before publishing speeds. That is the single responsibility idea from [[solid]] paying off. The rule "update more often in the last minute before pickup" is one more condition next to <code>due</code>.</p><p>What we did not abstract: the ETA trigger. It is two conditions today. If it grows to five, it earns its own <code>EtaTrigger</code> class; before that, an interface would only hide a simple <code>if</code>.</p>`,
    test: `<p>Fakes: a map-based <code>LiveStateStore</code> that applies the same sequence check, a matcher that maps coordinates to edges from a small table, recording fakes for <code>EtaClient</code> and <code>PositionStream</code>, and a clock the test can move.</p><ul><li>A batch sent out of order is matched in <code>seq</code> order.</li><li>An old point is published to the stream but does not move the car.</li><li>2 km in 4 seconds, or 300 m accuracy, is not matched.</li><li>The first point asks for an ETA; the next one 4 seconds later does not; one after 20 seconds does.</li><li>One point off the route does not reroute; two in a row do.</li><li>When <code>savePosition</code> returns false, no ETA is requested.</li></ul><p>The matcher gets its own tests from recorded real drives with known roads, scored by the share of points on the right road. The Lua script is tested against a real Redis in a container.</p>`
  },
  twists: [
    { q: `Now the company is small: 3,000 trips a day in two cities, and there is no budget for a routing team.`, a: `Go back to Size. With about 40 trips running at once, perhaps 200 at peak, ETA updates are about ten a second, not 25,000. The pick "prepared shortcuts" flips to "buy an ETA service", exactly as that decision's flip said: the invoices cost far less than a team that builds map matching, shortcuts and traffic learning. The road map, the traffic worker, the position stream and the correction model all disappear. What remains: drivers send points, the location service keeps the newest in Redis, and the push server sends it to the rider. Keep the bought ETA for 20 seconds per trip and ask again early only when the car leaves the route, so the bill stays small. Privacy rules stay.` },
    { q: `Now a privacy law forbids storing raw positions at all, even for one day.`, a: `Go back to Ask. The clarify answer "raw points for 30 days" is gone, and so is the location history store. Disputes and safety cases must use what we may keep: start, end, distance and times. Live tracking still works, because a position in memory during the trip is not stored history. The traffic worker is the real loss, because it learned speeds from those positions. It can still do so if it keeps only "road piece, speed, minute" and never a trip or driver id. That must be enforced in code and checked, not only promised. The correction model trains on the same anonymous speeds and on trip summaries. Map matching, shortcuts and push do not change.` },
    { q: `Now we also show city buses, and each bus may be watched by 500 people waiting at stops.`, a: `Go back to Ask. The clarify answer "one or two viewers per car" is why we built many small channels. A bus is a small broadcast, so the numbers flip: hundreds of viewers per vehicle instead of 1.2, and the push servers, not the position intake, become the large part. People at a stop do not need 2 seconds. A stop page that asks every 10 seconds for a cached answer per stop is cheaper than a live connection for each phone. The ETA changes too. It is per stop, not per trip, and a bus waits at every stop, so the model must learn waiting time at stops. The road map, map matching and traffic learning stay.` }
  ],
  pitch: `Drivers send a point every 4 seconds. The location service drops old points and snaps the rest to a road by looking at the last few points together. The newest position goes into Redis, which notifies the push server holding the rider's connection, and the app glides the car between points. For arrival times, each ETA server has the road map in memory with precomputed shortcuts, so a search takes about a millisecond. During a trip we mostly add up the rest of the known route every 20 seconds, and search again only when the driver leaves it. Speeds come from our own cars, with the usual speed for that hour as a fallback. A model adds a correction learned from past errors. If the model or live traffic is down, the estimate gets worse but still works. Raw positions are visible only during the trip and are deleted after 30 days.`,
  asks: [
    { q: `How do you put live traffic into precomputed shortcuts?`, a: `I separate the shape of the network from the travel times. The order of the junctions and the set of shortcuts depend on the map, so that slow step runs once a day. Filling in current times is quick and can run about every minute per region. If that is still too slow, I would include live speeds only for larger roads.` },
    { q: `Why is the car sometimes on the wrong road, and how do you limit it?`, a: `Because two roads can run ten metres apart and GPS cannot tell them apart. The matching uses previous points and direction, so it usually corrects itself within one or two points. I would not recalculate the whole route until two points in a row disagree with it.` },
    { q: `How do you handle an area where you have no drivers yet?`, a: `There is no traffic data of our own, so I start with speed limits and road types, or buy traffic data. I mark these estimates as less certain and show a range, for example 10 to 15 minutes. The quality improves as trips come in.` },
    { q: `What is the latency budget from driver to rider?`, a: `We promised 2 seconds. Roughly: 200 milliseconds for the driver's network, some tens for our processing, a few for Redis, and 200 for the rider's network. Most of the rest is reserve for bad networks. The smooth drawing adds about one interval on purpose, which is a display choice.` },
    { q: `Would you run one global system?`, a: `No. Roads, drivers and riders are local, so each region runs alone with its own map in memory. Location data of people also often has to stay in its own region by law. Only code and model training are shared.` },
    { q: `How do you know that the ETA got better after a change?`, a: `I run old and new side by side. First I let the new version compute without showing it, and compare both with the real arrivals. Then I give it to some cities. I look at the average error, at how often we are more than 5 minutes late, and at each city separately, because an average can hide one city that got worse.` },
    { q: `Why not let the driver's phone calculate the ETA?`, a: `The navigation on the phone does have a good estimate, and I could use it as a hint. But the server must know it as well, for matching, for prices, and when the phone is offline. One source on the server also means that rider and driver see the same number.` }
  ],
  quiz: [
    { q: `GPS puts the car exactly between a motorway and a side street. What is the best next step?`, o: ['Choose the nearer one', 'Ask the driver', 'Compare with the previous points and what movement was possible', 'Show the raw point'], a: 2, why: `A single point cannot decide it. The path that explains several points together usually can.` },
    { q: `Why are routes prepared with shortcuts ahead of time?`, o: ['The map rarely changes but is searched constantly', 'It saves disk space', 'GPS requires it', 'It makes traffic data unnecessary'], a: 0, why: `Work done once a day is paid back thousands of times a second. The same reasoning is behind every index.` },
    { q: `A rider's phone is slow and 15 positions are waiting for it. What should be sent?`, o: ['All of them, in order', 'None of them', 'Every second one', 'Only the newest'], a: 3, why: `Only the current place matters. Sending the old ones would show the car in the past and keep the phone slow.` },
    { q: `The live speed of a road is 70 minutes old. What do you do?`, o: ['Use it, it is the last real value', 'Use the usual speed for this hour', 'Treat the road as closed', 'Ask one driver'], a: 1, why: `Traffic changes within minutes. A normal value for this hour of the week is a better guess than an expired measurement.` },
    { q: `Why publish a road speed only when several different cars passed?`, o: ['To save memory', 'To reduce the number of updates', 'With one car, it would reveal how one person moved', 'Because averages need exactly five values'], a: 2, why: `It also makes the value more reliable, but the privacy reason is the one people miss. One car's speed on an empty road is a trace of one person.` },
    { q: `The correction model is down. What should riders see?`, o: ['The time from the route alone', 'An error message', 'No arrival time', 'The time from yesterday'], a: 0, why: `The design adds the model on top of a useful base. Losing it makes the number a little worse and nothing more.` }
  ],
  recap: [`Do heavy work before the question arrives if the answer is asked for often.`, `Clean noisy data by looking at several points together, not one at a time.`, `When only the newest value matters, overwrite it and never queue old ones.`, `Stack your answer in layers, so that losing the clever part leaves a simple one that works.`, `Give every measured value a time, and decide when it is too old to use.`, `Every new connection starts with a full snapshot. Then a lost message never matters for long.`, `Personal data needs a deletion date and a list of viewers on the first day.`],
  sources: [
    { t: 'Uber Engineering: DeepETA, how Uber predicts arrival times', u: 'https://www.uber.com/en-US/blog/deepeta-how-uber-predicts-arrival-times/' },
    { t: 'Uber Engineering: push platform on gRPC', u: 'https://www.uber.com/us/en/blog/ubers-next-gen-push-platform-on-grpc/' },
    { t: 'Microsoft Research: map matching with a hidden Markov model', u: 'https://www.microsoft.com/en-us/research/publication/hidden-markov-map-matching-noise-sparseness/' },
    { t: 'Wikipedia: Contraction hierarchies', u: 'https://en.wikipedia.org/wiki/Contraction_hierarchies' },
    { t: 'DeepMind: traffic prediction in Google Maps', u: 'https://deepmind.google/blog/traffic-prediction-with-advanced-graph-neural-networks/' },
    { t: 'Android: location and battery life', u: 'https://developer.android.com/develop/sensors-and-location/location/battery' }
  ]
});
