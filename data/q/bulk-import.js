SD.q({
  id: 'bulk-import',
  story: `You bring thirty shirts to a dry cleaner. Nobody expects you to stand at the desk until they are clean. You get a ticket, you go home, and you come back when they are ready. If two shirts have a stain that will not go away, you get twenty-eight clean shirts and a note about the other two. You do not get all thirty back dirty. A good file import works in the same way: a ticket, some patience, and an honest note about what went wrong.`,
  core: `Reading a CSV file is a few lines of code. The hard part is <b>work that takes minutes</b>. A web request gives up after about a minute. A worker can crash after row 400,000. The user can click twice. So the design must be able to stop at any point and go on later, without losing a row and without adding one twice.`,
  clarify: [
    { q: `How big is the largest file?`, a: `1 million rows, about 200 MB. Most files have around 20,000 rows.`, why: `At this size the work cannot finish inside a web request, and the file should not be loaded into memory in one piece.` },
    { q: `What do the rows contain, and how do we recognise a row we already have?`, a: `Customers. Each row has an <code>external_id</code> from the user's own system.`, why: `This is the most important question here. A stable key lets us say "update it if it exists, add it if not". Without a key, running a file twice doubles the data.` },
    { q: `If 12 rows out of 50,000 are wrong, what should happen?`, a: `Import the good ones. Give back a file with the 12 bad rows and the reason for each.`, why: `The other option, all or nothing, needs a different design. Ask early, because people have strong opinions about it.` },
    { q: `How long may an import take?`, a: `1 million rows in under 10 minutes, with progress on the screen.`, why: `It tells us how many rows a second we need, and that one row at a time is too slow.` },
    { q: `May an import slow down the rest of the product?`, a: `No. Normal pages must stay fast.`, why: `An import can easily use the whole database. We need a limit on how much of it runs at the same time. That is called [[backpressure]].` },
    { q: `And the other direction, large exports and reports?`, a: `Yes. A user can ask for all customers as a CSV and gets a link.`, why: `It is the same problem backwards: slow work, a job, a file. One design can serve both.` }
  ],
  fr: [`Upload a CSV file of up to 1 million rows.`, `See the progress while it runs, also after closing the browser.`, `Add new customers and update existing ones.`, `Download a list of rejected rows with the reasons.`, `Cancel an import.`, `Ask for an export and get a download link.`],
  out: [`Excel files and other formats`, `Undoing a finished import`, `A screen for matching columns by hand`, `Imports that run on a schedule`],
  nfr: [
    { k: 'Correctness', v: 'Every good row is applied once, even after crashes and double clicks', why: 'The user will not check 1 million rows. If some are doubled, they find out from an angry customer.' },
    { k: 'Speed', v: '1 million rows in under 10 minutes', why: 'Fast enough to wait with a coffee. Nobody needs it in 5 seconds.' },
    { k: 'Response', v: 'Every click is answered in under 300 ms', why: 'The job is slow, but the screen must not be. Starting a job is only writing one row.' },
    { k: 'Safety for others', v: 'Imports use at most a fixed share of the database', why: 'One customer with a big file must not make the product slow for everyone else.' },
    { k: 'Memory', v: 'Each worker stays under about 100 MB, for any file size', why: 'Reading the file piece by piece means that a 10 times larger file is only slower and does not crash the worker.' }
  ],
  est: {
    inputs: [
      { k: 'rows', l: 'Rows in the largest file', v: 1e6, min: 1000, max: 1e8 },
      { k: 'b', l: 'Bytes per row', v: 200, min: 50, max: 2000, u: 'B' },
      { k: 'chunk', l: 'Rows per chunk', v: 1000, min: 100, max: 10000 },
      { k: 'rate', l: 'Rows per second one worker can write, in batches', v: 2000, min: 100, max: 20000 },
      { k: 'w', l: 'Workers', v: 4, min: 1, max: 50 },
      { k: 'day', l: 'Rows imported per day, all customers', v: 1e7, min: 1e4, max: 1e9 }
    ],
    rows: [
      { l: 'Size of the file', f: v => v.rows * v.b, u: 'B', n: 'Too big to pass through a web server in comfort. It goes straight to storage.' },
      { l: 'Time if we insert one row at a time', f: v => v.rows * 0.002 / 60, u: 'minutes', n: 'Assumes 2 ms per insert. Most of that time is the trip to the database and back.' },
      { l: 'Time with one worker, in batches', f: v => v.rows / v.rate / 60, u: 'minutes', n: 'Sending 1,000 rows in one statement saves 999 trips.' },
      { l: 'Time with all workers', f: v => v.rows / v.rate / v.w / 60, u: 'minutes', n: 'More workers help only until the database is busy. After that they only wait for each other.' },
      { l: 'Chunks for this file', f: v => Math.ceil(v.rows / v.chunk), n: 'Each one is finished or not finished. A crash costs at most one chunk of work per worker.' },
      { l: 'Rows per second, average over the day', f: v => v.day / 86400, n: 'Small. The problem is not the total, it is the bursts.' }
    ],
    so: `One row at a time needs about 33 minutes for the largest file. One worker with batches needs about 8 minutes, and four workers need about 2. The whole day is only about 116 rows a second on average. <b>So we do not need a big data system. We need batches, a queue, and a good answer to "what if it stops in the middle?".</b>`
  },
  api: [
    { sig: `POST /v1/imports\n{ "fileName": "customers.csv", "sizeBytes": 198000000 }\n-> 201 { "id": 42, "uploadUrl": "https://storage.example/...signature..." }`, d: `Creates the job and returns a signed link. The link lets the browser write this one file to [[blob-storage|object storage]] for the next 15 minutes. Our own servers never touch the 200 MB.` },
    { sig: `POST /v1/imports/42/start\n-> 202 { "id": 42, "status": "queued" }`, d: `Called after the upload. If it is called twice, the second call finds the job already started and gives the same answer. That is [[idempotency]] with no extra effort.` },
    { sig: `GET /v1/imports/42\n-> 200 { "status": "running", "chunksDone": 310, "chunksTotal": 1000, "rowsRejected": 12 }`, d: `The browser asks every 2 seconds. That is simple and good enough here. Live connections are not worth it for a progress bar.` },
    { sig: `GET /v1/imports/42/errors\n-> 302 Location: https://storage.example/...errors.csv`, d: `The rejected rows with the row number and a reason that a person can act on: "row 5,120: the email has no @".` },
    { sig: `POST /v1/exports\n{ "type": "customers", "filter": { "country": "PT" } }\n-> 202 { "id": 77 }`, d: `Starts an export. The same job pattern. The result is a link that works for 24 hours, sent by email too.` }
  ],
  data: [
    { t: 'imports', store: 'PostgreSQL', cols: [['id', 'bigint, primary key', 'A later import has a higher id'], ['account_id', 'bigint'], ['file_key', 'text', 'Where the file is in storage'], ['status', 'text', 'waiting, queued, running, done, failed, cancelled'], ['chunks_total', 'integer, null'], ['chunks_done', 'integer'], ['started_by', 'bigint']], why: `The job is a row in a table and not something in the memory of a program. So the progress survives a crash, a new release and a closed browser.` },
    { t: 'import_chunks', store: 'PostgreSQL', cols: [['import_id', 'bigint'], ['chunk_no', 'integer', 'Together with import_id the primary key'], ['first_row', 'integer', 'To show correct row numbers in errors'], ['start_byte, end_byte', 'bigint', 'Which part of the file to read'], ['status', 'text', 'waiting or done']], why: `It is the memory of what is finished. After a crash, a worker looks here and does only what is missing.` },
    { t: 'import_errors', store: 'PostgreSQL', cols: [['import_id', 'bigint'], ['row_no', 'integer'], ['reason', 'text'], ['raw', 'text', 'The original line']], why: `Collected while the chunks run. At the end they are written into one CSV file that the user can repair and upload again.` },
    { t: 'customers', store: 'PostgreSQL', cols: [['account_id, external_id', 'unique together', 'This is what makes "add or update" safe'], ['name, email', 'text'], ['import_id', 'bigint, default 0', 'The last import that changed the row'], ['import_row', 'integer, default 0']], why: `The real product table. The last two columns decide which row wins if the same customer appears twice.` }
  ],
  evolve: [
    { n: 'Do it inside the web request', how: `The browser sends the file. The server reads it line by line and inserts each row. Then it answers "done". For 200 rows this is fine, and for an internal tool you can leave it like this.`, breaks: `A file with 50,000 rows takes 100 seconds. The load balancer closes the connection after 60 seconds and the user sees an error. The server may still be running. The user clicks again, and now two imports run.` },
    { n: 'A job and a worker', how: `The request only saves the file, creates a row in <code>imports</code> and puts a note in [[message-queues|a queue]]. It answers at once with a job id. A worker does the slow part, and the browser asks for the progress.`, breaks: `The worker crashes at row 400,000, or you release a new version. The queue gives the job to another worker, which starts again at row 1. Rows that were already added are now added twice.` },
    { n: 'Add or update, in batches', how: `Each row has an <code>external_id</code>, and the table has a unique rule on it. The insert says "if it exists, update it". Now starting again is harmless. Sending 1,000 rows in one statement also makes it four times faster.`, breaks: `The largest file still runs on one worker for 8 minutes, and any restart begins at zero. If you release new versions often, a long import may never reach the end.` },
    { n: 'Cut the file into chunks', how: `A first worker reads the file quickly and notes where each block of 1,000 rows begins and ends. Each block becomes its own small job. Many workers share them, and each finished block is marked in the same transaction as its rows.`, breaks: `One customer uploads ten files of 1 million rows. All workers are busy with them, the database is at its limit, and everybody else waits. So limit the number of chunks per account that run at once, and the total. Beyond that, give imports their own database copy or their own hours.` }
  ],
  diagram: {
    nodes: [
      { id: 'user', l: 'Browser', kind: 'client', c: 0, r: 1, d: `Creates the job, uploads the file straight to storage, then asks for the progress every 2 seconds.`, x: `The import goes on without it. The user can come back tomorrow and see the result.` },
      { id: 'blob', l: 'File storage', kind: 'blob', c: 1, r: 0, d: `Keeps the uploaded file, the list of errors and finished exports. Workers can read any part of a file by its byte position.`, x: `No new uploads, and running chunks fail and are tried again later. Finished rows are safe in the database.` },
      { id: 'api', l: 'Web API', kind: 'service', c: 1, r: 1, d: `Creates jobs, checks who may see them, and reports progress. It never reads the file, so its answers stay quick.`, x: `Other copies answer. Running imports do not notice, because they live in the queue and the database.` },
      { id: 'q', l: 'Job queue', kind: 'queue', c: 2, r: 1, d: `Holds notes: "split import 42", "do chunk 17 of import 42". If a worker takes a note and does not finish it in time, the note becomes visible again.`, x: `Imports pause. No data is lost, because the database knows which chunks are missing. The sweeper puts them back.` },
      { id: 'worker', l: 'Workers (4)', kind: 'worker', c: 3, r: 1, d: `Split files, import chunks and build exports. All copies run the same code, so you can add more when many files are waiting.`, x: `Its chunk is undone by the database and done again by another worker after a minute.` },
      { id: 'db', l: 'Database', kind: 'db', c: 2, r: 2, d: `Holds jobs, chunks, errors and the customers. Because they are together, "rows saved" and "chunk done" can be one transaction.`, x: `Everything pauses. After a standby takes over, unfinished chunks are tried again.` },
      { id: 'sweep', l: 'Sweeper\n(each minute)', kind: 'worker', c: 4, r: 2, d: `Looks for jobs that should be moving but are not, and puts their notes back in the queue. It also deletes files that are older than 30 days.`, x: `Imports run normally. Only lost notes are not repaired until it is back, so alert if it has not run for ten minutes.` },
      { id: 'mail', l: 'Email service', kind: 'external', c: 4, r: 0, d: `Tells the user that the import or export is finished.`, x: `The user sees the result on the page anyway. The email is sent later.` }
    ],
    edges: [['user', 'blob', 'upload file'], ['user', 'api', 'start, status'], ['api', 'q', 'split job', 1], ['api', 'db', 'job row'], ['q', 'worker', 'take a job', 1], ['worker', 'blob', 'read a part'], ['worker', 'db', 'write 1,000'], ['worker', 'mail', 'finished', 1], ['sweep', 'db', 'find stuck'], ['sweep', 'q', 'put back', 1]],
    flows: [
      { n: 'Import a file', steps: [['user', 'api', 'The user picks a file. The API creates job 42 and returns a signed upload link.'], ['user', 'blob', 'The browser sends the 200 MB straight to storage, with a normal progress bar.'], ['user', 'api', 'The browser says "start". The API sets the status to queued and answers at once.'], ['api', 'q', 'A note "split import 42" goes into the queue.'], ['q', 'worker', 'A worker takes it.'], ['worker', 'blob', 'It reads the file from start to end in small pieces and notes where each block of 1,000 rows begins.'], ['worker', 'db', 'It saves 1,000 chunk rows and the total in one transaction. Then it adds one note per chunk to the queue.']] },
      { n: 'Import one chunk', steps: [['q', 'worker', 'A worker takes "chunk 17 of import 42".'], ['worker', 'blob', 'It reads only the bytes of this chunk.'], ['worker', 'db', 'It checks each row. Good rows are added or updated, bad ones go to the errors, and the chunk is marked done. All of this is one transaction.'], ['worker', 'mail', 'The worker that finished the last chunk writes the file with the errors and sends the email.']] },
      { n: 'A worker dies in the middle', steps: [['worker', 'db', 'The worker has sent 600 rows of chunk 17 when its machine stops. There was no commit, so the database undoes them.'], ['q', 'worker', 'Nobody confirmed the note, so after 60 seconds the queue shows it again and another worker takes it.'], ['worker', 'db', 'The new worker does chunk 17 from its first row. The other 999 chunks are not touched.']] },
      { n: 'Ask for an export', steps: [['user', 'api', 'The user asks for all customers in Portugal.'], ['api', 'q', 'The API creates job 77 and adds a note.'], ['q', 'worker', 'A worker takes it.'], ['worker', 'db', 'It reads 5,000 customers at a time, always continuing after the last id it saw.'], ['worker', 'blob', 'It writes them to a file in storage piece by piece, so memory stays small.'], ['worker', 'mail', 'The user gets an email with a link to the page where the file can be downloaded.']] }
    ]
  },
  deep: [
    { t: 'One chunk, one transaction', h: `<p>The queue promises to deliver each note <b>at least once</b>. So sometimes it delivers twice: a worker is slow, the note comes back, and a second worker takes it. You cannot prevent this. You can make it harmless.</p><p>The trick is to save the rows and the sentence "chunk 17 is done" in the same [[transactions|transaction]]. Either both are stored or neither is. There is no moment when the rows are in and the chunk still looks open.</p><p>The first line, <code>FOR UPDATE</code>, locks the chunk row. If two workers have the same chunk, the second waits there. When the first has finished, the second reads <code>done</code> and stops.</p><p>The last update raises the counter by one and reads the total. Exactly one worker sees that both numbers are equal, and that worker finishes the import. The update comes last because all chunks of an import share this row, so the lock on it should be held only for a moment.</p><p>This works so well because jobs and customers are in the same database. If the rows went to another system, you would need a key for each row there. See [[delivery-semantics]].</p>`, code: `BEGIN;
SELECT status FROM import_chunks
 WHERE import_id = 42 AND chunk_no = 17 FOR UPDATE;   -- stop here if it is 'done'

INSERT INTO customers (account_id, external_id, name, email, import_id, import_row)
VALUES (9, 'C-1', 'Ana', 'ana@example.com', 42, 17001),
       (9, 'C-2', 'Rui', 'rui@example.com', 42, 17002)   -- ... up to 1,000 rows
ON CONFLICT (account_id, external_id) DO UPDATE
   SET name = EXCLUDED.name, email = EXCLUDED.email,
       import_id = EXCLUDED.import_id, import_row = EXCLUDED.import_row
 WHERE (customers.import_id, customers.import_row)
    <= (EXCLUDED.import_id, EXCLUDED.import_row);        -- a later row wins

UPDATE import_chunks SET status = 'done' WHERE import_id = 42 AND chunk_no = 17;
UPDATE imports SET chunks_done = chunks_done + 1
 WHERE id = 42 RETURNING chunks_done, chunks_total;      -- equal? then finish
COMMIT;` },
    { t: 'Cutting a CSV file is harder than it looks', h: `<p>A beginner splits the text at every line break. Then a file arrives with this row:</p><p><code>C-7,"Silva, Ana","12 Main Street<br>Flat 3"</code></p><p>There is a comma and a line break <em>inside</em> quotes, and both are allowed in CSV. Splitting at line breaks cuts this customer in half and breaks all rows after it. So the splitter must follow the quotes. Use a tested CSV library, and let it tell you the byte position after each row.</p><p>You also cannot jump to the middle of the file and look for the next line break, because you do not know whether you are inside quotes. One worker has to read the file once from the beginning. This is fast, because it only looks at the bytes and does not touch the database: 200 MB takes a few seconds.</p><p>Other surprises from real files:</p><ul><li>Semicolons instead of commas, because Excel uses them in many countries.</li><li>Three invisible bytes at the start, called a byte order mark. The first column name then looks correct but does not match.</li><li>Excel removed the zeros from <code>00412</code>, so the key is now <code>412</code>.</li></ul><p>Check the column names and the first 100 rows before you start. A user who hears about a wrong separator after 3 seconds is happy. After 8 minutes they are not.</p>` },
    { t: 'The same customer twice in one file', h: `<p>Row 10 says that C-5 lives in Porto. Row 5,000 says that C-5 lives in Lisbon. People expect the later row to win, as if the file were read from top to bottom.</p><p>But our chunks run at the same time. Chunk 5 may finish before chunk 1, and then the older row wins. The result changes from run to run, which is the worst kind of bug.</p><p>So each customer row remembers which import and which line changed it last. The update has a condition: only if my line is later than the one that is stored. Now the order of the chunks does not matter. It also protects you if a chunk of an old import is repeated after a newer import has finished.</p><p>There are two more traps in the same place:</p><ul><li><b>Twice in one chunk.</b> PostgreSQL refuses an <code>ON CONFLICT DO UPDATE</code> that would touch the same row two times in one statement, and the whole batch fails. Remove duplicates inside the chunk first and keep the last one.</li><li><b>[[concurrency-control|Deadlock]].</b> Chunk 1 locks C-5 and wants C-8. Chunk 2 has C-8 and wants C-5. Both wait, and the database stops one of them. Sort each batch by key, so everyone takes locks in the same order.</li></ul>` },
    { t: 'Exports: the same idea in the other direction', h: `<p>An export has its own three traps.</p><p><b>Memory.</b> <code>SELECT * FROM customers</code> with 5 million rows can fill the memory of the program. Read in pages and write each page to storage at once.</p><p><b>Slow pages.</b> Many people write <code>LIMIT 5000 OFFSET 4000000</code>. The database must then find 4 million rows and throw them away, again for every page. Instead, remember the last id and continue after it: <code>WHERE id &gt; 4001234 ORDER BY id LIMIT 5000</code>. With an [[indexing|index]], page 800 is as quick as page 1. Rows that change during the export may appear in their new or their old form. If the report must show one exact moment, read it in a single long transaction on a replica.</p><p><b>Formulas.</b> A customer gives herself the name <code>=HYPERLINK("http://bad.example")</code>. Your colleague opens the export in Excel, and Excel runs it as a formula. This is called CSV injection. For cells from users that begin with <code>=</code>, <code>+</code>, <code>-</code> or <code>@</code>, put a single quote in front.</p><p>Finally, protect the download. Make the link short-lived, and check the login before you create it. An export often contains everything a thief would want in one file.</p>`, code: `import csv
PAGE = 5000

def safe(cell):
    s = "" if cell is None else str(cell)
    return "'" + s if s[:1] in ("=", "+", "-", "@", "\\t", "\\r") else s

def export_customers(conn, account_id, out):      # out: a file that streams to storage
    w = csv.writer(out)
    w.writerow(["external_id", "name", "email"])
    last_id = 0
    while True:
        rows = conn.execute(
            """SELECT id, external_id, name, email FROM customers
               WHERE account_id = %s AND id > %s ORDER BY id LIMIT %s""",
            (account_id, last_id, PAGE)).fetchall()
        if not rows:
            return
        for r in rows:
            w.writerow([safe(c) for c in r[1:]])
        last_id = rows[-1][0]                     # continue after this one` },
    { t: 'Being a good neighbour', h: `<p>Without limits, an import is the most aggressive user you have. It sends as many writes as the database can take, and the normal pages pay for it.</p><p>Three simple brakes:</p><ul><li><b>A fixed number of workers.</b> Four workers, with one database connection each, can never use more than four connections. This is the strongest protection and it costs nothing. Do not let the number of workers grow with the queue without a maximum.</li><li><b>A limit for each account.</b> At most 2 chunks of one account run at the same time. When a worker gets a chunk of an account that is at its limit, it puts the note back with a delay of a few seconds. Now a small file of another customer gets its turn, even behind ten large files.</li><li><b>Slow down when it hurts.</b> Before each chunk, the worker checks how far the read [[replication|replica]] is behind, or how long the last batch took. If the number is bad, it waits. An import that takes 4 minutes instead of 2 disturbs nobody.</li></ul><p>Watch the <b>age of the oldest waiting note</b>, not the number of notes. 5,000 notes that are done in a minute are fine. 3 notes that have waited for an hour are a problem.</p>` }
  ],
  decisions: [
    { q: `What do we do with bad rows?`, options: [{ n: 'Import the good, report the bad', good: 'One typing error does not block 49,999 good rows.', bad: 'The user has to handle a half-finished state.' }, { n: 'All or nothing', good: 'Easy to understand. Nothing changes unless all is right.', bad: 'One bad row stops everything. Needs a check of the complete file first.' }], pick: 0, why: `For customer lists, most good data now is better than perfect data later. The file with the errors can be repaired and uploaded again, because a repeated row does no harm.`, flip: `For journal entries or salaries, where rows must add up, choose all or nothing. Load the rows into a separate table, check them all, then copy them over in one step.` },
    { q: `How does the file reach us?`, options: [{ n: 'Through our web server', good: 'One request. Simple to write.', bad: 'A slow connection keeps a server busy for minutes.' }, { n: 'Straight to storage, with a signed link', good: 'Our servers carry none of the bytes.', bad: 'Two more steps, and some uploads are never finished.' }], pick: 1, why: `200 MB over a home connection can take several minutes. A release during that time would break it.`, flip: `With files below about 5 MB, take the simple way.` },
    { q: `One long job or many small ones?`, options: [{ n: 'One job per file', good: 'Easy. Rows are handled in order.', bad: 'A crash costs the whole run. One worker only.' }, { n: 'Chunks of 1,000 rows', good: 'A crash costs one second. Many workers share the file.', bad: 'Needs a table of chunks and care with the order.' }], pick: 1, why: `The largest file takes 8 minutes on one worker, and we want to be able to release at any time.`, flip: `If files never have more than about 50,000 rows, one job that runs for 25 seconds is fine, and you save a lot of code.` },
    { q: `How does the user see the progress?`, options: [{ n: 'Ask every 2 seconds', good: 'One simple request that works everywhere.', bad: 'Many small requests, and up to 2 seconds late.' }, { n: 'A live connection', good: 'Updates at once.', bad: 'Open connections to manage, for a progress bar.' }], pick: 0, why: `A few hundred people watching means about a hundred tiny reads a second.`, flip: `If the product already has live connections for other features, use them. See [[realtime]].` }
  ],
  failures: [
    { if: `The user clicks "start" twice.`, then: `The API runs <code>UPDATE imports SET status = 'queued' WHERE id = 42 AND status = 'waiting'</code>. Only the first click changes a row. The second changes none and gets the same answer.` },
    { if: `The API saves "queued" and crashes before it adds the note to the queue.`, then: `The job would wait for ever. The sweeper finds jobs that have been queued for over a few minutes without any chunk, and adds the note again. Adding it once too often is harmless. The formal name of this problem is a [[outbox|dual write]].` },
    { if: `One chunk crashes the worker every time.`, then: `After 5 tries, the queue moves the note to a separate place called a dead letter queue. The import is marked "failed, 999 of 1,000 blocks done", and an alert goes to the team. Without the limit, this chunk would come back for ever.` },
    { if: `A release restarts all workers in the middle of a big import.`, then: `On the stop signal, a worker finishes its current chunk, which takes about half a second, and takes no new one. The new version continues with the next chunk. Nobody sees a difference.` },
    { if: `The database is slow, and each chunk now takes 90 seconds.`, then: `The queue thinks the worker is dead after 60 seconds and gives the chunk to another one. The lock on the chunk row makes the second one wait, so the data stays right, but more workers now push a slow database. Let workers extend the time while they are alive, and slow down when batches take long.` }
  ],
  mistakes: [
    { m: `Making the web request timeout longer.`, fix: `It moves the problem to a slightly bigger file. Answer at once with a job id, and work in the background.` },
    { m: `Reading the whole file into memory.`, fix: `It works with your test file. Then ten users upload 200 MB each. Read it as a stream, piece by piece.` },
    { m: `One insert and one commit for each row.`, fix: `Send 500 to 1,000 rows per statement. It is often the biggest gain for the least work.` },
    { m: `Trusting that a job runs only once.`, fix: `Queues deliver twice now and then. Make the second run harmless with a unique key and a "done" mark in the same transaction.` },
    { m: `An error message like "Import failed".`, fix: `Say which row, which column and what to do. Good error files save your support team more time than fast code does.` },
    { m: `Splitting the file at each line break.`, fix: `Line breaks inside quotes are legal. Use a real CSV parser.` }
  ],
  lld: {
    zoom: `We open the <b>Workers</b> box, and inside it the code that imports one chunk. This is where every promise of the page is kept or broken: a chunk that runs twice must change nothing, a crash must leave nothing half-written, and the same customer twice must end with the later row. The splitter, the export and the sweeper are simpler jobs around it. File storage, the queue and the email service stay outside behind small interfaces. The database is used directly, because the transaction is the design.`,
    flow: [
      `The queue consumer receives the note "chunk 17 of import 42" and turns it into a <code>ChunkTask</code> with the byte range and the first row number. It calls <code>ChunkWorker.handle(task)</code>.`,
      `<code>handle</code> first asks <code>ImportStore.isStopped</code>. A cancelled or failed import means: confirm the note and do nothing.`,
      `<code>ChunkSource.rows(task)</code> reads only bytes 3,400,120 to 3,601,377 of the file and parses them with a real CSV library, giving 1,000 lists of cells.`,
      `For each row, <code>RowValidator.problem</code> returns a reason such as "the email has no @", which becomes a <code>RowError</code>, or nothing, and then <code>toRow</code> builds a <code>CustomerRow</code>. A map by <code>externalId</code> keeps only the last row for each customer in this chunk.`,
      `The good rows are sorted by <code>externalId</code>, so every chunk locks customers in the same order. Then <code>ImportStore.applyChunk</code> runs the single transaction from the deep dive: lock the chunk row, upsert, save errors, mark done, add 1 to the counter.`,
      `It returns <code>ALREADY_DONE</code> (a repeat: nothing written), <code>DONE</code>, or <code>LAST_CHUNK</code>. Only the worker that gets <code>LAST_CHUNK</code> calls <code>ImportFinisher.finish</code>, which writes the error file and sends the email. Then the note is confirmed.`
    ],
    classes: [
      { n: 'ChunkWorker', kind: 'class', role: `Turns one chunk note into one transaction. It holds the order of steps and the rules "skip if stopped" and "later row wins inside the chunk".`, has: ['ChunkSource source', 'RowValidator validator', 'ImportStore store', 'ImportFinisher finisher'], does: ['boolean handle(ChunkTask task)  // true: the note may be deleted'] },
      { n: 'ChunkTask', kind: 'record', role: `What the note in the queue says. Immutable, and enough to redo the chunk from scratch on any worker.`, has: ['long importId', 'long accountId', 'int chunkNo', 'int firstRow', 'long startByte, endByte', 'String fileKey'] },
      { n: 'ChunkSource', kind: 'interface', role: `Reads one byte range of the uploaded file from object storage and parses it as CSV. The fake in tests returns lists of cells directly.`, does: ['List<List<String>> rows(ChunkTask task)'] },
      { n: 'RowValidator', kind: 'class', role: `Checks one row and explains the problem in words a user can act on. Turns a good row into a <code>CustomerRow</code>.`, does: ['Optional<String> problem(List<String> cells)', 'CustomerRow toRow(long importId, int rowNo, List<String> cells)'] },
      { n: 'CustomerRow', kind: 'record', role: `One valid customer, with the import and row number that decide which version wins.`, has: ['String externalId', 'String name', 'String email', 'long importId', 'int rowNo'] },
      { n: 'RowError', kind: 'record', role: `One rejected row for the error file: where it was, what is wrong, and the original text so the user can fix it.`, has: ['int rowNo', 'String reason', 'String raw'] },
      { n: 'ImportStore', kind: 'interface', role: `Everything that must happen inside one database transaction for a chunk, behind one method. Also answers "is this import stopped?".`, has: ['enum Outcome { ALREADY_DONE, DONE, LAST_CHUNK }'], does: ['boolean isStopped(long importId)', 'Outcome applyChunk(ChunkTask t, List<CustomerRow> rows, List<RowError> errors)'] },
      { n: 'JdbcImportStore', kind: 'class', is: 'ImportStore', role: `The PostgreSQL version. Uses plain JDBC so that the transaction, the lock and the batch are visible and under our control.`, has: ['DataSource ds'], does: ['Outcome applyChunk(ChunkTask t, List<CustomerRow> rows, List<RowError> errors)'] },
      { n: 'ImportFinisher', kind: 'interface', role: `After the last chunk: write the error CSV to storage, set the status to done, send the email. Safe to call twice.`, does: ['void finish(long importId)'] }
    ],
    patterns: [
      { p: 'Unit of Work (one transaction per chunk)', where: 'JdbcImportStore.applyChunk', why: `The whole design depends on "rows and done-mark together or not at all". Putting the entire transaction behind one method means no caller can commit half of it by mistake.` },
      { p: 'Idempotent consumer', where: 'The <code>FOR UPDATE</code> check and <code>ALREADY_DONE</code>', why: `The queue delivers at least once. A second delivery of chunk 17 finds the chunk done and writes nothing. See [[idempotency]].` },
      { p: 'Repository', where: 'ImportStore', why: `The worker reads like the rules on the page. A fake store lets tests check "cancelled means no write" without a database.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructor of ChunkWorker', why: `The CSV source, the store and the finisher are passed in. A test can make <code>finish</code> throw and prove that the chunk data is still committed.` }
    ],
    code: { lang: 'Java 21', src: `public final class ChunkWorker {
  private final ChunkSource source; private final RowValidator validator;
  private final ImportStore store;   private final ImportFinisher finisher;
  // constructor sets the four fields

  public boolean handle(ChunkTask task) {
    if (store.isStopped(task.importId())) return true;          // cancelled: drop the note
    List<List<String>> raw = source.rows(task);                 // only this chunk's bytes
    Map<String, CustomerRow> lastById = new LinkedHashMap<>();
    List<RowError> errors = new ArrayList<>();
    for (int i = 0; i < raw.size(); i++) {
      int rowNo = task.firstRow() + i;
      List<String> cells = raw.get(i);
      Optional<String> problem = validator.problem(cells);
      if (problem.isPresent()) {
        errors.add(new RowError(rowNo, problem.get(), String.join(",", cells)));
      } else {
        CustomerRow row = validator.toRow(task.importId(), rowNo, cells);
        lastById.put(row.externalId(), row);                    // same key twice: the later row stays
      }
    }
    List<CustomerRow> rows = new ArrayList<>(lastById.values());
    rows.sort(Comparator.comparing(CustomerRow::externalId));   // same lock order everywhere: no deadlock
    ImportStore.Outcome outcome = store.applyChunk(task, rows, errors);
    if (outcome == ImportStore.Outcome.LAST_CHUNK)
      finisher.finish(task.importId());   // if this throws, the sweeper sees done = total and retries it
    return true;
  }
}

public final class JdbcImportStore implements ImportStore {
  private static final String UPSERT = """
      INSERT INTO customers (account_id, external_id, name, email, import_id, import_row)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (account_id, external_id) DO UPDATE
         SET name = EXCLUDED.name, email = EXCLUDED.email,
             import_id = EXCLUDED.import_id, import_row = EXCLUDED.import_row
       WHERE (customers.import_id, customers.import_row) <= (EXCLUDED.import_id, EXCLUDED.import_row)""";
  private final DataSource ds;
  public JdbcImportStore(DataSource ds) { this.ds = ds; }

  @Override public Outcome applyChunk(ChunkTask t, List<CustomerRow> rows, List<RowError> errors) {
    try (Connection c = ds.getConnection()) {
      c.setAutoCommit(false);                                   // one transaction from here
      try {
        if (alreadyDone(c, t)) { c.rollback(); return Outcome.ALREADY_DONE; }
        try (PreparedStatement ps = c.prepareStatement(UPSERT)) {
          for (CustomerRow r : rows) {
            ps.setLong(1, t.accountId()); ps.setString(2, r.externalId());
            ps.setString(3, r.name());    ps.setString(4, r.email());
            ps.setLong(5, r.importId());  ps.setInt(6, r.rowNo());
            ps.addBatch();
          }
          ps.executeBatch();                                    // 1,000 rows, few round trips
        }
        try (PreparedStatement ps = c.prepareStatement(
            "INSERT INTO import_errors (import_id, row_no, reason, raw) VALUES (?, ?, ?, ?)")) {
          for (RowError e : errors) {
            ps.setLong(1, t.importId()); ps.setInt(2, e.rowNo());
            ps.setString(3, e.reason()); ps.setString(4, e.raw());
            ps.addBatch();
          }
          ps.executeBatch();
        }
        try (PreparedStatement ps = c.prepareStatement(
            "UPDATE import_chunks SET status = 'done' WHERE import_id = ? AND chunk_no = ?")) {
          ps.setLong(1, t.importId()); ps.setInt(2, t.chunkNo());
          ps.executeUpdate();
        }
        boolean last;
        try (PreparedStatement ps = c.prepareStatement(          // last, so this shared row is locked briefly
            "UPDATE imports SET chunks_done = chunks_done + 1 WHERE id = ? RETURNING chunks_done, chunks_total")) {
          ps.setLong(1, t.importId());
          try (ResultSet rs = ps.executeQuery()) { rs.next(); last = rs.getInt(1) == rs.getInt(2); }
        }
        c.commit();                                             // rows, errors and "done" appear together
        return last ? Outcome.LAST_CHUNK : Outcome.DONE;
      } catch (SQLException | RuntimeException e) {
        c.rollback();                                           // nothing of this chunk stays
        throw e;
      }
    } catch (SQLException e) {
      throw new IllegalStateException("chunk " + t.chunkNo() + " failed; the note will come back", e);
    }
  }

  private static boolean alreadyDone(Connection c, ChunkTask t) throws SQLException {
    try (PreparedStatement ps = c.prepareStatement(
        "SELECT status FROM import_chunks WHERE import_id = ? AND chunk_no = ? FOR UPDATE")) {
      ps.setLong(1, t.importId()); ps.setInt(2, t.chunkNo());   // a second worker waits here
      try (ResultSet rs = ps.executeQuery()) { return rs.next() && "done".equals(rs.getString(1)); }
    }
  }
}` },
    conc: `<p>Inside one worker process, each thread handles one chunk with its own connection and its own lists, so the Java code shares nothing that changes. All the hard concurrency is <b>between workers on different machines</b>, and it is left to PostgreSQL on purpose:</p><ul><li>Two workers with the same chunk: the <code>FOR UPDATE</code> lock makes the second wait, then it sees <code>done</code> and writes nothing.</li><li>Two chunks with the same customer: the unique key plus the <code>WHERE</code> on import and row number make the later row win, whatever order they commit in.</li><li>Deadlocks: every batch is sorted by <code>externalId</code>, so locks are always taken in the same order.</li><li>The shared <code>imports</code> row: updated last, so its lock is held for microseconds.</li></ul><p>The queue's visibility timeout is the remaining risk: a chunk slower than 60 seconds is handed out again. A background thread should extend the timeout while <code>handle</code> is still running.</p>`,
    extend: `<p>Each class has one reason to change ([[solid]]: Single Responsibility). A new file format, such as Excel, is a new <code>ChunkSource</code>. A new business rule for customers changes <code>RowValidator</code> only. For the salary twist, "all or nothing", a <code>StagingImportStore</code> writes into a staging table, and a different finisher checks the whole file and copies it in one transaction; the worker does not change. For the CRM twist, <code>applyChunk</code> also inserts outbox rows in the same transaction.</p><p>What we did not abstract: the SQL. It is written out in full, not built by an ORM, because the lock, the conflict rule and the order of statements <em>are</em> the correctness argument. Hiding them would hide the design.</p>`,
    test: `<p>Unit tests for <code>ChunkWorker</code> with a fake source and a recording store: a stopped import calls nothing; a bad email produces one <code>RowError</code> with the right row number; two rows for C-5 send only the later one; rows reach the store sorted; <code>finish</code> is called only for <code>LAST_CHUNK</code>.</p><p>The important tests are integration tests against a real PostgreSQL in a container. Run the same chunk twice: the second returns <code>ALREADY_DONE</code> and the table is unchanged. Run chunks 1 and 2 with the same customer in reverse order: the later row wins. Make the error insert fail: no customer row from that chunk exists. Run all 1,000 chunks of a test file on 8 threads in random order, three times, and compare the table each time.</p>`
  },
  twists: [
    { q: `Now the files hold salary payments, and either every row goes in or none does.`, a: `Go back to Ask. The pick "import the good, report the bad" flips to "all or nothing", the case that decision's flip named. Chunks of 1,000 rows and several workers stay, because the file is still large, but they now write into a separate staging table, not into the real one. When every chunk is done, a check runs over the whole file: no bad row, totals add up, no person paid twice. Only then does one transaction copy all rows into the real table. A single bad row now means the user fixes the file and starts again, and a half-finished state can no longer exist. The upload, the queue, the sweeper and the progress bar do not change.` },
    { q: `Now 1,000 customers each upload a file of 1 million rows on the first day of every month.`, a: `Go back to Size. The daily total jumps from 10 million rows to about 1 billion, mostly in a few hours. Four workers at 2,000 rows a second each would need about 35 hours. More workers alone will not help, because the shared customer database is the real limit, and normal pages must stay fast. So the customers table is [[sharding|sharded]] by account, and each shard gets its own small group of workers. The queue becomes fair per account: each customer gets a few chunks at a time, so the first big file cannot hold everyone else back. The page must now show "queued, about 40 minutes" honestly. Chunks, one transaction per chunk, and insert-or-update stay exactly as they are.` },
    { q: `Now every imported customer must also be created in a partner's CRM, whose API accepts at most 20 requests a second.`, a: `Go back to Contract. At 20 a second, 1 million rows need about 14 hours, so the 10 minute promise can only cover our own database. The import splits into two stages with two progress bars. Stage one stays as it is. In the same transaction as each chunk, the worker writes one "send to CRM" row per customer, an [[outbox]], so no row is ever lost or sent without being saved. A separate sender reads the outbox at 20 a second, with the external_id as an [[idempotency]] key so the partner can ignore a repeat. When the partner is down, the sender waits and the outbox grows. Errors from the partner go into the same error file.` }
  ],
  pitch: `An import of a million rows takes minutes, so it cannot live in a web request. The browser uploads the file straight to storage with a signed link, and the API only creates a job row and answers with an id. A worker reads the file once and cuts it into chunks of 1,000 rows. Other workers import the chunks side by side. Each chunk is one transaction: the rows, the errors and the mark "done" are saved together. Rows are added or updated by the customer's own id, so a repeated chunk does no harm. A crash costs about a second of work. Bad rows do not stop the good ones, and the user gets a file with reasons. I keep a fixed number of workers and a limit per account, so imports never slow the product down. Four workers finish the largest file in about two minutes. Exports use the same pattern in reverse.`,
  asks: [
    { q: `Why not use the fast bulk load of the database, such as COPY?`, a: `COPY is much faster, but it cannot update existing rows, and one bad row stops all of it. If speed became a problem, I would COPY each chunk into a temporary table first and then run one insert-or-update from there.` },
    { q: `What if the rows have no natural id?`, a: `Then I ask the product owner to choose one, such as the email. If there is really none, I use the import id and the row number as a key. That makes a repeated chunk harmless, but uploading the same file again still creates new customers. I would warn the user when the file has the same checksum as an earlier one.` },
    { q: `How does cancel work?`, a: `It sets the status to cancelled. Each worker checks the status before it starts a chunk, so the import stops within a second or so. Rows that are already in stay in, and the page says so clearly.` },
    { q: `How would you undo an import?`, a: `That is a real feature and not a button. I would save the old version of each changed row, with the import id. Undo is only safe while nobody has edited those customers since then. I would ask how often it is needed before I build it.` },
    { q: `Why a queue and not just a table with jobs?`, a: `A table can do it. PostgreSQL has FOR UPDATE SKIP LOCKED, which lets many workers take different rows. For a small team I might choose that and save one system. I use a queue when we already run one, or when there are thousands of jobs a second.` },
    { q: `How do you test this?`, a: `I run the same file three times and compare the table: it must be equal each time. Then I kill workers at random during an import and compare again. And I keep a folder of ugly real files: quotes, semicolons, empty lines, strange characters.` }
  ],
  quiz: [
    { q: `A worker dies after sending 600 of the 1,000 rows in a chunk. What is in the database?`, o: ['600 rows', 'None of these 1,000 rows', '1,000 rows', 'It depends on the queue'], a: 1, why: `The chunk is one transaction, and there was no commit. The database undoes everything, and the chunk is done again later.` },
    { q: `What makes it safe to import the same file twice?`, o: ['The queue removes duplicates', 'The file name is checked', 'The chunks are small', 'Rows are added or updated by a unique key'], a: 3, why: `With a unique key, the second run finds each row and writes the same values again.` },
    { q: `Why does the upload go straight to storage?`, o: ['A long upload would keep our web server busy and break during a release', 'Storage can read CSV files', 'It is the only way to upload over 10 MB', 'It makes the import itself faster'], a: 0, why: `The number of seconds is the problem, more than the number of bytes. Storage services are built to accept slow, large uploads.` },
    { q: `Why is page 800 of an export slow with OFFSET?`, o: ['Because the file is larger', 'Because of the network', 'The database must walk over all earlier rows each time', 'OFFSET locks the table'], a: 2, why: `OFFSET finds and throws away the rows before it. Continuing after the last id jumps to the right place in the index.` },
    { q: `50,000 notes are waiting. You want to go from 4 to 200 workers. What is the main danger?`, o: ['The queue becomes empty', 'The database gets too many writes, and the normal pages become slow', 'The notes arrive in a different order', 'The files are read twice'], a: 1, why: `Workers are cheap to add and the database is not. The number of workers is also the brake.` }
  ],
  recap: [`If work can take longer than a few seconds, give a ticket and do it in the background.`, `Keep the progress in the database, so that no program is too important to die.`, `Cut long work into small pieces. A crash then costs one piece.`, `Save the result and the mark "done" in one transaction.`, `Assume that every job runs twice, and make the second time boring.`, `The number of workers protects the database. Choose it, and do not let it float.`, `Errors are part of the product. Tell people which row and why.`],
  sources: [
    { t: 'PostgreSQL manual: Filling a database quickly', u: 'https://www.postgresql.org/docs/current/populate.html' },
    { t: 'Shopify: Importing data in bulk, a public API with the same pattern', u: 'https://shopify.dev/docs/api/usage/bulk-operations/imports' },
    { t: 'Amazon SQS: Visibility timeout, why a job can arrive twice', u: 'https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html' },
    { t: 'AWS Builders\' Library: Making retries safe with idempotent APIs', u: 'https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/' },
    { t: 'OWASP: CSV injection', u: 'https://owasp.org/www-community/attacks/CSV_Injection' }
  ]
});
