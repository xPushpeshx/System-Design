SD.q({
  id: 'file-downloader',
  story: `You ask a friend to copy a long book for you by hand. A careless friend stops when the pen runs out, and starts again at page 1 the next day. A good friend puts in a bookmark, gets a new pen and continues at page 212. First he checks that it is still the same edition, because otherwise the two halves would not fit. He keeps the pages in a folder called "not finished", and gives you the book only when the last page is there.`,
  core: `Downloading a file with a good connection takes five lines of code. The difficulty is <b>everything that goes wrong in the middle</b>: the train enters a tunnel, the program is closed, the file on the server changes, the disk is full. A library must handle all of this so well that the developer who uses it sees only two results: here is your complete file, or here is a clear reason why not.`,
  clarify: [
    { q: `Who uses the library, and where does it run?`, a: `Other developers, in desktop and server programs written in Java. The ideas are the same on a phone.`, why: `The "user" here is a programmer. So the method names, the defaults and the error messages are the product.` },
    { q: `How big are the files?`, a: `From 10 KB pictures up to 5 GB.`, why: `5 GB does not fit in memory, so we write to disk while we read. And for such a file, starting from zero after an error is not acceptable.` },
    { q: `What happens if the connection breaks?`, a: `Try again by itself, and continue where it stopped if the server allows it.`, why: `This needs two separate things: a rule for [[retries]], and a safe way to resume. The second one is easy to get wrong.` },
    { q: `What if two parts of the program want the same file at the same time?`, a: `Download it once and give it to both.`, why: `On a screen with a list, ten rows may ask for the same picture. Without this rule the user pays for ten downloads.` },
    { q: `How many downloads may run at once?`, a: `8 in total and 4 to the same server. The developer can change it.`, why: `Without a limit, 500 requests start together. Each gets a tiny part of the network, memory fills up, and servers block us.` },
    { q: `How do we know that the file is right?`, a: `We always compare the length. If the caller gives a checksum, we compare that too.`, why: `A connection can end early and look like a normal end. The length finds that. Only a checksum finds wrong content.` }
  ],
  fr: [`Download a URL into a file and report success or a clear error.`, `Show the progress.`, `Cancel a download.`, `Try again after temporary errors and continue from the last byte.`, `Share one download between several callers.`, `Never show a half-finished file as a finished one.`],
  out: [`A screen with buttons`, `Other protocols, such as FTP or torrents (see [[q:bittorrent|BitTorrent]])`, `Finding files inside a web page`, `Login on the server. The caller can add headers`],
  nfr: [
    { k: 'Correctness', v: 'A finished file is complete, always', why: 'A half picture is ugly. Half an installer can damage a computer. This rule beats speed.' },
    { k: 'Memory', v: 'Under 1 MB per download, for any file size', why: 'A library is a guest in another program. It must not eat the memory of its host.' },
    { k: 'Lost work', v: 'After a break, repeat at most the last second or so', why: 'On a weak connection, starting again may mean that a big file never arrives.' },
    { k: 'Politeness', v: 'Waiting times grow, and are different for each client', why: 'If 10,000 programs try again every second, a server with a small problem goes down completely.' }
  ],
  noest: `<p>This is a library. It has no traffic of its own, so "requests per second" says nothing. But a small calculation shows why resuming matters.</p><p>A 1 GB file over a connection of 1 MB a second needs about 17 minutes. Suppose the connection breaks every 10 minutes on average. If you start again at zero each time, most tries fail before they reach the end, and the download may take hours or never finish. If you continue where you stopped, each break costs a few seconds.</p><p>Measure these things in real use: the share of downloads that finish, the share of bytes that were downloaded more than once, the time until the first byte, and the memory per download. "Finished at the first try" is a nice number, but "finished in the end" is the one that users feel. Test with a bad network on purpose. A small test server that closes the connection after a random number of bytes finds more errors than any amount of reading.</p>`,
  api: [
    { sig: `Downloader d = Downloader.builder()\n    .folder(Path.of("downloads"))\n    .maxParallel(8).maxPerHost(4)\n    .build();`, d: `Everything has a sensible default. One object is made for the whole program and shared, because limits work only if all downloads go through the same place.` },
    { sig: `Download x = d.download(Request.of("https://example.com/a.zip")\n    .sha256("9f86d0...").header("X-Key", "..."));`, d: `Returns at once, and the work happens in the background. The result is a <b>handle</b>: an object that stands for the running work.` },
    { sig: `Path file = x.await();              // wait for the end, or throw\nx.onDone(file -> ..., error -> ...); // or be told later`, d: `Two styles, because some programs can wait and others must not. A screen must never wait.` },
    { sig: `x.onProgress((bytes, total) -> ...);   // at most 10 times a second\nx.cancel();`, d: `<code>total</code> is -1 if the server does not tell the size. We limit how often we report. Otherwise a fast download calls the screen thousands of times a second.` },
    { sig: `class DownloadException extends Exception {\n  Reason reason();  // NOT_FOUND, FORBIDDEN, NO_NETWORK, DISK_FULL, WRONG_CHECKSUM, ...\n  boolean worthRetrying();\n}`, d: `The caller can react to a reason. From the text "error 5" nobody can write a helpful message for a user.` }
  ],
  data: [
    { t: 'a.zip.part', store: 'A file next to the final one', cols: [['bytes', 'all bytes so far', 'Its length is our bookmark. No other counter is needed']], why: `While it has this name, nobody can think it is finished. It is in the same folder as the final file, because a rename is only a single step inside one disk.` },
    { t: 'a.zip.etag', store: 'A very small text file', cols: [['etag', 'for example "5e2f-61a0"', 'The server\'s name for this exact version of the content']], why: `It answers the question "is it still the same edition?" after a restart. Without it, we might join the first half of an old file with the second half of a new one.` },
    { t: 'running', store: 'A map in memory, from URL to download', cols: [['url', 'URI'], ['result', 'a future', 'A promise for a value that comes later. Several callers can wait for it']], why: `If a second caller wants the same URL, it finds the entry here and joins.` },
    { t: 'queue', store: 'A list in memory, ordered by priority', cols: [['priority', 'integer', 'What the user looks at comes first'], ['request', 'Request']], why: `Holds everything that has to wait for a free place. It also makes cancelling cheap: what has not started is simply removed.` }
  ],
  evolve: [
    { n: 'Read everything, then write', how: `<code>byte[] data = http.get(url)</code>, then write it to a file. For small files in a script this is fine.`, breaks: `A 5 GB file needs 5 GB of memory, and the program dies. And if the program stops while writing, there is a file called <code>a.zip</code> that is not a zip file.` },
    { n: 'Write while reading, rename at the end', how: `Read small pieces and write each one at once to <code>a.zip.part</code>. When the length is right, rename it to <code>a.zip</code>. Memory stays tiny, and the final name appears only for a complete file.`, breaks: `After 900 MB of 1 GB, the connection breaks. The caller gets an error and starts again from zero. On a train, this file will never arrive.` },
    { n: 'Try again, and continue', how: `After a temporary error, wait a little, look at how long the <code>.part</code> file is, and ask the server only for the rest. HTTP has a header for this, called <code>Range</code>.`, breaks: `Between the two tries, a new version of the file was published. Now the first 900 MB are old and the last 100 MB are new. The length may even be right. The file is broken, and nobody was told.` },
    { n: 'Continue only if it is the same file', how: `Remember the <code>ETag</code>, which is the server's name for this version. Send it back with the question "if it is still this one, give me the rest, otherwise give me all of it". This is one request with the header <code>If-Range</code>.`, breaks: `A single download is solid now. Then a screen opens with 300 pictures. 300 connections start at once, and 40 of them load the same small logo.` },
    { n: 'A queue, limits and sharing', how: `A fixed number of workers take downloads from a queue, with a smaller limit for each server. A map of running downloads lets a second caller join the first one.`, breaks: `This is enough for most programs. For very large files on very fast networks, one connection can be too slow, and you could load several parts at once. On a phone, the system may stop your program, so hand long downloads to the system's own service.` }
  ],
  diagram: {
    nodes: [
      { id: 'caller', l: 'Your code', kind: 'client', c: 0, r: 1, d: `Asks for a URL and gets a handle. It can wait, watch the progress or cancel.`, x: `If it forgets the handle, the download still finishes, and the file is ready for next time.` },
      { id: 'flight', l: 'Running\ndownloads', kind: 'cache', c: 1, r: 0, d: `A map from URL to the running work. It tells all interested callers about progress and the end.`, x: `If an entry is not removed at the end, all later calls get the old result for ever. Remove it in a finally block.` },
      { id: 'dl', l: 'Downloader', kind: 'service', c: 1, r: 1, d: `The front of the library. It decides: is the file here already, is it running, or is it new work?`, x: `If a program creates two of them, each has its own limits and its own map, and both rules stop working.` },
      { id: 'store', l: 'Finished files', kind: 'blob', c: 1, r: 2, d: `A folder that contains only complete files. A file appears here in a single step.`, x: `If the disk is full, we stop with the reason DISK_FULL. Trying again would not help.` },
      { id: 'q', l: 'Waiting queue', kind: 'queue', c: 2, r: 1, d: `Holds downloads until a worker is free, the most important first.`, x: `It lives in memory. After a restart the program must ask again, and the .part files make that cheap.` },
      { id: 'worker', l: 'Workers (8)', kind: 'worker', c: 3, r: 1, d: `Each one does one download: ask, read, write, check. If all 8 are busy, new work waits.`, x: `An unexpected error must not kill a worker in silence. Catch it, report it and go on with the next download.` },
      { id: 'policy', l: 'Retry rules', kind: 'service', c: 3, r: 0, d: `Decides after each error: try again, and after how long, or give up? It is a separate small class, so it can be tested without a network.`, x: `Without a maximum, a download of a deleted file would go on for ever.` },
      { id: 'server', l: 'Web server', kind: 'external', c: 4, r: 0, d: `Sends the bytes. We have no influence on it. It may be slow, change the file, or not support resuming.`, x: `We wait longer and longer between the tries, and give up after a fixed number without progress.` },
      { id: 'part', l: '.part and\n.etag files', kind: 'blob', c: 3, r: 2, d: `The unfinished bytes and the name of the version. Together they are the bookmark.`, x: `If they are deleted, we start at zero. Nothing is wrong, it only takes longer.` }
    ],
    edges: [['caller', 'dl', 'download'], ['dl', 'flight', 'join?'], ['dl', 'store', 'have it?'], ['dl', 'q', 'new work'], ['q', 'worker', 'next'], ['worker', 'policy', 'again?'], ['worker', 'server', 'GET, Range'], ['worker', 'part', 'append'], ['part', 'store', 'rename'], ['worker', 'flight', 'progress', 1], ['flight', 'caller', 'tell', 1]],
    flows: [
      { n: 'A normal download', steps: [['caller', 'dl', 'Your code asks for a.zip.'], ['dl', 'store', 'It is not in the folder of finished files.'], ['dl', 'flight', 'Nobody else is loading it. The downloader makes an entry, so that the next caller can join.'], ['dl', 'q', 'The work waits until a worker is free.'], ['q', 'worker', 'A worker takes it.'], ['worker', 'server', 'It asks for the file and reads small pieces.'], ['worker', 'part', 'Each piece is written to a.zip.part at once.'], ['part', 'store', 'Length and checksum are right, so the file is renamed to a.zip.'], ['flight', 'caller', 'Everyone who waited gets the path of the file.']] },
      { n: 'The connection breaks', steps: [['worker', 'server', 'After 900 MB, the connection is gone.'], ['worker', 'policy', 'This is a temporary error, so the rules say: try again in 1.3 seconds.'], ['worker', 'part', 'The file has 900 MB, and the saved version is "5e2f".'], ['worker', 'server', 'The worker asks for "bytes from 900,000,000, if it is still version 5e2f".'], ['worker', 'part', 'The answer is 206, which means "here is the part you wanted". It is added at the end.'], ['part', 'store', 'The length is right, and the file gets its final name.']] },
      { n: 'The file changed on the server', steps: [['worker', 'part', 'The bookmark says 900 MB of version "5e2f".'], ['worker', 'server', 'The worker asks for the rest of version 5e2f. The server has a new version, so it answers 200 with the complete new file.'], ['worker', 'part', '200 means "this is everything". The worker empties the .part file, saves the new version name and writes from the beginning.']] },
      { n: 'Two callers, one file', steps: [['caller', 'dl', 'A second part of your program asks for the same URL.'], ['dl', 'flight', 'There is an entry already, so no new work is created. The second caller joins.'], ['worker', 'flight', 'The worker reports progress once.'], ['flight', 'caller', 'Both callers hear about it. If one of them cancels, the download goes on for the other.']] }
    ]
  },
  deep: [
    { t: 'Continue safely: Range, If-Range and ETag', h: `<p>The server gives each version of a file a name, the <b>ETag</b>. We store it with the unfinished bytes. When we continue, we send two headers: <code>Range: bytes=900000000-</code> says what we want, and <code>If-Range: "5e2f"</code> says under which condition.</p><p>Now the status code decides, and each case needs its own action:</p><ul><li><b>206 Partial Content:</b> the version is the same, here is the rest. Add it at the end.</li><li><b>200 OK:</b> here is the <em>whole</em> file. Either it changed, or the server does not support ranges. Throw away what you have. A very common bug is to append here.</li><li><b>416:</b> there is nothing after this position. Start again.</li></ul><p>Look at the order in the 200 case: first empty the file, then save the new ETag. The other way round, a crash in between leaves <b>old bytes with a new name</b>, and the next try would happily add new bytes to them.</p><p>Some ETags start with <code>W/</code>. They are "weak" and mean "nearly the same", which is not good enough to join bytes. Without a strong ETag, start from zero. HTTP also allows a date here, but a file can change twice in one second.</p>`, code: `static void attempt(HttpClient http, URI url, Path target) throws IOException, InterruptedException {
  Path part = target.resolveSibling(target.getFileName() + ".part");
  Path tag  = target.resolveSibling(target.getFileName() + ".etag");
  long have = Files.exists(part) ? Files.size(part) : 0;
  boolean resume = have > 0 && Files.exists(tag);

  var req = HttpRequest.newBuilder(url);                 // no .timeout() here, see "The connection that is neither dead nor alive"
  if (resume) req.header("Range", "bytes=" + have + "-").header("If-Range", Files.readString(tag));
  var res = ask(http, req.build());

  try (InputStream in = res.body()) {
    long total;
    if (res.statusCode() == 200) {                       // the whole file: forget the old bytes
      Files.write(part, new byte[0]);                    // 1. empty the file first
      String etag = res.headers().firstValue("ETag").orElse("");
      if (etag.startsWith("W/") || etag.isEmpty()) Files.deleteIfExists(tag);
      else Files.writeString(tag, etag);                 // 2. then save the new version name
      total = res.headers().firstValueAsLong("Content-Length").orElse(-1);
    } else if (resume && res.statusCode() == 206) {      // "Content-Range: bytes 900-999/1000"
      String range = res.headers().firstValue("Content-Range").orElse("");
      if (!range.startsWith("bytes " + have + "-")) throw new IOException("Wrong part: " + range);
      String all = range.substring(range.indexOf('/') + 1);
      total = all.equals("*") ? -1 : Long.parseLong(all);
    } else {
      if (res.statusCode() == 416) Files.deleteIfExists(part);   // the next try starts at zero
      throw new HttpStatusException(res.statusCode());           // our own small subclass of IOException
    }
    try (var out = new FileOutputStream(part.toFile(), true)) {  // true = add at the end
      in.transferTo(out);                                // small pieces, so memory stays small
      out.getFD().sync();                                // really on the disk, not only in a buffer
    }
    if (total >= 0 && Files.size(part) != total) throw new IOException("Too short");
  }
  // compare the checksum here, if the caller gave one
  Files.move(part, target, StandardCopyOption.ATOMIC_MOVE);      // one step: all or nothing
  Files.deleteIfExists(tag);
}

// Waits at most 30 seconds for the first answer. The body is read later, without this limit.
static HttpResponse<InputStream> ask(HttpClient http, HttpRequest req) throws IOException, InterruptedException {
  var pending = http.sendAsync(req, HttpResponse.BodyHandlers.ofInputStream());
  try {
    return pending.get(30, TimeUnit.SECONDS);
  } catch (TimeoutException e) {
    pending.cancel(true);
    throw new IOException("No answer after 30 seconds");
  } catch (ExecutionException e) {
    throw e.getCause() instanceof IOException io ? io : new IOException(e.getCause());
  }
}` },
    { t: 'When to try again, and when to stop', h: `<p>Some errors go away by themselves, and others never do. Trying the wrong ones again wastes the battery and the patience of the user.</p><ul><li><b>Try again:</b> a broken connection, a timeout, and the answers 408, 429, 500, 502, 503 and 504.</li><li><b>Give up at once:</b> 400, 401, 403, 404 and 410, a wrong certificate, a full disk.</li></ul><p>Between the tries, wait longer each time: up to 1 second, then 2, then 4, and never more than 60. This is called <b>exponential backoff</b>. Then add chance: choose a random time between zero and that limit. Imagine that a server restarts and 10,000 clients lose their connection together. Without chance, all of them come back in the same second, again and again. With it, they spread out. This is called <b>jitter</b>.</p><p>If the server sends <code>Retry-After: 120</code>, it is telling you when to come back. Do not come earlier.</p><p>How many tries? "Five in total" is wrong for a 5 GB file on a train, which may break twenty times and still move forward. So count only tries <b>without progress</b>. Each time new bytes arrive, set the counter back to zero.</p><p>See [[retries]] for the server's side of this story.</p>`, code: `static Duration waitBefore(int triesWithoutProgress, Duration retryAfter) {
  long limit = Math.min(60_000, 1_000L << Math.min(triesWithoutProgress, 6)); // 1 s, 2 s, 4 s ... 60 s
  long random = ThreadLocalRandom.current().nextLong(limit + 1);
  return Duration.ofMillis(Math.max(random, retryAfter.toMillis()));   // Duration.ZERO if none was sent
}

static boolean worthRetrying(IOException e) {
  if (e instanceof HttpStatusException h)
    return Set.of(408, 416, 429, 500, 502, 503, 504).contains(h.status()); // after 416 we start at zero
  if (e instanceof SSLHandshakeException) return false;  // a bad certificate stays bad
  return !(e instanceof FileSystemException);            // no permission, missing folder: final
  // A full disk comes as a plain IOException. Check the free space before each try.
}` },
    { t: 'One download for many callers', h: `<p>Ten rows of a list show the same picture and ask for it in the same millisecond. A simple check, "is it in the map? no, so start it", fails here: two threads both see "no" and both start.</p><p>The method <code>putIfAbsent</code> does the check and the insert in one step that cannot be interrupted. Exactly one thread gets <code>null</code> back and has to do the work. All others get the entry of the first one.</p><p>The entry is a <b>future</b>, which is a promise for a value that will exist later. Anybody can wait for it.</p><p>Two details:</p><ul><li><b>Cancelling.</b> If row 3 disappears from the screen and cancels, the other nine still want the picture. So each caller gets its own copy of the future, and cancelling a copy does not touch the original. A complete library also counts the callers, and stops the real work when the last one has gone.</li><li><b>Cleaning up.</b> The entry must be removed in every case, also after an error. Otherwise one failed download would fail for ever.</li></ul><p>The map knows the URL only. If callers use different headers, for example different users, they may get different content. Then the headers must be part of the key.</p>`, code: `private final ConcurrentHashMap<URI, CompletableFuture<Path>> running = new ConcurrentHashMap<>();

CompletableFuture<Path> download(URI url) {
  var mine = new CompletableFuture<Path>();
  var other = running.putIfAbsent(url, mine);     // check and insert in one step
  if (other != null) return other.copy();         // someone is loading it: join
  workers.execute(() -> {
    try {
      Path target = fileFor(url);                 // folder + SHA-256 of the URL
      if (!Files.exists(target)) fetchWithRetries(url, target);
      mine.complete(target);
    } catch (Throwable t) {
      mine.completeExceptionally(t);              // all callers see the error
    } finally {
      running.remove(url, mine);                  // always, or it stays for ever
    }
  });
  return mine.copy();                             // cancelling a copy does not stop the others
}` },
    { t: 'The connection that is neither dead nor alive', h: `<p>The worst case is not an error. It is <b>silence</b>. The phone changes from Wi-Fi to the mobile network, and the old connection is dead, but nobody tells our program. The call that reads the next bytes simply waits. It may wait for hours.</p><p>One timeout is not enough, because there are three different waits:</p><ul><li><b>Connecting:</b> 10 seconds is plenty.</li><li><b>Waiting for the first answer:</b> about 30 seconds. The method <code>ask</code> in our code does this.</li><li><b>Silence in the middle:</b> if no byte arrives for 30 seconds, close the connection and try again.</li></ul><p>Do <b>not</b> set a limit for the whole download. 5 GB over a slow line may honestly need three hours. Ask "is it still moving?" and not "is it finished yet?".</p><p>Many HTTP libraries have a "read timeout" that does the third job. The client that is built into Java has none. Its one request timeout ends when the headers arrive, and since Java 26 it covers the body as well, which would stop our honest three-hour download. So we do not use it, and the library needs a small watcher: each piece that arrives stores the current time, and a timer looks every few seconds. If the last piece is too old, it closes the stream. The waiting read then ends with an error, and the normal rules for trying again take over.</p>` },
    { t: 'Be careful with what the server tells you', h: `<p>The library puts data from strangers on somebody's disk. So treat everything the server says as a suggestion.</p><ul><li><b>File names.</b> A server may suggest a name in a header, for example <code>../../.ssh/authorized_keys</code>. If you use it as it is, you write outside your folder. Make your own name, such as a hash of the URL. If people must see a nice name, remove all path parts and check that the final path is still inside the folder.</li><li><b>Redirects.</b> Follow a few, at most 10 or so, and never from <code>https</code> to <code>http</code>. When a redirect goes to another host, do not send secret headers along.</li><li><b>Size.</b> Let the caller set a maximum, and count while you read. A server can say 1 MB and send data without end.</li><li><b>Addresses.</b> If your library runs on a server and the URL comes from a user, that user can ask for <code>http://localhost/admin</code> or other internal addresses. The caller must be able to forbid these.</li></ul><p>One more trap is compression. Some HTTP clients ask for compressed data and unpack it without telling you. Then the length on your disk and the positions on the server have nothing to do with each other, and continuing breaks the file. For downloads, ask for <code>Accept-Encoding: identity</code>, which means "please do not compress".</p>` }
  ],
  decisions: [
    { q: `One connection per file, or several parts at once?`, options: [{ n: 'One connection', good: 'Simple. The length of the file is the bookmark.', bad: 'May not use all of a very fast network.' }, { n: 'Several parts at once', good: 'Faster when one connection is limited.', bad: 'A list of parts to remember, more load for the server, and harder to resume.' }], pick: 0, why: `At home or on a phone, one connection usually fills the line already. Splitting adds many new ways to fail.`, flip: `For files of many GB between data centres, parts help a lot. Cloud storage tools do this. Use parts of 8 MB or more and keep a small file with the list of finished ones.` },
    { q: `How does the caller get the result?`, options: [{ n: 'The method waits', good: 'Easiest to use and to read.', bad: 'A screen freezes if it is called from there.' }, { n: 'A handle with events', good: 'Works for screens and servers. Can be cancelled.', bad: 'A little more to learn.' }], pick: 1, why: `With a handle you can also wait, by calling <code>await()</code>. The other way round is not possible.`, flip: `For a small command-line tool, offer only the waiting version.` },
    { q: `Who decides where the files go?`, options: [{ n: 'The caller gives a path', good: 'Full control.', bad: 'Two callers may write to the same path, and one URL may be stored twice.' }, { n: 'The library has its own folder', good: 'Sharing and reuse are easy.', bad: 'Somebody has to delete old files.' }], pick: 1, why: `Sharing one download needs one place for each URL. A caller that wants the file elsewhere can copy it at the end.`, flip: `For a download manager, where people choose the folder themselves, take a path and refuse two downloads to the same one.` },
    { q: `Should the library try again by itself?`, options: [{ n: 'No, report each error', good: 'No surprises.', bad: 'Every developer writes the same loop, and most get it wrong.' }, { n: 'Yes, with good defaults', good: 'Works well without any work.', bad: 'An error is reported later. The program above may try again too.' }], pick: 1, why: `Trying again is the main reason to use a library like this, and it is hard to do well.`, flip: `Let the caller turn it off. If three layers each try 5 times, one click becomes 125 requests.` }
  ],
  failures: [
    { if: `The program is closed at 70%.`, then: `<code>a.zip.part</code> and <code>a.zip.etag</code> stay on the disk. When the program asks for the URL again, the download continues at 70%. There is never a broken <code>a.zip</code>.` },
    { if: `The power fails one moment after the rename.`, then: `Without <code>sync()</code>, the new name could be on the disk before the bytes are, and you would find a file full of zeros. We force the bytes to the disk first. A checksum at the next start is the last safety net.` },
    { if: `The disk is full at 4 GB of 5 GB.`, then: `Stop with DISK_FULL, and do not try again. Keep the <code>.part</code> file only if the user can free some space. When the size is known, check the free space before you start.` },
    { if: `A hotel Wi-Fi answers every request with its login page.`, then: `The status is 200 and the content is HTML, so you would save a login page as <code>a.zip</code>. HTTPS prevents it, because the hotel has no valid certificate for the server. For plain HTTP, the checksum finds it.` },
    { if: `The server is down for an hour.`, then: `The waiting times grow to 60 seconds. After about 10 tries without progress, the caller gets NO_NETWORK or SERVER_ERROR. The <code>.part</code> file stays, so a later call continues.` },
    { if: `Nobody ever deletes old <code>.part</code> files.`, then: `The folder grows in silence for months. At the start, delete those that were not changed for a week. Give finished files a size limit and remove the ones that were unused for the longest time, as in [[q:lru-cache|the LRU cache]].` }
  ],
  mistakes: [
    { m: `Adding to the file without looking at the status code.`, fix: `206 means "a part", and 200 means "everything". If you append after 200, you get one and a half files in one.` },
    { m: `Writing directly to the final name.`, fix: `Use <code>.part</code> and rename at the end. Then "the file exists" means "the file is complete".` },
    { m: `One timeout for the whole download.`, fix: `It stops honest long downloads. Limit the silence between two pieces.` },
    { m: `Trying again after 404.`, fix: `The answer will be the same. Sort errors into "temporary" and "final", and write down which is which.` },
    { m: `A new thread for each download.`, fix: `300 pictures mean 300 threads. Use a fixed number of workers and a queue.` },
    { m: `Reporting progress for every piece of 8 KB.`, fix: `At 100 MB a second that is 12,000 calls. Report at most 10 times a second, and once at the end.` }
  ],
  lld: {
    zoom: `The page is already about code, so here we look at the library as it lives inside a host program, for example a desktop app that shows 300 thumbnails and also fetches a 5 GB update. The deep dives show the pieces: one <code>attempt()</code> with Range and If-Range, the retry rules, and the shared future. What they leave out is the class that ties them together: the <b>Downloader</b> with its workers, its queue by priority, the limit per server, retries that do not block a worker while they wait, cancelling that stops the work only when the <em>last</em> caller leaves, and the watchdog for silent connections that the deep dive describes in words.`,
    flow: [
      `Your code calls <code>Downloader.download(request)</code>. If the finished file is already in the folder, it gets a <code>Download</code> handle that is complete at once.`,
      `Otherwise one atomic <code>compute</code> on the <code>running</code> map either joins an existing <code>Job</code> (<code>tryJoin</code> adds a caller) or puts a fresh one there. Only the caller that created the job adds it to the priority queue.`,
      `A worker thread takes the most important job. If 4 downloads already run on that server, <code>HostLimits.tryStart</code> parks the job, and the worker moves on to the next one.`,
      `<code>attemptOnce</code> calls <code>Transfer.fetch</code>: the deep dive's <code>attempt()</code>. While bytes flow, <code>Job.addBytes</code> records the time, and <code>SilenceWatchdog</code> closes the stream if 30 seconds pass without a byte.`,
      `Success: the future completes with the path and the job leaves the map. A temporary error: <code>RetryPolicy</code> gives a wait, a timer puts the job back on the queue later, and the worker is free in the meantime. A final error: the future fails with a <code>DownloadException</code>.`,
      `When the worker is done, <code>HostLimits.finish</code> frees the slot and may hand back one parked job for that server.`,
      `<code>Download.cancel()</code> cancels only this caller's copy and calls <code>Downloader.leave</code>. When the caller count reaches zero, the job leaves the map and the shared future is cancelled; the transfer sees that between two pieces and stops.`
    ],
    classes: [
      { n: 'Downloader', kind: 'class', role: `The front of the library, one per program. It owns the shared map, the queue, the workers and the timer, so the limits really cover every download.`, has: ['ConcurrentHashMap<String, Job> running', 'PriorityBlockingQueue<Job> queue', 'ScheduledExecutorService timer', 'HostLimits hosts', 'RetryPolicy retry', 'Transfer transfer', 'Path folder'], does: ['Download download(Request req)', 'void leave(Job job)', 'private void workerLoop()', 'private void attemptOnce(Job job)'] },
      { n: 'Request', kind: 'record', role: `What the caller asked for. <code>key()</code> is the URL plus any headers that change the content; <code>fileName()</code> is a SHA-256 of the key, never a name from the server.`, has: ['URI url', 'int priority', 'String sha256', 'Map<String, String> headers', 'long maxBytes'], does: ['String key()', 'String fileName()'] },
      { n: 'Job', kind: 'class', is: 'Comparable&lt;Job&gt;', role: `The real work for one key, shared by every caller who wants it. It counts callers, bytes and empty tries, and remembers when the last byte came.`, has: ['Request req', 'Path target', 'CompletableFuture<Path> result', 'AtomicInteger callers', 'AtomicLong bytes', 'volatile long lastByteNanos', 'int emptyTries'], does: ['boolean tryJoin()', 'boolean leave()', 'void addBytes(int n)', 'int addEmptyTry()', 'int resetEmptyTries()'] },
      { n: 'Download', kind: 'class', role: `The handle one caller holds. It wraps a <em>copy</em> of the job's future, so cancelling it never cancels the result for others, and it can leave only once.`, has: ['Job job', 'Downloader owner', 'CompletableFuture<Path> mine', 'AtomicBoolean left'], does: ['Path await()', 'void onDone(Consumer<Path> ok, Consumer<Throwable> error)', 'void onProgress(BiConsumer<Long, Long> listener)', 'void cancel()'] },
      { n: 'HostLimits', kind: 'class', role: `At most 4 running downloads per server. A job that finds the server full is parked, not dropped, and comes back when a slot frees.`, has: ['int perHost', 'Map<String, Integer> active', 'Map<String, Deque<Job>> parked'], does: ['synchronized boolean tryStart(Job job)', 'synchronized Optional<Job> finish(Job job)'] },
      { n: 'RetryPolicy', kind: 'class', role: `The deep dive's two rules as a small class: which errors are worth another try, and how long to wait, with jitter and <code>Retry-After</code>.`, does: ['boolean worthRetrying(IOException e)', 'Duration waitBefore(int triesWithoutProgress, Duration retryAfter)'] },
      { n: 'Transfer', kind: 'interface', role: `One attempt at one file: the deep dive's <code>attempt()</code>, which copies in pieces, calls <code>job.addBytes</code>, checks <code>job.result().isCancelled()</code> between pieces, and is guarded by the watchdog.`, does: ['void fetch(Job job) throws IOException'] },
      { n: 'SilenceWatchdog', kind: 'class', role: `Turns "nothing happens" into an ordinary error, because Java's HTTP client has no timeout for silence in the middle of a body.`, has: ['ScheduledExecutorService timer'], does: ['ScheduledFuture<?> guard(Job job, Closeable body)'] }
    ],
    patterns: [
      { p: '[[structural-patterns|Facade]]', where: 'Downloader', why: `The caller sees one method and a handle. Queue, limits, retries, resume and sharing stay behind it, which is the point of the "defaults are the design" idea from the page.` },
      { p: 'Handle with reference counting', where: 'Download and Job.callers', why: `Ten rows share one picture. One row cancelling must not stop it for nine; the last one leaving must stop it, or a scrolled-away list keeps downloading.` },
      { p: '[[behavioural-patterns|Strategy]]', where: 'RetryPolicy and Transfer', why: `A command-line tool turns retries off; the 200 GB twist swaps in a transfer with parts. The worker loop does not change.` },
      { p: '[[testable-code|Dependency injection]]', where: 'The Downloader constructor', why: `A test passes a fake <code>Transfer</code> that fails on cue and a policy with zero waits, and runs a thousand downloads in a second.` }
    ],
    code: { lang: 'Java 21', src: `public final class Downloader {
  private static final int MAX_EMPTY_TRIES = 10;         // tries in a row with no new byte
  private final ConcurrentHashMap<String, Job> running = new ConcurrentHashMap<>();
  private final PriorityBlockingQueue<Job> queue = new PriorityBlockingQueue<>();
  private final ScheduledExecutorService timer = Executors.newSingleThreadScheduledExecutor();
  private final HostLimits hosts;
  private final RetryPolicy retry;
  private final Transfer transfer;
  private final Path folder;

  Downloader(Path folder, int workers, HostLimits hosts, RetryPolicy retry, Transfer transfer) {
    this.folder = folder; this.hosts = hosts; this.retry = retry; this.transfer = transfer;
    for (int i = 0; i < workers; i++)                    // 8 fixed workers, never one per file
      Thread.ofPlatform().daemon().name("download-" + i).start(this::workerLoop);
  }

  public Download download(Request req) {
    Path target = folder.resolve(req.fileName());        // our own name, never the server's
    if (Files.exists(target)) return Download.done(target);
    Job fresh = new Job(req, target);                    // starts with one caller: us
    Job job = running.compute(req.key(),                 // one atomic step per key
        (k, old) -> old != null && old.tryJoin() ? old : fresh);
    if (job == fresh) queue.add(fresh);                  // we created it, so it needs a worker
    return new Download(job, this);
  }

  void leave(Job job) {                                  // from Download.cancel()
    if (job.leave()) {                                   // the last caller has gone
      running.remove(job.req().key(), job);
      job.result().cancel(false);                        // the transfer stops at the next piece
    }
  }

  private void workerLoop() {
    while (true) {
      Job job;
      try { job = queue.take(); } catch (InterruptedException e) { return; }
      if (job.result().isDone()) continue;               // cancelled while it waited
      if (!hosts.tryStart(job)) continue;                // 4 already on that server: parked
      try { attemptOnce(job); }
      finally { hosts.finish(job).ifPresent(queue::add); }   // wake one parked job there
    }
  }

  private void attemptOnce(Job job) {
    long before = job.bytes().get();
    try {
      transfer.fetch(job);                               // Range, If-Range, sync, rename
      job.result().complete(job.target());
      running.remove(job.req().key(), job);
    } catch (IOException e) {
      int empty = job.bytes().get() > before ? job.resetEmptyTries() : job.addEmptyTry();
      if (retry.worthRetrying(e) && empty < MAX_EMPTY_TRIES) {
        Duration wait = retry.waitBefore(empty, e instanceof HttpStatusException h ? h.retryAfter() : Duration.ZERO);
        timer.schedule(() -> { queue.add(job); }, wait.toMillis(), TimeUnit.MILLISECONDS);
      } else {                                           // the worker is free while it waits
        fail(job, DownloadException.from(e));
      }
    } catch (RuntimeException e) {                       // a bug must not kill a worker silently
      fail(job, e);
    }
  }

  private void fail(Job job, Throwable t) {
    job.result().completeExceptionally(t);               // every caller sees the same reason
    running.remove(job.req().key(), job);
  }
}

final class Job implements Comparable<Job> {
  private final Request req;
  private final Path target;
  private final CompletableFuture<Path> result = new CompletableFuture<>();
  private final AtomicInteger callers = new AtomicInteger(1);
  private final AtomicLong bytes = new AtomicLong();
  private volatile long lastByteNanos = System.nanoTime();  // read by the watchdog thread
  private int emptyTries;                                   // only the worker holding the job

  Job(Request req, Path target) { this.req = req; this.target = target; }

  boolean tryJoin() {                                    // refuses once the count reached 0
    for (int n = callers.get(); n > 0; n = callers.get())
      if (callers.compareAndSet(n, n + 1)) return true;
    return false;
  }
  boolean leave() { return callers.decrementAndGet() == 0; }
  void addBytes(int n) { bytes.addAndGet(n); lastByteNanos = System.nanoTime(); }
  int addEmptyTry() { return ++emptyTries; }
  int resetEmptyTries() { return emptyTries = 0; }
  @Override public int compareTo(Job o) { return Integer.compare(o.req.priority(), req.priority()); }
  Request req() { return req; }  Path target() { return target; }
  CompletableFuture<Path> result() { return result; }  AtomicLong bytes() { return bytes; }
  long lastByteNanos() { return lastByteNanos; }
}

final class SilenceWatchdog {
  private static final long SILENCE = TimeUnit.SECONDS.toNanos(30);
  private final ScheduledExecutorService timer;
  SilenceWatchdog(ScheduledExecutorService timer) { this.timer = timer; }

  /** Closes the body after 30 s without a byte. The blocked read then throws an IOException. */
  ScheduledFuture<?> guard(Job job, Closeable body) {
    return timer.scheduleAtFixedRate(() -> {
      if (System.nanoTime() - job.lastByteNanos() > SILENCE) {
        try { body.close(); } catch (IOException ignored) { }
      }
    }, 5, 5, TimeUnit.SECONDS);                          // Transfer cancels it when done
  }
}` },
    conc: `<p>Many threads meet here: callers on any thread (often a screen thread that must never wait), 8 workers, the retry timer and the watchdog.</p><ul><li><b>Joining and leaving.</b> <code>running.compute</code> runs atomically for one key, and <code>tryJoin</code> refuses a job whose caller count already reached zero. Without that, a caller could join a job in the very moment the last one cancels it, and receive a cancellation it never asked for.</li><li><b>Progress.</b> <code>bytes</code> is an <code>AtomicLong</code> and <code>lastByteNanos</code> is <code>volatile</code>, because the worker writes them and the watchdog and progress listeners read them.</li><li><b>Empty tries</b> are a plain <code>int</code>: only the worker holding the job touches it, and handing the job through the <code>PriorityBlockingQueue</code> makes the last worker's writes visible to the next one.</li><li><b>HostLimits</b> uses <code>synchronized</code>; its methods are tiny.</li></ul><p>Waiting for a retry happens on the timer, not by sleeping in a worker, so 8 failing downloads cannot block 300 healthy ones.</p>`,
    extend: `<p>The 200 GB twist replaces <code>Transfer</code> with one that fetches 64 MB parts in parallel and keeps a list of finished parts. The queue, retries, sharing and cancelling stay. The signed-links twist changes <code>Request.key()</code> to a stable file id and lets <code>Transfer</code> ask a function for a fresh link after a 403. The mirror twist adds a signature check before the rename, inside <code>Transfer</code>. Each change has one home, which is the single responsibility idea from [[solid]].</p><p>What we did not build: a plugin system for protocols, or a persistent queue. The <code>.part</code> files already make a restart cheap, and a persistent queue would add a database to a small library.</p>`,
    test: `<p>Build a <code>Downloader</code> with a fake <code>Transfer</code> that can be told to succeed, fail with a given status, deliver some bytes and then fail, or wait on a latch, and a <code>RetryPolicy</code> with zero waits.</p><ul><li>Ten calls for one URL: the fake is called once, and all ten get the same path.</li><li>One of ten cancels: the others still succeed. All ten cancel: the transfer sees the cancellation.</li><li>404: one try, then <code>NOT_FOUND</code>.</li><li>Twelve failures that each brought new bytes: still succeeds.</li><li>Ten failures with no new bytes: gives up.</li><li>Six jobs on one host: never more than 4 in the fake at once.</li></ul><p>For the watchdog, pass a timer you control and a stream that never answers: after 30 simulated seconds it is closed. Then the deep dive's bad local server for the full stack.</p>`
  },
  twists: [
    { q: `Now the library is used to copy files of 200 GB between data centres over 10 Gbit/s links.`, a: `Go back to Ask. One connection rarely fills a 10 Gbit/s line over a long distance, so 200 GB could take hours longer than needed. The pick "one connection" flips to "several parts at once", as that decision's flip said. Split the file into parts of 64 MB, fetch 8 to 16 of them at once with Range, and write each part at its own place in the .part file. The length of the file is no longer the bookmark, so a small list of finished parts is saved next to it, and resume fetches only the missing ones. A checksum per part lets one broken part be fetched again alone. The ETag check, the rename and the retry rules stay. The limit of 4 per server must be raised for this caller.` },
    { q: `Now the files are private, and each download link is signed and expires after 5 minutes.`, a: `Go back to Contract. Two things the design relies on break. Resuming after a long break needs a new link, so the URL can no longer be the bookmark. And sharing one download used the URL as the key in the map of running downloads, but two callers now hold different links for the same file. So the caller gives a stable file id plus a function that returns a fresh link. The running map, the .part file and the .etag file are all keyed by that id. A 403 because a link expired is not an error to report: ask the function for a new link and continue with Range as before. Retry rules, If-Range and the rename stay.` },
    { q: `Now the files are installers served from mirror servers that we do not control, and a hacked mirror must not be able to slip in a bad file.`, a: `Go back to Ask. The length and the optional checksum only prove that the bytes arrived as the server sent them. If the checksum comes from the same mirror, an attacker changes both. So trust moves elsewhere: the caller passes a signature, or a checksum fetched from our own server, and the library checks it with a public key built into the program. A file that fails the check is deleted and never renamed into place. The ETag from a mirror becomes only a hint for resuming, never a proof. After a failed check, the library may try another mirror. Writing to disk while reading, the queue, the limits and the retry rules do not change.` }
  ],
  pitch: `The promise is simple: the caller gets a complete file or a clear reason. I write pieces straight to a part file, so memory stays small, and I rename it only when the length and the checksum are right. If the connection breaks, I wait with growing random delays and continue. To continue safely I store the ETag of the file and send Range with If-Range. A 206 means add the rest, a 200 means the file changed, so I start again. I count only tries without progress, so a long download on a bad line still finishes. There is no limit on the total time, only on silence. Downloads go through a queue with 8 workers and at most 4 per server. A map of running downloads lets a second caller join the first. Names and sizes from the server are never trusted. For most uses, one connection per file is enough.`,
  asks: [
    { q: `How would you test this?`, a: `With a small local server that behaves badly on purpose. It closes the connection after a random number of bytes, changes the file between two requests, ignores Range, sends nothing for a minute. I run a thousand downloads against it and compare checksums. The retry rules are a pure function, so I test them without any network.` },
    { q: `What if the server does not support Range?`, a: `Then it answers 200 with the whole file, and the code starts from zero. It is slower but correct. I could tell the caller in advance, because such a server usually does not send Accept-Ranges: bytes.` },
    { q: `Is the ETag always reliable?`, a: `No. Some systems with many servers give different ETags for the same file. Then we start from zero more often than needed, which is safe. The bad case, the same ETag for different content, is a server bug, and only a checksum helps.` },
    { q: `How would pause and resume work?`, a: `Pause is cancel without deleting the part file. Resume is a normal download. I get this for free, because the bookmark is on the disk and not in memory.` },
    { q: `What changes on a phone?`, a: `The system can stop my program at any time. So for long downloads I would use what the system offers, such as background sessions on iOS or DownloadManager on Android. I would also ask whether to use mobile data, and respect a low battery.` },
    { q: `Why is the rename safe?`, a: `Inside one disk, a rename changes only the name and not the data, and it happens completely or not at all. Between two disks it would be a copy, and a copy can stop in the middle. That is why the part file is in the same folder.` }
  ],
  quiz: [
    { q: `You sent a Range header and got status 200. What do you do?`, o: ['Add the bytes at the end', 'Empty the file and write from the beginning', 'Report an error', 'Send the request again'], a: 1, why: `200 means that the complete file is coming. The old bytes may belong to another version.` },
    { q: `What is If-Range for?`, o: ['It makes downloads faster', 'It asks for several parts at once', 'It tells the server the maximum size', 'It asks for the rest only if the file is still the same version'], a: 3, why: `It protects you from joining two versions. If the file changed, the server sends all of it.` },
    { q: `Why do we wait a random time before the next try?`, o: ['So that many clients do not come back at the same moment', 'To save battery', 'Because servers forbid fixed times', 'To make testing easier'], a: 0, why: `After a server problem, thousands of clients wait together. Without chance, they all return together and cause the next problem.` },
    { q: `A 5 GB download has had 12 breaks, but each time some new data arrived. What should the library do?`, o: ['Give up, because the maximum is 10', 'Start again from zero', 'Go on', 'Ask for a smaller file'], a: 2, why: `It is moving forward. Count only the tries in which nothing new arrived.` },
    { q: `Why is the unfinished file in the same folder as the final one?`, o: ['It is easier to find', 'A rename is one single step only inside the same disk', 'The ETag needs it', 'To save space'], a: 1, why: `The folder for temporary files is often on another disk. Moving from there is a copy, and it can be interrupted.` },
    { q: `No byte has arrived for 40 seconds, and there is no error. What is the best reaction?`, o: ['Keep waiting, since there is no error', 'Delete the file', 'Tell the user that the file does not exist', 'Close the connection and continue with a new one'], a: 3, why: `Dead connections are often silent. A limit on silence turns them into a normal error, and the usual rules take over.` }
  ],
  recap: [`Work under a temporary name, and rename at the end. The name then tells the truth.`, `Keep the bookmark on the disk, and you get resume, pause and crash safety together.`, `Before you continue something, check that it is still the same thing.`, `Sort errors into temporary and final. Only the first kind deserves another try.`, `Wait longer each time, and add chance.`, `Limit silence, not the total time.`, `If many want the same thing, do the work once.`, `In a library, the defaults and the error messages are the design.`],
  sources: [
    { t: 'RFC 9110: HTTP semantics, see sections 13.1.5 (If-Range) and 14 (Range)', u: 'https://www.rfc-editor.org/rfc/rfc9110.html' },
    { t: 'MDN: HTTP range requests', u: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Range_requests' },
    { t: 'Apple WWDC 2023: Build robust and resumable file transfers', u: 'https://developer.apple.com/videos/play/wwdc2023/10006' },
    { t: 'AWS Builders\' Library: Timeouts, retries and backoff with jitter', u: 'https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/' },
    { t: 'Java documentation: Files.move and ATOMIC_MOVE', u: 'https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/nio/file/Files.html' },
    { t: 'Inside Java: HTTP client updates in Java 26, with the new timeout rule', u: 'https://inside.java/2026/03/04/jdk-26-http-client/' }
  ]
});
