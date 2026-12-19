/* Concepts, part 4: code-level design (LLD). Classes, SOLID, UML, patterns, state machines, threads, errors, tests, interfaces */

SD.c({
  id: 'oop',
  short: `A class is a blueprint, an object is one thing built from it, and an interface is a promise of what it can do. Encapsulation, abstraction, inheritance and polymorphism build on these.`,
  picture: `A car factory. The design drawing is the class. Each car that rolls off the line is an object, with its own colour and its own mileage. The pedals and steering wheel are the interface: any driver can drive any car without knowing the engine. The bonnet is locked, so nobody adjusts the fuel mix by hand (encapsulation). An estate car is a car with a bigger boot (inheritance). And "press the accelerator" makes a petrol car and an electric car go forward in completely different ways (polymorphism).`,
  why: `A program is data plus the code that changes it. In a small script any function can change any variable, and that is fine. In a program of 50,000 lines it means a bug in the report code can set a balance to minus 500, and nobody can find where it happened. Object-oriented programming groups each piece of data with the only code allowed to change it, and lets the rest of the program depend on what something can do instead of how it does it. That is what lets a team change one part without breaking the others.`,
  how: `<p><b>Class and object.</b> A class describes a kind of thing: its fields (data) and its methods (behaviour). An object is one instance, made with <code>new</code>. <code>new BankAccount("A-1")</code> and <code>new BankAccount("A-2")</code> share the code, but each has its own balance. The code below shows all four ideas.</p><p><b>Encapsulation</b> means the fields are <code>private</code> and change only through methods that keep the rules. <code>withdraw</code> refuses to go below zero, and no caller can make the balance negative, because no caller can reach the field. If the rule changes, you change one method.</p><p><b>Abstraction</b> means callers see what an object does, not how. The checkout code sees <code>PaymentMethod.pay(cents)</code>. It does not know whether that calls a card network or moves money out of a wallet.</p><p><b>An interface</b> is that promise written down: method signatures with no state. A class <code>implements</code> it and must supply the methods, and one class can implement many interfaces. An <b>abstract class</b> can also hold fields and shared code, but a class can extend only one, so reach for an interface first.</p><p><b>Inheritance</b> (<code>extends</code>) makes a new class from an existing one: a <code>SavingsAccount</code> is a <code>BankAccount</code> that also earns interest. It reuses code, but it ties the child to the parent's inner workings, so keep it for a true "is a" relation (see [[composition]]).</p><p><b>Polymorphism</b> means one call, many behaviours. The loop calls <code>m.pay(500)</code> on each item. At run time the JVM looks at each object's real class and runs <code>Card.pay</code> or <code>Wallet.pay</code>. This is why you can add a <code>GiftCard</code> next year without touching the checkout loop, and it is the idea under almost every pattern in [[behavioural-patterns]].</p><p>Java 21 adds <b>records</b>, short immutable data classes, and <b>sealed</b> interfaces, which list every allowed implementation. [[q:parking-lot|The parking lot]] uses all of these in one model.</p>`,
  code: `// ENCAPSULATION: the balance can only change through methods that keep the rule
public class BankAccount {
    private final String id;
    private long balanceCents;              // private: nobody outside can set it to -500

    public BankAccount(String id) { this.id = id; }

    public void deposit(long cents) {
        if (cents <= 0) throw new IllegalArgumentException("deposit must be positive");
        balanceCents += cents;
    }

    public void withdraw(long cents) {
        if (cents > balanceCents) throw new IllegalStateException("insufficient funds in " + id);
        balanceCents -= cents;
    }

    public long balanceCents() { return balanceCents; }
}

// INHERITANCE: a SavingsAccount IS a BankAccount, plus interest
public class SavingsAccount extends BankAccount {
    private final double yearlyRate;

    public SavingsAccount(String id, double yearlyRate) { super(id); this.yearlyRate = yearlyRate; }

    public void addMonthlyInterest() {
        long interest = Math.round(balanceCents() * yearlyRate / 12);
        if (interest > 0) deposit(interest);   // reuses the parent's rule-keeping method
    }
}

// ABSTRACTION: callers know WHAT a payment method does, not HOW
public interface PaymentMethod {
    Receipt pay(long cents);
}

public record Receipt(String method, long cents) {}

public record Card(String token) implements PaymentMethod {
    public Receipt pay(long cents) { /* call the card network with the token */ return new Receipt("card", cents); }
}

public record Wallet(BankAccount account) implements PaymentMethod {
    public Receipt pay(long cents) { account.withdraw(cents); return new Receipt("wallet", cents); }
}

// POLYMORPHISM: one call site; each object's real class picks the code at run time
BankAccount acc = new BankAccount("A-1");
acc.deposit(1_000);
List<PaymentMethod> methods = List.of(new Card("tok_123"), new Wallet(acc));
for (PaymentMethod m : methods) {
    Receipt r = m.pay(500);                 // Card.pay for the first, Wallet.pay for the second
}`,
  use: [`Grouping data with the rules that protect it: an account and its balance rules, a booking and its status changes.`, `Interfaces where you expect more than one implementation: payment methods, storage back ends, notification channels.`, `Polymorphism instead of the same if/else on a type field repeated in several methods.`, `Records for plain data that is passed around: requests, results, events.`],
  avoid: [`A class for every noun. A function or a record is often enough; a class earns its place by protecting a rule or hiding a choice.`, `A getter and a setter for every field. A public <code>setBalance</code> is a public field with extra steps; offer actions such as <code>deposit</code> instead.`, `Deep inheritance trees such as Animal, Mammal, Dog, Puppy. Each level is tied to the one above it, and three levels is already a lot.`],
  confuse: [
    { m: `Encapsulation means private fields with getters and setters.`, fix: `A setter for every field still lets any caller put the object in a broken state. Encapsulation means the rules live inside: the object offers actions that keep it valid.` },
    { m: `Polymorphism needs inheritance.`, fix: `It needs a shared type, and an interface is enough. In good Java code most polymorphism goes through interfaces, not parent classes.` }
  ],
  senior: [
    { say: `Tell, don't ask.`, mean: `Do not read an object's data and decide for it (<code>if (acc.getBalance() >= x) acc.setBalance(...)</code>). Tell it what you want (<code>acc.withdraw(x)</code>) and let it apply its own rules.` },
    { say: `Program to the interface.`, mean: `Declare variables and parameters with the interface type (<code>List</code>, <code>PaymentMethod</code>), not the concrete class (<code>ArrayList</code>, <code>Card</code>), so the concrete choice can change in one place.` },
    { say: `These classes are just bags of getters.`, mean: `All the rules live in big service classes and the domain objects hold only data. It works, but the same rule ends up copied, and one copy gets forgotten.` }
  ],
  work: `Pick one class in your service that has public setters. Find who calls each setter, and ask what rule the caller was trying to apply. If two callers apply the same rule, that rule belongs in a method on the class. Then search for <code>instanceof</code> or a <code>switch</code> on a type field: each one is a place where polymorphism could take over.`,
  check: [
    { q: `Two objects of the same class: what do they share, and what not?`, a: `They share the code (the methods). Each has its own copy of the instance fields.` },
    { q: `In the code, why can no caller make the balance negative?`, a: `The field is private, and the only methods that change it check the rule first.` },
    { q: `<code>m.pay(500)</code> runs different code for different items. What decides which?`, a: `The real class of the object at run time (dynamic dispatch), not the declared type of the variable.` },
    { q: `Two unrelated classes need the same promise. Interface or abstract class?`, a: `An interface. A class can implement many interfaces but extend only one class.` }
  ],
  sources: [
    { t: 'Oracle Java Tutorials: Object-oriented programming concepts', u: 'https://docs.oracle.com/javase/tutorial/java/concepts/index.html' },
    { t: 'Oracle Java Tutorials: What is an interface?', u: 'https://docs.oracle.com/javase/tutorial/java/concepts/interface.html' },
    { t: 'Oracle Java Tutorials: Polymorphism', u: 'https://docs.oracle.com/javase/tutorial/java/IandI/polymorphism.html' }
  ]
});

SD.c({
  id: 'solid',
  short: `Five rules of thumb for classes that are easy to change: one reason to change, extend without editing, honest subtypes, small interfaces, and depending on abstractions instead of details.`,
  picture: `A well-run kitchen. Each cook has one job (single responsibility). A new dish adds a recipe card; nobody rebuilds the stove (open-closed). A stand-in chef can take any chef's place without the diners noticing (Liskov). The pastry cook is not handed the butcher's knives (interface segregation). Cooks ask for "a frying pan", not for one exact pan bolted to one wall (dependency inversion).`,
  why: `Code that works today will be changed many times. Robert C. Martin collected five principles, around 2000, from what made object-oriented code painful to change: one edit rippling into ten files, a fix in billing breaking the PDF export, tests that need a real database to run. The first letters spell SOLID. They are smells to look for when change hurts, not rules to apply to every class on day one.`,
  how: `<p><b>S: Single responsibility.</b> A class should have one reason to change, meaning one group of people who ask for changes. Smell: <code>InvoiceService</code> computes tax, renders the PDF and sends the email. Finance changes a tax rule, and the release also carries marketing's half-finished PDF layout. Fix: <code>InvoiceCalculator</code>, <code>InvoicePdfRenderer</code> and <code>InvoiceMailer</code>, each serving one concern.</p><p><b>O: Open-closed.</b> Open for extension, closed for modification: add behaviour by adding code, not by editing code that works. Smell: a <code>switch</code> on customer type inside <code>price()</code>, so every new tier edits it and risks the others. Fix: a <code>DiscountPolicy</code> interface and one class per tier, as in the code.</p><p><b>L: Liskov substitution.</b> A subtype must keep every promise of its parent, so code written for the parent still works with the child. Smell: <code>Square extends Rectangle</code>. Code that sets width 5 and height 4 expects area 20 and gets 16. Another smell: a subclass method that throws <code>UnsupportedOperationException</code>. Fix: do not make it a subtype. Give each its own type, or make the shapes immutable so the setter promise never exists.</p><p><b>I: Interface segregation.</b> Callers should not depend on methods they do not use. Smell: <code>Machine</code> has <code>print</code>, <code>scan</code> and <code>fax</code>, and the cheap printer's <code>fax</code> throws. Fix: separate <code>Printer</code>, <code>Scanner</code> and <code>Fax</code> interfaces; the big office machine implements all three.</p><p><b>D: Dependency inversion.</b> Business rules depend on interfaces they own, and the database or HTTP code implements those interfaces. Smell: <code>new MySqlCustomerRepo()</code> inside <code>PriceService</code>, so every test needs MySQL. Fix: the service asks for a <code>CustomerRepository</code> in its constructor (see [[testable-code]]).</p><p><b>The cost.</b> Each fix adds a type to read. Apply a principle when the change it protects against has happened or clearly will, often the second or third time. A <code>switch</code> with two cases that never grows is fine as it is.</p>`,
  code: `// BEFORE: breaks open-closed and dependency inversion.
// Every new tier edits this method, and the class builds its own MySQL access.
class OldPriceService {
    private final MySqlCustomerRepo repo = new MySqlCustomerRepo();

    long price(String customerId, long cents) {
        Customer c = repo.find(customerId);
        switch (c.tier()) {
            case "GOLD":   return cents * 80 / 100;
            case "SILVER": return cents * 90 / 100;
            default:       return cents;
        }
    }
}

// AFTER: a new tier is a new class (open for extension, closed for modification)
interface DiscountPolicy {
    boolean appliesTo(Customer c);
    long apply(long cents);
}

record TierDiscount(String tier, int percentOff) implements DiscountPolicy {
    public boolean appliesTo(Customer c) { return c.tier().equals(tier); }
    public long apply(long cents)        { return cents * (100 - percentOff) / 100; }
}

// The service owns this interface; MySQL code implements it (dependency inversion)
interface CustomerRepository { Customer find(String id); }

class PriceService {
    private final CustomerRepository customers;
    private final List<DiscountPolicy> policies;

    PriceService(CustomerRepository customers, List<DiscountPolicy> policies) {
        this.customers = customers;
        this.policies = List.copyOf(policies);
    }

    long price(String customerId, long cents) {
        Customer c = customers.find(customerId);
        return policies.stream()
                .filter(p -> p.appliesTo(c))
                .findFirst()
                .map(p -> p.apply(cents))
                .orElse(cents);
    }
}
// Wiring: new PriceService(new MySqlCustomerRepo(), List.of(new TierDiscount("GOLD", 20), new TierDiscount("SILVER", 10)))
// Test:   new PriceService(id -> new Customer(id, "GOLD"), List.of(new TierDiscount("GOLD", 20)))

// LISKOV smell: callers of Rectangle expect setWidth to leave the height alone
class Rectangle {
    protected int w, h;
    void setWidth(int w)  { this.w = w; }
    void setHeight(int h) { this.h = h; }
    int area()            { return w * h; }
}
class Square extends Rectangle {
    @Override void setWidth(int w)  { this.w = w; this.h = w; }   // quietly breaks the parent's promise
    @Override void setHeight(int h) { this.w = h; this.h = h; }
}
// r.setWidth(5); r.setHeight(4); r.area()  ->  20 for a Rectangle, 16 for a Square

// INTERFACE SEGREGATION: small interfaces, combined only where real
interface Printer { void print(Document d); }
interface Scanner { Image scan(); }
class CheapPrinter implements Printer { public void print(Document d) { /* ... */ } }
class OfficeMachine implements Printer, Scanner { /* both, honestly */ }`,
  use: [`When one small change keeps touching many files, or one file keeps changing for unrelated reasons.`, `In code review, to name a problem precisely: "this subclass breaks Liskov" is shorter than a paragraph.`, `At the edges of your business logic (database, HTTP, queues), where dependency inversion pays back at once in easier tests.`],
  avoid: [`An interface for every class "for open-closed". An interface with one implementation and no test double is just one more file to read.`, `Splitting a 60-line class into five for single responsibility. If one person changes it for one reason, it has one responsibility.`, `Using SOLID as a scorecard in reviews. The useful question is always which change got easier.`],
  confuse: [
    { m: `Single responsibility means a class should do only one thing.`, fix: `Martin defines it as one reason to change: one source of change requests. A class can have several methods that all serve that one concern.` },
    { m: `Dependency inversion is the same as dependency injection.`, fix: `Inversion is about which way the source code depends: rules on interfaces, not on details. Injection is one way to hand over the implementation at run time. You can inject a concrete MySQL class and invert nothing.` }
  ],
  senior: [
    { say: `Where is the seam?`, mean: `Where can we swap an implementation without editing the code that uses it? Usually an interface passed in through the constructor.` },
    { say: `That subclass is lying.`, mean: `It claims to be a kind of its parent but breaks one of the parent's promises, a Liskov problem. Some caller will be surprised in production.` },
    { say: `Let's wait for the third case.`, mean: `Do not build the extension point yet. With two cases an if is clearer; the third case shows what really varies.` }
  ],
  work: `Find the files in your service that changed most in the last six months: <code>git log --since="6 months ago" --format= --name-only | sort | uniq -c | sort -rn | head</code>. For the top class, read the commit messages. If they serve different groups (pricing, emails, reports), it has several reasons to change. Then look inside it for a <code>new</code> of a database or HTTP class: that is a dependency inversion candidate.`,
  check: [
    { q: `<code>ReadOnlyList extends ArrayList</code> and its <code>add</code> throws. Which principle is broken?`, a: `Liskov substitution. Code written for <code>ArrayList</code> expects <code>add</code> to work.` },
    { q: `Adding a customer tier means editing a <code>switch</code> in three places. Which principle, and which fix?`, a: `Open-closed. Put the varying behaviour behind an interface and add one class per tier.` },
    { q: `Why does dependency inversion make testing easier?`, a: `The class depends on an interface, so a test can pass an in-memory fake instead of a real database.` }
  ],
  sources: [
    { t: 'Robert C. Martin: The principles of OOD', u: 'http://butunclebob.com/ArticleS.UncleBob.PrinciplesOfOod' },
    { t: 'Robert C. Martin: The single responsibility principle', u: 'https://blog.cleancoder.com/uncle-bob/2014/05/08/SingleReponsibilityPrinciple.html' },
    { t: 'Robert C. Martin: Solid relevance', u: 'https://blog.cleancoder.com/uncle-bob/2020/10/18/Solid-Relevance.html' }
  ]
});

SD.c({
  id: 'composition',
  short: `Build a class by holding other objects and calling them, instead of extending a class. You reuse code without depending on the parent's internals, and you can swap the parts at run time.`,
  picture: `Inheritance is building your flat on top of someone else's house: you get the walls for free, but if the owner downstairs moves a pillar, your floor cracks. Composition is renting rooms and furnishing them with furniture you choose: you depend only on the doors and the keys, and you can swap the sofa without touching the building.`,
  why: `Inheritance looks like the cheapest reuse: write <code>extends</code> and get every method. But the child now depends on how the parent is written, not only on what it promises. When the parent calls one of its own methods internally, or gains a new method in a later version, the child can break without a line of its own changing. This is the fragile base class problem. Joshua Bloch's Effective Java gives a whole item to it, "favour composition over inheritance", with an example very like the one below.`,
  how: `<p><b>The fragile subclass.</b> You want a set that counts how many elements were ever added. You extend <code>HashSet</code> and override <code>add</code> and <code>addAll</code> to count. Then you call <code>addAll(List.of("a", "b", "c"))</code>:</p><ol><li>Your <code>addAll</code> adds 3 to the count and calls <code>super.addAll</code>.</li><li><code>HashSet</code> inherits <code>addAll</code> from <code>AbstractCollection</code>, which loops and calls <code>add</code> for each element.</li><li>Because of polymorphism, that is <em>your</em> <code>add</code>, which counts each element again.</li><li>The count is 6, not 3.</li></ol><p>Nothing in <code>HashSet</code>'s documented promise says that <code>addAll</code> calls <code>add</code>. It is an internal detail, a <b>self-use</b>, and your subclass now depends on it. Deleting your <code>addAll</code> override "fixes" it, until a future JDK changes the detail. A second danger: if the parent later gains another method that adds elements, your counting silently misses it.</p><p><b>The fix is composition and forwarding.</b> The new class holds a <code>Set</code> in a private field and passes calls on to it. When the inner set's <code>addAll</code> calls <code>add</code>, it calls its own <code>add</code>, which does not count. The wrapper depends only on the public contract of <code>Set</code>, and it works around any set: a <code>HashSet</code>, a <code>TreeSet</code>, a fake in a test. Wrapping with the same interface is the Decorator from [[structural-patterns]]. Bloch's version implements the whole <code>Set</code> interface through a reusable forwarding class; the code below keeps only a few methods.</p><p><b>Behaviour as parts.</b> Composition also stops class explosion. A notifier that is email or SMS, with or without retries, with or without logging, needs 8 subclasses to cover every mix. With composition it is 2 channel classes and 2 wrappers, combined at run time.</p><p><b>When inheritance is right:</b> a true "is a" relation, where the parent was designed for extension and documents which of its methods call which. An abstract class written by your own team for exactly this, or a <code>sealed</code> family of shapes, are good examples. Every other class should be <code>final</code>.</p>`,
  code: `// THE FRAGILE SUBCLASS: count every element ever added
public class CountingHashSet<E> extends HashSet<E> {
    private int addCount = 0;

    @Override public boolean add(E e) {
        addCount++;
        return super.add(e);
    }

    @Override public boolean addAll(Collection<? extends E> c) {
        addCount += c.size();
        return super.addAll(c);     // the inherited addAll calls add() for each element...
    }

    public int addCount() { return addCount; }
}

var s = new CountingHashSet<String>();
s.addAll(List.of("a", "b", "c"));
s.addCount();                       // 6, not 3: each element counted in addAll AND again in add

// THE FIX: hold a Set (has-a), forward to it, count on the way through
public final class CountingSet<E> {
    private final Set<E> inner;     // any Set: HashSet, TreeSet, a fake
    private int addCount = 0;

    public CountingSet(Set<E> inner) { this.inner = inner; }

    public boolean add(E e) {
        addCount++;
        return inner.add(e);
    }

    public boolean addAll(Collection<? extends E> c) {
        addCount += c.size();
        return inner.addAll(c);     // inner calls ITS OWN add, not ours: nothing counted twice
    }

    public boolean contains(Object o) { return inner.contains(o); }
    public int size()                 { return inner.size(); }
    public int addCount()             { return addCount; }
}

// BEHAVIOUR AS PARTS instead of 8 subclasses
interface Channel { void send(String to, String text); }

final class RetryingChannel implements Channel {
    private final Channel next; private final int attempts;
    RetryingChannel(Channel next, int attempts) { this.next = next; this.attempts = attempts; }
    public void send(String to, String text) {
        for (int i = 1; ; i++) {
            try { next.send(to, text); return; }
            catch (RuntimeException e) { if (i == attempts) throw e; }
        }
    }
}
// Channel sms = new RetryingChannel(new LoggingChannel(new SmsChannel()), 3);`,
  use: [`Reusing behaviour from a class you do not own, such as JDK collections or a library client.`, `Adding a cross-cutting feature (counting, logging, caching, retries) around an existing interface.`, `Choosing a behaviour at run time: a pricing rule, a storage back end, a retry policy.`],
  avoid: [`Wrapping a huge interface by hand when you need one method from it. Depend on a small interface of your own instead.`, `Forcing composition onto a real, stable "is a" family that your team controls; a small sealed hierarchy can be clearer.`, `Leaving every class open for extension "just in case". A class not designed and documented for inheritance should be <code>final</code>.`],
  confuse: [
    { m: `Composition over inheritance means never using inheritance.`, fix: `It means preferring composition for reuse. Implementing an interface is fine; it is what makes composition work. Extending a concrete class whose internals you do not control is the risky part.` },
    { m: `If my tests pass, the subclass is safe.`, fix: `They pass against today's parent. The fragile base class problem is about the next version of the parent changing a detail your subclass relied on.` }
  ],
  senior: [
    { say: `Has-a, not is-a.`, mean: `The new class uses the other one; it is not a special kind of it. Hold a field instead of extending.` },
    { say: `Design for inheritance or forbid it.`, mean: `Bloch's rule: either document which methods call which, so subclasses know the self-use, or make the class final.` },
    { say: `Wrap it, don't extend it.`, mean: `Put your behaviour in a class that holds the original and forwards to it, so the original can be anything with that interface.` }
  ],
  work: `Search your codebase for <code>extends</code> on classes that are concrete and not written by your team: <code>extends HashMap</code>, <code>extends ArrayList</code>, or a library's client class. For each, list which parent methods it overrides, and check whether the parent calls any of them internally. Those are the fragile ones.`,
  check: [
    { q: `The counting subclass reports 6 after adding 3 elements. Why?`, a: `The inherited <code>addAll</code> calls <code>add</code> for each element, and that runs the subclass's counting <code>add</code>, so each is counted twice.` },
    { q: `Why does the wrapper not double-count?`, a: `The inner set's <code>addAll</code> calls the inner set's own <code>add</code>, not the wrapper's.` },
    { q: `Two channels, optional retry, optional logging. How many classes with inheritance, and with composition?`, a: `8 subclasses for every mix, against 2 channel classes plus 2 wrappers combined at run time.` }
  ],
  sources: [
    { t: 'Oracle Java Magazine: Inheritance and composition (excerpt from Effective Java)', u: 'https://blogs.oracle.com/javamagazine/post/java-inheritance-composition' },
    { t: 'MIT 6.005: Inheritance and composition', u: 'https://web.mit.edu/6.005/www/fa14/classes/14-inheritance/' },
    { t: 'Refactoring.Guru: Replace inheritance with delegation', u: 'https://refactoring.guru/replace-inheritance-with-delegation' }
  ]
});

SD.c({
  id: 'class-diagrams',
  short: `A UML class diagram draws classes as boxes and relationships as lines: association, aggregation, composition, inheritance, realisation and dependency, with numbers that say how many.`,
  picture: `A family tree crossed with a floor plan. The boxes are people or rooms, and the kind of line between two boxes says how they are related: parent and child, owner and owned, or neighbours who talk now and then. The small numbers on each line say "exactly one", "none or one" or "many".`,
  why: `Code shows one class at a time. To agree on a design, or to explain one in an interview in five minutes, people need to see the classes together and how they connect. UML (Unified Modeling Language) fixed the symbols in the 1990s, so that a box and a diamond mean the same to everyone. Most teams today use it as a quick sketch on a whiteboard rather than a full blueprint, which is how Martin Fowler recommends using it.`,
  how: `<p><b>The box</b> has three parts: name, fields, methods. <code>- balance: long</code> is a private field; <code>+ deposit(cents: long): void</code> is a public method. Visibility: <code>+</code> public, <code>-</code> private, <code>#</code> protected, <code>~</code> package. An interface has <code>&lt;&lt;interface&gt;&gt;</code> above its name; abstract names are in italics.</p><table><thead><tr><th>Relation</th><th>Drawn as</th><th>Means</th><th>In Java</th></tr></thead><tbody><tr><td>Association</td><td>Solid line; an arrow shows direction</td><td>Knows about and keeps a reference: a <code>Ticket</code> knows its <code>Spot</code></td><td>A field</td></tr><tr><td>Aggregation</td><td>Hollow diamond at the whole</td><td>Whole and parts, but parts live on alone: a <code>Team</code> and its <code>Player</code>s</td><td>A field set from outside; the part may be shared</td></tr><tr><td>Composition</td><td>Filled diamond at the whole</td><td>The whole creates and owns the parts, which die with it: an <code>Order</code> and its <code>OrderLine</code>s</td><td>Created inside, never handed out to keep</td></tr><tr><td>Inheritance</td><td>Solid line, hollow triangle at the parent</td><td><code>Car</code> is a <code>Vehicle</code></td><td><code>extends</code></td></tr><tr><td>Realisation</td><td>Dashed line, hollow triangle at the interface</td><td><code>CardPayment</code> fulfils <code>PaymentMethod</code></td><td><code>implements</code></td></tr><tr><td>Dependency</td><td>Dashed arrow</td><td>Uses it for a moment</td><td>A parameter or local variable, no field</td></tr></tbody></table><p><b>Multiplicity</b> sits at each end of a line: <code>1</code>, <code>0..1</code>, <code>*</code> (any number) or <code>1..*</code> (at least one). Read it as "one Level has <code>1..*</code> Spots; one Spot belongs to exactly <code>1</code> Level". Multiplicity is where design decisions hide: can a spot hold two vehicles? Can an order have no lines?</p><p><b>Sketching one in an interview</b>, for example [[q:parking-lot|the parking lot]]:</p><ol><li>Underline the nouns in the requirements: lot, level, spot, vehicle, ticket, payment. These are candidate classes.</li><li>Underline the verbs: park, leave, pay. They become methods on the class that owns the data they change.</li><li>Draw 5 to 8 boxes with only the important fields. Skip getters.</li><li>Add lines and multiplicities, and say each one aloud: "one ticket per parked vehicle".</li><li>Mark interfaces where behaviour varies: <code>PricingStrategy</code>, <code>PaymentMethod</code>.</li><li>Walk one use case through the boxes to prove the lines are enough.</li></ol><p>The code below is the same model written in PlantUML, a tool that draws diagrams from text, followed by the Java each kind of line becomes.</p>`,
  code: `' PlantUML text. *-- composition, o-- aggregation, --> association,
' --|> inheritance, ..|> realisation, ..> dependency
ParkingLot  "1" *-- "1..*" Level
Level       "1" *-- "1..*" Spot
Ticket      "*" --> "1"    Spot      : for
Spot        "1" --> "0..1" Vehicle   : holds
Car         --|> Vehicle
Truck       --|> Vehicle
CardPayment ..|> PaymentMethod
ParkingService ..> Clock             : reads time
Team        "1" o-- "*"    Player

// The same lines in Java
final class Level {
    private final List<Spot> spots = new ArrayList<>();      // composition: created and owned here
    Level(int count) { for (int i = 0; i < count; i++) spots.add(new Spot(i)); }
}

final class Team {
    private final List<Player> players;                       // aggregation: players come from outside
    Team(List<Player> players) { this.players = List.copyOf(players); }
}

final class Spot {
    private final int number;
    private Vehicle vehicle;                                  // association, 0..1: null when free
    Spot(int number) { this.number = number; }
}

record Ticket(String id, Spot spot, Instant entered) {}      // association to exactly 1 Spot

abstract class Vehicle { abstract int size(); }
final class Car extends Vehicle { int size() { return 1; } } // inheritance

interface PaymentMethod { void pay(long cents); }
final class CardPayment implements PaymentMethod {            // realisation
    public void pay(long cents) { /* call the card provider */ }
}

final class ParkingService {
    long minutesParked(Ticket t, Clock clock) {               // dependency: used here, not stored
        return Duration.between(t.entered(), clock.instant()).toMinutes();
    }
}`,
  use: [`Agreeing on a design before coding, on a whiteboard or in a pull request description.`, `Low-level design interviews such as [[q:elevator|the elevator]], where the class diagram is the main thing you produce.`, `Documenting the core of a service: the 6 to 10 classes a new joiner must understand first.`],
  avoid: [`Drawing every class, getter and helper. Nobody reads a diagram with 40 boxes.`, `Long arguments about aggregation versus plain association. Many experts treat aggregation as nearly meaningless; if unsure, draw a plain line and say in words what you mean.`, `Detailed hand-drawn diagrams kept next to code that changes weekly. They go out of date; keep them small or generate them from the code.`],
  confuse: [
    { m: `The diamond goes on the part.`, fix: `It goes on the whole: the <code>Order</code> end of the line between <code>Order</code> and <code>OrderLine</code>.` },
    { m: `UML composition and "composition over inheritance" are the same idea.`, fix: `Related but different. The design principle means "hold an object and call it", which UML may draw as association, aggregation or composition. UML composition specifically means ownership with a shared lifetime.` }
  ],
  senior: [
    { say: `What's the multiplicity there?`, mean: `How many Bs can one A have, and can it be none? The answer decides fields, null checks, database constraints and edge cases.` },
    { say: `Just sketch it.`, mean: `Draw the main boxes and lines in a minute so we can argue about the design, not about UML rules.` }
  ],
  work: `Pick the core package of your service and draw its 5 to 8 main classes on paper, with relationships and multiplicities, from the code alone. Then show it to a senior colleague and ask what is wrong or missing. What they correct is the part of the design you had not understood yet.`,
  check: [
    { q: `An invoice and its invoice lines: filled diamond or hollow?`, a: `Filled (composition). The lines are created by the invoice and mean nothing without it.` },
    { q: `How do you draw "CardPayment implements PaymentMethod"?`, a: `A dashed line with a hollow triangle pointing at <code>PaymentMethod</code> (realisation).` },
    { q: `A method takes a <code>Clock</code> parameter but never stores it. Which relation is that?`, a: `A dependency, drawn as a dashed arrow.` },
    { q: `What does <code>0..1</code> at the Vehicle end of the Spot to Vehicle line mean?`, a: `A spot holds no vehicle or one vehicle, never two.` }
  ],
  sources: [
    { t: 'uml-diagrams.org: Class diagrams overview', u: 'https://www.uml-diagrams.org/class-diagrams-overview.html' },
    { t: 'uml-diagrams.org: Association, aggregation and composition', u: 'https://www.uml-diagrams.org/association.html' },
    { t: 'Martin Fowler: UML as sketch', u: 'https://martinfowler.com/bliki/UmlAsSketch.html' }
  ]
});

SD.c({
  id: 'creational-patterns',
  short: `Patterns for creating objects: factory method, abstract factory, builder, singleton and prototype. They hide which class gets built, or how a complicated object is put together.`,
  picture: `A restaurant. You order "today's soup" and the kitchen decides which pot it comes from (factory method). You choose the Italian menu and every course matches (abstract factory). You build a sandwich at the counter step by step, and it is wrapped only when you say "done" (builder). There is one head chef, and every cook is told who that is instead of going to look for them (one instance, passed in). The bakery copies a finished sample cake instead of inventing it again (prototype).`,
  why: `Writing <code>new SmsNotifier(...)</code> ties the calling code to one concrete class and one constructor. That is fine until the class should depend on the situation (SMS or email, cloud or local), until the constructor has nine parameters, or until everyone must share one instance. The creational patterns from the 1994 "Gang of Four" book name the common ways to move that decision out of the caller.`,
  how: `<p><b>Factory method.</b> A method decides which concrete class to create, and the caller sees only the interface. In everyday Java it is usually a <b>static factory</b>: <code>List.of(...)</code>, <code>Notifier.forChannel(SMS)</code>. Unlike a constructor it has a name, can return a cached object or any subtype, and can change its choice later without touching callers. The Gang of Four version is an overridable <code>createX()</code> method in a base class, so each subclass picks its own product.</p><p><b>Abstract factory.</b> An interface that creates a <em>family</em> of objects that must match. <code>InfraFactory</code> has <code>blobStore()</code> and <code>queue()</code>. <code>AwsFactory</code> returns S3 and SQS clients; <code>LocalFactory</code> returns in-memory ones for tests. Swap the one factory and every part changes together, so nobody mixes an S3 store with a local queue by accident.</p><p><b>Builder.</b> For objects with many optional parts. <code>new HttpCall(url, "POST", body, 5000, 3, true, null)</code> is unreadable: was 5000 the timeout or the size limit? A builder names each step, fills in defaults, checks everything once in <code>build()</code>, and returns an immutable object. Bloch suggests it once a constructor has more than a handful of parameters.</p><p><b>Singleton.</b> A class that allows one instance and hands it out from a static method. The goal, one shared pool or config, is often right. The usual implementation causes trouble: it is a global variable, callers hide that they depend on it, tests cannot swap it, and lazy creation needs care with threads. If you truly need one, Bloch's safest form is an <code>enum</code> with a single value.</p><p><b>Dependency injection usually replaces it.</b> Create the one instance at startup and pass it into each constructor that needs it. You still have one instance (Spring calls this "singleton scope"), but every dependency is visible and a test can pass a fake. See [[testable-code]] and [[q:di-framework|the DI framework]].</p><p><b>Prototype</b>, briefly: make new objects by copying a configured one, such as a template invoice or a game unit with 20 settings. In Java use a copy constructor or a <code>toBuilder()</code> method; <code>clone()</code> is easy to get wrong with mutable fields.</p>`,
  code: `// BUILDER: named steps, defaults, one validation point, immutable result
public final class HttpCall {
    private final URI url;
    private final String method;
    private final Duration timeout;
    private final int maxRetries;
    private final Map<String, String> headers;

    private HttpCall(Builder b) {
        this.url = b.url; this.method = b.method; this.timeout = b.timeout;
        this.maxRetries = b.maxRetries; this.headers = Map.copyOf(b.headers);
    }

    public static Builder to(URI url) { return new Builder(url); }

    public static final class Builder {
        private final URI url;                            // required: taken up front
        private String method = "GET";                    // optional: sensible defaults
        private Duration timeout = Duration.ofSeconds(5);
        private int maxRetries = 0;
        private final Map<String, String> headers = new HashMap<>();

        private Builder(URI url) { this.url = Objects.requireNonNull(url); }
        public Builder post()                     { this.method = "POST"; return this; }
        public Builder timeout(Duration t)        { this.timeout = t; return this; }
        public Builder retries(int n)             { this.maxRetries = n; return this; }
        public Builder header(String k, String v) { headers.put(k, v); return this; }

        public HttpCall build() {                         // check combinations once, here
            if (maxRetries > 0 && method.equals("POST") && !headers.containsKey("Idempotency-Key"))
                throw new IllegalStateException("retrying a POST needs an Idempotency-Key");
            return new HttpCall(this);
        }
    }
}

HttpCall call = HttpCall.to(URI.create("https://api.example.com/pay"))
        .post().timeout(Duration.ofSeconds(3)).retries(2)
        .header("Idempotency-Key", "order-42")
        .build();

// STATIC FACTORY METHOD: callers say what they want, not which class
public enum Channel { EMAIL, SMS }

public interface Notifier {
    void send(String to, String text);

    static Notifier forChannel(Channel c) {
        return switch (c) {
            case EMAIL -> new EmailNotifier();
            case SMS   -> new SmsNotifier();
        };
    }
}

// SINGLETON, the old way: a global that every caller and every test shares
public enum LegacyConfig { INSTANCE; /* loaded once */ }

// USUALLY BETTER: one instance, created at startup and passed in
public final class Checkout {
    private final Notifier notifier;
    public Checkout(Notifier notifier) { this.notifier = notifier; }   // a test passes a fake
}

// main():  Notifier n = Notifier.forChannel(Channel.EMAIL);
//          Checkout checkout = new Checkout(n);   // the same n goes to everyone who needs it`,
  use: [`Static factories whenever a constructor's name would not say what you get, or you may later want to return a cached object or a different subtype.`, `A builder for objects with more than about four parameters, especially several optional ones of the same type.`, `Abstract factory when several objects must come from one family: one cloud, one database vendor, one UI theme.`, `Dependency injection for anything that should exist once: connection pools, HTTP clients, caches.`],
  avoid: [`A factory class around a single <code>new</code> that will never vary. It is indirection with no payoff.`, `Hand-written singletons with <code>getInstance()</code> for services. Tests cannot replace them, and every caller hides a dependency.`, `A builder for a record with two required fields. A constructor is clearer.`],
  confuse: [
    { m: `A static factory method and the Gang of Four Factory Method are the same.`, fix: `Both hide which class is created. The static one is a single method on a class or interface. The Gang of Four one is an overridable method that subclasses use to choose the product.` },
    { m: `Spring's singleton scope is the Singleton pattern.`, fix: `Spring makes one instance per container and injects it. There is no static <code>getInstance()</code>, and a test can create another. You keep the useful half of the pattern without the global.` }
  ],
  senior: [
    { say: `Don't new it up in there.`, mean: `A class should not create its own collaborators. It should ask for them in the constructor, so the caller or the DI container decides.` },
    { say: `Make the builder validate.`, mean: `Check how the fields fit together in <code>build()</code>, so an invalid object can never exist.` }
  ],
  work: `Search your codebase for <code>getInstance()</code> and for constructors with more than five parameters. For each singleton, find how its tests replace it; if they cannot, that is the cost you are paying. For each long constructor, read one call site and check whether you can tell which argument is which without opening the class.`,
  check: [
    { q: `Why is <code>Notifier.forChannel(SMS)</code> easier to change than <code>new SmsNotifier()</code> in 30 places?`, a: `The choice of class lives in one method, so you can change or add classes without touching the 30 callers.` },
    { q: `Where does a builder check that the fields fit together?`, a: `In <code>build()</code>, before the object is created, so no invalid object ever exists.` },
    { q: `What does dependency injection keep from Singleton, and what does it drop?`, a: `It keeps one shared instance. It drops the global access point, so dependencies are visible and tests can pass fakes.` }
  ],
  sources: [
    { t: 'Refactoring.Guru: Creational design patterns', u: 'https://refactoring.guru/design-patterns/creational-patterns' },
    { t: 'Refactoring.Guru: Builder', u: 'https://refactoring.guru/design-patterns/builder' },
    { t: 'Refactoring.Guru: Singleton', u: 'https://refactoring.guru/design-patterns/singleton' },
    { t: 'Martin Fowler: Inversion of control containers and the dependency injection pattern', u: 'https://martinfowler.com/articles/injection.html' }
  ]
});

SD.c({
  id: 'structural-patterns',
  short: `Patterns for fitting objects together: adapter converts one interface to another, decorator adds behaviour, proxy controls access, facade simplifies, and composite treats a tree like one item.`,
  picture: `Travel gear. A plug adapter lets your charger fit a foreign socket (adapter). A phone case adds a grip and a stand, and the phone still works the same (decorator). A hotel receptionist takes your request to the manager, or decides you cannot see them (proxy). A tour guide hides the trains, tickets and timetables behind "follow me" (facade). A box of boxes weighs the sum of what is inside, whether it holds items or more boxes (composite).`,
  why: `Real code is made of parts that were not designed together: a library with its own method names, a class you cannot change, a subsystem of fifteen classes. You need to connect them, add features around them and simplify them, without editing them. These five patterns are the standard ways, and they share one trick: an object that holds another object behind an interface.`,
  how: `<p><b>Adapter.</b> Your code expects <code>PaymentGateway.charge(customerId, cents)</code>. The bank's old SDK offers <code>submit(Map&lt;String, String&gt;)</code> and answers <code>"OK:ref"</code> or <code>"ERR:reason"</code>. An adapter implements your interface and translates the call and the answer, so the bank's odd types never reach your business logic. If you change bank, you write one new adapter and nothing else moves.</p><p><b>Decorator.</b> Same interface in, same interface out, with behaviour added: timing, logging, caching, retries. Each decorator holds the next one, so they stack: <code>new Timed(new Caching(new BankAdapter(sdk)))</code>. Java I/O works this way: <code>new BufferedReader(new InputStreamReader(in))</code>. It is [[composition]] in practice: no subclass for each combination.</p><p><b>Proxy.</b> Also the same interface, also a wrapper, but its job is to control access to one real object: create it only when first used (virtual proxy), check permission (protection proxy), or stand in for an object on another machine (remote proxy, such as a gRPC stub). Spring's <code>@Transactional</code> works through a proxy that opens and commits a transaction around your method. The code looks like a decorator; the intent differs.</p><p><b>Facade.</b> One simple class in front of a complicated subsystem. <code>CheckoutFacade.placeOrder(cart)</code> calls stock, pricing, payment and shipping in the right order. Callers learn one method instead of four services, and the subsystem stays available for callers who need more control.</p><p><b>Composite.</b> A tree where a single item and a group share one interface. A file and a folder both answer <code>size()</code>; a folder answers with the sum of its children, whatever they are. Menus, org charts, product bundles and screen layouts are composites. Client code never has to ask "is this a file or a folder?".</p><p><b>Choosing:</b> wrong shape of interface, adapter. Extra behaviour on the same interface, decorator. Control over when or whether the real object is reached, proxy. Too many classes for the caller, facade. A tree, composite.</p>`,
  code: `public interface PaymentGateway { Receipt charge(String customerId, long cents); }
public record Receipt(String reference, long cents) {}

// ADAPTER: make the bank's old SDK look like our interface
public final class BankAdapter implements PaymentGateway {
    private final LegacyBankSdk sdk;                         // third-party: we cannot change it
    public BankAdapter(LegacyBankSdk sdk) { this.sdk = sdk; }

    public Receipt charge(String customerId, long cents) {
        String reply = sdk.submit(Map.of(
                "acct", customerId,
                "amt", BigDecimal.valueOf(cents, 2).toPlainString()));   // 1999 cents -> "19.99"
        if (reply.startsWith("OK:")) return new Receipt(reply.substring(3), cents);
        throw new PaymentFailedException(reply.substring(4));            // "ERR:..." -> our own exception
    }
}

// DECORATOR: same interface, adds timing, wraps ANY gateway
public final class TimedGateway implements PaymentGateway {
    private final PaymentGateway next;
    private final Metrics metrics;
    public TimedGateway(PaymentGateway next, Metrics metrics) { this.next = next; this.metrics = metrics; }

    public Receipt charge(String customerId, long cents) {
        long start = System.nanoTime();
        try { return next.charge(customerId, cents); }
        finally { metrics.record("payment.charge.nanos", System.nanoTime() - start); }
    }
}

// PROXY (virtual): same interface, creates the costly real object on first use
public final class LazyGateway implements PaymentGateway {
    private final Supplier<PaymentGateway> factory;
    private PaymentGateway real;                                   // null until first needed

    public LazyGateway(Supplier<PaymentGateway> factory) { this.factory = factory; }

    private synchronized PaymentGateway real() {                   // short lock, only around creation
        if (real == null) real = factory.get();                    // e.g. loads certificates, opens connections
        return real;
    }

    public Receipt charge(String customerId, long cents) { return real().charge(customerId, cents); }
}

// Wiring: they stack because they all share the interface
PaymentGateway gateway = new TimedGateway(new LazyGateway(() -> new BankAdapter(new LegacyBankSdk())), metrics);

// FACADE: one call in front of four services
public final class CheckoutFacade {
    private final Inventory inventory; private final Pricing pricing;
    private final PaymentGateway payments; private final Shipping shipping;
    // constructor omitted

    public OrderId placeOrder(Cart cart, String customerId) {
        inventory.reserve(cart.items());
        long total = pricing.total(cart);
        Receipt r = payments.charge(customerId, total);   // a real one releases the stock if this throws
        return shipping.schedule(cart, r.reference());
    }
}

// COMPOSITE: a file and a folder answer the same question
public sealed interface Node permits FileNode, Folder { long size(); }
public record FileNode(String name, long size) implements Node {}
public record Folder(String name, List<Node> children) implements Node {
    public long size() { return children.stream().mapToLong(Node::size).sum(); }   // recurses down the tree
}

long total = new Folder("root", List.of(
        new FileNode("a.txt", 10),
        new Folder("img", List.of(new FileNode("b.png", 200))))).size();          // 210`,
  use: [`Adapter at every edge with a third-party SDK, so its types never leak into your domain code.`, `Decorator for cross-cutting features around an interface: metrics, logging, caching, retries, rate limits.`, `Proxy for lazy creation, access checks, or calls to another process that should look local.`, `Facade to give other teams one entry point into a module; composite for anything shaped like a tree.`],
  avoid: [`A facade that grows into a god class with fifty methods for every caller's special need.`, `Deep stacks of decorators where nobody can tell the order. A cache outside the retries behaves differently from one inside them, so wire them in one place and comment the order.`, `An adapter that renames methods one to one for a library you control. Change the library or call it directly.`],
  confuse: [
    { m: `Decorator and proxy are different code.`, fix: `The code is often identical: a class that implements an interface and holds another. The difference is intent. A decorator adds behaviour and is stacked by the caller; a proxy controls access to one real object and is often created by a framework.` },
    { m: `An adapter and a facade are the same.`, fix: `An adapter makes one interface look like another one that already exists. A facade invents a new, simpler interface over many classes.` }
  ],
  senior: [
    { say: `Wrap the SDK.`, mean: `Put an adapter in front of the third-party library so only one class knows its types, and tests can fake your interface instead of the vendor's.` },
    { say: `That's a proxy, so self-calls skip it.`, mean: `In Spring, a method that calls another method on <code>this</code> bypasses the proxy, so <code>@Transactional</code> or <code>@Cacheable</code> on the second method does nothing.` }
  ],
  work: `Find where your service calls a third-party SDK (payments, email, cloud storage) and count how many classes import its packages. If more than one or two do, sketch the adapter interface that would hide it. Then search for <code>@Transactional</code> and <code>@Cacheable</code> and check whether any of those methods is called from inside its own class.`,
  check: [
    { q: `Which pattern lets you change payment provider by writing one new class?`, a: `Adapter: each provider gets an adapter behind your own <code>PaymentGateway</code> interface.` },
    { q: `Why can decorators be stacked to any depth?`, a: `Each implements the same interface it wraps, so a decorated object can be wrapped again.` },
    { q: `Folders inside folders inside folders: which pattern makes <code>size()</code> work at every level?`, a: `Composite. Files and folders share one interface, and a folder sums its children.` }
  ],
  sources: [
    { t: 'Refactoring.Guru: Structural design patterns', u: 'https://refactoring.guru/design-patterns/structural-patterns' },
    { t: 'Refactoring.Guru: Adapter', u: 'https://refactoring.guru/design-patterns/adapter' },
    { t: 'Refactoring.Guru: Decorator', u: 'https://refactoring.guru/design-patterns/decorator' },
    { t: 'Refactoring.Guru: Proxy', u: 'https://refactoring.guru/design-patterns/proxy' }
  ]
});

SD.c({
  id: 'behavioural-patterns',
  short: `Patterns for sharing work between objects: strategy swaps an algorithm, observer announces changes, command makes a request an object, template method fixes the steps, a chain passes requests on.`,
  picture: `A football team. The coach picks a formation before each match (strategy). When the referee blows the whistle, everyone listening reacts (observer). Each substitution is written on a card that can be handed over, logged and checked later (command). Every training session follows the same plan, warm-up then drills then cool-down, with different drills each day (template method). A complaint goes to the captain, then the coach, then the club, until someone can deal with it (chain of responsibility).`,
  why: `Once a program has more than a few classes, the hard part is how they talk: who decides which algorithm runs, who must be told when something changes, how to queue or undo an action. Without names for the common answers, each developer invents a slightly different tangle of if/else and direct calls. These patterns separate what varies from what stays the same, so that new behaviour arrives as a new class instead of another branch.`,
  how: `<p><b>Strategy.</b> Put each version of an algorithm behind one interface and let the caller pass in the one it wants. An elevator's <code>DispatchStrategy</code> can be "nearest car" or "least busy" ([[q:elevator|the elevator]]); a cache's eviction can be LRU or LFU ([[q:lru-cache|the LRU cache]]). It fits when a <code>switch</code> on "mode" keeps growing, or the choice depends on the customer, the config or the test. In Java 21 a strategy is often just a lambda.</p><p><b>Observer.</b> A subject keeps a list of listeners and calls each when something happens: <code>OrderPlaced</code> goes to the email, stock and analytics listeners. The subject does not know them, so you add a listener without touching order code. The traps: a slow or throwing listener holds up the caller, listeners run in an order you did not choose, and a listener never removed is a memory leak. Across services the same idea becomes a [[message-queues|queue]] or a pub/sub topic.</p><p><b>Command.</b> Turn a request into an object with an <code>execute()</code> method and the data it needs. Now you can queue it, log it, retry it, run it on another thread, or keep it on a stack and call <code>undo()</code>. Text editors, job queues and the write side of [[cqrs]] all use it.</p><p><b>Template method.</b> A base class fixes the order of steps in a <code>final</code> method and leaves some steps abstract: read rows, transform, write. A CSV export and an Excel export override only <code>write</code>. It relies on inheritance, so it carries the risks described in [[composition]]; when more than one step varies, strategies passed in are often cleaner.</p><p><b>Chain of responsibility.</b> Handlers stand in a line, and each one handles the request or passes it on. HTTP filters (authentication, rate limit, logging) and expense approval (team lead up to 500, manager up to 5,000, director above) work like this. It fits when the members or the order of the checks change often.</p><p><b>Iterator</b>, briefly: walk a collection without knowing how it is stored. Java builds it in, so anything <code>Iterable</code> works in a for-each loop. You write one only for your own data structure, such as a tree.</p>`,
  code: `// STRATEGY: the algorithm is a parameter, here a lambda
public interface DispatchStrategy { Car choose(List<Car> cars, int floor); }

DispatchStrategy nearest = (cars, floor) -> cars.stream()
        .min(Comparator.comparingInt(c -> Math.abs(c.floor() - floor))).orElseThrow();
DispatchStrategy leastBusy = (cars, floor) -> cars.stream()
        .min(Comparator.comparingInt(Car::queuedStops)).orElseThrow();
Controller controller = new Controller(nearest);     // config or a test can pass the other one

// OBSERVER: the order code does not know who is listening
public interface OrderListener { void onPlaced(Order o); }

public final class OrderEvents {
    private final List<OrderListener> listeners = new CopyOnWriteArrayList<>();  // safe to subscribe while publishing

    public void subscribe(OrderListener l) { listeners.add(l); }

    public void placed(Order o) {
        for (OrderListener l : listeners) {
            try { l.onPlaced(o); }
            catch (RuntimeException e) { log.warn("listener failed for order " + o.id(), e); }  // one bad listener must not stop the rest
        }
    }
}

// COMMAND: a request as an object, so it can be stored, queued and undone
public interface Command { void execute(); void undo(); }

public record InsertText(Document doc, int pos, String text) implements Command {
    public void execute() { doc.insert(pos, text); }
    public void undo()    { doc.delete(pos, text.length()); }
}

public final class Editor {
    private final Deque<Command> history = new ArrayDeque<>();
    public void run(Command c) { c.execute(); history.push(c); }
    public void undo()         { if (!history.isEmpty()) history.pop().undo(); }
}

// CHAIN OF RESPONSIBILITY: each approver handles the amount or passes it on.
// approve() is also a TEMPLATE METHOD: a final skeleton with abstract steps.
public abstract class Approver {
    private final Approver next;
    protected Approver(Approver next) { this.next = next; }

    public final String approve(long euros) {
        if (canApprove(euros)) return name();
        if (next == null) throw new IllegalStateException("nobody may approve " + euros);
        return next.approve(euros);
    }

    protected abstract boolean canApprove(long euros);
    protected abstract String name();
}

public final class TeamLead extends Approver {
    public TeamLead(Approver next) { super(next); }
    protected boolean canApprove(long euros) { return euros <= 500; }
    protected String name() { return "team lead"; }
}
// Manager (up to 5,000) and Director (no limit) look the same.
// new TeamLead(new Manager(new Director(null))).approve(3_000)  ->  "manager"`,
  use: [`Strategy when one step has several versions, chosen by config, customer or test: pricing, routing, eviction, retry policy.`, `Observer when one event should trigger several independent reactions inside one process.`, `Command when actions must be queued, logged, retried or undone.`, `Chain of responsibility for request pipelines and approval rules whose members or order change.`],
  avoid: [`Strategy for an algorithm that has exactly one version. Write the method.`, `Observer for steps that must succeed together, such as charging the card and saving the order. Listeners fail independently, so call such steps directly, or use an [[outbox]] across services.`, `Template method hierarchies more than one level deep; the reader has to jump between classes to see the order of steps.`],
  confuse: [
    { m: `Strategy and State are the same pattern.`, fix: `The code looks alike. With Strategy, the caller chooses the algorithm from outside. With State, the object switches its own behaviour as its state changes (see [[state-machines]]).` },
    { m: `Observer decouples code, so it always beats a direct call.`, fix: `It hides who reacts to an event. That helps when the reactions are optional and many. It hurts when you need to read the code to know what "place order" actually does.` }
  ],
  senior: [
    { say: `Make it a strategy.`, mean: `Pull the part that varies behind an interface and inject it, so a new variant is a new class and not another branch.` },
    { say: `Who's listening to that event?`, mean: `Observer hides the callers. Before you change an event, find every listener, because the compiler will not warn you about behaviour they rely on.` },
    { say: `Wrap it in a command and put it on the queue.`, mean: `Turn the action into a serialisable object, so a worker can run it later, retry it, and log exactly what ran.` }
  ],
  work: `Search your code for <code>switch</code> or <code>if / else if</code> chains on a type or mode string that appear in more than one method; each is a strategy candidate. Then find how your framework registers HTTP filters or middleware (in Spring, <code>Filter</code> or <code>HandlerInterceptor</code>). That is a chain of responsibility, and its order is configured somewhere. Find where.`,
  check: [
    { q: `A drawing app needs undo. Which pattern?`, a: `Command: each action is an object with <code>execute</code> and <code>undo</code>, kept on a stack.` },
    { q: `Why does the observer loop catch exceptions for each listener?`, a: `So one failing listener does not stop the others, or break the code that published the event.` },
    { q: `A claim for 3,000 goes to the team lead (up to 500), then the manager (up to 5,000), then the director. Who approves it?`, a: `The manager. The team lead cannot, so passes it on, and the director is never asked.` }
  ],
  sources: [
    { t: 'Refactoring.Guru: Behavioural design patterns', u: 'https://refactoring.guru/design-patterns/behavioral-patterns' },
    { t: 'Refactoring.Guru: Strategy', u: 'https://refactoring.guru/design-patterns/strategy' },
    { t: 'Refactoring.Guru: Observer', u: 'https://refactoring.guru/design-patterns/observer' },
    { t: 'Refactoring.Guru: Chain of responsibility', u: 'https://refactoring.guru/design-patterns/chain-of-responsibility' }
  ]
});

SD.c({
  id: 'state-machines',
  short: `Model an object as a fixed set of states and the events that move it between them, and reject every move that is not in the table. Orders, payments, lifts and tickets all work this way.`,
  picture: `A traffic light. It has a few states, it changes only on fixed events, and always in the same order. Nobody can make it jump from green straight to red by pressing a button, because that transition does not exist. The pedestrian button is a guard: it shortens the wait only when the light is in the right state.`,
  why: `Many objects have a lifecycle: an order is created, paid, shipped and delivered, or cancelled. Without a clear model the rules spread through the code as booleans: <code>isPaid</code>, <code>isShipped</code>, <code>isCancelled</code>. Three booleans allow eight combinations, and some, such as shipped and cancelled at once, should be impossible. Sooner or later a retry or a race produces one, and a customer receives an order they cancelled. A state machine replaces the booleans with one status and an explicit list of allowed moves.`,
  how: `<p>Four words: <b>states</b> (CREATED, PAID, SHIPPED, DELIVERED, CANCELLED), <b>events</b> (pay, ship, deliver, cancel), <b>transitions</b> (on <em>pay</em>, CREATED becomes PAID) and <b>guards</b>, extra conditions on a transition (ship only if the address is verified). A transition can also run an <b>action</b>: moving from PAID to CANCELLED starts a refund.</p><table><thead><tr><th>From</th><th>Event</th><th>To</th></tr></thead><tbody><tr><td>CREATED</td><td>pay</td><td>PAID</td></tr><tr><td>CREATED or PAID</td><td>cancel</td><td>CANCELLED</td></tr><tr><td>PAID</td><td>ship (guard: address verified)</td><td>SHIPPED</td></tr><tr><td>SHIPPED</td><td>deliver</td><td>DELIVERED</td></tr></tbody></table><p>Everything not in the table is <b>illegal</b>. "Ship" on a CANCELLED order must fail loudly with a clear error. Ignoring it would hide a bug somewhere else. The one exception is an exact repeat: if the payment provider says "paid" twice, the second time answer success and change nothing, because duplicate events are normal (see [[idempotency]]).</p><p><b>Enum version.</b> When states differ only in which moves they allow, keep the table as data: an <code>EnumMap</code> from state to (event to next state), and one method that looks up the move or throws. The whole lifecycle fits on one screen.</p><p><b>State pattern version.</b> When behaviour differs a lot per state, give each state its own class with the same methods. A turnstile in <code>Locked</code> answers a coin by unlocking and a push by sounding an alarm; in <code>Unlocked</code>, a push locks it again. Each method returns the next state, and the turnstile just holds the current one. No method is full of <code>if (state == ...)</code>.</p><p><b>Persisting state.</b> Store the status as text (<code>'PAID'</code>), never as the enum's position number, so adding a state in the middle cannot change what old rows mean. Two servers may try to move the same order at once, so make the write a compare-and-set: <code>UPDATE ... WHERE id = ? AND status = 'PAID'</code>. One gets 1 row updated and wins; the other gets 0 and must reload (see [[concurrency-control]]). Record every transition in a history table with the time and the cause, because support will ask "why was this cancelled?". [[q:elevator|The elevator]] and [[q:parking-lot|the parking lot]] are state machines too.</p>`,
  code: `// ENUM VERSION: the whole diagram is this table (static imports of the constants omitted)
public enum OrderStatus { CREATED, PAID, SHIPPED, DELIVERED, CANCELLED }
public enum OrderEvent  { PAY, SHIP, DELIVER, CANCEL }

public final class OrderLifecycle {
    private static final Map<OrderStatus, Map<OrderEvent, OrderStatus>> MOVES = new EnumMap<>(Map.of(
            CREATED, Map.of(PAY, PAID, CANCEL, CANCELLED),
            PAID,    Map.of(SHIP, SHIPPED, CANCEL, CANCELLED),
            SHIPPED, Map.of(DELIVER, DELIVERED)));          // DELIVERED and CANCELLED are final: no way out

    public static OrderStatus next(OrderStatus from, OrderEvent event) {
        OrderStatus to = MOVES.getOrDefault(from, Map.of()).get(event);
        if (to == null) throw new IllegalStateException("cannot " + event + " an order that is " + from);
        return to;
    }
}

public record Transition(String orderId, OrderStatus from, OrderStatus to, OrderEvent event) {}

public final class Order {
    private final String id;
    private OrderStatus status;
    private final boolean addressVerified;

    public Order(String id, OrderStatus status, boolean addressVerified) {
        this.id = id; this.status = status; this.addressVerified = addressVerified;
    }

    public Optional<Transition> handle(OrderEvent event) {
        if (event == PAY && status == PAID) return Optional.empty();   // duplicate "paid": success, no change
        if (event == SHIP && !addressVerified)                         // GUARD on top of the table
            throw new IllegalStateException("order " + id + ": address not verified");
        OrderStatus from = status;
        status = OrderLifecycle.next(from, event);                     // throws on an illegal move
        return Optional.of(new Transition(id, from, status, event));
    }
}

// PERSIST, inside one database transaction: compare-and-set, then history, then actions
void save(Transition t) {
    int rows = jdbc.update("UPDATE orders SET status = ? WHERE id = ? AND status = ?",
            t.to().name(), t.orderId(), t.from().name());
    if (rows == 0) throw new ConcurrentTransitionException(t);        // someone moved it first: reload, decide again
    jdbc.update("INSERT INTO order_history (order_id, from_status, to_status, event, at) VALUES (?, ?, ?, ?, now())",
            t.orderId(), t.from().name(), t.to().name(), t.event().name());
    if (t.from() == PAID && t.to() == CANCELLED) outbox.add(new RefundRequested(t.orderId()));   // ACTION
}

// STATE PATTERN VERSION: each state is a class; behaviour differs per state
interface TurnstileState {
    TurnstileState coin(Turnstile t);
    TurnstileState push(Turnstile t);
}

final class Locked implements TurnstileState {
    public TurnstileState coin(Turnstile t) { t.openGate(); return new Unlocked(); }
    public TurnstileState push(Turnstile t) { t.soundAlarm(); return this; }
}

final class Unlocked implements TurnstileState {
    public TurnstileState coin(Turnstile t) { t.returnCoin(); return this; }
    public TurnstileState push(Turnstile t) { t.closeGate(); return new Locked(); }
}

public final class Turnstile {
    private TurnstileState state = new Locked();
    public void coin() { state = state.coin(this); }
    public void push() { state = state.push(this); }
    void openGate() { /* hardware */ }  void closeGate() { /* hardware */ }
    void soundAlarm() { /* hardware */ } void returnCoin() { /* hardware */ }
}`,
  use: [`Any entity with a status column: orders, payments, bookings, tickets, support cases, deployments.`, `Devices and controllers: lifts, turnstiles, vending machines, traffic lights.`, `Workflows where support or auditors will ask how something reached its current state.`],
  avoid: [`Several booleans for one lifecycle (<code>isPaid</code>, <code>isShipped</code>). They allow combinations that should be impossible.`, `A full state-machine framework for three states and four transitions. An enum and a table are enough.`, `Storing the enum's position number in the database. Adding a state in the middle silently changes what old rows mean.`],
  confuse: [
    { m: `An illegal transition should be ignored to keep the system running.`, fix: `Ignoring it hides a bug or a race. Fail loudly, with the state and the event in the message. The exception is an exact repeat of a move already made, which you treat as success.` },
    { m: `Checking the status in Java before saving is enough.`, fix: `Two servers can both read PAID and both decide to move. Only a conditional update in the database (or a version column) makes the check and the write one step.` }
  ],
  senior: [
    { say: `Draw me the state diagram.`, mean: `List every state and every arrow before coding. Missing arrows, such as "can a shipped order be cancelled?", are product questions, and finding them early is the point.` },
    { say: `Is that transition idempotent?`, mean: `If the same event arrives twice, as webhooks and queue messages do, does the second one succeed quietly or break something?` },
    { say: `Where's the history?`, mean: `Every transition should be stored with time and cause, so anyone can answer "how did it get here?" without searching logs.` }
  ],
  work: `Find a status column in your service's database and list its values. Then search the code for every place that writes it, and draw the arrows you find. Usually some arrows exist that nobody planned, and some writes do not check the current status first. Those are bugs waiting for the right timing.`,
  check: [
    { q: `An order is CANCELLED and a "ship" event arrives. What should happen?`, a: `Reject it with a clear error. There is no such transition.` },
    { q: `The provider sends "paid" twice. What should the second one do?`, a: `Report success and change nothing. The order is already PAID, so it is a duplicate.` },
    { q: `Two servers move order 42 out of PAID at the same moment. How does the database pick one?`, a: `<code>UPDATE ... WHERE status = 'PAID'</code> changes 1 row for the first and 0 for the second, which then reloads.` },
    { q: `Enum table or State pattern for a vending machine whose buttons do different things in each state?`, a: `The State pattern: each state class holds its own behaviour for every button.` }
  ],
  sources: [
    { t: 'Refactoring.Guru: State', u: 'https://refactoring.guru/design-patterns/state' },
    { t: 'Oracle Java Tutorials: Enum types', u: 'https://docs.oracle.com/javase/tutorial/java/javaOO/enum.html' },
    { t: 'Spring Statemachine reference', u: 'https://docs.spring.io/spring-statemachine/docs/current/reference/' }
  ]
});

SD.c({
  id: 'thread-safety',
  short: `Code is thread-safe when it stays correct while many threads run it at once. Locks, atomics, concurrent collections and immutable objects are the tools; races and deadlocks are what they prevent.`,
  picture: `A whiteboard with a visitor tally in a busy office. Two people each read 5, each add one in their head, and each write 6: one visitor is lost. A single marker that only one person may hold at a time (a lock) fixes it. A clicker that adds one in a single press (an atomic) is faster. A printed notice that nobody can change (an immutable object) needs no rule at all.`,
  why: `A web server handles many requests at once on many threads, and those threads share objects: caches, counters, connection pools, in-memory maps. The CPU can switch threads between any two steps, and each core may keep its own copy of a variable for a while. Code that is correct with one thread loses updates, reads half-changed values or freezes forever with two. These bugs are rare, so tests pass; they appear under production load.`,
  how: `<p><b>A race, step by step.</b> <code>count++</code> is three steps: read, add one, write. With <code>count = 5</code>: thread A reads 5; thread B reads 5; A writes 6; B writes 6. Two hits, one counted. <em>Check-then-act</em> fails the same way: two threads both see that key "x" is missing from a map, and both create it.</p><p><b><code>synchronized</code></b> lets only one thread at a time run code guarded by the same lock object, and makes its writes visible to the next thread that takes the lock. Simple, and enough for most code.</p><p><b><code>ReentrantLock</code></b> does the same with more control: <code>tryLock(100, MILLISECONDS)</code> gives up instead of waiting forever, and a waiting thread can be interrupted. Always unlock in <code>finally</code>.</p><p><b>Atomics</b> such as <code>AtomicLong.incrementAndGet()</code> use a CPU compare-and-set instruction: no lock and no lost update, for one variable. For a counter that many threads hit hard, <code>LongAdder</code> is faster.</p><p><b><code>volatile</code></b> only guarantees that every thread sees the latest write. It suits a stop flag. <code>count++</code> on a volatile field still races.</p><p><b><code>ConcurrentHashMap</code></b> makes each single call safe, but <code>get</code> followed by <code>put</code> is two calls another thread can slip between. Use <code>merge</code>, <code>compute</code> or <code>computeIfAbsent</code>, which run atomically for one key. Keep the function short, and never touch other keys inside it.</p><p><b>Immutability</b> is the cheapest fix: an object whose fields are <code>final</code> and never change can be shared by any number of threads. Records with <code>List.copyOf</code> are a good start.</p><p><b>Deadlock.</b> One transfer locks account 1 then 2; another locks 2 then 1. Each holds one lock and waits forever for the other. Fix: always take locks in one global order, such as by account id, or use <code>tryLock</code> with a timeout.</p><p><b>Executors and <code>BlockingQueue</code>.</b> Do not start a thread per task; hand tasks to a pool. A bounded <code>ArrayBlockingQueue</code> makes producers wait when it is full, which is [[backpressure]] inside one program. Java 21 virtual threads make blocking I/O cheap, but they do not remove races.</p><p>All of this protects memory inside one process. Across servers you need [[concurrency-control|database locking]] or [[distributed-locks]]. [[q:lru-cache|The LRU cache]] and [[q:hash-map|the hash map]] put these tools to work.</p>`,
  code: `// 1. THE RACE: count++ is read, add, write
class UnsafeCounter { private int count; void hit() { count++; } }          // loses updates

// 2. Two fixes
class SyncCounter   { private int count; synchronized void hit() { count++; } }
class AtomicCounter { private final AtomicLong count = new AtomicLong(); void hit() { count.incrementAndGet(); } }

// 3. ConcurrentHashMap: each call is atomic, a get-then-put pair is not
ConcurrentHashMap<String, Integer> counts = new ConcurrentHashMap<>();
counts.put(word, counts.getOrDefault(word, 0) + 1);   // WRONG: two threads read 3, both write 4
counts.merge(word, 1, Integer::sum);                  // RIGHT: read and write of the entry are one step
Session s = sessions.computeIfAbsent(userId, id -> new Session(id));   // created once, even if two threads race

// 4. DEADLOCK-FREE transfer: always lock the lower account id first
record Account(long id, ReentrantLock lock, AtomicLong balance) {}

void transfer(Account from, Account to, long cents) {
    Account first  = from.id() < to.id() ? from : to;
    Account second = (first == from) ? to : from;
    first.lock().lock();
    try {
        second.lock().lock();
        try {
            if (from.balance().get() < cents) throw new IllegalStateException("insufficient funds");
            from.balance().addAndGet(-cents);
            to.balance().addAndGet(cents);
        } finally { second.lock().unlock(); }
    } finally { first.lock().unlock(); }               // always unlock, even after an exception
}

// 5. VOLATILE: visibility only, fine for a stop flag
class Poller implements Runnable {
    private volatile boolean running = true;            // without volatile, run() may never see false
    public void stop() { running = false; }
    public void run()  { while (running) { pollOnce(); } }
}

// 6. PRODUCER-CONSUMER with a bounded queue and a fixed pool
record Job(String name) { void run() { /* resize a photo, send an email ... */ } }

BlockingQueue<Job> queue = new ArrayBlockingQueue<>(1_000);   // when full, put() waits: backpressure
ExecutorService workers = Executors.newFixedThreadPool(4);
for (int i = 0; i < 4; i++) {
    workers.submit(() -> {
        while (!Thread.currentThread().isInterrupted()) {
            queue.take().run();                         // take() waits while the queue is empty
        }
        return null;                                    // a Callable, so take() may throw InterruptedException
    });
}
queue.put(new Job("resize photo 42"));
// shutdown: workers.shutdownNow() interrupts the threads blocked in take()`,
  use: [`Any object shared between requests: in-memory caches, counters, rate limiters, registries, connection pools.`, `Immutable value objects and configuration, which can be shared freely without any locks.`, `Executors with bounded queues for background work inside one service.`],
  avoid: [`<code>synchronized</code> on every method "to be safe". It makes threads queue for the whole object, and still does not make two separate calls atomic together.`, `Holding a lock while calling the network or a database. Every other thread then waits for the slowest remote call.`, `In-process locks to protect data that several servers change. Each server has its own lock; use the database.`],
  confuse: [
    { m: `<code>volatile</code> makes a variable thread-safe.`, fix: `It makes writes visible to other threads. It does not make read-modify-write steps such as <code>count++</code> atomic.` },
    { m: `Using <code>ConcurrentHashMap</code> makes my code thread-safe.`, fix: `Each single call is safe. A sequence of calls (check, then put) is not; use <code>compute</code>, <code>merge</code> or <code>putIfAbsent</code>.` }
  ],
  senior: [
    { say: `What's the shared mutable state here?`, mean: `Find every field that more than one thread can change. If there is none, there is nothing to lock.` },
    { say: `Lock ordering.`, mean: `Whenever code holds two locks, it takes them in one agreed order everywhere, so no two threads can each hold what the other needs.` },
    { say: `Don't hold a lock across I/O.`, mean: `Do the slow call first, then take the lock only for the quick in-memory update.` }
  ],
  work: `Search your service for <code>static</code> fields that are not <code>final</code>, and for <code>HashMap</code>, <code>ArrayList</code> or <code>SimpleDateFormat</code> fields in Spring beans, which every request shares. Each one is touched by many threads. Check how it is protected, or whether it could be immutable, or a <code>ConcurrentHashMap</code> updated with <code>merge</code>.`,
  check: [
    { q: `count is 5 and two threads run <code>count++</code>. Give a sequence that ends with 6.`, a: `A reads 5, B reads 5, A writes 6, B writes 6.` },
    { q: `Why is <code>counts.merge(word, 1, Integer::sum)</code> safe when <code>put(word, get(word) + 1)</code> is not?`, a: `<code>merge</code> reads and writes the entry as one atomic step; the other is two calls with a gap between them.` },
    { q: `Two transfers, 1 to 2 and 2 to 1, freeze forever. Why, and what is the fix?`, a: `Each holds one account's lock and waits for the other's. Always lock the lower id first.` },
    { q: `When is <code>volatile</code> enough?`, a: `For a value that one thread writes and others only read, such as a stop flag.` }
  ],
  sources: [
    { t: 'Oracle Java Tutorials: Thread interference', u: 'https://docs.oracle.com/javase/tutorial/essential/concurrency/interfere.html' },
    { t: 'Oracle Java Tutorials: Deadlock', u: 'https://docs.oracle.com/javase/tutorial/essential/concurrency/deadlock.html' },
    { t: 'Oracle Java Tutorials: Atomic variables', u: 'https://docs.oracle.com/javase/tutorial/essential/concurrency/atomicvars.html' },
    { t: 'Java 21 API: ConcurrentHashMap', u: 'https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ConcurrentHashMap.html' }
  ]
});

SD.c({
  id: 'error-handling',
  short: `Decide which failures are bugs and which are expected, check inputs at the edge, close every resource, put a timeout on every call, never hide an error, and retry only what is safe to repeat.`,
  picture: `A careful pilot. Before take-off they run the checklist and refuse to fly with a fault (fail fast). They know which warnings they can handle in the air and which mean "land now" (expected outcomes versus bugs). They report every incident, even the ones that ended well (never swallow). And they never try a second landing until they are sure the first attempt is fully abandoned (safe retries).`,
  why: `In real systems things fail all the time: networks time out, disks fill up, users send nonsense, other services answer 503. Code written only for the happy path turns each of these into a mystery: a request that hangs for ten minutes, an empty <code>catch</code> that hides why orders vanished, a leaked file handle that crashes the server after a week, a retried payment that charges twice. Good error handling decides in advance what each failure means and who deals with it.`,
  how: `<p><b>Checked or unchecked.</b> Java has two kinds of exception. <em>Checked</em> ones, such as <code>IOException</code>, must be caught or declared, so the compiler makes the caller think about them. <em>Unchecked</em> ones (<code>IllegalArgumentException</code>, <code>IllegalStateException</code>, <code>NullPointerException</code>) need not be. Oracle's rule: if the caller can reasonably recover, use checked; if it is a programming error, unchecked. Many codebases wrap checked exceptions from libraries into unchecked ones at the boundary, so they do not leak through ten method signatures.</p><p><b>Fail fast, validate at the edge.</b> Check input where it enters (the controller, the message consumer, the config loader) and turn it into a type that cannot be invalid, like the <code>TransferRequest</code> record below. Inner code then trusts its inputs. A bad config value should stop the server at startup, not at 3 a.m. on the first request that reads it. For forms, collect every field error and return them together in one 400 response.</p><p><b>Expected outcomes are not exceptions.</b> A declined card is a normal answer. Return a <b>result type</b>: a <code>sealed</code> interface with one record per outcome. A <code>switch</code> over it does not compile until every case is handled.</p><p><b>Close what you open.</b> <code>try</code>-with-resources closes connections, statements and files in reverse order, even when an exception is thrown.</p><p><b>A timeout on every remote call.</b> A call with no timeout can hold a thread forever; enough of them and the server stops answering (see [[retries]]). Set both a connect timeout and a request timeout.</p><p><b>Never swallow.</b> <code>catch (Exception e) {}</code> turns a loud failure into silent wrong data. Handle the error for real, or wrap it with context and rethrow, keeping the cause. Log it once, where it is finally handled, not at every level. If you catch <code>InterruptedException</code>, restore the flag with <code>Thread.currentThread().interrupt()</code>.</p><p><b>Retry only what is safe.</b> Retry transient failures (timeouts, 503) a few times with growing waits. A timeout does not tell you whether the server acted, so retry only an [[idempotency|idempotent]] operation, for example one carrying an idempotency key the server uses to ignore repeats. Never retry a 400: it will fail the same way.</p>`,
  code: `// VALIDATE AT THE EDGE: once a TransferRequest exists, it is valid
public record TransferRequest(String fromAccount, String toAccount, long cents, String idempotencyKey) {
    public TransferRequest {
        Objects.requireNonNull(fromAccount, "fromAccount");
        Objects.requireNonNull(toAccount, "toAccount");
        Objects.requireNonNull(idempotencyKey, "idempotencyKey");
        if (cents <= 0) throw new IllegalArgumentException("cents must be positive, was " + cents);
        if (fromAccount.equals(toAccount)) throw new IllegalArgumentException("cannot transfer to the same account");
    }
}

// EXPECTED OUTCOMES AS A RESULT TYPE: the compiler makes callers handle each one
public sealed interface ChargeResult permits Charged, Declined, ProviderDown {}
public record Charged(String chargeId) implements ChargeResult {}
public record Declined(String reason) implements ChargeResult {}
public record ProviderDown(Exception cause) implements ChargeResult {}

String message = switch (gateway.charge(request)) {
    case Charged c      -> "Paid, reference " + c.chargeId();
    case Declined d     -> "Your card was declined: " + d.reason();
    case ProviderDown p -> "Payments are down, please try again in a minute";
};                                                   // add a fourth outcome and this stops compiling

// TIMEOUTS on every call that leaves the process
HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
HttpRequest call = HttpRequest.newBuilder(URI.create("https://bank.example.com/transfers"))
        .timeout(Duration.ofSeconds(5))              // the whole response, not only connecting
        .header("Idempotency-Key", request.idempotencyKey())
        .POST(HttpRequest.BodyPublishers.ofString(json))
        .build();

// RETRY only transient failures, and only because the bank deduplicates by Idempotency-Key
HttpResponse<String> sendWithRetry(HttpRequest call) throws IOException, InterruptedException {
    for (int attempt = 1; ; attempt++) {
        try {
            HttpResponse<String> r = http.send(call, HttpResponse.BodyHandlers.ofString());
            if (r.statusCode() != 503 || attempt == 3) return r;   // 2xx and 4xx are final answers
        } catch (HttpTimeoutException e) {
            if (attempt == 3) throw e;               // give up loudly, with the original cause
        }
        Thread.sleep(200L * (1L << attempt));        // wait 400 ms, then 800 ms
    }
}

// TRY-WITH-RESOURCES: closed in reverse order, even when something throws.
// NEVER SWALLOW: add context, keep the cause.
long balance(String accountId) {
    try (Connection con = dataSource.getConnection();
         PreparedStatement ps = con.prepareStatement("SELECT balance FROM accounts WHERE id = ?")) {
        ps.setString(1, accountId);
        try (ResultSet rs = ps.executeQuery()) {
            if (!rs.next()) throw new AccountNotFoundException(accountId);
            return rs.getLong(1);
        }
    } catch (SQLException e) {
        throw new AccountLookupFailed("account " + accountId, e);   // unchecked, cause kept
    }
}`,
  use: [`Validating records or classes at every entry point: HTTP controllers, queue consumers, command-line arguments, config loading.`, `Result types for outcomes the caller must branch on: declined, not found, out of stock.`, `Try-with-resources for every <code>AutoCloseable</code>, and timeouts plus a small retry budget on every network client.`],
  avoid: [`Exceptions for normal control flow, such as throwing to leave a loop early.`, `Catching <code>Exception</code> or <code>Throwable</code> deep in business code. Catch the specific types you can handle, and let the rest reach one top-level handler.`, `Retrying in every layer. Three layers that each try three times turn one failure into 27 calls.`],
  confuse: [
    { m: `Logging an exception counts as handling it.`, fix: `If the code then carries on as if nothing happened, the error is still swallowed. Handle it (fallback, message to the user, compensation) or rethrow it.` },
    { m: `A timeout means the request failed.`, fix: `It means you stopped waiting. The server may have finished the work. That is why retries need idempotency.` }
  ],
  senior: [
    { say: `Fail fast.`, mean: `Detect a problem as early and as close to its cause as possible, and stop with a clear message, instead of carrying bad data deeper into the system.` },
    { say: `What's the timeout budget?`, mean: `The whole request has, say, 2 seconds. Every downstream call's timeout, times its retries, must fit inside that.` },
    { say: `Is it safe to retry?`, mean: `If this call ran twice, would anything bad happen, such as two charges or two emails?` }
  ],
  work: `Search your codebase for <code>catch (Exception</code> and for empty catch blocks, and read what each one does with the error. Then find where your service builds its HTTP clients and database pools, and check that each sets a connect timeout and a read timeout. Several common Java clients wait forever by default.`,
  check: [
    { q: `A user enters a negative amount. Checked exception, unchecked exception or validation error?`, a: `A validation error at the edge, returned to the user as a 400 that names the field.` },
    { q: `Why is a declined card better as a result value than as an exception?`, a: `It is a normal, expected outcome. A sealed result forces every caller to handle it, and keeps exceptions for real failures.` },
    { q: `A charge request times out. Can you safely retry it?`, a: `Only if the server deduplicates it, for example by an idempotency key. Otherwise the customer may be charged twice.` }
  ],
  sources: [
    { t: 'Oracle Java Tutorials: Unchecked exceptions, the controversy', u: 'https://docs.oracle.com/javase/tutorial/essential/exceptions/runtime.html' },
    { t: 'Oracle Java Tutorials: The try-with-resources statement', u: 'https://docs.oracle.com/javase/tutorial/essential/exceptions/tryResourceClose.html' },
    { t: 'Jim Shore (on martinfowler.com): Fail fast', u: 'https://martinfowler.com/ieeeSoftware/failFast.pdf' },
    { t: 'Martin Fowler: Replacing throwing exceptions with notification in validations', u: 'https://martinfowler.com/articles/replaceThrowWithNotification.html' }
  ]
});

SD.c({
  id: 'testable-code',
  short: `Code is easy to test when its collaborators are passed in, its edges sit behind small interfaces, time is injected, and its decisions live in pure functions. Dependency injection is the core habit.`,
  picture: `An engine on a test bench. A well-designed engine bolts onto the bench with standard mounts, takes fuel from a test tank and turns a measuring roller instead of real wheels. A badly designed one is welded into the car, so to test it you have to drive down the motorway.`,
  why: `A good test is fast, gives the same answer every run, and checks one behaviour. Code that creates its own database connection, calls <code>Instant.now()</code> and sends real emails cannot be tested that way: the test needs a database, gives a different answer each minute, and emails real people. The fix is not a testing trick. It is a design where every outside dependency comes in through the front door, and the same design makes the code easier to change.`,
  how: `<p><b>Constructor injection.</b> A class asks for its collaborators as constructor parameters and keeps them in <code>final</code> fields. No <code>new PostgresCouponRepo()</code> inside it, no static <code>Config.get()</code>. The constructor becomes an honest list of what the class needs, and a test passes in whatever it wants. In production, <code>main</code> or a container such as Spring does the wiring (see [[q:di-framework|the DI framework]]).</p><p><b>Interfaces at the edges.</b> Put an interface in front of anything slow, external or unpredictable: the database, HTTP clients, the message publisher, the clock, random numbers. Do not add interfaces between your own plain classes; test those directly.</p><p><b>Stubs, fakes and mocks</b> are kinds of test double. A <em>stub</em> returns canned answers. A <em>fake</em> is a small working implementation, such as a repository backed by a <code>HashMap</code>. A <em>mock</em> records how it was called so the test can verify it, for example "the email was sent exactly once". Fakes let you check <b>state</b>: what is stored after the call. Such tests survive refactoring. Mocks check <b>behaviour</b>: which calls were made. Such tests break when you reorganise code that still works. Prefer fakes for data; use a mock for an outgoing effect that leaves no state you can read.</p><p><b>Inject the clock.</b> Pass a <code>java.time.Clock</code>. Production uses <code>Clock.systemUTC()</code>; tests use <code>Clock.fixed(...)</code> and can check "refused one second after expiry" without sleeping.</p><p><b>Pure functions.</b> Pull decisions into functions whose result depends only on their arguments, like <code>canRedeem(coupon, now)</code> below. They need no setup and no doubles. Keep the I/O in a thin outer layer that calls them.</p><p><b>The test pyramid.</b> Many fast unit tests (milliseconds each), fewer integration tests against a real database, for example in a Docker container, and a handful of end-to-end tests through the real API or UI. Unit tests prove the logic; integration tests prove the SQL and the wiring. Neither replaces the other.</p>`,
  code: `public record Coupon(String code, Instant expiresAt, int usesLeft) {}

public interface CouponRepository {                 // the edge: the database hides behind this
    Optional<Coupon> find(String code);
    void save(Coupon c);
}

public final class CouponService {
    private final CouponRepository repo;
    private final Clock clock;

    public CouponService(CouponRepository repo, Clock clock) {   // everything it needs, in the open
        this.repo = repo;
        this.clock = clock;
    }

    public boolean redeem(String code) {
        Coupon c = repo.find(code).orElse(null);
        if (!canRedeem(c, clock.instant())) return false;
        // Production needs a conditional update here so two redeems cannot both win (see thread safety)
        repo.save(new Coupon(c.code(), c.expiresAt(), c.usesLeft() - 1));
        return true;
    }

    // PURE: same inputs, same answer. No database, no clock, nothing to fake.
    static boolean canRedeem(Coupon c, Instant now) {
        return c != null && now.isBefore(c.expiresAt()) && c.usesLeft() > 0;
    }
}

// FAKE: a real, tiny implementation that keeps data in memory
final class InMemoryCoupons implements CouponRepository {
    private final Map<String, Coupon> rows = new HashMap<>();
    public Optional<Coupon> find(String code) { return Optional.ofNullable(rows.get(code)); }
    public void save(Coupon c)                { rows.put(c.code(), c); }
}

class CouponServiceTest {
    final Instant noon = Instant.parse("2026-03-01T12:00:00Z");
    final InMemoryCoupons repo = new InMemoryCoupons();
    final CouponService service = new CouponService(repo, Clock.fixed(noon, ZoneOffset.UTC));

    @Test void refusesACouponThatExpiredOneSecondAgo() {
        repo.save(new Coupon("SPRING", noon.minusSeconds(1), 5));
        assertFalse(service.redeem("SPRING"));
    }

    @Test void lastUseWorksOnceThenIsRefused() {
        repo.save(new Coupon("SPRING", noon.plusSeconds(3600), 1));
        assertTrue(service.redeem("SPRING"));
        assertFalse(service.redeem("SPRING"));
        assertEquals(0, repo.find("SPRING").orElseThrow().usesLeft());   // check STATE, not calls
    }

    @Test void pureRuleNeedsNoSetupAtAll() {
        assertFalse(CouponService.canRedeem(new Coupon("X", noon, 3), noon));   // expiry is exclusive
    }
}`,
  use: [`Constructor injection for every service class, with framework annotations kept out of the business logic where you can.`, `In-memory fakes for repositories, shared by dozens of tests.`, `An injected <code>Clock</code>, ID generator or random source wherever time or chance changes a result.`],
  avoid: [`Mocking types you do not own, such as a JDBC <code>ResultSet</code> or an HTTP library. Put your own interface in front, and test the real implementation with an integration test.`, `Tests that verify every internal call. They break when the code is improved, and still pass when it is wrong in a new way.`, `Making methods public or adding setters only so tests can reach them. Test through the public behaviour, or find the missing seam in the design.`],
  confuse: [
    { m: `A fake and a mock are the same thing.`, fix: `A fake works: it stores and returns data. A mock checks how it was called. Martin Fowler's "Mocks aren't stubs" is the classic explanation of the difference.` },
    { m: `100% code coverage means the code is well tested.`, fix: `Coverage shows which lines ran, not whether any test checked the result. A test without a single assertion still adds coverage.` }
  ],
  senior: [
    { say: `If it's hard to test, the design is wrong.`, mean: `Pain in testing is a design signal: hidden dependencies, too many jobs in one class, or logic mixed with I/O.` },
    { say: `Don't mock what you don't own.`, mean: `Put your own interface in front of third-party code and fake that, so tests describe your needs and not the library's API.` },
    { say: `Inject the clock.`, mean: `Never call <code>Instant.now()</code> directly in logic whose result depends on the time.` }
  ],
  work: `Pick one service class and count the hidden dependencies inside it: <code>new</code> calls for collaborators, calls to <code>now()</code>, static singletons. Each is something a test cannot replace. Then open one of its tests: does it use a mock to verify calls where a fake and a check of the final state would be sturdier?`,
  check: [
    { q: `How do you test that a coupon expiring at 12:00 is refused at 12:00:01, without waiting?`, a: `Inject a <code>Clock</code>, and in the test pass <code>Clock.fixed</code> set to 12:00:01.` },
    { q: `Fake or mock, to check that a coupon's uses went from 1 to 0?`, a: `A fake repository: read the stored coupon after the call and check its state.` },
    { q: `Why are pure functions the easiest code to test?`, a: `The result depends only on the arguments: no setup, no doubles, the same answer every run.` }
  ],
  sources: [
    { t: 'Martin Fowler: Mocks aren\'t stubs', u: 'https://martinfowler.com/articles/mocksArentStubs.html' },
    { t: 'Martin Fowler: Inversion of control containers and the dependency injection pattern', u: 'https://martinfowler.com/articles/injection.html' },
    { t: 'Ham Vocke (on martinfowler.com): The practical test pyramid', u: 'https://martinfowler.com/articles/practical-test-pyramid.html' },
    { t: 'Java 21 API: Clock', u: 'https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/time/Clock.html' }
  ]
});

SD.c({
  id: 'interface-design',
  short: `A good interface is easy to use correctly and hard to use wrongly: few methods, clear names, types that carry meaning, immutable values, explicit absence, written contracts and careful versioning.`,
  picture: `A good door. A flat plate means push and a handle means pull, so nobody needs a sign. A bad door has a handle you must push and a sign saying PUSH, and people still pull. The best interfaces, like the best doors, make the right action the obvious one.`,
  why: `A class or library is written once and called hundreds of times, often by people who never read its code. Every confusing parameter is a bug waiting in someone else's file. Every public method is a promise you must keep, because removing it breaks callers. Joshua Bloch says "public APIs, like diamonds, are forever." So the effort goes into the interface first and the implementation second.`,
  how: `<p><b>Keep it small.</b> Start with the fewest public methods that cover the real use cases. You can always add a method later; you can never take one away. Bloch's advice: when unsure about a method or parameter, leave it out.</p><p><b>Names that say what happens.</b> Use one word per idea across the whole API. If <code>findById</code> returns <code>Optional</code> and <code>getById</code> throws when nothing is found, keep that rule everywhere. Put units in types (<code>Duration timeout</code>) instead of in hope (<code>int timeout</code>: seconds or milliseconds?).</p><p><b>Types that catch mistakes.</b> <code>transfer(String from, String to, long amount)</code> compiles when you pass an order id as an account, or euros where cents were meant. With <code>AccountId</code> and <code>Money</code> types those calls do not compile. Replace boolean flags with enums: <code>export(true, false)</code> means nothing at the call site, while <code>export(Format.CSV, Compression.NONE)</code> reads itself.</p><p><b>Immutable values.</b> Make requests and results records, and copy lists with <code>List.copyOf</code>. Callers can share and cache them, and nobody can change them behind your back (see [[thread-safety]]).</p><p><b>Say what may be absent.</b> Never return <code>null</code> for a collection; return an empty one. For a single value that may be missing, return <code>Optional</code>. Reject <code>null</code> arguments at the start with <code>Objects.requireNonNull</code>, so the error points at the caller.</p><p><b>Write the contract.</b> Document what the method needs, what it promises, which exceptions it throws and when, whether it is thread-safe, and what happens on failure. "On failure the partial file is deleted" saves every caller an afternoon.</p><p><b>Make the common case short</b>: <code>DownloadRequest.of(url, target)</code> with sensible defaults, plus <code>with</code> methods for the rare options.</p><p><b>Version with care.</b> For a library, follow semantic versioning: a breaking change needs a new major version. Add a method to a published interface with a <code>default</code> body so existing implementations still compile, and mark old methods <code>@Deprecated(forRemoval = true)</code> a release before removing them. HTTP APIs follow the same idea: add optional fields, never change what an existing one means (see [[http-apis]]).</p><p>Write the calling code before the implementation. If the example is awkward to write, the interface is wrong. [[q:file-downloader|The file downloader]] is a whole exercise in this.</p>`,
  code: `// HARD TO USE CORRECTLY: which String is which? seconds or ms? what does true mean? null?
String download(String url, String dir, int timeout, boolean flag, Map<String, Object> options);

// EASIER: types carry the meaning, absence is explicit, the contract is written down
public interface Downloader {
    /**
     * Downloads request.url() to request.target(), blocking until done.
     * Retries network errors up to 3 times. On failure the partial file is deleted.
     * Thread-safe: one Downloader can be shared by all threads.
     * @throws DownloadFailedException if the file cannot be fetched
     */
    DownloadResult download(DownloadRequest request);

    /** A finished download of this URL that is still on disk. Never returns null. */
    Optional<DownloadResult> cached(URI url);

    /** Added in version 2.1. The default body keeps every 2.0 implementation compiling. */
    default DownloadResult download(DownloadRequest request, ProgressListener progress) {
        return download(request);                        // older implementations report no progress
    }
}

public enum Overwrite { NEVER, IF_NEWER, ALWAYS }        // instead of a boolean nobody can read

public record DownloadRequest(URI url, Path target, Duration timeout, Overwrite overwrite) {
    public DownloadRequest {                             // reject bad values at the door
        Objects.requireNonNull(url, "url");
        Objects.requireNonNull(target, "target");
        Objects.requireNonNull(timeout, "timeout");
        Objects.requireNonNull(overwrite, "overwrite");
        if (timeout.isNegative() || timeout.isZero()) throw new IllegalArgumentException("timeout must be positive");
    }

    public static DownloadRequest of(URI url, Path target) {        // the common case in one line
        return new DownloadRequest(url, target, Duration.ofSeconds(30), Overwrite.NEVER);
    }
    public DownloadRequest withTimeout(Duration t)    { return new DownloadRequest(url, target, t, overwrite); }
    public DownloadRequest withOverwrite(Overwrite o) { return new DownloadRequest(url, target, timeout, o); }
}

public record DownloadResult(Path file, long bytes, Duration took) {}

// The call site reads like a sentence
DownloadResult r = downloader.download(
        DownloadRequest.of(URI.create("https://example.com/report.pdf"), Path.of("reports/report.pdf"))
                       .withTimeout(Duration.ofMinutes(2)));

// Same idea for money: an order id or a bare number cannot be passed by accident
public record AccountId(String value) {}
public record Money(long cents, Currency currency) {}
public record Transfer(AccountId from, AccountId to, Money amount) {}   // named fields: from and to are visible
void transfer(Transfer t);`,
  use: [`Any class other people call: shared libraries, SDKs, a module boundary another team uses, a public REST API.`, `Small value types (<code>AccountId</code>, <code>Money</code>, <code>EmailAddress</code>) wherever two parameters of the same plain type sit side by side.`, `Static factories and <code>with</code> methods, so the common call is short and the rare options stay possible.`],
  avoid: [`Adding methods because one caller might want them one day. Each one is a promise you must keep.`, `<code>Optional</code> as a field or parameter type. It was designed for return values; for an optional parameter use an overload or a default.`, `Boolean parameters, and <code>Map&lt;String, Object&gt;</code> "options" bags that the compiler cannot check.`],
  confuse: [
    { m: `An API with many options is a flexible, good API.`, fix: `Each option multiplies the cases you must test, document and keep working. A small API that does the common job well, with one clear way to extend it, is easier to use and to keep stable.` },
    { m: `Adding a method to an interface is always backward compatible.`, fix: `It breaks every class that implements the interface, unless you give it a <code>default</code> body. Adding a method to a class is safe; adding one to an interface that others implement is not.` }
  ],
  senior: [
    { say: `Easy to use right, hard to use wrong.`, mean: `Design so the obvious call is the correct one, and the wrong call does not compile or fails at once with a clear message.` },
    { say: `That's a breaking change.`, mean: `Some existing caller or implementation will stop compiling or behave differently. It needs a new major version, or a different, additive design.` },
    { say: `Write the client code first.`, mean: `Before implementing, write three real call sites. Awkward calls show the interface is wrong while it is still cheap to change.` }
  ],
  work: `Find a public method in your codebase with three or more parameters of the same type (<code>String</code>, <code>long</code>, <code>boolean</code>). Look at its call sites and check that each passes them in the right order. Then sketch a version with a record or small value types, and ask a senior colleague whether the change is worth it.`,
  check: [
    { q: `Why is <code>transfer(AccountId, AccountId, Money)</code> safer than <code>transfer(String, String, long)</code>?`, a: `An order id, a bare number or an amount without a currency no longer compiles. From and to can still be swapped, which is why a record with named fields helps too.` },
    { q: `You add a method to a published interface. How do you avoid breaking the classes that implement it?`, a: `Give the new method a <code>default</code> body.` },
    { q: `A lookup may find no user. Return <code>null</code>, throw, or return <code>Optional</code>?`, a: `Return <code>Optional&lt;User&gt;</code>, so the caller must decide what absence means. Throw only if absence is a bug.` }
  ],
  sources: [
    { t: 'Joshua Bloch on InfoQ: Bumper-sticker API design', u: 'https://www.infoq.com/articles/API-Design-Joshua-Bloch' },
    { t: 'Semantic Versioning 2.0.0', u: 'https://semver.org/' },
    { t: 'Java 21 API: Optional', u: 'https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Optional.html' },
    { t: 'Oracle: Record classes (Java 21)', u: 'https://docs.oracle.com/en/java/javase/21/language/records.html' }
  ]
});
