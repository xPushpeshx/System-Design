SD.q({
  id: 'lru-cache',
  story: `Picture a small desk and a large archive in the basement. The desk has room for five folders. Each time you use a folder, you put it back on top of the pile. When a sixth folder arrives, you take the one at the bottom, because you have not touched it for the longest time, and carry it back to the basement. That is an LRU cache. LRU means "least recently used", and it names the folder that has to leave.`,
  core: `Finding a folder must be fast, and so must finding the one to throw away. A hash map finds by name but knows nothing about order. A list knows the order but is slow to search. The trick is to <b>join the two, so that every operation takes the same short time</b> whether the cache holds 10 items or 10 million. The second hard part comes later: in this structure, even <em>reading</em> changes something, and that matters as soon as two threads use it.`,
  clarify: [
    { q: `What is the limit: a number of entries, or a number of bytes?`, a: `A number of entries, given when the cache is created.`, why: `Counting entries keeps the code short. A limit in bytes needs a size for each value, and adding one big value may push out several small ones.` },
    { q: `Does reading an entry count as using it? Does overwriting it?`, a: `Yes to both.`, why: `This is the whole rule. It means that <code>get</code> must change the order, so it is not a read-only operation.` },
    { q: `How fast must get and put be?`, a: `The same short time, however many entries there are. This is written O(1) and called "constant time".`, why: `It rules out every solution that walks through all entries. That one sentence leads you to the final data structure.` },
    { q: `What does get return when the key is missing?`, a: `<code>null</code>, and null values are not allowed.`, why: `Otherwise the caller cannot tell "not here" from "here, and the value is null". Deciding this early avoids a bug that is hard to see.` },
    { q: `Will several threads use it at once?`, a: `Not in the first version. Then yes.`, why: `Get the single-thread version right first. Then add the lock. Doing both at once is how people get lost in an interview and at work.` },
    { q: `Should entries also expire after some time?`, a: `Not now.`, why: `Removing the oldest <em>use</em> and removing by <em>age</em> answer different questions: "is there room?" and "is it still true?". Real caches often do both. See [[cache-invalidation]].` }
  ],
  fr: [`<code>get(key)</code> returns the value, or null, and marks the entry as just used.`, `<code>put(key, value)</code> adds or replaces an entry and marks it as just used.`, `When the cache is full, adding a new key removes the entry that was not used for the longest time.`, `The size never goes above the capacity.`],
  out: [`Sharing the cache between servers (see [[q:distributed-cache|distributed cache]])`, `Saving to disk`, `Loading missing values by itself`, `Expiry by time`],
  nfr: [
    { k: 'Time per call', v: 'O(1) for get and put', why: 'A cache sits in the busiest path of a program. If it gets slower as it fills, it stops being useful when you need it most.' },
    { k: 'Extra memory', v: 'About 70 bytes per entry in Java, on top of the key and value', why: 'For large values nobody notices. For a million tiny values, the bookkeeping can be bigger than the data.' },
    { k: 'Correct order', v: 'Exactly the least recently used entry leaves', why: 'This makes it easy to test. Large caches relax this rule on purpose to gain speed, as we will see.' },
    { k: 'Thread safety', v: 'No lost entries and no broken links with many threads', why: 'A broken linked list may loop for ever, and it usually shows up only in production under load.' }
  ],
  noest: `<p>Requests per second and terabytes do not help here, because this is one class inside one program. Two other things are worth counting.</p><p><b>Steps per operation.</b> Suppose the cache holds 1 million entries and you find the oldest one by looking at each entry. That is 1 million steps every time you add something. With the structure on this page it is about six pointer changes, for any size.</p><p><b>Hit rate.</b> This is the share of reads that find their answer in the cache. If the database takes 10 ms and the cache almost nothing, a hit rate of 90% gives an average of about 1 ms, and 99% gives about 0.1 ms. Measure the hit rate with real traffic before you argue about which eviction rule is best. Also measure the time of <code>get</code> with many threads, because waiting for the lock is the first thing that gets slow.</p>`,
  api: [
    { sig: `LruCache<K, V>(int capacity)`, d: `Creates an empty cache. A capacity below 1 throws an exception at once. It is better to fail here than in a strange way later.` },
    { sig: `V get(K key)            // null when absent`, d: `Returns the value and moves the entry to the front. It looks like a question but it also changes the cache, which is important when you add threads.` },
    { sig: `void put(K key, V value)`, d: `Adds or replaces. If the key is new and the cache is full, the last entry is removed first. Replacing an existing key never removes anything.` },
    { sig: `V remove(K key)\nint size()`, d: `<code>remove</code> is needed in real life: when the database row changes, you have to drop the old copy.` }
  ],
  data: [
    { t: 'map', store: 'java.util.HashMap', cols: [['key', 'K'], ['value', 'reference to a Node', 'Not the value itself, but the place in the list']], why: `It answers "where is key B?" in one step. The important idea is that the map stores the <b>node</b>. From the node we can unlink it immediately, without searching the list.` },
    { t: 'Node', store: 'A small object, one per entry', cols: [['key', 'K', 'Needed when we evict: the node must tell us which map entry to delete'], ['value', 'V'], ['prev', 'Node', 'The neighbour that was used more recently'], ['next', 'Node', 'The neighbour that was used less recently']], why: `Two links per node, so this is a <b>doubly linked list</b>. With only a <code>next</code> link you could not remove a node from the middle without walking from the start to find the one before it.` },
    { t: 'head and tail', store: 'Two fake nodes that are never removed', cols: [['head.next', 'Node', 'The most recently used entry'], ['tail.prev', 'Node', 'The least recently used entry, next to leave']], why: `These are called sentinels. With them, every real node always has a neighbour on both sides, so the code needs no special cases for "the list is empty" or "this is the last one".` }
  ],
  evolve: [
    { n: 'A plain list', how: `Keep entries in an <code>ArrayList</code>, newest first. To read, walk along it until you find the key, and move that entry to the front. When the list is full, drop the last one. It is correct and takes ten lines.`, breaks: `Each read walks through the list. With 100 entries you will not notice. With 100,000 it looks at 50,000 entries on average, and the cache may be slower than the thing it was supposed to speed up.` },
    { n: 'A hash map with a time on each entry', how: `Use a <code>HashMap</code>, and store "last used at" next to each value. Reading is now one step: find the entry and update its time.`, breaks: `When the cache is full, which time is the oldest? You have to look at all of them. A full cache is the normal state, so nearly every <code>put</code> of a new key is slow. Two entries can also have the same time.` },
    { n: 'A hash map and a linked list together', how: `The map finds the node. The list keeps the nodes in order of use. A read unlinks the node and puts it at the front. Removing the oldest takes the node at the back. Nothing is ever searched, so each call takes constant time.`, breaks: `Two threads call <code>get</code> at the same moment. Both change the same links. One node is lost, or two nodes point at each other, and the next walk along the list never ends.` },
    { n: 'One lock around every operation', how: `A lock lets one thread in at a time. Each call holds it for well under a microsecond, so this is fine for most programs. Check with real load before you do anything cleverer.`, breaks: `With very many threads on many processor cores, they begin to queue for the lock. Then you either split the cache into 16 smaller ones, each with its own lock, or use a library such as Caffeine, which is built for this.` }
  ],
  diagram: {
    nodes: [
      { id: 'store', l: 'Database\n(slow)', kind: 'db', c: 0, r: 0, d: `The real source of the data. Your own code asks it when the cache says null. The cache itself knows nothing about it.`, x: `Values that are in the cache can still be read. Everything else fails.` },
      { id: 'caller', l: 'Your code', kind: 'client', c: 1, r: 0, d: `Calls <code>get</code> first. When the answer is null, it reads the database and calls <code>put</code>. This habit is called cache-aside.`, x: `If it forgets to call put, the cache stays empty and every read is slow. A hit rate of 0% is the sign.` },
      { id: 'cache', l: 'LruCache', kind: 'service', c: 2, r: 0, d: `The only class that others see. It keeps the map and the list in step with each other. Nobody else may touch them.`, x: `It lives in the memory of one program. When the program restarts, the cache is empty and fills again.` },
      { id: 'lock', l: 'Lock', kind: 'external', c: 3, r: 0, d: `Makes sure that only one thread changes the map and the links at a time. <code>get</code> needs it too.`, x: `Without it, two threads damage the links. The bug appears rarely, and nearly always under load.` },
      { id: 'map', l: 'HashMap', kind: 'cache', c: 2, r: 1, d: `Goes from a key to its node in one step.`, x: `If an entry is removed from the list but not from here, memory grows without end. This is the classic bug.` },
      { id: 'head', l: 'head\n(fake node)', kind: 'queue', c: 0, r: 2, d: `A fixed marker at the start of the list. New and just used entries go directly behind it.`, x: `Without it, adding to an empty list becomes a special case, and special cases are where bugs live.` },
      { id: 'a', l: 'Node A\nnewest', kind: 'blob', c: 1, r: 2, d: `The entry that was used last. It is the safest one in the cache.`, x: `If a node is not moved to the front on a read, popular entries get thrown away.` },
      { id: 'b', l: 'Node B', kind: 'blob', c: 2, r: 2, d: `An entry in the middle. It can be unlinked at once, because it knows both of its neighbours.`, x: `If only one of the two links is updated, the list looks right from one side and wrong from the other.` },
      { id: 'c', l: 'Node C\noldest', kind: 'blob', c: 3, r: 2, d: `The entry that was not used for the longest time. It leaves next.`, x: `Losing it is normal. The value is still in the database, so a cache may always forget.` },
      { id: 'tail', l: 'tail\n(fake node)', kind: 'queue', c: 4, r: 2, d: `A fixed marker at the end. The node just before it is always the one to remove.`, x: `Without it, you need a separate variable for the last node and must remember to update it in every method.` }
    ],
    edges: [['caller', 'cache', 'get, put'], ['caller', 'store', 'on a miss'], ['cache', 'lock', 'take, release'], ['cache', 'map', 'find node'], ['cache', 'head', 'insert behind'], ['cache', 'tail', 'evict before'], ['map', 'a'], ['map', 'b'], ['map', 'c'], ['head', 'a', 'next, prev'], ['a', 'b', 'next, prev'], ['b', 'c', 'next, prev'], ['c', 'tail', 'next, prev']],
    flows: [
      { n: 'get("B"), a hit', steps: [['caller', 'cache', 'Your code asks for B.'], ['cache', 'lock', 'The cache takes the lock, because a read is going to change the order.'], ['cache', 'map', 'It asks the map for the node of B.'], ['map', 'b', 'The map answers in one step with Node B. Nothing was searched.'], ['a', 'b', 'B is unlinked: A and C now point at each other.'], ['cache', 'head', 'B is linked again, right behind head. The order is now B, A, C.'], ['caller', 'cache', 'The lock is released and your code gets the value.']] },
      { n: 'put("D") when full', steps: [['caller', 'cache', 'Capacity is 3 and the cache holds A, B and C. Your code adds D.'], ['cache', 'map', 'The map has no D, so this is a new entry, and the cache is full.'], ['cache', 'tail', 'The node just before tail is C. It has been unused for the longest time.'], ['c', 'tail', 'C is unlinked. B now points at tail.'], ['cache', 'map', 'The key inside Node C tells us which map entry to delete. Then D is added to the map.'], ['cache', 'head', 'Node D goes right behind head. The order is now D, A, B.']] },
      { n: 'get("X"), a miss', steps: [['caller', 'cache', 'Your code asks for X.'], ['cache', 'map', 'The map does not know X, so the answer is null. The order does not change.'], ['caller', 'store', 'Your code reads X from the database, which takes perhaps 10 ms. The lock is not held during this time.'], ['caller', 'cache', 'It calls put, so the next reader finds X here.']] }
    ]
  },
  deep: [
    { t: 'The whole class', h: `<p>Here it is, complete. Read <code>unlink</code> and <code>addFirst</code> first. Everything else is built from those two.</p><p>Three details decide whether it works:</p><ul><li><b>A put on an existing key must not remove anything.</b> The size does not change. Many first attempts evict an entry here for no reason.</li><li><b>The node stores its own key.</b> When we remove the last node, we also have to delete it from the map, and the map can only delete by key.</li><li><b>In <code>addFirst</code>, the order of the lines matters.</b> First set the two links of the new node, then change its neighbours. If you change <code>head.next</code> first, you lose the way to the old first node.</li></ul><p>Try it on paper with capacity 2: put A, put B, get A, put C. The order after each step is A, then B A, then A B, then C A. So B leaves, although A is older. If you can explain why, you have understood the structure.</p>`, code: `import java.util.*;

public final class LruCache<K, V> {
  private static final class Node<K, V> {
    K key; V value; Node<K, V> prev, next;
  }
  private final int capacity;
  private final Map<K, Node<K, V>> map = new HashMap<>();
  private final Node<K, V> head = new Node<>(), tail = new Node<>();

  public LruCache(int capacity) {
    if (capacity < 1) throw new IllegalArgumentException("capacity must be at least 1");
    this.capacity = capacity;
    head.next = tail;
    tail.prev = head;
  }

  public V get(K key) {
    Node<K, V> n = map.get(key);
    if (n == null) return null;
    unlink(n);
    addFirst(n);                        // just used, so it goes to the front
    return n.value;
  }

  public void put(K key, V value) {
    Objects.requireNonNull(value);      // null means "absent" in get
    Node<K, V> n = map.get(key);
    if (n != null) {                    // known key: replace, remove nothing
      n.value = value;
      unlink(n);
      addFirst(n);
      return;
    }
    if (map.size() == capacity) {       // full: the last one leaves
      Node<K, V> oldest = tail.prev;
      unlink(oldest);
      map.remove(oldest.key);
    }
    n = new Node<>();
    n.key = key;
    n.value = value;
    map.put(key, n);
    addFirst(n);
  }

  public V remove(K key) {
    Node<K, V> n = map.remove(key);
    if (n == null) return null;
    unlink(n);
    return n.value;
  }

  public int size() { return map.size(); }

  private void unlink(Node<K, V> n) {
    n.prev.next = n.next;
    n.next.prev = n.prev;
  }
  private void addFirst(Node<K, V> n) {
    n.prev = head;
    n.next = head.next;
    head.next.prev = n;
    head.next = n;
  }
}` },
    { t: 'Why a read needs the lock too', h: `<p>You may have heard that many threads can safely read at the same time. That is true when reading changes nothing. Here, <code>get</code> moves a node, so it is a write in disguise.</p><p>Look at two threads that read B and C at the same moment. Thread 1 runs the first line of <code>unlink(B)</code>: A now points forward to C. Thread 2 runs all of <code>unlink(C)</code>, but its picture of the neighbours is already half changed. When both have finished, a node can be missing from the list and still be in the map. It can never be evicted, so it stays for ever. Worse, two nodes can point at each other, and a loop over the list never stops.</p><p>So every method takes the lock. A <code>ReadWriteLock</code>, which lets many readers in together, does <b>not</b> help, because our readers write.</p><p>Keep slow work outside. Never call the database while holding the lock, or one slow query stops every thread, including those whose answer was already in the cache.</p><p>If measurements show that threads wait for the lock, split the cache. Sixteen small caches each have their own lock, and the hash of the key picks one. Threads now rarely meet. The price is that each part evicts on its own, so the order is only roughly LRU. See [[concurrency-control]].</p>`, code: `// One lock: correct, and fast enough for most programs.
// The wrapped cache must not be used directly by anyone else.
public final class SafeLruCache<K, V> {
  private final LruCache<K, V> inner;
  private final Object lock = new Object();

  public SafeLruCache(int capacity) { inner = new LruCache<>(capacity); }

  public V get(K key)           { synchronized (lock) { return inner.get(key); } }
  public void put(K key, V val) { synchronized (lock) { inner.put(key, val); } }
  public V remove(K key)        { synchronized (lock) { return inner.remove(key); } }
  public int size()             { synchronized (lock) { return inner.size(); } }
}` },
    { t: 'What you would really write at work', h: `<p>Building it once teaches you how it works. At work, use something that is already tested.</p><p>Java has the same structure built in. <code>LinkedHashMap</code> is a hash map whose entries are also joined in a list. Its third constructor argument, <code>true</code>, orders that list by use. One small method tells it when to drop the oldest entry.</p><p>It is <b>not</b> safe for threads. The documentation says clearly that in this mode even <code>get</code> is a structural change. So wrap it in <code>Collections.synchronizedMap</code>, as below.</p><p>For a busy service, choose a library such as Caffeine. It gives you limits by count or by weight, expiry by time, statistics, and one more thing that is easy to miss: when 100 threads miss the same key together, only one of them loads it and the others wait for that result. Without this, all 100 query the database at once, which is called a stampede.</p><p>Other languages have an equivalent. Python has <code>functools.lru_cache</code> for functions. In JavaScript, a <code>Map</code> remembers the order of insertion, so deleting a key and setting it again moves it to the end.</p>`, code: `// needs: import java.util.*;
// put this method in any class
static <K, V> Map<K, V> lruMap(int capacity) {
  return Collections.synchronizedMap(
    new LinkedHashMap<K, V>(16, 0.75f, true) {    // true = order by use
      @Override
      protected boolean removeEldestEntry(Map.Entry<K, V> eldest) {
        return size() > capacity;                 // checked after each insert
      }
    });
}` },
    { t: 'When LRU is the wrong rule', h: `<p>LRU makes a bet: what was used lately will be used again soon. Usually that is true. Two situations break it.</p><p><b>A scan.</b> Your cache holds the 1,000 most popular products. At night a report reads all 1 million products once. Each of them enters the cache and pushes out a popular one. In the morning the cache is full of things that nobody wants, and the database has a hard start.</p><p><b>A loop slightly bigger than the cache.</b> The capacity is 3 and the program reads A, B, C, D, A, B, C, D. Each item is thrown away just before it is needed again. The hit rate is exactly zero.</p><p>The other common rule is <b>LFU</b>, "least frequently used", which counts uses. It survives a scan, but an item that was popular last month stays too long, unless the counts fade with time. Modern caches combine both ideas. Caffeine lets a new entry into its main area only if it seems to be used more often than the one it would replace.</p><p>Exact order can also be given up. Redis does not keep a full list, because the links would use memory for every key. By default it looks at 5 random keys and removes the one that was unused the longest. That is close enough. See [[eviction]].</p>` }
  ],
  decisions: [
    { q: `How do we remember the order of use?`, options: [{ n: 'A time on each entry', good: 'Easy to write.', bad: 'Finding the oldest means looking at all of them.' }, { n: 'A doubly linked list', good: 'Moving and removing take a few steps at any size.', bad: 'Two more links for each entry, and easy to get wrong.' }, { n: 'A sorted tree by time', good: 'The oldest is easy to find.', bad: 'Each read must update the tree, which gets slower as it grows.' }], pick: 1, why: `It is the only one of the three where every operation takes constant time.`, flip: `If exact order is not needed, keep times and look at a few random entries, as Redis does. It saves the memory for the links.` },
    { q: `How do we make it safe for threads?`, options: [{ n: 'One lock', good: 'Easy to prove correct.', bad: 'All threads share one door.' }, { n: 'Many small caches, one lock each', good: 'Threads seldom wait for each other.', bad: 'Order is only roughly LRU. One very popular key still has one lock.' }, { n: 'A library such as Caffeine', good: 'Built and tested for heavy use.', bad: 'One more dependency to keep up to date.' }], pick: 0, why: `The lock is held for a very short time. A program that does anything else, such as a network call, will hardly feel it.`, flip: `If a profiler shows threads waiting here, go directly to the library. Writing your own clever version costs weeks.` },
    { q: `Which entry should leave?`, options: [{ n: 'LRU: unused for the longest time', good: 'Easy to understand and good for most traffic.', bad: 'One big scan empties it of useful things.' }, { n: 'LFU: used the fewest times', good: 'Keeps steady favourites.', bad: 'Old favourites stay too long. Needs counters.' }, { n: 'FIFO: the first that came in', good: 'Reads change nothing, so they need no reordering.', bad: 'Throws out popular entries just because they are old.' }], pick: 0, why: `People and programs tend to come back to what they used a moment ago, and the rule is easy to explain and to test.`, flip: `If nightly jobs or crawlers read everything once, choose a policy that also looks at how often an entry is used.` }
  ],
  failures: [
    { if: `An entry is removed from the list, but not from the map.`, then: `The map is now one entry bigger than the capacity. The check <code>map.size() == capacity</code> is never true again, so nothing is evicted any more and memory grows until the program dies. Test for it: after 10,000 random calls, the number of nodes in the list must equal <code>map.size()</code>.` },
    { if: `Two threads use the version without a lock.`, then: `Links get mixed up. You may see a thread at 100% processor that never finishes, or memory that only grows. The same test passes a thousand times on your laptop. Lock every method.` },
    { if: `The key is an object that changes after it was added.`, then: `Its hash code changes, so the map looks in the wrong place. The entry cannot be found and cannot be deleted. Use keys that never change, such as strings, numbers or Java records of those.` },
    { if: `The database row changes, but the cache keeps the old value.`, then: `The cache keeps giving a wrong answer for as long as the entry is popular, because being used keeps it alive. Call <code>remove(key)</code> after the update, and add a time limit as a safety net.` },
    { if: `The capacity is 100,000 and each value is 1 MB.`, then: `That is 100 GB, and the program runs out of memory long before the cache is "full". Count bytes when the values are big or very different in size.` }
  ],
  mistakes: [
    { m: `Using a singly linked list.`, fix: `To remove a node from the middle you need the one before it. With one link you must walk to find it. Keep <code>prev</code> and <code>next</code>.` },
    { m: `Storing the value in the map and searching the list for the key.`, fix: `The search brings back the slow walk. Store the node in the map.` },
    { m: `Forgetting that put on an existing key also counts as using it.`, fix: `Move it to the front, and do not evict anything, because the size stays the same.` },
    { m: `Adding a read-write lock and letting gets run together.`, fix: `In an LRU cache, get changes the links. It needs the full lock.` },
    { m: `Writing null checks for the first and last node everywhere.`, fix: `Add the two fake nodes. The special cases disappear.` },
    { m: `Starting to write code without saying the plan.`, fix: `Say first: "a map to find, a list for the order, and the map points into the list". Then the code is nearly automatic.` }
  ],
  lld: {
    zoom: `The deep dives already built <code>LruCache</code> and its lock. What they leave out is the arrow between <b>Your code</b>, <b>LruCache</b> and the <b>Database</b>: who loads a missing value, who drops an old one, and what happens when 100 threads miss together. In a real system this sits inside one product service, on each of its ten servers, in front of PostgreSQL. So we design the small set of classes around the cache: a common <code>Cache</code> interface, a <code>ReadThroughCache</code> that loads on a miss without holding the lock, and the service that writes and invalidates in the right order.`,
    flow: [
      `<code>ProductService.product(42)</code> calls <code>ReadThroughCache.get(42)</code>. Your code never talks to the LRU structure directly.`,
      `<code>ReadThroughCache</code> asks its <code>Cache</code>, which is a <code>SafeLruCache</code>. On a hit it counts a hit and returns at once. The lock was held for well under a microsecond.`,
      `On a miss it creates a <code>CompletableFuture</code> and tries to register it in <code>inFlight</code> for key 42. If another thread already registered one, this thread just waits for that result. Only one thread goes to the database.`,
      `The winning thread calls <code>Loader.load(42)</code>, which is <code>ProductDao.findById</code>. No lock is held during these 10 ms.`,
      `When the row arrives, it puts the value in the cache, but only if its future is still the registered one. If an update happened meanwhile, the value may be old, so it is not stored. Then it completes the future and every waiting thread gets the value.`,
      `<code>ProductService.changePrice(42, ...)</code> writes the database first, then calls <code>invalidate(42)</code>, which removes the entry and cancels the registration of any load still in progress.`
    ],
    classes: [
      { n: 'Cache', kind: 'interface', role: `What every cache in the program can do. The rest of the code depends on this, not on a linked list.`, does: ['V get(K key)  // null when absent', 'void put(K key, V value)', 'V remove(K key)', 'int size()'] },
      { n: 'LruCache', kind: 'class', is: 'Cache', role: `The map plus doubly linked list from the deep dive. Fast, exact order, and not safe for threads on its own.`, has: ['int capacity', 'Map<K, Node<K, V>> map', 'Node<K, V> head, tail'], does: ['V get(K key)', 'void put(K key, V value)', 'V remove(K key)'] },
      { n: 'SafeLruCache', kind: 'class', is: 'Cache', role: `Wraps an <code>LruCache</code> and puts one lock around every call. Nobody else holds a reference to the inner cache.`, has: ['LruCache<K, V> inner', 'Object lock'], does: ['synchronized V get(K key)', 'synchronized void put(K key, V value)'] },
      { n: 'Loader', kind: 'interface', role: `"Fetch the real value for this key", or null if it does not exist. In production, a method reference to the database code.`, does: ['V load(K key)'] },
      { n: 'ReadThroughCache', kind: 'class', role: `Ties the pieces together. On a miss it lets exactly one thread load each key, outside the lock, and counts hits and misses.`, has: ['Cache<K, V> cache', 'Loader<K, V> loader', 'ConcurrentHashMap<K, CompletableFuture<V>> inFlight', 'LongAdder hits, misses'], does: ['V get(K key)', 'void invalidate(K key)', 'CacheStats stats()'] },
      { n: 'CacheStats', kind: 'record', role: `A snapshot of the numbers you watch. The hit rate is the first thing to look at when the database gets busy.`, has: ['long hits', 'long misses'], does: ['double hitRate()'] },
      { n: 'Product', kind: 'record', role: `The cached value. Immutable, so many threads can hold the same object without copying it.`, has: ['long id', 'String name', 'BigDecimal price'] },
      { n: 'ProductDao', kind: 'interface', role: `The database code: read one product and change a price.`, does: ['Product findById(Long id)', 'void updatePrice(long id, BigDecimal price)'] },
      { n: 'ProductService', kind: 'class', role: `An example caller. It holds the rule "write the database first, then drop the cached copy".`, has: ['ReadThroughCache<Long, Product> products', 'ProductDao dao'], does: ['Product product(long id)', 'void changePrice(long id, BigDecimal price)'] }
    ],
    patterns: [
      { p: '[[structural-patterns|Decorator]]', where: 'SafeLruCache around LruCache, and ReadThroughCache around any Cache', why: `Each layer adds one thing: the lock, then loading. The list code stays simple and single-threaded, which makes it easy to test. You can stack the layers differently without changing any of them.` },
      { p: '[[behavioural-patterns|Strategy]]', where: 'The Cache interface, with SafeLruCache today', why: `The twists swap the inside: a Caffeine adapter for 64 cores, or a CLOCK cache with arrays when memory is tight. <code>ReadThroughCache</code> and <code>ProductService</code> do not change, because they only know <code>Cache</code>.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Loader and Cache passed into ReadThroughCache', why: `A test passes a loader that counts its calls, or one that blocks until the test says go. That is how you prove that 100 threads cause exactly one load.` }
    ],
    code: { lang: 'Java 21', src: `public interface Cache<K, V> {
  V get(K key);                       // null when absent
  void put(K key, V value);
  V remove(K key);
  int size();
}

@FunctionalInterface
public interface Loader<K, V> { V load(K key); }   // null when the key does not exist

public final class ReadThroughCache<K, V> {
  private final Cache<K, V> cache;
  private final Loader<K, V> loader;
  private final ConcurrentHashMap<K, CompletableFuture<V>> inFlight = new ConcurrentHashMap<>();
  private final LongAdder hits = new LongAdder(), misses = new LongAdder();

  public ReadThroughCache(Cache<K, V> cache, Loader<K, V> loader) {
    this.cache = cache; this.loader = loader;
  }

  public V get(K key) {
    V cached = cache.get(key);                       // short lock inside SafeLruCache
    if (cached != null) { hits.increment(); return cached; }
    misses.increment();

    CompletableFuture<V> mine = new CompletableFuture<>();
    CompletableFuture<V> other = inFlight.putIfAbsent(key, mine);
    if (other != null) return other.join();          // someone is already loading: wait for them

    try {
      V value = loader.load(key);                    // slow, and NO lock is held here
      // Store it only if nobody invalidated the key while we were loading.
      inFlight.computeIfPresent(key, (k, f) -> {
        if (f != mine) return f;                     // a newer load owns the key now
        if (value != null) cache.put(k, value);      // a missing row is not cached
        return null;                                 // null removes our registration
      });
      mine.complete(value);                          // wake up every waiting thread
      return value;
    } catch (RuntimeException e) {
      inFlight.remove(key, mine);                    // the next caller may try again
      mine.completeExceptionally(e);                 // waiters see the same failure
      throw e;
    }
  }

  /** Call AFTER the database write. Also stops a running load from storing an old value. */
  public void invalidate(K key) {
    inFlight.compute(key, (k, f) -> {                // same per-key lock as computeIfPresent above
      cache.remove(k);
      return null;
    });
  }

  public CacheStats stats() { return new CacheStats(hits.sum(), misses.sum()); }
}

public record CacheStats(long hits, long misses) {
  public double hitRate() { long all = hits + misses; return all == 0 ? 0 : (double) hits / all; }
}

public final class ProductService {
  private final ProductDao dao;
  private final ReadThroughCache<Long, Product> products;

  public ProductService(ProductDao dao, int capacity) {
    this.dao = dao;
    this.products = new ReadThroughCache<>(new SafeLruCache<>(capacity), dao::findById);
  }

  public Product product(long id) { return products.get(id); }

  public void changePrice(long id, BigDecimal price) {
    dao.updatePrice(id, price);                      // 1. the database, the source of truth
    products.invalidate(id);                         // 2. then drop the old copy
  }
}` },
    conc: `<p>Three pieces of shared state, each with its own protection. The LRU links sit behind the single lock in <code>SafeLruCache</code>. The list of loads in progress is a <code>ConcurrentHashMap</code>: <code>putIfAbsent</code> lets exactly one thread win a key, and <code>compute</code> and <code>computeIfPresent</code> on the same key run one at a time, so "store after load" and "invalidate" cannot interleave. The counters are <code>LongAdder</code>s, which are cheaper than an <code>AtomicLong</code> when many threads add at once.</p><p>The slow database call holds no lock at all. The cache lock is taken briefly inside <code>computeIfPresent</code>, and the cache never calls back into <code>inFlight</code>, so the two locks are always taken in the same order and cannot deadlock.</p><p>One small gap is accepted: a thread may miss just after another finished loading, and load the key a second time. That is one extra query, not a wrong answer. Two servers still have two separate caches, which can disagree for a moment after an update.</p>`,
    extend: `<p>Each class has one reason to change, the Single Responsibility idea in [[solid]]. A limit by bytes changes only <code>LruCache</code>. Expiry by time can be another decorator that stores an end time next to each value. Moving to Caffeine for the 64-core twist is a new <code>Cache</code> adapter, and <code>ProductService</code> does not notice (open for extension, closed for modification). Because callers depend on the small <code>Cache</code> interface, they also stay unaware of how eviction works.</p><p>What we did not build: a general cache framework with listeners, policies and annotations. Caffeine is already that. This code is the small version you can read in five minutes and reason about.</p>`,
    test: `<p>Test <code>LruCache</code> alone with the paper example: capacity 2, put A, put B, get A, put C, and assert B is gone. Then 10,000 random calls compared with a slow but obviously correct model, such as a list.</p><p>For <code>ReadThroughCache</code>, use a fake loader. One test per behaviour: a hit does not call the loader; a missing row is not cached; a loader failure reaches the caller and the next call tries again. For the stampede, use a loader that blocks on a <code>CountDownLatch</code>, start 100 threads, release the latch, and assert the loader ran once and all 100 got the value. For the race, block the loader, call <code>invalidate</code>, release it, and assert the old value is not in the cache.</p>`
  },
  twists: [
    { q: `Now 64 threads on 64 cores call get millions of times a second, and the profiler shows them waiting for the lock.`, a: `Go back to <b>Contract</b>, to the quality goal "Exactly the least recently used entry leaves". That promise is what forces every get to take the one lock, so it has to be relaxed. The decision "How do we make it safe for threads?" flips. The map becomes a <code>ConcurrentHashMap</code>, so finding a value needs no lock. A get only notes "B was read" in a small buffer per thread, and one thread at a time drains the buffers and reorders the list in a batch. Order is now roughly LRU. This is how Caffeine works, so at this point you use it. The map pointing into the list stays.` },
    { q: `Now memory is tight: 10 million entries with 8-byte keys and 8-byte values.`, a: `Go back to <b>Contract</b>. The data is about 160 MB, but node objects and links add about 70 bytes per entry, roughly 700 MB more. The bookkeeping is now the problem. The decision "How do we remember the order of use?" flips away from the linked list. Store keys and values in plain arrays with an open-addressing hash table, and keep one "used" bit per slot. To evict, a hand walks round the array: a slot with the bit set gets it cleared and is skipped, and the first slot without it leaves. This is called CLOCK, and it is close to LRU. The API and the single lock stay. See [[eviction]].` },
    { q: `Now each server restarts during every deploy, and the database cannot survive all of them starting with empty caches.`, a: `Go back to <b>Scope</b>, where saving to disk was left out, and to <b>Break it</b>. Saving values is risky, because they may be stale after the restart. Save only the keys instead. A new method copies the hottest few thousand keys, in order, under the lock in small chunks, and the program writes them to a file at shutdown. At start, a warm-up task reads those keys from the database at a limited speed and calls put, before the server takes full traffic. Deploy one server at a time. The class, its O(1) operations and the rule "never call the database while holding the lock" stay.` }
  ],
  pitch: `An LRU cache needs two fast things: find an entry by key, and find the entry that was unused for the longest time. A hash map gives the first. A doubly linked list in order of use gives the second. I join them by letting the map store the list node itself, so I never search the list. A get unlinks the node and puts it at the front. A put on a full cache removes the node at the back, and that node knows its key, so I can delete it from the map as well. Two fake nodes at the ends remove all special cases. Every call takes constant time. Because even a get changes the links, all methods share one lock, and I never call the database while holding it. In production I would use LinkedHashMap for something small, or Caffeine for a busy service.`,
  asks: [
    { q: `Why does the node need to store the key?`, a: `For eviction. I start from the end of the list, so I have a node and no key. To delete it from the map I need the key. Without it I would have to search the map.` },
    { q: `Can I use a read-write lock to make gets faster?`, a: `No, because get moves the node. All gets would need the write side anyway. Some libraries avoid this by noting the reads in a small buffer and changing the order later, in a batch.` },
    { q: `How would you add expiry?`, a: `Store the end time in the node. In get, if it has passed, remove the entry and return null. That gives correct answers. Entries that nobody reads still use memory until they reach the back, so a busy cache may also have a small cleaning task.` },
    { q: `How would you limit it by memory?`, a: `The caller gives a function that returns the size of a value. I keep a running total, and in put I remove entries from the back in a loop until the new one fits. A value bigger than the whole cache is simply not stored.` },
    { q: `100 threads miss the same key at once. What happens?`, a: `With this class, all 100 go to the database. To fix it, the first thread stores a promise for the result and the others wait for that. Caffeine does this for you when you give it a loading function.` },
    { q: `We have ten servers. Each has its own LRU cache. Is that a problem?`, a: `It is fast, but the copies can disagree after an update. For data that may be a few seconds old, I use a short time limit. If they must agree, I use one shared cache such as Redis and accept a network trip.` }
  ],
  quiz: [
    { q: `The capacity is 2. You run put(A), put(B), get(A), put(C). Which key was removed?`, o: ['A', 'C', 'B', 'None'], a: 2, why: `Reading A moved it to the front, so B was the one that had been unused for the longest time.` },
    { q: `Why must the list be doubly linked?`, o: ['To remove a node from the middle without walking the list', 'To use less memory', 'To make it safe for threads', 'To read it backwards when printing'], a: 0, why: `Unlinking needs both neighbours. A node that knows both can leave in one step.` },
    { q: `Two threads only call get. Is the version without a lock safe?`, o: ['Yes, reads never clash', 'Yes, if the map is a ConcurrentHashMap', 'Only with fewer than 16 threads', 'No, because get changes the links'], a: 3, why: `In an LRU cache a get reorders the list. A concurrent map protects the map and not the links between the nodes.` },
    { q: `A nightly report reads every product once. In the morning, the site is slow. Why?`, o: ['The lock was never released', 'The report pushed the popular products out of the cache', 'The cache ran out of disk', 'The hash function is bad'], a: 1, why: `For LRU, one recent read beats a thousand older ones. A rule that also counts how often an entry is used resists this.` },
    { q: `What does the hash map hold as its value?`, o: ['The position in the list, as a number', 'The time of the last use', 'The list node', 'A copy of the key'], a: 2, why: `A number would be wrong after the first move. The node stays valid wherever it is in the list.` }
  ],
  recap: [`When one structure is fast at half of the job, join it with another that is fast at the other half.`, `Let one structure point <em>into</em> the other. That is what removes the searching.`, `Fake nodes at the ends remove special cases, and bugs go with them.`, `Ask of every method: does it really only read?`, `Never do slow work while holding a lock.`, `Each eviction rule is a bet about the future. Know the traffic that makes the bet lose.`, `Build it once to learn it. Use a library to ship it.`],
  sources: [
    { t: 'Java documentation: LinkedHashMap, access order and removeEldestEntry', u: 'https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/LinkedHashMap.html' },
    { t: 'Redis documentation: Key eviction and approximated LRU', u: 'https://redis.io/docs/latest/develop/reference/eviction/' },
    { t: 'Ben Manes: Design of a modern cache (Caffeine)', u: 'https://highscalability.com/design-of-a-modern-cache/' },
    { t: 'Caffeine wiki: Efficiency, hit rates of different policies', u: 'https://github.com/ben-manes/caffeine/wiki/Efficiency' },
    { t: 'LeetCode 146: LRU Cache, to practise', u: 'https://leetcode.com/problems/lru-cache/' }
  ]
});
