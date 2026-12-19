SD.q({
  id: 'collab-docs',
  story: `You and a friend are on the phone, each with a printed copy of the same letter. You say "add a word after word 12". At the same moment your friend says "cross out word 3". If you both follow the instructions exactly as spoken, your letters end up different, because after the crossing out, word 12 is now word 11. A collaborative editor is a careful secretary between you: every instruction gets a number, and is corrected for what happened just before it.`,
  core: `Everybody must see their own typing at once, without waiting for a server. So for a moment, each person has a slightly different document. The hard part is to make sure that <b>all copies become equal again</b>, with nobody's words lost, although the edits arrive in a different order on each screen.`,
  clarify: [
    { q: `Do people type in the same paragraph at the same moment, or mostly in different pages?`, a: `The same paragraph, at the same moment, with the cursors of the others visible.`, why: `This is the most demanding case. If people only rarely touch the same page, as in an encyclopedia, saving the whole page and checking for conflicts is enough.` },
    { q: `How many people can edit one document at once?`, a: `Up to 100 editing. Thousands may watch.`, why: `One document is small work for one server, even with 100 people. So a document never has to be split over machines. Only the large number of documents does.` },
    { q: `How long can somebody work offline?`, a: `Minutes are common (a train, a lift). Days are possible but rare.`, why: `Short gaps fit a design where a server puts edits in order. If days offline were normal, we would lean to a method that merges without a server (CRDT).` },
    { q: `Is it plain text, rich text, or blocks such as lists and tables?`, a: `Rich text first. We also want to understand the block style of Notion.`, why: `Moving a block, or changing its type, is a different kind of edit from typing a letter. It may follow a simpler rule.` },
    { q: `Do we need the history, and can people go back?`, a: `Yes. They can see who changed what, and restore an old version.`, why: `If we store every edit in order, history comes almost free. The document becomes the result of its edits, which is the idea of [[cqrs|event sourcing]].` },
    { q: `Can we ever lose an edit that was shown as saved?`, a: `No.`, why: `So the server must write an edit to disk before it confirms it. "Saved" is a promise.` }
  ],
  fr: [`Several people type in one document and see each other's changes as they happen.`, `All copies become identical when the typing stops.`, `Show who is here and where their cursor is.`, `Continue typing during a short loss of connection.`, `Show the history and restore an older version.`],
  out: [`Comments and suggestions (they attach to text in the same way as bold does)`, `Search over all documents (see [[q:search-engine|search engine]])`, `Export to Word or PDF`, `Images and attachments (see [[q:file-storage|file storage]])`],
  nfr: [
    { k: 'Own typing', v: 'Visible within one screen refresh, about 16 ms', why: 'The letter must appear before any server is asked. Typing that lags is unbearable.' },
    { k: 'Others\' typing', v: 'Under 300 ms for 95% of edits in the same region', why: 'It feels live. Above about a second, people start to type over each other.' },
    { k: 'Convergence', v: 'All copies equal once all edits have arrived', why: 'A correctness rule. If two screens differ for ever, people discuss different texts.' },
    { k: 'Durability', v: 'No confirmed edit is lost', why: 'The log must be on at least two machines before we say "saved".' },
    { k: 'Availability', v: '99.95%', why: 'About 4.4 hours a year. Short gaps are hidden, because people can keep typing locally.' }
  ],
  est: {
    inputs: [
      { k: 'ed', l: 'People editing at the same time, at peak', v: 5e6, min: 1000, max: 5e7 },
      { k: 'per', l: 'People in one document', v: 3, min: 1, max: 100 },
      { k: 'rate', l: 'Edit messages per person per second', v: 0.5, min: 0.1, max: 5 },
      { k: 'bytes', l: 'Bytes stored per edit message', v: 100, min: 30, max: 1000, u: 'B' },
      { k: 'conn', l: 'Connections one server can hold', v: 50000, min: 5000, max: 500000 }
    ],
    rows: [
      { l: 'Edit messages arriving per second', f: v => v.ed * v.rate, n: 'Letters typed close together travel in one message. People also pause to think.' },
      { l: 'Messages sent out to the others per second', f: v => v.ed * v.rate * Math.max(v.per - 1, 0.0001), n: 'Each edit goes to everyone else in that document.' },
      { l: 'Documents open at the same time', f: v => v.ed / v.per, n: 'Each is one unit of work that lives on one server.' },
      { l: 'Edits per second in one document', f: v => v.per * v.rate, n: 'Tiny. This is why one server can own a document.' },
      { l: 'Edit log per day', f: v => v.ed * v.rate / 3 * 86400 * v.bytes, u: 'B', n: 'Assumes that the average over 24 hours is a third of the peak.' },
      { l: 'Servers just to hold connections', f: v => v.ed / v.conn, u: 'servers', n: 'Add a third more, so that others can take over when some fail.' }
    ],
    so: `In total there are 2.5 million edits a second, which sounds frightening. <b>But each single document sees only 1.5 a second.</b> So the problem splits perfectly by document: give each open document to one server, let that server put its edits in order, and add servers as documents grow in number. The log grows by about 7 TB a day, so we also need a way to shorten old history.`
  },
  api: [
    { sig: `WS  /v1/docs/{docId}/live\nserver -> { "type": "init", "rev": 120, "snapshot": {...}, "people": [...] }`, d: `Opens a [[realtime|WebSocket]], a connection on which both sides can send at any time. The server first sends the current document and its revision number.` },
    { sig: `client -> { "type": "edit", "baseRev": 120, "opId": "ana-17",\n            "ops": [{ "insert": "L", "pos": 3 }] }\nserver -> { "type": "ack", "opId": "ana-17", "rev": 121 }`, d: `"I made this edit while looking at revision 120." The <code>opId</code> lets the server recognise an edit that is sent twice ([[idempotency]]).` },
    { sig: `server -> { "type": "edit", "rev": 122, "author": "ben",\n            "ops": [{ "insert": "!", "pos": 5 }] }`, d: `An edit by somebody else, already corrected so that it fits on revision 121.` },
    { sig: `client -> { "type": "cursor", "pos": 8 }`, d: `Cursor positions are passed on and never stored. If one is lost, the next one repairs it.` },
    { sig: `POST /v1/transactions          (Notion style, blocks)\n{ "ops": [{ "block": "b7", "set": { "type": "todo" } },\n          { "block": "b9", "move": { "parent": "b7", "after": "b8" } }] }\n-> 200`, d: `Several block changes that are accepted or refused together. Moving a block touches two parents, so it must be one unit.` },
    { sig: `PUT /v1/wiki/{pageId}          (Wikipedia style, whole page)\n{ "baseRevision": 9001, "text": "..." }\n-> 200 { "revision": 9002 }   or   409 { "current": 9005 }`, d: `Saves a complete page. <code>409 Conflict</code> means that somebody else saved in between and the texts could not be merged automatically.` }
  ],
  data: [
    { t: 'documents', store: 'PostgreSQL', cols: [['doc_id', 'uuid, primary key'], ['title', 'text'], ['owner_id', 'bigint'], ['head_rev', 'bigint', 'The last revision we know of']], why: `Small facts for lists and permission checks. The content is not here.` },
    { t: 'doc_edits', store: 'PostgreSQL or Cassandra, split by doc_id', cols: [['doc_id, rev', 'composite primary key', 'Two servers cannot both write revision 121'], ['op_id', 'text', 'Unique together with doc_id'], ['author_id', 'bigint'], ['ops', 'bytes'], ['created_at', 'timestamp']], why: `The source of truth. It is only added to and read in order for one document, which is cheap. The primary key is our safety net if two servers both think they own the document.` },
    { t: 'doc_snapshots', store: 'Object storage', cols: [['doc_id, rev', 'key'], ['content', 'bytes', 'The complete document at that revision']], why: `Opening a document must not replay 200,000 edits. Load the last snapshot and then the few edits after it.` },
    { t: 'blocks (Notion style)', store: 'PostgreSQL, split by workspace', cols: [['block_id', 'uuid, primary key'], ['type', 'varchar', 'text, todo, heading, page...'], ['properties', 'json', 'For example the text, or whether it is ticked'], ['children', 'uuid[]', 'Ordered'], ['parent_id', 'uuid', 'Used to find inherited permissions']], why: `A page is a tree of small records. Two people who work in different blocks change different rows, so most conflicts simply do not arise.` },
    { t: 'revisions (wiki style)', store: 'PostgreSQL', cols: [['rev_id', 'bigint, primary key'], ['page_id', 'bigint'], ['parent_rev', 'bigint'], ['author_id', 'bigint'], ['text_ref', 'text', 'Where the full text is stored']], why: `Every save is a full new version and nothing is overwritten. Comparing two versions, or going back, is easy.` }
  ],
  evolve: [
    { n: 'Save the whole page', how: `A text box and a Save button. The server overwrites the text. This is enough for one author.`, breaks: `Ana and Ben both open the page. Ana saves at 10:01, Ben at 10:02. Ben's text does not contain Ana's change, so hers is gone, and nobody gets a message.` },
    { n: 'Check the version when saving (the wiki way)', how: `Each save says which revision it started from. If someone saved in between, the server tries to merge the two texts by lines. If both changed the same lines, it shows a conflict page to the second person.`, breaks: `Good for an encyclopedia, where two people seldom edit one page in the same minute. With five people in one paragraph, nearly every save is a conflict.` },
    { n: 'Cut the page into blocks (the Notion way, first version)', how: `Each paragraph is its own record. Changes are sent as soon as you type, and for each block the last write wins.`, breaks: `People in different paragraphs never disturb each other. But two people in the <em>same</em> paragraph still overwrite each other's words.` },
    { n: 'Send small edits and correct them', how: `The client sends "insert L at 3" and not the whole text. One server per document puts the edits in order and corrects the positions (operational transformation). Or each letter gets a permanent name, so that no correction is needed (CRDT).`, breaks: `Now typing together works. The cost: a server keeps the document in memory, so you must decide who owns it, what happens when that server dies, and how to shorten the endless log.` }
  ],
  diagram: {
    nodes: [
      { id: 'ana', l: 'Ana\'s browser', kind: 'client', c: 0, r: 0, d: `Shows her typing at once, and keeps a list of edits that the server has not confirmed yet.`, x: `Edits that were not sent yet are lost, unless the client also stores them on disk. Confirmed edits are safe.` },
      { id: 'ben', l: 'Ben\'s browser', kind: 'client', c: 0, r: 2, d: `Receives Ana's edits, corrects them for his own unconfirmed edits, and shows them.`, x: `The others see his cursor disappear after some seconds without a sign of life.` },
      { id: 'gw', l: 'Connection\ngateway', kind: 'lb', c: 1.2, r: 1, d: `Holds the WebSocket connections and passes each message to the server that owns the document. It knows nothing about text.`, x: `Its users reconnect to another gateway after a short random wait, and send their unconfirmed edits again.` },
      { id: 'perm', l: 'Access rules', kind: 'db', c: 1.2, r: 2.2, d: `Says who may read or edit the document. Checked when a connection opens, and again when rights change.`, x: `Nobody new can open a document. Open sessions continue for a short time with the answer they already have.` },
      { id: 'dir', l: 'Ownership\ndirectory', kind: 'db', c: 2.5, r: 0, d: `Remembers which session server owns which open document. An entry is a lease: it ends by itself if the server does not renew it.`, x: `Open documents continue until their leases end. New ones cannot be opened. So it runs on three or five machines that vote, see [[consensus]].` },
      { id: 'sess', l: 'Session server', kind: 'service', c: 2.5, r: 1, d: `Keeps some thousands of open documents in memory. For each one it puts edits in order, corrects them, saves them and sends them to the others.`, x: `Its leases end after about 10 seconds. Another server loads the last snapshot and the edits after it, and clients reconnect.` },
      { id: 'log', l: 'Edit log', kind: 'db', c: 4, r: 1, d: `Every edit of every document, numbered. An edit counts as saved when it is here, on two machines.`, x: `The standby takes over. In between, people can type, but the screen says "saving..." and not "saved".` },
      { id: 'worker', l: 'Snapshot worker', kind: 'worker', c: 4, r: 2.2, d: `Reads the log and writes a full copy of the document every thousand edits or so.`, x: `Opening documents becomes slower, because more edits must be replayed. Nothing is wrong or lost.` },
      { id: 'snap', l: 'Snapshots', kind: 'blob', c: 2.5, r: 2.2, d: `Full copies of documents at certain revisions. They also serve the version history.`, x: `Rebuild from older snapshots plus the log. Keep the log until the snapshot is known to be good.` }
    ],
    edges: [['ana', 'gw', 'WebSocket'], ['ben', 'gw', 'WebSocket'], ['gw', 'perm', 'may I?'], ['gw', 'dir', 'who owns it?'], ['gw', 'sess', 'edits'], ['sess', 'dir', 'renew lease'], ['sess', 'log', 'append'], ['sess', 'snap', 'load'], ['log', 'worker', 'new edits', 1], ['worker', 'snap', 'write', 1]],
    flows: [
      { n: 'Open a document', steps: [['ana', 'gw', 'Ana opens the document and her browser connects.'], ['gw', 'perm', 'The gateway checks that she may edit it.'], ['gw', 'dir', 'It asks which session server owns this document. If nobody does, one is chosen.'], ['gw', 'sess', 'It connects her to that server.'], ['sess', 'snap', 'If the document is not in memory, the server loads the last snapshot.'], ['sess', 'log', 'Then it reads the edits after the snapshot. Now it is at revision 5.']] },
      { n: 'Ana and Ben type together', steps: [['ana', 'gw', 'The text is HELO. Ana inserts L at position 3. She sees HELLO at once.'], ['ben', 'gw', 'At the same moment, Ben inserts ! at position 4. He sees HELO! at once.'], ['gw', 'sess', 'Both edits say "based on revision 5". Ana\'s arrives first and becomes revision 6.'], ['sess', 'log', 'Ben\'s position is corrected from 4 to 5, because Ana added a letter before it. It becomes revision 7 and is saved.'], ['gw', 'ana', 'Ana receives "insert ! at 5" and sees HELLO!'], ['gw', 'ben', 'Ben receives "insert L at 3" and also sees HELLO!']] },
      { n: 'The session server dies', steps: [['sess', 'dir', 'The server stops. It no longer renews its lease, which ends after 10 seconds.'], ['ana', 'gw', 'Ana keeps typing. Her browser holds the unconfirmed edits.'], ['gw', 'dir', 'The gateway sees that the document has no owner, and a new server gets the lease.'], ['sess', 'log', 'The new owner loads the snapshot and the log. All confirmed edits are there.'], ['ana', 'gw', 'The browser sends its unconfirmed edits again, with the same ids. Any that were already saved are recognised.']] }
    ]
  },
  deep: [
    { t: 'Two inserts at once, step by step (OT)', h: `<p><b>Operational transformation</b> (OT) means: before you apply somebody else's edit, correct its position for the edits that it did not know about.</p><p>The text is <code>HELO</code> at revision 5. Positions count from 0. Ana inserts <code>L</code> at 3. Ben inserts <code>!</code> at 4, which is the end of <em>his</em> text.</p><table><thead><tr><th></th><th>Without correction</th><th>With correction</th></tr></thead><tbody><tr><td>Ana's screen</td><td>HELLO, then ! at 4 gives HELL!O</td><td>HELLO, then ! at 5 gives HELLO!</td></tr><tr><td>Ben's screen</td><td>HELO!, then L at 3 gives HELLO!</td><td>HELO!, then L at 3 gives HELLO!</td></tr></tbody></table><p>On the left, the two screens differ for ever. On the right, Ben's edit moves one place, because Ana inserted a letter before it. Ana's edit does not move, because 3 is before 4.</p><p>If both insert at exactly the same place, somebody has to be first. Any rule is fine as long as everybody uses the same one. Here the order of arrival at the server decides.</p><p>To keep this manageable, each client has only <b>one message on the way</b> at a time. While it waits for the confirmation, new letters are collected and sent together afterwards. Google Docs describes this protocol too. The server then never has to correct long chains of unseen edits.</p>`, code: `// On the server, one letter per edit. "other" came first. Returns the corrected edit.\n// (On the client, a tie must go the same way: the edit that the server had first stays left.)\nfunction transform(op, other) {\n  const o = { ...op };\n  if (other.type === 'insert') {\n    // tie on insert/insert: the one that was first stays left, so we move\n    if (other.pos <= op.pos) o.pos += 1;\n  } else if (other.pos < op.pos) {\n    o.pos -= 1;                          // a letter before us disappeared\n  } else if (other.pos === op.pos && op.type === 'delete') {\n    return null;                         // both deleted the same letter: done\n  }\n  return o;\n}` },
    { t: 'The other way: give every letter a name (CRDT)', h: `<p>The trouble comes from positions, because they change. A <b>CRDT</b> (conflict-free replicated data type) avoids them. Each letter gets a permanent id when it is typed. The edits are no longer "at 3" and "at 4", but:</p><ul><li>Ana: insert <code>L</code> (id a1) after the letter with id s3.</li><li>Ben: insert <code>!</code> (id b1) after the letter with id s4.</li></ul><p>It does not matter which one arrives first. Letter s4 is still s4. Nothing has to be corrected, and no server has to decide the order.</p><p>If two letters are inserted after the same one, all copies sort them by id, so all get the same result. A deleted letter is only marked as deleted (a <b>tombstone</b>), because an edit from somebody offline may still refer to it.</p><p>What does it cost? Each letter carries an id and old letters stay, so the document is larger in memory and on disk. Good libraries such as Yjs group letters typed in one go, which removes most of this cost.</p><p>Notion moved its text to a CRDT when it built offline mode, because with "last write wins" an offline person could lose everything they wrote in a block. Note that both methods promise <em>equal</em> copies, not <em>sensible</em> text. If two people correct the same word in different ways, you may get both corrections.</p>` },
    { t: 'One owner per document, and what if there are two', h: `<p>The order of edits is simple if one server decides it. A directory stores "document 42 belongs to server 9 until 10:00:10", and the server renews this every few seconds. This is a <b>lease</b>, see [[distributed-locks]].</p><p>Now the bad case. Server 9 freezes for 15 seconds, perhaps while cleaning its memory. The lease ends, server 12 takes over, and revision 121 is written. Then server 9 wakes up. It does not know that time has passed, and it also wants to write revision 121.</p><p>The lease alone cannot prevent this. The log can: its primary key is <code>(doc_id, rev)</code>. The second insert of revision 121 fails. Server 9 sees the error, understands that it has lost the document, throws away its copy and closes the connections. Its clients never got a confirmation, so they send the edits again to server 12.</p><p>Remember the order inside the session server: <b>correct, save, then confirm and send to the others</b>. If it sent edits before saving them, people would see letters that do not exist after a crash. Saving adds about 5 to 10 ms, which nobody notices, because your own letters are already on the screen.</p>` },
    { t: 'Blocks: the Notion way', h: `<p>In a block editor, every paragraph, list item and image is a small record with an id, a type, properties and an ordered list of children. A page is a block too. The document is a tree.</p><p>This changes the nature of conflicts. Ticking a checkbox sets one property to one value. If two people do it together, the last one wins, and nobody is angry. Figma uses the same idea for design objects: the server keeps the latest value for each property of each object. So simple rules cover most actions, and only the text <em>inside</em> a block needs OT or a CRDT.</p><p>New problems appear in the tree:</p><ul><li><b>Moving</b> a block changes the old and the new parent. Send both changes as one transaction, so that a block is never in two places or in none.</li><li><b>Circles.</b> Ana moves A into B while Ben moves B into A. Each move is fine alone. Together, both blocks disappear from the page. The server must check each move against the current tree and refuse the second.</li><li><b>Splitting.</b> Ana presses Enter in the middle of a paragraph while Ben types in its second half. Ben's letters must follow the text into the new block.</li></ul>` },
    { t: 'Whole pages with a check: the Wikipedia way', h: `<p>Most documents in the world do not need live editing. On a wiki, you open a page, think for ten minutes, and save once. MediaWiki, the software behind Wikipedia, handles this with revisions.</p><p>When you press Save, the request contains the id of the revision that you started from. If it is still the newest, your text becomes the next revision. If not, the server has three texts: the one you both started from (the base), the newest, and yours. It compares line by line. This is a <b>three-way merge</b>, the same thing Git does.</p><ul><li>You changed section 2 and the other person section 5: both changes are kept, and you notice nothing.</li><li>You both changed the same lines: you get an "edit conflict" page with both texts and must decide.</li></ul><p>This is <b>optimistic</b> conflict detection: no locks, and a check at the end. See [[concurrency-control]]. The check and the write must be one atomic step, for example <code>UPDATE pages SET head_rev = 9002 WHERE page_id = 7 AND head_rev = 9001</code>.</p><p>It needs no connections, no memory and no owner. If you build an internal knowledge base, start here.</p>` },
    { t: 'Shortening the history', h: `<p>The log is the truth, but nobody wants to wait while 200,000 edits are replayed. A worker writes a full copy, a <b>snapshot</b>, after every thousand edits or so. To open a document, load the newest snapshot and apply at most about a thousand edits, which takes milliseconds.</p><p>With snapshots we can also thin out old history. Keep every edit for, say, 30 days. After that, keep one snapshot for each editing session, with its time and the people involved. That is what users look at anyway: nobody asks for the version from 14:03:07.</p><p>There is a catch. A client that was offline for 40 days sends edits based on revision 9,000. To correct them, the server needs all edits since 9,000, and they are gone. Be honest about this limit: compare the two texts as a wiki does, or save the person's work as a separate copy and tell them. Never drop it silently.</p><p>Cursors are different. They are not part of the document, so do not put them in the log. Keep them in memory and forget them when the person leaves.</p>` }
  ],
  decisions: [
    { q: `How do we bring edits together?`, options: [{ n: 'Last write wins', good: 'A few lines of code.', bad: 'Words disappear when two people edit one paragraph.' }, { n: 'OT with one server per document', good: 'Small messages and small documents. The server can check every edit.', bad: 'Always needs the server for the order. The correction rules are tricky for rich text.' }, { n: 'CRDT', good: 'Merges in any order, even after days offline or without a server.', bad: 'More data for each letter. Harder to forbid certain edits.' }], pick: 1, why: `We always have a server, for permissions and storage. If it also decides the order, the rest stays simple, and one document is easily small enough for one server.`, flip: `If long offline work or encryption that the server cannot read is important, choose a CRDT. And if a small team must build this in three months, take a finished library. Today the well-known ones are often CRDTs.` },
    { q: `What do we store?`, options: [{ n: 'Only the current text', good: 'Little space. Simple to read.', bad: 'No history, and an offline client cannot be merged.' }, { n: 'All edits plus snapshots', good: 'History, recovery and late clients all use the same data.', bad: 'More space, and a worker for the snapshots.' }], pick: 1, why: `History was a requirement, and the server needs recent edits anyway to correct late ones.`, flip: `For a wiki or a blog, storing a full text per save is simpler and also gives you history.` },
    { q: `How do edits travel?`, options: [{ n: 'WebSocket', good: 'Both sides can send at any time with little overhead.', bad: 'Long connections make deployments and load balancing harder.' }, { n: 'Normal requests plus server-sent events', good: 'Works with ordinary HTTP tools.', bad: 'Each small edit is a full request.' }, { n: 'Ask every two seconds', good: 'Nothing new to run.', bad: 'Others see your words late, so people type over each other.' }], pick: 0, why: `Edits flow in both directions all the time. That is what a WebSocket is for.`, flip: `If most people only read and a few edit, normal requests for edits and server-sent events for updates are enough.` },
    { q: `Where is the document while people edit it?`, options: [{ n: 'In the memory of one owner', good: 'Fast, and the order is obvious.', bad: 'You need leases, and a takeover takes about ten seconds.' }, { n: 'Nowhere: each edit is a database transaction', good: 'Servers keep no state. Nothing to take over.', bad: 'Each edit reads and locks the document row.' }], pick: 0, why: `Corrections need the recent edits, and each edit must be sent to the others. One place that has both is the natural solution.`, flip: `At 1.5 edits a second per document, the database version really works. For a first product, I would consider it seriously, because it is easier to run.` }
  ],
  failures: [
    { if: `Ana's connection drops for two minutes while she is typing.`, then: `She keeps typing and her browser collects the edits. After reconnecting, it sends them with the last revision it knew. The server corrects them for everything that happened since then, and sends her the edits she missed.` },
    { if: `The server saved an edit, but the confirmation was lost.`, then: `The browser sends it again with the same <code>opId</code>. The server finds it in the log and only repeats the confirmation. Without the id, the letter would appear twice.` },
    { if: `A session server with 5,000 open documents crashes.`, then: `After about 10 seconds the leases end and other servers take over. Many documents must be loaded at once, so limit how many each server loads at the same time. Users see "reconnecting" and can continue to type.` },
    { if: `Two servers both believe that they own a document.`, then: `Both try to write the same revision number. The primary key accepts one. The loser closes its sessions, and its clients send their unconfirmed edits to the right owner.` },
    { if: `Ten thousand people open one document because the CEO shared it.`, then: `Viewers do not need the same path as editors. Send them through separate servers that receive the stream of edits once and pass it on. They can also be a second behind, and cursors are hidden. See [[fanout]].` },
    { if: `A bug in the correction code makes two copies differ.`, then: `It will happen at some point. Let clients send a hash of their text with the revision number from time to time. If it does not match, load the document again from the server and save the local text for analysis. The log lets you replay the exact case.` }
  ],
  mistakes: [
    { m: `Sending the whole document after each key press.`, fix: `Then the last one to send overwrites the rest. Send the small edit, with the revision it was based on.` },
    { m: `Locking the paragraph while somebody types in it.`, fix: `People forget to leave, browsers crash, and others wait. It also destroys the feeling of working together. Let everybody type and merge.` },
    { m: `Waiting for the server before showing the letter.`, fix: `Show it at once and mark it as unconfirmed. At 100 ms per round trip, typing would feel broken.` },
    { m: `Using the time on the computer to decide the order.`, fix: `Computer clocks differ. Use revision numbers from the server, or ids made of a counter and a client name. See [[clocks]].` },
    { m: `Saying "we use a CRDT, so there are no conflicts".`, fix: `It guarantees that all copies are equal. Two people can still write sentences that make no sense together.` },
    { m: `Building live editing for a page that is edited twice a month.`, fix: `A revision number and a check when saving solve that with one column and one condition.` }
  ],
  lld: {
    zoom: `We open the <b>Session server</b> box, and inside it the object that owns one open document: <code>DocumentSession</code>. This is where operational transformation, the order "correct, save, confirm, send", resends with the same <code>opId</code> and the "two owners" safety net all meet. The gateway, the ownership directory, the edit log and the snapshot store stay outside. We keep edits to single letters, as in the deep dive, so the transformation rules fit on one screen; real editors use ranges and rich-text attributes with the same structure.`,
    flow: [
      `The gateway passes Ana's message to <code>SessionRegistry.get("doc-42")</code>, which returns the open <code>DocumentSession</code> or builds one from the last snapshot plus the log after it, once this server holds the lease.`,
      `It calls <code>session.submit(edit)</code>, where <code>ClientEdit</code> says "insert L at 3, based on revision 5, opId ana-17". The method is <code>synchronized</code>: one edit at a time per document, and that order is the document's order.`,
      `If <code>ana-17</code> is already in <code>doneOps</code>, this is a resend: confirm again and stop. If revision 5 is older than the edits still in memory, the client is told to reload.`,
      `For every revision after 5 (here only Ben's revision 6), <code>Transform.against</code> moves Ana's ops past the other ops. Her insert at 3 is unchanged; Ben's would have shifted.`,
      `The new <code>Revision</code> 7 goes to <code>EditLog.append</code>. If the log says revision 7 already exists, another server owns the document: this session marks itself lost and sends everybody to reconnect.`,
      `Only after the log accepted it: apply the ops to the text, remember the revision, <code>ack</code> Ana with revision 7, and <code>broadcast</code> it to everyone else.`
    ],
    classes: [
      { n: 'DocumentSession', kind: 'class', role: `One open document on its owner server: the text, the recent revisions, and the rule for accepting an edit. Everything for one document happens here, one edit at a time.`, has: ['String docId', 'StringBuilder text', 'long rev', 'Deque<Revision> recent  // last 1,000', 'Map<String, Long> doneOps  // opId -> rev', 'boolean lost', 'EditLog log', 'ClientChannel clients'], does: ['synchronized void submit(ClientEdit e)'] },
      { n: 'Op', kind: 'interface', role: `A sealed edit with two shapes, insert one letter or delete one letter. It can apply itself to a text.`, has: ['record Insert(int pos, char ch)', 'record Delete(int pos)'], does: ['default void applyTo(StringBuilder text)'] },
      { n: 'Transform', kind: 'class', role: `The OT rules: how an op moves past another op that was ordered first, including the tie rule. Pure functions with no state, so they are easy to test exhaustively.`, does: ['static Op transform(Op op, Op other, boolean otherFirst)  // null: nothing left', 'static List<Op> against(List<Op> mine, Op theirs)'] },
      { n: 'ClientEdit', kind: 'record', role: `What a browser sends: its ops, the revision it was looking at, and an id that stays the same on every resend.`, has: ['String clientId', 'String opId', 'long author', 'long baseRev', 'List<Op> ops'] },
      { n: 'Revision', kind: 'record', role: `One accepted edit with its number. Exactly what is stored in the log and sent to the others.`, has: ['long rev', 'String opId', 'long author', 'List<Op> ops'] },
      { n: 'EditLog', kind: 'interface', role: `The edit log table. <code>append</code> returns false when <code>(doc_id, rev)</code> already exists, which is how a stale owner finds out.`, does: ['boolean append(String docId, Revision r)', 'List<Revision> after(String docId, long rev)'] },
      { n: 'ClientChannel', kind: 'interface', role: `Sends messages back through the gateways. The session never touches a socket.`, does: ['void ack(String clientId, String opId, long rev)', 'void broadcast(String docId, Revision r, String exceptClientId)', 'void reload(String clientId)', 'void reconnect(String clientId)', 'void reconnectAll(String docId)'] },
      { n: 'SnapshotStore', kind: 'interface', role: `Full copies of documents at a revision, in object storage, so opening does not replay the whole history.`, has: ['record Snapshot(long rev, String text)'], does: ['Snapshot latest(String docId)'] },
      { n: 'SessionRegistry', kind: 'class', role: `The open documents on this server. Opens a session only while holding its lease, closes it when the lease is lost or nobody is connected.`, has: ['ConcurrentHashMap<String, DocumentSession> open', 'LeaseClient leases', 'SnapshotStore snapshots', 'EditLog log'], does: ['DocumentSession get(String docId)', 'void onLeaseLost(String docId)'] }
    ],
    patterns: [
      { p: 'Single owner (one writer per document)', where: 'DocumentSession, synchronized, inside a leased server', why: `The decision "in the memory of one owner" turns ordering into a plain method call: whoever enters <code>submit</code> first is first. The lease decides which server; the lock decides which edit.` },
      { p: 'Sealed types with pattern matching', where: 'Op and the nested switches in Transform', why: `There are four combinations of insert and delete. A nested <code>switch</code> over sealed types forces all four to be written; adding a third op kind, such as "set bold", will not compile until its rules exist.` },
      { p: 'Idempotent receiver', where: 'doneOps by opId', why: `A lost confirmation makes the browser resend. The session answers with the first revision instead of inserting the letter twice. See [[idempotency]].` },
      { p: '[[testable-code|Dependency injection]]', where: 'EditLog and ClientChannel in the constructor', why: `A fake log that rejects one append is all it takes to test the "two owners" case, which is very hard to cause on purpose in a real cluster.` }
    ],
    code: { lang: 'Java 21', src: `public sealed interface Op {
  record Insert(int pos, char ch) implements Op {}
  record Delete(int pos) implements Op {}
  default void applyTo(StringBuilder text) {
    switch (this) {
      case Insert i -> text.insert(i.pos(), i.ch());
      case Delete d -> text.deleteCharAt(d.pos());
    }
  }
}

public final class Transform {
  /** Shift 'op' so it means the same after 'other' was applied. null = nothing left to do. */
  public static Op transform(Op op, Op other, boolean otherFirst) {
    return switch (op) {
      case Op.Insert a -> switch (other) {
        case Op.Insert b -> (b.pos() < a.pos() || (b.pos() == a.pos() && otherFirst))
            ? new Op.Insert(a.pos() + 1, a.ch()) : a;          // tie: the first one stays left
        case Op.Delete b -> b.pos() < a.pos() ? new Op.Insert(a.pos() - 1, a.ch()) : a;
      };
      case Op.Delete a -> switch (other) {
        case Op.Insert b -> b.pos() <= a.pos() ? new Op.Delete(a.pos() + 1) : a;
        case Op.Delete b -> b.pos() < a.pos() ? new Op.Delete(a.pos() - 1)
                          : b.pos() == a.pos() ? null : a;     // both deleted the same letter
      };
    };
  }

  /** 'theirs' was ordered first. Move each of mine past it, and it past each of mine. */
  public static List<Op> against(List<Op> mine, Op theirs) {
    List<Op> out = new ArrayList<>(mine.size());
    Op t = theirs;
    for (Op a : mine) {
      if (t == null) { out.add(a); continue; }                // nothing left to move past
      Op moved = transform(a, t, true);
      t = transform(t, a, false);                             // theirs, as seen after a
      if (moved != null) out.add(moved);
    }
    return out;
  }
}

public final class DocumentSession {
  private static final int KEEP = 1_000;                      // revisions kept for correcting late edits
  private final String docId; private final EditLog log; private final ClientChannel clients;
  private final StringBuilder text;
  private final Deque<Revision> recent = new ArrayDeque<>();  // oldest first
  private final Map<String, Long> doneOps = new HashMap<>();  // opId -> rev, to answer resends
  private long rev;
  private boolean lost;                                       // another server owns it now

  public DocumentSession(String docId, SnapshotStore.Snapshot snap, List<Revision> after,
                         EditLog log, ClientChannel clients) {
    this.docId = docId; this.log = log; this.clients = clients;
    this.text = new StringBuilder(snap.text()); this.rev = snap.rev();
    for (Revision r : after) remember(r);                     // replay the log after the snapshot
  }

  /** One edit at a time: the order of calls IS the order of the document. */
  public synchronized void submit(ClientEdit e) {
    if (lost) { clients.reconnect(e.clientId()); return; }
    Long done = doneOps.get(e.opId());
    if (done != null) { clients.ack(e.clientId(), e.opId(), done); return; }   // a resend
    long oldest = recent.isEmpty() ? rev : recent.peekFirst().rev() - 1;
    if (e.baseRev() < oldest) { clients.reload(e.clientId()); return; }      // too old to correct
    List<Op> ops = e.ops();
    for (Revision r : recent)
      if (r.rev() > e.baseRev())                              // edits the sender had not seen
        for (Op theirs : r.ops()) ops = Transform.against(ops, theirs);
    Revision r = new Revision(rev + 1, e.opId(), e.author(), List.copyOf(ops));
    if (!log.append(docId, r)) {                              // (doc, rev) taken by another owner
      lost = true;
      clients.reconnectAll(docId);
      return;
    }
    remember(r);
    clients.ack(e.clientId(), e.opId(), r.rev());             // saved first, confirmed after
    clients.broadcast(docId, r, e.clientId());
  }

  private void remember(Revision r) {
    for (Op op : r.ops()) op.applyTo(text);
    rev = r.rev();
    recent.addLast(r);
    doneOps.put(r.opId(), r.rev());
    if (recent.size() > KEEP) doneOps.remove(recent.removeFirst().opId());
  }
}` },
    conc: `<p>Each <code>DocumentSession</code> is guarded by its own lock: <code>submit</code> is <code>synchronized</code>, and <code>text</code>, <code>rev</code>, <code>recent</code> and <code>doneOps</code> are only touched inside it. Different documents have different locks, so 5,000 open documents on one server never wait for each other. At about 1.5 edits a second per document, holding the lock during the 5 to 10 ms log write costs nothing, and it is what keeps "save before confirm" in the right order.</p><p><code>SessionRegistry.open</code> is a <code>ConcurrentHashMap</code>; <code>computeIfAbsent</code> makes sure two connections opening the same document at once get the same session, not two. <code>Op</code>, <code>Revision</code> and <code>ClientEdit</code> are immutable records, so a revision can be handed to the broadcaster's threads safely.</p><p>Between servers, Java locks mean nothing. There the lease picks one owner, and the primary key <code>(doc_id, rev)</code> in the log catches the case where a paused server still believes it is the owner. See [[distributed-locks]].</p>`,
    extend: `<p>Rich text adds op kinds such as "set bold on a range" and changes inserts to carry strings. That touches <code>Op</code> and <code>Transform</code> only, and the sealed switch lists every rule still to be written (open for extension where it is safe, from [[solid]]). For the end-to-end encryption twist, <code>DocumentSession</code> stops transforming: it orders and stores sealed updates and lets clients merge with a CRDT. The <code>submit</code> skeleton (resend check, append, ack, broadcast) stays. For the 2,000-typist twist, <code>ClientChannel.broadcast</code> becomes a batcher that sends every 50 ms.</p><p>What we did not abstract: the OT algorithm itself. There is one, written as pure functions. A pluggable "merge strategy" would invite mixing OT and CRDT ideas, which is how copies drift apart.</p>`,
    test: `<p><code>Transform</code> is pure, so test it heavily. The HELO example: Ana's insert L at 3 and Ben's insert ! at 4 both end as HELLO! on both sides. The quiz case: ABC, insert X at 1 first, then Ben's delete at 2 becomes delete at 3. Two deletes of the same letter give one delete.</p><p>The most valuable test is a <b>randomised convergence test</b>: three simulated clients make random inserts and deletes on their own copies, send them with random delays, transform incoming edits against their pending ones, and at the end all texts must equal the server's. Keep the random seed of every run so a failure can be replayed.</p><p>For <code>DocumentSession</code> with a fake log and a recording channel: a resend gets the same revision and no second broadcast; an edit based on a too-old revision gets <code>reload</code>; when <code>append</code> returns false, nothing is applied and everybody is told to reconnect.</p>`
  },
  twists: [
    { q: `Now documents must be end-to-end encrypted, so our servers can never read the text.`, a: `Go back to Ask, then Draw. The pick "OT with one server per document" flips to a CRDT, exactly as its flip warned. The session server cannot correct positions in text it cannot read. It becomes a relay that orders, stores and forwards sealed edits, and every client merges them itself. The snapshot worker leaves the server: only clients can read the text, so a client writes an encrypted snapshot now and then. A new part appears: handing the document key to members, and changing it when someone is removed. The server can still check who may send, but not refuse an edit by its content. Search and server-side export are gone. WebSockets, leases and the edit log stay.` },
    { q: `Now one document may have 2,000 people typing at once, for a live planning event.`, a: `Go back to Size. One document now gets about 1,000 edits a second instead of 1.5, and each must reach 2,000 people: about 2 million messages a second from one session server. The pick "in the memory of one owner" still holds, because the order must come from one place. But the owner can no longer send each edit alone. It collects edits for 50 to 100 ms and sends one batch, which keeps others' typing under 300 ms. Cursors are an even bigger flood, so send only those near your part of the text, a few times a second. Sending to 2,000 people moves to relay servers, as for the CEO's viewers. The log, snapshots and permissions stay.` },
    { q: `Now a law requires every edit to be kept for ten years, so history may never be shortened.`, a: `Go back to Size. The log grows by about 7 TB a day, so ten years is about 25 PB, and the deep part "shortening the history" is no longer allowed. The pick "all edits plus snapshots" stays, but the store changes shape. Recent edits stay in the fast database, where corrections and late clients need them. Edits older than a few weeks move to compressed files in cheap [[blob-storage|object storage]], one per document and day, protected against deletion. Restoring a very old version becomes a slower job instead of a click. A conflict appears with a person's right to be removed: store authors as ids that point to a table you can clear. Typing, OT and leases do not change.` }
  ],
  pitch: `Each person types into a local copy, so letters appear at once. The browser sends small edits such as "insert L at 3, based on revision 120" over a WebSocket. Every open document is owned by one session server, which puts the edits in order, corrects positions for edits the sender had not seen, saves them to a log and sends them to the others. That correction is called operational transformation. The log is the truth, and snapshots make opening fast. Ownership is a lease, and the primary key on document and revision stops two owners from both writing. In total we have 2.5 million edits a second, but only one or two per document, so we simply add servers. If long offline work were central, I would use a CRDT. For pages that are rarely edited together, a version check on save, as on a wiki, is enough.`,
  asks: [
    { q: `Why did you choose OT when so many new products use CRDTs?`, a: `Because we have a central server in any case, and OT keeps the documents and messages small. But it is a close decision. The correction rules for rich text are hard to write, and good CRDT libraries exist. If I had to deliver soon with a small team, I would take such a library and let the server only store and pass on updates.` },
    { q: `How does undo work when others are typing?`, a: `Undo must reverse my last edit, not the last edit of anyone. So the client keeps a list of its own edits and creates the opposite of the last one, corrected for everything that happened since. To the server it is just a new edit.` },
    { q: `How do you deploy a new version of the session server?`, a: `I would empty one server at a time. It stops taking new documents, finishes saving, gives its leases back, and tells its clients to reconnect. Because the lease is given back and does not have to run out, the gap is under a second.` },
    { q: `What if somebody loses edit rights while the document is open?`, a: `The permission service sends an event, and the session server changes that connection to read-only. I would also check the rights again every minute, in case the event gets lost. Edits that arrive afterwards are refused.` },
    { q: `Can the users be in different continents?`, a: `A document lives in one region, near most of its editors. Somebody far away has maybe 200 ms delay for other people's letters, but none for their own. I would not let two regions order the same document, because then we lose the simple rule of one owner.` },
    { q: `How would you test this?`, a: `With random edits. Start several clients, let them insert and delete at random with random delays and disconnects, and check at the end that all texts are equal. Such tests find cases nobody would write by hand. I would keep the starting number of each run, so that failures can be repeated.` },
    { q: `How do you handle pasting 200 pages?`, a: `It is one edit, but a large one. I would set a limit for a message, cut the paste into pieces, and send them one after the other, so that other people's small edits get through in between.` }
  ],
  quiz: [
    { q: `The text is ABC. Ana inserts X at position 1 and the server accepts it first. Ben deletes position 2 (the C) of the old text. What does the server apply for Ben?`, o: ['Delete position 2', 'Delete position 3', 'Delete position 1', 'Nothing, it is a conflict'], a: 1, why: `The text is now AXBC. The C moved from 2 to 3, because a letter was inserted before it. Without the correction, B would be deleted.` },
    { q: `Why can one server handle all the edits of one document?`, o: ['Servers are very large today', 'Edits are compressed', 'Even several people together produce only a few edits a second', 'The database does all the work'], a: 2, why: `The large total comes from the number of documents. A single document is a small job.` },
    { q: `Why does a CRDT keep deleted letters as markers?`, o: ['An edit from somebody offline may still refer to them', 'To make undo faster', 'Deleting is not allowed by law', 'To count the letters'], a: 0, why: `"Insert after letter s4" must still make sense, even if s4 was deleted in the meantime.` },
    { q: `In which order should the session server work?`, o: ['Send to the others, confirm, save', 'Confirm, save, send to the others', 'Save and send in any order', 'Save, then confirm and send to the others'], a: 3, why: `If it crashes after sending but before saving, people have seen letters that no longer exist, and copies differ.` },
    { q: `An internal handbook is changed by one person at a time, a few times a month. What fits best?`, o: ['A CRDT library with offline mode', 'A revision number that is checked when saving', 'One session server per page', 'A lock on the page for the whole day'], a: 1, why: `Conflicts are rare, so detecting them is enough. The rest would be cost without benefit.` },
    { q: `What exactly do OT and CRDT guarantee?`, o: ['That the text is meaningful', 'That nobody edits the same word', 'That all copies end up the same', 'That edits are never delayed'], a: 2, why: `Equality is something a program can guarantee. Whether the sentence makes sense is for people to judge.` }
  ],
  recap: [`Show the user's own action at once, and repair the order in the background.`, `Send the intention ("insert L at 3"), not the complete result.`, `A huge total can be made of tiny independent parts. Find the part and split there.`, `One owner makes ordering simple. A database constraint protects you when there are two owners by accident.`, `Save first, confirm after. "Saved" is a promise.`, `Make the conflict rule as simple as the data allows: last write wins for a checkbox, real merging for text.`, `A log plus snapshots gives you history, recovery and fast loading together.`],
  sources: [
    { t: 'Google: What\'s different about the new Google Docs, conflict resolution', u: 'https://drive.googleblog.com/2010/09/whats-different-about-new-google-docs_22.html' },
    { t: 'Google: What\'s different about the new Google Docs, making collaboration fast', u: 'https://drive.googleblog.com/2010/09/whats-different-about-new-google-docs.html' },
    { t: 'Notion: The data model behind Notion\'s flexibility', u: 'https://www.notion.com/blog/data-model-behind-notion' },
    { t: 'Notion: How Notion handles concurrent editing with CRDTs', u: 'https://www.notion.com/blog/how-notion-handles-concurrent-editing-with-crdts' },
    { t: 'Evan Wallace: How Figma\'s multiplayer technology works', u: 'https://madebyevan.com/figma/how-figmas-multiplayer-technology-works/' },
    { t: 'MediaWiki: Help on edit conflicts', u: 'https://www.mediawiki.org/wiki/Help:Edit_conflict' }
  ]
});
