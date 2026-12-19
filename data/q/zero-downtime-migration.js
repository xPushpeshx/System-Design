SD.q({
  id: 'zero-downtime-migration',
  story: `A town must replace an old bridge, and it cannot close the road for a year. So the workers build the new bridge next to the old one. When it is ready, they test it with heavy lorries at night. Then they send the traffic over the new one, but they leave the old one standing for a month, in case something is wrong. Only after that do they take the old bridge away. Changing a live database works in the same order: build beside, test, switch, wait, remove.`,
  core: `The command to rename a column takes one line. The hard part is that <b>the database and the application can never change at exactly the same moment</b>. During a release, old and new code run side by side for minutes, against one database. So at every second, the database must fit both. The way to do this is to split one dangerous change into several boring ones, each of which you can undo.`,
  clarify: [
    { q: `What exactly do we want to change?`, a: `The table <code>orders</code> stores the price in a column <code>total</code>, as a decimal such as 19.99. We want whole cents in a new column, <code>total_cents</code>.`, why: `It is a new name, a new type and a conversion in one. Splitting a table or moving it to another database follows the same steps, so this one example teaches all of them.` },
    { q: `How big is the table, and how busy?`, a: `200 million rows. About 5,000 reads and 500 writes a second.`, why: `For 10,000 rows, any method works in a second. Size and traffic together make the simple way impossible.` },
    { q: `Can we have a maintenance window at night?`, a: `No. Customers order from every time zone.`, why: `If the answer is yes, take it! An hour of planned downtime is much cheaper than three weeks of careful steps.` },
    { q: `Who reads this table?`, a: `Our application, a nightly report and a script from the finance team.`, why: `The forgotten reader is what breaks at the end. Ask, search the code, and look at the database's own list of queries.` },
    { q: `How long must we be able to go back?`, a: `At least one week after the switch, without losing any order.`, why: `This decides how long we keep writing to the old column. It is the price of sleeping well.` },
    { q: `Do we control the release of the application?`, a: `Yes. Releases are gradual, copy by copy, and take about 10 minutes.`, why: `So for 10 minutes two versions are live together. Mobile apps are much harder, because some people do not update for years.` }
  ],
  fr: [`Orders end up with the price in <code>total_cents</code>.`, `No order is lost, and no price is wrong.`, `The application works all the time, during every step.`, `At each step up to the last one, we can go back.`, `We can show with numbers that old and new agree.`],
  out: [`Moving petabytes to another cloud (see [[q:data-migration|data migration]])`, `Changing to a different database product`, `Public APIs that show the old name`],
  nfr: [
    { k: 'Downtime', v: 'None that a customer can see', why: 'At 5,500 queries a second, locking the table for 10 seconds means 55,000 queries that wait or fail.' },
    { k: 'Longest lock', v: 'Under 2 seconds, then give up and try again', why: 'A lock that waits is as harmful as a lock that is held, because everybody else queues behind it.' },
    { k: 'Correctness', v: '0 rows that differ before we switch', why: 'These are prices. "99.99% match" would be 20,000 wrong orders.' },
    { k: 'Way back', v: 'Under 5 minutes to return to the old column', why: 'A switch (feature flag) does it in seconds. A new release takes 10 minutes or more.' }
  ],
  est: {
    inputs: [
      { k: 'rows', l: 'Rows in the table', v: 2e8, min: 1e4, max: 1e10 },
      { k: 'batch', l: 'Rows per batch', v: 5000, min: 100, max: 50000 },
      { k: 'ms', l: 'Time for one batch', v: 200, min: 10, max: 5000, u: 'ms' },
      { k: 'pause', l: 'Pause between two batches', v: 100, min: 1, max: 5000, u: 'ms' },
      { k: 'qps', l: 'Queries per second on this table', v: 5500, min: 10, max: 100000 },
      { k: 'full', l: 'Rows per second when the database rewrites the table', v: 200000, min: 10000, max: 2000000 }
    ],
    rows: [
      { l: 'If we change the type in one command: minutes locked', f: v => v.rows / v.full / 60, u: 'minutes', n: 'The database writes the whole table again. Until it has finished, nobody can read or write.' },
      { l: 'Queries stopped in that time', f: v => v.rows / v.full * v.qps, n: 'In practice the application falls over within seconds, because all its connections are waiting.' },
      { l: 'Number of batches', f: v => Math.ceil(v.rows / v.batch), n: 'Each one locks only its own rows, and only for a moment.' },
      { l: 'Rows filled per second', f: v => v.batch / (v.ms + v.pause) * 1000, n: 'The pause gives the disk and the copies time to keep up.' },
      { l: 'Hours to fill all old rows', f: v => Math.ceil(v.rows / v.batch) * (v.ms + v.pause) / 1000 / 3600, u: 'hours', n: 'Slow on purpose. Nobody is waiting for it.' },
      { l: 'Data written while filling', f: v => v.rows * 200, u: 'B', n: 'Assumes 200 bytes a row. PostgreSQL writes a new version of the complete row for each update. Check your free disk space.' }
    ],
    so: `One command would lock the table for about 17 minutes and stop 5.5 million queries. The careful way fills about 16,700 rows a second and takes a little over 3 hours, and no customer notices. <b>We trade speed, which nobody needs, for safety, which everybody needs.</b> Now set the rows to 10,000. The lock becomes a blink, and one command is the right choice.`
  },
  api: [
    { sig: `ALTER TABLE orders ADD COLUMN total_cents bigint;`, d: `The first change. A new column without a value for old rows is only a note in the table's description, so it takes milliseconds even with 200 million rows. Run it with a lock timeout, as shown below.` },
    { sig: `flag write_total_cents: off | on\nflag read_total_from:   old | compare | new`, d: `Two switches that the application reads while it runs. They separate "the code is released" from "the code is used". Going back means turning a switch, without a release.` },
    { sig: `backfill --table orders --from-id 0 --batch 5000 --pause-ms 100\n-> prints: last id 41,250,000, 20.6%, replica 0.4 s behind`, d: `Fills the old rows. It saves the last finished id, so it can stop and continue. It must be safe to run twice.` },
    { sig: `verify --table orders\n-> checked 200,000,000, different 0, missing 0`, d: `Compares old and new for every row. This output goes into the ticket before anyone turns the read switch.` }
  ],
  data: [
    { t: 'orders', store: 'PostgreSQL', cols: [['id', 'bigint, primary key'], ['total', 'double precision', 'The old column, in units such as 19.99'], ['total_cents', 'bigint, null', 'The new column. Empty in old rows until they are filled'], ['updated_at', 'timestamp']], why: `For some weeks both columns exist and hold the same fact. Normally that is bad design. Here it is the bridge: each version of the code finds the column it knows.` },
    { t: 'backfill_progress', store: 'PostgreSQL', cols: [['job', 'text, primary key'], ['last_id', 'bigint', 'Everything up to here is done'], ['updated_at', 'timestamp', 'Alert if it stops moving']], why: `The job runs for hours and will be interrupted. It writes the progress in the same transaction as each batch, so it never skips a row.` }
  ],
  evolve: [
    { n: 'One command at night', how: `<code>ALTER TABLE orders ALTER COLUMN total TYPE bigint USING round(total * 100)</code>. Stop the application, run it, release the new code, start again. For a small table or an internal tool, this is the right way and you should not be ashamed of it.`, breaks: `With 200 million rows the table is locked for about 17 minutes. And if the new code has a bug, the old column is gone. The way back is to restore a backup and lose all orders since then.` },
    { n: 'Add the new column, then release new code', how: `Adding a column is quick and disturbs nobody, because old code ignores it. Then release code that reads and writes only <code>total_cents</code>.`, breaks: `During the 10 minutes of the release, old copies write only <code>total</code> and new copies read only <code>total_cents</code>. A new copy opens an order that an old copy just made and finds no price. The 200 million old orders have no price either.` },
    { n: 'Write both, fill the old rows, then switch reading', how: `First release code that still reads the old column and writes <b>both</b>. When every copy runs it, a job fills the old rows in small batches. Then compare all rows. Only after that does the application start reading the new column.`, breaks: `After the switch you find a rounding error in refunds. If the code stopped writing <code>total</code> on the same day, the old column already misses a day of orders, and you cannot go back.` },
    { n: 'Keep the way back open, and remove last', how: `After the switch, continue to write both columns for a week or more. Going back is turning a flag. When the week was quiet, stop writing the old column, wait again, and only then delete it. This pattern is called <b>expand and contract</b>.`, breaks: `It takes weeks and about five releases for one column, and people forget the last step. Then old columns stay for years and confuse everyone. Put the removal in the plan, with a date and a name.` }
  ],
  diagram: {
    nodes: [
      { id: 'user', l: 'Customers', kind: 'client', c: 0, r: 0, d: `Place orders all day and all night. They should not notice any of this.`, x: `Nothing changes for the migration.` },
      { id: 'lb', l: 'Load balancer', kind: 'lb', c: 0, r: 1, d: `Sends requests to old and new copies of the application while the release is running.`, x: `No orders arrive. This has nothing to do with the migration, but stop the filling job until it is solved.` },
      { id: 'v1', l: 'Old version\nof the app', kind: 'service', c: 1, r: 0, d: `Knows only the column <code>total</code>. It is alive during the release, and again if you have to roll back.`, x: `The new copies take its work. At the end of the release this is what happens on purpose.` },
      { id: 'v2', l: 'New version\nof the app', kind: 'service', c: 1, r: 2, d: `Knows both columns. The flags decide which one it reads and whether it writes both.`, x: `The load balancer uses other copies. If all new copies fail, release the old version again.` },
      { id: 'old', l: 'orders.total\n(old column)', kind: 'db', c: 3, r: 0, d: `Holds the truth until the switch. After it, it is our way back for a week.`, x: `If it is damaged before the switch, stop and repair. After the final removal, only a backup still has it.` },
      { id: 'new', l: 'total_cents\n(new column)', kind: 'db', c: 3, r: 2, d: `Starts empty and fills up. It becomes the truth when the read flag is turned.`, x: `Before the switch, nobody reads it. Empty it and fill it again, and no customer notices.` },
      { id: 'fill', l: 'Backfill job', kind: 'worker', c: 3, r: 1, d: `"Backfill" means filling in old rows. It walks through the table by id in small batches, with a pause between them.`, x: `It continues at the last saved id. Nothing is lost, only time.` },
      { id: 'check', l: 'Checker', kind: 'worker', c: 4, r: 1, d: `Compares both columns for every row and reports the differences.`, x: `We do not know whether the columns agree, so we do not switch. Waiting is free.` },
      { id: 'flag', l: 'Feature flags', kind: 'service', c: 2, r: 3, d: `Small settings that the running application asks for. Turning one takes seconds, for all copies.`, x: `Each copy keeps the last value it knew. If it knew none, the safe value is "read the old column".` },
      { id: 'dash', l: 'You, with\na dashboard', kind: 'client', c: 4, r: 3, d: `Looks at the differences, the error rate and the speed, and decides when to take the next step.`, x: `If nobody is watching, do not take a step. Never turn a flag on a Friday evening.` }
    ],
    edges: [['user', 'lb', 'orders'], ['lb', 'v1'], ['lb', 'v2'], ['v1', 'old', 'read, write'], ['v2', 'old', 'read, write'], ['v2', 'new', 'write, read'], ['fill', 'old', 'read', 1], ['fill', 'new', 'fill', 1], ['check', 'old', 'compare', 1], ['check', 'new', 'compare', 1], ['check', 'dash', 'differences', 1], ['dash', 'flag', 'turn'], ['flag', 'v2', 'setting']],
    flows: [
      { n: '1. Write both', steps: [['dash', 'flag', 'The new version runs on every copy. You turn the flag "write both" on.'], ['flag', 'v2', 'All copies pick up the setting within seconds.'], ['user', 'lb', 'A customer orders for 19.99.'], ['lb', 'v2', 'A copy of the new version takes the order.'], ['v2', 'old', 'It writes total = 19.99. This is still the truth.'], ['v2', 'new', 'In the same statement it writes total_cents = 1999. From now on, no new row is missing.']] },
      { n: '2. Fill and compare', steps: [['fill', 'old', 'The job takes the next 5,000 rows by id.'], ['fill', 'new', 'It sets total_cents where it is still empty, saves its position, and pauses for 100 ms.'], ['check', 'old', 'When the job is finished, the checker goes through all rows.'], ['check', 'new', 'It compares the two values in each row.'], ['check', 'dash', 'It reports 0 different and 0 missing. Now we may go on.']] },
      { n: '3. Switch the reading', steps: [['dash', 'flag', 'You set "read from" to new, for 1% of the requests first, then for 100%.'], ['flag', 'v2', 'The application starts to use the new column.'], ['v2', 'new', 'Prices are now read from total_cents.'], ['v2', 'old', 'It still writes total as well. This is the open way back.']] },
      { n: 'Going back', steps: [['check', 'dash', 'Two hours later, the dashboard shows strange refunds.'], ['dash', 'flag', 'You set "read from" back to old. No release is needed.'], ['flag', 'v2', 'Within seconds, all copies change.'], ['v2', 'old', 'The old column is complete, because we never stopped writing it. Now find the bug in peace.']] }
    ]
  },
  deep: [
    { t: 'The waiting lock that stops everyone', h: `<p>Adding a column takes milliseconds. So how can it stop a whole company? The answer is the queue for the lock.</p><p>Every query takes a lock on the table. Ordinary reads and writes take friendly locks, which fit together. <code>ALTER TABLE</code> usually needs the strongest one, which fits with nothing. Now follow the events:</p><ol><li>The finance script starts a report on <code>orders</code>. It will run for 10 minutes. It holds a friendly lock.</li><li>You run <code>ALTER TABLE</code>. It must wait for the report.</li><li>A customer opens an order. This read does not clash with the report, but it must stand in line <b>behind your waiting command</b>.</li><li>After a few seconds, every connection of the application is in that line. The site is down, although nothing has been changed yet.</li></ol><p>The cure is <code>lock_timeout</code>. If the command does not get its lock within 2 seconds, it gives up and the line moves on. Then you wait a little and try again. Most attempts succeed at the first or second try.</p><p>Also learn which commands are long. An index must be built with <code>CONCURRENTLY</code>, which lets writes continue. A rule such as "never empty" can be added in two steps, so that the long check runs under a weak lock.</p>`, code: `-- Step 1: quick, but always with a limit on the waiting time
SET lock_timeout = '2s';
ALTER TABLE orders ADD COLUMN total_cents bigint;

-- Much later, when all rows are filled: "never empty", without a long lock
ALTER TABLE orders ADD CONSTRAINT cents_present
  CHECK (total_cents IS NOT NULL) NOT VALID;         -- checks new rows only, quick
ALTER TABLE orders VALIDATE CONSTRAINT cents_present; -- reads all rows, traffic goes on
ALTER TABLE orders ALTER COLUMN total_cents SET NOT NULL; -- uses the proof, quick
ALTER TABLE orders DROP CONSTRAINT cents_present;

-- An index, if you need one. It cannot run inside a transaction.
CREATE INDEX CONCURRENTLY orders_total_cents ON orders (total_cents);` },
    { t: 'Filling 200 million rows without anyone noticing', h: `<p>One big <code>UPDATE</code> would lock every row it touches until the very end. It also would produce a mountain of changes for the [[replication|replicas]], which then fall far behind. And if it fails at 95%, everything is undone.</p><p>So we go in steps of 5,000 rows. Each batch is its own [[transactions|transaction]]. Three details matter:</p><ul><li><b>Walk by id, not by "where it is empty, limit 5,000".</b> That second query gets slower and slower, because it must walk past all the rows that are already done.</li><li><b>Only fill what is still empty.</b> A new order may already have its value from the application. The condition <code>total_cents IS NULL</code> protects it.</li><li><b>Let the database calculate.</b> If a program reads 19.99, the customer changes the order to 25.00, and the program then writes 1999, the new price is overwritten with the old one. When the calculation is inside the <code>UPDATE</code>, the database uses the value that the row has at that moment.</li></ul><p>Between batches, look at how far the replicas are behind. If it is more than a few seconds, wait. Make the pause a setting that you can change while the job runs.</p>`, code: `-- One batch. The job repeats it with the next range of ids.
BEGIN;
UPDATE orders
   SET total_cents = round(total::numeric * 100)::bigint
 WHERE id > 41250000 AND id <= 41255000
   AND total_cents IS NULL;                 -- never touch a value the app wrote
UPDATE backfill_progress
   SET last_id = 41255000, updated_at = now()
 WHERE job = 'orders_total_cents';
COMMIT;
-- then sleep 100 ms, and longer if a replica is behind` },
    { t: 'The order of the first two steps', h: `<p>"Write both" must be active on <b>every</b> copy before the filling starts. Here is what happens if you are impatient.</p><p>Nine of ten copies write both columns. The job starts and fills order 500 with 1999. The tenth copy still runs old code. A customer adds an item to order 500, and the old copy writes <code>total = 25.00</code>. It knows nothing about the other column. Now the row says 25.00 and 1999. It is not empty, so the job will never look at it again. This order is wrong, silently.</p><p>The same danger comes back when you <b>roll back</b>. If you return to the old version while the columns are being filled, all orders that change in that time get stale cents. After you go forward again, do not trust the new column. Set it to empty for all rows changed since then, or simply for all rows, and fill again. It is only three hours.</p><p>There is a way to avoid this whole class of mistakes: a <b>trigger</b>, which is a small piece of code inside the database that runs at each write. It fills the new column no matter which version of the application writes, and it also catches the finance script. The price is that the logic is hidden in a place where nobody looks, and every write costs a little more. For a few weeks, that is often a good deal.</p>` },
    { t: 'How do you know that it is right?', h: `<p>"The job finished without errors" says nothing about the values. Use three checks, one after the other.</p><p><b>Compare all rows.</b> Run a query, on a replica and in ranges of ids, that counts rows where the new value is missing or not equal to the converted old one. 200 million rows take minutes, so there is no reason to look at a sample only. Differences always teach you something. Perhaps there are old orders with three decimals, or negative totals for refunds.</p><p><b>Compare while reading.</b> Set the read flag to <code>compare</code>. The application still uses the old value, but it also looks at the new one and writes a line to the log when they differ. This finds cases that a table scan cannot, for example a place in the code that writes only one column. Leave it on for some days that include the special ones, such as the end of the month.</p><p><b>Compare the result.</b> Run the nightly report from both columns and put the sums side by side. The finance team trusts this one, because it is in their language.</p><p>Go on only with zero differences, or when you can explain every single one. If the number goes down but never reaches zero, a writer is still unknown to you.</p>`, code: `SELECT count(*) FILTER (WHERE total_cents IS NULL) AS missing,
       count(*) FILTER (WHERE total_cents
         <> round(total::numeric * 100)::bigint)   AS different
  FROM orders
 WHERE id > 0 AND id <= 10000000;    -- one range at a time, on a replica` },
    { t: 'What going back means at each step', h: `<table><thead><tr><th>Step</th><th>How to go back</th><th>Risk</th></tr></thead><tbody><tr><td>1. Add the column</td><td>Drop it</td><td>Very low</td></tr><tr><td>2. Write both</td><td>Turn the flag off, and later fill again</td><td>Low</td></tr><tr><td>3. Fill old rows</td><td>Stop the job</td><td>Low, but watch the load</td></tr><tr><td>4. Read the new one</td><td>Turn the flag, takes seconds</td><td>Medium. Customers see it</td></tr><tr><td>5. Stop writing the old one</td><td>Fill the old column from the new one first</td><td>High</td></tr><tr><td>6. Drop the old column</td><td>Only from a backup</td><td>No real way back</td></tr></tbody></table><p>Two things follow from this table. First, take steps 4, 5 and 6 on different days. If two steps go out together and something breaks, you do not know which one it was.</p><p>Second, step 5 hides a trap. The old column was declared as "never empty". New orders without a <code>total</code> would be refused. So remove that rule before you stop writing.</p><p>Before step 6, make sure that no code still mentions the column. Some libraries ask for all columns by name, even the ones you do not use. They fail at the moment the column is gone. Tell the library to ignore it, release that, and drop the column later.</p>` },
    { t: 'When the new place is another table or another database', h: `<p>The steps stay the same. Two of them become harder.</p><p><b>Another table in the same database</b>, for example moving addresses out of <code>users</code>. Writing both is still safe, because one transaction can cover two tables. The filling job now inserts rows. Use <code>ON CONFLICT DO NOTHING</code>, so that it never replaces something the application wrote. Think about deleted rows too: the job may have read a user just before that user was deleted, and then adds the address of nobody. A foreign key prevents that.</p><p><b>Another database.</b> Now no transaction covers both. The application writes to the first one, and crashes before it writes to the second. They differ, and nobody knows. This is the [[outbox|dual write problem]]. Do not write twice from the application. Write to the old database only, and let its log of changes feed the new one. Tools for this are called change data capture. The new database is then a moment behind, like a replica.</p><p>The switch also needs more care. For a short moment you must stop writes, wait until the new side has received the last change, and then let the writes go there. That is a pause of a few seconds. To keep the way back open, copy the changes in the other direction from then on.</p>` }
  ],
  decisions: [
    { q: `Do we do all this, or take a maintenance window?`, options: [{ n: 'A planned window', good: 'One evening. Simple, and easy to think about.', bad: 'The product is down. Going back is hard.' }, { n: 'Expand and contract', good: 'No downtime, and a way back at each step.', bad: 'Weeks of work and several releases.' }], pick: 1, why: `The lock would last about 17 minutes, customers order at all hours, and prices are too important to have no way back.`, flip: `If the table is small enough for a lock of a second or two, or if an hour at night hurts nobody, take the simple way. Many teams do all this work for a table with 5,000 rows.` },
    { q: `Who keeps the two columns the same?`, options: [{ n: 'The application', good: 'Visible in the code, and easy to test.', bad: 'Misses old copies and other programs that write.' }, { n: 'A trigger in the database', good: 'Catches every writer.', bad: 'Hidden, and each write costs a little more.' }, { n: 'A copy from the change log', good: 'Does not slow down writes. Works between databases.', bad: 'A moment behind, and one more system to run.' }], pick: 0, why: `In our case only the application writes to the table, and one statement can set both columns.`, flip: `If scripts or other teams write to the table as well, use the trigger. If the data moves to another database, use the change log.` },
    { q: `How fast should we fill?`, options: [{ n: 'As fast as possible', good: 'Finished in under an hour.', bad: 'The replicas fall behind, and customers feel it.' }, { n: 'Slowly, with pauses', good: 'Nobody notices.', bad: 'Takes hours, and you must be able to continue after a stop.' }], pick: 1, why: `No one is waiting for the result. Three quiet hours cost nothing, and a slow website costs orders.`, flip: `If the disk is nearly full or a legal date is near, go faster at night and watch the replicas closely.` }
  ],
  failures: [
    { if: `The <code>ALTER TABLE</code> gives up after 2 seconds because a report is running.`, then: `Nothing happened, and that is the plan. Wait for a minute and try again. If it fails ten times, look for the long query. Do not make the timeout longer.` },
    { if: `The backfill job dies at 60%.`, then: `Position and data were saved together, so it continues at the last id. If the position is slightly old, some rows are visited again, and the condition "still empty" makes that harmless.` },
    { if: `The replicas fall 5 minutes behind while the job runs.`, then: `People who read from a replica see old data: "my order has disappeared". The job must check the delay before each batch and pause by itself. Restart it with smaller batches.` },
    { if: `One hour after the switch, 1 order in 10,000 shows no price.`, then: `Set the read flag back to the old column, which takes seconds. Then look for the writer you missed, perhaps an import script. The compare mode would have found it, so run it for longer next time.` },
    { if: `Somebody drops the old column and the finance report fails that night.`, then: `The data is gone, except in the backup. To avoid it, rename the column to <code>total_unused</code> a week before. A forgotten reader then fails loudly, and renaming it back takes a second.` }
  ],
  mistakes: [
    { m: `Renaming a column and releasing the code "at the same time".`, fix: `There is no same time. For some minutes, old code meets the new table. Add, move, then remove.` },
    { m: `Testing the change on a laptop with 50 rows.`, fix: `It takes a millisecond there. Try it on a copy with the real size, and write down how long each step holds a lock.` },
    { m: `Starting to fill before all copies write both columns.`, fix: `Check that the old version is really gone. Otherwise a few rows are wrong, and nothing tells you.` },
    { m: `One large UPDATE for all rows.`, fix: `Small batches with their own commit. Then the job can stop, continue and slow down.` },
    { m: `Stopping the old writes on the day of the switch.`, fix: `The old column is your way back only as long as it is complete. Keep it for at least a week.` },
    { m: `Never doing the last step.`, fix: `Create the ticket for removing the old column on the first day. Half a migration is harder to understand than none.` }
  ],
  lld: {
    zoom: `We open the <b>New version of the app</b>, and inside it only the code that touches the price: the data-access layer for <code>orders</code>. The backfill and the checker are loops around SQL that the deep dives already show. This layer is where every step of the migration becomes a flag value instead of a release: which columns to write, which to read, when to compare, and how to go back in seconds. It is also where the old <code>double</code> meets exact cents, so it is the one place that must convert without losing a cent. The flag service and the database stay outside, behind interfaces.`,
    flow: [
      `A request handler calls <code>OrderRepository.find(500)</code>. The repository reads the row once with <code>OrderTable.select</code>, which returns an <code>OrderRow</code> with both columns: <code>total</code> (a double) and <code>totalCents</code> (may be null).`,
      `It asks <code>MigrationFlags.readFor(500)</code>. The answer is a <code>ReadSource</code>: OLD, COMPARE or NEW. During the 1% rollout the flag service hashes the order id, so the same order always reads the same side.`,
      `OLD converts <code>total</code> with <code>LegacyMoney.toCents</code>. COMPARE does the same, compares with <code>totalCents</code>, and reports any difference to <code>MismatchReporter</code>, but still returns the old value. NEW returns <code>totalCents</code>.`,
      `If NEW finds no <code>totalCents</code>, a writer was missed. The repository reports it and falls back to the old column, so the customer still sees the right price while you turn the flag back.`,
      `To save, <code>OrderRepository.save(order)</code> asks <code>MigrationFlags.writeMode()</code>: OLD_ONLY, BOTH or NEW_ONLY. It builds both values and calls <code>OrderTable.upsert</code> once, so both columns change in one statement.`,
      `In OLD_ONLY it writes NULL to <code>total_cents</code> on purpose. A row changed after a rollback is then empty again, and the backfill's <code>IS NULL</code> condition fills it fresh instead of leaving a stale price.`
    ],
    classes: [
      { n: 'OrderRepository', kind: 'class', role: `The only code that knows two price columns exist. The rest of the application sees <code>Order</code> with cents and never learns that a migration is going on.`, has: ['OrderTable table', 'MigrationFlags flags', 'MismatchReporter reporter'], does: ['Optional<Order> find(long id)', 'void save(Order order)'] },
      { n: 'Order', kind: 'record', role: `The domain object. The price is a <code>long</code> of cents, the target of the whole migration. New code never handles a <code>double</code> price.`, has: ['long id', 'long totalCents'] },
      { n: 'OrderRow', kind: 'record', role: `The row exactly as the table holds it during the migration: the old double and the new, possibly empty, cents.`, has: ['long id', 'Double total (null after step 5)', 'Long totalCents (null until filled)'] },
      { n: 'OrderTable', kind: 'interface', role: `Plain SQL against <code>orders</code>. <code>upsert</code> sets both columns in one statement, so a reader can never see one changed and the other not.`, does: ['Optional<OrderRow> select(long id)', 'void upsert(long id, Double total, Long totalCents)'] },
      { n: 'MigrationFlags', kind: 'interface', role: `The two switches from the API section, read at run time. If the flag service is unreachable, the safe answers are BOTH and OLD.`, does: ['WriteMode writeMode()', 'ReadSource readFor(long orderId)'] },
      { n: 'WriteMode', kind: 'enum', role: `Which columns a save writes. The steps of expand and contract, from "write both" to "stop writing the old one".`, has: ['OLD_ONLY', 'BOTH', 'NEW_ONLY'] },
      { n: 'ReadSource', kind: 'enum', role: `Which column a read trusts. COMPARE reads both and trusts the old one, which is the safety net before the switch.`, has: ['OLD', 'COMPARE', 'NEW'] },
      { n: 'LegacyMoney', kind: 'class', role: `Converts between the old double and exact cents with <code>BigDecimal</code>, rounding the same way as the SQL backfill. The one place floating point is allowed to appear.`, does: ['static long toCents(double total)', 'static double toLegacy(long cents)'] },
      { n: 'MismatchReporter', kind: 'interface', role: `Logs and counts differences, so the dashboard can show "0 differences" before anyone turns the read flag.`, does: ['void mismatch(long orderId, long fromOld, Long fromNew)'] }
    ],
    patterns: [
      { p: '[[behavioural-patterns|Strategy]], chosen by a flag', where: 'ReadSource and WriteMode inside OrderRepository', why: `Each step of the migration is a different read or write strategy. Choosing it from a flag at run time, instead of in code, is what turns "go back" from a 10-minute release into a few seconds.` },
      { p: 'Repository', where: 'OrderRepository in front of OrderTable', why: `It hides the two columns from the rest of the code. When the contract step removes the old column, only this class and <code>LegacyMoney</code> are deleted; no handler changes.` },
      { p: 'Parallel run (compare mode)', where: 'ReadSource.COMPARE', why: `Old and new run side by side on real traffic, and only the old answer is used. This is the second of the three checks in the deep dive, and the one that finds writers a table scan cannot find.` }
    ],
    code: { lang: 'Java 21', src: `public enum WriteMode { OLD_ONLY, BOTH, NEW_ONLY }
public enum ReadSource { OLD, COMPARE, NEW }

public final class OrderRepository {
  private final OrderTable table;
  private final MigrationFlags flags;
  private final MismatchReporter reporter;

  public OrderRepository(OrderTable table, MigrationFlags flags, MismatchReporter reporter) {
    this.table = table; this.flags = flags; this.reporter = reporter;
  }

  public Optional<Order> find(long id) {
    return table.select(id).map(row -> new Order(row.id(), totalOf(row, flags.readFor(id))));
  }

  public void save(Order o) {
    WriteMode mode = flags.writeMode();               // read once, so both values follow one decision
    Double legacy = mode == WriteMode.NEW_ONLY ? null : LegacyMoney.toLegacy(o.totalCents());
    Long cents = mode == WriteMode.OLD_ONLY ? null : o.totalCents();
    // OLD_ONLY writes NULL on purpose: after a rollback the backfill ("IS NULL") refills this row
    table.upsert(o.id(), legacy, cents);              // ONE statement: both columns or neither
  }

  private long totalOf(OrderRow row, ReadSource source) {
    return switch (source) {
      case OLD -> LegacyMoney.toCents(row.total());
      case COMPARE -> {
        long old = LegacyMoney.toCents(row.total());
        Long fresh = row.totalCents();
        if (fresh == null || fresh != old) reporter.mismatch(row.id(), old, fresh);
        yield old;                                    // the old column is still the truth
      }
      case NEW -> {
        Long fresh = row.totalCents();
        if (fresh != null) yield fresh;
        if (row.total() == null) throw new IllegalStateException("order " + row.id() + " has no price at all");
        reporter.mismatch(row.id(), LegacyMoney.toCents(row.total()), null);   // a writer was missed: shout
        yield LegacyMoney.toCents(row.total());       // but never show a customer an empty price
      }
    };
  }
}

final class LegacyMoney {
  private LegacyMoney() { }

  /** 19.99 -> 1999. Same rounding as round(total::numeric * 100) in the backfill. */
  static long toCents(double total) {
    // valueOf uses the shortest decimal text of the double ("19.99"), not its binary
    // value (19.989999999999998...), so no cent is lost before rounding.
    return BigDecimal.valueOf(total)
        .movePointRight(2)
        .setScale(0, RoundingMode.HALF_UP)            // half away from zero, like PostgreSQL round()
        .longValueExact();                            // throws rather than silently overflow
  }

  /** 1999 -> 19.99, only so that old code and old reports keep working. */
  static double toLegacy(long cents) {
    return BigDecimal.valueOf(cents, 2).doubleValue();
  }
}` },
    conc: `<p>Thousands of request threads share one <code>OrderRepository</code>. It holds only <code>final</code> references and no state of its own, so it needs no lock. Each call reads the flag once into a local variable, so one save cannot write half in one mode and half in another if the flag changes in the middle.</p><p>The real concurrency is between machines. Old copies, new copies, the backfill and the finance script all write the same rows. Two rules carry the weight, and both live in the database: <code>upsert</code> sets both columns in <em>one</em> statement, and the backfill updates only <code>WHERE total_cents IS NULL</code>, computing the value inside the UPDATE from the row as it is at that moment.</p><p>Flags change on different copies a few seconds apart. Every mixture of OLD_ONLY and BOTH is safe, because OLD_ONLY leaves the row empty for the backfill rather than wrong.</p>`,
    extend: `<p>The contract step is mostly deletion: set the write mode to NEW_ONLY and the read to NEW, wait, then remove <code>LegacyMoney</code>, the enums and the old field of <code>OrderRow</code>. Code written to be deleted is a good habit in migrations.</p><p>The next migration, say a <code>currency</code> column, reuses the shape but not the classes. We did not build a generic "migration framework" with columns as parameters. Each migration has its own conversion and its own traps, and a three-week life does not justify an abstraction.</p><p>The twist where orders move to another database changes <code>OrderTable</code> into two tables in two databases. Then "one statement" is no longer possible, so writing both moves out of this class into change data capture, and the repository only switches reads. That is the Single Responsibility idea from [[solid]].</p>`,
    test: `<p>Fakes: a map as <code>OrderTable</code>, a settable flags object, a list as the reporter. One behaviour each: BOTH writes 19.99 and 1999; OLD_ONLY writes NULL cents; NEW_ONLY writes NULL total; COMPARE with equal values reports nothing; COMPARE with 1999 against 2000 reports one mismatch and returns the old value; NEW with an empty <code>totalCents</code> reports and falls back.</p><p>For <code>LegacyMoney</code>: 19.99 gives 1999, 0.1 + 0.2 gives 30, 1.005 gives 101 because its text is "1.005", and -2.5 gives -250. Most important, an integration test against a real PostgreSQL takes 100,000 real rows and checks that <code>toCents</code> matches <code>round(total::numeric * 100)</code> for every one. If the backfill and the application round differently, the checker would report differences that are really a rounding rule.</p>`
  },
  twists: [
    { q: `Now the table has 20 billion rows, not 200 million.`, a: `Go back to <b>Size</b>. At about 16,700 rows a second the fill takes about 330 hours, two weeks of running. The updates also write about 4 TB of new row versions, so disk space and cleanup become real limits. The decision "How fast should we fill?" stays at "slowly, with pauses", but one job is too slow. Run several jobs on separate id ranges, each checking replica delay before every batch, and slow them all down at the busy hours. The checker also needs days, so it runs by range on a replica, while filling goes on. The flags, writing both columns and the week of going back stay the same. Plan the steps as a project, not a task.` },
    { q: `Now the finance team's script also writes to this table, and we cannot change it in time.`, a: `Go back to <b>Ask</b>: "Who reads this table?" now has a writer too. Writing both columns in our application misses that script, so its orders would have an empty <code>total_cents</code>. This is the flip of "Who keeps the two columns the same?": add a trigger in the database that fills <code>total_cents</code> whenever a row is written without it. It catches every writer, ours and theirs. The cost is small and hidden, so document it next to the table and remove it in the contract step. The backfill condition <code>total_cents IS NULL</code> still protects values that were already written. The order of the steps stays the same.` },
    { q: `Now orders must move to a separate database owned by a new orders service.`, a: `Go back to <b>Draw</b>. No transaction covers both databases, so "write both" in one statement is gone. The decision "Who keeps the two columns the same?" takes its other flip: copy changes from the old database's change log into the new one. Backfill copies old rows, and the change log follows new writes. The checker compares the two databases by id range. Switching reads is still a flag. Switching writes is the hard step: for a few seconds, stop writes, let the copy catch up, then point writes at the new database. To keep the way back, copy changes the other way after the switch. See [[outbox]].` }
  ],
  pitch: `Old and new code run side by side during every release, so the database must fit both at all times. I use expand and contract. First I add the new column, with a short lock timeout, because a waiting lock blocks everyone. Then I release code that writes both columns and still reads the old one. When every copy runs it, a job fills the old rows in batches of 5,000 with pauses. For 200 million rows that takes about three hours. Then I compare every row, and I let the application compare while it reads. With zero differences, I switch reading with a flag, first for 1% and then for all. I keep writing the old column for a week, so going back takes seconds. Only then do I stop writing it and drop it. If the table were small, I would use one command and move on.`,
  asks: [
    { q: `Why so many steps? Other teams just run the migration.`, a: `For most tables they are right, because most tables are small. I ask two questions: how long is the lock, and can we go back? If the answers are "a blink" and "yes", one step is enough.` },
    { q: `How do you find everyone who uses the column?`, a: `I search the code, including reports and scripts. I look at the list of queries the database keeps, such as pg_stat_statements. I ask the other teams. And before I drop the column I rename it for a week, because a forgotten reader then complains while I can still help.` },
    { q: `What if the new column needs data that the old one does not have?`, a: `Then no job can invent it. I would allow it to be empty, collect it from new writes, and ask the business for a rule about old rows, such as a default. I would not guess values and hide that.` },
    { q: `How would you do this on MySQL?`, a: `The same steps. For heavy changes there are tools such as gh-ost from GitHub. It creates a shadow copy of the table, fills it in batches, follows the change log for new writes, and swaps the two tables at the end.` },
    { q: `Can the database change and the code be in one pull request?`, a: `I keep them apart. The change to the database goes out first and must work with the code that is live today. That rule alone prevents most accidents.` },
    { q: `How do you split one table over several databases?`, a: `The same pattern: copy the old rows, follow the new changes, compare, then switch the reads and the writes. The difference is that no transaction covers both sides, so I let the change log feed the new databases and do not write twice from the application.` }
  ],
  quiz: [
    { q: `Adding a column takes 5 ms. Why can it still stop the whole site?`, o: ['The new column makes rows bigger', 'It waits for a lock behind a long query, and all later queries wait behind it', 'The replicas must be rebuilt', 'The cache becomes invalid'], a: 1, why: `The lock queue is the danger, and not the work itself. A lock timeout lets the line move on.` },
    { q: `In which order do you do these?`, o: ['Fill old rows, write both, switch reads', 'Switch reads, write both, fill old rows', 'Write both, switch reads, fill old rows', 'Write both, fill old rows, switch reads'], a: 3, why: `If you fill first, rows that change in the meantime are missed. If you read first, customers see empty values.` },
    { q: `The backfill uses "AND total_cents IS NULL". What does it protect against?`, o: ['Overwriting a newer value from the application', 'Deadlocks', 'A full disk', 'Wrong rounding'], a: 0, why: `The application may have written this row already. The condition also makes it safe to run a batch twice.` },
    { q: `Why do you keep writing the old column after the switch?`, o: ['The database requires it', 'It makes reads faster', 'So that going back loses no orders', 'To keep the replicas in step'], a: 2, why: `A way back with missing data is no way back. The old column must stay complete until you are sure.` },
    { q: `An internal tool has a table with 3,000 rows and ten users. You want to rename a column. What is best?`, o: ['Expand and contract over three weeks', 'Copy everything to a new database', 'One command after a short message to the users', 'A trigger that runs for ever'], a: 2, why: `The lock lasts a moment, and ten people can wait a minute. Use careful methods where the risk is.` }
  ],
  recap: [`Code and database never change at the same moment. Plan for the minutes in between.`, `Split one risky step into several boring ones: add, write both, fill, compare, switch, wait, remove.`, `A lock that is waiting hurts as much as a lock that is held. Always set a limit.`, `Do large changes in small batches that can stop and continue.`, `Compare every row. "No errors" does not mean "correct".`, `Know your way back at each step, and know the step after which there is none.`, `If the simple way costs one second, take it.`],
  sources: [
    { t: 'Stripe: Online migrations at scale', u: 'https://stripe.com/blog/online-migrations' },
    { t: 'Martin Fowler\'s site: Parallel change, also called expand and contract', u: 'https://martinfowler.com/bliki/ParallelChange.html' },
    { t: 'PostgreSQL manual: ALTER TABLE, see the notes on locks and NOT VALID', u: 'https://www.postgresql.org/docs/current/sql-altertable.html' },
    { t: 'Postgres.ai: Zero-downtime schema migrations need lock_timeout and retries', u: 'https://postgres.ai/blog/20210923-zero-downtime-postgres-schema-migrations-lock-timeout-and-retries' },
    { t: 'Xata: Schema changes and the Postgres lock queue', u: 'https://xata.io/blog/migrations-and-exclusive-locks' },
    { t: 'GitHub: gh-ost, online schema changes for MySQL', u: 'https://github.com/github/gh-ost' }
  ]
});
