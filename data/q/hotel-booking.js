SD.q({
  id: 'hotel-booking',
  story: `Imagine a hotel reception in the 1980s. On the wall hangs a big paper calendar: one line for each kind of room, one column for each night, and in every box a number such as "3 left". When someone calls, the receptionist looks at the boxes for all the nights of the stay, lowers each number by one, and writes the name in a book. Now put two receptionists on two phones in front of the same calendar. Both see "1 left" for Friday. Both say "yes, of course". That moment is what this whole design is about.`,
  core: `A room night is sold once and then it is gone. Two requests can look at the same free room in the same moment, and both can believe that they got it. A stay also covers <b>several nights that must all succeed together</b>. And payment takes minutes, so you have to keep a room for somebody who may never finish.`,
  clarify: [
    { q: `Does a guest book room 417, or "a double room"?`, a: `A room type. The hotel chooses the room number at check-in.`, why: `This changes the data model completely. You count rooms per type and per night, and you do not track each physical room.` },
    { q: `Are we the only place selling these rooms?`, a: `For this design, yes. The hotel gives us a number of rooms per night, and only we sell from that number.`, why: `If other sites sold the same rooms, our count would only be a guess. We would have to ask the hotel's own system before confirming.` },
    { q: `How long may a guest take to pay?`, a: `10 minutes.`, why: `So there is a hold that expires. Something has to give the room back when the guest walks away.` },
    { q: `May we sell more rooms than the hotel has?`, a: `Yes, if the hotel allows it. It is a setting per room type and night, and the default is zero.`, why: `Some guests never arrive. The limit must be a number in the data, so that overbooking is a decision and never an accident.` },
    { q: `How many people look for each person who books?`, a: `About 200 searches or hotel pages for each booking.`, why: `Looking must be fast and may be slightly old. Booking must be exact. That gives two separate paths.` },
    { q: `How far ahead can people book?`, a: `One year.`, why: `It tells us the number of rows: 365 for each room type. That is small enough to create them in advance.` }
  ],
  fr: [`Search hotels in a city for given dates and number of guests.`, `Show the free room types and prices of one hotel.`, `Hold a room for 10 minutes while the guest pays.`, `Confirm the booking after payment, or release the room.`, `Cancel a booking and put the nights back on sale.`, `Let the hotel change the number of rooms and the price per night.`],
  out: [`Guest reviews and photos`, `Calculating dynamic prices`, `Synchronising with other booking sites`, `Inside the payment system (see [[q:payment-gateway|payment gateway]])`],
  nfr: [
    { k: 'Correctness', v: 'Rooms taken never exceed the limit the hotel set', why: 'A family arriving at midnight to a full hotel is the worst failure this product has.' },
    { k: 'Booking speed', v: 'A hold is answered in under 1 second', why: 'The guest is waiting. A second is enough time for a careful transaction.' },
    { k: 'Search speed', v: 'Under 300 ms for 99% of searches', why: 'People change dates again and again. Slow search sends them to a competitor.' },
    { k: 'Freshness of search', v: 'Up to 1 minute old', why: 'Search is only a suggestion. The real check happens when the guest asks for the hold.' }
  ],
  est: {
    inputs: [
      { k: 'hotels', l: 'Hotels', v: 100000, min: 10, max: 5000000 },
      { k: 'rooms', l: 'Rooms per hotel', v: 50, min: 1, max: 1000 },
      { k: 'types', l: 'Room types per hotel', v: 5, min: 1, max: 30 },
      { k: 'occ', l: 'Rooms occupied on a normal night', v: 60, min: 5, max: 100, u: '%' },
      { k: 'nights', l: 'Nights per booking', v: 3, min: 1, max: 30 },
      { k: 'looks', l: 'Searches and pages per booking', v: 200, min: 5, max: 5000 }
    ],
    rows: [
      { l: 'Rows in the nightly calendar', f: v => v.hotels * v.types * 365, n: 'One row for each hotel, room type and night of the coming year.' },
      { l: 'Size of the calendar', f: v => v.hotels * v.types * 365 * 100, u: 'B', n: 'At about 100 bytes per row. It fits in the memory of one ordinary server.' },
      { l: 'Bookings per day', f: v => v.hotels * v.rooms * v.occ / 100 / v.nights, n: 'Occupied rooms divided by the length of a stay.' },
      { l: 'Bookings per second, average', f: v => v.hotels * v.rooms * v.occ / 100 / v.nights / 86400, n: 'A single database manages this without effort.' },
      { l: 'Searches and pages per second, average', f: v => v.hotels * v.rooms * v.occ / 100 / v.nights * v.looks / 86400, n: 'This is the side that needs caches and copies.' },
      { l: 'Searches and pages per second, at peak', f: v => v.hotels * v.rooms * v.occ / 100 / v.nights * v.looks / 86400 * 3, n: 'Evenings and the start of holidays: about three times the average.' },
      { l: 'Bookings per day for one hotel', f: v => v.rooms * v.occ / 100 / v.nights, n: 'This is the number that decides the locking question.' }
    ],
    so: `The whole system takes about 12 bookings a second, and one hotel takes about 10 <em>a day</em>. Two people fighting over the same room night is therefore <b>rare, but certain to happen</b> among a million bookings a day. So you do not need a clever high-speed lock. You need a simple one that is always right. Reads, at about 2,300 a second and 7,000 at peak, go to a cache and a search index.`
  },
  api: [
    { sig: `GET /v1/search?city=lisbon&checkIn=2027-05-14&checkOut=2027-05-17&guests=2\n-> 200 { "hotels": [ { "id": "h_7", "fromCents": 11900, "currency": "EUR" } ] }`, d: `Comes from the search index and may be a minute old. Dates are plain calendar dates in the hotel's own time zone, with no clock time.` },
    { sig: `GET /v1/hotels/{id}/availability?checkIn=2027-05-14&checkOut=2027-05-17\n-> 200 { "roomTypes": [ { "id": "rt_2", "left": 1, "totalCents": 35700 } ] }`, d: `Free rooms for the stay. The number left is the <em>smallest</em> number among the nights, because one full night spoils the stay.` },
    { sig: `POST /v1/holds\nIdempotency-Key: 41aa...\n{ "hotelId": "h_7", "roomTypeId": "rt_2", "checkIn": "2027-05-14", "checkOut": "2027-05-17", "rooms": 1 }\n-> 201 { "bookingId": "b_900", "expiresAt": "2027-02-01T10:10:00Z", "totalCents": 35700 }`, d: `The important call. Returns <code>409 Conflict</code> if any night is full. The key makes a double click return the same hold. See [[idempotency]].` },
    { sig: `POST /v1/bookings/{id}/confirm\n{ "paymentToken": "tok_..." }\n-> 200 { "status": "CONFIRMED" }`, d: `Charges the guest and makes the hold permanent. Returns <code>410 Gone</code> if the hold has expired.` },
    { sig: `POST /v1/bookings/{id}/cancel\n-> 200 { "status": "CANCELLED", "refundCents": 35700 }`, d: `Puts the nights back on sale. Calling it twice gives the same answer and gives the rooms back only once.` },
    { sig: `PUT /v1/hotels/{id}/inventory/{roomTypeId}/{date}\n{ "total": 12, "extra": 1 }\n-> 200`, d: `For hotel staff. <code>extra</code> is how many rooms they are willing to oversell. Returns <code>409</code> if more rooms than that are already taken.` }
  ],
  data: [
    { t: 'room_types', store: 'PostgreSQL', cols: [['id', 'bigint, primary key'], ['hotel_id', 'bigint, indexed'], ['name', 'text', 'For example "Double, sea view"'], ['max_guests', 'int']], why: `Rooms of one type are interchangeable. That is why a simple count is enough.` },
    { t: 'inventory', store: 'PostgreSQL', cols: [['room_type_id, night', 'primary key', 'One row per type and night'], ['total', 'int', 'Rooms the hotel gives us'], ['extra', 'int, default 0', 'Allowed overbooking'], ['taken', 'int', 'Held plus confirmed'], ['price_cents', 'bigint'], ['', 'CHECK (taken &lt;= total + extra)', 'The database refuses to break the rule']], why: `A stay of three nights is three rows. Everything needed for the decision is in the row itself, so checking does not require counting bookings.` },
    { t: 'bookings', store: 'Same database', cols: [['id', 'bigint, primary key'], ['guest_id', 'bigint, indexed'], ['room_type_id', 'bigint'], ['check_in, check_out', 'date', 'The guest does not sleep there on the check_out night'], ['rooms', 'int'], ['status', 'HELD, CONFIRMED, CANCELLED or EXPIRED'], ['expires_at', 'timestamp, null', 'Only used while HELD'], ['total_cents', 'bigint', 'Price agreed at booking time'], ['idempotency_key', 'text, unique']], why: `A hold and a booking are the same thing at two moments of its life. One table with a status avoids copying rows between two tables.` },
    { t: 'search index', store: 'Elasticsearch, with a Redis cache', cols: [['hotel_id', 'key'], ['location, stars, facilities', 'searchable fields'], ['free rooms per night', 'numbers', 'Refreshed from events']], why: `Filtering by place, price and facilities is what a search index is good at. It is a copy: if it disagrees with <code>inventory</code>, it is wrong.` }
  ],
  evolve: [
    { n: 'Look, then write', how: `One application and one database. The code reads the count for each night. If every night has a free room, it inserts a booking and lowers the counts.`, breaks: `Two requests read "1 left" at the same moment, and both continue. The room is sold twice. This works in every test on your laptop and fails on the first busy weekend.` },
    { n: 'Make the check and the change one step', how: `Inside one short transaction, lock the rows of all nights, check them, change them, insert the booking, commit. The second request waits for a few milliseconds, then sees the new numbers and gets a clean "sold out".`, breaks: `The room now goes to whoever submits first, but paying takes minutes. If you keep the transaction open while the guest types a card number, the rows stay locked for minutes as well.` },
    { n: 'Hold first, confirm later', how: `The short transaction creates a booking with the status HELD and an expiry time, then ends. The guest pays at leisure. Payment turns HELD into CONFIRMED. A background job releases holds that have expired.`, breaks: `Correct now. But 7,000 searches a second at peak ask the same database that handles bookings, and each search looks at many hotels and nights.` },
    { n: 'Give searching its own copy', how: `Each change to the inventory produces an event. The events update a search index and a cache. Search never touches the booking database.`, breaks: `Search can be wrong for up to a minute, so a guest sometimes clicks a room that has just gone. Show a friendly message and offer similar rooms. That is the price, and it is a fair one.` }
  ],
  diagram: {
    nodes: [
      { id: 'guest', l: 'Guest', kind: 'client', c: 0, r: 1, d: `Searches, asks for a hold, then pays. Sends an idempotency key with the hold so that a double click is harmless.`, x: `The hold expires after 10 minutes and the room goes back on sale.` },
      { id: 'staff', l: 'Hotel staff', kind: 'client', c: 0, r: 2, d: `Set the number of rooms, the price and the allowed overbooking for each night.`, x: `The last settings stay in force. Selling continues.` },
      { id: 'gw', l: 'API gateway', kind: 'lb', c: 1, r: 1, d: `Checks the login, limits robots that copy prices, and sends searches and bookings to different services.`, x: `Everything stops, so run several copies in different buildings.` },
      { id: 'search', l: 'Search service', kind: 'service', c: 2, r: 0, d: `Answers "which hotels have a room for these dates?". It only reads copies, never the booking database.`, x: `Guests cannot look around, but people who are already paying can finish.` },
      { id: 'idx', l: 'Search index\nand cache', kind: 'cache', c: 3, r: 0, d: `Hotels with their place, facilities and roughly how many rooms are free per night.`, x: `Search fails or gets slow. No booking is lost, and the index can be rebuilt from the database.` },
      { id: 'book', l: 'Booking service', kind: 'service', c: 2, r: 1, d: `Creates holds, confirms, cancels. It is the only service that may change the number of rooms taken.`, x: `Another copy takes over. It keeps nothing in memory, so a hold made by one copy can be confirmed by another.` },
      { id: 'db', l: 'Inventory and\nbookings', kind: 'db', c: 3, r: 1, d: `One relational database with both tables, so that "take the nights" and "write the booking" happen in one transaction.`, x: `No bookings until the standby takes over. The standby must confirm each write, otherwise a confirmed booking could vanish.` },
      { id: 'pay', l: 'Payment gateway', kind: 'external', c: 2, r: 2, d: `Charges the guest. It is called while the room is held and while no transaction is open.`, x: `Holds cannot be confirmed. Extend the holds of guests who are in the middle of paying.` },
      { id: 'sweep', l: 'Hold sweeper', kind: 'worker', c: 3, r: 2, d: `Runs every minute, finds holds past their expiry time, marks them EXPIRED and gives the nights back.`, x: `Rooms look taken although nobody wants them. Alert when the oldest expired hold is more than 5 minutes late.` },
      { id: 'q', l: 'Event queue', kind: 'queue', c: 4, r: 1, d: `Carries "booking confirmed" and "only 2 left on 14 May" to whoever needs to know.`, x: `Events wait in the database (the outbox). Emails are late and search gets older, but bookings continue.` },
      { id: 'mail', l: 'Email and hotel\nnotifications', kind: 'worker', c: 4, r: 2, d: `Sends the confirmation to the guest and the new booking to the hotel.`, x: `Messages wait and are sent later. The booking itself is already safe.` }
    ],
    edges: [['guest', 'gw', 'HTTPS'], ['staff', 'gw', 'set rooms'], ['gw', 'search', 'search'], ['gw', 'book', 'hold, pay'], ['search', 'idx', 'look up'], ['book', 'db', 'transaction'], ['book', 'pay', 'charge'], ['sweep', 'db', 'release'], ['db', 'q', 'outbox', 1], ['q', 'idx', 'new counts', 1], ['q', 'mail', 'confirmed', 1]],
    flows: [
      { n: 'Book a room', steps: [['guest', 'gw', 'The guest asks for one double room from 14 to 17 May.'], ['gw', 'book', 'The booking service receives the request for a hold.'], ['book', 'db', 'One transaction: lock the rows for 14, 15 and 16 May, check each one, add 1 to each, insert a HELD booking, commit.'], ['guest', 'gw', 'The page shows a 10-minute countdown. The guest enters the card details.'], ['book', 'pay', 'The service charges the guest. No database lock is held during this call.'], ['book', 'db', 'It changes HELD to CONFIRMED, but only if the status is still HELD.'], ['db', 'q', 'An event leaves through the outbox.'], ['q', 'mail', 'The guest and the hotel are informed.']] },
      { n: 'Two guests, one room', steps: [['guest', 'gw', 'Ana and Ben press "Book" in the same second. One room is left on Friday.'], ['gw', 'book', 'Two copies of the service handle the two requests.'], ['book', 'db', 'Ana\'s transaction locks the Friday row first. Ben\'s transaction waits.'], ['book', 'db', 'Ana\'s transaction takes the last room and commits. This took a few milliseconds.'], ['book', 'db', 'Ben\'s transaction continues, reads the new count, finds no room and rolls back.'], ['guest', 'gw', 'Ben gets 409 and sees similar rooms nearby.']] },
      { n: 'The guest walks away', steps: [['book', 'db', 'A hold is created at 10:00 and expires at 10:10.'], ['sweep', 'db', 'At 10:11 the sweeper finds it, changes HELD to EXPIRED and lowers the three counts, all in one transaction.'], ['db', 'q', 'An event says that a room is free again.'], ['q', 'idx', 'The room appears in search again.']] }
    ]
  },
  deep: [
    { t: 'The double-booking race, step by step', h: `<p>One double room is left on Friday: <code>total = 10</code>, <code>taken = 9</code>. The code reads, decides, then writes.</p><table><thead><tr><th>Time</th><th>Ana's request</th><th>Ben's request</th><th>taken</th></tr></thead><tbody><tr><td>1</td><td>reads taken = 9</td><td></td><td>9</td></tr><tr><td>2</td><td></td><td>reads taken = 9</td><td>9</td></tr><tr><td>3</td><td>9 is less than 10, go on</td><td></td><td>9</td></tr><tr><td>4</td><td></td><td>9 is less than 10, go on</td><td>9</td></tr><tr><td>5</td><td>writes taken = 10, inserts booking</td><td></td><td>10</td></tr><tr><td>6</td><td></td><td>writes taken = 10, inserts booking</td><td>10</td></tr></tbody></table><p>There are two bookings for one room, and the count still looks healthy. No error appears in any log. You find out on Friday night.</p><p>Wrapping this in <code>BEGIN</code> and <code>COMMIT</code> does <b>not</b> fix it. At the default isolation level of most databases, two transactions may both read the old value. A transaction promises that your writes happen together. It does not promise that nobody else read the same row. You need a lock, or a condition that is checked at the moment of writing. See [[concurrency-control]].</p>` },
    { t: 'Pessimistic and optimistic locking', h: `<p><b>Pessimistic</b> means: I expect trouble, so I lock the rows before I look. Others wait for me. <b>Optimistic</b> means: I expect no trouble, so I look without a lock, and when I write I check that nothing changed since. If something did, I start again.</p><p>Optimistic locking needs a version number: <code>UPDATE ... SET taken = 10, version = 8 WHERE ... AND version = 7</code>. If it changes zero rows, somebody was faster.</p><p>It has a weak point here. With 10 rooms free, Ana and Ben could <em>both</em> have one. But both read version 7, so Ben fails and must retry, although there was room for him.</p><p>The code below is pessimistic. The lock lasts a few milliseconds because nothing slow happens inside. Two details matter. <b>Order:</b> always lock nights from the earliest to the latest. If one request locks Friday and then Saturday, and another locks Saturday and then Friday, each waits for the other for ever (a deadlock). <b>Counting the rows:</b> if you get two rows for three nights, the hotel has not opened one of the nights, so you must refuse.</p>`, code: `BEGIN;\nSELECT night, total + extra - taken AS left_over\n  FROM inventory\n WHERE room_type_id = 2\n   AND night >= '2027-05-14' AND night < '2027-05-17'  -- not the 17th\n ORDER BY night          -- same order everywhere: no deadlock\n   FOR UPDATE;           -- lock these rows until COMMIT\n\n-- in code: expect 3 rows, each with left_over >= 1. Otherwise ROLLBACK.\n\nUPDATE inventory SET taken = taken + 1\n WHERE room_type_id = 2\n   AND night >= '2027-05-14' AND night < '2027-05-17';\n\nINSERT INTO bookings (id, status, expires_at, ...)\nVALUES (900, 'HELD', now() + interval '10 minutes', ...);\nCOMMIT;` },
    { t: 'Holds that expire, and the race at minute ten', h: `<p>A hold is a promise with a time limit. Giving the room back sounds trivial, but a guest can press "Pay" at 9 minutes and 59 seconds. The sweeper and the payment then both want to change the same booking.</p><p>The rule: <b>whoever changes the status wins</b>, and each side changes it only from HELD.</p><ul><li>Payment: <code>UPDATE bookings SET status = 'CONFIRMED' WHERE id = 900 AND status = 'HELD'</code></li><li>Sweeper: <code>UPDATE bookings SET status = 'EXPIRED' WHERE id = 900 AND status = 'HELD' AND expires_at &lt; now()</code>, and in the same transaction lower the nights.</li></ul><p>Exactly one of them changes a row. If the payment loses, the guest has been charged for a room that was given back. Try to take the nights again. If they are gone, refund at once.</p><p>You can make this rare. When the guest presses Pay, first move <code>expires_at</code> five minutes forward. And show a countdown of 10 minutes while the server allows 11, because clocks and networks differ.</p><p>If the sweeper is late, a room looks taken for a few extra minutes. We lose a possible sale but never sell twice. When you must fail, choose the side that fails safely.</p>` },
    { t: 'Why room numbers are chosen at check-in', h: `<p>Beginners often give each booking a room number at once. It seems tidy, and it loses money. Say a hotel has two rooms. Room 1 is booked for Monday and Tuesday, and room 2 for Thursday and Friday. A guest now wants the whole week. Every night has a free room, but no single room is free all week, so you must refuse.</p><p>If you only count, the result is different. Monday to Friday each has at most one room taken out of two, so the guest is accepted. At the desk, the first two bookings are put into the <em>same</em> room, and the weekly guest gets the other.</p><p>Does this always work out? Yes, as long as no night is over the limit. When a guest arrives, the rooms in use tonight are fewer than the total, so at least one is free, and it stays theirs until they leave.</p><p>The opposite case is a single apartment, where the thing itself is booked. There you can let the database forbid overlapping stays. PostgreSQL has date ranges and an <b>exclusion constraint</b> for exactly this: no two confirmed bookings of apartment 12 may share a night.</p>` },
    { t: 'Overbooking on purpose', h: `<p>Some guests cancel late and some never come. An empty room earns nothing, and you cannot sell last night tomorrow. So many hotels sell a few rooms more than they have. If it goes wrong, the hotel pays for a room somewhere else. The trade calls this "walking" the guest.</p><p>In our design this is one number: <code>extra</code>. The check becomes <code>taken &lt; total + extra</code>, and everything else stays the same. The difference between overbooking and a double-booking bug is that somebody chose this number and can set it to zero for New Year's Eve.</p><p>How to choose it? Look at history. If 5% of guests do not appear, a hotel with 100 rooms expects about 5 empty ones, but on some nights it will be 2. So you pick less than the average, perhaps 2 or 3. A hotel with 4 rooms should choose 0, because one mistake is a quarter of the house.</p><p>This is a business rule. Let the hotel set it, or suggest a value. Do not hide it in code.</p>` }
  ],
  decisions: [
    { q: `How do we stop two guests from taking the last room?`, options: [{ n: 'Lock the rows first (pessimistic)', good: 'Easy to reason about. No retry code. The second guest gets a correct answer after a tiny wait.', bad: 'Others wait while you hold the lock, so the transaction must be short.' }, { n: 'Version number (optimistic)', good: 'Nobody waits. Works in stores without row locks.', bad: 'Needs retries. Fails even when enough rooms were left.' }, { n: 'Lock in Redis', good: 'Takes load off the database.', bad: 'A second system that can disagree with the first. If the lock expires early, the database still needs its own check.' }], pick: 0, why: `One hotel receives about 10 bookings a day, so waiting is rare and lasts milliseconds. A stay changes several rows, and locking them all up front keeps the logic readable.`, flip: `If the database has no row locks, as with DynamoDB, or if people edit a page for minutes before saving, as hotel staff do, use a version number.` },
    { q: `What is one unit of stock?`, options: [{ n: 'Count per room type and night', good: 'No wasted gaps. Few rows. A quick check.', bad: 'Guests cannot choose an exact room.' }, { n: 'One row per physical room and night', good: 'Guests can pick room 417.', bad: 'Ten times more rows at our numbers, and gaps that cannot be sold.' }], pick: 0, why: `Guests choose a kind of room, and the rooms of one kind are the same. Model what people actually buy.`, flip: `For single apartments, or for [[q:ticket-booking|numbered seats]], each item is unique and needs its own row.` },
    { q: `Where do holds live?`, options: [{ n: 'In the booking database', good: 'The hold and the count change in one transaction. Nothing can disagree.', bad: 'You write the expiry job yourself.' }, { n: 'In Redis with a time limit', good: 'Expires by itself. Very fast.', bad: 'If Redis restarts, holds vanish and the room can be sold to somebody else during payment.' }], pick: 0, why: `12 holds a second is nothing for a database. The easier expiry is not worth a second source of truth.`, flip: `If thousands of people per second tried to hold the same few items, I would put a fast filter in front, and the database would still decide.` },
    { q: `How does search know what is free?`, options: [{ n: 'Ask the booking database', good: 'Always exact.', bad: 'Heavy searches slow down bookings.' }, { n: 'A separate index, updated by events', good: 'Fast, and it cannot hurt bookings.', bad: 'Up to a minute old. One more thing to run and rebuild.' }], pick: 1, why: `There are 200 looks for each booking, and looking does not need to be exact. The hold does the exact check later.`, flip: `For one hotel, or a small chain, query the database directly. An index would be extra work for nothing.` }
  ],
  failures: [
    { if: `The guest presses "Book" twice because the page is slow.`, then: `Both requests carry the same idempotency key, and the column is unique. The second insert fails, and the service returns the first hold. Without this, one guest would hold two rooms.` },
    { if: `The service crashes after the card was charged, before CONFIRMED was saved.`, then: `The payment exists and the booking is still HELD. The gateway also tells us about the payment through a [[q:webhooks|webhook]], and a job compares open holds with payments before releasing them. Either one finishes the booking.` },
    { if: `The sweeper stops for an hour.`, then: `Abandoned holds keep rooms off the market. No guest is harmed, but sales are lost silently. As a second defence, the booking transaction can release expired holds itself when a night looks full.` },
    { if: `The database fails just after we said "confirmed".`, then: `If the standby was a little behind, the booking is gone and the guest holds a worthless email. Use synchronous [[replication]] for this database: a commit waits for one standby. It costs a few milliseconds on 12 bookings a second.` },
    { if: `The hotel lowers the number of rooms from 12 to 8 when 10 are taken.`, then: `The constraint refuses, and staff see "10 rooms are already taken". They must decide: move guests, or stop selling by setting the total to 10. Software should not cancel guests by itself.` },
    { if: `The search index falls an hour behind.`, then: `Guests click rooms that are gone and get many 409 answers. The rate of refused holds is an excellent alarm: if it jumps from 1% to 10%, check the index before the booking service.` }
  ],
  mistakes: [
    { m: `Thinking that a transaction alone prevents double booking.`, fix: `At the default level two transactions can read the same old number. Add <code>FOR UPDATE</code>, a condition inside the UPDATE, or a version check.` },
    { m: `Counting the check-out day as a night.`, fix: `A stay from 14 to 17 May is three nights: 14, 15, 16. Use "from check-in, up to but not including check-out". Otherwise a room cannot be given to a new guest on the day the old one leaves.` },
    { m: `Keeping a database lock while the guest types a card number.`, fix: `Write a hold with an expiry time and end the transaction. The status column now protects the room, and no lock is needed.` },
    { m: `Saving stays as timestamps in UTC.`, fix: `A hotel night is a calendar date in the hotel's city. After conversion, a guest in Tokyo can end up with the wrong day. Use the date type.` },
    { m: `Checking each night in its own transaction.`, fix: `If Saturday fails after Friday succeeded, the guest has half a stay. All nights belong in one transaction.` },
    { m: `Starting with a distributed lock service.`, fix: `At 12 bookings a second the database you already have is the best lock. Use others only when you can name the number that forces you to.` }
  ],
  lld: {
    zoom: `We open the <b>Booking service</b> box. It is the only code allowed to change the number of rooms taken, and every hard rule of the page lives in it: lock all nights in date order, refuse a stay with a missing night, keep no lock while the card is charged, and let the status decide the race at minute ten. Search, the sweeper and the emails are simpler and stay outside. The database, the payment gateway and the clock are reached through interfaces, so the rules can be tested without either.`,
    flow: [
      `<b>Hold:</b> the controller turns the JSON into a <code>Stay</code> record and calls <code>BookingService.hold(guestId, stay, key)</code>. The record refuses a check-out that is not after the check-in before any work starts.`,
      `The service first asks <code>BookingRepository.findByKey(key)</code>. A double click finds the first hold and gets it back.`,
      `Inside <code>Transactions.inTransaction</code>, the private method <code>takeNights</code> calls <code>InventoryRepository.lockNights(stay)</code>, which locks the rows in date order. It checks that there is one <code>NightRow</code> per night and that each has enough <code>left()</code>, adds up the price, and calls <code>take(stay)</code>. Then the service inserts a <code>Booking</code> with status <code>HELD</code> and an expiry 10 minutes ahead, and the transaction commits.`,
      `<b>Pay:</b> <code>confirm(id, token)</code> first moves the expiry 5 minutes forward, only if the hold is still alive. Then, with no transaction open, it calls <code>PaymentGateway.charge</code> with the booking id as the payment's idempotency key.`,
      `It moves the status from <code>HELD</code> to <code>CONFIRMED</code> with a conditional update. <code>BookingStatus.canMoveTo</code> guards which moves exist at all, and the database decides whether the row was still <code>HELD</code>.`,
      `If the sweeper won after all, the service tries to take the nights again in a new transaction and moves <code>EXPIRED</code> to <code>CONFIRMED</code>. If the nights are gone, it refunds at once and tells the guest.`
    ],
    classes: [
      { n: 'BookingService', kind: 'class', role: `The rules of booking: hold, confirm, cancel. It holds no state between calls, so any copy can confirm a hold made by another copy.`, has: ['InventoryRepository inventory', 'BookingRepository bookings', 'Transactions tx', 'PaymentGateway payments', 'Clock clock'], does: ['Booking hold(long guestId, Stay stay, String key)', 'Booking confirm(long bookingId, String paymentToken)', 'Booking cancel(long bookingId)'] },
      { n: 'Stay', kind: 'record', role: `What the guest asks for. It checks itself when it is created, and knows that 14 to 17 May is 3 nights.`, has: ['long roomTypeId', 'LocalDate checkIn', 'LocalDate checkOut', 'int rooms'], does: ['int nights()'] },
      { n: 'Booking', kind: 'record', role: `One hold or booking. Immutable: a change of status gives a new record and a conditional update in the database.`, has: ['long id', 'long guestId', 'Stay stay', 'BookingStatus status', 'Instant expiresAt', 'long totalCents', 'String idempotencyKey'], does: ['Booking withStatus(BookingStatus s)'] },
      { n: 'BookingStatus', kind: 'enum', role: `The life of a booking as a small state machine. Every allowed move is written down in one place.`, has: ['HELD', 'CONFIRMED', 'CANCELLED', 'EXPIRED'], does: ['boolean canMoveTo(BookingStatus next)'] },
      { n: 'NightRow', kind: 'record', role: `One locked row of the inventory table, as read inside the transaction.`, has: ['LocalDate night', 'int total', 'int extra', 'int taken', 'long priceCents'], does: ['int left()  // total + extra - taken'] },
      { n: 'InventoryRepository', kind: 'interface', role: `The nightly calendar. The PostgreSQL version runs the <code>SELECT ... ORDER BY night FOR UPDATE</code> from the deep dive.`, does: ['List<NightRow> lockNights(Stay stay)', 'void take(Stay stay)', 'void giveBack(Stay stay)'] },
      { n: 'BookingRepository', kind: 'interface', role: `Bookings, with the unique idempotency key. <code>moveStatus</code> is <code>UPDATE ... WHERE id = ? AND status = from</code> and says whether a row changed.`, does: ['long nextId()', 'Optional<Booking> find(long id)', 'Optional<Booking> findByKey(String key)', 'void insert(Booking b)  // throws DuplicateKeyException', 'boolean moveStatus(long id, BookingStatus from, BookingStatus to)', 'boolean extendHold(long id, Instant now, Instant until)'] },
      { n: 'Transactions', kind: 'interface', role: `Runs a piece of work in one database transaction and rolls back on any exception. The service never sees a connection object.`, does: ['<T> T inTransaction(Supplier<T> work)'] },
      { n: 'PaymentGateway', kind: 'interface', role: `The outside payment provider. The booking id is sent as its idempotency key, so a repeated charge after a crash is not a second charge.`, does: ['PaymentResult charge(long bookingId, long cents, String token)', 'void refund(long bookingId, long cents)'] }
    ],
    patterns: [
      { p: '[[state-machines|State machine]]', where: 'BookingStatus.canMoveTo and BookingRepository.moveStatus', why: `The race at minute ten is solved by "change the status only from HELD". The enum says which moves are legal, and the conditional update says which one happened first. A bug such as "cancel an expired hold and give the nights back twice" becomes an exception instead of a wrong count.` },
      { p: 'Repository', where: 'InventoryRepository and BookingRepository', why: `The locking SQL is in one place. The service reads like the rules on the page, and tests run with in-memory fakes.` },
      { p: 'Unit of work', where: 'Transactions.inTransaction', why: `"Take the nights" and "write the booking" must commit together. Passing the work as a lambda makes the transaction's start and end visible in the code, and makes it hard to call the payment gateway inside it by accident.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructor of BookingService', why: `A fixed <code>Clock</code> lets a test land exactly on minute ten, and a fake gateway can decline, succeed, or be slow.` }
    ],
    code: { lang: 'Java 21', src: `public final class BookingService {
  static final Duration HOLD = Duration.ofMinutes(10);
  static final Duration PAYING = Duration.ofMinutes(5);     // extra time once the guest presses Pay
  private final InventoryRepository inventory;
  private final BookingRepository bookings;
  private final Transactions tx;
  private final PaymentGateway payments;
  private final Clock clock;

  public BookingService(InventoryRepository i, BookingRepository b, Transactions t, PaymentGateway p, Clock c) {
    this.inventory = i; this.bookings = b; this.tx = t; this.payments = p; this.clock = c;
  }

  public Booking hold(long guestId, Stay stay, String key) {
    Optional<Booking> earlier = bookings.findByKey(key);
    if (earlier.isPresent()) return earlier.get();          // double click: same hold
    try {
      return tx.inTransaction(() -> {
        long total = takeNights(stay);
        Booking b = new Booking(bookings.nextId(), guestId, stay, BookingStatus.HELD,
            clock.instant().plus(HOLD), total, key);
        bookings.insert(b);                                 // unique key: a twin request fails here
        return b;
      });
    } catch (DuplicateKeyException | SoldOutException e) {
      return bookings.findByKey(key).orElseThrow(() -> e); // a twin with our key may have won
    }
  }

  public Booking confirm(long id, String token) {
    Booking b = bookings.find(id).orElseThrow(() -> new NotFoundException(id));
    if (b.status() == BookingStatus.CONFIRMED) return b;    // asked twice: same answer
    Instant now = clock.instant();
    if (!bookings.extendHold(id, now, now.plus(PAYING)))   // only if still HELD and not expired
      throw new HoldExpiredException(id);
    PaymentResult paid = payments.charge(id, b.totalCents(), token); // no transaction is open here
    if (!paid.ok()) throw new PaymentDeclinedException(paid.reason());
    if (move(id, BookingStatus.HELD, BookingStatus.CONFIRMED)) return b.withStatus(BookingStatus.CONFIRMED);
    try {                                                   // the sweeper won: take the nights again
      return tx.inTransaction(() -> {
        takeNights(b.stay());
        if (!move(id, BookingStatus.EXPIRED, BookingStatus.CONFIRMED))
          throw new IllegalStateException("booking " + id + " changed meanwhile"); // rolls back
        return b.withStatus(BookingStatus.CONFIRMED);
      });
    } catch (SoldOutException e) {
      payments.refund(id, b.totalCents());                  // charged, but the room is gone
      throw new HoldExpiredException(id);
    }
  }

  /** Must run inside a transaction. Locks all nights, checks them, takes them, returns the price. */
  private long takeNights(Stay stay) {
    List<NightRow> rows = inventory.lockNights(stay);       // ORDER BY night FOR UPDATE: no deadlock
    if (rows.size() != stay.nights()) throw new SoldOutException("a night is not on sale");
    long total = 0;
    for (NightRow r : rows) {
      if (r.left() < stay.rooms()) throw new SoldOutException("full on " + r.night());
      total += r.priceCents() * stay.rooms();
    }
    inventory.take(stay);                                   // CHECK (taken <= total + extra) is the last guard
    return total;
  }

  private boolean move(long id, BookingStatus from, BookingStatus to) {
    if (!from.canMoveTo(to)) throw new IllegalStateException(from + " -> " + to);
    return bookings.moveStatus(id, from, to);               // UPDATE ... WHERE id = ? AND status = from
  }
}

public enum BookingStatus {
  HELD, CONFIRMED, CANCELLED, EXPIRED;
  public boolean canMoveTo(BookingStatus next) {
    return switch (this) {
      case HELD -> next == CONFIRMED || next == EXPIRED || next == CANCELLED;
      case EXPIRED -> next == CONFIRMED;                    // only the late-payment rescue
      case CONFIRMED -> next == CANCELLED;
      case CANCELLED -> false;
    };
  }
}

public record Stay(long roomTypeId, LocalDate checkIn, LocalDate checkOut, int rooms) {
  public Stay {
    if (!checkOut.isAfter(checkIn)) throw new IllegalArgumentException("check-out must be after check-in");
    if (rooms < 1) throw new IllegalArgumentException("at least one room");
  }
  public int nights() { return (int) ChronoUnit.DAYS.between(checkIn, checkOut); } // 14 to 17 May: 3
}` },
    conc: `<p>Many request threads, on many copies of the service, call <code>hold</code> and <code>confirm</code> at once. The service itself shares nothing: all fields are <code>final</code>, and <code>Booking</code>, <code>Stay</code> and <code>NightRow</code> are immutable records. There is not a single Java lock in this box, on purpose. A lock in one JVM would not stop a second copy of the service.</p><p>All protection is in PostgreSQL. <code>FOR UPDATE</code> in date order makes two holds for the same night wait in line for a few milliseconds, and never in a circle. The <code>CHECK</code> constraint refuses an oversold night even if the code had a bug. The unique idempotency key stops twin requests. The conditional status update decides the race between payment and sweeper.</p><p>The slow call, the payment, happens outside every transaction. During it, the room is protected by the status <code>HELD</code> and the extended expiry, not by a lock.</p>`,
    extend: `<p>The twist "pay at the hotel" adds one path: <code>hold</code> writes <code>CONFIRMED</code> directly for such rates, and <code>BookingStatus</code> gains no new state. The twist "holiday apartments" changes what <code>lockNights</code> and <code>take</code> mean, one row per unit instead of a count, and lives in a second <code>InventoryRepository</code>; the service does not change. That is the Dependency Inversion idea from [[solid]]: the rules depend on an interface, and the storage detail depends on the rules.</p><p>We did <em>not</em> build a general workflow engine for the status. Four states and five moves fit in one <code>switch</code> that a reviewer can read in ten seconds.</p>`,
    test: `<p>Unit tests use in-memory repositories, a <code>Transactions</code> fake that copies the state and restores it on an exception, a fake gateway, and <code>Clock.fixed</code>. One behaviour per test: a stay with a missing night is refused; the last room goes to the first hold and the second gets <code>SoldOutException</code>; the same key twice returns the same booking; confirm after minute ten throws <code>HoldExpiredException</code>; a declined card leaves the hold <code>HELD</code>; when the sweeper wins and the nights are gone, the gateway records a refund.</p><p>The test that matters most runs against a real PostgreSQL in a container: one free room, 100 threads call <code>hold</code> at once, exactly one succeeds, and <code>taken</code> equals the number of live bookings afterwards. A second one starts two holds over overlapping nights in opposite order and checks there is no deadlock.</p>`
  },
  twists: [
    { q: `Now we also sell holiday apartments, where every unit is different and guests pick the exact one.`, a: `Go back to Contract. For apartments, the pick "count per room type and night" flips to "one row per physical room and night", as that decision's flip said. The check becomes "is this row free" instead of "is taken below the total". Overbooking no longer makes sense, because a guest who booked flat 12 cannot be moved to flat 14. Gaps appear: a free Tuesday between two bookings is hard to sell, so owners set a minimum stay, and search ranks units by how well they fit. The number of rows grows to one per unit and night, which is still small. The short locking transaction, the HELD state with expiry, the sweeper and the search index all stay.` },
    { q: `Now a festival puts 2,000 rooms in one city on sale at 10:00, and 50,000 people try in the first minute.`, a: `Go back to Size. The estimate said about 10 bookings a day per hotel, so fights were rare. Now about 800 people a second fight over a few hundred rows, row locks make them wait in line, and most hear "sold out" after waiting. The pick "holds in the booking database" stays, but a fast filter appears in front of it, as that decision's flip described: a counter per hotel and night in memory turns away requests that cannot succeed, and only a limited number reach the database. A waiting room lets people in at a steady pace. Holds get shorter, perhaps 5 minutes, and the search index must update faster. The database still decides.` },
    { q: `Now guests pay at the hotel on arrival, not online when they book.`, a: `Go back to Contract. The flow loses its slow middle step. With no payment to wait for, a booking goes straight to CONFIRMED in the same short transaction, and the 10 minute hold disappears for these rates. The risk moves to guests who never arrive. People who pay nothing book three hotels and keep one, or simply do not come. So two parts grow. The hotel may ask for a card as a guarantee, checked with a small authorisation but not charged, plus a cancellation deadline. And overbooking, already a setting per night, matters more because no-shows rise. The locking, the inventory rows and the search index stay.` }
  ],
  pitch: `The important decision is that we sell room types per night, not numbered rooms. So the inventory table has one row per room type and night, with the total and the number taken. When a guest books, one short transaction locks the rows for all nights in date order, checks that each has space, adds one, and writes a booking with the status HELD and a 10-minute expiry. Payment happens after that, with no lock held, and then HELD becomes CONFIRMED. A sweeper releases expired holds, and both sides change the status only from HELD, so just one can win. Overbooking is a number the hotel sets. Contention is low, about 10 bookings a day per hotel, so plain row locks are fine. Search is 200 times busier, so it reads an index that may be a minute old, and the hold does the real check.`,
  asks: [
    { q: `Why not use optimistic locking here? Many articles do.`, a: `It would work well too, because conflicts are rare. I prefer row locks since a stay touches several rows and I avoid writing retry code. Also, a version check fails when any booking happened, even if nine rooms were left. I would switch if load tests showed requests waiting for locks.` },
    { q: `What if the booking database needs to be split?`, a: `I would shard by hotel id. All nights of a stay belong to one hotel, so the transaction stays on one machine. The question "show my bookings" then needs a second copy organised by guest. But the calendar is only about 18 GB, so I would not do this soon.` },
    { q: `How would you support one booking that covers two hotels?`, a: `That is a trip. With one database it is still one transaction. If the hotels were on different shards, I would hold the first, then hold the second, and release the first if the second fails. That is a small saga, and the expiring hold makes it safe, because a forgotten hold cleans itself up.` },
    { q: `What if the hotel also sells its rooms on other websites?`, a: `Then our count is no longer the truth. Either the hotel gives us our own share of rooms, or we ask the hotel's system at the moment of the hold and treat our number as a cache. The share is simpler and more reliable, but it can leave rooms unsold.` },
    { q: `How do you test that there is no double booking?`, a: `I set one free room, start 100 holds at the same time, and check that exactly one succeeds and that the count is right. I run that against a real database, not a mock. In production I run a nightly query that compares <code>taken</code> with the bookings for each night.` },
    { q: `Can somebody hold all the rooms and never pay?`, a: `Yes, it is a cheap attack. I limit open holds per account and per network address, and I keep the hold short. For busy dates we could ask for card details before the hold. Scripts are easy to spot, because they create holds and never pay. See [[rate-limiting]].` }
  ],
  quiz: [
    { q: `Two transactions at the default isolation level both read "taken = 9", and both write 10. What was missing?`, o: ['A commit at the end', 'A lock or a condition checked at the time of writing', 'An index on the date', 'A faster database'], a: 1, why: `A transaction groups your writes. It does not stop another transaction from reading the same old value before you write.` },
    { q: `A guest stays from 14 May to 17 May. Which rows do we lock?`, o: ['14, 15, 16 and 17 May', 'Only 14 May', '14, 15 and 16 May', '15, 16 and 17 May'], a: 2, why: `The guest leaves on the morning of the 17th, so that night can be sold to someone else.` },
    { q: `Why lock the nights in date order?`, o: ['So that two requests never wait for each other', 'Because the index needs it', 'To make the earliest night cheaper', 'To help the sweeper'], a: 0, why: `If everybody takes locks in the same order, no circle of waiting can form. That is how deadlocks are avoided.` },
    { q: `The sweeper and a payment reach the same hold in the same moment. What decides?`, o: ['The one with the later timestamp', 'The payment always wins', 'The load balancer', 'The first one to change the status from HELD'], a: 3, why: `Both use "change only if the status is HELD". The database lets exactly one of them change the row.` },
    { q: `Why count rooms per type, and not give out room numbers when booking?`, o: ['Guests do not like numbers', 'It avoids gaps that would make us refuse stays we could accept', 'Room numbers are private', 'It is required for payment'], a: 1, why: `With fixed numbers, free nights are scattered over different rooms. Counting lets the desk arrange the rooms later.` },
    { q: `Search shows a room that was sold 20 seconds ago. Is this a bug?`, o: ['Yes, search must lock the rows', 'Yes, the cache must be removed', 'No, the hold makes the exact check', 'No, because the room will be overbooked'], a: 2, why: `Search was allowed to be a minute old. The exact check happens once, when the guest asks for the hold.` }
  ],
  recap: [`Ask what people actually buy. It decides what one row means.`, `Read, decide, write is a race. Lock first, or check again while writing.`, `Pessimistic locking waits and optimistic locking retries. With rare conflicts, choose the one that is simpler to read.`, `Replace long locks with a saved status and an expiry time.`, `When two processes may finish the same thing, let both change it only from the expected state.`, `Take locks in one fixed order to avoid deadlocks.`, `Let searches be slightly old, and be exact at the moment of commitment.`],
  sources: [
    { t: 'ByteByteGo: Hotel reservation system', u: 'https://bytebytego.com/courses/system-design-interview/hotel-reservation-system' },
    { t: 'DEV Community: Hotel booking schema design comparison', u: 'https://dev.to/sumedhbala/hotel-booking-schema-design-comparison-g3h' },
    { t: 'PostgreSQL documentation: Explicit locking', u: 'https://www.postgresql.org/docs/current/explicit-locking.html' },
    { t: 'PostgreSQL documentation: Range types and exclusion constraints', u: 'https://www.postgresql.org/docs/current/rangetypes.html' },
    { t: 'SiteMinder: Hotel overbooking, pros and cons', u: 'https://www.siteminder.com/r/hotel-overbookings-pros-and-cons-strategy/' }
  ]
});
