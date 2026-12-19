SD.q({
  id: 'external-sort',
  story: `You have to put 10,000 exam papers in alphabetical order, but your desk holds only 100. So you take 100 papers, sort them on the desk, and put them on the floor as one neat pile. After 100 rounds there are 100 neat piles. Now you only look at the top paper of each pile, take the one that comes first in the alphabet, and repeat. You never needed a bigger desk. That is external sorting. If you invite 20 friends with 20 desks, you give one the names from A to B, the next C to D, and so on, and that is distributed sorting.`,
  core: `Sorting in memory is solved: you call <code>sort()</code>. Here the data is a hundred times larger than the memory, so most of it is on disk at every moment. Disks are fast when you read in long stretches and slow when you jump around. The whole art is <b>to touch the disk few times, and always in long stretches</b>. With many machines there is a second problem: cutting the work into pieces of <b>equal size</b> before you know the data.`,
  clarify: [
    { q: `How large is the data, and how much memory do we have?`, a: `1 TB of data, and 8 GB of usable memory per machine.`, why: `The ratio matters, here 125 to 1. At 2 to 1 almost anything works. At 100,000 to 1 a single merge step would not be enough.` },
    { q: `What do the records look like?`, a: `Text lines of about 100 bytes. The first 10 bytes are the key.`, why: `10 billion records. The key is small, so we can compare records without looking at the rest.` },
    { q: `Do we need everything sorted, or only the top 100, or only equal keys together?`, a: `Everything, in one complete order.`, why: `Always ask. The top 100 needs one pass and a tiny heap. Grouping can be done with hashing. Both are much cheaper than sorting.` },
    { q: `Must records with the same key keep their original order?`, a: `Yes, please.`, why: `This is called a stable sort. It costs nothing if you think of it from the start, and it is annoying to add later.` },
    { q: `How fast must it be, and how many machines are there?`, a: `Two to three hours on one machine is fine for now. Later we want it in minutes, with 20 machines.`, why: `So we first build the version for one machine. It stays useful as a part of the larger one.` },
    { q: `Where does the result go? One file or several?`, a: `Several files are fine, if file 1 comes completely before file 2.`, why: `One single file would force everything through one machine at the end, and waste the other 19.` }
  ],
  fr: [`Read records from files that are much larger than the memory.`, `Write them in order of the key.`, `Keep the original order for equal keys.`, `Use many machines when there are many.`, `Continue after a machine fails, without starting again from zero.`],
  out: [`Keeping data sorted while new records arrive (that is a [[storage-engines|storage engine]])`, `Joining or summing data`, `Data that arrives without end`],
  nfr: [
    { k: 'Memory', v: 'Never more than 8 GB per machine, for any input size', why: 'If the program grows with the input, it dies exactly on the day when the input is large.' },
    { k: 'Speed on one machine', v: '1 TB in under 3 hours', why: 'Close to what the disk allows, so there is little left to win in the code.' },
    { k: 'Speed on 20 machines', v: '1 TB in under 15 minutes', why: 'Nearly 20 times faster would be perfect. Moving data between machines costs some of it.' },
    { k: 'Correctness', v: 'Same number of records in and out, and the same checksum', why: 'A sorted file with missing lines looks perfectly fine. You must check it on purpose.' }
  ],
  est: {
    inputs: [
      { k: 'size', l: 'Data to sort', v: 1e12, min: 1e9, max: 1e15, u: 'B' },
      { k: 'mem', l: 'Usable memory per machine', v: 8e9, min: 1e8, max: 1e12, u: 'B' },
      { k: 'disk', l: 'Disk speed per second', v: 5e8, min: 5e7, max: 1e10, u: 'B' },
      { k: 'buf', l: 'Smallest useful read from disk', v: 8e6, min: 1e5, max: 1e8, u: 'B' },
      { k: 'm', l: 'Machines', v: 20, min: 2, max: 5000 }
    ],
    rows: [
      { l: 'Sorted runs on one machine', f: v => Math.ceil(v.size / v.mem), n: 'Each run is one memory full of records, sorted and written to disk.' },
      { l: 'Memory for each run during the merge', f: v => v.mem / (Math.ceil(v.size / v.mem) + 1), u: 'B', n: 'All runs are open at once, plus one buffer for the output. More than the smallest useful read is good.' },
      { l: 'Largest input for a single merge step', f: v => Math.max(1, Math.floor(v.mem / v.buf) - 1) * v.mem, u: 'B', n: 'Beyond this, the buffers get too small and you need a second merge step.' },
      { l: 'Hours on one machine', f: v => 4 * v.size / v.disk / 3600, u: 'hours', n: 'All data goes over the disk four times: read, write runs, read runs, write the result.' },
      { l: 'Size of one range, with 10 ranges per machine', f: v => v.size / (v.m * 10), u: 'B', n: 'If this fits into memory, each range can be sorted without runs.' },
      { l: 'Data sent between machines', f: v => v.size * (v.m - 1) / v.m, u: 'B', n: 'Nearly everything moves, because a record seldom starts on the right machine.' },
      { l: 'Minutes on all machines, if nothing goes wrong', f: v => 4 * v.size / v.m / v.disk / 60, u: 'minutes', n: 'The same work for the disks, divided by the number of machines.' }
    ],
    so: `At the default numbers, one machine makes 125 runs. In the merge, each run gets about 63 MB of memory, far above the 8 MB that a disk needs to be efficient, so <b>one merge step is enough</b>. The time is about 2.2 hours, and it depends only on the disk. Faster sorting code would hardly change it. With 20 machines it is about 7 minutes plus the network. Now move the memory slider: the time does not change, because more memory does not mean fewer trips to the disk.`
  },
  api: [
    { sig: `sort(inputFiles, outputDir, {\n  key: line => line.slice(0, 10),\n  memoryBytes: 8e9,\n  tempDir: "/fast-disk/tmp"\n})`, d: `The version for one machine. Memory is a parameter and not a guess. The temporary folder needs as much free space as the input.` },
    { sig: `POST /sort-jobs\n{ "input": "s3://logs/2027-06/", "output": "s3://sorted/2027-06/",\n  "key": { "start": 0, "length": 10 }, "ranges": 200 }\n-> 202 { "jobId": "j-17" }`, d: `The distributed version. It takes minutes, so it answers at once with a job id.` },
    { sig: `GET /sort-jobs/j-17\n-> { "phase": "sorting ranges", "done": 143, "of": 200, "slowest": "range-88" }`, d: `Progress. It shows the slowest range, because this is the one that decides when you are finished.` },
    { sig: `output: part-000, part-001, ... part-199, _DONE`, d: `Read in this order, the files form one sorted list. The empty file <code>_DONE</code> is written last. Without it, the result is not complete.` }
  ],
  data: [
    { t: 'run', store: 'A file on the local disk', cols: [['records', 'sorted by key'], ['count', 'number', 'To check that nothing got lost'], ['checksum', 'number', 'Finds damaged files']], why: `It is written once, from start to end, and read once, from start to end. Exactly what disks like.` },
    { t: 'heap entry', store: 'Memory, one for each run', cols: [['key', 'bytes'], ['run_number', 'int', 'Breaks ties, which makes the sort stable'], ['record', 'the rest of the line']], why: `125 entries are enough to sort a terabyte. The heap always has the smallest one on top.` },
    { t: 'range boundaries', store: 'A small file, sent to all machines', cols: [['number', '1 to 199'], ['key', 'the first key of the next range']], why: `199 keys define 200 ranges. Every machine must use exactly the same list, or records end up in two places.` },
    { t: 'task list', store: 'Memory of the coordinator, saved to disk', cols: [['task', 'split part 7, or sort range 88'], ['state', 'waiting, running, done'], ['machine', 'text'], ['started_at', 'timestamp', 'To notice slow ones'], ['output', 'file name']], why: `If a machine dies, we repeat its tasks and not the whole job.` }
  ],
  evolve: [
    { n: 'Load everything and call sort()', how: `Read all lines into a list, sort it, write it. Please do this whenever the data fits in memory. It is three lines long and has no bugs.`, breaks: `With 1 TB and 8 GB, the program is killed. If the system uses the disk as extra memory, it jumps around for each comparison and would need weeks.` },
    { n: 'Sort pieces, then merge two at a time', how: `Make 125 sorted runs of 8 GB each. Merge them in pairs: 125 become 63, then 32, 16, 8, 4, 2, and 1.`, breaks: `That is seven rounds, and each round reads and writes the whole terabyte. It takes about 9 hours, when the sorting itself was the small part.` },
    { n: 'Merge all runs in one step', how: `Open all 125 runs at once and always take the smallest first record. A heap finds it in about 7 comparisons. Now everything is read and written only twice.`, breaks: `About 2.2 hours, close to the limit of the disk. To be faster, you need more disks, which means more machines.` },
    { n: 'Split between machines by position', how: `Each of 20 machines takes 50 GB of the input, sorts it, and one machine merges the 20 results.`, breaks: `The last step sends 1 TB through one machine. You are back at more than an hour, and 19 machines are watching.` },
    { n: 'Split between machines by key range', how: `First look at a small sample to find boundaries that give ranges of equal size. Send each record to the machine that owns its range. Each range is sorted alone, and no merging is needed at the end.`, breaks: `It is as fast as the slowest range. Very frequent keys and slow machines are what you fight from now on.` }
  ],
  diagram: {
    nodes: [
      { id: 'in', l: 'Input files,\n1 TB', kind: 'blob', c: 0, r: 2, d: `The unsorted data in object storage, seen as many parts of 128 MB.`, x: `Nothing works without it. It is never changed, so the job can always be started again.` },
      { id: 'co', l: 'Coordinator', kind: 'service', c: 0, r: 0, d: `Takes the sample, calculates the boundaries, gives out tasks and watches for slow or dead machines. No data flows through it.`, x: `Running tasks finish, but no new ones start. It saves its task list, so a restarted coordinator continues from there.` },
      { id: 'p1', l: 'Splitter 1', kind: 'worker', c: 1.3, r: 1, d: `Reads a part of the input, finds the range of each record by binary search, and collects records per range.`, x: `The coordinator gives its parts to another machine. Its finished pieces were on its disk, so they are made again too.` },
      { id: 'p2', l: 'Splitter 2', kind: 'worker', c: 1.3, r: 3, d: `Does the same with other parts. Splitters never talk to each other. All they share is the list of boundaries.`, x: `Its parts of the input go to another machine, which splits them again.` },
      { id: 'ld', l: 'Its local disk,\n200 pieces', kind: 'blob', c: 1.3, r: 0, d: `The pieces are saved here first. If a sorter dies, its replacement can fetch the same pieces again.`, x: `The parts of the input on this machine must be split again.` },
      { id: 'r1', l: 'Sorter for\nrange 1: A to B', kind: 'worker', c: 2.7, r: 1, d: `Collects the pieces of its range from all splitters. About 5 GB, so it can sort them in memory.`, x: `Another machine fetches the pieces and starts this one range again. All finished ranges stay.` },
      { id: 'sp', l: 'Second copy of\na slow task', kind: 'worker', c: 2.7, r: 2, d: `Near the end, the coordinator starts the last unfinished ranges a second time on free machines. The first one to finish wins.`, x: `No harm. The original is still running.` },
      { id: 'r2', l: 'Sorter for\nrange 88', kind: 'worker', c: 2.7, r: 3, d: `The same for another range. Each machine works on about 10 ranges, one after the other.`, x: `Range 88 starts again on another machine. Finished ranges stay.` },
      { id: 'sd', l: 'Runs on disk,\nif needed', kind: 'blob', c: 2.7, r: 4, d: `If a range is larger than the memory, the sorter uses runs and a merge, exactly like the version for one machine.`, x: `This range starts again on another machine.` },
      { id: 'out', l: 'Output: 200\nsorted files', kind: 'blob', c: 4, r: 2, d: `Each sorter writes a temporary file and renames it at the end. File 1 is completely before file 2, so nothing has to be merged.`, x: `Sorters wait and try again. The job is complete only when all 200 files are there.` }
    ],
    edges: [['in', 'co', 'sample'], ['co', 'p1', 'boundaries'], ['in', 'p1', 'read part'], ['in', 'p2', 'read part'], ['p1', 'ld', 'save pieces'], ['p1', 'r1'], ['p1', 'r2'], ['p2', 'r1'], ['p2', 'r2'], ['p1', 'sp', '', 1], ['r2', 'sd', 'too large'], ['r1', 'out', 'write'], ['r2', 'out', 'write'], ['sp', 'out', 'or this one', 1]],
    flows: [
      { n: 'Sort with many machines', steps: [['in', 'co', 'The coordinator reads 200,000 random keys. That is about 2 MB.'], ['co', 'p1', 'It sorts them and takes every 1,000th as a boundary. All splitters get the same 199 keys.'], ['in', 'p1', 'Each splitter reads its parts of the input.'], ['p1', 'ld', 'For each record it finds the range and saves it in one of 200 pieces.'], ['p1', 'r1', 'The sorter of range 1 fetches "its" piece from every splitter.'], ['r1', 'out', 'It sorts 5 GB and writes file 1. It does not need to wait for any other range.']] },
      { n: 'One machine is slow', steps: [['p2', 'r2', '197 of 200 ranges are done. Range 88 is on a machine with a bad disk, ten times slower than normal.'], ['co', 'p1', 'The coordinator sees that range 88 takes far longer than the average. It starts it again elsewhere.'], ['p1', 'sp', 'The second copy fetches the same pieces, which are still on the disks of the splitters.'], ['sp', 'out', 'It finishes first and renames its file to part-087. The slow one is stopped, and its file is deleted.']] },
      { n: 'A range is too large', steps: [['p1', 'r2', 'Range 88 has 20 GB and not 5, because one key is very common.'], ['r2', 'sd', 'The sorter fills its memory, sorts, and writes a run. It does this three times.'], ['r2', 'sd', 'Then it merges the three runs with a heap, reading each from start to end.'], ['r2', 'out', 'The file is correct, only later than the others.']] }
    ]
  },
  deep: [
    { t: 'The merge: sorting a terabyte with 125 entries in memory', h: `<p>Each run is already sorted. So the smallest record of all must be the <b>first</b> one of some run. Compare the first records, take the smallest, move forward in that run, repeat.</p><p>Comparing 125 candidates for each of 10 billion records would be slow. A <b>min-heap</b> keeps the smallest on top and needs only about log<sub>2</sub>(125), so 7 comparisons, for each record.</p><p>Three details make the difference between a correct idea and a fast program:</p><ul><li><b>Never read one record at a time.</b> Read 63 MB from a run and serve records from memory. When it is empty, read the next 63 MB. Between two reads the disk may have to jump, but each read is long, so it hardly matters.</li><li><b>Also collect the output</b> and write it in large blocks.</li><li><b>Break ties by the run number.</b> If run 3 was made from earlier input than run 9, then for equal keys run 3 goes first. This makes the sort stable, for free.</li></ul><p>How large can the input be? With 8 GB of memory and 8 MB per run, about 1,000 runs can be open, each 8 GB long. That is about 8 TB with a single merge step. Double the memory and it becomes four times as much, because you get twice as many runs and each is twice as long.</p>`, code: `function mergeRuns(runs, write) {   // runs[i].next() -> record or null
  const heap = new MinHeap((a, b) =>
    compare(a.rec.key, b.rec.key) || a.run - b.run); // tie: earlier run first

  runs.forEach((r, i) => {
    const rec = r.next();
    if (rec) heap.push({ rec, run: i });
  });
  while (heap.size > 0) {
    const { rec, run } = heap.pop();
    write(rec);                     // collected, written in large blocks
    const following = runs[run].next();
    if (following) heap.push({ rec: following, run });
  }
}` },
    { t: 'Why the number of passes is everything', h: `<p>Comparing two keys takes a few billionths of a second. Reading 1 TB takes more than half an hour at 500 MB a second. So do not count comparisons, as in an algorithms course. <b>Count how often all the data goes over the disk.</b></p><table><thead><tr><th>Method</th><th>Reads and writes of all data</th><th>Time</th></tr></thead><tbody><tr><td>Runs, then merging in pairs</td><td>2 + 7 × 2 = 16</td><td>8.9 hours</td></tr><tr><td>Runs, then one large merge</td><td>2 + 2 = 4</td><td>2.2 hours</td></tr></tbody></table><p>But a wider merge is not always better. Each open run needs a buffer. If you open 10,000 runs with 8 GB, each gets 0.8 MB. On an old spinning disk, a jump takes about 10 ms, and reading 0.8 MB takes about 5 ms. The disk then spends most of its time jumping. In that case, two merge steps with large buffers are faster than one with tiny ones. On an SSD, jumps are cheap, so the limit is much further away.</p><p>Cheap improvements in order of effect: compress the runs, because less data on the disk is less time. Read and write at the same time as you sort, with a second thread. Put temporary files on a different disk from the input.</p><p>Also see [[latency-throughput]].</p>` },
    { t: 'Sampling: cutting equal pieces without knowing the data', h: `<p>You want 200 ranges with about 5 GB each. If you cut the alphabet into equal parts, the range with "S" is huge and the one with "X" is empty. You need boundaries that follow the data. But to know the data exactly, you would have to sort it first.</p><p>The way out is a <b>random sample</b>. Take 200,000 keys from random places, sort them in memory, and use every 1,000th one as a boundary. If 3% of all names begin with "Sm", about 3% of the sample do too, so this part gets more boundaries. With 1,000 samples per range, most ranges are within about 3% of the same size. With only 10 per range, differences of 30% and more are normal.</p><p>Two ways to get this wrong:</p><ul><li><b>Sampling only the beginning of the files.</b> If the input is partly sorted, for example by date, you see only the oldest keys, and nearly everything lands in the last range.</li><li><b>One very frequent key.</b> If 20% of all records have the key "unknown", they must all be in one range, whatever the boundaries are. The fix is a longer key for comparing: key, then file number, then line number. Now no two records are equal, and the many "unknown" can be cut into 40 ranges. The order is still correct, and stable too.</li></ul><p>Hadoop's TeraSort, which was written for a sorting competition, works this way: sample, choose boundaries, then sort each range alone. See [[sharding]].</p>` },
    { t: 'The slowest machine decides', h: `<p>If 199 ranges take 2 minutes and one takes 20, your job takes 20 minutes. Such a slow task is called a <b>straggler</b>. With hundreds of machines, there is nearly always one: a disk that is dying, or a neighbour that uses the processor.</p><p>Distinguish two causes, because the cures are opposite:</p><ul><li><b>The machine is slow.</b> Start the same task again elsewhere and take whichever finishes first. Google's MapReduce paper calls these backup tasks. Their sort took 44% longer when they were switched off, and they cost only a few per cent more work, since they start only near the end.</li><li><b>The task is too large.</b> A second copy is just as slow. Only better boundaries help, or a longer key.</li></ul><p>Look at the number of bytes, and you know which one it is.</p><p>Having more ranges than machines helps as well. With exactly 20 ranges, a slow machine delays everything by its full share. With 200 ranges, a slow machine finishes 4, while the others take the rest of its work.</p><p>Two copies of the same task can finish in the same second. So each writes to its own temporary file and renames it at the end. A rename is all or nothing, so readers never see half a file. In object storage, where renaming does not exist, a finished upload appears as a whole in the same way. See [[idempotency]].</p>` },
    { t: 'First ask whether you need to sort', h: `<p>A senior engineer gets more from this question than from any merge algorithm.</p><ul><li><b>"The 100 largest."</b> Go through the data once, with a heap of 100 entries. Each machine sends its 100, and one machine picks the best. No terabyte moves. See [[q:top-k|top K]].</li><li><b>"Count per customer."</b> Equal keys must meet, but not in order. Split by a hash of the key and count in memory.</li><li><b>"Remove duplicates."</b> Also hashing.</li><li><b>"Find a record quickly."</b> You want an index.</li><li><b>"Read by date, every day."</b> Store data by day from the beginning, and each part is small.</li></ul><p>When you do need it, do not write it yourself for daily work. The <code>sort</code> command on Linux is an external merge sort: <code>LC_ALL=C sort -S 8G -T /fast-disk big.txt</code> does what this page describes. PostgreSQL does the same when a query sorts more than <code>work_mem</code> allows, and <code>EXPLAIN ANALYZE</code> then says "external merge". For many machines, Spark has it ready.</p><p>That <code>LC_ALL=C</code> matters. Without it, the order depends on the language settings of the machine. Two machines with different settings would disagree about the boundaries, and the result would be wrong without any error.</p>` }
  ],
  decisions: [
    { q: `How do we merge 125 runs?`, options: [{ n: 'In pairs, seven rounds', good: 'Very simple. Needs almost no memory.', bad: 'All data goes over the disk 14 more times.' }, { n: 'All at once with a heap', good: 'One round.', bad: 'Every run needs its own buffer in memory.' }], pick: 1, why: `We have 63 MB for each run, and 8 MB would be enough. So the disadvantage does not touch us.`, flip: `With many thousands of runs and spinning disks, do it in two rounds, merging about 100 runs at a time.` },
    { q: `How do we divide the work between machines?`, options: [{ n: 'By position, and merge at the end', good: 'No sample needed. Always equal parts.', bad: 'The final merge runs on one machine.' }, { n: 'By key range', good: 'The result is finished without a final merge.', bad: 'Needs good boundaries. All data crosses the network.' }, { n: 'By hash of the key', good: 'Even pieces without a sample.', bad: 'The order between the pieces is lost.' }], pick: 1, why: `It is the only one where all 20 machines work until the end and the result is in complete order.`, flip: `If you only need equal keys together, use the hash. With two or three machines, a final merge is acceptable.` },
    { q: `How many ranges?`, options: [{ n: 'One for each machine, 20', good: 'Few files. Little to manage.', bad: 'One slow machine or one large range delays everything.' }, { n: 'Ten for each machine, 200', good: 'Work can be balanced. Each range fits in memory.', bad: 'More small pieces and more files.' }, { n: 'Thousands for each machine', good: 'Perfect balance.', bad: 'Millions of tiny pieces, so the disks jump around again.' }], pick: 1, why: `5 GB fits into our 8 GB, and a lost task costs only a minute or two.`, flip: `If the output must be a few large files, use fewer ranges and accept sorting with runs.` },
    { q: `Do splitters save their pieces, or send them directly?`, options: [{ n: 'Save to local disk first', good: 'A failed sorter can fetch them again.', bad: 'One more write and read.' }, { n: 'Send directly', good: 'Faster when nothing fails.', bad: 'One dead sorter means splitting everything again.' }], pick: 0, why: `With 20 machines and a job of some minutes, failures are rare, but backup tasks also need these pieces. That makes it worth it.`, flip: `For a short job on few, reliable machines, send directly and start again if something breaks.` }
  ],
  failures: [
    { if: `The program for one machine crashes after making 90 of 125 runs.`, then: `Without preparation, 90 runs are wasted. Write down each finished run in a small list: file name, part of the input, checksum. After the restart, continue with run 91.` },
    { if: `The temporary disk is full in the middle.`, then: `You need free space equal to the input for the runs, and again for the output. Check this before starting. Failing in the first second is much nicer than failing after two hours.` },
    { if: `A machine dies in the distributed version.`, then: `Its unfinished ranges start again elsewhere. If it was also a splitter, its saved pieces are gone, so its parts of the input are split again. Files that are already in the output stay valid.` },
    { if: `One range is four times as large as the others.`, then: `It does not fit into memory, so the sorter uses runs and a merge. The job is correct, but late. Compare the bytes of all ranges after splitting, and cut a large one into several before sorting starts.` },
    { if: `One record is cut in half at the border between two input parts.`, then: `Both readers see nonsense. The rule: a reader skips the first incomplete line of its part and reads beyond the end to finish its last line. So each line belongs to exactly one reader.` },
    { if: `The result has 9,999,999,998 records in place of 10 billion.`, then: `Nobody would see it by looking. Compare the count and a checksum that does not depend on the order, such as the sum of the hashes of all records, before and after. Only then write <code>_DONE</code>.` }
  ],
  mistakes: [
    { m: `Filling 8 GB of memory with 8 GB of file data.`, fix: `Objects in memory are often two to four times as large as the text in the file. Measure it, or sort an array of raw bytes with small pointers to the records.` },
    { m: `Counting comparisons to estimate the time.`, fix: `Count how often the data is read and written. The disk is the slow part.` },
    { m: `Reading one line at a time from each of the 125 files.`, fix: `Use large buffers. Otherwise the disk jumps between files billions of times.` },
    { m: `Splitting the key space into equal parts.`, fix: `Real data is never even. Take a random sample and let it choose the boundaries.` },
    { m: `Merging everything on one machine at the end.`, fix: `Split by range, so that the files are already in order.` },
    { m: `Sorting a terabyte to find the ten largest.`, fix: `Ask what the result is used for. A heap with ten entries does it in one pass.` }
  ],
  lld: {
    zoom: `We open a <b>Sorter for one range</b>. It is the box where the one-machine design and the many-machine design meet: it fetches its pieces from all splitters, sorts them in memory when they fit (5 GB in 8 GB, the normal case) or with runs and a heap when they do not (the 20 GB range), checks that nothing was lost, and publishes its file in one atomic step so that a backup copy can never leave half a file. The splitters, the coordinator and the storage stay outside, behind small interfaces. The heap merge is the deep dive's idea, here in Java with a memory budget counted in bytes.`,
    flow: [
      `The coordinator gives a <code>RangeTask</code>: range 88, the URIs of its piece on every splitter, the number of records the splitters say they sent, and the output name <code>part-087</code>.`,
      `<code>RangeSorter.run</code> opens an <code>ExternalSorter</code> with a memory budget in bytes, and a temporary output file from <code>OutputSink</code> with a name unique to this attempt.`,
      `It streams each piece from <code>PieceSource</code>. Every <code>Line</code> goes into an <code>OrderFreeChecksum</code> and into <code>sorter.add</code>.`,
      `<code>ExternalSorter.add</code> counts the bytes the record really uses in memory. When the budget is full, it sorts the buffer and writes it as one run through <code>RunStore</code>, a single long write.`,
      `<code>sorter.sorted()</code> returns an iterator. If nothing was spilled, it is the sorted buffer. Otherwise the last buffer becomes a run too, the budget is divided between the runs, and a <code>MergeIterator</code> with a heap gives records in order.`,
      `Each record is checked against the previous one, written to the temporary file and added to a second checksum. If count and checksum match the input, <code>temp.commit()</code> renames it to <code>part-087</code>.`,
      `Closing the sorter deletes its runs. Closing an uncommitted temporary file deletes it, so a failed attempt leaves nothing behind.`
    ],
    classes: [
      { n: 'RangeSorter', kind: 'class', role: `One task from start to finish: fetch, sort, check, publish. It holds no state between tasks, so a machine can run its ten ranges one after another.`, has: ['PieceSource pieces', 'RunStore runs', 'OutputSink out', 'long memoryBudget'], does: ['void run(RangeTask task)'] },
      { n: 'RangeTask', kind: 'record', role: `What the coordinator hands out. <code>expectedCount</code> is the sum the splitters reported, so lost pieces are noticed before sorting.`, has: ['int range', 'List<URI> pieces', 'long expectedCount', 'String outputName'] },
      { n: 'Line', kind: 'record', is: 'Comparable&lt;Line&gt;', role: `One line. <code>seq</code> is its position in the input (file number and line number). Ordering by key, then <code>seq</code>, is the deep dive's "longer key": the sort is stable and no two records are equal.`, has: ['byte[] key', 'long seq', 'byte[] body'], does: ['int compareTo(Line o)', 'long memoryBytes()'] },
      { n: 'ExternalSorter', kind: 'class', is: 'AutoCloseable', role: `The one-machine algorithm: fill memory, sort, spill a run, and at the end merge. It never holds more than its budget, whatever the input size.`, has: ['long budgetBytes', 'RunStore runs', 'List<Line> buffer', 'List<RunId> spilled', 'long used'], does: ['void add(Line r)', 'Iterator<Line> sorted()', 'void close()'] },
      { n: 'MergeIterator', kind: 'class', is: 'Iterator&lt;Line&gt;', role: `The heap over the first record of every run. Each <code>next()</code> costs about log<sub>2</sub>(runs) comparisons and usually no disk access, because readers serve from large buffers.`, has: ['List<RunReader> runs', 'PriorityQueue<Head> heap'], does: ['boolean hasNext()', 'Line next()'] },
      { n: 'RunStore', kind: 'interface', role: `Temporary runs on the local disk. A <code>RunReader</code> reads in blocks of the given size (63 MB at our numbers) and returns <code>null</code> at the end.`, does: ['RunId write(List<Line> sorted)', 'RunReader open(RunId id, long bufferBytes)', 'void delete(List<RunId> ids)'] },
      { n: 'OrderFreeChecksum', kind: 'class', role: `Counts records and adds up a 64-bit hash of each. Addition does not care about order, so "before sorting" and "after sorting" must give the same two numbers.`, has: ['long count', 'long sum'], does: ['void add(Line r)', 'long count()', 'boolean sameAs(OrderFreeChecksum other)'] },
      { n: 'OutputSink', kind: 'interface', role: `Where finished ranges go. <code>Temp</code> is <code>AutoCloseable</code>: <code>write</code>, <code>commit</code> (rename, or complete the upload), and <code>close</code> deletes it if it was never committed. Its <code>close()</code> declares no checked exception, so try-with-resources stays short.`, does: ['Temp createTemp(String finalName)', 'Temp: void write(Line r), void commit(), void close()'] },
      { n: 'PieceSource', kind: 'interface', role: `Fetches one splitter's piece for this range, from its local disk or, in the spot-machine twist, from object storage.`, does: ['Stream<Line> read(URI piece)'] }
    ],
    patterns: [
      { p: '[[behavioural-patterns|Iterator]]', where: 'ExternalSorter.sorted() and MergeIterator', why: `The caller gets "the next record in order" and never knows whether the data came from memory or from 4 runs on disk. That is what lets the same <code>RangeSorter</code> handle the normal 5 GB range and the 20 GB one.` },
      { p: 'Try-with-resources (scoped cleanup)', where: 'ExternalSorter and OutputSink.Temp', why: `A failed or cancelled backup copy must leave no runs and no half file. Cleanup in <code>close()</code> runs on every path, including exceptions. See [[error-handling]].` },
      { p: 'Atomic commit by rename', where: 'OutputSink.Temp.commit()', why: `Two copies of range 88 can finish in the same second. Each writes its own temporary file, and the rename is all or nothing, so readers see either no <code>part-087</code> or a complete one.` }
    ],
    code: { lang: 'Java 21', src: `public record Line(byte[] key, long seq, byte[] body) implements Comparable<Line> {
  @Override public int compareTo(Line o) {
    int c = Arrays.compareUnsigned(key, o.key);         // raw bytes: no language settings
    return c != 0 ? c : Long.compare(seq, o.seq);       // input position: stable, never equal
  }
  public long memoryBytes() { return key.length + body.length + 64; }  // headers count too
}

public final class ExternalSorter implements AutoCloseable {
  private static final long MIN_READ = 8L << 20;        // 8 MB: below this the disk mostly seeks
  private final long budgetBytes;
  private final RunStore runs;
  private final List<Line> buffer = new ArrayList<>();
  private final List<RunId> spilled = new ArrayList<>();
  private long used;

  public ExternalSorter(long budgetBytes, RunStore runs) { this.budgetBytes = budgetBytes; this.runs = runs; }

  public void add(Line r) {
    buffer.add(r);
    used += r.memoryBytes();
    if (used >= budgetBytes) spill();                   // memory full: becomes one run
  }

  private void spill() {
    buffer.sort(null);                                  // natural order, Line.compareTo
    spilled.add(runs.write(buffer));                    // one long sequential write
    buffer.clear();
    used = 0;
  }

  public Iterator<Line> sorted() {
    if (spilled.isEmpty()) { buffer.sort(null); return buffer.iterator(); }  // it all fitted
    if (!buffer.isEmpty()) spill();
    long perRun = budgetBytes / (spilled.size() + 1);   // one more buffer for the output
    if (perRun < MIN_READ)
      throw new IllegalStateException(spilled.size() + " runs: needs a second merge round");
    List<RunReader> readers = spilled.stream().map(id -> runs.open(id, perRun)).toList();
    return new MergeIterator(readers);
  }

  @Override public void close() { runs.delete(spilled); }
}

public final class MergeIterator implements Iterator<Line> {
  private record Head(Line rec, int run) {}
  private final List<RunReader> runs;
  private final PriorityQueue<Head> heap = new PriorityQueue<Head>(Comparator.comparing(Head::rec));

  public MergeIterator(List<RunReader> runs) {
    this.runs = runs;
    for (int i = 0; i < runs.size(); i++) {
      Line first = runs.get(i).next();
      if (first != null) heap.add(new Head(first, i));
    }
  }

  @Override public boolean hasNext() { return !heap.isEmpty(); }

  @Override public Line next() {
    Head h = heap.poll();                               // the smallest first record of all runs
    if (h == null) throw new NoSuchElementException();
    Line following = runs.get(h.run()).next();        // usually from memory, not the disk
    if (following != null) heap.add(new Head(following, h.run()));
    return h.rec();
  }
}

public final class RangeSorter {
  private final PieceSource pieces;
  private final RunStore runs;
  private final OutputSink out;
  private final long memoryBudget;

  public RangeSorter(PieceSource p, RunStore r, OutputSink o, long memoryBudget) {
    pieces = p; runs = r; out = o; this.memoryBudget = memoryBudget;
  }

  public void run(RangeTask task) {
    try (ExternalSorter sorter = new ExternalSorter(memoryBudget, runs);
         OutputSink.Temp temp = out.createTemp(task.outputName())) {   // unique per attempt
      OrderFreeChecksum in = new OrderFreeChecksum(), written = new OrderFreeChecksum();
      for (URI piece : task.pieces())
        try (Stream<Line> records = pieces.read(piece)) {
          records.forEach(r -> { in.add(r); sorter.add(r); });
        }
      if (in.count() != task.expectedCount())
        throw new IllegalStateException("range " + task.range() + " lost records on the way");
      Line prev = null;
      for (Iterator<Line> it = sorter.sorted(); it.hasNext(); ) {
        Line r = it.next();
        if (prev != null && prev.compareTo(r) > 0) throw new IllegalStateException("not in order");
        temp.write(r);
        written.add(r);
        prev = r;
      }
      if (!written.sameAs(in))
        throw new IllegalStateException("range " + task.range() + " changed records");
      temp.commit();                                    // rename to part-087: all or nothing
    }                                                   // close: runs and any unfinished temp deleted
  }
}` },
    conc: `<p>Inside one task there is one thread, and that is deliberate: sorting and merging are limited by the disk, not by the processor, so more threads on the same data would add locks and gain little. <code>ExternalSorter</code> and <code>MergeIterator</code> are not thread-safe and say so.</p><p>A machine runs a few tasks at once, each with its own <code>RangeSorter</code> call, its own sorter and its own share of memory: with 2 tasks, each gets 4 GB. Nothing is shared between them except the disk.</p><p>Across machines, two copies of range 88 may run at the same time. They share nothing: different machines, different temporary names. They meet only at the rename. Because <code>seq</code> makes the order total, both copies produce <b>exactly the same bytes</b>, so even if both renames succeed, the file is correct. The coordinator records which attempt finished first and stops the other.</p><p>One useful extra thread: inside a <code>RunReader</code>, a background reader can fill the next 63 MB block while the merge uses the current one, handing it over through a queue of size one.</p>`,
    extend: `<p>The first twist, 100 MB of memory, makes <code>sorted()</code> throw "needs a second merge round". The extension is a loop: while there are too many runs, merge groups of about 12 into one longer run, then merge those. It stays inside <code>ExternalSorter</code>; <code>RangeSorter</code> does not change. The spot-machine twist is a different <code>PieceSource</code> that reads from object storage. The large-records twist is a <code>Line</code> whose body is a pointer, with a final pass that fetches the bodies.</p><p>This is [[solid]]'s single responsibility at work: storage, fetching, sorting and publishing are separate. What we did not build: a generic <code>Comparator</code> parameter. The key is raw bytes by contract, and a pluggable comparison is exactly how two machines end up with different orders.</p>`,
    test: `<p>The deep dive's advice is the core: tiny memory. Build <code>ExternalSorter</code> with a budget of 1 KB and an in-memory <code>RunStore</code>, so 10,000 records make dozens of runs in milliseconds.</p><ul><li>The output equals <code>Collections.sort</code> of the same input.</li><li>Equal keys keep their input order.</li><li>No spill when everything fits; spills when it does not.</li><li>Too many runs for the budget throws the "second merge round" error.</li><li><code>close()</code> deletes every run, also after an exception.</li></ul><p>For <code>RangeSorter</code>: a <code>PieceSource</code> that loses one record must fail the task; a sink that records calls must see no commit when anything fails. Then a property test with random keys, empty pieces and one giant record. Finally, an end-to-end run on real disk with 1 GB of data and <code>LC_ALL=C sort</code> as the reference.</p>`
  },
  twists: [
    { q: `Now each machine has only 100 MB of usable memory.`, a: `Go back to Size. One machine now makes about 10,000 runs of 100 MB. In one merge, each run would get a buffer of only 10 KB, far below the 8 MB a disk needs, so the disk would jump around all the time. The pick "all at once with a heap" flips to several rounds, as that decision's flip said. With 8 MB buffers only about 12 runs fit at once, so it takes four rounds, each reading and writing the whole terabyte: the time grows from about 2.2 hours to about 5.5. On SSDs, where 1 MB reads are already efficient, about 100 runs fit and two rounds are enough. Longer runs by replacement selection also help. The heap, the run files and stability stay.` },
    { q: `Now the 20 machines are cheap spot machines, and any of them may be taken away with two minutes' warning.`, a: `Go back to Break it. Failures are no longer rare: in a job of some minutes, losing one or two machines is normal. The pick "save to local disk first" is no longer enough, because the local disk leaves with the machine. Splitters write their pieces to shared object storage instead, so any new machine can fetch them. Tasks must be small, which the 200 ranges already give us. The coordinator runs on a normal machine that is never taken away, and saves its task list. When a warning arrives, a machine finishes or hands back its current task and takes no new one. Backup copies of slow tasks matter more. Sampling, key ranges and the heap merge stay.` },
    { q: `Now records vary from 100 bytes to 50 MB each, and only the 10-byte key decides the order.`, a: `Go back to Contract. Carrying whole records through every run and merge is now wasteful, and a few 50 MB records make buffers uneven. So sort pointers instead: for each record keep only the key, its position in the input and its length, about 26 bytes. These small entries go through the same runs and heap, and the input position settles equal keys, so stability is free. A last pass reads the records in the new order and writes them out. That pass jumps around the input, which disks dislike, but it pays off exactly because records are large: each jump reads megabytes in one stretch. In the distributed version, send key and pointer to the range owner. Sampling and ranges stay.` }
  ],
  pitch: `One machine first. I read 8 gigabytes at a time, sort them in memory and write them to disk as a sorted run. For a terabyte that gives 125 runs. Then I open all of them, each with a buffer of about 60 megabytes, and a heap always gives me the smallest next record. The data goes over the disk four times, so it takes about 2.2 hours, and the disk is the limit. To be faster I use 20 machines. I take a random sample of keys to find boundaries for 200 ranges of about equal size. Every machine sends each record to the owner of its range, and each range is sorted alone. The files are then in order, with no final merge. That is about 7 minutes plus the network. The risks are very common keys, which I split with a longer key, and slow machines, where I start the last tasks a second time.`,
  asks: [
    { q: `Why not let the system use the disk as memory and call sort()?`, a: `Because a normal sort jumps around in memory. If that memory is really the disk, each jump is a disk access. External sorting is the same work, rearranged so that the disk only reads and writes in long stretches.` },
    { q: `Does more memory make it faster?`, a: `Only until one merge step is enough. From 100 megabytes to 8 gigabytes it helps, because it saves a merge step. From 8 to 64 it changes little, because the data still goes over the disk four times. If everything fits in memory, it drops to two.` },
    { q: `Can you make longer runs with the same memory?`, a: `Yes, with a method called replacement selection. You put records into a heap, write the smallest, and read a new one in its place. If the new one is not smaller than the last one written, it can still join the current run. On random data, runs become about twice as long. It helped with tapes. Today simple sorting of blocks is usually faster, because it uses the processor's cache better.` },
    { q: `How many samples do you need?`, a: `It depends on the number of ranges and not on the size of the data. About 1,000 per range gives differences of around 3%. I would rather spend effort on really random positions than on more samples.` },
    { q: `What would change at 100 terabytes?`, a: `The design stays. I would use more machines and more ranges, so that a range still fits in memory. The network becomes important, because nearly everything crosses it. And failures are no longer rare, so repeating single tasks has to work well.` },
    { q: `What if new data arrives every day?`, a: `I would not sort everything again. I sort only the new day and merge it with the sorted rest, which is one pass. If I continue this thought, with small sorted files and merging in the background, I have invented the LSM tree that many databases use.` },
    { q: `How do you test it?`, a: `With tiny memory. I set the limit to 1 megabyte and sort 100 megabytes, so that all the difficult parts run in a second. I include empty files, equal keys, one giant record and a last line without an end. Then I compare with the normal sort command.` }
  ],
  quiz: [
    { q: `You sort 100 GB with 4 GB of memory. How many runs are there?`, o: ['4', '25', '100', '400'], a: 1, why: `Each run is one memory full of data: 100 / 4 = 25. Then 25 runs are merged in one step.` },
    { q: `Why is one large merge better than many merges in pairs?`, o: ['It needs far fewer comparisons of keys', 'It uses less memory', 'All data is read and written fewer times', 'It is easier to program and to test well'], a: 2, why: `The number of comparisons is about the same. The disk work is what falls, from seven rounds to one.` },
    { q: `Your program is 20% busy with the processor and 100% busy with the disk. What helps most?`, o: ['A faster sorting algorithm', 'More processor cores', 'A larger heap', 'Compressing the runs'], a: 3, why: `The disk is the limit. Compression means fewer bytes on the disk, and it uses the processor time that you have left over.` },
    { q: `Why take a random sample of the keys first?`, o: ['To find boundaries that give ranges of similar size', 'To check early that all of the data is valid', 'To sort the sample and skip sorting all the data', 'To count the records'], a: 0, why: `Real keys are not spread evenly. The sample shows where many keys are, and those places get more boundaries.` },
    { q: `One range takes ten times longer, and it also has ten times more bytes. You start a second copy elsewhere. What happens?`, o: ['The job finishes ten times sooner', 'The second copy is just as slow', 'The result has duplicates', 'The boundaries are corrected'], a: 1, why: `The machine is not the problem, the size is. Only a better cut helps. Second copies are for slow machines.` },
    { q: `You need the number of orders per customer from 1 TB of data. What is the cheapest way?`, o: ['A complete sort by customer, then counting', 'A heap with all orders', 'Split by a hash of the customer and count', 'An index on the date'], a: 2, why: `Equal customers must meet, but their order does not matter. Hashing brings them together, and you only keep one counter per customer.` }
  ],
  recap: [`When data does not fit in memory, count how often it goes over the disk, and forget about comparisons.`, `Long reads are fast and jumps are slow. Rearrange the work so that it is all long reads.`, `A heap over many sorted inputs sorts any amount of data with little memory. You will meet it again in databases and search engines.`, `A small random sample tells you enough about the whole to divide the work fairly.`, `With many machines, the slowest one decides. Make tasks small, and start late ones again elsewhere.`, `Compare counts and checksums before you say "done".`, `First ask whether a complete order is really needed.`],
  sources: [
    { t: 'Wikipedia: External sorting, with a worked example', u: 'https://en.wikipedia.org/wiki/External_sorting' },
    { t: 'Google: MapReduce paper, with the sort benchmark and backup tasks', u: 'https://research.google.com/archive/mapreduce-osdi04.pdf' },
    { t: 'Apache Hadoop: the TeraSort example', u: 'https://hadoop.apache.org/docs/r3.4.2/api/org/apache/hadoop/examples/terasort/package-summary.html' },
    { t: 'Python docs: heapq, with notes on heaps in disk sorts', u: 'https://docs.python.org/3/library/heapq.html' },
    { t: 'PostgreSQL docs: work_mem and sorting on disk', u: 'https://www.postgresql.org/docs/current/runtime-config-resource.html' }
  ]
});
