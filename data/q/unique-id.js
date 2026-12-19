SD.q({
  id: 'unique-id',
  story: `A company prints raffle tickets in many towns at once. If every town starts at number 1, there are many winners with ticket 57. One way out is to phone the head office before printing each ticket. It works, but it is slow, and nobody can print when the phone is broken. A better way is to give every town its own letter and let it count alone: A-57 and B-57 are different tickets, and nobody had to call. Every design on this page is a version of that second idea.`,
  core: `One database can number its own rows with no effort. The problem starts when <b>many machines create rows at the same moment and no one wants to ask a central counter each time</b>. They must never pick the same number, although they do not talk to each other. The common solutions use the time, and clocks on real computers are not as trustworthy as they look.`,
  clarify: [
    { q: `Do we really have more than one place that creates ids?`, a: `Yes. Orders are written to several databases, and about 100 service copies create them.`, why: `If one database does all the writing, stop here and use its built-in counter. It is the best answer for most applications, and saying so is a good start.` },
    { q: `How many ids per second, at the busiest moment?`, a: `100,000 for the whole system.`, why: `That is only 1,000 per machine. It tells us that each machine can easily do this alone, and that a central counter would be the busiest part of the company.` },
    { q: `Must the ids fit in 64 bits?`, a: `Yes. Our tables and services already use 64-bit numbers.`, why: `This is the question that decides the design. With 128 bits you can use a [[indexing|index-friendly]] UUIDv7 and need no machine numbers at all.` },
    { q: `Should newer ids be larger than older ones?`, a: `Roughly, to the nearest few milliseconds.`, why: `"Roughly" is cheap, because we can put the time in front. "Exactly, across all machines" needs one place that decides the order, which is the central counter we are trying to avoid.` },
    { q: `Are gaps allowed?`, a: `Yes.`, why: `A crash may waste a few numbers. Rules such as "invoice numbers must have no gaps" are a different problem. They need a counter inside a database [[transactions|transaction]].` },
    { q: `Will people see these ids in web addresses?`, a: `Sometimes.`, why: `An id that contains the time tells everyone when the row was made. Ids that count up tell a competitor how many orders you get. An id must also never be the only thing that protects a page.` }
  ],
  fr: [`Any service copy can create a new id by itself.`, `No two ids are ever the same, in the whole company and for all time.`, `Ids are 64-bit whole numbers.`, `Sorting by id gives roughly the order of creation.`],
  out: [`Numbers without gaps, such as invoice numbers`, `Short codes for people to type (see [[q:url-shortener|URL shortener]])`, `Secret tokens such as password reset links`],
  nfr: [
    { k: 'Uniqueness', v: 'No repeats, ever', why: 'Two orders with one id means one customer sees the order of another. There is no acceptable number of these.' },
    { k: 'Speed', v: 'Under 1 microsecond normally, no network call', why: 'An id is needed at the start of nearly every write. Anything slow here slows everything.' },
    { k: 'Availability', v: 'Creating ids works as long as the machine itself works', why: 'If ids come from one shared service, then an outage of that service stops every write in the company.' },
    { k: 'Order', v: 'Correct to about 10 ms between machines', why: 'Good enough to show "newest first". Clocks on well-kept servers usually differ by a few milliseconds.' },
    { k: 'Lifetime', v: 'At least 50 years before we run out', why: 'Changing the id type of every table later is one of the most painful projects there is.' }
  ],
  est: {
    inputs: [
      { k: 'rate', l: 'Ids per second at the busiest moment', v: 1e5, min: 100, max: 1e9 },
      { k: 'm', l: 'Machines that create ids', v: 100, min: 1, max: 5000 },
      { k: 't', l: 'Bits for the time, in milliseconds', v: 41, min: 35, max: 45, u: 'bits' },
      { k: 'w', l: 'Bits for the machine number', v: 10, min: 4, max: 16, u: 'bits' },
      { k: 's', l: 'Bits for the counter inside one millisecond', v: 12, min: 4, max: 20, u: 'bits' },
      { k: 'rows', l: 'Rows stored, for comparing sizes', v: 1e10, min: 1e6, max: 1e12 }
    ],
    rows: [
      { l: 'Bits used, must not be more than 64', f: v => 1 + Math.round(v.t) + Math.round(v.w) + Math.round(v.s), u: 'bits', n: 'The extra 1 is the sign bit. We leave it at 0 so that ids are never negative.' },
      { l: 'Years until the time part is full', f: v => Math.pow(2, Math.round(v.t)) / 1000 / 86400 / 365.25, u: 'years', n: 'Each bit you add doubles this. Count from your own start date and not from 1970, or you throw away more than 55 years.' },
      { l: 'Most machines we can have', f: v => Math.pow(2, Math.round(v.w)), u: 'machines', n: 'Must be larger than the number of machines above, with room for growth.' },
      { l: 'Ids per second one machine can make', f: v => Math.pow(2, Math.round(v.s)) * 1000, n: 'The counter starts again every millisecond.' },
      { l: 'Ids per second one machine needs', f: v => v.rate / v.m, n: 'Compare with the line above. There should be a wide gap, because traffic comes in bursts.' },
      { l: 'Extra space if ids had 128 bits', f: v => v.rows * 8 * 3, u: 'B', n: '8 more bytes per row, in the table and in about two indexes that also hold the id.' }
    ],
    so: `The default split is 1 + 41 + 10 + 12 = 64 bits. It lasts about 69.7 years, allows 1,024 machines, and lets each one make about 4 million ids a second. We need 1,000 a second from each. <b>There is room everywhere, so the limits are not the risk. The clock is.</b> Try moving one bit from the counter to the machine number and watch what you win and lose.`
  },
  api: [
    { sig: `new Snowflake(int machineId)     // 0 to 1023`, d: `Created once when the service starts. It refuses a number outside the range. Two objects with the same machine number in one program would create the same ids, so there must be only one.` },
    { sig: `long next()`, d: `Returns a new id. No network. It may wait for a moment if the clock went back a little or if this millisecond is used up. It throws an exception if the clock went back a lot.` },
    { sig: `Instant timeOf(long id)`, d: `Reads the time back out of an id. This is very handy when you look at logs: the id itself tells you when the row was made.` },
    { sig: `{ "orderId": "130023424000028673" }`, d: `How an id looks in JSON. It is sent <b>as text</b>, because JavaScript cannot hold every 64-bit number exactly. Above about 9 quadrillion (2<sup>53</sup>) it rounds, and the last digits change without any error.` }
  ],
  data: [
    { t: 'the 64 bits', store: 'One long integer', cols: [['1 bit', 'always 0', 'Keeps the number positive'], ['41 bits', 'milliseconds since 1 January 2026', 'In front, so sorting by id sorts by time'], ['10 bits', 'machine number', 'Makes machines independent of each other'], ['12 bits', 'counter', '0 to 4,095, for ids made in the same millisecond']], why: `This is the Snowflake layout, made public by Twitter in 2010. Nothing in it is random. An id is unique because at one moment, one machine, with one counter value, makes exactly one.` },
    { t: 'machine_leases', store: 'A small shared store such as etcd, or a database table', cols: [['machine_id', 'integer 0-1023, primary key'], ['held_by', 'text', 'Which process uses it now'], ['valid_until', 'timestamp', 'Must be renewed every few seconds'], ['last_time_used', 'bigint', 'The next owner must wait until its clock is past this']], why: `It guarantees that no two running programs have the same machine number. It is used when a program starts and in the background, and never for a single id.` }
  ],
  evolve: [
    { n: 'Let the database count', how: `Declare the column as an automatic number, called auto-increment or identity. The database gives 1, 2, 3. It is short, sorted and never wrong. With one database, <b>this is the right answer and you can stop reading</b>.`, breaks: `You split the orders over four databases. Each of them counts from 1, so order 57 exists four times. A program also cannot know the id before the insert is done.` },
    { n: 'One server that hands out numbers', how: `A separate small database does nothing but count. It is called a ticket server. Everyone asks it for the next number. Flickr ran two of them, one giving odd numbers and one giving even numbers, so that one could fail.`, breaks: `Each write now needs an extra network call, and the whole company depends on these two machines. Asking for 1,000 numbers at a time helps a lot. The numbers are then no longer in order of time.` },
    { n: 'Let everyone roll dice: UUIDv4', how: `A UUID of version 4 is a 128-bit value with 122 random bits. No machine has to know about any other. You could make a billion a second for 86 years before a single repeat becomes likely.`, breaks: `The new ids land at random places in the [[indexing|index]]. With billions of rows, nearly every insert must first read a different page from disk, so inserts become slow. And "newest first" needs another column.` },
    { n: 'Put the time in front', how: `Now new ids are close to each other, so the index grows at one end and the busy part stays in memory. <b>UUIDv7</b> does this in 128 bits: the time, then random bits. <b>Snowflake</b> does it in 64 bits: the time, a machine number and a counter. We need 64 bits, so we take Snowflake.`, breaks: `Both trust the clock. If a clock jumps back by one second, Snowflake may create the same ids again. And if two machines have the same number by mistake, they collide at once. These two cases need real care.` }
  ],
  diagram: {
    nodes: [
      { id: 'user', l: 'Customer', kind: 'client', c: 0, r: 0, d: `Places an order and gets an order number back.`, x: `Nothing happens to the system.` },
      { id: 'lb', l: 'Load balancer', kind: 'lb', c: 0, r: 1.5, d: `Sends each order to any copy of the service. It does not matter which one, because each copy can create ids by itself.`, x: `No orders arrive. Use a managed one that runs on several machines.` },
      { id: 'a', l: 'Order service\nmachine 7', kind: 'service', c: 2, r: 0, d: `Contains the id generator as a small piece of code inside the program. Creating an id is a function call and not a network call.`, x: `Other copies go on. The numbers it did not use are lost, and that is fine.` },
      { id: 'b', l: 'Order service\nmachine 8', kind: 'service', c: 2, r: 3, d: `The same code with another machine number. At the same millisecond it creates different ids, because 10 of the bits differ.`, x: `Same as machine 7. Its number may be given to a new copy only after its lease has ended.` },
      { id: 'lease', l: 'Machine number\nleases', kind: 'db', c: 1.5, r: 1.5, d: `Gives each starting copy a number between 0 and 1,023 that nobody else has, and takes it back when the copy stops renewing it.`, x: `Running copies can continue until their lease ends, so make leases long, such as an hour. New copies cannot start.` },
      { id: 'ntp', l: 'Time servers\n(NTP)', kind: 'external', c: 2.4, r: 1.5, d: `NTP is the service that keeps computer clocks right. Every machine compares its clock with it all the time.`, x: `Clocks drift slowly apart, by some milliseconds an hour. Ids stay unique, and the order between machines gets worse.` },
      { id: 's1', l: 'Orders\ndatabase 1', kind: 'db', c: 4, r: 0, d: `Holds half of the orders. The id is the primary key, so a duplicate inside this database is refused.`, x: `Its orders cannot be saved until a standby takes over. Creating ids is not affected.` },
      { id: 's2', l: 'Orders\ndatabase 2', kind: 'db', c: 4, r: 3, d: `Holds the other half. It cannot see the ids in database 1, so it could not notice a duplicate there. That is why the generator itself must be right.`, x: `Its orders wait for a standby, as with database 1.` }
    ],
    edges: [['user', 'lb', 'place order'], ['lb', 'a'], ['lb', 'b'], ['a', 'lease', 'get a number', 1], ['b', 'lease', 'get a number', 1], ['a', 'ntp', 'sync clock', 1], ['b', 'ntp', 'sync clock', 1], ['a', 's1', 'insert'], ['a', 's2'], ['b', 's1'],
 ['b', 's2', 'insert']],
    flows: [
      { n: 'A service copy starts', steps: [['a', 'lease', 'The new copy asks for a free machine number and gets 7, valid for one hour.'], ['a', 'ntp', 'It checks that its clock is close to the time servers.'], ['a', 'lease', 'It reads when number 7 was last used, and waits until its own clock is later than that. Only then does it accept orders.']] },
      { n: 'Place an order', steps: [['user', 'lb', 'The customer sends an order.'], ['lb', 'a', 'Machine 7 gets it.'], ['a', 's2', 'It builds the id in its own memory: the time, 7, counter 0. Then it inserts the order. Nobody was asked for a number.'], ['user', 'lb', 'The customer gets the order number, written as text.']] },
      { n: 'Two orders in the same millisecond', steps: [['lb', 'a', 'One order reaches machine 7.'], ['lb', 'b', 'Another reaches machine 8 at exactly the same millisecond.'], ['a', 's1', 'Its id has the same time part, machine 7 and counter 0.'], ['b', 's1', 'Its id has the same time part, machine 8 and counter 0. The ids differ, although the machines never spoke.']] }
    ]
  },
  deep: [
    { t: 'The generator, line by line', h: `<p>The code has one job: never return the same combination of time, machine and counter twice.</p><p>It remembers the last millisecond in which it made an id. There are three cases. If the time moved on, the counter starts at 0. If it is still the same millisecond, the counter goes up by one. If the counter has used all 4,096 values, it waits for the next millisecond, which is less than 1 ms away.</p><p>At the end, the three parts are put side by side. <code>&lt;&lt; 22</code> means "move the bits 22 places to the left", which leaves room for the machine number (10 bits) and the counter (12 bits).</p><p>The method is <code>synchronized</code>, so only one thread is inside at a time. Without this, two threads could read the same counter value and return the same id.</p><p>Choose your own start date. The 41 bits count milliseconds from there. Once the first id is stored, this date can never change, or old and new ids would overlap.</p>`, code: `public final class Snowflake {
  private static final long EPOCH = 1767225600000L;   // 2026-01-01 00:00 UTC. Never change it.
  private static final long MAX_SEQ = 4095;           // 12 bits
  private final long machine;                         // 10 bits
  private long last = -1, seq = 0;

  public Snowflake(int machineId) {
    if (machineId < 0 || machineId > 1023) throw new IllegalArgumentException("machineId");
    this.machine = machineId;
  }

  public synchronized long next() {
    long now = System.currentTimeMillis();
    if (now < last) {                                 // the clock went back
      if (last - now > 10) throw new IllegalStateException("clock went back " + (last - now) + " ms");
      now = waitUntil(last);                          // a small step: wait it out
    }
    if (now == last) {
      seq = (seq + 1) & MAX_SEQ;
      if (seq == 0) now = waitUntil(last + 1);        // 4096 used up, take the next ms
    } else {
      seq = 0;
    }
    last = now;
    return ((now - EPOCH) << 22) | (machine << 12) | seq;
  }

  private static long waitUntil(long target) {
    long t;
    while ((t = System.currentTimeMillis()) < target) Thread.onSpinWait();
    return t;
  }
}` },
    { t: 'When the clock goes backwards', h: `<p>A clock in a computer runs a little fast or slow. NTP corrects it. Usually it does this gently, by making the clock run slightly slower. But after a long break, or when a virtual machine was paused, it may set the clock back in one jump.</p><p>Say the clock shows 12:00:05.000 and machine 7 has just made ids. The clock jumps back to 12:00:04.000. For the next second, the generator would produce times it has already used, with the same machine number and counters starting at 0. These are <b>the same ids again</b>.</p><p>The code handles this in two ways:</p><ul><li><b>A few milliseconds back:</b> wait until the clock has caught up. Nobody notices.</li><li><b>More than that:</b> refuse, raise an alarm, and let the load balancer take this machine out. Failing is the right choice. A short outage of one machine in a hundred is far better than two orders with one id.</li></ul><p>One hole is left. The variable <code>last</code> lives in memory. If the program restarts and the clock went back in between, the new program knows nothing. So each copy saves a time slightly ahead of now to the lease store every few seconds, and a new owner of the number must wait until its clock has passed it.</p><p>UUIDv7 has the same weakness for <em>order</em>, but not for uniqueness, because its random bits still differ. See [[clocks]].</p>` },
    { t: 'Who gives out the machine numbers?', h: `<p>The whole design depends on one promise: no two running programs share a machine number. If this breaks, duplicates appear within minutes, and nothing in the code notices.</p><p>Three ways to keep the promise:</p><ul><li><b>Write it in the configuration.</b> Fine for five servers. One day somebody copies a config file, and two machines are number 7.</li><li><b>Let the platform number them.</b> Kubernetes, a system that runs programs on many machines, can give copies stable names such as <code>orders-0</code> and <code>orders-1</code>. Use the last part. Take care when two clusters or two services share the same id space.</li><li><b>Lease it.</b> At the start, a copy takes a free number from a shared store and renews it in the background. If it stops renewing, the number becomes free later.</li></ul><p>With leases, one danger remains. A program can freeze for two minutes, lose its lease, wake up, and go on creating ids while a new program already uses the number. So the generator must check, on every call, that its own lease is still valid on its own clock, with some safety margin, and stop if it is not. This is the same problem as with any [[distributed-locks|distributed lock]].</p>` },
    { t: 'UUIDv4, UUIDv7 and Snowflake side by side', h: `<table><thead><tr><th></th><th>UUIDv4</th><th>UUIDv7</th><th>Snowflake</th></tr></thead><tbody><tr><td>Size</td><td>16 bytes</td><td>16 bytes</td><td>8 bytes</td></tr><tr><td>Contents</td><td>122 random bits</td><td>48 bits of time, 74 mostly random</td><td>41 time, 10 machine, 12 counter</td></tr><tr><td>Sorted by time</td><td>No</td><td>Yes, to the millisecond</td><td>Yes, to the millisecond</td></tr><tr><td>Needs a machine number</td><td>No</td><td>No</td><td>Yes</td></tr><tr><td>Clock goes back</td><td>No effect</td><td>Order suffers</td><td>Duplicates, unless handled</td></tr></tbody></table><p>UUIDv7 was made an official standard in 2024, in RFC 9562. It gives you most of the benefits of Snowflake and none of the work with machine numbers. PostgreSQL can create them by itself since version 18. For a new system that can accept 16 bytes, it is the sensible default.</p><p>Why does sorting matter so much? A database index is a sorted tree stored in pages. If new ids are always near the end, the last pages stay in memory and inserts are quick. If they are random, each insert touches a random page, and once the index is larger than memory, each insert waits for the disk.</p><p>Store a UUID in a real <code>uuid</code> column of 16 bytes. As text it needs 36.</p>` },
    { t: 'What an id gives away, and how it surprises you later', h: `<p><b>Ids talk.</b> With numbers that count up, a competitor orders on Monday and on Tuesday, subtracts the two numbers, and knows how many orders you had. Snowflake and UUIDv7 hide the count, but they show the time of creation to the millisecond. For a user account this may be private. The usual answer is a second, random id for the outside world.</p><p><b>Ids are not secrets.</b> Never let "they know the id" mean "they may see it". Check the owner on every request. The standard for UUIDs says the same: do not assume they are hard to guess.</p><p><b>Low bits are not random.</b> When traffic is low, almost every Snowflake id has counter 0, so the last 12 bits are all zero. If you choose the database with <code>id % 4</code>, everything goes to database 0. Hash the id first, then take the remainder. See [[sharding]].</p><p><b>Order is approximate.</b> Two machines with clocks 5 ms apart can create ids in the "wrong" order. Never use ids to decide which of two changes was the last one.</p>` }
  ],
  decisions: [
    { q: `Which kind of id?`, options: [{ n: 'Auto-increment', good: 'Nothing to build. Short and sorted.', bad: 'Only unique inside one database.' }, { n: 'UUIDv7', good: 'Any program can create one. No coordination.', bad: '16 bytes, in every table and every index.' }, { n: 'Snowflake', good: '8 bytes, sorted, made without a network call.', bad: 'You must manage machine numbers and clocks.' }], pick: 2, why: `We have several databases, and everything already uses 64-bit numbers.`, flip: `Without the 64-bit rule, take UUIDv7. With a single database, take auto-increment. Snowflake is the one you choose when the first two do not fit.` },
    { q: `Is it a library or a separate service?`, options: [{ n: 'A library inside each service', good: 'No network call. Nothing shared can fail.', bad: 'Every running copy needs its own machine number.' }, { n: 'A small id service', good: 'Few machine numbers. Works for any programming language.', bad: 'One more call per write, and everyone depends on it.' }], pick: 0, why: `We have 100 copies, and 1,024 numbers are enough. An id that needs no network is an id that cannot be unavailable.`, flip: `With thousands of short-lived copies, such as cloud functions, numbers run out. Then run a few id servers that hand out ids in batches.` },
    { q: `What if the clock goes back by a second?`, options: [{ n: 'Wait', good: 'No error, only a delay.', bad: 'All requests on this machine hang for a second, or for an hour.' }, { n: 'Refuse and alarm', good: 'Never a duplicate. The load balancer moves the traffic.', bad: 'One machine is lost until its clock is right.' }, { n: 'Continue from the last time', good: 'No break in service.', bad: 'The ids run ahead of the real time, and a restart forgets it.' }], pick: 1, why: `We wait for steps up to 10 ms and refuse beyond that. With 100 copies, losing one for a moment costs nothing.`, flip: `With a single copy there is nobody to take over. Then continuing from the last time, and saving it to disk, can be the better choice.` }
  ],
  failures: [
    { if: `A virtual machine is paused for 40 seconds and then continues.`, then: `When it wakes, the clock is corrected forward, which is harmless: there is just a gap. But its lease may have ended while it slept, so the generator checks the lease before it returns an id. This is also why leases are long and have a margin.` },
    { if: `Two machines get the same number because a config file was copied.`, then: `Duplicates appear as soon as both make an id in the same millisecond. Inside one database the primary key refuses the second insert. Between two databases nobody notices. Take numbers from leases, and write the machine number to the log at start.` },
    { if: `The lease store is down for 20 minutes.`, then: `Running copies go on, because their leases last an hour. New copies cannot start, so do not release a new version now. Alert on failed renewals long before the hour is over.` },
    { if: `A burst needs more than 4,096 ids in one millisecond on one machine.`, then: `The generator waits for the next millisecond. The caller is at most 1 ms late. The ids stay correct.` },
    { if: `The website shows order 130023424000028673 as 130023424000028670.`, then: `JavaScript rounded the number. With our layout, ids pass 2<sup>53</sup> only 25 days after the start date, so it appears about a month after the launch. Send ids as text in JSON from the first day.` }
  ],
  mistakes: [
    { m: `Starting with Snowflake for an app with one database.`, fix: `Use the built-in counter. Say which event would change your mind: the first time two databases must share an id space.` },
    { m: `Using the time alone as an id.`, fix: `Two requests in one millisecond are normal, not rare. The time needs a machine number and a counter beside it.` },
    { m: `"Select the biggest id, add one, insert."`, fix: `Two programs read the same maximum and insert the same id. Let the database count, or use a design that never shares.` },
    { m: `Trusting that clocks only go forward.`, fix: `Remember the last time you used, compare on each call, and decide what to do when it went back.` },
    { m: `Storing a UUID as 36 characters of text.`, fix: `Use the <code>uuid</code> type with 16 bytes. The text form more than doubles the size of each index.` },
    { m: `Thinking a long id protects a page.`, fix: `Ids appear in logs, in emails and in screenshots. Check who is asking, each time.` }
  ],
  lld: {
    zoom: `This page is already about code, and the first deep dive shows the bit arithmetic. What it leaves out is the part that makes those bits safe: the <b>generator inside each Order service copy</b> working together with its machine-number lease. Who owns number 7 right now, when must the generator stop, and how does a new owner know which times the old one already used? The lease store (etcd or a table) and the NTP servers stay outside. The order code only sees one method: <code>long next()</code>.`,
    flow: [
      `When the service starts, it calls <code>LeaseKeeper.start()</code>. The keeper asks <code>LeaseStore.acquire</code> for a free number and gets a <code>MachineGrant</code>: number 7, and the last time the previous owner promised it might have used.`,
      `The keeper waits until its own clock is past that time, writes a new promise ("I may use times up to now + 5 seconds") with <code>LeaseStore.renew</code>, and publishes a <code>Lease</code> record. Only now does the service accept orders.`,
      `Every 2 seconds a scheduler calls <code>LeaseKeeper.renewOnce()</code>, which extends the lease by an hour and moves the promise forward.`,
      `An order thread calls <code>IdGenerator.next()</code>. <code>SnowflakeGenerator</code> reads the current <code>Lease</code> once and checks <code>lease.allows(now)</code>. A program that froze for an hour fails here, before it can reuse a number someone else now owns.`,
      `It then applies the clock rules from the deep dive (wait for a small step back, refuse a large one), picks the counter, and joins time, <code>lease.machineId()</code> and counter into one <code>long</code>.`,
      `If it refuses, it throws <code>IdUnavailableException</code>. The order fails with a 503, the health check fails, and the load balancer moves traffic to another copy.`
    ],
    classes: [
      { n: 'IdGenerator', kind: 'interface', role: `All that order code depends on. It can be swapped for a UUIDv7 generator, or a fake in tests.`, does: ['long next()'] },
      { n: 'SnowflakeGenerator', kind: 'class', is: 'IdGenerator', role: `Builds ids from time, machine number and counter. Owns the "last millisecond" and counter state, and refuses when the clock or the lease cannot be trusted.`, has: ['LeaseKeeper leases', 'InstantSource clock', 'long last', 'long seq'], does: ['synchronized long next()', 'static Instant timeOf(long id)'] },
      { n: 'Lease', kind: 'record', role: `An immutable picture of "I own number 7 until this local time". Replaced as a whole on every renewal.`, has: ['int machineId', 'long validUntilMillis', 'long promisedUpToMillis'], does: ['boolean allows(long nowMillis)'] },
      { n: 'MachineGrant', kind: 'record', role: `The answer of the lease store at start-up: which number we got, and the latest time the previous owner said it might have used.`, has: ['int machineId', 'long lastTimeUsedMillis'] },
      { n: 'LeaseStore', kind: 'interface', role: `The <code>machine_leases</code> table. <code>renew</code> is one conditional update: it only succeeds while we are still the holder and the lease has not run out.`, does: ['MachineGrant acquire(String owner, Duration ttl)', 'boolean renew(int machineId, String owner, long lastTimeUsedMillis, Duration ttl)'] },
      { n: 'LeaseKeeper', kind: 'class', role: `Gets the number at start-up, keeps it alive in the background, and publishes the current <code>Lease</code> for the generator to read.`, has: ['LeaseStore store', 'InstantSource clock', 'String owner', 'volatile Lease current'], does: ['void start()', 'void renewOnce()', 'Lease current()'] },
      { n: 'IdUnavailableException', kind: 'class', is: 'RuntimeException', role: `"I cannot promise a unique id right now." Unchecked, because callers cannot fix it; they fail the request and let another copy serve it.`, has: ['String message'] }
    ],
    patterns: [
      { p: '[[testable-code|Dependency injection]]', where: 'InstantSource and LeaseStore passed into the constructors', why: `Every interesting case is about time: a clock that goes back 3 ms, back 3 seconds, a pause of an hour. With an injected clock a test makes each one happen in a single line.` },
      { p: 'Immutable snapshot, swapped atomically', where: 'Lease inside LeaseKeeper', why: `The generator reads the lease on every call while the keeper replaces it every 2 seconds. Because a <code>Lease</code> never changes after it is built, one <code>volatile</code> read gives a consistent number and expiry time, with no lock between the two threads.` },
      { p: 'Fail fast', where: 'SnowflakeGenerator.next() throwing IdUnavailableException', why: `The decision "refuse and alarm" from the page becomes one exception. The code never tries to be clever with a doubtful clock, because a short outage on one copy is cheaper than one duplicate order id. See [[error-handling]].` }
    ],
    code: { lang: 'Java 21', src: `public record Lease(int machineId, long validUntilMillis, long promisedUpToMillis) {
  public boolean allows(long nowMillis) { return nowMillis < validUntilMillis; }
}

public final class LeaseKeeper {
  private static final Duration TTL = Duration.ofHours(1);
  private static final long MARGIN_MS = 60_000;      // stop a minute before the store would free it
  private static final long AHEAD_MS = 5_000;        // promise: "I may use times up to now + 5 s"
  private static final long MAX_START_WAIT_MS = 10_000;
  private final LeaseStore store;
  private final InstantSource clock;
  private final String owner;                        // e.g. host name + process id
  private volatile Lease current;                    // null until start() has finished

  public LeaseKeeper(LeaseStore store, InstantSource clock, String owner) {
    this.store = store; this.clock = clock; this.owner = owner;
  }
  public Lease current() { return current; }

  public void start() throws InterruptedException {
    MachineGrant g = store.acquire(owner, TTL);
    long waitMs = g.lastTimeUsedMillis() - clock.millis();
    if (waitMs > MAX_START_WAIT_MS) throw new IllegalStateException("clock is far behind the last owner");
    while (clock.millis() <= g.lastTimeUsedMillis()) Thread.sleep(1);  // never reuse its times
    publish(g.machineId());
    if (current == null) throw new IllegalStateException("lease lost during start");
  }

  public void renewOnce() {                          // a scheduler calls this every 2 seconds
    Lease l = current;
    if (l != null) publish(l.machineId());           // on failure the old lease stays until it runs out
  }

  private void publish(int machineId) {
    long sent = clock.millis();                      // measured BEFORE the call: conservative
    long promise = sent + AHEAD_MS;
    if (store.renew(machineId, owner, promise, TTL))
      current = new Lease(machineId, sent + TTL.toMillis() - MARGIN_MS, promise);
  }
}

public final class SnowflakeGenerator implements IdGenerator {
  static final long EPOCH = 1767225600000L;          // 2026-01-01 00:00 UTC. Never change it.
  private static final long MAX_SEQ = 4095;          // 12 bits
  private static final long MAX_BACK_MS = 10;
  private final LeaseKeeper leases;
  private final InstantSource clock;
  private long last = -1, seq = 0;                   // guarded by "this"

  public SnowflakeGenerator(LeaseKeeper leases, InstantSource clock) { this.leases = leases; this.clock = clock; }

  @Override public synchronized long next() {
    Lease lease = leases.current();                  // one volatile read: number and expiry together
    long now = clock.millis();
    if (lease == null || !lease.allows(now))         // e.g. the process was frozen for an hour
      throw new IdUnavailableException("no valid machine number");
    if (now < last) {
      if (last - now > MAX_BACK_MS) throw new IdUnavailableException("clock went back " + (last - now) + " ms");
      now = waitUntil(last);                         // a small step back: wait it out
    }
    if (now == last) {
      seq = (seq + 1) & MAX_SEQ;
      if (seq == 0) now = waitUntil(last + 1);       // 4,096 used in this ms: take the next one
    } else {
      seq = 0;
    }
    last = now;
    return ((now - EPOCH) << 22) | ((long) lease.machineId() << 12) | seq;
  }

  public static Instant timeOf(long id) { return Instant.ofEpochMilli((id >>> 22) + EPOCH); }

  private long waitUntil(long target) {
    long t;
    while ((t = clock.millis()) < target) Thread.onSpinWait();
    return t;
  }
}` },
    conc: `<p>Request threads all call one <code>SnowflakeGenerator</code>. Its state, <code>last</code> and <code>seq</code>, is guarded by <code>synchronized</code>, so two threads can never read the same counter value. The lock is held for well under a microsecond, so at 1,000 ids a second per machine nobody waits.</p><p>The keeper's scheduler thread and the request threads share one thing: the current <code>Lease</code>. It is immutable and published through a <code>volatile</code> field, so a reader sees either the old lease or the new one, never a machine number from one and an expiry from the other.</p><p>Between machines, Java locks mean nothing. There the safety comes from the lease store: <code>renew</code> is a single conditional update (<code>WHERE machine_id = 7 AND held_by = me AND valid_until &gt; now()</code>), so only one holder can extend number 7, and the local expiry stops a minute early to absorb clock differences.</p>`,
    extend: `<p>Three regions, from the "asks" section, means splitting the 10 machine bits into 2 for the region and 8 for the machine. Only the lease store's range of numbers and one shift change; <code>next()</code> keeps its shape. The cloud-functions twist adds a second <code>IdGenerator</code>, a <code>BatchClientGenerator</code> that fetches 1,000 ids from an id server, and order code does not change. That is the Dependency Inversion idea from [[solid]]: order code depends on the interface, not on Snowflake.</p><p>A clean shutdown could also release the number early and record the last time used. We left it out: crashes must be safe anyway, and the one-hour wait only matters if numbers run short.</p><p>We did not make the bit layout configurable. Changing it after launch is dangerous, so a constant is the honest choice.</p>`,
    test: `<p>Use a fake clock: an <code>AtomicLong</code> wrapped as <code>InstantSource clock = () -&gt; Instant.ofEpochMilli(t.get())</code>, and a map as the lease store. One behaviour per test: two calls in the same millisecond differ only in the counter; the clock going back 3 ms makes <code>next()</code> wait (move the fake clock forward from another thread); back 3 seconds throws; a lease whose time has passed throws; a failed renewal keeps the old lease; <code>start()</code> waits until the clock is past the previous owner's promise; <code>timeOf</code> returns the time the id was made.</p><p>Concurrency test: 16 threads make 1 million ids with the real clock, and a set must end with 1 million entries. Integration test: two keepers against a real etcd or PostgreSQL never hold the same number at once.</p>`
  },
  twists: [
    { q: `Now ids are created by thousands of short-lived cloud functions, not 100 long-running copies.`, a: `Go back to <b>Go deep</b>, to "Who gives out the machine numbers?". Each function lives for seconds, and there are far more of them than 1,024 numbers. A lease per function would mean a network call before the first id, and the numbers would run out. This is the flip of "Is it a library or a separate service?". Run a few small id servers, each with its own lasting machine number. A function asks one for a batch of, say, 1,000 ids and uses them from memory. Ids stay 64 bits and roughly time ordered. A new dependency appears, so run at least three id servers. The bit layout and the clock rules stay the same.` },
    { q: `Now invoice numbers must count up with no gaps, as the tax law in some countries requires.`, a: `Go back to <b>Ask</b>, where we said "gaps are allowed". Snowflake leaves gaps by design, so it cannot be used for invoice numbers. Keep it for order ids, and add a second number only for invoices. That number comes from a counter row inside the database, updated in the same [[transactions|transaction]] that creates the invoice. If the transaction fails, the counter goes back with it, so no gap appears. Invoices are far fewer than orders, so one row per country and year is enough. The price is that the counter row becomes a queue: invoices for one country are created one after another. Machine leases and the clock rules stay the same for every other id.` },
    { q: `Now ids appear in public web addresses and must not reveal when a row was made or how many orders we get.`, a: `Go back to <b>Contract</b>. A Snowflake id carries the time in its front bits, so anyone can read when an order was placed and estimate our volume. Keep the Snowflake id inside the system, because sorted ids keep the indexes fast. For the outside world, show a different value. Either encrypt the 64-bit id with a secret key into another 64-bit number, which can be turned back without a lookup, or store a random public id in its own column with a unique index. The API accepts only the public form. Never let the public id be the only protection: the order still checks who is asking. The generator itself stays the same.` }
  ],
  pitch: `If one database does all the writes, I use its auto-increment column and I am done. Here we have several databases and 100 service copies, so they must create ids without asking anyone. We need 64 bits and rough time order, so I choose the Snowflake layout: 41 bits of milliseconds from our own start date, 10 bits for the machine, 12 bits for a counter. That lasts about 70 years and gives each machine 4 million ids a second, far more than we need. It is a small library, so there is no network call. The two risks are clocks and machine numbers. If the clock goes back a little, I wait. If it goes back a lot, that machine refuses and raises an alarm. Machine numbers come from a lease, so no two copies share one. If 128 bits were allowed, I would take UUIDv7 and avoid all of this.`,
  asks: [
    { q: `Why not simply use UUIDs everywhere?`, a: `For many teams that is the right choice, and I would take version 7. Version 4 makes inserts slow in big tables, because the ids are random. Here the tables already use 64-bit columns, and changing all of them costs more than building this.` },
    { q: `Are the ids strictly increasing?`, a: `On one machine, yes. Between machines, only roughly, because clocks differ by some milliseconds. If someone needs a strict order, one place has to decide it, and I would rather ask why they need it.` },
    { q: `What happens after 69 years?`, a: `The time part is full and the next id would become negative, because it runs into the sign bit. I would write the date down in the documentation. Realistically the system will be replaced before that, but the date should not be a surprise.` },
    { q: `How would you run this in three regions?`, a: `I would split the machine number: 2 bits for the region and 8 bits for the machine inside it. Each region then has its own lease store and 256 numbers, and no region waits for another one.` },
    { q: `How do you find out that duplicates happen?`, a: `The primary key catches them inside one database, and I alert on that error because it should never occur. Between databases, a daily job can look for ids that appear twice. I also alert on clock jumps and on failed lease renewals.` },
    { q: `Could you change the number of bits later?`, a: `Only with care. Old and new ids must not overlap. The safe way is to keep the time in the front bits and use numbers for the machine part that the old layout never used. It is much easier to think for an hour now.` }
  ],
  quiz: [
    { q: `A small shop has one PostgreSQL database. Which ids do you recommend?`, o: ['Snowflake with leases', 'Auto-increment', 'A ticket server', 'The time in milliseconds'], a: 1, why: `One database means one counter, and it already exists. The other designs solve a problem this shop does not have.` },
    { q: `Why does UUIDv4 slow down inserts in a very large table?`, o: ['Random numbers take long to create', 'It can collide, so the database must check twice', 'It cannot be a primary key', 'New ids land at random places in the index, so many pages must be read'], a: 3, why: `Time-ordered ids all go near the end of the index, and that part is already in memory.` },
    { q: `The clock of a Snowflake machine jumps back by 3 seconds. What should the generator do?`, o: ['Refuse to create ids and raise an alarm', 'Ignore it, the counter protects us', 'Use a random machine number', 'Set the counter to 4,095'], a: 0, why: `Times that were already used would come again, with counters that start at 0. Stopping one machine is cheaper than duplicate ids.` },
    { q: `You choose the database with id % 4. Traffic is low, and almost all rows go to database 0. Why?`, o: ['The clock is wrong', 'Two machines share a number', 'The counter is usually 0, so the last bits of the ids are all zero', 'Snowflake ids are always odd'], a: 2, why: `The lowest 12 bits are the counter. Hash the id before you take the remainder.` },
    { q: `What do 10 bits for the machine number give you?`, o: ['10 machines', '1,024 machines', '4,096 machines', '1,024 ids per second'], a: 1, why: `2 to the power of 10 is 1,024. Each bit doubles the count and takes one bit away from the time or the counter.` }
  ],
  recap: [`If one place can count, let it count. Distributed ids are for when it cannot.`, `To avoid talking, give each machine its own part of the space in advance.`, `Put the time first when you want ids that sort and indexes that stay fast.`, `Clocks go backwards. Decide what your code does on that day.`, `Every "each machine has its own number" needs an answer to "who makes sure of that?".`, `When you must choose between a short outage and wrong data, choose the outage.`, `An id is a name. It is not a secret and not a permission.`],
  sources: [
    { t: 'RFC 9562: Universally Unique IDentifiers, including versions 4 and 7', u: 'https://www.rfc-editor.org/rfc/rfc9562.html' },
    { t: 'Twitter Engineering: Announcing Snowflake', u: 'https://blog.x.com/engineering/en_us/a/2010/announcing-snowflake' },
    { t: 'Flickr: Ticket servers, distributed unique primary keys on the cheap', u: 'https://code.flickr.net/2010/02/08/ticket-servers-distributed-unique-primary-keys-on-the-cheap/' },
    { t: 'PostgreSQL manual: UUID functions, with uuidv7', u: 'https://www.postgresql.org/docs/current/functions-uuid.html' }
  ]
});
