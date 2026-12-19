SD.q({
  id: 'di-framework',
  story: `A cook in a good restaurant does not drive to the farm in the morning. She finds clean vegetables, a sharp knife and a hot oven at her place, and she starts to cook. Somebody else took care of where these things come from. When she works in another kitchen, she gets other things, and her recipe stays the same. Dependency injection does this for your classes: each class says what it needs, and somebody else brings it.`,
  core: `A <b>dependency</b> is another object that your class needs to do its work. The idea of handing it in from outside is simple and needs no framework at all. The framework is a program that does the handing in for you. Its hard parts are: <b>working out the right order</b> to create a few hundred objects, noticing when two of them wait for each other, deciding how long each object lives, and failing with a message that a tired person can understand.`,
  clarify: [
    { q: `Which language and which kind of program?`, a: `Java, for a web server that runs for weeks.`, why: `Java can look at its own classes while it runs. This is called reflection, and it lets our container read what a constructor needs. In Go or C++ you would generate code instead.` },
    { q: `How do classes receive their dependencies?`, a: `Only through the constructor.`, why: `A constructor makes an incomplete object impossible. If something is missing, the object does not exist. With setters or fields it exists and fails later.` },
    { q: `How long do objects live?`, a: `Two kinds: one shared object for the whole program, or a new one each time.`, why: `These two cover most needs and teach the main trap. "One per web request" is a third kind that we can add later.` },
    { q: `When do we want to hear about a mistake?`, a: `When the program starts, and not at the first customer.`, why: `It means the container must check the complete plan before it says "ready". A release with a wiring error then never gets traffic.` },
    { q: `Will several threads ask for objects at once?`, a: `Yes, after the start.`, why: `If all shared objects are made before the first thread asks, we need no locks at all. A design decision makes a hard problem disappear.` },
    { q: `Can two classes need each other?`, a: `We refuse it, with a clear message.`, why: `Two classes that need each other are usually one class, or three. Refusing is easier and leads to better code.` }
  ],
  fr: [`Say which class to use for which interface.`, `Ask for an object and get it complete, with everything it needs.`, `Share one object, or make a new one each time.`, `At the start, report missing pieces and circles with the full path.`, `In a test, replace any piece with a fake one.`, `At the end, close what must be closed, in the right order.`],
  out: [`Finding classes by scanning the whole program`, `Adding behaviour around methods, such as transactions (Spring does this)`, `Reading configuration files`, `One object per web request`],
  nfr: [
    { k: 'Start time', v: 'Under 1 second for 500 classes, without the work of the classes themselves', why: 'Slow starts make every release and every test run slower.' },
    { k: 'Time to get a shared object', v: 'One lookup in a map', why: 'After the start, the container should hardly be used at all. The objects already hold each other.' },
    { k: 'Error messages', v: 'Each error names the class and the path that led to it', why: 'People meet a framework mostly when it complains. A bad message costs an hour each time.' },
    { k: 'Independence', v: 'Your classes do not mention the container', why: 'Then they can be tested with plain <code>new</code>, and you can change or remove the framework.' }
  ],
  noest: `<p>There is no traffic to estimate. The container does its work once, when the program starts. After that the objects call each other directly, and the container is asleep.</p><p>What you can measure is the start. Suppose a program has 500 classes with about 3 dependencies each. The container then follows about 1,500 arrows, calls 500 constructors by reflection, and does some lookups in a map. Together that is a few milliseconds. If your program needs 20 seconds to start, the reason is somewhere else: constructors that open connections, or a framework that searches thousands of files for classes.</p><p>So measure two things: the total start time, and the time of each constructor. Print the ten slowest. It is also worth counting the parameters of each constructor. When a class needs 9 others, the container is fine, but the class has too many jobs.</p>`,
  api: [
    { sig: `new Container.Builder()\n  .bind(OrderRepository.class, PostgresOrders.class, Scope.SINGLETON)`, d: `"When somebody needs an <code>OrderRepository</code>, give them this class." To <b>bind</b> means to connect a wish with a way to fulfil it. A singleton is an object that exists once and is shared.` },
    { sig: `  .instance(Config.class, config)`, d: `Uses an object that you made yourself. Good for settings, and for fakes in a test.` },
    { sig: `  .build()     // checks everything, creates all shared objects`, d: `The important moment. It either returns a container that works or throws an error that says what is wrong. There is no state in between.` },
    { sig: `<T> T get(Class<T> type)`, d: `Gives you a complete object. Call it <b>once</b>, at the very start of the program, for the outermost object. If you call it all over your code, you have only a hidden global variable.` },
    { sig: `void close()`, d: `Closes shared objects in the reverse order of their creation, so a service can still use its database while it finishes.` },
    { sig: `@Inject public OrderService(OrderRepository r, EmailSender s)`, d: `Needed only if a class has more than one public constructor. It marks the one that the container must use.` }
  ],
  data: [
    { t: 'recipes', store: 'Map from a type to a recipe', cols: [['type', 'Class', 'What someone asks for, often an interface'], ['constructor', 'Constructor', 'How to make it. Its parameters are the list of needs'], ['scope', 'SINGLETON or NEW_EACH_TIME', 'How long it lives']], why: `This is the plan of your whole program as data. Because it is data and not code, we can check it before we run it.` },
    { t: 'singletons', store: 'Map from a type to an object', cols: [['type', 'Class'], ['object', 'Object']], why: `The finished shared objects. It is filled completely while the container is built and never changes after that, so many threads can read it without a lock.` },
    { t: 'path', store: 'An ordered set that lives only during the check', cols: [['type', 'Class', 'The classes we are in the middle of, in order']], why: `If we meet a type that is already on the path, we have walked in a circle. The path itself is the error message: A needs B, B needs C, C needs A.` }
  ],
  evolve: [
    { n: 'Every class makes what it needs', how: `<code>OrderService</code> has a line <code>new PostgresOrders("jdbc:...")</code> inside. It is the most natural code to write, and for a small script nothing is wrong with it.`, breaks: `You want to test the rule "orders over 100 euros ship for free". The test needs a running database, because the service builds one itself. If ten classes do this, you also have ten database pools.` },
    { n: 'Hand things in, by hand', how: `The constructor of <code>OrderService</code> takes an <code>OrderRepository</code>. The <code>main</code> method creates everything in the right order and passes it on. This <b>is</b> dependency injection. It needs no library, and for a program with 30 classes it is often the best choice.`, breaks: `With 300 classes, <code>main</code> is 400 lines of <code>new</code>. Each new parameter changes it, and everybody gets merge conflicts in this one file. The order must be right too.` },
    { n: 'A map of small functions', how: `Keep a map from type to a function that makes the object: <code>OrderService.class → c -&gt; new OrderService(c.get(OrderRepository.class), ...)</code>. The order now takes care of itself, because each function asks for what it needs.`, breaks: `You still write one function per class, and it says nothing that the constructor does not say already. A missing piece appears only when somebody asks for it, perhaps two days after the release.` },
    { n: 'Read the constructor', how: `Reflection tells us the parameters of a constructor while the program runs. So the container needs only "this interface, this class". It looks at the parameters, gets each one in the same way, and then calls the constructor.`, breaks: `A needs B, and B needs A. The container runs around until the memory for calls is used up, and you see a <code>StackOverflowError</code> with a thousand lines. Two threads that ask at the same moment may also each create the "single" object.` },
    { n: 'Check everything first, then create', how: `<code>build()</code> walks through the complete plan before it makes anything. It finds missing pieces and circles, and names them. Then it creates all shared objects, in one thread. After that, nothing changes any more, and any number of threads can read.`, breaks: `A wiring error is still found when the program starts, and not when it is compiled. Tools such as Dagger check the plan in the compiler and write the code for you. Spring goes the other way and adds much more at run time.` }
  ],
  diagram: {
    nodes: [
      { id: 'main', l: 'main()', kind: 'client', c: 0, r: 0, d: `The start of your program. It describes the plan, builds the container, asks for one object and starts the server.`, x: `If it calls get in many other places too, your classes start to depend on the container.` },
      { id: 'builder', l: 'Builder', kind: 'service', c: 1, r: 0, d: `Collects the plan: which class for which interface. It can be changed. The finished container cannot.`, x: `If the plan could change later, every read would need a lock, and the check at the start would prove nothing.` },
      { id: 'box', l: 'Container', kind: 'service', c: 2, r: 0, d: `Checks the plan, creates objects in the right order and keeps the shared ones.`, x: `If it fails, the program does not start. That is the wish: the old version keeps running, and no customer is affected.` },
      { id: 'recipes', l: 'Recipes', kind: 'db', c: 3, r: 0, d: `A map from a type to its constructor and how long the object lives.`, x: `If an entry is missing, the check says: no recipe for X, needed by Y.` },
      { id: 'refl', l: 'Reflection', kind: 'external', c: 1, r: 1, d: `A part of Java that shows the parameters of a constructor and can call it.`, x: `It cannot use a class that is not public, or an interface. Report this when the class is bound.` },
      { id: 'made', l: 'Shared objects', kind: 'cache', c: 3, r: 1, d: `A map from a type to the finished object. It is full before the program accepts any work.`, x: `If it were filled later, by several threads, you could get two database pools.` },
      { id: 'ctrl', l: 'OrderController', kind: 'worker', c: 0, r: 3, d: `The outermost object. It is the only one that main asks for. Everything else comes along with it.`, x: `If nothing refers to a class, it is created for nothing. Remove it from the plan.` },
      { id: 'svc', l: 'OrderService', kind: 'worker', c: 1.5, r: 3, d: `Your business rules. It knows two interfaces and no concrete class. It does not know that a container exists.`, x: `If it were to call new for its own dependencies, you could not test it alone.` },
      { id: 'repo', l: 'PostgresOrders', kind: 'worker', c: 3, r: 2.5, d: `The real class behind the interface OrderRepository. In a test, a simple class with a list takes its place.`, x: `If its constructor throws an error, build() stops and shows the original reason.` },
      { id: 'mail', l: 'SmtpSender', kind: 'worker', c: 3, r: 3.5, d: `The real class behind the interface EmailSender.`, x: `In a test you put in a fake that only remembers the emails. No real person gets one.` },
      { id: 'conf', l: 'Config', kind: 'worker', c: 4, r: 3, d: `Addresses and passwords, read once in main and handed in as a finished object.`, x: `If it is missing, the error names both classes that need it.` }
    ],
    edges: [['main', 'builder', 'bind, build'], ['builder', 'box', 'creates'], ['box', 'recipes', 'look up'], ['box', 'refl', 'call new'], ['box', 'made', 'keep, reuse'], ['refl', 'ctrl', 'creates'], ['refl', 'svc', 'creates'], ['made', 'repo', 'holds'], ['ctrl', 'svc', 'uses'], ['svc', 'repo', 'uses'], ['svc', 'mail', 'uses'], ['repo', 'conf', 'uses'], ['mail', 'conf', 'uses']],
    flows: [
      { n: 'Check the plan', steps: [['main', 'builder', 'main binds its classes and calls build().'], ['builder', 'box', 'The builder hands over a copy of the plan. Nobody can change it any more.'], ['box', 'recipes', 'The container takes OrderController. It needs OrderService. The path is now: Controller, Service.'], ['box', 'recipes', 'OrderService needs a repository and a sender. Both have a recipe, so it follows them too.'], ['box', 'recipes', 'All arrows lead to something, and none of them comes back to the path. The plan is good.']] },
      { n: 'Create the objects', steps: [['box', 'recipes', 'The container starts with OrderController and sees that it needs OrderService first.'], ['box', 'made', 'Is OrderService ready? No. So it goes one step deeper, until it reaches Config, which is there already.'], ['made', 'repo', 'PostgresOrders is created with Config and stored as a shared object.'], ['refl', 'svc', 'With repository and sender ready, the constructor of OrderService is called.'], ['refl', 'ctrl', 'Last comes the controller. The order was never written down. It follows from the needs.']] },
      { n: 'Handle an order', steps: [['ctrl', 'svc', 'A web request arrives, and the controller calls its service. This is a normal method call.'], ['svc', 'repo', 'The service saves the order.'], ['svc', 'mail', 'It sends a confirmation. Look at the upper half of the picture: the container is not used at all.']] }
    ]
  },
  deep: [
    { t: 'A working container in about 100 lines', h: `<p>Read it from the bottom up. <code>Builder</code> collects the plan. The private constructor of <code>Container</code> first checks every type and then creates all shared objects. <code>get</code> is the heart: if the object is ready, return it. If not, get all the parameters first and then call the constructor.</p><p><code>get</code> calls itself. This is called <b>recursion</b>, and it is what finds the right order. To make a controller it must first get a service, and for this it must first get a repository. The deepest object is created first. You never write the order down.</p><p>Why is this safe for many threads, although it uses a simple <code>HashMap</code>? All writing happens inside the constructor, in one thread. The fields are <code>final</code>, and Java promises that other threads see such fields completely filled. After that, <code>get</code> on a shared object only reads, and <code>get</code> on a "new each time" object changes nothing in the container.</p><p>If one constructor fails in the middle, we close what was already opened. Otherwise a failed start would leave connections behind.</p>`, code: `import java.lang.annotation.*;
import java.lang.reflect.*;
import java.util.*;

@Retention(RetentionPolicy.RUNTIME) @interface Inject {}   // in real use: public, in its own file

public final class Container implements AutoCloseable {
  public enum Scope { SINGLETON, NEW_EACH_TIME }
  private record Recipe(Constructor<?> constructor, Scope scope) {}

  private final Map<Class<?>, Recipe> recipes;
  private final Map<Class<?>, Object> singletons;
  private final Deque<AutoCloseable> toClose = new ArrayDeque<>();

  private Container(Map<Class<?>, Recipe> recipes, Map<Class<?>, Object> ready) {
    this.recipes = recipes;
    this.singletons = ready;
    Set<Class<?>> done = new HashSet<>();
    for (Class<?> t : recipes.keySet()) check(t, new LinkedHashSet<>(), done);
    try {
      recipes.forEach((t, r) -> { if (r.scope() == Scope.SINGLETON) get(t); });
    } catch (RuntimeException e) { close(); throw e; }
  }

  private void check(Class<?> type, LinkedHashSet<Class<?>> path, Set<Class<?>> done) {
    if (singletons.containsKey(type) || done.contains(type)) return;
    Recipe r = recipes.get(type);
    if (r == null) throw new IllegalStateException("No recipe for " + type.getName() + ", needed by " + path);
    if (!path.add(type)) throw new IllegalStateException("Circle: " + path + " -> " + type.getName());
    for (Class<?> need : r.constructor().getParameterTypes()) check(need, path, done);
    path.remove(type);
    done.add(type);
  }

  public <T> T get(Class<T> type) {
    Object ready = singletons.get(type);
    if (ready != null) return type.cast(ready);
    Recipe r = recipes.get(type);
    if (r == null) throw new IllegalStateException("No recipe for " + type.getName());
    Class<?>[] needs = r.constructor().getParameterTypes();
    Object[] args = new Object[needs.length];
    for (int i = 0; i < needs.length; i++) args[i] = get(needs[i]);   // the deepest one first
    Object made;
    try {
      made = r.constructor().newInstance(args);
    } catch (InvocationTargetException e) {                           // its constructor failed
      throw new IllegalStateException("Could not create " + type.getName(), e.getCause());
    } catch (ReflectiveOperationException e) {
      throw new IllegalStateException("Could not call the constructor of " + type.getName(), e);
    }
    if (r.scope() == Scope.SINGLETON) {
      singletons.put(type, made);
      if (made instanceof AutoCloseable c) toClose.push(c);           // last in, first out
    }
    return type.cast(made);
  }

  @Override public void close() {
    while (!toClose.isEmpty()) {
      try { toClose.pop().close(); } catch (Exception e) { e.printStackTrace(); } // go on with the rest
    }
  }

  public static final class Builder {
    private final Map<Class<?>, Recipe> recipes = new LinkedHashMap<>();
    private final Map<Class<?>, Object> ready = new HashMap<>();

    public <T> Builder bind(Class<T> type, Class<? extends T> impl, Scope scope) {
      if (recipes.putIfAbsent(type, new Recipe(pick(impl), scope)) != null)
        throw new IllegalStateException("Two recipes for " + type.getName());
      return this;
    }
    public <T> Builder instance(Class<T> type, T object) { ready.put(type, object); return this; }
    public Container build() { return new Container(new LinkedHashMap<>(recipes), new HashMap<>(ready)); }

    private static Constructor<?> pick(Class<?> impl) {
      Constructor<?>[] all = impl.getConstructors();                  // the public ones
      if (all.length == 1) return all[0];
      List<Constructor<?>> marked = new ArrayList<>();
      for (Constructor<?> c : all) if (c.isAnnotationPresent(Inject.class)) marked.add(c);
      if (marked.size() != 1) throw new IllegalStateException(
          impl.getName() + " needs one public constructor, or exactly one with @Inject");
      return marked.get(0);
    }
  }
}` },
    { t: 'Finding a circle before it finds you', h: `<p>Picture the plan as dots with arrows. An arrow from A to B means "A needs B". To create everything, you need an order in which each object comes after the things it needs. Such an order exists only if no path of arrows leads back to its start.</p><p>The method <code>check</code> walks along the arrows and remembers the path it is on. If the next class is already on the path, we have a circle. The classes that are on the path at that moment are exactly what the developer needs to read:</p><p><code>Circle: [OrderService, InvoiceService, CustomerService] -&gt; OrderService</code></p><p>The second set, <code>done</code>, holds classes that were checked before. Many classes need <code>Config</code>, and without this set we would follow the same arrows again and again. Note the difference: on the <em>path</em> means a circle, in <em>done</em> means that everything is fine. Beginners often use one set for both and then report circles that do not exist.</p><p>How do you repair a real circle? Usually there is a piece inside one of the two classes that both want. Take it out into a third class, and both can use that. Or one of them does not need an answer, and can send an [[message-queues|event]] instead. Spring also refuses circles between constructors, for the same reason.</p>` },
    { t: 'A shared object that holds a short-lived one', h: `<p>This is the most common real bug with any container, and it makes no noise.</p><p><code>ReportService</code> is shared. It needs a <code>ShoppingBasket</code>, which is bound as "new each time". You expect a new basket for each customer. But the constructor of <code>ReportService</code> runs <b>once</b>. It gets one basket and keeps it for ever. All customers now share the same basket.</p><p>The rule: <b>an object must not hold on to something that should live shorter than itself.</b></p><p>If you really need a fresh one each time, do not ask for the object. Ask for something that can make it: <code>Supplier&lt;ShoppingBasket&gt;</code>. The container puts in a small function, and you call it when you need a basket. The code shows the addition. It must look at the full type of the parameter, because a plain <code>Supplier</code> does not say what it supplies.</p><p>The same trick can open a circle, because the other object is fetched later and not in the constructor. Use it with care. It often only hides a design problem. A good container warns you when a shared object directly asks for one that is "new each time".</p>`, code: `// In get(), instead of  args[i] = get(needs[i]);
Type full = r.constructor().getGenericParameterTypes()[i];
if (full instanceof ParameterizedType p && p.getRawType() == java.util.function.Supplier.class) {
  Class<?> wanted = (Class<?>) p.getActualTypeArguments()[0];
  args[i] = (java.util.function.Supplier<Object>) () -> get(wanted);   // made later, on each call
} else {
  args[i] = get(needs[i]);
}
// check() needs the same test: look for a recipe for "wanted",
// but do not follow the arrow, because nothing is created yet.` },
    { t: 'Why not create objects when they are first needed?', h: `<p>Creating everything at the start seems wasteful. Why not wait until somebody asks? Try it, and look at what happens with threads.</p><p>Thread 1 asks for the database pool. It is not in the map, so thread 1 begins to create it. Thread 2 asks too. It is still not in the map, so thread 2 creates a second one. Both store theirs, and the last one wins. The other pool stays open with 20 connections that nobody will ever close.</p><p>"Then use <code>ConcurrentHashMap.computeIfAbsent</code>." This is the right idea for simple caches, but here the function that creates an object asks the same map for the dependencies. The documentation forbids changing the map from inside this function, and in practice you get an error or a thread that hangs.</p><p>"Then one lock per class." Thread 1 holds the lock of A and wants B. Thread 2 holds B and wants A. Both wait for ever. One single lock for the whole container works, but then all threads wait while one object is created slowly.</p><p>Creating everything in <code>build()</code> avoids all of this. The price is a slower start and objects that may never be used. For a server that runs for weeks this is a good trade. For a command-line tool or a cloud function that runs for 200 ms, it may not be.</p>` },
    { t: 'What it gives you in a test', h: `<p>The best argument for all this is how a test looks afterwards. <code>OrderService</code> takes two interfaces. The test hands in two small fakes and needs no database, no mail server and <b>no container</b>.</p><p>This is the check of your design. If a class can be built with plain <code>new</code> in a test, it is independent. If the test needs the framework, then something hides inside the class, such as a static method call or a field that the framework fills in secretly.</p><p>Larger tests, which start most of the program, can use the container: take the normal plan and replace only the outer pieces, such as the payment company. For this the builder needs a <code>replace</code> method, because <code>bind</code> refuses a second recipe. Keep it as a separate word, so that nobody replaces something by accident.</p><p>Time is a dependency as well. A rule such as "the offer ends at midnight" cannot be tested if the class asks the computer for the time. Hand in a <code>java.time.Clock</code>, and the test can say what time it is.</p>`, code: `// The fakes are ordinary small classes or lambdas. No framework needed.
var saved = new ArrayList<Order>();
var sentTo = new ArrayList<String>();
OrderRepository orders = saved::add;                // interface with one method: save(Order)
EmailSender mail = (to, text) -> sentTo.add(to);    // interface with one method: send(to, text)

var service = new OrderService(orders, mail);
service.place(new Order("ana@example.com", 12_000)); // 120.00 euros, in cents

assert saved.get(0).shippingCents() == 0;           // free over 100 euros
assert sentTo.equals(List.of("ana@example.com"));` }
  ],
  decisions: [
    { q: `Do we need a container at all?`, options: [{ n: 'No, wire by hand in main', good: 'Plain code. The compiler checks it. Nothing to learn.', bad: 'Long and boring with hundreds of classes.' }, { n: 'Yes, a container', good: 'A new class needs one line, or none.', bad: 'Some errors move from the compiler to the start of the program.' }], pick: 1, why: `Our server has a few hundred classes, and many people change them. The wiring by hand would be the file with the most conflicts.`, flip: `With fewer than about 50 classes, wire by hand. You keep all the benefits for the tests and save a framework.` },
    { q: `How do objects receive what they need?`, options: [{ n: 'Constructor', good: 'The object is always complete. Fields can be final. Easy to test.', bad: 'Long parameter lists become visible.' }, { n: 'Setter methods', good: 'Good for optional things. Allows circles.', bad: 'The object can be used before it is complete.' }, { n: 'Directly into private fields', good: 'Very little code.', bad: 'Cannot be built with plain new. Hides how much a class needs.' }], pick: 0, why: `A long parameter list is not a problem of the constructor. It is the class telling you that it does too much. Spring's own documentation recommends constructors too.`, flip: `Use a setter for something truly optional that has a sensible default.` },
    { q: `When is the plan checked?`, options: [{ n: 'While the program starts, with reflection', good: 'Simple and flexible. No extra build step.', bad: 'An error appears only when you start it.' }, { n: 'In the compiler, with generated code', good: 'Errors before you run. Fast start.', bad: 'More complicated to set up, and harder messages.' }], pick: 0, why: `A start takes a second, and a test that only calls <code>build()</code> finds wiring errors before a release.`, flip: `On phones, where the start must be quick and reflection is slow, choose the compiler. This is why Dagger is common on Android.` },
    { q: `When are shared objects created?`, options: [{ n: 'All at the start', good: 'Errors appear early. No locks later.', bad: 'Slower start. Some may never be used.' }, { n: 'At first use', good: 'Quick start.', bad: 'Needs locks, and the first customer finds the error.' }], pick: 0, why: `A server starts once in days and then serves for days. A few more seconds at the start do not matter.`, flip: `For short programs, or while you develop and restart every minute, creating at first use is more pleasant.` }
  ],
  failures: [
    { if: `Somebody adds a parameter to a constructor and forgets to bind it.`, then: `<code>build()</code> stops with: no recipe for TaxRules, needed by [OrderController, OrderService]. The new version never becomes healthy, so the load balancer sends it no traffic. A small test that calls <code>build()</code> finds it even earlier.` },
    { if: `The database is down while the program starts.`, then: `If the constructor of the repository connects at once, nothing can start, even pages that need no database. Keep constructors quiet: they only store what they get. Connect later, with [[retries]], and report it in the health check.` },
    { if: `One class is bound to two interfaces, both as shared.`, then: `With our code you get two objects, because the map uses the interface as its key. If the class keeps something in memory, the halves do not know each other. Either bind the second interface to the finished object, or use the real class as the key for shared objects.` },
    { if: `A shared service keeps the current user in a field.`, then: `Two requests run at the same time, and Ana sees the orders of Rui. The container did nothing wrong: a shared object is used by all threads. Shared objects must not remember anything about one request. Pass it as a parameter.` },
    { if: `Closing the program hangs.`, then: `One object waits in its <code>close</code> for a thread that never ends. Give every close a time limit. After that, log the name of the class and go on with the next one.` }
  ],
  mistakes: [
    { m: `Believing that dependency injection means a framework.`, fix: `It means handing things in from outside. A constructor parameter is enough. The framework only saves typing.` },
    { m: `Calling <code>container.get(...)</code> inside your own classes.`, fix: `This hides what the class needs, and each test needs a container. Ask in the constructor, and call <code>get</code> only in <code>main</code>.` },
    { m: `An interface for every class, "because of DI".`, fix: `Make an interface when there are two versions, or when you need a fake in a test. A simple calculator class can be used directly.` },
    { m: `Doing real work in a constructor.`, fix: `Opening files and calling servers there makes the start slow and the errors confusing. Store the parameters and do nothing else.` },
    { m: `Keeping the data of one request in a shared object.`, fix: `Shared means shared by all threads at once. Keep such data in local variables and parameters.` },
    { m: `Adding a tenth parameter because the container makes it so easy.`, fix: `The container hides the pain, and the problem stays. Split the class.` }
  ],
  lld: {
    zoom: `The whole page is already one box, so here we look at how the container sits in a real server and at the parts the deep dive left out. The container lives in the <b>startup of the order server</b>: <code>main</code> builds it before the server opens its port, so a wiring error means the new version never reports "ready" and the load balancer never sends it a request. The deep dive's <code>get</code> and <code>close</code> stay as they are. New here: <b>modules</b>, so each team brings its own bindings; a <b>plan checker</b> that reports every problem at once, including the shared-holds-short-lived bug; <code>replace</code> for tests; and <code>main</code> as the one place that wires everything.`,
    flow: [
      `<code>Main.main</code> creates a <code>Container.Builder</code>, hands in the finished <code>Config</code> with <code>instance</code>, and calls <code>install</code> for each team's <code>Module</code>.`,
      `<code>install</code> remembers the module's name while the module calls <code>bind</code>. So every <code>Binding</code> records who added it. A second binding for the same interface fails at once, naming both modules.`,
      `In a test, <code>replace</code> swaps one binding for a fake object. It is a separate word, and it refuses to replace something that was never bound.`,
      `<code>build()</code> gives all bindings to <code>PlanChecker.creationOrder()</code>. The checker walks every constructor once and collects <code>Problem</code>s: a missing binding, a circle, or a shared object that holds a "new each time" one. It does not stop at the first.`,
      `If there is any problem, it throws one <code>WiringException</code> that lists them all. The process ends, and one restart shows the developer everything to fix.`,
      `Otherwise the checker returns the types in a safe order, each one after everything it needs. The <code>Container</code> creates the shared objects in that order. Then <code>main</code> asks once for <code>OrderController</code> and opens the port.`
    ],
    classes: [
      { n: 'Container', kind: 'class', role: `The finished, unchangeable container from the deep dive. Its constructor now receives the order from the checker, so creating shared objects is a simple loop.`, has: ['Map<Class<?>, Binding> bindings', 'Map<Class<?>, Object> singletons', 'Deque<AutoCloseable> toClose'], does: ['<T> T get(Class<T> type)', 'void close()'] },
      { n: 'Container.Builder', kind: 'class', role: `Collects the plan. It may change; the container it builds may not. Not for use by several threads.`, has: ['Map<Class<?>, Binding> bindings', 'Map<Class<?>, Object> ready', 'String currentModule'], does: ['Builder install(Module m)', '<T> Builder bind(Class<T> type, Class<? extends T> impl, Scope scope)', '<T> Builder instance(Class<T> type, T object)', '<T> Builder replace(Class<T> type, T fake)', 'Container build()'] },
      { n: 'Module', kind: 'interface', role: `One team's bindings, in one class. The order team owns <code>OrdersModule</code>, the mail team owns <code>MailModule</code>, and nobody edits a shared file.`, does: ['String name()', 'void configure(Container.Builder b)'] },
      { n: 'Binding', kind: 'record', role: `One line of the plan: what is asked for, how to make it, how long it lives, and which module said so. The module name goes into every error message.`, has: ['Class<?> type', 'Constructor<?> constructor', 'Scope scope', 'String module'] },
      { n: 'Scope', kind: 'enum', role: `How long an object lives: one shared object for the whole program, or a new one for each request.`, has: ['SINGLETON', 'NEW_EACH_TIME'] },
      { n: 'PlanChecker', kind: 'class', role: `Reads the whole plan once, before anything is created. Returns a creation order, or throws with every problem it found. Used once and thrown away.`, has: ['Map<Class<?>, Binding> bindings', 'Set<Class<?>> ready', 'List<Problem> problems', 'Set<Class<?>> done', 'List<Class<?>> order'], does: ['List<Class<?>> creationOrder()', 'private void visit(Class<?> type, Binding parent, Deque<Class<?>> path)'] },
      { n: 'Problem', kind: 'record', role: `One thing wrong with the plan, already written as a sentence a tired person can act on.`, has: ['String message'], does: ['static Problem missing(Class<?> type, Deque<Class<?>> path)', 'static Problem circle(Deque<Class<?>> path, Class<?> back)', 'static Problem lifetime(Binding holder, Binding held)'] },
      { n: 'WiringException', kind: 'class', is: 'RuntimeException', role: `Carries all problems together, so one failed start shows everything.`, has: ['List<Problem> problems'] },
      { n: 'Main', kind: 'class', role: `The <b>composition root</b>: the only place that knows the container exists, and the only place that calls <code>get</code>.`, does: ['static void main(String[] args)'] }
    ],
    patterns: [
      { p: '[[creational-patterns|Builder]]', where: 'Container.Builder and build()', why: `The plan is collected step by step and may change; the result never changes. That split is what lets the container skip locks after the start, the decision "create all shared objects at the start".` },
      { p: 'Composition root', where: 'Main', why: `All wiring happens in one place at the edge of the program. Every other class only has constructor parameters, which is why the test in the deep dive needs no container. Calling <code>get</code> elsewhere would turn the container into a service locator.` },
      { p: 'Notification (collect, then report)', where: 'PlanChecker and WiringException', why: `The quality goal is "each error names the class and the path". Reporting all of them at once also saves a restart per mistake, which matters when 20 teams change one plan.` }
    ],
    code: { lang: 'Java 21', src: `public final class PlanChecker {
  private final Map<Class<?>, Binding> bindings;
  private final Set<Class<?>> ready;                        // objects given with instance()
  private final List<Problem> problems = new ArrayList<>();
  private final Set<Class<?>> done = new HashSet<>();
  private final List<Class<?>> order = new ArrayList<>();   // each type after all its needs

  public PlanChecker(Map<Class<?>, Binding> bindings, Set<Class<?>> ready) {
    this.bindings = bindings; this.ready = ready;
  }

  public List<Class<?>> creationOrder() {
    for (Class<?> t : bindings.keySet()) visit(t, null, new ArrayDeque<>());
    if (!problems.isEmpty()) throw new WiringException(problems);   // all of them, not the first
    return List.copyOf(order);
  }

  private void visit(Class<?> type, Binding parent, Deque<Class<?>> path) {
    if (ready.contains(type)) return;
    Binding b = bindings.get(type);
    if (b == null) { problems.add(Problem.missing(type, path)); return; }
    if (parent != null && parent.scope() == Scope.SINGLETON && b.scope() == Scope.NEW_EACH_TIME)
      problems.add(Problem.lifetime(parent, b));            // checked before "done": every holder counts
    if (done.contains(type)) return;                        // checked before, and it was fine
    if (path.contains(type)) { problems.add(Problem.circle(path, type)); return; }
    path.addLast(type);
    for (Class<?> need : b.constructor().getParameterTypes()) visit(need, b, path);
    path.removeLast();
    done.add(type);
    order.add(type);                                        // its needs were added before it
  }
}

public record Problem(String message) {
  static Problem missing(Class<?> type, Deque<Class<?>> path) {
    return new Problem("No binding for " + type.getSimpleName() + ", needed by " + names(path));
  }
  static Problem circle(Deque<Class<?>> path, Class<?> back) {
    return new Problem("Circle: " + names(path) + " -> " + back.getSimpleName());
  }
  static Problem lifetime(Binding holder, Binding held) {
    return new Problem(holder.type().getSimpleName() + " (shared, from " + holder.module()
        + ") would keep one " + held.type().getSimpleName() + " for ever. Ask for Supplier<"
        + held.type().getSimpleName() + "> instead.");
  }
  private static String names(Collection<Class<?>> types) {
    return types.stream().map(Class::getSimpleName).collect(Collectors.joining(" -> "));
  }
}

// Inside Container: the Builder from the deep dive, with modules, replace() and the checker.
public static final class Builder {
  private final Map<Class<?>, Binding> bindings = new LinkedHashMap<>();
  private final Map<Class<?>, Object> ready = new HashMap<>();
  private String currentModule = "main";

  public Builder install(Module m) {
    String before = currentModule;
    currentModule = m.name();                               // every binding remembers its module
    try { m.configure(this); } finally { currentModule = before; }
    return this;
  }

  public <T> Builder bind(Class<T> type, Class<? extends T> impl, Scope scope) {
    Binding old = bindings.putIfAbsent(type, new Binding(type, pick(impl), scope, currentModule));
    if (old != null) throw new WiringException(List.of(new Problem(type.getSimpleName()
        + " is bound twice: by " + old.module() + " and by " + currentModule)));
    return this;
  }

  public <T> Builder instance(Class<T> type, T object) { ready.put(type, object); return this; }

  /** For tests only. A separate word, so nothing is replaced by accident. */
  public <T> Builder replace(Class<T> type, T fake) {
    if (bindings.remove(type) == null && !ready.containsKey(type))
      throw new IllegalArgumentException("Nothing to replace: " + type.getSimpleName());
    ready.put(type, fake);
    return this;
  }

  public Container build() {
    List<Class<?>> order = new PlanChecker(bindings, ready.keySet()).creationOrder();
    return new Container(Map.copyOf(bindings), new HashMap<>(ready), order);  // copies: later
  }                                                         // changes to the builder cannot leak in
  // pick(impl) is unchanged from the deep dive
}

public final class Main {
  public static void main(String[] args) {
    Config config = Config.fromEnvironment();
    try (Container c = new Container.Builder()
           .instance(Config.class, config)
           .install(new OrdersModule())
           .install(new MailModule())
           .build()) {                                      // a working container, or every problem
      c.get(OrderController.class).serve(config.port());    // the only get() in the program
    }                                                       // close() runs in reverse order
  }
}` },
    conc: `<p>Everything that changes happens on one thread, before any other exists. <code>Builder</code> and <code>PlanChecker</code> are used only by <code>main</code>, and they say so: they hold plain <code>HashMap</code>s and lists with no locks. <code>build()</code> hands the container <em>copies</em>, so a builder that is changed afterwards cannot reach a running container.</p><p>The container is filled in its constructor and its fields are <code>final</code>. Java guarantees that any thread that gets the container after the constructor sees those maps complete, which is why the request threads that the server starts later can call into shared objects without the container taking a lock.</p><p>The shared objects themselves are a different matter. The container makes one <code>OrderService</code> for all threads, so that class must keep nothing about one request in its fields. The lifetime check catches one form of this mistake; the failure "Ana sees the orders of Rui" is the other, and only code review catches it.</p>`,
    extend: `<p>Asking for a <code>Supplier&lt;Basket&gt;</code>, from the deep dive, is one more branch in <code>visit</code>: look for a binding of <code>Basket</code>, but do not follow its needs and do not report a lifetime problem. Two payment providers for one interface need named bindings: the map key becomes a small record of type and name, and <code>Problem</code> learns to print the name. A new lifetime, "one per request", is a new <code>Scope</code> value and one more rule in the checker: shared may not hold per-request. That touches <code>visit</code>, which we accept: lifetimes interact, so hiding each behind its own class would scatter one rule over three files.</p><p>We kept the [[solid]] idea that matters here, depending on abstractions: your classes never see <code>Container</code>, so it can be replaced by Guice or Dagger without touching them.</p>`,
    test: `<p>The checker is easy to test with tiny classes made for the test, such as <code>A(B b)</code>, <code>B(C c)</code> and <code>C(A a)</code>.</p><ul><li>A missing binding gives a message with the full path, "needed by A -> B".</li><li>A circle gives "Circle: A -> B -> C -> A".</li><li>A shared class that takes a "new each time" one gives a lifetime problem naming its module.</li><li>A plan with two mistakes reports <b>both</b>.</li><li>The order puts <code>Config</code> before the repository, and the repository before the service.</li><li>Binding one interface in two modules names both modules; <code>replace</code> of something never bound throws.</li></ul><p>In the real project, add one "wiring test" that builds the real plan, replacing only the outside world such as the mail server. It runs in a second and catches every forgotten binding before a release.</p>`
  },
  twists: [
    { q: `Now the program runs as a cloud function that is started again and again, and each start must be ready in under 50 ms.`, a: `Go back to Contract. The pick "while the program starts, with reflection" flips to "in the compiler, with generated code", the case that decision's flip named for phones. A code generator reads the constructors during the build and writes the plain new calls that main would have had by hand, so the start does no reflection and no graph walk. A missing binding now stops the build, which is even earlier than before. The pick "create all shared objects at the start" also flips for heavy objects: a connection pool that this request does not need is created at first use, and the lock problem returns for those few. Your classes and their constructors do not change.` },
    { q: `Now plugins can be added and removed while the server runs, without a restart.`, a: `Go back to Draw. The design rested on one fact: after build, the container never changes, so threads read it without locks. That is no longer true. Each plugin gets its own child container that can see the parent's objects, but not the other way round, so the core never depends on a plugin. Adding a plugin builds and checks its child alone. Removing one uses the close order, plus a new rule: no core object may keep a reference to a plugin object, or the plugin's classes can never be unloaded. Where the core must call plugins, it asks a small registry each time instead of holding them. The parent container, constructor injection and the check before creating stay.` },
    { q: `Now 20 teams each ship a module into the same server, and two of them bind the same interface to different classes.`, a: `Go back to Contract. With one team, "this interface, this class" was enough. Now the container needs modules. Each team's bindings live in its own module, and the module says which bindings it offers to others and which stay private. The check in build() gains new errors: two modules offer the same interface, or a module uses another module's private binding. The message must name both modules, so the two teams know whom to talk to. When two classes for one interface are both correct, such as two payment providers, the binding gets a name and the constructor asks for it by name. Your classes, constructor injection and the two lifetimes stay the same.` }
  ],
  pitch: `Dependency injection means that a class gets what it needs through its constructor and does not create it. So I can test it with fakes and change the real parts in one place. For a small program I would do it by hand in main. The container automates this. I bind interfaces to classes. When I call build, it reads the constructor parameters with reflection and walks through the whole graph. It reports missing pieces and circles with the full path, before it creates anything. Then it creates the shared objects, deepest first, in one thread. After that the container never changes, so threads can read it without locks. There are two lifetimes, shared and new each time. The main trap is a shared object that holds a short-lived one, and the cure is to hand in a supplier. Your own classes never mention the container, so you can replace it later.`,
  asks: [
    { q: `How is this different from Spring?`, a: `The heart is the same: a plan, a graph and shared objects. Spring also finds classes by scanning, has more lifetimes such as one per request, and can wrap your objects to add things like transactions. This wrapping is the reason why some Spring behaviour feels like magic.` },
    { q: `How does Spring add a transaction to my method?`, a: `It does not give you your object, but a wrapper with the same methods. The wrapper opens a transaction, calls your method, and commits. That also explains a famous surprise: if one method calls another method of the same class, it does not go through the wrapper, and no transaction starts.` },
    { q: `Is reflection not slow?`, a: `A call by reflection is slower than a direct call, but we do it once for each shared object at the start. For 500 objects that is a few milliseconds. I would care about it only for objects that are created thousands of times a second.` },
    { q: `Could you allow circles?`, a: `With setters, yes: create both objects empty and connect them afterwards. But then each of them can be used half finished. I prefer to refuse and to look for the third class that is hidden in the two.` },
    { q: `What is the service locator pattern, and why do people dislike it?`, a: `There, a class asks a global registry for its needs inside its methods. It works, but you cannot see from outside what the class needs. You find out when a test fails. With constructor injection, the compiler shows it to you.` },
    { q: `How would you add "one object per web request"?`, a: `Each request gets a small child container with its own map of objects. It looks in its own map first and then asks the parent. At the end of the request it closes its objects. And the check at the start must refuse shared objects that depend on request objects.` }
  ],
  quiz: [
    { q: `What is the smallest form of dependency injection?`, o: ['A framework such as Spring', 'A global registry of objects', 'A constructor parameter', 'An annotation on a field'], a: 2, why: `The idea is only that the object comes from outside. All the rest is automation.` },
    { q: `A shared service asks in its constructor for a basket that is "new each time". How many baskets does it use in one day?`, o: ['One per request', 'One', 'One per thread', 'None'], a: 1, why: `The constructor of a shared object runs once, so it keeps the first basket for ever. Ask for a supplier instead.` },
    { q: `Why does our container need no lock in get()?`, o: ['All shared objects exist before other threads can use it', 'HashMap is safe for threads', 'Reflection takes care of locking', 'It is called only once'], a: 0, why: `Nothing is changed after build(), and reading something that never changes is always safe.` },
    { q: `The check meets a class that is already on the current path. What does that mean?`, o: ['The class is shared', 'It was already checked and is fine', 'A recipe is missing', 'There is a circle'], a: 3, why: `The path holds classes that are still waiting for their needs. Meeting one again means that it waits for itself.` },
    { q: `Your class can be tested only with the container running. What is the likely reason?`, o: ['The class has too few parameters', 'It takes its dependencies in a hidden way, such as private fields', 'The container is too slow', 'The class is not shared'], a: 1, why: `If all needs are in the constructor, a test can call new and hand in fakes.` }
  ],
  recap: [`Say what you need, and let someone else bring it.`, `Try the version without a framework first. It is often enough.`, `If the plan is data, you can check it before you run it.`, `Find errors at the start, where they are cheap.`, `Build everything first, then never change it. Then threads are not a problem.`, `Never let a long-lived object hold a short-lived one.`, `A good error message is a feature.`],
  sources: [
    { t: 'Martin Fowler: Inversion of control containers and the dependency injection pattern', u: 'https://martinfowler.com/articles/injection.html' },
    { t: 'dev.java: Writing a small dependency injection container with reflection', u: 'https://dev.java/learn/reflection/dependency-injection/' },
    { t: 'Spring Framework: Dependency injection, constructors, setters and circles', u: 'https://docs.spring.io/spring-framework/reference/core/beans/dependencies/factory-collaborators.html' },
    { t: 'Spring Framework: Bean scopes', u: 'https://docs.spring.io/spring-framework/reference/core/beans/factory-scopes.html' },
    { t: 'Google Guice: Motivation', u: 'https://github.com/google/guice/wiki/Motivation' },
    { t: 'Dagger: A container that is checked in the compiler', u: 'https://dagger.dev/dev-guide/' }
  ]
});
