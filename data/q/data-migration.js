SD.q({
  id: 'data-migration',
  story: `A library with two million books moves to a new building, and readers keep borrowing books during the move. You cannot close for a month. So you carry shelf after shelf while the old library stays open, and write down every book that comes back or changes in the meantime. Then you bring those over too, count everything against the catalogue, and on one Sunday you change the sign on the door. You keep the old building for a few weeks, in case something is missing.`,
  core: `Copying is simple. Three things make it hard. The data is so large that <b>the network may need months</b>. It <b>keeps changing while you copy it</b>. And at the end somebody will ask "are you sure that everything is there?", and you need <b>proof, not a feeling</b>.`,
  clarify: [
    { q: `How much data, and how many files?`, a: `2 PB in about 400 million files, plus a 20 TB database.`, why: `Two separate numbers. Bytes decide the time on the network. The number of files decides the time for listing, checking and small requests. Many small files can be slower than few large ones.` },
    { q: `How fast is the connection, and how much of it may we use?`, a: `10 Gbit/s, of which 70% is for us.`, why: `The first calculation of the whole project. If the answer is months, we must ship devices. If it is weeks, the network is easier.` },
    { q: `Does the data change during the move?`, a: `Yes, about 0.5% per day. The applications stay online.`, why: `A single copy is outdated before it ends. We need a first full copy and then repeated small ones, or a live stream of changes.` },
    { q: `How long may the systems stand still at the end?`, a: `Up to one hour for each application, at night.`, why: `This hour must hold the last copy, the checks and the switch. It decides how far behind the copy may be when the hour begins.` },
    { q: `How sure must we be that nothing is lost?`, a: `We must show for each file that source and target are the same.`, why: `So we keep a list with one row per file and its checksum. This list is the heart of the system.` },
    { q: `What if something is wrong after the switch?`, a: `We must be able to go back within a day.`, why: `The old system must stay alive, and changes made on the new side must flow back. If you plan this only after the problem, it is too late.` },
    { q: `Are there rules about where the data may be and who may see it?`, a: `Yes. It must stay in the same country and must be encrypted on the way.`, why: `It limits the target region and the choice of shipping service, and decides who holds the keys. See [[encryption]].` }
  ],
  fr: [`Copy all files and the database to the cloud while they are in use.`, `Pause, continue and limit the speed at any time.`, `Carry over changes, including deleted and renamed files.`, `Prove that source and target are equal, with a report per file.`, `Switch one application at a time, and go back if needed.`],
  out: [`Changing the applications to use object storage in place of a file system`, `Changing the structure of the database (see [[q:zero-downtime-migration|changing a live database]])`, `Cleaning up old data, although it is the cheapest way to move faster and should be discussed first`, `A permanent copy between two sites`],
  nfr: [
    { k: 'Completeness', v: '100% of files checked by checksum', why: 'One missing contract can cost more than the whole project. "99.99% copied" means 40,000 files are lost.' },
    { k: 'Duration', v: 'First full copy within 30 days', why: 'The contract for the old data centre ends on a fixed date.' },
    { k: 'Standstill', v: 'Under 1 hour per application', why: 'The business accepts one planned hour at night, and nothing more.' },
    { k: 'Effect on users', v: 'Old systems less than 10% slower', why: 'The copy reads from disks that customers use at the same time. If they notice, the project will be stopped.' },
    { k: 'Restart', v: 'A crash repeats at most a few minutes of work', why: 'In a month of copying, something will break. This is certain, so it must be cheap.' }
  ],
  est: {
    inputs: [
      { k: 'tb', l: 'Data to move, in TB', v: 2000, min: 1, max: 100000 },
      { k: 'gbps', l: 'Connection in Gbit/s', v: 10, min: 0.05, max: 100 },
      { k: 'use', l: 'Share of the connection we may use, in %', v: 70, min: 5, max: 95 },
      { k: 'files', l: 'Number of files', v: 4e8, min: 1000, max: 1e10 },
      { k: 'chg', l: 'Data that changes per day, in %', v: 0.5, min: 0.01, max: 20 },
      { k: 'cap', l: 'Space on one shipped device, in TB', v: 200, min: 5, max: 500 }
    ],
    rows: [
      { l: 'Days for the first full copy over the network', f: v => v.tb * 8e12 / (v.gbps * 1e9 * v.use / 100) / 86400, u: 'days', n: 'Bytes times 8, divided by usable bits per second. Try 1 Gbit/s to see the problem.' },
      { l: 'Days with shipped devices', f: v => 14 + 2 * v.cap * 8e12 / 8e9 / 86400, u: 'days', n: 'Assumes 14 days for ordering and transport, 8 Gbit/s to fill and again to empty each device, and all devices at the same time.' },
      { l: 'Devices needed', f: v => Math.ceil(v.tb / v.cap), u: 'devices', n: 'Rounded up.' },
      { l: 'Average file size', f: v => v.tb * 1e12 / v.files, u: 'B', n: 'Under about 1 MB, the number of files is your limit and not the bytes.' },
      { l: 'Files to finish per second over the network', f: v => v.files / (v.tb * 8e12 / (v.gbps * 1e9 * v.use / 100)), n: 'To keep the line full, many files must travel at the same time.' },
      { l: 'Hours per day needed only for changes', f: v => v.tb * v.chg / 100 * 8e12 / (v.gbps * 1e9 * v.use / 100) / 3600, u: 'hours', n: 'If this is above 24, you never catch up, however long you wait.' }
    ],
    so: `At the default numbers, the network needs about 26 days and devices about 19. <b>Both meet the 30 days, so take the network</b>: it is simpler and you can start today. The daily changes need only about 3 hours, so we catch up easily. Now set the connection to 1 Gbit/s. The full copy takes 265 days, and the changes of one day need 32 hours. No amount of patience helps then. You need devices, and also a faster line for the changes.`
  },
  api: [
    { sig: `POST /v1/migrations\n{ "source": "nfs://files-01/contracts", "target": "s3://acme-contracts",\n  "limit": { "workdays": "3Gbps", "nights": "7Gbps" } }\n-> 201 { "migrationId": "m12" }`, d: `Describes one part of the move, for example one department. Many small migrations are easier to control than a giant one.` },
    { sig: `POST /v1/migrations/m12/claim\n{ "agent": "agent-4" }\n-> 200 { "batchId": "b881", "files": [...], "leaseSeconds": 600 }`, d: `An agent takes work. If it does not report within 10 minutes, the batch goes back and another agent gets it. The agent calls us, so no port must be opened in the old data centre.` },
    { sig: `POST /v1/batches/b881/result\n{ "files": [{ "path": "/2019/a.pdf", "size": 48211, "sha256": "9f2c...", "status": "COPIED" }, ...] }\n-> 204`, d: `Reports each file. Sending the same report twice changes nothing ([[idempotency]]).` },
    { sig: `GET /v1/migrations/m12\n-> 200 { "files": 41000000, "copied": 40990000, "verified": 40100000,\n         "failed": 212, "behindSeconds": 340 }`, d: `The page that everybody looks at. <code>failed</code> must reach zero, and <code>behindSeconds</code> must be small before the switch.` },
    { sig: `POST /v1/migrations/m12/cutover\n{ "step": "FREEZE" }   then   VERIFY   then   SWITCH   (or ROLLBACK)\n-> 200 { "state": "FROZEN" }`, d: `Moves through the final steps. The service refuses <code>SWITCH</code> with <code>409</code> as long as one file is not verified.` }
  ],
  data: [
    { t: 'manifest', store: 'PostgreSQL, split by migration', cols: [['migration_id, path', 'composite primary key'], ['size, modified_at', 'bigint, timestamp', 'As seen when it was read'], ['sha256', 'char(64), null', 'Calculated at the source while copying'], ['status', 'varchar', 'FOUND, COPIED, VERIFIED, FAILED or DELETED'], ['target_version', 'text, null', 'Which object version was checked']], why: `One row per file is the proof. 400 million rows of about 300 bytes are 120 GB, which is normal for a database.` },
    { t: 'batches', store: 'PostgreSQL', cols: [['batch_id', 'bigint, primary key'], ['migration_id', 'bigint'], ['status', 'varchar'], ['lease_until', 'timestamp', 'After this time, another agent may take it'], ['attempts', 'int']], why: `Up to 1,000 files or 10 GB each. Small enough to repeat, large enough that we do not spend our time on bookkeeping.` },
    { t: 'change_positions', store: 'PostgreSQL in the new database', cols: [['source_table', 'text, primary key'], ['log_position', 'text', 'How far we have read the log of the old database']], why: `Saved in the same transaction as the changes themselves. After a crash, we continue at exactly the right place.` },
    { t: 'target objects', store: 'Object storage with versioning on', cols: [['key', 'string', 'Made from the path'], ['checksum', 'SHA-256, calculated and stored by the storage service']], why: `Versioning means that a wrong copy never destroys a good one.` }
  ],
  evolve: [
    { n: 'One machine and a copy command', how: `Run a tool such as <code>rsync</code> on one server for one folder. For a few terabytes this is the right answer, and you are done on Monday.`, breaks: `One machine reads one file after another. With 400 million files it would run for months. If it stops in the middle, it must look at everything again to find where it was.` },
    { n: 'A list of files and many agents', how: `First walk through all folders and write each file into a table, the <b>manifest</b>. Then 20 agents take batches from it, copy them in parallel and record the result with a checksum.`, breaks: `The first copy takes 26 days. In that time, up to 13% of the data has changed. The copy is complete and already wrong.` },
    { n: 'Repeat for the changes', how: `After the full copy, copy only what is new or different, again and again. Each round is shorter. For the database, read its log of changes and apply them on the other side all the time (<b>change data capture</b>).`, breaks: `The copy now follows the original with a small delay. But the delay is never zero, and nobody dares to say "now".` },
    { n: 'Switch in small, reversible steps', how: `Move one application at a time. Stop writing, wait until the last change has arrived, compare, switch, and keep the old side ready. If the bytes do not fit through the network, send the first full copy on devices and only the changes over the line.`, breaks: `This finishes the job. The rest is discipline: a rehearsal, a written plan for that night, and the courage to go back when a check fails.` }
  ],
  diagram: {
    nodes: [
      { id: 'src', l: 'Old file server', kind: 'blob', c: 0, r: 0.7, d: `400 million files that people use every day. We only read from it, at a limited speed.`, x: `The copy pauses. This is also a problem for the business, so the move has lower priority than the repair.` },
      { id: 'agent', l: 'Copy agents', kind: 'worker', c: 1.3, r: 0.7, d: `Small programs inside the old data centre. They take batches, read files, calculate checksums, encrypt and send. Add more until the line or the disks are full.`, x: `Its batch is given to another agent after 10 minutes. Files that were already copied are simply written again.` },
      { id: 'dev', l: 'Shipped device', kind: 'external', c: 2.7, r: 0, d: `A strong box with disks, used only when the network is too slow. You fill it here and the provider empties it in the cloud.`, x: `The box is lost or broken. The data is encrypted and the original is still here, so we lose about two weeks and no secrets.` },
      { id: 'dst', l: 'Cloud storage', kind: 'blob', c: 4, r: 0.7, d: `The new home. It calculates its own checksum when an object arrives and refuses an upload that does not match.`, x: `Uploads are repeated later, with growing pauses. The old system still works, so there is no hurry.` },
      { id: 'man', l: 'Manifest', kind: 'db', c: 1.3, r: 1.9, d: `One row per file: size, checksum and state. It answers "what is missing?" at any time.`, x: `The copy stops, because agents get no work. Restore it from the standby. It is worth protecting, because it is our proof.` },
      { id: 'ctl', l: 'Migration control', kind: 'service', c: 2.7, r: 1.9, d: `Gives out batches, changes the speed by time of day, counts errors and guards the steps of the switch.`, x: `Agents finish what they have and then wait. All state is in the database, so a new copy continues.` },
      { id: 'ver', l: 'Verifier', kind: 'worker', c: 4, r: 1.9, d: `Compares source and target, independent of the code that did the copy. Two programs rarely make the same mistake.`, x: `Copying continues, but nobody may switch until it has caught up.` },
      { id: 'sdb', l: 'Old database', kind: 'db', c: 0, r: 3.2, d: `20 TB, in use. It writes each change into its own log first, and we read that log.`, x: `Its standby takes over. Check that the log position still exists there, otherwise the copy must start again.` },
      { id: 'cdc', l: 'Change reader', kind: 'worker', c: 1.3, r: 3.2, d: `Reads the log of the old database in order and turns each change into a message. It puts very little load on the database.`, x: `It continues from its last position. Attention: the old database keeps its log until we have read it, so its disk can fill up.` },
      { id: 'q', l: 'Change stream', kind: 'queue', c: 2.7, r: 3.2, d: `Holds changes until the new database has applied them. Changes of the same row stay in order.`, x: `The reader waits. Nothing is lost, the delay grows.` },
      { id: 'ndb', l: 'New database', kind: 'db', c: 4, r: 3.2, d: `First filled with a full copy, then kept up to date from the stream.`, x: `Before the switch: fill it again. After the switch: its standby takes over, as with any database.` }
    ],
    edges: [['src', 'agent', 'read'], ['agent', 'dst', 'HTTPS'], ['agent', 'dev', 'or on disk'], ['dev', 'dst', 'by truck', 1], ['agent', 'ctl', 'get batch'], ['ctl', 'man', 'state'], ['ctl', 'ver', 'check these'], ['ver', 'dst', 'compare'], ['ver', 'ndb', 'compare'], ['sdb', 'cdc', 'log'], ['cdc', 'q', 'changes', 1], ['q', 'ndb', 'apply', 1]],
    flows: [
      { n: 'Copy one batch', steps: [['agent', 'ctl', 'An agent asks for work and gets a batch of 1,000 files for 10 minutes.'], ['src', 'agent', 'It reads each file and calculates the checksum while reading, so the file is read only once.'], ['agent', 'dst', 'It uploads the file with the checksum. The storage service calculates its own and refuses a wrong one.'], ['agent', 'ctl', 'The agent reports the path, size and checksum of each file.'], ['ctl', 'man', 'The rows change from FOUND to COPIED.'], ['ctl', 'ver', 'Later, the verifier gets the same list and checks it independently.']] },
      { n: 'Follow the database', steps: [['sdb', 'cdc', 'Before the full copy begins, we note the current position in the log.'], ['cdc', 'q', 'From this position on, every change becomes a message.'], ['q', 'ndb', 'After the full copy is loaded, the changes are applied in order. Some were already in the copy, which does no harm.'], ['ver', 'ndb', 'The verifier compares counts and checksums of blocks of rows on both sides.']] },
      { n: 'The night of the switch', steps: [['sdb', 'cdc', 'At 01:00 the application becomes read-only. A last marker is written to the database.'], ['q', 'ndb', 'When the marker arrives on the new side, we know that everything before it has arrived too.'], ['ctl', 'ver', 'The control service asks for a final check of all files and tables that changed.'], ['ver', 'dst', 'All files are equal.'], ['ver', 'ndb', 'All tables are equal. The application now gets the new address and writing is allowed again.']] },
      { n: 'When the network is too slow', steps: [['agent', 'dev', 'Agents write encrypted files to the device. The key goes another way, never in the same box.'], ['dev', 'dst', 'The device travels and is emptied. This can take two to three weeks.'], ['agent', 'dst', 'Meanwhile and afterwards, only files that changed travel over the network.'], ['ver', 'dst', 'The verifier compares all of them with the manifest, whichever way they came.']] }
    ]
  },
  deep: [
    { t: 'Network or truck: do the calculation first', h: `<p>The formula is short: <b>bytes × 8 ÷ usable bits per second</b>. The word "usable" is important. If customers share the line, you may get 70% at night and 30% in the day.</p><table><thead><tr><th>Data</th><th>1 Gbit/s at 70%</th><th>10 Gbit/s at 70%</th></tr></thead><tbody><tr><td>10 TB</td><td>about 1.3 days</td><td>about 3 hours</td></tr><tr><td>100 TB</td><td>about 13 days</td><td>about 1.3 days</td></tr><tr><td>2 PB</td><td>about 265 days</td><td>about 26 days</td></tr></tbody></table><p>A device has a fixed cost in time: order it, fill it, send it, empty it. Calculate with two to three weeks. But ten devices take about as long as one, if you fill them at the same time. So the truck wins when the network needs clearly longer than three weeks.</p><p>Check what is offered today before you plan. Google has its Transfer Appliance. AWS closed its Snowball devices to new customers in November 2025, and points them to online transfer with DataSync, or to rooms where you bring your own disks (Data Transfer Terminal).</p><p>There is a third option that people forget: rent a faster line for three months. And a fourth: delete what nobody needs. If a third of the 2 PB are old backups, that is the fastest terabyte you will ever move.</p>` },
    { t: 'Agents that fill the line and can be stopped', h: `<p>One connection over a long distance seldom fills a 10 Gbit/s line, because it waits for confirmations. So we use many parallel uploads. Files of 5 MB on average must finish at about 175 per second. If one file takes a second with all its requests, 175 must be on the way at the same time, for example 20 agents with 10 uploads each.</p><p>Very small files are the hard case. A million files of 4 KB are only 4 GB, but a million requests. Pack them into larger archives, if the application can live with that.</p><p>Each step may be repeated, because agents crash:</p><ul><li>The target name comes from the source path. A second copy overwrites the first with the same content.</li><li>The batch is marked as done only <em>after</em> all its files are safe in the cloud. A crash in between means double work, but never a gap.</li><li>Large files are sent in parts, and only missing parts are repeated.</li></ul><p>A file can change <em>while</em> we read it. Then we have a mixture of old and new. So compare size and time of change before and after reading. If they differ, put the file back in the list.</p><p>And build a speed limit from day one. When somebody calls and says that the shop is slow, you want to turn a knob, not switch off the project.</p>` },
    { t: 'Copying a database that never stands still', h: `<p>Every serious database writes each change to a log before it changes the tables (PostgreSQL calls it the WAL). <b>Change data capture</b> (CDC) reads this log. You get every insert, update and delete in the right order, without asking the tables again and again.</p><p>The order of the steps is what matters:</p><ol><li>Note the log position P.</li><li>Copy all tables. This takes many hours, and rows change during that time.</li><li>Apply all changes since P, from the beginning.</li></ol><p>If you did step 2 before step 1, the changes between the two would be lost for ever. In our order, some changes are in the copy <em>and</em> in the log. So applying a change twice must be harmless: write "row 42 now looks like this" and not "add 5 to row 42".</p><p>Deletes need attention. If a row was deleted, the message must say so. A method that only asks "which rows have a new <code>updated_at</code>?" never sees a deleted row, because it is not there any more.</p><p>The danger for the old database: it keeps its log until we have read it. If our reader stops on Friday evening, the disk may be full on Sunday, and production stands still. So put an alert on the size of the unread log.</p>`, code: `-- Applying a change on the new side. Running it twice gives the same result.\nBEGIN;\nINSERT INTO customers (id, name, city) VALUES (42, 'Ana', 'Porto')\n  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, city = EXCLUDED.city;\nUPDATE change_positions SET log_position = '0/5A3F10'\n  WHERE source_table = 'customers';      -- same transaction, so they never disagree\nCOMMIT;` },
    { t: 'Proving that nothing is missing', h: `<p>"The tool reported no errors" is not a proof. Check in layers, from cheap to expensive:</p><ul><li><b>Count and total size</b> per folder. Takes minutes and finds missing folders.</li><li><b>Checksum per file.</b> The agent calculates SHA-256 when it reads the source. The storage service calculates its own when the object arrives. Equal means that the same bytes are there.</li><li><b>Read again.</b> For a random part, for example 1 in 1,000, an independent program reads both sides completely. This finds mistakes in the checking itself.</li><li><b>Let people try it.</b> Open twenty known documents in the new system. This finds wrong names, missing rights and broken special characters, which no checksum can find.</li></ul><p>Two traps. First, the ETag that S3 returns is <em>not</em> a checksum of the file if it was uploaded in parts. Ask for a real checksum at upload. Second, compare in both directions. "Everything from the source is in the target" does not notice files that were deleted in the source and still live in the target.</p><p>For tables, divide the rows into blocks by primary key and compare count and checksum per block. If a block differs, divide it further until you have the row. Do it while writing is stopped, or allow for changes that are still on the way.</p>` },
    { t: 'The last hour', h: `<p>The switch, or <b>cutover</b>, is short only if everything slow has happened before it.</p><p>Here is the trap that surprises most teams. Suppose only 0.1% of the files changed since the last round. Copying them takes minutes. But to <em>find</em> them, you must look at all 400 million files. At 20,000 files a second, that is 5.5 hours, and you have one. So do not search in the last hour. Let the file server report changes, compare two of its snapshots, or move one department at a time, with a list small enough to walk through.</p><p>The plan for the night:</p><ol><li>Days before: rehearse it with a copy, and measure each step. Lower the DNS lifetime to a minute.</li><li>Make the old side read-only. Not "ask people not to write", but really refuse it.</li><li>Wait for the last change and compare.</li><li>Decide, with a fixed time limit: if it is not green after 40 minutes, go back.</li><li>Switch the address and allow writing again.</li></ol><p>And afterwards? As soon as customers write to the new side, the old one is outdated. If you may have to return, send changes from new to old from the first minute. Keep the old system read-only for some weeks, and delete it only after somebody has signed.</p>` }
  ],
  decisions: [
    { q: `How do the bytes travel?`, options: [{ n: 'Over the existing line', good: 'Start today. Continuous, easy to repeat.', bad: 'Slow with much data, and shares the line with customers.' }, { n: 'On shipped devices', good: 'Independent of the line. Ten at once take as long as one.', bad: 'Two to three weeks at least. Logistics, and not offered everywhere.' }, { n: 'Rent a dedicated line', good: 'Fast, and still useful after the move.', bad: 'Setting it up can take weeks or months.' }], pick: 0, why: `26 days fits into our 30 days, and the changes need the line in any case. One way is simpler than two.`, flip: `At 1 Gbit/s it would be 265 days. Then use devices for the first copy, and upgrade the line so that it can carry the changes.` },
    { q: `How do we pick up changes of files?`, options: [{ n: 'Compare everything again each time', good: 'Works with any file system. Corrects old mistakes too.', bad: 'Looking at 400 million files takes hours.' }, { n: 'Use the change reports or snapshots of the file server', good: 'Finds changes in minutes.', bad: 'Depends on the product. Reports can be lost under load.' }], pick: 1, why: `The last round must fit into an hour. But run a full comparison once a week as well, to catch what the reports missed.`, flip: `With a few million files, comparing everything takes minutes. Then take the simple method.` },
    { q: `Switch everything at once or in parts?`, options: [{ n: 'All in one night', good: 'No time with two systems.', bad: 'One problem stops everything, and the night is too short for checks.' }, { n: 'One application after another', good: 'Small steps. You learn from the first ones.', bad: 'For weeks, some are here and some there, and they must still reach each other.' }], pick: 1, why: `Begin with an unimportant application. All mistakes in the plan show up there, where they are cheap.`, flip: `If the applications share one database and cannot be separated, one switch is honest. Then rehearse it at least twice.` },
    { q: `Build the tool or use an existing one?`, options: [{ n: 'A service such as AWS DataSync or Google Storage Transfer', good: 'Agents, retries, checksums and limits are already there.', bad: 'Less control, and a price per gigabyte.' }, { n: 'Build it', good: 'Fits unusual sources and rules.', bad: 'Months of work for a program you use once.' }], pick: 0, why: `The design on this page shows what happens inside such a service, so that you can judge and operate it. For a one-time move, buying is nearly always right.`, flip: `If the source is special, such as an old archive with its own protocol, write only the reader yourself and keep the rest.` }
  ],
  failures: [
    { if: `An agent crashes in the middle of a batch.`, then: `It no longer renews its claim, and after 10 minutes another agent takes the batch. Some files are copied twice with the same result. A check of the list shows no gap.` },
    { if: `An old agent that was only frozen wakes up and continues to write.`, then: `It could overwrite a newer version of a file with an older one. So the storage keeps versions, the manifest records which version was checked, and the final check compares with the current source. The wrong file is found and copied again.` },
    { if: `The line fails for two days.`, then: `Agents wait and continue. Nothing needs to be repeated. The real question is the date: we lose two days of the plan, so plan with 30% reserve.` },
    { if: `The reader of the database log stops at the weekend.`, then: `The old database keeps its log and its disk fills up. Set an alarm at 50 GB of unread log. At a fixed limit, drop the reading position, protect production, and start the copy of the database again.` },
    { if: `The check finds 200 files that differ.`, then: `Do not just copy them again. First find out why. Perhaps they are always in use, or their names contain special characters. If it is a pattern, there may be more than 200.` },
    { if: `Two days after the switch, the new system turns out to be too slow.`, then: `Because changes also flow from new to old, we can go back with a short stop. Without this, we would have to choose between a slow system and losing two days of work.` },
    { if: `A shipped device disappears.`, then: `Everything on it is encrypted and the key was never in the box. The original is still here. Report it, order another one, and continue.` }
  ],
  mistakes: [
    { m: `Starting to copy before calculating.`, fix: `One line of arithmetic tells you if it takes days or years. Do it in the first meeting.` },
    { m: `Looking only at terabytes and not at the number of files.`, fix: `Listing, opening and checking cost time per file. Ask for both numbers.` },
    { m: `Forgetting files that were deleted.`, fix: `Copying only adds. Compare in both directions, otherwise deleted documents come back to life in the new system.` },
    { m: `Deleting the source as soon as the copy is finished.`, fix: `Keep it read-only for weeks. It costs little compared with the one file that you missed.` },
    { m: `Planning the switch but not the way back.`, fix: `Write down who decides, until when, and how the new changes reach the old system. Test that too.` },
    { m: `Reading at full speed from the production system during the day.`, fix: `Limit the speed, watch the response time of the old system, and slow down automatically when it rises.` },
    { m: `Never trying the switch before the real night.`, fix: `A rehearsal shows that step 4 takes 50 minutes and not 5. Better to learn that on a Tuesday afternoon.` }
  ],
  lld: {
    zoom: `We open the <b>Migration control</b> box. The agents only copy bytes; the decisions live here: which batch goes to which agent, what happens when an agent disappears, how fast the agents may go, and when the switch may happen. Three of the hardest rules on this page meet in this box: a batch must never be lost or owned by two agents, a report must be safe to send twice, and <code>SWITCH</code> must be refused while one file is unchecked. The manifest, the batch table and the clock stay outside, behind small interfaces. The agents, the verifier and the change reader are other boxes that only talk to it.`,
    flow: [
      `An agent calls <code>MigrationControl.claim(migrationId, agent)</code>. The service first asks <code>CutoverState.acceptsWork()</code>: after the switch there is nothing to copy. Then it asks <code>SpeedPolicy</code> for this agent's share of the line. A share of zero means "paused", so the agent gets no work and asks again in a minute.`,
      `<code>BatchRepository.claimNext</code> runs one SQL statement. It picks a batch that is open, or whose lease ran out, locks it, adds one to <code>attempts</code> and sets <code>lease_until</code> 10 minutes ahead. The service wraps the <code>Batch</code> in a <code>Lease</code> with the deadline and the speed limit.`,
      `The agent copies the files (outside this box) and calls <code>report(batchId, attempt, results)</code>. The attempt number is its ticket. If the batch has been given to someone else since, the number no longer matches and the answer is 409.`,
      `<code>ManifestRepository.record</code> writes one row per file: COPIED with its checksum, or FAILED. It is an upsert by migration and path, so the same report twice leaves the same rows.`,
      `Only then does <code>BatchRepository.complete</code> close the batch, with an update that only works if the attempt still matches. Files first, batch second: a crash in between means the batch is copied again, never a gap.`,
      `The verifier (another box) reads COPIED rows from the manifest, checks them independently and marks them VERIFIED. The manifest is its to-do list.`,
      `On the night, an operator calls <code>cutover(migrationId, target)</code>. <code>CutoverState.canMoveTo</code> checks the order of steps. For <code>SWITCHED</code> the service also counts unverified rows and reads the delay of the change stream. <code>compareAndSetState</code> saves the new state only if nobody changed it in the meantime.`
    ],
    classes: [
      { n: 'MigrationControl', kind: 'class', role: `The rules of the box: hand out work, accept reports, guard the switch. It keeps nothing in memory, so any copy of the service can answer any agent.`, has: ['BatchRepository batches', 'ManifestRepository manifest', 'MigrationRepository migrations', 'SpeedPolicy speed', 'Clock clock'], does: ['Optional<Lease> claim(long migrationId, String agent)', 'void report(long batchId, int attempt, List<FileResult> results)', 'CutoverState cutover(long migrationId, CutoverState target)'] },
      { n: 'Batch', kind: 'record', role: `Up to 1,000 files or 10 GB. Its <code>attempt</code> grows by one each time it is handed out, which makes it a ticket. Its <code>BatchStatus</code> is OPEN, LEASED or DONE.`, has: ['long id', 'long migrationId', 'List<String> paths', 'int attempt', 'BatchStatus status'] },
      { n: 'Lease', kind: 'record', role: `What the agent receives: the batch, the time by which it must report, and how many bits per second it may use.`, has: ['Batch batch', 'Instant until', 'long bitsPerSecond'] },
      { n: 'FileResult', kind: 'record', role: `One line of a report. The checksum was calculated while reading the source, so it covers the whole way.`, has: ['String path', 'long size', 'String sha256', 'FileStatus status  // COPIED or FAILED'] },
      { n: 'CutoverState', kind: 'enum', role: `COPYING, FROZEN, VERIFYING, SWITCHED, ROLLED_BACK. It knows which step may follow which, so a wrong order is refused in one place.`, does: ['boolean canMoveTo(CutoverState to)', 'boolean acceptsWork()'] },
      { n: 'BatchRepository', kind: 'interface', role: `The batch table. The PostgreSQL version claims with one <code>UPDATE ... FOR UPDATE SKIP LOCKED</code>, so twenty agents asking at once each get a different batch.`, does: ['Optional<Batch> claimNext(long migrationId, String agent, Instant now, Instant until)', 'Optional<Batch> find(long batchId)', 'boolean complete(long batchId, int attempt)'] },
      { n: 'ManifestRepository', kind: 'interface', role: `One row per file: the proof. Writes are upserts, so repeats are harmless.`, does: ['void record(long migrationId, List<FileResult> results)', 'long countUnverified(long migrationId)  // not VERIFIED and not DELETED'] },
      { n: 'MigrationRepository', kind: 'interface', role: `The state of each migration, and how far the change stream is behind (written by the change reader).`, does: ['CutoverState state(long migrationId)', 'Duration changeLag(long migrationId)', 'boolean compareAndSetState(long id, CutoverState from, CutoverState to)'] },
      { n: 'SpeedPolicy', kind: 'interface', role: `"How fast may one agent go right now?" The first version, <code>TimeOfDaySpeedPolicy</code>, reads the workday and night limits of the migration (3 and 7 Gbit/s) and divides by the number of agents. Zero means paused.`, does: ['long bitsPerSecondPerAgent(long migrationId, Instant now)'] }
    ],
    patterns: [
      { p: '[[state-machines|State]]', where: 'CutoverState and its table of allowed next states', why: `The night of the switch is a fixed order of steps, and the worst mistake is a step out of order, such as SWITCH before VERIFY. One table makes every allowed move visible, and the 40-minute rule "go back if it is not green" is just the move VERIFYING to COPYING.` },
      { p: '[[distributed-locks|Lease with a fencing token]]', where: 'Batch.attempt, checked in report and in complete', why: `An agent that froze for 15 minutes still believes it owns its batch. The attempt number tells the service otherwise. This is the failure "an old agent wakes up" from the page, handled with one integer.` },
      { p: '[[behavioural-patterns|Strategy]]', where: 'SpeedPolicy', why: `The limit starts as "3 Gbit/s by day, 7 at night". The mistake list says it should later slow down when the old system gets slow. That is a new class, not a change to MigrationControl.` },
      { p: 'Repository', where: 'BatchRepository, ManifestRepository, MigrationRepository', why: `The race-free parts are SQL. Hiding them behind three small interfaces keeps the rules readable and lets the tests run on maps.` }
    ],
    code: { lang: 'Java 21', src: `public final class MigrationControl {
  private static final Duration LEASE = Duration.ofMinutes(10);
  private final BatchRepository batches;
  private final ManifestRepository manifest;
  private final MigrationRepository migrations;
  private final SpeedPolicy speed;
  private final Clock clock;

  public MigrationControl(BatchRepository b, ManifestRepository m, MigrationRepository g,
                          SpeedPolicy s, Clock clock) {
    this.batches = b; this.manifest = m; this.migrations = g; this.speed = s; this.clock = clock;
  }

  /** Empty means "no work now, ask again in a minute". */
  public Optional<Lease> claim(long migrationId, String agent) {
    if (!migrations.state(migrationId).acceptsWork()) return Optional.empty();
    Instant now = clock.instant();
    long bps = speed.bitsPerSecondPerAgent(migrationId, now);
    if (bps == 0) return Optional.empty();                      // paused is a limit of zero
    Instant until = now.plus(LEASE);
    return batches.claimNext(migrationId, agent, now, until)   // one atomic SQL statement
        .map(batch -> new Lease(batch, until, bps));
  }

  /** Safe to call twice. A report from an old attempt is refused with 409. */
  public void report(long batchId, int attempt, List<FileResult> results) {
    Batch batch = batches.find(batchId)
        .orElseThrow(() -> new NoSuchElementException("batch " + batchId));
    if (batch.attempt() != attempt)                             // someone else holds it now
      throw new StaleLeaseException(batchId, attempt, batch.attempt());
    if (batch.status() == BatchStatus.DONE) return;             // same report, sent again
    manifest.record(batch.migrationId(), results);              // files first: upsert by path
    batches.complete(batchId, attempt);                         // then the batch, only if still ours
    // complete() may change 0 rows if the lease was taken in between. That is fine:
    // the rows above are true, and the new holder copies and reports the batch again.
  }

  /** The operator's buttons. Two people clicking at once cannot both win. */
  public CutoverState cutover(long migrationId, CutoverState target) {
    CutoverState from = migrations.state(migrationId);
    if (!from.canMoveTo(target))
      throw new IllegalStateException(from + " -> " + target + " is not allowed");
    if (target == CutoverState.SWITCHED) {                      // the 409 from the API
      long open = manifest.countUnverified(migrationId);
      Duration lag = migrations.changeLag(migrationId);
      if (open > 0 || !lag.isZero())
        throw new NotReadyException(open + " files unverified, changes behind by " + lag);
    }
    if (!migrations.compareAndSetState(migrationId, from, target))  // UPDATE ... WHERE state = from
      throw new ConcurrentModificationException("state changed, reload and decide again");
    return target;
  }
}

public enum CutoverState {
  COPYING, FROZEN, VERIFYING, SWITCHED, ROLLED_BACK;

  private static final Map<CutoverState, Set<CutoverState>> NEXT = Map.of(
      COPYING,     Set.of(FROZEN),
      FROZEN,      Set.of(VERIFYING, COPYING),    // COPYING = give up tonight, allow writes again
      VERIFYING,   Set.of(SWITCHED, COPYING),
      SWITCHED,    Set.of(ROLLED_BACK),           // the way back, within a day
      ROLLED_BACK, Set.of());

  public boolean canMoveTo(CutoverState to) { return NEXT.get(this).contains(to); }

  /** FROZEN still accepts work: the last round of changed files is copied then. */
  public boolean acceptsWork() { return this == COPYING || this == FROZEN; }
}

public interface BatchRepository {
  /* PostgreSQL, one statement, so two agents never get the same batch:
     UPDATE batches SET status = 'LEASED', holder = ?, lease_until = ?, attempts = attempts + 1
     WHERE batch_id = (SELECT batch_id FROM batches
                       WHERE migration_id = ? AND attempts < 5
                         AND (status = 'OPEN' OR (status = 'LEASED' AND lease_until < ?))
                       ORDER BY batch_id LIMIT 1
                       FOR UPDATE SKIP LOCKED)          -- busy rows are skipped, not waited for
     RETURNING *;                                       */
  Optional<Batch> claimNext(long migrationId, String agent, Instant now, Instant until);
  Optional<Batch> find(long batchId);
  boolean complete(long batchId, int attempt);  // ... WHERE attempts = ? AND status = 'LEASED'
}` },
    conc: `<p>Several copies of this service run at once, and twenty agents call them in parallel. So <code>MigrationControl</code> holds no changing state: every field is <code>final</code>, and all shared state lives in PostgreSQL, where the database settles each race.</p><ul><li><b>Two agents claim at the same moment.</b> The inner <code>SELECT ... FOR UPDATE SKIP LOCKED</code> locks the row it picks, and the other agent simply skips to the next free batch instead of waiting.</li><li><b>A frozen agent reports late.</b> The check of <code>attempt</code> in Java is only a fast answer. The real guard is <code>complete</code>, whose <code>WHERE attempts = ?</code> changes no row if the batch has moved on.</li><li><b>Two operators press buttons.</b> <code>compareAndSetState</code> is <code>UPDATE ... WHERE state = from</code>, so only one wins.</li></ul><p>The <code>SWITCH</code> check reads a count and then changes the state. That gap is safe because in <code>VERIFYING</code> nobody gets new work and the old side is read-only, so the count can only fall.</p>`,
    extend: `<p>The likely changes each land in one class. "Slow down when the old system gets slow" is a new <code>SpeedPolicy</code> that reads the source's response time; nothing else changes (open for extension, closed for modification, from [[solid]]). A new step on the night, such as "DNS changed", is one more line in the table of <code>CutoverState</code>. Moving the bookkeeping to another database means new repositories, because the service depends on interfaces.</p><p>What we did not build: a general workflow engine for the steps, or a plugin system for sources. There is one migration project, five states and one kind of agent. The reader for an unusual source belongs in the agent, not here.</p>`,
    test: `<p>Build <code>MigrationControl</code> with in-memory repositories and a clock that the test can move forward. One behaviour per test:</p><ul><li>A speed of zero gives no work; a migration in <code>SWITCHED</code> gives no work.</li><li>Sending the same report twice leaves the same manifest rows and throws nothing.</li><li>Agent A claims, the clock moves 11 minutes, agent B claims the same batch, A reports: A gets <code>StaleLeaseException</code>, B's report is accepted.</li><li><code>SWITCHED</code> is refused while one row is COPIED, or the change lag is 2 seconds.</li><li>A loop over all pairs of <code>CutoverState</code> checks the table, for example that COPYING to SWITCHED is refused.</li></ul><p>The race-free claim lives in SQL, so it needs an integration test against a real PostgreSQL in a container: 20 threads claim until nothing is left, and no batch id may appear twice.</p>`
  },
  twists: [
    { q: `Now the old data centre closes in 10 days, not 30.`, a: `Go back to Size. The network needs about 26 days and devices at least two to three weeks, so neither fits. Moving 2 PB in 10 days needs about 19 Gbit/s of real throughput, nearly three times what we may use, and a new line takes weeks to set up. So the cheapest move is the one the page left out: move less. Ask the owners which data is cold, such as files nobody opened in three years, and move only the warm part in time. The cold part follows on devices, straight into an archive tier. The manifest gains a column "warm or cold", and each switch plan must say how an application reads a cold file during the gap. Agents, checksums and the change stream stay.` },
    { q: `Now a regulator says the cloud provider must never be able to read the data, not even with keys it manages.`, a: `Go back to Ask. "Encrypted on the way and at the target" was enough while the provider could hold the keys. Now each file must be encrypted before it leaves our building, with keys kept in our own key store on site. That touches the pick "use a service such as DataSync": either we encrypt into a staging area first and let the service copy only ciphertext, or we write the upload step of the agent ourselves. Verification changes too. The target holds only ciphertext, so the verifier compares checksums of the encrypted bytes, and the manifest keeps both checksums. Applications in the cloud now fetch keys from us, so our key store becomes critical. See [[encryption]]. The plan and the switch stay.` },
    { q: `Now assume the file server's change reports miss some changes under heavy load.`, a: `Go back to Break it. The pick "use the change reports" can no longer be trusted alone, and a missed change found after the switch is a lost file. If the file server can compare two of its own snapshots, use that: the storage compares blocks itself and does not drop events under load. If it cannot, the last round must walk the folders, the other option of that decision. Walking all 400 million files takes hours, which does not fit the one hour of standstill, but one application's folders are a much smaller set, and many agents can walk them in parallel in minutes. The weekly full comparison becomes daily in the last week. The manifest, the checksums and the switch per application stay.` }
  ],
  pitch: `I start with arithmetic. 2 PB over 70% of a 10 Gbit/s line takes about 26 days, which fits into the deadline, so I use the network. At 1 Gbit/s I would ship devices. First I list all 400 million files in a manifest. Agents take batches, copy in parallel, and record a checksum for each file. Every step can be repeated safely. The data keeps changing, so after the full copy I bring over the changes again and again. For the database I read its log, starting from a position noted before the copy began. A separate verifier compares both sides. Then I switch one application at a time: stop writing, wait for the last change, compare, switch. Changes flow back to the old system so that we can return. We delete nothing until the report shows that all files are equal.`,
  asks: [
    { q: `How do you find out how fast the line really is?`, a: `I measure it. I send a few terabytes of real files for one day, at the hours when we are allowed to. Real files matter, because small ones are much slower than a test with one large file. Then I calculate the plan from the measured number.` },
    { q: `Why calculate checksums at the source? Is encryption on the way not enough?`, a: `HTTPS protects the bytes on the way. It does not help if our agent has a bug, reads a file half, or writes it under the wrong name. The checksum covers the whole path, from the old disk to the new one.` },
    { q: `What if one hour of standstill is too long?`, a: `For the database I can get down to seconds, because the new one is only a moment behind. For files, the application can read from the new place first, and from the old one if a file is missing, while writing only to the new one. That needs a change in the application, so I would ask if it is worth it.` },
    { q: `How do you copy a table of 20 TB without holding a transaction open for days?`, a: `In blocks by primary key, each in its own short transaction, while the change reader is already running. If a row is changed after its block was copied, the change comes through the log. Tools such as Debezium do this, so I would not write it myself.` },
    { q: `Who may see the data during the move?`, a: `Agents run with read-only rights. Everything is encrypted on the way and at the target, with our own keys. Devices are encrypted, and the key travels separately. I would also write a log of who started which copy, because the auditors will ask.` },
    { q: `How do you convince the boss that it is finished?`, a: `With a report for each department: number of files in the source, number in the target, number compared, and differences, which must be zero. Plus a list of exceptions with a reason and a name. Then the owner of the data signs, and not me.` },
    { q: `What does it cost, apart from your work?`, a: `The line or the devices, requests to the storage (400 million uploads cost real money), and paying for two systems at the same time. The last one is often the largest, so a shorter overlap saves more than a cheaper tool.` }
  ],
  quiz: [
    { q: `You have 100 TB and can use 700 Mbit/s. About how long does it take?`, o: ['About 4 hours', 'About 13 days', 'About 1 day', 'About 4 months'], a: 1, why: `100 TB are 800 trillion bits. Divided by 0.7 billion bits per second, that is about 1.14 million seconds, or 13 days.` },
    { q: `The changes of one day need 32 hours on your line. What follows?`, o: ['The copy takes a little longer', 'You need more agents', 'You should copy only at night', 'You never catch up, and need more bandwidth or fewer changes'], a: 3, why: `Every day you fall 8 hours further behind. More agents do not make the line wider.` },
    { q: `When do you note the position in the database log?`, o: ['Before the full copy starts', 'After the full copy is finished', 'During the switch', 'It does not matter'], a: 0, why: `Changes made while the copy is running must be in the part of the log that you apply later. If you note it afterwards, they are missing.` },
    { q: `The tool compares all source files with the target and finds no difference. Which mistake can it have missed?`, o: ['A damaged file', 'A missing file', 'A file that was deleted in the source but still exists in the target', 'A file with a wrong size'], a: 2, why: `It looked only in one direction. The extra file in the target is not on the list that it went through.` },
    { q: `Why should changes flow from the new system back to the old one after the switch?`, o: ['To save storage', 'So that you can go back without losing new data', 'To make the new system faster', 'Because the law demands it'], a: 1, why: `From the first write on the new side, the old side is outdated. Without the way back, returning means losing work.` },
    { q: `Copying the last changes takes 5 minutes, but the final round takes 6 hours. What is the most likely reason?`, o: ['Finding the changed files means looking at all files', 'The checksums are too long', 'The cloud is slow at night', 'The files are encrypted'], a: 0, why: `The time goes into the search. Use change reports or snapshots, or move smaller parts.` }
  ],
  recap: [`Calculate first: bytes times 8, divided by usable bandwidth. One line can decide the design.`, `Compare the speed of change with the speed of copying. If change is faster, waiting does not help.`, `A list with one row per item turns "I think so" into proof.`, `Start to record changes first, then make the full copy, then apply the changes. The overlap must be harmless.`, `Check with a different program from the one that did the work, and in both directions.`, `Do everything slow before the final hour, and rehearse that hour.`, `A plan without a way back is a bet.`],
  sources: [
    { t: 'Google Cloud: Transferring your large datasets', u: 'https://docs.cloud.google.com/architecture/migration-to-google-cloud-transferring-your-large-datasets' },
    { t: 'AWS DataSync: how a transfer works and is verified', u: 'https://docs.aws.amazon.com/datasync/latest/userguide/how-datasync-transfer-works.html' },
    { t: 'AWS: Snowball Edge availability change (November 2025)', u: 'https://docs.aws.amazon.com/snowball/latest/developer-guide/snowball-edge-availability-change.html' },
    { t: 'Amazon S3: checking object integrity with checksums', u: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/checking-object-integrity.html' },
    { t: 'Debezium: PostgreSQL connector, snapshots and change capture', u: 'https://debezium.io/documentation/reference/stable/connectors/postgresql.html' },
    { t: 'Netflix: DBLog, a change data capture framework', u: 'https://netflixtechblog.com/dblog-a-generic-change-data-capture-framework-69351fb9099b' }
  ]
});
