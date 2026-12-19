SD.q({
  id: 'elevator',
  story: `Picture a lift attendant in an old hotel. Guests call out floors, and he does not serve them in the order he heard them, or the lift would bounce up and down all day. He keeps going in one direction, stopping for everyone who wants to go that way, until nobody needs to go further. Then he turns round. In a hotel with four lifts there is also a manager in the lobby who decides which attendant answers each new call on a landing. An elevator system in code is those two people: a careful attendant for each car, and one manager for the group.`,
  core: `There are two layers, and both are hard in different ways. Each car is a <b>state machine</b> that must never do something unsafe, such as move with its doors open, whatever order the events arrive in. Above the cars, a <b>scheduler</b> decides the order of stops for each car and which car answers each call on a landing. That is a trade-off between the <b>average wait</b> and the <b>longest wait</b>: the rule that looks best on average can leave someone on floor 1 waiting for ever. And the calls keep arriving while the cars move, so every decision is a guess that may need revisiting.`,
  clarify: [
    { q: `How many floors and how many cars?`, a: `20 floors and 4 cars in one group.`, why: `With one car there is nothing to assign. With four, a group controller appears, and it is where most of the interesting decisions live.` },
    { q: `What buttons are there?`, a: `An up and a down button on each landing, and floor buttons inside each car.`, why: `A landing call tells us the direction, not the destination. If people typed their destination on the landing instead, the whole assignment problem would change. That is a twist below.` },
    { q: `What are we trying to make small: average wait, longest wait, or energy?`, a: `A low average wait, and nobody waiting more than about 2 minutes.`, why: `"Nobody waits too long" rules out the rule that always picks the nearest request, because it can starve a far floor. It points to the elevator algorithm.` },
    { q: `Do we drive real motors, or write the control logic only?`, a: `The logic only, against an interface for motor, doors and sensors.`, why: `This makes the controller testable with a fake building and a fake clock. It is also how real control software separates logic from hardware.` },
    { q: `What is the capacity, and is there a load sensor?`, a: `1,000 kg, measured by a load sensor in the floor of the car.`, why: `It adds an overload rule (doors stay open) and a "nearly full" rule (do not stop for more people), which the controller must know about.` },
    { q: `Which emergencies and special modes?`, a: `Door obstruction, overload, fire recall to the ground floor, and taking a car out of service for maintenance.`, why: `Each one is a state or an override. Listing them now stops the state machine from growing special cases later.` },
    { q: `Can a landing call be moved to another car after it was assigned?`, a: `Yes, until a car is about to arrive.`, why: `The best car changes as people press buttons. Allowing reassignment makes the controller more forgiving, and it is needed when a car breaks down.` }
  ],
  fr: [`Accept landing calls (floor and direction) and car calls (destination floor).`, `Assign each landing call to exactly one car.`, `Move each car through its stops in a sensible order, opening the doors at each stop.`, `Keep doors open while something blocks them or the car is overloaded.`, `Support fire recall and taking a car out of service.`],
  out: [`Motor speed curves and levelling the car exactly with the floor`, `Destination keypads on landings (see the twists)`, `Several groups of cars and sky lobbies in very tall towers`, `Learning traffic patterns from history`],
  nfr: [
    { k: 'Safety', v: 'Never move with doors open; never open doors away from a floor', why: 'These are not goals to trade against anything. Software enforces them, and a hardware safety circuit enforces them again underneath.' },
    { k: 'No starvation', v: 'Every call served within about 2 minutes', why: 'A rule that is fast on average but lets one floor wait for ever is unacceptable in a building, even if the average looks great.' },
    { k: 'Average wait', v: 'Our target: well under 30 seconds in normal traffic', why: 'This is what people feel. It depends mostly on the scheduling rule and on how calls are spread across cars.' },
    { k: 'Reaction', v: 'Button lit and call assigned within 100 ms', why: 'A button that does not light gets pressed ten more times. The assignment itself is a few comparisons, so this is easy.' },
    { k: 'Testable', v: 'The whole controller runs in simulated time', why: 'You cannot test a rush hour in a real building. A simulation runs a day of traffic in seconds and checks every rule on every event.' }
  ],
  noest: `<p>Requests per second do not matter here: a 20-floor building produces a few button presses per second at the busiest moment. What matters is <b>time spent moving and stopping</b>, so make a tiny time model and use it to compare rules.</p><p>Assume about 2 seconds to travel one floor and about 10 seconds for each stop: slowing down, opening, people moving, closing. A stop then costs as much as 5 floors of travel. This one ratio explains why good schedulers avoid extra stops and extra turns.</p><p>In a simulation, measure the average and the longest wait per landing call, the average trip time, and floors travelled. Run three kinds of traffic: the morning rush (everyone from the lobby up), lunch (in all directions) and the evening rush (everyone down). A rule that wins one can lose another.</p>`,
  api: [
    { sig: `void Controller.hallCall(int floor, Direction dir)`, d: `A landing button was pressed. The controller picks one car and gives it the stop. Pressing again changes nothing.` },
    { sig: `void Car.carCall(int floor)`, d: `A button inside the car. It goes straight to that car; the controller is not involved.` },
    { sig: `void Car.onFloor(int floor)\nvoid Car.onDoorTimer(boolean blocked)\nvoid Car.onDoorsClosed()\nvoid Car.onLoad(int kg)`, d: `Events from the hardware. The car is driven entirely by these and by calls, which is what makes it easy to test with a fake.` },
    { sig: `interface CarHardware {\n  void startMoving(Direction d); void stop();\n  void openDoors(); void closeDoors();\n}`, d: `The motor and doors. In tests, a fake records the commands and fails the test if a rule is broken.` },
    { sig: `int Car.cost(int floor, Direction dir)`, d: `A rough estimate of how long this car would take to serve the call. The controller asks every car and picks the lowest. Swapping this function changes the dispatching rule.` }
  ],
  data: [
    { t: 'Car', store: 'One object per car, all access synchronized', cols: [['state', 'IDLE, MOVING_UP, MOVING_DOWN, DOORS_OPEN'], ['dir', 'UP or DOWN', 'The direction being served, also when stopped'], ['floor', 'int', 'The floor the car is at or last passed'], ['loadKg', 'int', 'From the load sensor'], ['inService', 'boolean', 'False during maintenance or fire recall']], why: `Everything the car needs to decide its next move. No other object changes these fields.` },
    { t: 'Stop sets', store: 'Two TreeSet&lt;Integer&gt; inside each Car', cols: [['up', 'floors', 'Stops to make while going up: car calls above, and up calls on landings'], ['down', 'floors', 'Stops to make while going down']], why: `Two sets, because a person on floor 7 who pressed "down" must not be picked up by a car going up. A sorted set answers "is there anything above me?" in one quick call.` },
    { t: 'Assignments', store: 'Map in the controller', cols: [['hall call', 'floor + direction'], ['car', 'Car', 'Which car promised to come']], why: `Needed to reassign calls when a car fills up, breaks down or is taken out of service. Without it, those people wait for a car that will never come.` }
  ],
  evolve: [
    { n: 'One car, first come first served', how: `Keep requests in a queue and go to them in the order they were made. Simple and fair in one sense.`, breaks: `The car zigzags. At floor 5, requests for 9, 4, 7 and 2 mean 17 floors of travel, passing floors where people want to get off without stopping.` },
    { n: 'One car, nearest request first', how: `Always go to the closest requested floor. The same four requests now need only 10 floors.`, breaks: `A rider going to 9 is first carried down to 4 and 2. In a busy building, a steady stream of nearby calls can keep the car around floors 8 to 12 while someone on floor 1 waits indefinitely. That is starvation.` },
    { n: 'One car, the elevator algorithm (LOOK)', how: `Keep moving in the current direction while there is any stop ahead, then turn. Stops are kept in two sorted sets, one per direction. 11 floors for the same example, and nobody travels the wrong way.`, breaks: `With four cars, who answers a landing call? If all four come, three trips are wasted. If the nearest one comes, it may be the one moving away.` },
    { n: 'A group controller with a cost per car', how: `For each landing call, every car estimates how long it would take, counting floors and stops on the way. The cheapest car gets it. Calls can be moved if things change.`, breaks: `A full car still stops for people who cannot get in. A car that breaks down keeps its promises in the map, and those people wait.` },
    { n: 'Safety modes and reassignment', how: `Overload keeps the doors open. A nearly full car reports an infinite cost and skips landing calls. Fire recall and maintenance take a car out of the group, and the controller reassigns its calls.`, breaks: `It is still a guess at the future. Very tall buildings add zones, express cars and destination keypads, and research systems predict who is walking to the lifts.` }
  ],
  diagram: {
    nodes: [
      { id: 'hall', l: 'Landing buttons\n20 floors', kind: 'client', c: 0, r: 0, d: `Up and down buttons on each floor. Each press becomes a landing call with a floor and a direction, but no destination.`, x: `People on that floor cannot call a lift. A stuck button must not flood the controller, so repeated presses of a lit button are ignored.` },
      { id: 'ctrl', l: 'Group controller', kind: 'service', c: 1, r: 0, d: `Gives each landing call to exactly one car and remembers who promised what, so it can move calls when a car fills up or fails.`, x: `Cars keep serving the stops they already have and their own car calls. New landing calls are not answered, so real systems keep a standby controller.` },
      { id: 'policy', l: 'Dispatch policy\n(cost function)', kind: 'service', c: 2, r: 0, d: `Turns "car state plus call" into a number: roughly the floors and stops before the car could arrive. Swappable, like any strategy.`, x: `A bad policy does not break safety, only waiting times. That is why it can be changed and tuned separately.` },
      { id: 'carbtn', l: 'Car buttons', kind: 'client', c: 0, r: 1, d: `Floor buttons inside one car. They talk only to that car.`, x: `Passengers cannot choose a floor. The car should take them to the lobby and open, rather than stand still.` },
      { id: 'car1', l: 'Car 1\nstate machine', kind: 'service', c: 1, r: 1, d: `Decides its next move from its state, its stop sets and hardware events. The only object that commands its motor and doors.`, x: `The car stops at the nearest floor and opens. The controller sees it as out of service and reassigns its landing calls.` },
      { id: 'car2', l: 'Car 2, 3, 4', kind: 'service', c: 2, r: 1, d: `Identical state machines. Each one runs on its own; they never talk to each other, only to the controller.`, x: `The group has less capacity and waits grow, but nothing else changes.` },
      { id: 'hw', l: 'Motor and doors', kind: 'external', c: 0, r: 2, d: `Executes commands and reports events: "level with floor 6", "doors closed", "door timer ended".`, x: `The car is out of service. Lost events are the dangerous part, so the car also checks its position against a timeout.` },
      { id: 'stops', l: 'Stop sets\nup and down', kind: 'cache', c: 1, r: 2, d: `Two sorted sets of floors. "Is there any stop above me?" is one call, which is all the elevator algorithm needs.`, x: `They live inside the car's memory. After a restart they are empty, and passengers press their buttons again.` },
      { id: 'sensors', l: 'Load and door\nsensors', kind: 'external', c: 2, r: 2, d: `Report the weight in the car and whether something blocks the doors.`, x: `The car must assume the worst: treat a missing load reading as overload and stay at the floor with doors open.` },
      { id: 'safety', l: 'Safety circuit\n(hardware)', kind: 'external', c: 0, r: 3, d: `A hardware layer below the software. The motor cannot run unless every door lock reports closed.`, x: `It fails safe: the car stops and does not move until it is repaired. Software rules are the second line, never the only one.` }
    ],
    edges: [['hall', 'ctrl', 'floor, dir'], ['ctrl', 'policy', 'cost per car'], ['ctrl', 'car1', 'assign'], ['ctrl', 'car2', 'assign'], ['carbtn', 'car1', 'floor'], ['car1', 'stops', 'add, next'], ['car1', 'hw', 'move, doors'], ['sensors', 'car1', 'load, block'], ['hw', 'safety', 'interlock']],
    flows: [
      { n: 'Someone on floor 7 presses up', steps: [['hall', 'ctrl', 'A landing call arrives: floor 7, up.'], ['ctrl', 'policy', 'Car 1 is idle at floor 2: cost 5 floors. Car 2 is going down at 12 with three stops: much higher. Car 1 wins.'], ['ctrl', 'car1', 'The call is given to car 1 and recorded in the assignment map.'], ['car1', 'stops', '7 goes into the up set. The car was idle, so it decides to move up.'], ['car1', 'hw', 'Doors are already closed, so the car sends "start moving up".'], ['hw', 'safety', 'The motor runs only because every door lock reports closed.'], ['car1', 'hw', 'At floor 7 the car is told "level with 7". 7 is in the up set, so it stops and opens.']] },
      { n: 'A passenger rides to 12', steps: [['carbtn', 'car1', 'Inside, the passenger presses 12.'], ['car1', 'stops', '12 is above floor 7, so it goes into the up set.'], ['sensors', 'car1', 'Load is 75 kg, far below the limit. When the door timer ends, nothing blocks the doors.'], ['car1', 'hw', 'Close the doors. When "doors closed" arrives, there is a stop above, so keep going up.'], ['car1', 'stops', 'At 12 the stop is removed. Nothing is above and nothing below, so the car becomes idle.']] },
      { n: 'The car is overloaded', steps: [['sensors', 'car1', 'At the lobby, 15 people get in. Load is 1,080 kg, over the 1,000 kg limit.'], ['car1', 'hw', 'The door timer ends, but the car keeps the doors open and sounds the buzzer. It cannot move.'], ['ctrl', 'policy', 'While the car is nearly full, its cost for any new landing call is infinite.'], ['ctrl', 'car2', 'Landing calls that car 1 had promised on the way are moved to car 2.'], ['sensors', 'car1', 'Two people step out: 930 kg. The doors may close and the car leaves with its car calls.']] }
    ]
  },
  deep: [
    { t: 'The car as a state machine', h: `<p>A car is in one of four states: <b>idle</b>, <b>moving up</b>, <b>moving down</b> or <b>doors open</b>. Events move it between them. The table is the design; the code just follows it.</p><table><thead><tr><th>State</th><th>Event</th><th>Next</th></tr></thead><tbody><tr><td>Idle</td><td>A stop is added above or below</td><td>Moving up or down</td></tr><tr><td>Moving</td><td>Level with a floor that is a stop</td><td>Doors open</td></tr><tr><td>Doors open</td><td>Timer ends, blocked or overloaded</td><td>Doors open (again)</td></tr><tr><td>Doors open</td><td>Doors closed</td><td>Moving, or idle if no stops</td></tr></tbody></table><p>Three things to notice. There is <b>no path from "doors open" to "moving"</b> without the "doors closed" event, so the safety rule is built into the shape of the machine. Every method is <code>synchronized</code>, because button presses and hardware events arrive on different threads and must be handled one at a time. And the car stops for a landing call only when going in the direction the caller wants, or when it is turning round there anyway. That is why there are two stop sets.</p><p>In a real drive the decision to stop is made a little before the floor, to leave room to slow down. Here "level with floor f" stands in for that moment.</p>`, code: `import java.util.TreeSet;

enum Direction { UP, DOWN }

interface CarHardware {                  // the real motor and doors, or a fake in tests
  void startMoving(Direction d);
  void stop();
  void openDoors();                      // the hardware starts a door timer
  void closeDoors();
}

final class Car {
  enum State { IDLE, MOVING_UP, MOVING_DOWN, DOORS_OPEN }

  private final CarHardware hw;
  private final int maxLoadKg;
  private final TreeSet<Integer> up = new TreeSet<>(), down = new TreeSet<>();
  private State state = State.IDLE;
  private Direction dir = Direction.UP;  // the direction being served
  private int floor, loadKg;
  private boolean inService = true;

  Car(CarHardware hw, int maxLoadKg) { this.hw = hw; this.maxLoadKg = maxLoadKg; }

  synchronized void carCall(int f) {     // a button inside the car
    if (f == floor) return;              // already here
    (f > floor ? up : down).add(f);
    if (state == State.IDLE) depart();
  }

  synchronized void hallCall(int f, Direction d) {   // given by the controller
    if (f == floor && state == State.IDLE) { dir = d; openDoors(); return; }
    if (f == floor && state == State.DOORS_OPEN && d == dir) return;  // open already
    (d == Direction.UP ? up : down).add(f);
    if (state == State.IDLE) depart();
  }

  synchronized void onFloor(int f) {     // hardware: level with floor f
    floor = f;
    if (shouldStopHere()) { hw.stop(); openDoors(); }
  }

  synchronized void onDoorTimer(boolean blocked) {   // doors open long enough
    if (state != State.DOORS_OPEN) return;
    if (blocked || loadKg > maxLoadKg) { hw.openDoors(); return; }  // stay open
    hw.closeDoors();
  }

  synchronized void onDoorsClosed() { depart(); }    // doors shut and locked
  synchronized void onLoad(int kg) { loadKg = kg; }
  synchronized void setInService(boolean on) { inService = on; }  // maintenance, fire

  private boolean shouldStopHere() {     // our direction, or the turning point
    return dir == Direction.UP
        ? up.contains(floor) || (down.contains(floor) && !anyAbove())
        : down.contains(floor) || (up.contains(floor) && !anyBelow());
  }

  private void openDoors() {
    TreeSet<Integer> mine = dir == Direction.UP ? up : down;
    TreeSet<Integer> other = dir == Direction.UP ? down : up;
    mine.remove(floor);
    if (other.contains(floor) && !(dir == Direction.UP ? anyAbove() : anyBelow())) {
      dir = dir == Direction.UP ? Direction.DOWN : Direction.UP;   // turning round here
      other.remove(floor);
    }
    state = State.DOORS_OPEN;
    hw.openDoors();
  }

  private void depart() {                // LOOK: keep going while work lies ahead
    boolean above = anyAbove(), below = anyBelow();
    if (!above && !below) {
      state = State.IDLE;
      if (up.contains(floor) || down.contains(floor)) {   // a call here, other way
        dir = up.contains(floor) ? Direction.UP : Direction.DOWN;
        openDoors();
      }
      return;
    }
    if (dir == Direction.UP && !above) dir = Direction.DOWN;
    else if (dir == Direction.DOWN && !below) dir = Direction.UP;
    state = dir == Direction.UP ? State.MOVING_UP : State.MOVING_DOWN;
    hw.startMoving(dir);
  }

  private boolean anyAbove() { return up.higher(floor) != null || down.higher(floor) != null; }
  private boolean anyBelow() { return up.lower(floor) != null || down.lower(floor) != null; }
}` },
    { t: 'Three scheduling rules, one worked example', h: `<p>One car is at floor 5, going up, with a passenger who pressed 9. Calls are waiting for floors 4, 7 and 2. Assume 2 seconds per floor and 10 seconds per stop.</p><table><thead><tr><th>Rule</th><th>Order</th><th>Floors</th><th>Total time</th><th>Rider to 9 arrives</th></tr></thead><tbody><tr><td>First come, first served</td><td>9, 4, 7, 2</td><td>17</td><td>74 s</td><td>8 s</td></tr><tr><td>Nearest first</td><td>4, 2, 7, 9</td><td>10</td><td>60 s</td><td>50 s</td></tr><tr><td>LOOK</td><td>7, 9, 4, 2</td><td>11</td><td>62 s</td><td>18 s</td></tr></tbody></table><p><b>First come, first served</b> is fair to whoever pressed first and wasteful for everyone else. <b>Nearest first</b> travels least here, but the rider to 9 is carried down to floor 2 first. Worse, in a busy building new calls near the car keep winning, and a far floor can wait for ever. Disk drives have the same problem, where this rule is called "shortest seek first", and the same cure.</p><p><b>SCAN</b>, the original "elevator algorithm" from disk scheduling, sweeps to the very end in one direction, then back. <b>LOOK</b> is the version that turns round at the last request instead of the last floor; real lifts behave like LOOK. Its promise is simple: once the car passes you going your way, it comes back within one round trip. That bounds the wait, which is the requirement we were given. It is slightly worse than nearest-first on average and much better at the worst case.</p>` },
    { t: 'The controller: which car answers a landing call', h: `<p>With several cars, each landing call must go to exactly one of them. Sending all of them wastes trips; letting any car take it makes two cars arrive together.</p><p>The obvious rule, <b>nearest car</b>, is wrong as soon as cars move. A car one floor away but moving away may need two minutes to come back. A better rule asks each car for a <b>cost</b>: roughly how long until it could stop here going the right way.</p><ul><li>An idle car: the distance.</li><li>A car moving towards the floor in the caller's direction: the distance, plus the stops on the way.</li><li>Anything else: the distance to where it turns round, and back.</li><li>Each stop adds 5, because a stop costs about as much as 5 floors.</li><li>A car out of service or nearly full: infinite.</li></ul><p>The estimate only has to rank cars sensibly; it does not need to be exact. Industrial systems use richer versions of the same idea, including estimated arrival times and penalties for delaying passengers already in the car.</p><p>The controller keeps a map of which car promised which call. When a car fills up, breaks down or is recalled, its calls go back through the same function. Between asking for costs and assigning, a car's state can change; that is acceptable, because assignments are revisited anyway.</p>`, code: `// In Car: a rough estimate in "floors". Lower is better.
synchronized int cost(int f, Direction d) {
  if (!inService || loadKg > maxLoadKg * 8 / 10) return Integer.MAX_VALUE;
  int stops = up.size() + down.size();
  if (state == State.IDLE) return Math.abs(floor - f);
  boolean moving = state != State.DOORS_OPEN;
  int gap = d == Direction.UP ? f - floor : floor - f;    // > 0: f lies ahead
  boolean onTheWay = dir == d && (moving ? gap > 0 : gap >= 0);
  int turn = floor;                                       // where it turns round
  for (int s : up)   turn = dir == Direction.UP ? Math.max(turn, s) : Math.min(turn, s);
  for (int s : down) turn = dir == Direction.UP ? Math.max(turn, s) : Math.min(turn, s);
  int distance = onTheWay ? gap : Math.abs(turn - floor) + Math.abs(turn - f);
  return distance + 5 * stops;                            // a stop costs about 5 floors
}

final class Controller {                                  // needs java.util.List
  private final List<Car> cars;
  Controller(List<Car> cars) { this.cars = List.copyOf(cars); }

  void hallCall(int floor, Direction d) {
    Car best = null;
    int bestCost = Integer.MAX_VALUE;
    for (Car c : cars) {
      int cost = c.cost(floor, d);
      if (cost < bestCost) { best = c; bestCost = cost; }
    }
    if (best != null) best.hallCall(floor, d);   // null: no car can serve now; retry later
  }
}` },
    { t: 'Safety rules and overload', h: `<p>Safety comes in layers, and software is not the bottom one.</p><ul><li><b>Hardware.</b> Real lifts have a safety circuit: the motor cannot run unless every door lock reports closed, plus mechanical brakes that hold the car if it moves too fast. These work even if the software is wrong.</li><li><b>The state machine.</b> There is no transition from "doors open" to "moving" except through "doors closed". The test fake also fails on any command that would break the rule, so a bug is caught in a test long before it reaches the hardware.</li><li><b>Doors.</b> If something blocks them, they open again and the timer restarts. A door that keeps being blocked should eventually close slowly with a warning, which real systems call nudging.</li><li><b>Overload.</b> Above the limit, the doors stay open and a buzzer sounds; the car will not leave. Above about 80%, the car stops taking landing calls, because stopping for people who cannot get in wastes everyone's time. Destination-dispatch systems use the same load signal to skip stops.</li><li><b>Fire recall.</b> On an alarm, a car drops its stops, goes to the designated floor, opens and stays there for firefighters. Landing calls are ignored and the controller reassigns them.</li><li><b>Maintenance.</b> The car leaves the group: its cost becomes infinite and its promised calls move to other cars.</li></ul><p>When in doubt, the safe state is "stopped at a floor with doors open". A missing load reading or a lost event should lead there, never to "keep going".</p>` },
    { t: 'Testing a state machine', h: `<p>A state machine is one of the easiest things to test well, if it never touches real hardware or the real clock directly. Our <code>Car</code> only talks to a <code>CarHardware</code> interface, so a test can pass in a fake that records every command and refuses unsafe ones.</p><p>Write three kinds of test:</p><ol><li><b>Scenarios.</b> Feed a short script of events and compare the log, as below: the car goes up to 5, ignores the call for 1 that was pressed behind it, then comes back down. Each row of the transition table deserves at least one.</li><li><b>Invariants on every event.</b> The fake checks "never move with doors open" and "never open while moving" on every command, in every test, for free.</li><li><b>Random simulation.</b> Generate thousands of random calls and events with a fixed seed, run them in simulated time, and check that every call is served within a bound. This is how starvation and stuck states are found, because nobody writes a scenario for the case they did not think of. The fixed seed makes any failure repeatable.</li></ol><p>Also test the boring cases: a call for the floor the car is standing at, two presses of the same button, a load sensor that stops reporting. The bugs live there.</p>`, code: `// needs java.util.*, JUnit 5 (@Test) and its static assertEquals
final class FakeHardware implements CarHardware {
  final List<String> log = new ArrayList<>();
  private boolean doorsOpen, moving;
  public void startMoving(Direction d) {
    if (doorsOpen) throw new AssertionError("moving with doors open");
    moving = true; log.add("move " + d);
  }
  public void stop() { moving = false; log.add("stop"); }
  public void openDoors() {
    if (moving) throw new AssertionError("doors opened while moving");
    doorsOpen = true; log.add("open");
  }
  public void closeDoors() { doorsOpen = false; log.add("close"); }
}

@Test void goesUpFirstThenComesBackForTheFloorBehind() {
  FakeHardware hw = new FakeHardware();
  Car car = new Car(hw, 1000);           // idle at floor 0
  car.carCall(5);                        // starts moving up
  car.onFloor(1); car.onFloor(2);
  car.carCall(1);                        // behind us: wait for the way back
  car.onFloor(3); car.onFloor(4); car.onFloor(5);   // stop at 5
  car.onDoorTimer(false); car.onDoorsClosed();      // turn round
  car.onFloor(4); car.onFloor(3); car.onFloor(2); car.onFloor(1);
  assertEquals(List.of("move UP", "stop", "open", "close",
                       "move DOWN", "stop", "open"), hw.log);
}` }
  ],
  decisions: [
    { q: `In what order does one car serve its stops?`, options: [{ n: 'First come, first served', good: 'Simple and predictable.', bad: 'Zigzags, and passes floors without stopping.' }, { n: 'Nearest stop first', good: 'Least travel in the short run.', bad: 'Riders go the wrong way first, and far floors can starve.' }, { n: 'LOOK (elevator algorithm)', good: 'Bounded wait, nobody travels away from their floor.', bad: 'Slightly more travel than nearest-first on average.' }], pick: 2, why: `The requirement said nobody should wait more than about 2 minutes. LOOK guarantees a bound; nearest-first does not.`, flip: `For a robot or a disk with no passengers inside and light load, nearest-first with an age limit on old requests can be better.` },
    { q: `Which car answers a landing call?`, options: [{ n: 'Nearest car', good: 'Easy to explain.', bad: 'Ignores direction and stops, so it often picks a car moving away.' }, { n: 'Lowest estimated cost', good: 'Accounts for direction, turns and stops.', bad: 'Needs a tuned cost function.' }, { n: 'Round robin', good: 'Spreads work evenly.', bad: 'Ignores where the cars are.' }], pick: 1, why: `It is still cheap to compute, and it captures the two things that really cost time: turning round and stopping.`, flip: `With one or two cars in a small building, nearest idle car plus LOOK is good enough and easier to explain to the building owner.` },
    { q: `How do cars handle events from many threads?`, options: [{ n: 'synchronized methods on each car', good: 'Simple, and correct for a few events per second.', bad: 'A slow hardware call inside a method blocks the others.' }, { n: 'One event queue and one thread per car', good: 'Events are handled strictly in order; no locks in the logic.', bad: 'A queue to size and watch; a full queue needs a rule.' }], pick: 0, why: `Each car sees a handful of events per second, and every method is a few comparisons.`, flip: `If hardware calls can block, move to one queue per car so the logic never waits on the motor. Put a limit on the queue and drop repeated button presses first; see [[backpressure]].` }
  ],
  failures: [
    { if: `A door event is lost and the car thinks the doors are still open.`, then: `It never departs, which is safe but useless. A timeout on each state notices "doors open for 3 minutes" and asks the hardware for the real door status, or takes the car out of service.` },
    { if: `A car breaks down with three landing calls assigned to it.`, then: `The controller sees it as out of service, takes its calls from the assignment map and runs each through the cost function again. Without that map, those people wait for ever.` },
    { if: `Rush hour: 200 people arrive in the lobby in 5 minutes.`, then: `Every car fills at the lobby and stops on many floors. Park idle cars at the lobby before the rush, and consider serving zones of floors per car. Destination keypads help most here.` },
    { if: `The group controller crashes.`, then: `Cars finish their current stops and keep serving car calls. New landing calls are unanswered until a standby controller takes over, so a real installation runs two.` },
    { if: `The load sensor stops reporting.`, then: `The car cannot know if it is overloaded. Treat a missing reading as overload: stay at the floor with doors open and report a fault.` },
    { if: `Someone presses every button in an empty car.`, then: `LOOK serves them all in one sweep. A smart car notices "no weight, many calls" and cancels them; some real lifts do.` }
  ],
  mistakes: [
    { m: `Jumping into classes for Button, Floor and Door before deciding the scheduling rule.`, fix: `Start with states and the stop order. Buttons and doors are details that plug into those decisions.` },
    { m: `Keeping one set of stops for both directions.`, fix: `A person who pressed down must not be picked up by a car going up. Keep up and down stops separately.` },
    { m: `Picking the nearest car.`, fix: `Account for direction, turns and stops. A car one floor away but moving away may be the worst choice.` },
    { m: `Letting software be the only safety layer.`, fix: `Say that hardware interlocks exist and that the software's job is to never ask for something unsafe.` },
    { m: `Testing with real time and sleeps.`, fix: `Drive the car with events and a fake clock. Tests become fast and repeatable.` },
    { m: `Forgetting overload, obstruction and out-of-service.`, fix: `List the special modes while clarifying. Each one is a state or a rule, and adding them late is messy.` }
  ],
  lld: {
    zoom: `This page is already about code, so here we look at the <b>group controller</b> as it runs in the building's control cabinet, wired to 20 landing panels, four car drives and the fire alarm. The deep dive gave us the <code>Car</code> state machine and a ten-line controller that forgets every promise. A real controller must remember which car promised which landing, move calls when a car fills up or is taken out of service, keep landing lamps right, retry calls that no car can take, and do all this while button presses and car events arrive on different threads. The <code>Car</code> keeps its LOOK logic; the cost function moves into a swappable policy.`,
    flow: [
      `A landing panel calls <code>GroupController.hallCall(7, UP)</code> on its own thread. The controller does not do the work there: it puts the task on its single <b>event loop</b> thread and returns at once.`,
      `On the loop, <code>assign</code> ignores the press if <code>HallCall(7, UP)</code> is already promised (the lamp is on). Otherwise it lights the lamp through <code>HallLamps</code>.`,
      `It asks each car for a <code>CarStatus</code>, a copied snapshot, and gives each to <code>DispatchPolicy.cost</code>. The cheapest car wins, is written into <code>assigned</code>, and receives <code>car.hallCall(7, UP)</code>.`,
      `If every car reports an infinite cost (all full or out of service), the call goes into <code>waiting</code>. A timer on the loop retries waiting calls every 2 seconds.`,
      `When a car opens its doors at 7 going up, it calls <code>CarListener.hallCallServed</code>. The controller clears the lamp and removes the promise. If a <em>different</em> car had promised it, that car is told to cancel the stop.`,
      `When a car goes above 80% load, is taken out of service or is recalled for fire, it calls <code>cannotServe</code>. The controller asks it to give back each promised call with <code>cancelHallCall</code> and assigns those calls again, unless the car is already arriving there.`
    ],
    classes: [
      { n: 'GroupController', kind: 'class', is: 'CarListener', role: `The manager in the lobby. Keeps the promises and moves them when things change. All its state is touched by one thread only, so it needs no locks.`, has: ['List<Car> cars', 'DispatchPolicy policy', 'HallLamps lamps', 'ScheduledExecutorService loop', 'Map<HallCall, Car> assigned', 'Set<HallCall> waiting'], does: ['void attach(Car car)', 'void hallCall(int floor, Direction d)', 'void hallCallServed(Car car, HallCall call)', 'void cannotServe(Car car)'] },
      { n: 'HallCall', kind: 'record', role: `A pressed landing button: a floor and a direction. A record, so two presses of the same button are equal and one map key.`, has: ['int floor', 'Direction dir'] },
      { n: 'Car', kind: 'class', role: `The deep dive's state machine, plus three things: it reports to a listener, it can return a snapshot of itself, and it can give a landing call back.`, has: ['int id', 'CarListener listener', 'Set<Integer> carCalls', '(and the deep dive fields)'], does: ['CarStatus status()', 'boolean cancelHallCall(HallCall c)', '(and the deep dive methods)'] },
      { n: 'CarStatus', kind: 'record', role: `An immutable copy of one car at one moment. The controller compares four of these without holding any car's lock.`, has: ['int id', 'Car.State state', 'Direction dir', 'int floor', 'int loadPercent', 'boolean inService', 'SortedSet<Integer> up', 'SortedSet<Integer> down'] },
      { n: 'DispatchPolicy', kind: 'interface', role: `"How expensive is it for this car to answer this call?" <code>LookCostPolicy</code> is the deep dive's cost function, now reading a <code>CarStatus</code>. Lower wins; <code>Integer.MAX_VALUE</code> means "cannot".`, does: ['int cost(CarStatus car, HallCall call)'] },
      { n: 'CarListener', kind: 'interface', role: `How a car talks upward without knowing who listens. Implementations must return at once, because the car calls it while holding its own lock.`, does: ['void hallCallServed(Car car, HallCall call)', 'void cannotServe(Car car)'] },
      { n: 'HallLamps', kind: 'interface', role: `The lights in the landing buttons. A lit button tells people "a car is coming", so it must go off exactly when the call is served.`, does: ['void light(HallCall call)', 'void clear(HallCall call)'] }
    ],
    patterns: [
      { p: '[[behavioural-patterns|Strategy]]', where: 'DispatchPolicy, with LookCostPolicy', why: `The decision "which car answers" is the part a building owner tunes, and the twists change it most: zones for a 60-floor tower, destinations for keypads. A new policy changes no other class.` },
      { p: '[[behavioural-patterns|Observer]]', where: 'CarListener, implemented by GroupController', why: `A car must report "served" and "cannot serve" without depending on the controller class. Tests pass a listener that records events.` },
      { p: 'Event loop (single-threaded actor)', where: 'GroupController.loop', why: `Buttons, four cars and a timer all change the assignment map. One thread applying events one by one removes every race in it, and removes the lock-ordering trap between controller and car.` }
    ],
    code: { lang: 'Java 21', src: `public final class GroupController implements CarListener {
  private final DispatchPolicy policy;
  private final HallLamps lamps;
  private final ScheduledExecutorService loop;    // ONE thread: newSingleThreadScheduledExecutor()
  // Touched only on the loop thread, so plain collections are enough.
  private final List<Car> cars = new ArrayList<>();
  private final Map<HallCall, Car> assigned = new HashMap<>();
  private final Set<HallCall> waiting = new LinkedHashSet<>();

  public GroupController(DispatchPolicy policy, HallLamps lamps, ScheduledExecutorService loop) {
    this.policy = policy; this.lamps = lamps; this.loop = loop;
    loop.scheduleAtFixedRate(this::retryWaiting, 2, 2, TimeUnit.SECONDS);
  }

  // Public methods may be called from any thread. They only queue work.
  public void attach(Car car)                   { loop.execute(() -> cars.add(car)); }
  public void hallCall(int floor, Direction d)  { loop.execute(() -> assign(new HallCall(floor, d))); }
  @Override public void cannotServe(Car car)    { loop.execute(() -> reassignAllOf(car)); }

  @Override public void hallCallServed(Car car, HallCall call) {
    loop.execute(() -> {
      Car promised = assigned.remove(call);
      if (promised == null) return;              // nobody was waiting there
      lamps.clear(call);
      if (promised != car) promised.cancelHallCall(call);   // another car picked them up
    });
  }

  private void assign(HallCall call) {
    if (assigned.containsKey(call)) return;      // pressed again: the lamp is already on
    lamps.light(call);
    Car best = null;
    int bestCost = Integer.MAX_VALUE;
    for (Car c : cars) {
      int cost = policy.cost(c.status(), call);  // a snapshot: no car lock held while comparing
      if (cost < bestCost) { best = c; bestCost = cost; }
    }
    if (best == null) { waiting.add(call); return; }   // all full or out: retry in 2 s
    waiting.remove(call);
    assigned.put(call, best);
    best.hallCall(call.floor(), call.dir());
  }

  private void reassignAllOf(Car car) {
    List<HallCall> mine = new ArrayList<>();
    assigned.forEach((call, c) -> { if (c == car) mine.add(call); });
    for (HallCall call : mine) {
      if (!car.cancelHallCall(call)) continue;   // it is arriving there now: keep the promise
      assigned.remove(call);
      assign(call);                              // its cost is now MAX, so another car wins
    }
  }

  private void retryWaiting() {
    for (HallCall call : List.copyOf(waiting)) assign(call);
  }
}

public record HallCall(int floor, Direction dir) {}

public interface DispatchPolicy { int cost(CarStatus car, HallCall call); }

public interface CarListener {                   // must return at once: called under the car's lock
  void hallCallServed(Car car, HallCall call);
  void cannotServe(Car car);
}

// ---- Additions to the deep dive's Car. The constructor also takes an id and a CarListener.
private final Set<Integer> carCalls = new HashSet<>();   // carCall(f) also does carCalls.add(f)

synchronized CarStatus status() {               // a copy, safe to read on another thread
  return new CarStatus(id, state, dir, floor, loadKg * 100 / maxLoadKg, inService,
                       new TreeSet<>(up), new TreeSet<>(down));
}

/** Gives a landing call back. Refused while the car is one floor away and still coming. */
synchronized boolean cancelHallCall(HallCall c) {
  boolean coming = inService && state != State.IDLE && Math.abs(floor - c.floor()) <= 1;
  if (coming) return false;
  if (!carCalls.contains(c.floor()))             // a passenger still wants to get out there
    (c.dir() == Direction.UP ? up : down).remove(c.floor());
  return true;
}

// At the end of openDoors():
//   carCalls.remove(floor);
//   listener.hallCallServed(this, new HallCall(floor, dir));   // dir after any turn
// In onLoad() and setInService():
//   if (!inService || loadKg > maxLoadKg * 8 / 10) listener.cannotServe(this);` },
    conc: `<p>Three kinds of thread meet here: landing panels, the four cars' hardware events, and the retry timer. Two different rules keep them apart.</p><p><b>The controller is single-threaded.</b> Every public method only puts a task on <code>loop</code>. The map, the waiting set and the list of cars are read and written by that one thread, so plain <code>HashMap</code> is correct and there is nothing to lock.</p><p><b>Each car locks itself</b>, as in the deep dive. The danger is two locks taken in opposite orders: the car, holding its lock, calls the controller, while the controller calls <code>status()</code> on the car. If both blocked, they would wait for ever. Here they never block: the car's call to the listener only queues a task, and the loop takes a car's lock briefly to copy a <code>CarStatus</code>. A rule worth saying aloud: never call outside code that may block while you hold a lock.</p><p>The snapshot can be out of date a moment later; assignments are revisited, so that is fine.</p>`,
    extend: `<p>Destination keypads (first twist) change the input and the policy: a new <code>DestinationCall</code> record and a policy that groups people by floor. Zones for the 60-floor tower are a policy that returns <code>MAX_VALUE</code> for floors outside a car's zone. Neither touches <code>Car</code>. That is the open/closed idea from [[solid]], and it works because the policy sees only a <code>CarStatus</code>.</p><p>The network twist fits too: a car on another computer becomes a proxy object with the same methods, and a heartbeat timer on the loop calls <code>cannotServe</code> when beats stop. The reassignment code is already there.</p><p>What we did not do: make the car's states into separate State classes. Four states and a short table read better as one class with a switch-like flow, as the deep dive shows.</p>`,
    test: `<p>The loop is passed into the constructor, so a test can pass a small fake executor that runs each task at once on the test thread and runs the retry when the test says "2 seconds passed". Then use fake cars (or real <code>Car</code>s on the deep dive's <code>FakeHardware</code>), a fake <code>HallLamps</code> that records calls, and a policy that returns fixed costs.</p><ul><li>Two presses of 7 up: one lamp, one assignment.</li><li>The cheapest car gets the call; a car at <code>MAX_VALUE</code> never does.</li><li>All cars full: the call waits, and is assigned on the next retry after one car empties.</li><li>A car taken out of service: its calls move to another car, and the lamps stay on.</li><li>Car B stops at 7 going up while car A had promised it: lamp off, and A's stop cancelled.</li></ul><p>Then run the random simulation from the deep dive with the real loop, and add one invariant: every lit lamp has exactly one promise or is waiting.</p>`
  },
  twists: [
    { q: `Now the building installs destination keypads: people type their floor on the landing.`, a: `Go back to the clarifying question about buttons and to the decision about which car answers. The controller now knows destinations before anyone boards, so it can group people going to the same floors into the same car and give fewer stops per trip. The answer must be immediate and final: the screen says "car C", and the person walks there, so reassignment mostly disappears. Car buttons disappear. The cost function grows to include every destination. Each car's state machine and LOOK order stay the same.` },
    { q: `Now it is a 60-floor tower with a heavy morning rush.`, a: `Go back to the estimate: with 10 seconds per stop, a car stopping on 15 floors spends most of its trip with doors open. Split floors into zones, so some cars serve floors 2 to 20 only and others run express to 21 to 40, then stop there. Park idle cars at the lobby before the rush. The cost function gains a zone check. The state machine, LOOK and the safety rules stay as they are; this is a controller change.` },
    { q: `Now each car has its own computer, and they talk to the controller over a network that can fail.`, a: `Go back to the failure "the group controller crashes". The controller can no longer assume a car is there just because it was there a second ago. Cars send a heartbeat every second; after a few missed beats the controller reassigns that car's landing calls. A car that loses the controller keeps serving its own car calls and the stops it already has. Assignments may now be duplicated briefly, and that is acceptable. See [[heartbeats]].` }
  ],
  pitch: `I split it into two layers. Each car is a state machine with four states: idle, moving up, moving down and doors open. Hardware events drive it, and the only way from doors open to moving is through doors closed, which builds the main safety rule into its shape. A car keeps two sorted sets of stops, up and down, and follows LOOK: keep going while there is work ahead, then turn round. That bounds every wait, unlike nearest-first, which can starve a far floor. Above the cars, a group controller asks each car for a cost, roughly floors to travel plus five per stop, and gives each landing call to the cheapest. It records assignments so it can move calls when a car is full, broken or recalled. Overload keeps doors open, and hardware interlocks sit underneath everything. I would test it all in simulated time with a fake that rejects unsafe commands.`,
  asks: [
    { q: `Why not always go to the nearest request?`, a: `It travels least in the short run, but a rider may be carried the wrong way first, and in a busy building calls near the car keep winning while a far floor waits indefinitely. LOOK gives a bound: once the car passes you going your way, it is back within one round trip.` },
    { q: `What is the difference between SCAN and LOOK?`, a: `SCAN goes all the way to the end of the building before turning. LOOK turns at the last request. Real lifts do LOOK; driving to the roof for nobody would be silly.` },
    { q: `How do you stop a car going up from picking up someone who wants to go down?`, a: `Two stop sets. A down call on floor 7 is only in the down set, so a car going up stops there only if 7 is its turning point. Then it switches to down before opening, so the lantern shows the right direction.` },
    { q: `What if the controller assigns a call to a car and then a better car becomes free?`, a: `The assignment map lets me run the call through the cost function again. I would only move it if the gain is clear, say 10 seconds, and never once the first car is about to arrive, or calls would flip back and forth.` },
    { q: `How do you handle many events at once?`, a: `Each car handles its events one at a time, with synchronized methods here, or one queue and one thread per car in a bigger system. The controller never changes a car's fields directly; it only calls its methods.` },
    { q: `How do you know the scheduling rule is good?`, a: `Simulation. I replay a morning rush, lunch and an evening rush, and compare average and longest wait and trip time for each rule. I keep the random seed so I can rerun any bad case.` }
  ],
  quiz: [
    { q: `A car at floor 5 is going up with a rider to 9. Calls wait at 4 and 7. Under LOOK, where does it stop next?`, o: ['4', '7', '9', 'At the floor that was pressed first'], a: 1, why: `LOOK keeps going in the current direction while there are stops ahead. 7 is the next stop above 5.` },
    { q: `Why can "nearest request first" leave someone waiting for ever?`, o: ['New calls near the car keep winning over an old call far away', 'It ignores car calls', 'It only works with one car', 'It needs too much memory'], a: 0, why: `Each decision looks only at distance, so a steady stream of nearby calls can postpone a distant one indefinitely. That is starvation.` },
    { q: `What does LOOK do differently from SCAN?`, o: ['It serves requests in arrival order', 'It never changes direction', 'It turns round at the last request, not at the last floor', 'It always returns to the lobby'], a: 2, why: `SCAN sweeps to the end. LOOK only goes as far as the furthest request, which saves pointless travel.` },
    { q: `The load sensor reports 1,080 kg in a car rated for 1,000 kg. What should the car do?`, o: ['Leave and skip landing calls', 'Close the doors slowly', 'Ask the controller for permission', 'Keep the doors open, sound the buzzer, and not move'], a: 3, why: `Overload is a safety rule. The safe state is stopped at a floor with doors open until enough weight leaves.` },
    { q: `Landing call: floor 8, up. Car A is at 7 going down with stops at 3 and 1. Car B is idle at 2. Car C is at 4 going up with one stop at 6. With our cost function, which car gets it?`, o: ['Car A, it is the closest', 'Car B', 'Car C', 'All three'], a: 1, why: `A must go down to 1 and back: about 13 floors plus 2 stops. B: 6 floors, cost 6. C: 4 floors plus one stop, cost 9. The nearest car is the worst choice.` },
    { q: `Which check belongs in the fake hardware used by every test?`, o: ['Refuse to start moving while the doors are open', 'Sleep 2 seconds per floor', 'Print each command', 'Count the passengers'], a: 0, why: `Putting the safety invariant in the fake checks it in every test, on every event, without writing it again each time.` }
  ],
  recap: [`Split a control problem into a state machine per device and a coordinator above them.`, `Draw the transition table first. A safety rule is strongest when it is part of the shape of the machine.`, `Scheduling is a trade-off between the average and the worst case. Say which one the requirement protects.`, `"Nearest" is a weak rule whenever things move. Estimate the real cost.`, `Keep a record of promises, so they can be moved when something fails.`, `Software is the second safety layer, never the only one.`, `Put hardware and time behind interfaces, and test in simulated time.`],
  sources: [
    { t: 'Wikipedia: Elevator algorithm (SCAN), and starvation in shortest seek first', u: 'https://en.wikipedia.org/wiki/Elevator_algorithm' },
    { t: 'Wikipedia: LOOK algorithm', u: 'https://en.wikipedia.org/wiki/LOOK_algorithm' },
    { t: 'Wikipedia: Destination dispatch', u: 'https://en.wikipedia.org/wiki/Destination_dispatch' },
    { t: 'Refactoring Guru: State pattern', u: 'https://refactoring.guru/design-patterns/state' },
    { t: 'AlgoMaster: Design an elevator system (low-level design)', u: 'https://algomaster.io/learn/lld/design-elevator-system' },
    { t: 'Zhang et al.: Transformer networks for predictive group elevator control (arXiv)', u: 'https://arxiv.org/abs/2208.08948' }
  ]
});
