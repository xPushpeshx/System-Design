SD.q({
  id: 'parking-lot',
  story: `Think of a well-run car park with a person in a booth at each entrance. Each booth person does a small job: look at the car, check the board of free places, write a ticket, lift the barrier. At the exit, another person reads the ticket, works out the price from the price list on the wall, takes the money and lifts the barrier. Nobody does everything. When the price list changes, nobody has to learn a new job; you just hang a new list on the wall. Designing the parking lot in code means writing down those jobs as classes, and deciding <b>who is allowed to decide what</b>.`,
  core: `The objects are easy to name: vehicle, spot, level, ticket, gate. The hard parts are elsewhere. First, <b>giving each decision exactly one owner</b>, so a new price rule or a new vehicle type changes one class and not ten. Second, two entry gates work at the same time, so <b>"find a free spot and take it" must be one indivisible step</b>, or two cars get the last spot. Third, money: charge exactly once, in whole cents, even when a card reader times out.`,
  clarify: [
    { q: `Which vehicles, and which spot sizes?`, a: `Motorbikes, cars and vans. Spots are small, compact and large. A vehicle may use its own size or anything larger.`, why: `This gives one simple rule, "the spot is at least as big as the vehicle needs", and it must live in exactly one place. It also raises a policy question: should a car take a large spot when compact ones are free?` },
    { q: `How big is the lot?`, a: `3 levels with about 200 spots each, and a display board per level showing free spots by size.`, why: `600 spots is tiny for a computer, so speed is not the problem. Levels matter because the search goes level by level and each board needs its own counts.` },
    { q: `How many gates, and do they work at the same time?`, a: `2 entry and 2 exit gates, all working at once.`, why: `This is the sentence that creates the concurrency problem. With one gate, a simple check and take would be safe.` },
    { q: `Do we give each car a specific spot, or only let it in?`, a: `We assign a spot and print it on the ticket.`, why: `Assigning a spot means allocation must be exact. Many real garages only count cars per level; see [[q:smart-parking|smart parking]] for that version.` },
    { q: `What are the prices?`, a: `2.00 for the first hour, 1.50 for each started hour after it, at most 20.00 per day. Prices may differ on weekends and event nights.`, why: `"May differ" tells you the rule will change often. That is the signal to put pricing behind an interface so new rules are new classes.` },
    { q: `How do people pay, and what if they lose the ticket?`, a: `Card or cash at the exit. A lost ticket costs the daily maximum.`, why: `Payment becomes an interface with card and cash versions. A lost ticket is a separate, explicit path, not an error nobody planned for.` },
    { q: `Is this one program in memory, or a real system with a database?`, a: `One program for the interview; we discuss what changes for a real one.`, why: `It keeps the focus on classes. At the end we check which decisions survive when there are several computers and real sensors.` }
  ],
  fr: [`At an entry gate, assign a free spot that fits the vehicle and issue a ticket, or refuse when nothing fits.`, `Show free spots per level and size on each display board.`, `At an exit gate, calculate the fee from the ticket and the price rules.`, `Take payment by card or cash, free the spot and open the barrier.`, `Handle a lost ticket.`],
  out: [`Reservations made in advance (see [[q:smart-parking|smart parking]])`, `Spot sensors and number-plate cameras, except where we discuss them`, `Monthly passes and customer accounts`, `Electric charging`],
  nfr: [
    { k: 'No double booking', v: 'One spot never holds two tickets at once', why: 'This is a correctness rule. A driver sent to an occupied spot blocks the ramp and loses trust in the whole system.' },
    { k: 'Exact money', v: 'Prices in whole cents, each ticket charged at most once', why: 'Floating-point numbers cannot store 0.10 exactly. A retry after a timeout must not charge the card a second time.' },
    { k: 'Gate response', v: 'Under 1 second from button to barrier', why: 'A slow gate makes a queue on the street. The in-memory work is microseconds, so this budget is mostly for printers and card readers.' },
    { k: 'Easy to change', v: 'A new price rule or vehicle type touches one place', why: 'Prices change far more often than the building does. If a weekend rate means editing the gate code, every change risks breaking entry.' }
  ],
  noest: `<p>There is not much to estimate. 600 spots and perhaps 2,000 cars a day means a few gate events per minute. A single program handles thousands per second, so speed and storage do not shape the design.</p><p>Two other things do. <b>How many things happen at the same time</b>: four gates, so two requests for the last spot can arrive in the same millisecond. And <b>how often the rules change</b>: prices, vehicle types, levels. Count how many classes you have to edit for one new rule. The answer should be one.</p><p>In a running car park, measure the time from button to barrier, how often the system's free count disagrees with a walk-around check, and how many payments are disputed.</p>`,
  api: [
    { sig: `Ticket ParkingLot.enter(Vehicle v)       // throws when nothing fits`, d: `Called by an entry gate. Finds a spot, takes it in one atomic step, and records the entry time and the price rule in force.` },
    { sig: `Receipt ParkingLot.exit(String ticketId, PaymentMethod m)`, d: `Called by an exit gate. Prices the stay, charges once, frees the spot. The gate opens the barrier only when this returns.` },
    { sig: `interface PricingStrategy {\n  long priceCents(VehicleType type, Duration stay);\n}`, d: `The money rule, and nothing else. Weekday, weekend and event-night prices are separate classes behind this one method.` },
    { sig: `interface PaymentMethod {\n  void charge(long cents, String idempotencyKey);\n}`, d: `Card and cash readers implement this. The key is the ticket id, so a repeated call for the same ticket never charges twice. See [[idempotency]].` },
    { sig: `int Level.freeCount(SpotSize size)`, d: `All the display board needs. It never sees spots or tickets.` }
  ],
  data: [
    { t: 'ParkingSpot', store: 'One object per physical spot', cols: [['id', 'String', 'For example "L1-C042"'], ['size', 'SpotSize: SMALL, COMPACT, LARGE'], ['parked', 'Vehicle or null', 'Changed only by its Level, under the Level\'s lock']], why: `A spot knows its size and who is in it. It does not search for anything and does not know about money.` },
    { t: 'Level', store: 'One object per floor', cols: [['number', 'int'], ['free', 'Map from SpotSize to a queue of free spots', 'Taking a spot means removing it from this queue']], why: `Keeping free spots in queues means allocation never scans 200 spots. The count for the display board is just the queue length.` },
    { t: 'Ticket', store: 'Immutable record', cols: [['id', 'String', 'Printed as a barcode; also the payment idempotency key'], ['vehicle', 'Vehicle'], ['level, spot', 'Level, ParkingSpot'], ['entry', 'Instant', 'From the lot\'s single clock'], ['pricing', 'PricingStrategy', 'The rule in force when the car came in']], why: `A ticket holds facts. Because it remembers its price rule, a price change at 18:00 does not change the bill of a car that came in at 17:00.` },
    { t: 'active tickets', store: 'ConcurrentHashMap in ParkingLot', cols: [['ticket id', 'String'], ['ticket', 'Ticket', 'Removed when the car has paid']], why: `"Is this ticket still valid?" is one lookup. In a real system this becomes a database table, so a restart does not forget who is inside.` }
  ],
  evolve: [
    { n: 'One class with flags', how: `A single <code>ParkingLot</code> class holds a boolean array of spots and computes prices with a chain of if statements for vehicle type, weekday and hour.`, breaks: `Every new rule edits the same big class. A change to the weekend price can break entry, and nobody can test pricing without building a whole car park.` },
    { n: 'One job per class', how: `Split into <code>Vehicle</code>, <code>ParkingSpot</code>, <code>Level</code>, <code>Ticket</code> and <code>ParkingLot</code>. Each level keeps its free spots in a queue per size, so finding a spot is a quick take, not a scan.`, breaks: `Prices are still hard-coded in <code>ParkingLot</code>. The weekend rate still means editing tested code, and payment is tied to one card reader.` },
    { n: 'Strategies for price and payment', how: `Move the price rule behind <code>PricingStrategy</code> and payment behind <code>PaymentMethod</code>. The lot is given the objects it needs and does not know which concrete classes they are.`, breaks: `Two entry gates run on two threads. Both see that compact spot C199 is free, both take it, and two cars are sent to one place.` },
    { n: 'Make allocation atomic', how: `<code>Level.reserve</code> holds the level's lock while it checks and takes a spot. The exit uses the ticket id as a payment key, so a retry never charges twice.`, breaks: `Everything is in memory. A power cut forgets every car inside. With several gate computers, a lock inside one program protects nothing.` },
    { n: 'Persist and meet the real world', how: `Store tickets and spot state in a database, and take a spot with a conditional update. Add sensors as a second opinion about which spots are really occupied.`, breaks: `Now the network to the database can fail, and the barrier must still open. That is the subject of [[q:smart-parking|smart parking]].` }
  ],
  diagram: {
    nodes: [
      { id: 'driver', l: 'Driver', kind: 'client', c: 0, r: 1, d: `Presses the button at the entry, later inserts the ticket at the exit and pays.`, x: `Not our problem, but a driver who parks in the wrong spot is. The design must survive people who ignore the ticket.` },
      { id: 'entry', l: 'Entry gate', kind: 'service', c: 1, r: 0, d: `Reads the vehicle type, calls <code>enter</code>, prints the ticket and lifts the barrier. It knows nothing about spots or prices.`, x: `Cars use the other entry. Because the gate holds no state, replacing it loses nothing.` },
      { id: 'exit', l: 'Exit gate', kind: 'service', c: 1, r: 2, d: `Reads the ticket, asks the lot for the price, takes payment, and opens the barrier only when <code>exit</code> has succeeded.`, x: `Cars queue at the other exit. A crash after charging is safe because a retry uses the same payment key.` },
      { id: 'lot', l: 'ParkingLot', kind: 'service', c: 2, r: 1, d: `The coordinator. Asks levels for a spot in order, creates tickets, keeps the active ones, and runs the exit steps in the right order.`, x: `Everything stops. In memory, all tickets are gone, which is why a real system stores them in a database.` },
      { id: 'board', l: 'Display board', kind: 'client', c: 2, r: 0, d: `Shows free spots per size for one level. It only calls <code>freeCount</code>.`, x: `Drivers drive round looking. Parking still works, because the board decides nothing.` },
      { id: 'level', l: 'Level\n(one per floor)', kind: 'service', c: 3, r: 0, d: `Owns its free spots, one queue per size. Its lock makes "check and take" one step, so two gates cannot both win the last spot.`, x: `Its spots cannot be given out. The lot moves on to the next level.` },
      { id: 'spot', l: 'ParkingSpot\nL1-C042', kind: 'blob', c: 4, r: 0, d: `One physical place with a size and the vehicle in it, if any. Changed only by its level.`, x: `A spot can be closed for repairs by taking it out of the free queue. Nothing else needs to know.` },
      { id: 'sensor', l: 'Bay sensor\n(real system)', kind: 'external', c: 4, r: 1, d: `Optional. Reports whether a car is really standing in the spot, which catches drivers who park in the wrong place.`, x: `We fall back to trusting the tickets, which is how the in-memory design works anyway.` },
      { id: 'tickets', l: 'Active tickets', kind: 'db', c: 2, r: 2, d: `The tickets of cars that are inside and have not paid. A map in memory; a table in a real system.`, x: `Without it nobody can leave with a valid price. That is why a real system keeps it on disk.` },
      { id: 'pricing', l: 'PricingStrategy', kind: 'service', c: 3, r: 2, d: `Turns vehicle type and length of stay into cents. One class per rule: weekday, weekend, event night.`, x: `Exits cannot price. A fallback flat rule is better than a closed barrier.` },
      { id: 'pay', l: 'PaymentMethod\ncard or cash', kind: 'external', c: 1, r: 3, d: `Charges an amount with an idempotency key. A card reader and a cash machine are two implementations.`, x: `Card payments fail; cash still works. If both fail, staff open the barrier and record the ticket for billing later.` }
    ],
    edges: [['driver', 'entry', 'press button'], ['driver', 'exit', 'insert ticket'], ['entry', 'lot', 'enter(car)'], ['exit', 'lot', 'exit(ticket)'], ['lot', 'level', 'reserve spot'], ['level', 'spot', 'assign'], ['level', 'board', 'free counts'], ['sensor', 'spot', 'occupied?', 1], ['lot', 'tickets', 'save, remove'], ['lot', 'pricing', 'price stay'], ['exit', 'pay', 'charge']],
    flows: [
      { n: 'A car comes in', steps: [['driver', 'entry', 'The driver presses the button. The gate knows it is a car.'], ['entry', 'lot', 'The gate calls enter(car). It does not choose a spot itself.'], ['lot', 'level', 'The lot asks level 1 first. The level takes its lock.'], ['level', 'spot', 'Under the lock it takes the first free compact spot, L1-C042, from its queue and marks the car in it.'], ['level', 'board', 'The board for level 1 now shows one compact spot fewer.'], ['lot', 'tickets', 'A ticket with id, spot, entry time and the current price rule is stored.'], ['driver', 'entry', 'The ticket prints "L1-C042" and the barrier opens.']] },
      { n: 'The car leaves and pays', steps: [['driver', 'exit', 'The driver inserts the ticket after 2 hours 35 minutes.'], ['exit', 'lot', 'The gate calls exit with the ticket id and the chosen payment method.'], ['lot', 'tickets', 'The lot finds the active ticket. An unknown or used ticket is refused here.'], ['lot', 'pricing', 'The rule stored on the ticket says 2.00 + 2 started hours × 1.50 = 5.00.'], ['exit', 'pay', 'The card is charged 500 cents with the ticket id as idempotency key.'], ['lot', 'tickets', 'Only after the money is taken, the ticket is removed from the active map.'], ['lot', 'level', 'The level puts L1-C042 back in its free queue, and the barrier opens.']] },
      { n: 'Two gates, one spot left', steps: [['entry', 'lot', 'Gate A and gate B each call enter for a car in the same millisecond.'], ['lot', 'level', 'Both threads reach level 3, which has exactly one compact spot left.'], ['level', 'spot', 'Gate A\'s thread holds the lock, takes the spot from the queue and parks its car there.'], ['level', 'board', 'The compact count drops to 0.'], ['lot', 'level', 'Gate B\'s thread gets the lock next. The compact queue is empty, so it takes a large spot or, if none, is told the lot is full.']] }
    ]
  },
  deep: [
    { t: 'The classes, and who decides what', h: `<p>Start by saying each decision and naming its owner. That is most of the interview.</p><ul><li><b>Does this vehicle fit this size?</b> <code>VehicleType</code>. One rule in one place.</li><li><b>Which spot on this floor?</b> <code>Level</code>, because it owns the free spots and the lock.</li><li><b>Which floor, and what goes on the ticket?</b> <code>ParkingLot</code>, the coordinator.</li><li><b>How much?</b> <code>PricingStrategy</code>. The ticket only holds facts.</li><li><b>Has the money arrived?</b> <code>PaymentMethod</code>.</li><li><b>When does the barrier open?</b> The gate, and only after <code>exit</code> succeeds.</li></ul><p>Notice two things that are missing. There are no <code>Car</code>, <code>Van</code> and <code>Motorbike</code> subclasses. Their only difference is the spot size they need, which is data, so an enum is enough. The System Design Primer's version uses subclasses, and that is fine when types really behave differently. And the lot is not a global singleton. It receives its levels, price rule and clock in the constructor, so a test can build a lot with two spots and a fake clock.</p>`, code: `import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

enum SpotSize { SMALL, COMPACT, LARGE }              // declared small to large

enum VehicleType {
  MOTORBIKE(SpotSize.SMALL), CAR(SpotSize.COMPACT), VAN(SpotSize.LARGE);
  final SpotSize needs;                               // smallest spot it fits in
  VehicleType(SpotSize needs) { this.needs = needs; }
  boolean fitsIn(SpotSize s) { return s.compareTo(needs) >= 0; }
}

record Vehicle(String plate, VehicleType type) {}

final class ParkingSpot {
  final String id;
  final SpotSize size;
  private Vehicle parked;                             // null when free
  ParkingSpot(String id, SpotSize size) { this.id = id; this.size = size; }
  void park(Vehicle v) { parked = v; }                // called only by its Level
  void free() { parked = null; }
}

// Facts only. It does not know how to price itself.
record Ticket(String id, Vehicle vehicle, Level level, ParkingSpot spot,
              Instant entry, PricingStrategy pricing) {}

final class ParkingLot {
  private final List<Level> levels;                   // asked in order
  private final Clock clock;                          // one clock for entry and exit
  private volatile PricingStrategy pricing;           // swappable at runtime
  private final Map<String, Ticket> active = new ConcurrentHashMap<>();

  ParkingLot(List<Level> levels, PricingStrategy pricing, Clock clock) {
    this.levels = List.copyOf(levels); this.pricing = pricing; this.clock = clock;
  }
  void setPricing(PricingStrategy p) { pricing = p; } // new tickets only

  Ticket enter(Vehicle v) {
    for (Level level : levels) {
      Optional<ParkingSpot> spot = level.reserve(v);
      if (spot.isPresent()) {
        Ticket t = new Ticket(UUID.randomUUID().toString(), v, level,
                              spot.get(), clock.instant(), pricing);
        active.put(t.id(), t);
        return t;
      }
    }
    throw new IllegalStateException("no free spot for a " + v.type());
  }
}` },
    { t: 'Finding a spot, and the race for the last one', h: `<p>Each level keeps one queue of free spots per size. Taking a spot is removing it from the queue, so there is no scan, and the board's count is the queue length.</p><p>The policy is <b>smallest fitting size first</b>. A car takes a compact spot while there are any, and only then a large one. Otherwise cars use up the large spots and the next van is turned away from a lot with free space.</p><p>Now the race. Without the lock, the classic <b>check-then-act</b> bug appears:</p><ol><li>Gate A's thread sees the compact queue has one spot.</li><li>Gate B's thread sees the same.</li><li>Both take it: two tickets say "L3-C199".</li></ol><p>With an <code>ArrayDeque</code> it can be even worse, because the queue itself is not safe for threads and can be damaged. <code>synchronized</code> on <code>reserve</code> and <code>release</code> makes check and take one step. Only one thread is inside a level at a time, for a few microseconds, so four gates never notice the wait.</p><p>The lock is per level, not per lot. That is enough here; the point is that the <b>owner of the data owns the lock</b>. In a database version the same idea becomes a conditional update: <code>UPDATE spots SET ticket_id = ? WHERE id = ? AND ticket_id IS NULL</code>, and you check that exactly one row changed. See [[concurrency-control]].</p>`, code: `final class Level {
  final int number;
  // One queue of free spots per size. Taking from it IS the allocation.
  private final Map<SpotSize, Deque<ParkingSpot>> free = new EnumMap<>(SpotSize.class);

  Level(int number, List<ParkingSpot> spots) {
    this.number = number;
    for (SpotSize s : SpotSize.values()) free.put(s, new ArrayDeque<>());
    for (ParkingSpot p : spots) free.get(p.size).add(p);
  }

  // synchronized: check and take are one step, so two gates cannot both win.
  synchronized Optional<ParkingSpot> reserve(Vehicle v) {
    for (SpotSize s : SpotSize.values()) {            // smallest size first
      if (!v.type().fitsIn(s)) continue;              // too small for this vehicle
      ParkingSpot p = free.get(s).poll();             // null when none left
      if (p != null) { p.park(v); return Optional.of(p); }
    }
    return Optional.empty();
  }

  synchronized void release(ParkingSpot p) {
    p.free();
    free.get(p.size).add(p);
  }

  synchronized int freeCount(SpotSize s) { return free.get(s).size(); }
}` },
    { t: 'Pricing as a strategy', h: `<p>Prices change: weekends, event nights, a new rate for vans. If the rules live in <code>if</code> statements inside the lot, each change edits the class that also lets cars in.</p><p>The <b>strategy pattern</b> puts each rule in its own small class behind one interface. The lot holds "the current strategy" and does not care which one it is. A new rule is a new class; nothing that already works is edited.</p><p>The worked example in <code>HourlyPricing</code>: a stay of 2 hours 35 minutes is 155 minutes. Rounding up gives 3 started hours: 2.00 for the first, 1.50 for each of the other two, 5.00 in total. A stay of 25 hours is one full day at 20.00 plus 2.00 for the started hour.</p><p>Three details a senior will check:</p><ul><li><b>Money in whole cents</b>, as a <code>long</code>. A <code>double</code> cannot hold 0.10 exactly, and small errors add up across thousands of tickets. <code>BigDecimal</code> works too.</li><li><b>The rule is fixed at entry.</b> The ticket stores the strategy that was current when the car came in, so a price change at 18:00 does not surprise someone who arrived at 17:00.</li><li><b>Every strategy must behave like the others</b>: a non-negative price for any stay, no exceptions. A gate cannot handle a rule that refuses to answer.</li></ul>`, code: `interface PricingStrategy {
  long priceCents(VehicleType type, Duration stay);
}

// 2.00 for the first hour, 1.50 per started hour after it, at most 20.00 a day.
final class HourlyPricing implements PricingStrategy {
  public long priceCents(VehicleType type, Duration stay) {
    long minutes = Math.max(1, stay.toMinutes());     // a stay is never free
    long days = minutes / (24 * 60), rest = minutes % (24 * 60);
    long hours = (rest + 59) / 60;                    // a started hour counts
    long lastDay = hours == 0 ? 0 : 200 + (hours - 1) * 150;
    return days * 2000 + Math.min(lastDay, 2000);
  }
}

// Event night: one flat price. A new class; no existing code changes.
final class FlatPricing implements PricingStrategy {
  private final long cents;
  FlatPricing(long cents) { this.cents = cents; }
  public long priceCents(VehicleType type, Duration stay) { return cents; }
}` },
    { t: 'Leaving: the order of the steps', h: `<p>The exit is where money and state meet, so the order of steps matters.</p><ol><li><b>Find the active ticket.</b> Unknown or already used? Refuse.</li><li><b>Price it</b> with the rule stored on the ticket and the lot's own clock. Entry and exit time must come from the same clock; two gate computers with clocks a few minutes apart would create wrong bills.</li><li><b>Charge</b> with the ticket id as the idempotency key. If the card is declined, an exception leaves the ticket active and the driver can try cash.</li><li><b>Only then</b> remove the ticket and free the spot. Freeing first would let a car that has not paid hold a spot that is already promised to someone else.</li></ol><p>What if the card reader times out after taking the money, and the driver presses again? The second call uses the same key, so the payment provider recognises it and does not charge again. What if two exits process the same ticket at once? Both charges carry the same key, and <code>active.remove(id, t)</code> succeeds for exactly one of them, so the spot is freed once.</p><p>A lost ticket is its own path: staff look up the plate, or the driver pays the daily maximum. Planning it now is cheaper than inventing it at the barrier. See [[idempotency]].</p>`, code: `interface PaymentMethod {
  // Calling twice with the same key must charge only once. Throws if declined.
  void charge(long cents, String idempotencyKey);
}
record Receipt(String ticketId, long cents) {}

// In ParkingLot. The exit gate calls this when a ticket is inserted.
Receipt exit(String ticketId, PaymentMethod method) {
  Ticket t = active.get(ticketId);
  if (t == null) throw new IllegalArgumentException("unknown or used ticket");
  Duration stay = Duration.between(t.entry(), clock.instant());
  long cents = t.pricing().priceCents(t.vehicle().type(), stay);
  method.charge(cents, t.id());            // declined: exception, ticket stays
  if (active.remove(t.id(), t)) {          // exactly one caller wins this
    t.level().release(t.spot());
  }
  return new Receipt(t.id(), cents);
}` },
    { t: 'SOLID, in plain words', h: `<p>Interviewers often ask how SOLID applies. You can answer with this design and no jargon:</p><ul><li><b>One reason to change per class.</b> The weekend price changes <code>PricingStrategy</code> classes, a new floor changes the list of levels, and neither touches the gates.</li><li><b>Add new behaviour by adding code, not by editing working code.</b> Event night is a new class. A new vehicle type is one enum line with the size it needs.</li><li><b>Any implementation can stand in for another.</b> Every pricing rule returns a sensible price for any stay. A rule that throws for long stays would break the exit, even though it compiles.</li><li><b>Small interfaces.</b> The display board needs one method, <code>freeCount</code>, so it cannot accidentally take a spot.</li><li><b>Depend on the idea, not the product.</b> The lot knows <code>PaymentMethod</code>, not a specific card terminal. Tests pass in a fake that always approves, and the payment vendor can change without touching the lot.</li></ul><p>The opposite mistake is just as common: twenty classes, factories and an abstract <code>Vehicle</code> hierarchy for a problem with three sizes. Each class should answer "which decision do you own?". If it cannot, remove it.</p>` },
    { t: 'From classes to a real car park', h: `<p>The classes describe the logic. A real car park adds three problems.</p><p><b>Several computers.</b> Each gate may be its own small computer. A Java lock inside one program does not protect a spot from another computer. The atomic step moves into the database, as a conditional update, or into one allocation service that all gates call.</p><p><b>Memory is not enough.</b> Active tickets must survive a restart, so they go into a table. The in-memory queues become a cache of that table, rebuilt at start-up.</p><p><b>Reality disagrees.</b> Drivers ignore the printed spot. A bay sensor reports "occupied" for a spot the system thinks is free. The system should trust the sensor for availability, mark the spot unavailable, and flag it for staff, rather than send the next car there. Many real garages give up exact spots and count cars per level or zone, which survives wrong parking much better.</p><p>The page on [[q:smart-parking|smart parking]] designs that system: sensors, an on-site controller that keeps the barriers working when the internet is down, and reservations. The decisions made here, one owner per rule and one atomic step per allocation, carry over unchanged.</p>` }
  ],
  decisions: [
    { q: `How do we model vehicle types?`, options: [{ n: 'Subclasses: Car, Van, Motorbike', good: 'Classic textbook shape. Room for different behaviour.', bad: 'Three classes whose only difference is one value.' }, { n: 'An enum with the size each needs', good: 'One line per type. The fit rule lives in one method.', bad: 'Awkward if types start to behave very differently.' }], pick: 1, why: `The only thing that differs is data, the spot size needed. Classes are for behaviour.`, flip: `If an electric car must start a charging session, or a coach needs a permit check, the types now behave differently and subclasses or separate handlers earn their place.` },
    { q: `Where does the lock live?`, options: [{ n: 'One lock for the whole lot', good: 'Simplest to reason about.', bad: 'Gates wait even when they need different floors.' }, { n: 'One lock per level', good: 'The data and its lock live together.', bad: 'A search across levels takes several locks in turn.' }, { n: 'An atomic flag per spot', good: 'No waiting at all.', bad: 'Free counts and queues are harder to keep correct.' }], pick: 1, why: `The level owns the free spots, so it owns the lock. Each hold lasts microseconds, so four gates never feel it.`, flip: `When gates are separate computers sharing a database, none of these work; the conditional update in the database is the lock.` },
    { q: `Where do the price rules live?`, options: [{ n: 'If statements in ParkingLot', good: 'Quick to write the first time.', bad: 'Every price change edits the class that lets cars in.' }, { n: 'Strategy objects', good: 'Each rule is a small class, tested alone, swapped at runtime.', bad: 'A deployment for each new kind of rule.' }, { n: 'Rules as data in a table', good: 'Staff change prices without a release.', bad: 'Needs a rule format, validation and an admin screen.' }], pick: 1, why: `It gives one owner per rule and keeps the lot simple. Interviewers expect to hear it, and it is genuinely useful here.`, flip: `If the business changes prices weekly, build one strategy that reads rates from a table, so changing numbers needs no deployment.` },
    { q: `Do we assign an exact spot?`, options: [{ n: 'Exact spot on the ticket', good: 'Drivers go straight to a place. Counts are exact.', bad: 'Breaks when drivers park elsewhere.' }, { n: 'Only a level or zone', good: 'Survives wrong parking. Fewer things to keep exact.', bad: 'Drivers search within the level.' }], pick: 0, why: `The requirement asked for it, and it makes the allocation problem visible, which is the point of the exercise.`, flip: `In a real garage without sensors, counting per level is more honest, because the system cannot see where a car really stopped.` }
  ],
  failures: [
    { if: `Two entry gates ask for the last compact spot in the same millisecond.`, then: `The level's lock lets one thread in. The second finds the compact queue empty and gets a large spot, or "full". Without the lock, two tickets name the same spot.` },
    { if: `A driver parks in a different spot from the one on the ticket.`, then: `The system thinks spot A is taken and spot B is free, and may send the next car to B. Bay sensors catch it; without them, assign by level instead of exact spot.` },
    { if: `The card is charged but the exit gate crashes before opening.`, then: `The driver tries again. The same ticket id is the idempotency key, so the provider does not charge twice, and the exit completes.` },
    { if: `The program restarts with 400 cars inside.`, then: `In the in-memory version every ticket is gone and nobody can be priced. Store tickets in a database and rebuild the free queues from it at start-up.` },
    { if: `The price rule is changed at 18:00.`, then: `Cars that came in earlier keep the rule stored on their ticket. Only new tickets get the new rule, so nobody is surprised at the barrier.` },
    { if: `The entry and exit computers have clocks 4 minutes apart.`, then: `Stays are priced wrongly, and a short stay can even come out with a negative length. Take both times from one clock, the lot's or the database's, never from each gate.` }
  ],
  mistakes: [
    { m: `Drawing twenty classes before asking a single question.`, fix: `Ask about sizes, gates, pricing and payment first. The answers tell you which classes you need.` },
    { m: `Writing <code>if (spot.isFree()) spot.park(car)</code> with no lock.`, fix: `That is check-then-act. Make the check and the take one atomic step, owned by whoever owns the free list.` },
    { m: `Putting the price calculation in Ticket or in the gate.`, fix: `A ticket holds facts and a gate drives hardware. The money rule belongs in its own strategy.` },
    { m: `Using double for money.`, fix: `Use whole cents in a long, or BigDecimal.` },
    { m: `Making ParkingLot a global singleton.`, fix: `Pass the lot to the gates. Tests can then build a tiny lot with a fake clock and a fake payment method.` },
    { m: `Freeing the spot before the payment succeeds.`, fix: `Charge first, then remove the ticket and free the spot. A declined card must leave everything as it was.` }
  ],
  lld: {
    zoom: `This page is already code-level, and the deep dives built the core: <code>Level</code>, <code>ParkingLot.enter</code>, pricing and <code>exit</code>. What they leave out is the code <b>at the edges</b>: the <b>Entry gate</b> and <b>Exit gate</b> boxes, which turn button presses and card readers into calls on the lot, and decide when the barrier may open. They also leave out two planned unhappy paths: a printer that jams after a spot was taken, and a lost ticket. The gates talk to the lot only through a <code>ParkingService</code> interface. That matters for the bigger picture: in [[q:smart-parking|smart parking]] the lot becomes a service on another computer, and the gate classes do not change.`,
    flow: [
      `<b>Entry:</b> the button driver calls <code>EntryGate.onButton(vehicle)</code>. The gate asks <code>ParkingService.enter</code> for a ticket. It never looks at spots itself.`,
      `If the lot is full, <code>enter</code> throws <code>LotFullException</code> (the deep dive's "no free spot" error, given its own type), and the gate only shows "Full" on its <code>Display</code>. The barrier stays down.`,
      `Otherwise the gate calls <code>TicketPrinter.print</code>. If the printer jams, the spot is already taken, so the gate calls <code>ParkingService.cancel(ticketId)</code> to give it back. Only after a ticket is in the driver's hand does <code>Barrier.open</code> run.`,
      `<b>Exit:</b> <code>ExitGate.onTicket(ticketId, method)</code> calls <code>ParkingService.exit</code>, which prices, charges and frees the spot in that order (the deep dive's code, now sharing one private <code>settle</code> step).`,
      `The gate turns the result into an <code>ExitOutcome</code>: <code>Paid</code>, <code>Declined</code> or <code>Refused</code>. Only <code>Paid</code> opens the barrier. <code>Declined</code> leaves the ticket active, so the driver can try cash.`,
      `<b>Lost ticket:</b> <code>ExitGate.onLostTicket(plate, method)</code> calls <code>ParkingService.exitLostTicket</code>. The lot finds the active ticket by number plate and charges the normal price or the daily maximum, whichever is higher. Then the same <code>settle</code> step runs.`
    ],
    classes: [
      { n: 'ParkingService', kind: 'interface', role: `Everything a gate may ask of the lot, and nothing more. The gates depend on this, never on <code>ParkingLot</code> itself, so the lot can later move behind a network call.`, does: ['Ticket enter(Vehicle v)  // throws LotFullException', 'void cancel(String ticketId)', 'Receipt exit(String ticketId, PaymentMethod m)', 'Receipt exitLostTicket(String plate, PaymentMethod m)'] },
      { n: 'ParkingLot', kind: 'class', is: 'ParkingService', role: `The coordinator from the deep dives. Here it gains <code>cancel</code>, the lost-ticket path, and one private <code>settle</code> step shared by both ways out. Its errors get their own types (<code>LotFullException</code>, <code>UnknownTicketException</code>, and <code>PaymentDeclinedException</code> from the payment method), so a gate can tell a normal "no" from a bug.`, has: ['List<Level> levels', 'Clock clock', 'volatile PricingStrategy pricing', 'Map<String, Ticket> active'], does: ['Receipt exitLostTicket(String plate, PaymentMethod m)', 'void cancel(String ticketId)', 'private Receipt settle(Ticket t, long cents, PaymentMethod m)'] },
      { n: 'EntryGate', kind: 'class', role: `Drives the entry hardware in a safe order: get a ticket, print it, then lift the barrier. Gives the spot back if printing fails.`, has: ['ParkingService lot', 'TicketPrinter printer', 'Barrier barrier', 'Display display'], does: ['void onButton(Vehicle v)'] },
      { n: 'ExitGate', kind: 'class', role: `Drives the exit hardware. Turns every result of the lot into one of three outcomes, and opens the barrier only for a paid one.`, has: ['ParkingService lot', 'Barrier barrier', 'Display display'], does: ['ExitOutcome onTicket(String ticketId, PaymentMethod m)', 'ExitOutcome onLostTicket(String plate, PaymentMethod m)'] },
      { n: 'ExitOutcome', kind: 'interface', role: `A sealed interface: the exit can end in exactly three ways. The compiler checks that the gate handles all of them.`, does: ['sealed ... permits Paid, Declined, Refused'] },
      { n: 'Paid, Declined, Refused', kind: 'record', is: 'ExitOutcome', role: `The three outcomes as small immutable values. <code>Paid</code> carries the receipt; the other two carry the reason shown to the driver.`, has: ['Receipt receipt  (Paid)', 'String reason  (Declined, Refused)'] },
      { n: 'TicketPrinter', kind: 'interface', role: `Prints the barcode and the spot. Throws when it jams or runs out of paper, which the entry gate must expect.`, does: ['void print(Ticket t)'] },
      { n: 'Barrier', kind: 'interface', role: `The arm across the lane. One method on purpose: nothing in the software should be able to keep it open by mistake.`, does: ['void open()  // closes by itself after the car passes'] },
      { n: 'Display', kind: 'interface', role: `The small screen at each gate. It shows text and decides nothing.`, does: ['void show(String message)'] }
    ],
    patterns: [
      { p: '[[structural-patterns|Facade]]', where: 'ParkingService in front of levels, tickets, pricing and payment', why: `A gate needs four calls, not the whole object model. When the lot moves to its own computer (the first twist), a network client implements the same interface and the gates do not notice.` },
      { p: 'Sealed result types', where: 'ExitOutcome with Paid, Declined and Refused', why: `"Declined" and "unknown ticket" are normal events at a barrier, not crashes. Returning them as values, and switching over a sealed type, means a new outcome cannot be added without the compiler pointing at every gate that must handle it. See [[error-handling]].` },
      { p: '[[behavioural-patterns|Template method]], in small', where: 'ParkingLot.settle and ExitGate.settle', why: `Both exits (with ticket, lost ticket) differ only in how the ticket and the price are found. The dangerous part, charge then release, is written once, so the order from the deep dive cannot drift between the two paths.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructors of EntryGate and ExitGate', why: `The printer, barrier and display arrive as interfaces. A test passes a printer that always jams and checks that the spot came back.` }
    ],
    code: { lang: 'Java 21', src: `public final class EntryGate {
  private final ParkingService lot;
  private final TicketPrinter printer;
  private final Barrier barrier;
  private final Display display;

  public EntryGate(ParkingService lot, TicketPrinter printer, Barrier barrier, Display display) {
    this.lot = lot; this.printer = printer; this.barrier = barrier; this.display = display;
  }

  public void onButton(Vehicle v) {
    Ticket t;
    try {
      t = lot.enter(v);                           // the spot is taken from here on
    } catch (LotFullException e) {
      display.show("Full for " + v.type());       // a normal event, not a crash
      return;
    }
    try {
      printer.print(t);
    } catch (RuntimeException jam) {
      lot.cancel(t.id());                         // no ticket in hand: give the spot back
      display.show("Printer fault. Please call staff.");
      return;
    }
    barrier.open();                               // last step: ticket printed, spot held
  }
}

public sealed interface ExitOutcome permits Paid, Declined, Refused {}
public record Paid(Receipt receipt) implements ExitOutcome {}
public record Declined(String reason) implements ExitOutcome {}
public record Refused(String reason) implements ExitOutcome {}

public final class ExitGate {
  private final ParkingService lot;
  private final Barrier barrier;
  private final Display display;

  public ExitGate(ParkingService lot, Barrier barrier, Display display) {
    this.lot = lot; this.barrier = barrier; this.display = display;
  }

  public ExitOutcome onTicket(String ticketId, PaymentMethod m) { return settle(() -> lot.exit(ticketId, m)); }
  public ExitOutcome onLostTicket(String plate, PaymentMethod m) { return settle(() -> lot.exitLostTicket(plate, m)); }

  private ExitOutcome settle(Supplier<Receipt> pay) {
    ExitOutcome out;
    try {
      out = new Paid(pay.get());
    } catch (PaymentDeclinedException e) {
      out = new Declined(e.getMessage());         // ticket still active: try cash
    } catch (UnknownTicketException e) {
      out = new Refused(e.getMessage());          // used, forged, or no such plate
    }
    switch (out) {                                // sealed: the compiler checks all three
      case Paid p -> { display.show("Paid " + money(p.receipt().cents())); barrier.open(); }
      case Declined d -> display.show("Payment declined. Try another card or cash.");
      case Refused r -> display.show("Ticket not valid. Please call staff.");
    }
    return out;
  }

  static String money(long cents) { return "%d.%02d".formatted(cents / 100, cents % 100); }
}

// Inside ParkingLot, next to enter() and exit() from the deep dives.
private static final long LOST_TICKET_MIN_CENTS = 2_000;  // the daily maximum

public Receipt exitLostTicket(String plate, PaymentMethod m) {
  Ticket t = active.values().stream()             // at most 600 tickets: a scan is fine
      .filter(x -> x.vehicle().plate().equals(plate))
      .findFirst()
      .orElseThrow(() -> new UnknownTicketException("no car inside with plate " + plate));
  Duration stay = Duration.between(t.entry(), clock.instant());
  long normal = t.pricing().priceCents(t.vehicle().type(), stay);
  return settle(t, Math.max(normal, LOST_TICKET_MIN_CENTS), m); // losing it never makes it cheaper
}

public void cancel(String ticketId) {
  Ticket t = active.remove(ticketId);
  if (t != null) t.level().release(t.spot());     // remove() returns it to one caller only
}

private Receipt settle(Ticket t, long cents, PaymentMethod m) {
  m.charge(cents, t.id());                        // same key on a retry: charged once
  if (active.remove(t.id(), t)) t.level().release(t.spot());
  return new Receipt(t.id(), cents);
}` },
    conc: `<p>Each gate runs on its own thread, and they share one <code>ParkingLot</code>. The gates themselves hold no changing state: all fields are <code>final</code>, and each call works only with local variables, so two gates never interfere through the gate objects.</p><p>The shared state is the lot's <code>active</code> map and the levels' free queues, protected exactly as in the deep dives: a <code>ConcurrentHashMap</code> and one lock per level. The new methods reuse those guarantees. <code>cancel</code> and <code>settle</code> both call <code>remove</code> on the map, and a remove succeeds for only one caller, so a spot cannot be released twice, even if a jammed printer and a staff member cancel the same ticket at once. The lost-ticket scan reads a <code>ConcurrentHashMap</code>, which is safe while other threads change it; at worst it misses a car that is leaving at that very moment.</p><p>Charging twice is prevented outside Java, by the payment provider and the idempotency key.</p>`,
    extend: `<p>The gates depend on the <code>ParkingService</code> interface, not on <code>ParkingLot</code>. That is the Dependency Inversion idea from [[solid]], and it is what makes the first twist cheap: an <code>HttpParkingService</code> implements the same four methods by calling a central service, and the gate code is untouched. A new hardware part, such as a number-plate camera that fills in <code>Vehicle</code>, is a new input to <code>onButton</code>, not a change to the lot. A new exit outcome, such as "send to staff for manual billing", is a new record in the sealed interface, and the compiler then lists every switch that must handle it.</p><p>What we did not abstract: a general "gate" base class for entry and exit. They share three fields and no behaviour, so inheritance would add coupling and save nothing.</p>`,
    test: `<p>Build gates with fakes: a recording <code>Barrier</code> that counts <code>open()</code> calls, a <code>Display</code> that keeps the last message, a printer that can be told to jam, and a tiny real <code>ParkingLot</code> with one compact spot and <code>Clock.fixed</code>. One behaviour per test: a full lot never opens the barrier; a jammed printer gives the spot back (a second car then gets it); a declined card leaves the ticket active and the barrier closed, and paying with cash afterwards works; a used ticket is refused; a lost ticket after 30 minutes costs 2,000 cents, and after 30 hours costs the normal price because it is higher.</p><p>For concurrency, call <code>cancel</code> and <code>exit</code> on the same ticket from two threads released by a latch, many times, and assert that the level's free count went up by exactly one.</p>`
  },
  twists: [
    { q: `Now each of the 4 gates is its own computer, and they share one database.`, a: `Go back to the stop "Make allocation atomic". A Java lock lives in one program, so it no longer protects anything. The lock decision flips to the database: take a spot with <code>UPDATE ... WHERE id = ? AND ticket_id IS NULL</code> and check one row changed, or route every allocation through one small service. Tickets move from a map into a table. The classes, the strategy for pricing and the payment key all stay as they were. The clock now comes from the database, not from each gate.` },
    { q: `Now drivers can reserve a spot from an app, for a time window tomorrow.`, a: `Go back to the clarifying question about exact spots. A reservation is a promise about the future, while the free queues only describe now. Reserving an exact spot breaks as soon as the previous car stays late, so flip to reserving a level or zone, and count reservations per hour against capacity. A new <code>Reservation</code> object and a no-show timeout appear. Entry checks for a reservation before taking a free spot. Pricing and payment stay as they are. The full version is in [[q:smart-parking|smart parking]].` },
    { q: `Now prices change every hour with demand.`, a: `Go back to the pricing decision. The strategy pattern absorbs it: one <code>DemandPricing</code> strategy reads the rate for each hour from a table. The real new question is fairness. Is a stay priced with the rate shown at entry, or with each hour's own rate? Decide it with the business, show the rate at the entry gate, and store it on the ticket. Rates become data that staff can change without a release. Allocation and the lock do not change at all.` }
  ],
  pitch: `I would start by naming each decision and its owner. VehicleType decides what fits; a Level owns its free spots, one queue per size, and gives out the smallest spot that fits; ParkingLot tries levels in order and issues an immutable ticket with the entry time and the price rule in force. Pricing is a strategy interface, so weekday, weekend and event rules are separate small classes, and money is whole cents. Payment is an interface too, with the ticket id as idempotency key. The key concurrency point: two gates can ask for the last spot together, so the level's lock makes check and take one step. At exit I price, charge, and only then free the spot. For a real car park, tickets go into a database, the lock becomes a conditional update, and sensors catch cars in the wrong place.`,
  asks: [
    { q: `Why does the level own the lock, and not each spot?`, a: `Because the level owns the free queue, and the race is about that queue, not about one spot. Taking from the queue and marking the spot must happen together. A lock per spot would still leave the queue unprotected.` },
    { q: `How would you send cars to the spot nearest the lift?`, a: `That is another allocation rule, so I would make it a strategy too. Each level keeps a priority queue ordered by distance instead of a plain queue. The lock and the rest of the design stay the same.` },
    { q: `How would you test the race for the last spot?`, a: `Build a lot with one compact spot. Start 50 threads that all wait on a latch, release them together, and each calls enter. Exactly one must get a ticket for that spot, and the rest must get a different size or "full". Run it many times; races hide.` },
    { q: `Why not subclasses for Car, Van and Motorbike?`, a: `In this problem they differ only in one value, the size they need. An enum says that directly. If types start to behave differently, such as electric charging, I would revisit it.` },
    { q: `What happens if payment succeeds but the ticket is never removed?`, a: `The driver would be asked again. That is why the charge uses the ticket id as key: the retry is recognised and not charged, and the exit completes. In a database version I would record "paid" in the same transaction that frees the spot.` },
    { q: `What would you change for a garage with no assigned spots?`, a: `Levels would keep a count per size instead of a queue of spots, and the ticket would hold a level, not a spot. The atomic "decrement if above zero" replaces "take from queue". Everything else stays.` }
  ],
  quiz: [
    { q: `Which object should calculate the fee?`, o: ['The Ticket', 'The exit gate', 'A PricingStrategy, chosen when the car entered', 'The Vehicle'], a: 2, why: `The ticket holds facts and the gate drives hardware. Keeping the money rule in its own class means a price change edits only that class.` },
    { q: `Two gates run <code>if (queue not empty) take spot</code> at the same moment, with no lock. What is this bug called?`, o: ['A check-then-act race', 'A deadlock', 'A memory leak', 'Starvation'], a: 0, why: `Both checks pass before either take happens, so both act on a stale answer. Making check and take one atomic step fixes it.` },
    { q: `Why give a car a compact spot before a large one?`, o: ['Compact spots are cheaper to clean', 'To keep large spots free for vans that cannot use anything else', 'Large spots are on the top floor', 'Because the enum is sorted'], a: 1, why: `A car fits anywhere from compact upwards; a van fits only in large. Using the smallest fitting spot keeps the scarce option open.` },
    { q: `The business adds an event-night price. With the strategy design, what changes?`, o: ['ParkingLot.enter and the gates', 'The Ticket record', 'Every existing pricing class', 'One new class, plus the place that chooses which strategy is current'], a: 3, why: `That is the point of the pattern: add behaviour by adding a class. Code that already works is not edited.` },
    { q: `The card reader times out after taking the money. The driver presses pay again. What prevents a second charge?`, o: ['The barrier stays closed', 'The ticket is deleted first', 'The ticket id is sent as an idempotency key', 'A lock on the exit gate'], a: 2, why: `The provider sees the same key and returns the first result instead of charging again.` },
    { q: `A car enters at 17:00. At 18:00 prices rise. The car leaves at 20:00. Which rule prices it in this design?`, o: ['The new rule', 'The rule stored on its ticket at entry', 'The cheaper of the two', 'It depends on which gate it uses'], a: 1, why: `The ticket remembers the strategy that was current when the car came in, so the driver pays what they were shown.` }
  ],
  recap: [`Name each decision and give it exactly one owner. The classes follow.`, `Model differences in data as data (an enum), and differences in behaviour as classes.`, `Whoever owns a piece of shared data owns its lock. Check and act in one step.`, `Put rules that change often behind an interface: that is the strategy pattern.`, `Money is whole cents, charged once, with an idempotency key.`, `Order matters at the exit: price, charge, and only then release.`, `In-memory locks become database conditions the moment there is more than one computer.`],
  sources: [
    { t: 'System Design Primer: Parking lot, object-oriented design solution', u: 'https://github.com/donnemartin/system-design-primer/blob/master/solutions/object_oriented_design/parking_lot/parking_lot.ipynb' },
    { t: 'Refactoring Guru: Strategy pattern', u: 'https://refactoring.guru/design-patterns/strategy' },
    { t: 'Wikipedia: SOLID principles', u: 'https://en.wikipedia.org/wiki/SOLID' },
    { t: 'ByteByteGo: Design a parking lot (object-oriented design interview)', u: 'https://bytebytego.com/courses/object-oriented-design-interview/design-a-parking-lot' },
    { t: 'AlgoMaster: Design a parking lot (low-level design)', u: 'https://algomaster.io/learn/lld/design-parking-lot' }
  ]
});
