/* Longer explanations for the system-level (HLD) situations, and the code-level (LLD) situations. */
SD.scenExplain = {
  'read-heavy': `When the same answer is asked for again and again, the cheapest work is the work you do not repeat. A cache keeps recent answers in memory, so most requests never reach the database. Read replicas copy the database so that misses are spread over several machines. Both trade freshness for speed: a copy can be a moment behind. That is why the first question is how fresh a read must be. Sharding is the wrong first move here, because it helps writes and data size, and it makes every other question harder.`,
  'write-heavy': `Writes are expensive because every one must be stored safely. When they arrive faster than a database can commit them one by one, you stop treating each event as a separate transaction. A log or queue accepts events quickly and in order. Workers read them in batches and write many rows at once, often into storage engines built for appending, such as LSM trees. Splitting by key spreads the load over machines. If people only need totals, aggregate early and store far less.`,
  'spikes': `A spike is a capacity problem that lasts minutes, so you cannot simply buy more servers in time. The goal is to stay correct and stay up while saying "please wait" to some users. A waiting room or queue lets people in at the rate the core can handle. Rate limits stop one client from taking everything. Caches absorb repeated reads. For a known date, scale up the day before. Above all, protect the step that must not go wrong, such as selling the same seat twice.`,
  'fanout': `One write that many people must see can be handled at two moments. Fan-out on write copies the new item into every reader's inbox when it is created, so reading is a quick lookup. Fan-out on read gathers items from everyone you follow at the moment you look, so writing is cheap. Most real systems mix them: pre-compute for normal accounts, and merge celebrity posts at read time, because copying one post into fifty million inboxes takes too long.`,
  'never-wrong': `With money, a fast wrong answer is worse than a slow right one. Keep the facts that must add up in one place that supports transactions, so a transfer changes both balances or neither. Networks fail in the middle, so every request carries an idempotency key: if the client retries, the server recognises it and returns the first result instead of charging twice. A ledger records every movement as a new line and never edits old ones, which makes mistakes visible and fixable.`,
  'contention': `When two requests want the last seat, the danger is the gap between checking and changing. If both check "one left" before either writes, both succeed. The fix is to make the check and the change one step that the database protects: lock the row, update only if the version has not changed, or write a conditional update such as "set sold where sold is false". Keep the protected step short. Slow work, such as payment, happens before or after, guarded by a temporary hold.`,
  'later': `Most work in a request does not need to finish before the user sees "done". Sending emails, resizing images and importing files can wait seconds or minutes. Put a message on a queue, answer at once, and let workers do it. The price is that work can now fail where nobody is watching, or run twice after a retry. So jobs must be safe to repeat, failures must be retried with backoff, and messages that keep failing go to a dead-letter queue that someone checks.`,
  'realtime': `The web was built for the browser to ask and the server to answer. For instant updates the server must speak first, which needs a connection that stays open: server-sent events for one-way streams, WebSockets for two-way chat. Each server holds many open connections, so you need to know which server a user is connected to, and a publish-and-subscribe layer to route updates there. When clients are slow, send them the latest state instead of every change.`,
  'location': `"Near me" is hard for an ordinary index, because latitude and longitude are two numbers and indexes sort by one. Geospatial indexes cut the map into cells, such as geohash squares or H3 hexagons, and give each cell an id that can be sorted and looked up. A search reads the cell you are in plus its neighbours, then filters by real distance. Moving things, such as drivers, update their cell every few seconds, so their positions usually live in memory.`,
  'global': `Light takes time to cross the world, so a user in Sydney talking to a server in Virginia waits about 200 milliseconds per round trip, whatever your code does. The answer is to move data closer: a CDN for files, and copies of the database in several regions for reads. Writes are harder, because two regions changing the same thing can conflict. Usually each record gets a home region that accepts its writes, and the other regions serve copies that may lag a little.`,
  'big-files': `Databases are good at small rows and bad at gigabytes. Store the bytes in object storage, such as S3, and keep only the metadata and the file's address in the database. Let clients upload and download directly from storage with pre-signed URLs, so your servers do not carry the bytes. Split large files into chunks, so an upload can resume and only changed chunks are sent again. Processing, such as making thumbnails or video versions, runs in workers fed by a queue.`,
  'search': `A normal database finds rows by exact key. Search needs "which documents contain these words, best first". An inverted index maps each word to the list of documents that contain it, like the index at the back of a book. It lives in a separate search system fed by changes from the main database, so it is always slightly behind. Ranking combines how well the words match with other signals, such as popularity. Anything you can compute ahead, such as prefixes for suggestions, you prepare offline.`,
  'too-much': `Counting every distinct visitor or every item exactly can need more memory than you have. Often a close answer is just as useful. Sketches are small, fixed-size data structures that answer approximately: a Bloom filter says "definitely not seen" or "probably seen", HyperLogLog estimates how many distinct things there were within about 1%, and Count-Min Sketch estimates how often each item appeared. They can be combined across machines. Use them where a small error is harmless, and exact counts where money is involved.`,
  'stay-up': `Everything fails eventually: disks, machines, networks, whole data centres, and most often your own deployments. Staying up means no single part whose failure stops everything, and quick detection when something is wrong. Run at least two of everything, spread over failure zones. Put timeouts on every call, so a slow dependency cannot freeze you, and circuit breakers so you stop calling something that is down. Deploy slowly, to a few servers first. Measure what users experience, not only CPU graphs.`,
  'protect': `Security starts with two questions for every request: who is this (authentication), and may they do this to this particular object (authorisation)? The second is where most real breaches happen: the code checks that you are logged in but not that the invoice is yours. Check permissions on the server, every time. Rate limits slow down password guessing and abuse. Secrets live in a secret store, never in code or logs. Assume every input is hostile until it has been validated.`,
  'coordinate': `Machines cannot share memory, and their messages can be delayed or lost, so "agreeing" is surprisingly hard. When exactly one machine must be in charge, use a proven consensus system, such as etcd or ZooKeeper, or the database you already have, to grant leases that expire. A paused machine may wake up still believing it is the leader, so protect writes with fencing tokens. To spread data over a changing set of machines, consistent hashing moves only a small share of keys when one joins or leaves.`
};

SD.lldFamilies = [
  { id: 'create', name: 'Creating objects', color: '#0a5cff', about: 'Deciding which object to build, how to build it, and how many of it should exist.' },
  { id: 'shape', name: 'Shaping the code', color: '#00989f', about: 'Fitting pieces together: outside libraries, extra behaviour around old code, and things that contain things.' },
  { id: 'choose', name: 'Choosing behaviour', color: '#8347e0', about: 'The same request handled differently depending on settings, state or the kind of input.' },
  { id: 'flow', name: 'Passing work along', color: '#e0408a', about: 'Events, pipelines and commands: ways to let parts react to each other without knowing each other.' },
  { id: 'robust', name: 'Threads, failures and tests', color: '#a0602f', about: 'Code that stays correct when many threads, broken networks and future changes hit it.' }
];

SD.lldScen = [
  { id: 'lld-variants', f: 'create', name: 'Which class to create depends on input',
    hear: ['"We support card, UPI and PayPal, and more next year"', '"Export to PDF, CSV or Excel"', '"Different vehicle types need different spots"'],
    ask: 'Will new kinds be added often? Who decides which kind to create?',
    first: 'Put the creation decision in one factory that maps a type to its class. Callers ask the factory and only see the interface.',
    tools: ['creational-patterns', 'oop', 'solid'], pats: ['Factory'],
    watch: ['A switch on type copied into ten places. Every new type means ten edits and one forgotten.', 'A factory for something with only one implementation. Add it when the second one arrives.'],
    qs: ['parking-lot', 'payment-gateway', 'notification-system', 'bulk-import'],
    explain: `When code says <code>new CardPayment()</code> directly, it is tied to that class forever. A factory moves the decision to one place: given "UPI", it returns a <code>PaymentMethod</code> that happens to be a <code>UpiPayment</code>. The rest of the code talks only to the interface. Adding PayPal next year means one new class and one new line in the factory. This is the Open/Closed idea: open to new kinds, closed to editing old code.`,
    code: `interface PaymentMethod { Receipt pay(Order order); }

final class PaymentMethods {
  private final Map<String, Supplier<PaymentMethod>> makers = Map.of(
      "card", CardPayment::new,
      "upi", UpiPayment::new,
      "paypal", PayPalPayment::new);

  PaymentMethod forType(String type) {
    Supplier<PaymentMethod> make = makers.get(type);
    if (make == null) throw new IllegalArgumentException("unknown payment type " + type);
    return make.get();
  }
}` },
  { id: 'lld-options', f: 'create', name: 'Objects with many optional settings',
    hear: ['"A search request has twelve optional filters"', '"Most settings have sensible defaults"', '"Once built, it must not change"'],
    ask: 'Which fields are required, which are optional, and must the object be immutable?',
    first: 'Use a builder: required values in its constructor, optional ones as named methods, and checks in build().',
    tools: ['creational-patterns', 'interface-design', 'oop'], pats: ['Builder'],
    watch: ['A constructor with nine parameters of the same type. Swapping two compiles fine and breaks quietly.', 'Builders for small objects. A record with three fields needs no builder.'],
    qs: ['file-downloader', 'search-engine', 'notification-system'],
    explain: `A constructor like <code>new Request("x", null, null, 30, true, false, null)</code> is unreadable, and nothing stops you from mixing up two arguments. A builder names every setting as you set it and fills in defaults for the rest. Its <code>build()</code> method is a natural place to check that the combination makes sense, and it returns an immutable object, which is safe to share between threads.`,
    code: `public record DownloadRequest(URI url, Path target, Duration timeout, int maxRetries) {
  public static Builder to(URI url, Path target) { return new Builder(url, target); }

  public static final class Builder {
    private final URI url; private final Path target;          // required
    private Duration timeout = Duration.ofSeconds(30);          // defaults
    private int maxRetries = 3;
    private Builder(URI url, Path target) { this.url = url; this.target = target; }
    public Builder timeout(Duration d) { this.timeout = d; return this; }
    public Builder maxRetries(int n) { this.maxRetries = n; return this; }
    public DownloadRequest build() {
      if (maxRetries < 0) throw new IllegalArgumentException("maxRetries");
      return new DownloadRequest(url, target, timeout, maxRetries);
    }
  }
}
// DownloadRequest.to(url, path).maxRetries(5).build()` },
  { id: 'lld-one', f: 'create', name: 'Exactly one shared instance',
    hear: ['"There must be only one connection pool"', '"A single parking lot object"', '"Global config"'],
    ask: 'Must there really be one, or does the program just happen to use one? How will tests replace it?',
    first: 'Create it once at startup and pass it in through constructors. Use a classic singleton only for truly global, stateless things.',
    tools: ['testable-code', 'creational-patterns', 'thread-safety'], pats: ['Singleton', 'Dependency injection'],
    watch: ['A static getInstance() everywhere makes the object impossible to replace in tests.', 'Lazy creation without proper locking creates two instances under load.'],
    qs: ['di-framework', 'parking-lot', 'lru-cache'],
    explain: `Interviewers often expect "singleton" for a parking lot or a cache. A better answer is: one instance, yes, but created by whoever starts the program and handed to the classes that need it. That is dependency injection. It gives the same "only one" result without hidden global state, and a test can pass a small fake instead. If you must write a true singleton in Java, an enum or a holder class is thread-safe without manual locking.`,
    code: `// Preferred: one instance, created at startup, passed in
var lot = new ParkingLot(levels, new HourlyPricing());
var entry = new EntryGate(lot);      // gates receive the same lot
var exit  = new ExitGate(lot, payments);

// If a real singleton is unavoidable: thread-safe and simple
public enum IdGenerator {
  INSTANCE;
  private final AtomicLong next = new AtomicLong();
  public long next() { return next.incrementAndGet(); }
}` },
  { id: 'lld-adapt', f: 'shape', name: 'Fitting in an outside library',
    hear: ['"We call Stripe now, maybe Adyen later"', '"The SDK has a strange interface"', '"Two SMS providers with different APIs"'],
    ask: 'What does our code actually need from it, in our own words?',
    first: 'Write your own small interface, then one adapter class per provider that translates to it.',
    tools: ['structural-patterns', 'interface-design', 'testable-code'], pats: ['Adapter'],
    watch: ['Provider types leaking into business code. Switching providers then touches everything.', 'Copying every method of the SDK into your interface. Keep only what you use.'],
    qs: ['payment-gateway', 'notification-system', 'weather-app', 'llm-assistant'],
    explain: `Outside libraries speak their own language: their objects, their errors, their retries. If your order code calls the Stripe SDK directly, Stripe's shape spreads through your system. An adapter stops that at the border. Your code depends on a <code>PaymentProvider</code> interface with the two methods it needs. A <code>StripeAdapter</code> translates those calls to Stripe and translates Stripe's errors back. Adding Adyen means writing one more adapter, and tests use a fake provider.`,
    code: `public interface SmsSender {                      // our words, our needs
  SendResult send(String phone, String text);
}

final class TwilioAdapter implements SmsSender {
  private final TwilioClient client;              // the outside SDK
  TwilioAdapter(TwilioClient client) { this.client = client; }

  @Override public SendResult send(String phone, String text) {
    try {
      var msg = client.messages().create(phone, text);
      return SendResult.sent(msg.sid());
    } catch (TwilioRateLimitException e) {
      return SendResult.retryLater(e.retryAfter()); // their error, our meaning
    }
  }
}` },
  { id: 'lld-wrap', f: 'shape', name: 'Adding behaviour around existing code',
    hear: ['"Add caching to the repository"', '"Log and time every call"', '"Retry when the call fails"'],
    ask: 'Should the original class know about this extra behaviour at all?',
    first: 'Wrap it: a new class implements the same interface, holds the original, and adds the extra step before or after.',
    tools: ['structural-patterns', 'composition', 'solid'], pats: ['Decorator', 'Proxy'],
    watch: ['Subclassing to add caching. Each mix of features needs its own subclass.', 'Wrappers that change the meaning of the method, not only add to it.'],
    qs: ['url-shortener', 'file-downloader', 'distributed-cache', 'api-gateway'],
    explain: `Caching, logging, timing and retries are not the job of a repository, yet they must happen around its calls. A decorator implements the same interface as the thing it wraps, so callers cannot tell the difference. <code>new RetryingRepo(new CachingRepo(new SqlRepo()))</code> stacks behaviours like layers, in any order you choose, without touching the original class. This is composition over inheritance in action, and it is how most middleware works.`,
    code: `interface PriceSource { Money price(String sku); }

final class CachingPriceSource implements PriceSource {
  private final PriceSource inner;
  private final Map<String, Money> cache = new ConcurrentHashMap<>();
  CachingPriceSource(PriceSource inner) { this.inner = inner; }

  @Override public Money price(String sku) {
    return cache.computeIfAbsent(sku, inner::price);  // one load per sku
  }
}

// wiring: callers only ever see PriceSource
PriceSource prices = new CachingPriceSource(new TimingPriceSource(new HttpPriceSource(client)));` },
  { id: 'lld-tree', f: 'shape', name: 'Things that contain things',
    hear: ['"Folders inside folders"', '"Comments with replies to replies"', '"A menu with sub-menus"'],
    ask: 'Should a caller treat one item and a group of items the same way?',
    first: 'Give leaves and groups one shared interface. A group holds children of that interface and passes calls down to them.',
    tools: ['structural-patterns', 'oop', 'class-diagrams'], pats: ['Composite'],
    watch: ['Very deep trees and recursion: Java may run out of stack. Walk them with a loop and your own stack.', 'Cycles: a folder placed inside itself loops for ever. Check on move.'],
    qs: ['file-storage', 'nested-comments', 'collab-docs'],
    explain: `A folder's size is the sum of its files and its sub-folders. Instead of code that checks "is this a file or a folder?" everywhere, both implement <code>Node.size()</code>. A file returns its own size; a folder adds up the sizes of its children, whatever they are. The caller never needs to know. This is the composite pattern, and the same shape appears in comment threads, document blocks and organisation charts.`,
    code: `sealed interface Node permits FileNode, Folder { long size(); String name(); }

record FileNode(String name, long size) implements Node {}

final class Folder implements Node {
  private final String name;
  private final List<Node> children = new ArrayList<>();
  Folder(String name) { this.name = name; }
  public String name() { return name; }
  void add(Node n) { children.add(n); }

  public long size() {                       // the caller never asks "what are you?"
    long total = 0;
    for (Node child : children) total += child.size();
    return total;
  }
}` },
  { id: 'lld-strategy', f: 'choose', name: 'Several ways to do the same job',
    hear: ['"Pricing differs on weekends"', '"Nearest driver or best-rated driver"', '"Try different ranking formulas"'],
    ask: 'What is the one job that varies, and what stays fixed around it?',
    first: 'Put the varying part behind an interface with one method, and pass the chosen implementation in.',
    tools: ['behavioural-patterns', 'solid', 'composition'], pats: ['Strategy'],
    watch: ['A long if-else on a mode flag inside the main class.', 'Strategies that need the whole world passed in. Give them only what they use.'],
    qs: ['url-shortener', 'parking-lot', 'elevator', 'ride-sharing', 'rate-limiter', 'recommendations'],
    explain: `Many design decisions on these pages, such as "counter or random codes" or "token bucket or sliding window", are really choices of algorithm. The strategy pattern turns each choice into a small class with the same interface. The main class holds whichever one it was given and calls it. Switching algorithms, testing a new one on 5% of traffic, or letting a hotel pick its pricing rule becomes a configuration change instead of an edit to the core.`,
    code: `interface PricingStrategy { long priceCents(Duration parked, VehicleType type); }

final class HourlyPricing implements PricingStrategy {
  public long priceCents(Duration d, VehicleType t) {
    long hours = Math.max(1, (d.toMinutes() + 59) / 60);   // round up
    return hours * t.hourlyCents();
  }
}

final class FlatEveningPricing implements PricingStrategy {
  public long priceCents(Duration d, VehicleType t) { return 800; }
}

final class ExitGate {
  private final PricingStrategy pricing;                    // chosen at startup
  ExitGate(PricingStrategy pricing) { this.pricing = pricing; }
  long charge(Ticket t, Instant now) { return pricing.priceCents(Duration.between(t.entered(), now), t.type()); }
}` },
  { id: 'lld-state', f: 'choose', name: 'Behaviour depends on the current state',
    hear: ['"An order is placed, paid, shipped or cancelled"', '"The lift is moving, stopped or doors open"', '"You cannot refund an unpaid payment"'],
    ask: 'What are all the states, which events move between them, and which moves are forbidden?',
    first: 'Draw the state machine first. Then code it as an enum of states with one method that checks and applies each transition.',
    tools: ['state-machines', 'behavioural-patterns', 'error-handling'], pats: ['State'],
    watch: ['Status as a free string that any code can overwrite. Illegal jumps happen quietly.', 'Two threads changing state at once. Use a conditional update or a lock.'],
    qs: ['elevator', 'payment-gateway', 'ecommerce', 'ride-sharing', 'ticket-booking', 'hotel-booking'],
    explain: `Objects with a lifecycle are full of rules: an order can be cancelled only before it ships, a payment can be refunded only after capture. Scattered <code>if (status == ...)</code> checks get these wrong. A state machine lists every state, every allowed move and what triggers it. In code, one method applies a move only if it is allowed and throws otherwise. In the database, update with <code>WHERE status = 'PAID'</code> so that two racing requests cannot both move it.`,
    code: `enum OrderState {
  PLACED, PAID, SHIPPED, DELIVERED, CANCELLED;

  private static final Map<OrderState, Set<OrderState>> NEXT = Map.of(
      PLACED,    EnumSet.of(PAID, CANCELLED),
      PAID,      EnumSet.of(SHIPPED, CANCELLED),
      SHIPPED,   EnumSet.of(DELIVERED),
      DELIVERED, EnumSet.noneOf(OrderState.class),
      CANCELLED, EnumSet.noneOf(OrderState.class));

  OrderState moveTo(OrderState target) {
    if (!NEXT.get(this).contains(target))
      throw new IllegalStateException(this + " cannot become " + target);
    return target;
  }
}
// SQL that matches: UPDATE orders SET state = 'SHIPPED' WHERE id = ? AND state = 'PAID'` },
  { id: 'lld-template', f: 'choose', name: 'Same steps, different details',
    hear: ['"Import CSV, JSON and Excel files"', '"Every report: load, filter, format, send"', '"Each provider differs only in one step"'],
    ask: 'Which steps are always the same, and which one or two differ?',
    first: 'Write the fixed sequence once, and let each variant supply only the steps that differ, either by overriding or by passing small functions.',
    tools: ['behavioural-patterns', 'composition', 'solid'], pats: ['Template method'],
    watch: ['Copy-pasted import code that slowly drifts apart, so one format validates and another does not.', 'Deep inheritance trees for it. Passing a parser function often beats subclassing.'],
    qs: ['bulk-import', 'data-migration', 'web-crawler'],
    explain: `Importing a CSV and importing JSON share most of the work: open the upload, read rows, validate, save in batches, report errors. Only "turn bytes into rows" differs. Write the import once, and plug in the part that differs. The classic template method uses an abstract class with one abstract step. In modern Java, passing a small parser object is often simpler and avoids inheritance, but the idea is the same: the sequence lives in one place.`,
    code: `interface RowParser { Stream<Map<String, String>> rows(InputStream in) throws IOException; }

final class Importer {
  private final RowParser parser;                 // the only part that differs
  private final Validator validator;
  private final RowSink sink;
  Importer(RowParser p, Validator v, RowSink s) { parser = p; validator = v; sink = s; }

  ImportReport run(InputStream in) throws IOException {   // the fixed sequence
    var report = new ImportReport();
    try (var rows = parser.rows(in)) {
      rows.forEach(row -> validator.check(row).ifPresentOrElse(
          report::reject,                                  // keep going, collect errors
          () -> { sink.add(row); report.accept(); }));
    }
    sink.flush();
    return report;
  }
}` },
  { id: 'lld-observe', f: 'flow', name: 'Many parts react to one change',
    hear: ['"When a booking is confirmed, email, invoice and update search"', '"Refresh the screen when the price changes"', '"Plug-ins want to know"'],
    ask: 'Must the reactions happen before we answer, and what if one of them fails?',
    first: 'Publish one event. Listeners subscribe to it. The publisher does not know who they are.',
    tools: ['behavioural-patterns', 'message-queues', 'error-handling'], pats: ['Observer'],
    watch: ['One slow or failing listener blocks the others. Run them separately or through a queue.', 'Listeners that are never removed keep objects alive: a memory leak.'],
    qs: ['price-alert', 'notification-system', 'likes-counter', 'stock-prices'],
    explain: `If <code>BookingService</code> calls the email service, the invoice service and the search updater directly, it must change every time someone new cares about bookings. With the observer pattern it announces "booking confirmed" once, and anything interested subscribes. Inside one program this is a list of listeners. Across services, the same idea becomes a message queue or event stream. Decide whether listeners run in the same transaction or later; for anything slow, later is safer.`,
    code: `record BookingConfirmed(long bookingId, String email) {}

final class EventBus {
  private final Map<Class<?>, List<Consumer<Object>>> listeners = new ConcurrentHashMap<>();
  private final Executor executor;
  EventBus(Executor executor) { this.executor = executor; }

  <T> void subscribe(Class<T> type, Consumer<T> listener) {
    listeners.computeIfAbsent(type, k -> new CopyOnWriteArrayList<>())
             .add(e -> listener.accept(type.cast(e)));
  }
  void publish(Object event) {
    for (var l : listeners.getOrDefault(event.getClass(), List.of()))
      executor.execute(() -> {
        try { l.accept(event); }
        catch (RuntimeException e) { System.err.println("listener failed: " + e); } // one failure stays local
      });
  }
}` },
  { id: 'lld-chain', f: 'flow', name: 'A request passes through checks in order',
    hear: ['"Authenticate, rate limit, validate, then handle"', '"Each rule may reject the request"', '"Add a new check without touching the others"'],
    ask: 'Does the order matter, and can any step stop the request?',
    first: 'Make each check a handler with the same interface. Each one either stops the request or passes it to the next.',
    tools: ['behavioural-patterns', 'solid', 'gateway'], pats: ['Chain of responsibility'],
    watch: ['Expensive checks first. Put cheap rejections, such as rate limits, early.', 'A handler that forgets to call the next one silently drops requests.'],
    qs: ['api-gateway', 'rate-limiter', 'login-system', 'ads-system'],
    explain: `Web frameworks call this middleware or filters. Each handler does one job: check the token, check the rate limit, check the body. It can stop the request with an error or pass it on. New rules slot in without changing the others, and the order is visible in one list. The same shape works for fraud rules, ad eligibility checks and validation pipelines.`,
    code: `interface Handler { Response handle(Request r, Chain next); }
interface Chain { Response proceed(Request r); }

final class Pipeline {
  private final List<Handler> handlers;
  Pipeline(List<Handler> handlers) { this.handlers = List.copyOf(handlers); }

  Response run(Request r, Function<Request, Response> endpoint) { return step(0, r, endpoint); }

  private Response step(int i, Request r, Function<Request, Response> endpoint) {
    if (i == handlers.size()) return endpoint.apply(r);
    return handlers.get(i).handle(r, req -> step(i + 1, req, endpoint));
  }
}

final class RateLimitHandler implements Handler {
  private final Limiter limiter;
  RateLimitHandler(Limiter limiter) { this.limiter = limiter; }
  public Response handle(Request r, Chain next) {
    return limiter.allow(r.apiKey()) ? next.proceed(r) : Response.tooManyRequests();
  }
}` },
  { id: 'lld-command', f: 'flow', name: 'Actions to queue, log or undo',
    hear: ['"Undo and redo in the editor"', '"Run this job later"', '"Keep a history of every change"'],
    ask: 'Do actions need to be stored, retried, replayed or reversed?',
    first: 'Turn each action into an object that holds everything needed to run it, and, if needed, to reverse it.',
    tools: ['behavioural-patterns', 'cqrs', 'idempotency'], pats: ['Command'],
    watch: ['Undo that only works for some actions. Decide which commands are reversible.', 'Commands that hold live objects cannot be saved to a queue. Store ids and values.'],
    qs: ['collab-docs', 'job-scheduler', 'elevator', 'wire-transfer'],
    explain: `"Insert the word 'hello' at position 12" can be a method call, or it can be an object. As an object it can wait in a queue, be sent to another machine, be logged for audit, be retried after a crash, or be undone by running its inverse. Editors keep a stack of commands for undo. Job queues and event-sourced systems store commands or events as the history of truth. The key is that a command carries plain data, not live references.`,
    code: `sealed interface EditCommand permits Insert, Delete {
  Document apply(Document d);
  EditCommand inverse();
}
record Insert(int pos, String text) implements EditCommand {
  public Document apply(Document d) { return d.insert(pos, text); }
  public EditCommand inverse() { return new Delete(pos, text.length()); }
}
record Delete(int pos, int length) implements EditCommand {
  public Document apply(Document d) { return d.delete(pos, length); }
  public EditCommand inverse() { throw new UnsupportedOperationException("needs the deleted text"); }
}

final class Editor {
  private Document doc = Document.empty();
  private final Deque<EditCommand> undo = new ArrayDeque<>();
  void run(Insert c) { doc = c.apply(doc); undo.push(c.inverse()); }
  void undo() { if (!undo.isEmpty()) doc = undo.pop().apply(doc); }
}` },
  { id: 'lld-shared', f: 'robust', name: 'Several threads touch the same data',
    hear: ['"Two gates assign the last spot"', '"Count requests from many threads"', '"A cache used by every request"'],
    ask: 'Which data is shared and changed? Can it be made immutable instead?',
    first: 'Prefer immutable objects. For what must change, use one tool per job: an atomic for a counter, ConcurrentHashMap for a map, a lock for steps that must happen together.',
    tools: ['thread-safety', 'concurrency-control', 'distributed-locks'], pats: ['Immutable object', 'Monitor'],
    watch: ['Check-then-act: "if free, then take" in two steps lets two threads both take it.', 'Two locks taken in different orders by two threads: a deadlock.'],
    qs: ['parking-lot', 'lru-cache', 'hash-map', 'elevator', 'unique-id', 'rate-limiter'],
    explain: `A race happens when two threads read the same value, both decide, and both write. Thread A sees "1 spot free", thread B sees "1 spot free", both park. The fix is to make the read and the write one indivisible step: a synchronized block, a lock, a compare-and-set, or a method such as <code>ConcurrentHashMap.compute</code>. Immutable objects avoid the problem entirely, because nobody can change them. Remember that this only protects one JVM. Across machines, you need the database or a distributed lock.`,
    code: `final class Level {
  private final Deque<Spot> free;
  private final ReentrantLock lock = new ReentrantLock();
  Level(Collection<Spot> spots) { free = new ArrayDeque<>(spots); }

  Optional<Spot> take() {                 // check and act as one step
    lock.lock();
    try { return Optional.ofNullable(free.pollFirst()); }
    finally { lock.unlock(); }
  }
  void release(Spot s) {
    lock.lock();
    try { free.addLast(s); } finally { lock.unlock(); }
  }
}

// counters and maps: use the ready-made tools
AtomicLong requests = new AtomicLong();          requests.incrementAndGet();
ConcurrentHashMap<String, Long> hits = new ConcurrentHashMap<>();
hits.merge(path, 1L, Long::sum);                 // never get-then-put` },
  { id: 'lld-producer', f: 'robust', name: 'Work arrives faster than it is done',
    hear: ['"Download 500 files with 8 at a time"', '"Parse while reading"', '"Do not run out of memory"'],
    ask: 'What should happen when the backlog is full: wait, drop, or refuse?',
    first: 'Put a bounded queue between producers and a fixed pool of workers. When it is full, the producer waits or gets an error.',
    tools: ['thread-safety', 'backpressure', 'message-queues'], pats: ['Producer-consumer', 'Thread pool'],
    watch: ['Unbounded queues hide the problem until memory runs out.', 'Starting a new thread per task. Use an executor with a fixed size.'],
    qs: ['file-downloader', 'web-crawler', 'bulk-import', 'online-judge', 'metrics-system'],
    explain: `Inside one program, the same backpressure ideas as in distributed queues apply. A <code>BlockingQueue</code> with a fixed capacity makes producers wait when consumers fall behind, so memory stays flat. An <code>ExecutorService</code> with a fixed number of threads controls how much runs at once, which protects the network, the disk and the service you are calling. Shut it down cleanly, and decide what happens to work still in the queue.`,
    code: `final class Downloader implements AutoCloseable {
  private final BlockingQueue<URI> queue = new ArrayBlockingQueue<>(1_000);  // bounded
  private final ExecutorService workers = Executors.newFixedThreadPool(8);
  private final Fetcher fetcher;

  Downloader(Fetcher fetcher) {
    this.fetcher = fetcher;
    for (int i = 0; i < 8; i++) workers.execute(this::work);
  }
  void submit(URI uri) throws InterruptedException { queue.put(uri); }   // waits when full

  private void work() {
    try {
      while (!Thread.currentThread().isInterrupted()) {
        URI next = queue.take();                        // waits when empty
        try { fetcher.fetch(next); }
        catch (IOException e) { System.err.println("failed " + next + ": " + e); }
      }
    } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
  }
  @Override public void close() { workers.shutdownNow(); }
}` },
  { id: 'lld-fail', f: 'robust', name: 'Calls that can fail or hang',
    hear: ['"The partner API is sometimes slow"', '"Files can be half written"', '"What if it throws halfway?"'],
    ask: 'Which failures can we recover from here, and which must the caller hear about?',
    first: 'Set a timeout on every outside call, close resources with try-with-resources, retry only idempotent work, and turn low-level errors into meaningful ones at the boundary.',
    tools: ['error-handling', 'retries', 'idempotency'], pats: ['Retry with backoff', 'Fail fast'],
    watch: ['catch (Exception e) {} that hides the error and continues with bad data.', 'Retrying a non-idempotent call, such as "charge card", without an idempotency key.'],
    qs: ['file-downloader', 'webhooks', 'payment-gateway', 'weather-app', 'llm-assistant'],
    explain: `Good error handling decides, at each layer, what an error means there. A low-level <code>SocketTimeoutException</code> means little to the order service; "payment provider unavailable, try later" means a lot. Validate input as early as possible and fail fast with a clear message. Never leave files or connections open on an error path: try-with-resources closes them for you. Retry only what is safe to repeat, with a limit and growing pauses, and let everything else fail loudly.`,
    code: `<T> T withRetry(Callable<T> call, int maxTries) throws Exception {
  Duration wait = Duration.ofMillis(200);
  for (int attempt = 1; ; attempt++) {
    try {
      return call.call();
    } catch (TransientException e) {                 // only errors worth retrying
      if (attempt == maxTries) throw e;
      long jitter = ThreadLocalRandom.current().nextLong(wait.toMillis() + 1);
      Thread.sleep(jitter);                          // full jitter, then double
      wait = wait.multipliedBy(2);
    }                                                // anything else fails at once
  }
}

void saveReport(Path target, Report r) throws IOException {
  Path tmp = target.resolveSibling(target.getFileName() + ".tmp");
  try (var out = Files.newBufferedWriter(tmp)) {     // closed even on error
    r.writeTo(out);
  }
  Files.move(tmp, target, StandardCopyOption.ATOMIC_MOVE);  // never half a file
}` },
  { id: 'lld-test', f: 'robust', name: 'Code that is hard to test',
    hear: ['"It works, but we cannot test it without the real database"', '"The test waits an hour for expiry"', '"It calls new everywhere"'],
    ask: 'What does this class need from the outside world, and can a test supply it?',
    first: 'Pass every collaborator, including the clock, through the constructor as an interface. Keep the rules in plain methods without side effects.',
    tools: ['testable-code', 'solid', 'interface-design'], pats: ['Dependency injection', 'Fake objects'],
    watch: ['Static calls such as Instant.now() or Database.get() inside business logic.', 'Mocks that check every internal call: the test breaks whenever you refactor.'],
    qs: ['di-framework', 'url-shortener', 'smart-parking', 'job-scheduler', 'calendar'],
    explain: `Code is hard to test when it reaches out and grabs things itself: the current time, a database connection, a random number, an HTTP client. Turn those into constructor parameters typed as interfaces. In production you pass the real ones; in tests you pass a fixed clock, an in-memory repository and a recording publisher. Then each test checks one behaviour quickly and the same way every time. This is the main practical reason for dependency injection.`,
    code: `final class HoldService {
  private final Clock clock;                 // not Instant.now()
  private final HoldRepository holds;
  HoldService(Clock clock, HoldRepository holds) { this.clock = clock; this.holds = holds; }

  boolean isExpired(Hold h) { return !clock.instant().isBefore(h.expiresAt()); }
}

@Test void holdExpiresAfterTenMinutes() {
  var start = Instant.parse("2027-05-14T10:00:00Z");
  var repo = new InMemoryHoldRepository();
  var hold = new Hold(1, start.plus(Duration.ofMinutes(10)));

  var before = new HoldService(Clock.fixed(start.plusSeconds(599), ZoneOffset.UTC), repo);
  var after  = new HoldService(Clock.fixed(start.plusSeconds(600), ZoneOffset.UTC), repo);
  assertFalse(before.isExpired(hold));
  assertTrue(after.isExpired(hold));        // no waiting, same result every run
}` }
];
