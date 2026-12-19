SD.q({
  id: 'hash-map',
  story: `Picture a post room with 16 pigeonholes. A rule turns each name into a number: add up the letters, divide by 16, keep the remainder. To file a letter for "Priya", you work out her number and drop the letter in that hole. To find it later, you work out the same number and look in one hole only, never in all sixteen. Sometimes two names give the same number, so a hole may hold two or three letters, and you look through those few. When the holes get crowded, you build a cabinet with 32 holes and file every letter again. That is a hash map.`,
  core: `Three things are hard. First, turning any key, a word or an object, into a <b>slot number that spreads keys evenly</b>, so no slot gets crowded. Second, deciding what to do when two keys want the same slot. Third, keeping slots short as the map grows, without making one unlucky <code>put</code> wait for ever. Under all of it sits a promise the map cannot check: <b>two keys that are equal must give the same hash code</b>. Break that promise, or let an attacker choose the keys, or let two threads write at once, and the "instant" lookup becomes slow or simply wrong.`,
  clarify: [
    { q: `What kinds of keys, and who chooses them?`, a: `Any object with <code>equals</code> and <code>hashCode</code>. Some keys come straight from HTTP requests.`, why: `If strangers choose the keys, they can choose keys that all land in one slot. That turns a defence against "hash flooding" into a requirement, not a detail.` },
    { q: `Must the map keep any order, such as insertion order or sorted order?`, a: `No order is promised.`, why: `That freedom is what makes it fast. If order matters, Java has <code>LinkedHashMap</code> for insertion order and <code>TreeMap</code> for sorted order, at some cost.` },
    { q: `Are null keys or null values allowed?`, a: `No. <code>get</code> returns null to mean "absent".`, why: `Otherwise the caller cannot tell "missing" from "stored a null". Java's <code>HashMap</code> allows nulls, and <code>ConcurrentHashMap</code> forbids them for exactly this reason.` },
    { q: `How many entries, and do we know the number in advance?`, a: `Anything from a few to millions. Sometimes we know it.`, why: `If we know it, we can create the table big enough at the start and skip every resize. That is free speed.` },
    { q: `How fast must get and put be?`, a: `About constant time on average, and no disaster in the worst case.`, why: `"On average" leads to the load factor and resizing. "No disaster" leads to good hashing and to protecting a crowded slot.` },
    { q: `Will several threads use it at the same time?`, a: `Not in the first version. Then yes.`, why: `A plain hash map loses writes when two threads change it together. Build the single-thread version first, then pick a safe one on purpose.` },
    { q: `Do we need to delete entries?`, a: `Yes.`, why: `Deleting is trivial with chaining and surprisingly tricky with open addressing, as we will see. It can decide which design you pick.` }
  ],
  fr: [`<code>put(key, value)</code> adds or replaces, and returns the old value or null.`, `<code>get(key)</code> returns the value, or null when the key is absent.`, `<code>remove(key)</code> deletes the entry and returns its value.`, `<code>size()</code> and a way to visit every entry, in no particular order.`, `The table grows by itself as entries are added.`],
  out: [`Sorted order or range queries (use a tree such as <code>TreeMap</code>)`, `Expiry and eviction (see [[q:lru-cache|the LRU cache]])`, `Spreading the map over many machines (see [[q:key-value-store|key-value store]])`, `A thread-safe version written by hand: we explain the idea and use the library`],
  nfr: [
    { k: 'Time per call', v: 'O(1) on average for get, put and remove', why: 'This is the reason anyone uses a hash map. It holds only while slots stay short, which is the job of the load factor.' },
    { k: 'Worst case', v: 'No slot may grow into a long list that an attacker can build', why: 'A slot with 50,000 keys turns each lookup into 50,000 comparisons. One HTTP request can then keep a processor busy for seconds.' },
    { k: 'Memory', v: 'About 40 bytes per entry in Java, on top of the key and value', why: 'Each entry is a small object with a cached hash and three references, plus its share of the array. For millions of tiny keys this overhead matters.' },
    { k: 'Growth', v: 'Fewer than 2 extra node moves per insert, on average', why: 'Doubling the table keeps the total copying small. One insert still pays for a whole resize, so latency-sensitive code should size the map up front.' }
  ],
  noest: `<p>This is one class in one program, so requests per second and terabytes do not help. Count <b>how many entries one lookup touches</b> instead.</p><p>With chaining, the average slot holds "load factor" entries. At 0.75, a lookup that finds its key looks at about 1.4 entries. With linear probing the numbers grow fast as the table fills: a lookup for a missing key checks about 2.5 slots when the table is half full, and about 50 slots when it is 90% full. That is why probing tables are kept emptier.</p><p>In a real program, measure three things: the length of the longest slot (a sign of a bad hash or an attack), how many resizes happened, and the time of the slowest <code>put</code>. Growing from 16 slots to a million entries takes 17 doublings, and the last one moves about 786,000 nodes inside one unlucky call.</p>`,
  api: [
    { sig: `MyHashMap<K, V>()                  // 16 slots to start`, d: `Creates an empty map. Java's real <code>HashMap</code> also takes a starting size; since Java 19, <code>HashMap.newHashMap(n)</code> sizes it for n entries without any resize.` },
    { sig: `V put(K key, V value)              // old value or null`, d: `Adds or replaces. Replacing never changes the size. A new key may trigger a resize, which is the only slow case.` },
    { sig: `V get(Object key)                  // null when absent`, d: `Hashes the key, goes to one slot, and compares only the few entries there.` },
    { sig: `V remove(Object key)\nint size()\nvoid forEach(BiConsumer<K, V> action)`, d: `<code>forEach</code> visits entries slot by slot, so the order looks random and changes after a resize. Never let a test depend on it.` },
    { sig: `// What the map asks of every key:\nint hashCode();\nboolean equals(Object other);`, d: `The map trusts these two methods completely. If <code>a.equals(b)</code> is true, <code>a.hashCode() == b.hashCode()</code> must be true too, and neither may change while the key is in the map.` }
  ],
  data: [
    { t: 'table', store: 'Node[] array, length always a power of two', cols: [['table[i]', 'Node or null', 'The first entry of slot i, called a bucket'], ['length', 'int: 16, 32, 64...', 'A power of two, so "hash modulo length" becomes one fast bit operation']], why: `An array gives "go to slot 7" in one step. Everything else in the design exists to make sure the right slot is short.` },
    { t: 'Node', store: 'One small object per entry', cols: [['hash', 'int', 'Cached, so a resize never calls hashCode again, and most wrong keys fail a cheap int check before equals'], ['key', 'K', 'Never changes'], ['value', 'V'], ['next', 'Node', 'The next entry in the same bucket']], why: `Entries that collide form a short linked list. This is called <b>separate chaining</b>.` },
    { t: 'counters', store: 'Two ints in the map', cols: [['size', 'int', 'Number of entries'], ['threshold', 'int', 'length × 0.75. When size passes it, the table doubles']], why: `Checking one number after each insert is all it takes to keep buckets short on average.` }
  ],
  evolve: [
    { n: 'A list of pairs', how: `Keep key and value pairs in an <code>ArrayList</code>. To find a key, walk the list and call <code>equals</code> on each pair. It is correct and takes ten lines.`, breaks: `With 100,000 entries, a lookup for a missing key compares all 100,000. The work grows with the size of the map.` },
    { n: 'Use the key as an index', how: `If keys were small numbers, such as ages from 0 to 150, you could use an array and write <code>ages[42]</code>. One step, no searching.`, breaks: `Real keys are words, emails and objects. There are endlessly many possible strings, so no array can have a slot for each one.` },
    { n: 'Hash into 16 buckets, chain collisions', how: `Turn the key into a number with <code>hashCode</code>, keep the remainder after dividing by 16, and go to that bucket. Keys that land together sit in a short linked list.`, breaks: `16 buckets stay 16. With a million entries each bucket holds about 62,500 nodes, and we are back to walking long lists.` },
    { n: 'Double the table when it gets 75% full', how: `After each insert, if <code>size &gt; 0.75 × length</code>, make an array twice as big and move every node to its new bucket. Buckets now hold under one entry on average, at any size.`, breaks: `A bad <code>hashCode</code>, or an attacker who picks keys with equal hashes, still puts everything in one bucket. And two threads writing together lose entries.` },
    { n: 'Defend the worst case', how: `Mix the hash bits, turn a very long bucket into a small balanced tree, cap the number of keys taken from one request, and use <code>ConcurrentHashMap</code> when threads share the map.`, breaks: `One machine's memory is the last limit. Past that, split keys across machines by hash; see [[consistent-hashing]] for how to do it without moving everything.` }
  ],
  diagram: {
    nodes: [
      { id: 'caller', l: 'Your code', kind: 'client', c: 0, r: 0, d: `Calls <code>put</code> and <code>get</code>. It never sees buckets or nodes, only keys and values.`, x: `Nothing happens to the map. Its contents live as long as some code holds a reference to it.` },
      { id: 'map', l: 'MyHashMap', kind: 'service', c: 1, r: 0, d: `The only object others talk to. It hashes the key, picks a bucket, compares entries, and decides when to grow.`, x: `If any method throws halfway through a change, the buckets can be left half-updated. Keep each change small and finish it.` },
      { id: 'key', l: 'Key object\nhashCode, equals', kind: 'external', c: 2, r: 0, d: `Supplies the number that picks the bucket, and the test that says "this is the same key". Written by whoever wrote the key class, not by the map.`, x: `If the two methods disagree, or the key changes after it was stored, the entry is lost: still in memory, never found.` },
      { id: 'lock', l: 'Lock per bucket\n(concurrent map)', kind: 'external', c: 0, r: 1, d: `Not in the plain map. <code>ConcurrentHashMap</code> locks only the bucket being changed, so threads that write to different buckets do not wait for each other.`, x: `Without it, two threads writing to the same bucket can both link a new node and one of them disappears.` },
      { id: 'table', l: 'Bucket array\n16 slots', kind: 'db', c: 1, r: 1, d: `An array whose length is a power of two. The bucket index is <code>hash &amp; (length - 1)</code>, which is the remainder after division, computed with one bit operation.`, x: `This is the map. There is no copy anywhere else.` },
      { id: 'resize', l: 'Resize\n(double, move)', kind: 'worker', c: 3, r: 1, d: `Runs inside a <code>put</code> when size passes 75% of the length. Allocates a new array and moves every node into it.`, x: `If it never runs, buckets grow longer and longer and every call slows down, slowly enough that nobody notices until it is bad.` },
      { id: 'a', l: 'Node "cat"', kind: 'blob', c: 1, r: 2, d: `The first entry in bucket 3. It holds the cached hash, the key, the value and a link to the next entry in the same bucket.`, x: `If a remove forgets to relink around it, the rest of the bucket is cut off and lost.` },
      { id: 'b', l: 'Node "act"', kind: 'blob', c: 2, r: 2, d: `A different key whose hash also points at bucket 3. That is a collision, and it is normal.`, x: `Losing it is a bug, not a cache miss. A map must never forget an entry on its own.` },
      { id: 'c', l: 'Node "dog"', kind: 'blob', c: 0, r: 2, d: `Alone in bucket 7. Most buckets hold zero or one entry when the hash spreads well.`, x: `Same as any node: it must stay reachable from its bucket.` },
      { id: 'newtable', l: 'New array\n32 slots', kind: 'db', c: 3, r: 2, d: `During a resize, each node moves either to the same index or to index + 16. One bit of its hash decides which.`, x: `If a resize fails halfway, nodes are spread over two arrays. Java finishes the copy before anyone sees the new array.` }
    ],
    edges: [['caller', 'map', 'put, get'], ['map', 'key', 'hash, equals'], ['map', 'table', 'pick bucket'], ['map', 'lock', 'many threads'], ['table', 'a', 'bucket 3'], ['a', 'b', 'next'], ['table', 'c', 'bucket 7'], ['map', 'resize', 'size > 12'], ['resize', 'table', 'read all'], ['resize', 'newtable', 'move nodes']],
    flows: [
      { n: 'put("act", 5)', steps: [['caller', 'map', 'Your code adds the key "act".'], ['map', 'key', 'The map calls hashCode and mixes the high bits into the low ones.'], ['map', 'table', 'hash & 15 gives 3, so it goes to bucket 3. No other bucket is looked at.'], ['table', 'a', 'Bucket 3 starts with "cat". The cached hashes differ, so equals is not even called.'], ['a', 'b', 'No key in bucket 3 equals "act", so a new node for it is linked into the bucket. It is drawn here behind "cat".'], ['map', 'resize', 'Size is now 9, below the threshold of 12, so no resize. Done in a handful of steps.']] },
      { n: 'get("dog")', steps: [['caller', 'map', 'Your code asks for "dog".'], ['map', 'key', 'Same key, same hash code, every time. That is the promise the map relies on.'], ['map', 'table', 'The index is 7.'], ['table', 'c', 'The first node has the same hash and equals says true. Return its value.']] },
      { n: 'The 13th put: resize', steps: [['map', 'resize', 'Size becomes 13, which is more than 16 × 0.75 = 12.'], ['resize', 'newtable', 'A new array of 32 slots is created.'], ['resize', 'table', 'Every node in every old bucket is visited once.'], ['resize', 'newtable', 'Each node goes to its old index or old index + 16, decided by one bit of the cached hash.'], ['map', 'resize', 'The map now uses the new array. This one put did 13 moves; the next 11 puts do none.']] },
      { n: 'Two threads, no lock', steps: [['caller', 'map', 'Thread 1 puts "elk" and thread 2 puts "yak" at the same moment. Both hash to bucket 3.'], ['map', 'table', 'Both read the head of bucket 3: node "cat".'], ['table', 'a', 'Each builds a new node whose next is "cat", and each writes it into slot 3.'], ['map', 'table', 'The second write wins. "elk" is gone, and size says one more than the map holds.'], ['map', 'lock', 'A concurrent map locks bucket 3, so the second thread sees the first node before it links its own.']] }
    ]
  },
  deep: [
    { t: 'The whole class, with chaining', h: `<p>Here is a complete, small hash map. Read <code>get</code> first: hash, pick a bucket, walk a few nodes.</p><p>Details that matter:</p><ul><li><b>The hash is mixed.</b> The index uses only the low bits, because <code>hash &amp; 15</code> keeps the last four. Keys whose hash codes differ only in high bits would all collide. XOR-ing the top 16 bits into the bottom fixes that cheaply. Java's <code>HashMap</code> does the same.</li><li><b>Compare the cached hash before calling <code>equals</code>.</b> Comparing two ints is nearly free. <code>equals</code> on long strings is not.</li><li><b>Replacing an existing key does not change the size</b> and never triggers a resize.</li><li><b>In <code>resize</code>, save <code>next</code> before relinking.</b> Once a node is moved, its old <code>next</code> is overwritten and the rest of the chain would be lost.</li></ul><p>New nodes go to the front of their bucket, because that is one step. Java's real map adds at the end, since it has already walked the bucket looking for the key. Both are fine.</p>`, code: `import java.util.Objects;
import java.util.function.BiConsumer;

public final class MyHashMap<K, V> {
  private static final class Node<K, V> {
    final int hash; final K key; V value; Node<K, V> next;
    Node(int hash, K key, V value, Node<K, V> next) {
      this.hash = hash; this.key = key; this.value = value; this.next = next;
    }
  }
  private static final float LOAD_FACTOR = 0.75f;
  private Node<K, V>[] table = newTable(16);   // length: always a power of two
  private int size;

  @SuppressWarnings("unchecked")
  private static <K, V> Node<K, V>[] newTable(int n) { return (Node<K, V>[]) new Node[n]; }

  private static int hash(Object key) {
    int h = key.hashCode();
    return h ^ (h >>> 16);                     // mix high bits into the low ones
  }
  private static int index(int hash, int length) {
    return hash & (length - 1);                // = hash mod length, never negative
  }

  public V get(Object key) {
    Objects.requireNonNull(key);
    int h = hash(key);
    for (Node<K, V> n = table[index(h, table.length)]; n != null; n = n.next)
      if (n.hash == h && n.key.equals(key)) return n.value;   // cheap check first
    return null;
  }

  public V put(K key, V value) {
    Objects.requireNonNull(key);
    Objects.requireNonNull(value);             // null means "absent" in get
    int h = hash(key), i = index(h, table.length);
    for (Node<K, V> n = table[i]; n != null; n = n.next)
      if (n.hash == h && n.key.equals(key)) {  // known key: replace, size unchanged
        V old = n.value; n.value = value; return old;
      }
    table[i] = new Node<>(h, key, value, table[i]);   // new node goes first
    if (++size > table.length * LOAD_FACTOR) resize();
    return null;
  }

  public V remove(Object key) {
    Objects.requireNonNull(key);
    int h = hash(key), i = index(h, table.length);
    Node<K, V> prev = null;
    for (Node<K, V> n = table[i]; n != null; prev = n, n = n.next)
      if (n.hash == h && n.key.equals(key)) {
        if (prev == null) table[i] = n.next; else prev.next = n.next;
        size--;
        return n.value;
      }
    return null;
  }

  public int size() { return size; }

  public void forEach(BiConsumer<? super K, ? super V> action) {
    for (Node<K, V> head : table)              // bucket order: looks random
      for (Node<K, V> n = head; n != null; n = n.next) action.accept(n.key, n.value);
  }

  private void resize() {
    Node<K, V>[] old = table;
    table = newTable(old.length * 2);
    for (Node<K, V> head : old)
      for (Node<K, V> n = head; n != null; ) {
        Node<K, V> next = n.next;              // save it: n.next is about to change
        int i = index(n.hash, table.length);   // cached hash: no hashCode call
        n.next = table[i];
        table[i] = n;
        n = next;
      }
  }
}` },
    { t: 'The other way: open addressing and linear probing', h: `<p>Chaining keeps colliding entries in little lists outside the array. <b>Open addressing</b> keeps every entry inside the array itself. When the home slot is taken, you try the next slot, then the next, wrapping round at the end. That simplest rule is called <b>linear probing</b>.</p><p>A worked example with 8 slots. Pretend "ant" and "bee" both hash to 3, and "cat" to 4.</p><ul><li>Put ant: slot 3 is free. Put bee: 3 is taken, so slot 4. Put cat: its home 4 is taken by bee, so slot 5. Slots 3 to 5 now form a <b>cluster</b>.</li><li>Get "dog", which hashes to 3 and is absent: check 3, 4, 5, then 6 is empty, so stop. Four probes to say "no".</li><li>Remove bee by emptying slot 4. Now get "cat": start at 4, find it empty, stop. <b>Wrong answer</b>: cat is in slot 5.</li></ul><p>So a removed entry leaves a marker, a <b>tombstone</b>, which means "keep looking". Tombstones pile up and are cleared at the next resize.</p><p>The gains are real: no node objects, and neighbouring slots sit together in memory, which processors read fast. Java's <code>IdentityHashMap</code> uses linear probing. The price is that clusters grow quickly as the table fills, so probing tables are usually kept around half full.</p>`, code: `// Linear probing: keys and values live directly in two arrays.
// The table is never allowed to be full, so the loop always ends.
static final Object TOMBSTONE = new Object();   // "deleted, keep looking"
Object[] keys = new Object[8], vals = new Object[8];

Object get(Object key) {
  int mask = keys.length - 1;
  for (int i = key.hashCode() & mask; ; i = (i + 1) & mask) {  // wrap at the end
    Object k = keys[i];
    if (k == null) return null;                 // truly empty: the key is absent
    if (k != TOMBSTONE && k.equals(key)) return vals[i];
  }
}` },
    { t: 'Load factor, resizing and the amortised cost', h: `<p>The <b>load factor</b> is entries divided by slots. It is also the average length of a bucket. Java's default is 0.75; its documentation calls this a good trade-off between time and space. Lower wastes memory; higher makes buckets longer.</p><p>With 16 slots the threshold is 12, so the 13th <code>put</code> doubles the table to 32 and moves all 13 nodes. That one call is slow. Is the map still "constant time"?</p><p>Add up all the copying. Growing to a million entries, the resizes move 13, then 25, then 49 nodes, and so on, doubling each time. The total is about 1.6 million moves for a million inserts: <b>fewer than two extra moves per insert</b>, however big the map gets. Spreading a rare big cost over the many cheap calls around it is called <b>amortised</b> cost. Doubling is what makes it work. Growing by a fixed 1,000 slots each time would copy the whole map every thousand inserts, and the total would grow with the square of the size.</p><p>Two practical lessons. The average is fine, but one call still pays for the whole resize, about 786,000 moves on the way to a million entries. If you know the size, create the map at that size and no resize ever happens. And with power-of-two sizes, each node either stays at index i or moves to i + old length, so the move needs no new hashing.</p>` },
    { t: 'Why equals and hashCode must agree', h: `<p>The map uses <code>hashCode</code> to choose where to look and <code>equals</code> to decide what it found. The rule in the Java documentation for <code>Object</code>: if two objects are equal, they must return the same hash code. The reverse is not required. Unequal objects may share a hash code; that is just a collision.</p><p>Break the rule and the map fails quietly. In the code below, <code>Point</code> overrides <code>equals</code> but not <code>hashCode</code>, so each object keeps its default, identity-based hash code. Two equal points almost always land in different buckets, and <code>get</code> returns null although "the same" key is in the map.</p><p>The second trap is a <b>key that changes</b>. Put a <code>Point</code> with x = 1, then set x = 5. Its hash code changes, so <code>get</code> looks in a different bucket. The entry is still in memory, but nobody can find or remove it. Use keys that never change: strings, numbers, and Java records of those.</p><p>A good <code>hashCode</code> uses exactly the fields that <code>equals</code> uses. <code>Objects.hash(x, y)</code> or a <code>record</code> gets it right for you.</p>`, code: `final class Point {                       // BROKEN: equals without hashCode
  final int x, y;
  Point(int x, int y) { this.x = x; this.y = y; }
  @Override public boolean equals(Object o) {
    return o instanceof Point p && p.x == x && p.y == y;
  }
}
Map<Point, String> m = new HashMap<>();
m.put(new Point(1, 2), "shop");
m.get(new Point(1, 2));   // almost always null: equal objects, different
                          // identity hash codes, so different buckets

// Fix 1: add  @Override public int hashCode() { return Objects.hash(x, y); }
// Fix 2: write  record Point(int x, int y) {}  which generates both methods` },
    { t: 'Bad hash functions and hash flooding', h: `<p>A hash function is only as good as its spread. If <code>hashCode</code> returns 42 for every object, every entry goes to one bucket and the map is a slow linked list. No exception, no warning.</p><p>Worse, someone can collide on purpose. Java's <code>String.hashCode</code> is a fixed, published formula. "Aa" and "BB" both give 2112, and gluing such blocks together keeps the collision, so 20 blocks give over a million different strings with one hash code. Put n of them in one bucket and inserting them all costs about n²/2 comparisons. For 50,000 keys that is about 1.25 billion calls to <code>equals</code>.</p><p>In 2011, Klink and Wälde showed at the 28C3 conference that a single HTTP POST with such parameter names could keep a server's processor busy for minutes, on PHP, ASP.NET, Java and other platforms, because the server puts form fields into a hash map. This is called <b>hash flooding</b>.</p><p>The fixes:</p><ul><li><b>A secret, random seed</b> in the hash, so attackers cannot predict collisions. Python and Ruby chose this.</li><li><b>Tree buckets.</b> Java's <code>String</code> formula cannot change, so since Java 8 a bucket with more than 8 entries becomes a balanced tree, once the table has at least 64 slots. A lookup then costs about log n comparisons.</li><li><b>Limits</b>: cap the number of parameters per request. See [[web-security]].</li></ul>`, code: `"Aa".hashCode() == "BB".hashCode()      // true: both are 2112
// Same-length colliding blocks still collide when glued together:
// "AaAa", "AaBB", "BBAa", "BBBB" all share one hash code.
// 20 blocks give 2^20 (about a million) keys with one hash code.` },
    { t: 'Iteration order and threads', h: `<p><b>Order.</b> <code>forEach</code> walks the array from slot 0 upwards. That order depends on hash codes and on the current size, so it looks random, changes after a resize, and may change between Java versions. A test that prints a <code>HashMap</code> and compares the text will break one day. Use <code>LinkedHashMap</code> if you need insertion order. Also, changing a Java <code>HashMap</code> while looping over it usually throws <code>ConcurrentModificationException</code>. The documentation calls this "fail-fast" and warns that it is best effort, not a guarantee.</p><p><b>Threads.</b> The flow "Two threads, no lock" shows a lost write. Two threads that both trigger a resize can do worse and leave the buckets in a broken state. The Java documentation says plainly that <code>HashMap</code> is not synchronized.</p><p><code>ConcurrentHashMap</code> is the answer for shared maps. In simple terms: reads take no lock at all; a write into an empty bucket uses one atomic compare-and-set; a write into a busy bucket locks only that bucket; and threads help each other move buckets during a resize. Two threads writing to different buckets never wait for each other. See [[concurrency-control]].</p><p>One trap remains. Each call is safe, but "get, then put" is two calls, and another thread can run between them. Use the single atomic methods <code>merge</code>, <code>compute</code> or <code>putIfAbsent</code>.</p>`, code: `Map<String, Integer> counts = new ConcurrentHashMap<>();

// WRONG: two threads both read 4, both write 5. One count is lost.
Integer c = counts.get(word);
counts.put(word, c == null ? 1 : c + 1);

// RIGHT: the whole read-change-write is one atomic step.
counts.merge(word, 1, Integer::sum);` }
  ],
  decisions: [
    { q: `How do we handle collisions?`, options: [{ n: 'Separate chaining', good: 'Simple. Delete is easy. Still works when the table is fairly full.', bad: 'One object per entry, and nodes scattered in memory.' }, { n: 'Linear probing', good: 'No node objects. Neighbouring slots are fast to read.', bad: 'Clusters grow quickly. Needs tombstones for delete and a lower load factor.' }], pick: 0, why: `For a general map with any key type and frequent deletes, chaining is easier to get right, and it is what Java's <code>HashMap</code> uses.`, flip: `For millions of small primitive keys, such as int to int, where memory and speed matter most, probing over plain arrays is clearly better.` },
    { q: `What size should the table have?`, options: [{ n: 'Power of two, mix the hash bits', good: 'Index is one bit operation. A resize splits each bucket in two.', bad: 'Without mixing, high bits are ignored and poor hash codes collide.' }, { n: 'Prime number, use modulo', good: 'Uses all bits of the hash, forgiving of weak hash codes.', bad: 'Division is slower, and growing means finding the next prime.' }], pick: 0, why: `The XOR of the top 16 bits into the bottom recovers most of the spread, and the fast index helps every single call.`, flip: `If you cannot trust the key classes at all and cannot mix bits, prime sizes are the safer default.` },
    { q: `How do we protect against crafted collisions?`, options: [{ n: 'Trust the hash', good: 'Nothing to build.', bad: 'One request can freeze a server.' }, { n: 'Random secret seed', good: 'Attackers cannot predict collisions.', bad: 'Needs control of the hash function. Order changes on every run.' }, { n: 'Long buckets become trees', good: 'Worst case becomes about log n. Works with a fixed hash.', bad: 'More code. Best when keys can be compared.' }], pick: 2, why: `Java's <code>String.hashCode</code> is fixed by its documentation, so a seed is not available. Trees cap the damage. Add a limit on input size as well.`, flip: `In a runtime you control, a keyed hash such as SipHash with a random seed stops the attack before it starts, and is simpler.` },
    { q: `How do several threads share a map?`, options: [{ n: 'One lock around everything', good: 'Easy to reason about.', bad: 'All threads queue, even when they touch different keys.' }, { n: 'ConcurrentHashMap', good: 'Lock-free reads, a lock per bucket for writes.', bad: 'No null keys or values. Compound steps still need merge or compute.' }, { n: 'One map per thread', good: 'No sharing, no locks.', bad: 'Only works when threads never need each other\'s data.' }], pick: 1, why: `It is tested, fast under contention, and the API offers atomic compound operations.`, flip: `If the map is built once at start-up and then only read, publish an unmodifiable copy and skip locking entirely.` }
  ],
  failures: [
    { if: `A key object is changed after it was put in the map.`, then: `Its hash code changes, so lookups go to the wrong bucket. The entry cannot be found or removed and leaks memory. Make key classes immutable, for example records.` },
    { if: `A class overrides equals but not hashCode.`, then: `Equal keys land in different buckets, so <code>get</code> returns null for a key that "is there". Duplicates pile up. Static analysis tools and IDEs flag this; generate both or use a record.` },
    { if: `An attacker sends one request with 50,000 parameter names that share a hash code.`, then: `Without defences, inserting them costs about a billion comparisons. Tree buckets cap it at log n per lookup, and a parameter limit stops it at the door.` },
    { if: `Two threads write to a plain HashMap.`, then: `Writes are lost, <code>size</code> is wrong, and a resize can leave buckets broken. It passes every test on a laptop and fails under load. Use ConcurrentHashMap.` },
    { if: `hashCode returns the same constant for every object.`, then: `Every entry shares one bucket and each call walks all of them. Nothing fails, everything is slow. Measure the longest bucket in a profiler or test.` },
    { if: `A map with millions of entries resizes during a request.`, then: `That single put moves every node and the request takes much longer than usual. Size the map at creation when the count is known.` }
  ],
  mistakes: [
    { m: `Saying "get is always O(1)".`, fix: `Say "O(1) on average, with a good hash and a bounded load factor". Then say what protects the worst case.` },
    { m: `Using a mutable object as a key.`, fix: `Keys must not change while in the map. Use strings, numbers or records.` },
    { m: `Writing a test that depends on the order of a HashMap.`, fix: `Compare maps with <code>equals</code>, or sort the keys first, or use LinkedHashMap on purpose.` },
    { m: `Calling get then put on a ConcurrentHashMap and calling it thread-safe.`, fix: `Each call is safe; the pair is not. Use <code>merge</code> or <code>compute</code>.` },
    { m: `In a probing table, deleting by emptying the slot.`, fix: `Leave a tombstone, or move the following entries back. An empty slot ends the search too early.` },
    { m: `Growing the table by a fixed amount.`, fix: `Double it. A fixed step makes the total copying grow with the square of the size.` }
  ],
  lld: {
    zoom: `This page is already one class, and the deep dive shows the inside of <code>get</code>, <code>put</code> and <code>resize</code>. So here we zoom <em>out</em> one step and design the map as a component that other code depends on. Picture it inside a web server, holding the parameters of one request (the first twist), or inside one node of a [[q:key-value-store|key-value store]] as its in-memory index. That code needs four things the deep dive leaves out: a small public interface, a hash function it can swap, a safe way to loop over entries, and numbers that show when the map is sick. The bucket logic stays exactly as it was.`,
    flow: [
      `At start-up the server creates <b>one</b> <code>SeededStringHasher</code> with a secret seed from <code>SecureRandom</code>. It is immutable, so every request thread shares it.`,
      `For each request the parser counts the parameters, refuses more than 1,000, and calls <code>MyHashMap.withExpectedSize(n, hasher)</code>. The table is created big enough, so no <code>put</code> in this request ever resizes.`,
      `<code>put(name, value)</code> calls the private <code>hash(key)</code>, which asks the <code>Hasher</code>. For a string that is a keyed SipHash; an attacker cannot predict which names collide. From there, bucket choice and chaining are the deep dive's code, plus <code>modCount++</code> for a new key.`,
      `The handler loops with <code>for (var e : params)</code>. That calls <code>iterator()</code>, which returns an <code>EntryIterator</code>. It remembers <code>modCount</code> at the start and walks the buckets from slot 0.`,
      `Each <code>next()</code> first compares <code>modCount</code> with its snapshot. If the handler changed the map inside the loop, it throws <code>ConcurrentModificationException</code>: a loud bug instead of a silently skipped entry. It returns an immutable copy made by <code>Map.entry</code>, so the caller cannot damage a node.`,
      `A metrics job calls <code>stats()</code> on long-lived maps. A <code>MapStats</code> with a longest bucket above 8 means a bad <code>hashCode</code> or an attack, and many resizes mean someone forgot to size the map.`
    ],
    classes: [
      { n: 'SimpleMap', kind: 'interface', role: `What callers may rely on: four operations and a way to loop. We do not implement <code>java.util.Map</code>, which has about 25 methods; a small interface is easy to keep correct.`, does: ['V put(K key, V value)', 'V get(Object key)', 'V remove(Object key)', 'int size()', 'Iterator<Map.Entry<K, V>> iterator()'] },
      { n: 'MyHashMap', kind: 'class', is: 'SimpleMap', role: `The deep dive's class, now with a plug-in hash function, a change counter for safe iteration, a sized factory and statistics.`, has: ['Hasher hasher', 'Node<K, V>[] table', 'int size', 'int modCount', 'int resizes'], does: ['static <K, V> MyHashMap<K, V> withExpectedSize(int n, Hasher h)', 'MapStats stats()', 'Iterator<Map.Entry<K, V>> iterator()'] },
      { n: 'Node', kind: 'class', role: `One entry, private to the map: cached hash, key, value, next. Never handed to callers.`, has: ['final int hash', 'final K key', 'V value', 'Node<K, V> next'], does: [] },
      { n: 'Hasher', kind: 'interface', role: `"Turn this key into an int." The map no longer calls <code>hashCode</code> itself. <code>Hasher.MIXING</code> is the deep dive's rule: XOR the top 16 bits into the bottom.`, does: ['int hash(Object key)'] },
      { n: 'SeededStringHasher', kind: 'class', is: 'Hasher', role: `For keys chosen by strangers. Strings get a SipHash with a secret 128-bit key that is new on every start, from Guava's <code>Hashing.sipHash24</code>. Other key types fall back to mixing.`, has: ['HashFunction sip'], does: ['int hash(Object key)'] },
      { n: 'EntryIterator', kind: 'class', is: 'Iterator', role: `Walks the buckets in order and fails fast when the map changes under it. An inner class, so it reads the map's fields directly.`, has: ['int expected  // modCount at the start', 'int slot', 'Node<K, V> next'], does: ['boolean hasNext()', 'Map.Entry<K, V> next()'] },
      { n: 'MapStats', kind: 'record', role: `A snapshot of the health numbers from the "what to measure" note: size, capacity, longest bucket, resizes.`, has: ['int size', 'int capacity', 'int longestBucket', 'int resizes'], does: ['double loadFactor()'] }
    ],
    patterns: [
      { p: '[[behavioural-patterns|Strategy]]', where: 'Hasher, with MIXING and SeededStringHasher', why: `The decision "trust the hash, seed it, or use trees" becomes a choice made where the map is created. Code that only sees trusted keys keeps the fast mixing. The twist "keys come from strangers" swaps in the seeded hasher, and the bucket code does not change.` },
      { p: '[[behavioural-patterns|Iterator]]', where: 'EntryIterator behind SimpleMap.iterator()', why: `Callers loop with a plain for-each and never see buckets or nodes. Because the iterator owns the walk, it is also the one place that can notice a change during the loop.` },
      { p: '[[creational-patterns|Static factory method]]', where: 'MyHashMap.withExpectedSize', why: `"Give me a map for 1,000 entries" is clearer than "a capacity of 2,048", and it hides the sum with the load factor. It is the same idea as Java 19's <code>HashMap.newHashMap(n)</code>.` }
    ],
    code: { lang: 'Java 21', src: `public interface SimpleMap<K, V> extends Iterable<Map.Entry<K, V>> {
  V put(K key, V value);
  V get(Object key);
  V remove(Object key);
  int size();
}

@FunctionalInterface
public interface Hasher {
  int hash(Object key);
  Hasher MIXING = key -> { int h = key.hashCode(); return h ^ (h >>> 16); };  // the deep dive's rule
}

public final class SeededStringHasher implements Hasher {     // for keys chosen by strangers
  private final HashFunction sip;                              // Guava: immutable, thread-safe

  public SeededStringHasher(SecureRandom random) {
    this.sip = Hashing.sipHash24(random.nextLong(), random.nextLong()); // secret, new on every start
  }
  @Override public int hash(Object key) {
    if (key instanceof String s) return sip.hashString(s, StandardCharsets.UTF_8).asInt();
    return MIXING.hash(key);                                   // other key types: as before
  }
}

public final class MyHashMap<K, V> implements SimpleMap<K, V> {
  static final float LOAD_FACTOR = 0.75f;
  private final Hasher hasher;
  private Node<K, V>[] table;
  private int size, modCount, resizes;     // modCount: +1 for every change of structure

  public MyHashMap() { this(16, Hasher.MIXING); }
  private MyHashMap(int capacity, Hasher hasher) { this.table = newTable(capacity); this.hasher = hasher; }

  /** Big enough that n entries fit without a single resize. */
  public static <K, V> MyHashMap<K, V> withExpectedSize(int n, Hasher hasher) {
    int needed = (int) Math.ceil(n / LOAD_FACTOR);               // 1,000 entries need 1,334 slots
    int capacity = Integer.highestOneBit(Math.max(needed - 1, 1)) << 1; // next power of two: 2,048
    return new MyHashMap<>(Math.max(capacity, 16), hasher);
  }

  private int hash(Object key) { return hasher.hash(Objects.requireNonNull(key)); }

  // Node, newTable, get, put, remove, size and resize: exactly as in the deep dive, with two changes.
  // 1. They call hash(key) above, never key.hashCode() directly.
  // 2. put (only for a new key), remove and resize do modCount++. resize also does resizes++.

  public MapStats stats() {
    int longest = 0;
    for (Node<K, V> head : table) {
      int length = 0;
      for (Node<K, V> n = head; n != null; n = n.next) length++;
      longest = Math.max(longest, length);
    }
    return new MapStats(size, table.length, longest, resizes);
  }

  @Override public Iterator<Map.Entry<K, V>> iterator() { return new EntryIterator(); }

  private final class EntryIterator implements Iterator<Map.Entry<K, V>> {
    private final int expected = modCount;                    // snapshot of the change counter
    private int slot = -1;
    private Node<K, V> next;

    EntryIterator() { next = after(null); }

    private Node<K, V> after(Node<K, V> current) {
      if (current != null && current.next != null) return current.next;  // rest of this bucket
      while (++slot < table.length)                           // then the next non-empty bucket
        if (table[slot] != null) return table[slot];
      return null;
    }

    @Override public boolean hasNext() { return next != null; }

    @Override public Map.Entry<K, V> next() {
      if (modCount != expected) throw new ConcurrentModificationException(); // changed in the loop
      if (next == null) throw new NoSuchElementException();
      Node<K, V> n = next;
      next = after(n);
      return Map.entry(n.key, n.value);                       // an immutable copy, never the node
    }
  }
}

public record MapStats(int size, int capacity, int longestBucket, int resizes) {
  public double loadFactor() { return (double) size / capacity; }
}` },
    conc: `<p><code>MyHashMap</code> is <b>not</b> thread-safe, and its documentation must say so in the first line. In the web server it is safe by <b>confinement</b>: each request builds its own map, and only that request's thread ever touches it.</p><p><code>modCount</code> is not a concurrency tool. It catches the common bug of changing a map inside its own loop, in one thread. Two threads could change it at the same moment and the check would see nothing, which is why Java calls fail-fast "best effort".</p><p>The hasher is the one object shared by all threads. It is safe because it never changes after construction: its only field is <code>final</code> and Guava's <code>HashFunction</code> is immutable. When many threads must share one changing map, we do not add locks to this class. We use <code>ConcurrentHashMap</code>, as the deep dive explains, because a hand-made concurrent map is very hard to get right.</p>`,
    extend: `<p>A new kind of hash is a new <code>Hasher</code>, and <code>MyHashMap</code> does not change: open for extension, closed for modification, from [[solid]]. The small <code>SimpleMap</code> interface is the Interface Segregation idea: callers depend on five methods, not on twenty-five.</p><p>The likely next request is "tree buckets", as Java does since version 8. That would change what a bucket <em>is</em>, so it is a real change inside the map, not a plug-in. We deliberately did not make buckets pluggable in advance, because there is only one kind today and the seeded hasher already stops the attack that trees defend against.</p>`,
    test: `<p>Unit tests check one behaviour each: put then get returns the value; replacing does not change <code>size()</code>; "Aa" and "BB", which share a hash code, are both found; a map from <code>withExpectedSize(1_000, MIXING)</code> reports <code>resizes() == 0</code> after 1,000 puts; an iterator visits every entry exactly once; a put inside a for-each throws <code>ConcurrentModificationException</code>.</p><p>A fake <code>Hasher</code> that always returns 0 is the best test of all: every key shares one bucket, the map must still be correct, and <code>stats().longestBucket()</code> must equal the size. A property test runs 100,000 random puts and removes on <code>MyHashMap</code> and on <code>java.util.HashMap</code> and compares them after every step. For the seeded hasher, two instances should give different hashes for the same string, and one instance always the same.</p>`
  },
  twists: [
    { q: `Now the keys come straight from HTTP requests sent by strangers.`, a: `Go back to the stop "Defend the worst case". Before, a bad hash was an accident; now it is an attack. The decision on crafted collisions becomes central: if you control the hash function, use a keyed hash with a random seed per process. In Java, rely on tree buckets and add a hard limit on how many keys one request may create. The bucket array, chaining and resizing stay the same. What appears is a limit at the edge of the system, enforced before anything is put in a map.` },
    { q: `Now 32 threads read and write the same map all day.`, a: `Go back to the stop "Double the table" and its broken part: lost writes. The thread-safety decision moves from "not needed" to ConcurrentHashMap. A single lock would make 32 threads queue for every call. What appears: atomic compound methods such as <code>merge</code>, and the acceptance that <code>size()</code> is only an estimate while writers are busy. What disappears: <code>null</code> values, which the concurrent map forbids. Hashing and buckets stay as they were.` },
    { q: `Now memory is tight: 50 million entries mapping an int to an int.`, a: `Go back to the collision decision. With chaining, each entry costs a node object plus two boxed Integers, many tens of bytes for 8 bytes of data. Flip to open addressing over two plain <code>int[]</code> arrays with linear probing: no objects at all, and neighbouring slots read fast. You pay with tombstones, a lower load factor around 0.5, and a reserved value meaning "empty". Hashing and doubling stay the same. In practice, reach for a primitive-collections library.` }
  ],
  pitch: `A hash map is an array of buckets. To find a key, I call its hashCode, mix the high bits into the low ones, and use a bit mask to pick a bucket, so I look in one place only. Keys that collide sit in a short linked list in that bucket, and I compare the cached hash before calling equals. When entries pass 75% of the slots, I double the array and move each node to its old index or index plus the old size. That keeps buckets under one entry on average, and the copying costs fewer than two moves per insert overall. The map trusts that equal keys have equal hash codes and that keys never change. For hostile keys I would turn long buckets into trees and cap input sizes. For threads I would use ConcurrentHashMap and its atomic merge and compute.`,
  asks: [
    { q: `Why 0.75 and not 1.0?`, a: `It is a trade-off. At 1.0 the table uses less memory but buckets get longer and more of them collide. At 0.5 lookups are a bit faster but half the array is empty. Java picked 0.75 as a sensible middle. For probing tables I would go lower, around half, because clusters grow fast.` },
    { q: `If one put can take a long time, how can you call it constant time?`, a: `It is constant on average over many calls. Because the table doubles, the total copying is under two moves per insert. If one slow call is unacceptable, say in a latency-critical loop, I size the map up front or use a structure that resizes a little at a time.` },
    { q: `Why does Java store the hash in each node?`, a: `Two reasons. A resize can place nodes without calling hashCode again, which may be expensive. And during lookups, comparing two ints rules out most wrong keys before the slower equals.` },
    { q: `What happens if two different keys have the same hashCode?`, a: `Nothing bad. They land in the same bucket and equals tells them apart. Only equal keys with different hash codes break the map.` },
    { q: `How does ConcurrentHashMap avoid one big lock?`, a: `Reads use no lock. A write to an empty bucket uses one compare-and-set. A write to a non-empty bucket locks just that bucket's first node. So only threads that hit the same bucket at the same moment wait.` },
    { q: `How is this related to sharding data across servers?`, a: `Same idea, bigger buckets. Each server is a bucket. The difference is cost: moving every key on a resize is fine in memory but terrible across a network, which is why distributed systems use consistent hashing.` }
  ],
  quiz: [
    { q: `A new map has 16 slots and load factor 0.75. Which put triggers the first resize?`, o: ['The 12th', 'The 13th', 'The 16th', 'The 17th'], a: 1, why: `The threshold is 16 × 0.75 = 12. The table doubles when the size goes above it, which happens on the 13th new key.` },
    { q: `A class overrides equals but not hashCode. What does get usually return for an equal but different key object?`, o: ['The stored value', 'An exception', 'null', 'A random value'], a: 2, why: `The two objects have different identity hash codes, so get looks in a different bucket and finds nothing.` },
    { q: `In a linear-probing table you delete an entry by setting its slot to empty. What goes wrong?`, o: ['Later lookups for keys further along the same cluster stop too early', 'The size becomes negative', 'The next resize fails', 'Nothing'], a: 0, why: `An empty slot means "the search is over". Keys that were pushed past the deleted one become unreachable. A tombstone means "keep looking".` },
    { q: `Why does Java's HashMap XOR the high 16 bits of the hash into the low 16?`, o: ['To make the hash secret', 'To make equals faster', 'To keep iteration order stable', 'Because the index uses only the low bits'], a: 3, why: `With a power-of-two table, hash & (length - 1) keeps only the low bits. Without mixing, keys that differ only in high bits would all collide.` },
    { q: `Two threads count words with get then put on a ConcurrentHashMap. Is the count correct?`, o: ['Yes, the map is thread-safe', 'Yes, if there are fewer than 16 threads', 'No, another thread can write between the get and the put', 'No, ConcurrentHashMap does not allow Integer values'], a: 2, why: `Each call is atomic on its own, the pair is not. merge does the read, change and write in one step.` },
    { q: `Growing a table by a fixed 1,000 slots instead of doubling: what happens to the total copying for n inserts?`, o: ['It grows with n squared', 'It stays the same', 'It grows with n', 'It disappears'], a: 0, why: `Every 1,000 inserts you copy the whole map again, so the copies add up to roughly n²/2000. Doubling keeps the total under 2n.` }
  ],
  recap: [`A hash turns "search everywhere" into "look in one place". Everything else protects that.`, `Keep the load factor bounded and grow by doubling, so the average stays constant and the total cost stays linear.`, `Amortised cost is an average over many calls. Know the single slow call too, and avoid it when latency matters.`, `A data structure that trusts its input can be attacked through it. Ask who chooses the keys.`, `equals and hashCode are a contract. Immutable keys make it easy to keep.`, `"Each call is thread-safe" does not make a sequence of calls safe.`, `The same ideas scale up: buckets become shards, and resizing becomes rebalancing.`],
  sources: [
    { t: 'Java documentation: HashMap (load factor, resizing, fail-fast iterators)', u: 'https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/HashMap.html' },
    { t: 'Java documentation: Object.hashCode and equals contract', u: 'https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/Object.html' },
    { t: 'Java documentation: ConcurrentHashMap', u: 'https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ConcurrentHashMap.html' },
    { t: 'Wikipedia: Linear probing', u: 'https://en.wikipedia.org/wiki/Linear_probing' },
    { t: 'Klink and Wälde, 28C3: Effective denial of service attacks against web application platforms', u: 'https://media.ccc.de/v/28c3-4680-en-effective_dos_attacks_against_web_application_platforms' }
  ]
});
