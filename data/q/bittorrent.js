SD.q({
  id: 'bittorrent',
  story: `A teacher has one booklet of 30 pages, and 30 pupils each need a full copy. If she copies the whole booklet for each pupil, she stands at the machine all morning. Instead, she gives each pupil a different page. The pupils then copy pages from each other until everyone has all 30. She did the work of about one booklet, and the class did the rest. That is peer-to-peer file transfer.`,
  core: `When everyone wants the same large file, every downloader also has something to give. The hard part is making that work between <b>strangers who do not trust each other</b>, who come and go at any moment, who are often hidden behind a home router, and who would prefer to take without giving.`,
  clarify: [
    { q: `What do we send, and to whom?`, a: `A Linux image of 5 GB for a release day, and large software updates. The publisher has the right to share them.`, why: `One popular file with many downloaders at the same time is the best case for peer-to-peer. A million different small files with one reader each would be the worst case.` },
    { q: `Do we control the machines, or are they strangers on the internet?`, a: `Strangers. We also look at the version inside a data centre.`, why: `Strangers may send broken data or refuse to share, so we need hashes and an incentive. Inside our own network we can leave the incentive out.` },
    { q: `Must it work if our own servers are down?`, a: `Finding peers should continue, perhaps more slowly.`, why: `This leads to a second way of finding peers that has no central server (the DHT).` },
    { q: `May we use the upload bandwidth of our users?`, a: `Yes, with a visible switch and a limit. Never on a metered mobile connection.`, why: `It is their connection and their electricity bill. An update tool that uploads in secret loses trust.` },
    { q: `What if only one person wants the file?`, a: `It must still work, at the speed of an ordinary download.`, why: `So at least one machine of ours must always have the complete file. Peers are a bonus and cannot be a guarantee.` },
    { q: `How private must it be?`, a: `It is fine that peers see each other's internet address. We say so openly.`, why: `To exchange data directly, two machines must know each other's address. If that is not acceptable, use a [[dns-cdn|CDN]].` }
  ],
  fr: [`Publish a file so that anyone with a small description file can download it.`, `Find other people who are downloading the same file.`, `Download different pieces from many peers at once, and check each piece.`, `Upload to others while downloading.`, `Continue after a restart without losing finished pieces.`],
  out: [`Searching for files. Links come from the publisher's website.`, `Hiding who downloads what`, `Streaming a film while it downloads (it needs pieces in order, see [[q:video-streaming|video streaming]])`, `Permissions and payment`],
  nfr: [
    { k: 'Correctness', v: 'No wrong byte is ever accepted', why: 'Pieces come from strangers. A changed operating system image would be a disaster, so each piece is checked against a hash.' },
    { k: 'Release day', v: '100,000 downloads of 5 GB within hours', why: 'From one server with 10 Gbit/s it would take more than four days.' },
    { k: 'Load on us', v: 'Our servers send less than 5% of all bytes', why: 'This is the whole point. If we send most of it, a CDN is simpler.' },
    { k: 'Survives departures', v: 'The download continues when 50% of peers vanish', why: 'People close their laptops. Leaving is normal here, not a failure.' }
  ],
  est: {
    inputs: [
      { k: 'size', l: 'File size', v: 5e9, min: 1e7, max: 1e11, u: 'B' },
      { k: 'n', l: 'People downloading at the same time', v: 1e5, min: 1, max: 1e7 },
      { k: 'srv', l: 'Upload speed of our server in Gbit/s', v: 10, min: 0.1, max: 400 },
      { k: 'up', l: 'Upload speed of one peer in Mbit/s', v: 20, min: 1, max: 1000 },
      { k: 'down', l: 'Download speed of one peer in Mbit/s', v: 100, min: 5, max: 10000 },
      { k: 'piece', l: 'Piece size', v: 1e6, min: 1.6e4, max: 1.6e7, u: 'B' }
    ],
    rows: [
      { l: 'Bytes to deliver in total', f: v => v.size * v.n, u: 'B', n: 'The same for every method. The question is only who sends them.' },
      { l: 'Time if only our server sends', f: v => Math.max(v.size * v.n * 8 / (v.srv * 1e9), v.size * 8 / (v.down * 1e6)) / 3600, u: 'hours', n: 'Grows with every additional person.' },
      { l: 'Upload speed of everybody together, in Gbit/s', f: v => v.srv + v.n * v.up / 1000, n: 'Our server plus all peers. It grows with every person too.' },
      { l: 'Best possible time with peers', f: v => Math.max(v.size * 8 / (v.srv * 1e9), v.size * 8 / (v.down * 1e6), v.size * v.n * 8 / ((v.srv + v.n * v.up / 1000) * 1e9)) / 60, u: 'minutes', n: 'A theoretical limit. Real groups need perhaps two or three times as long.' },
      { l: 'Number of pieces', f: v => v.size / v.piece, n: 'Each can come from a different peer.' },
      { l: 'Size of the list of hashes', f: v => v.size / v.piece * 32, u: 'B', n: '32 bytes per piece with SHA-256. This is nearly all we must deliver ourselves, to each person.' },
      { l: 'Requests to the tracker per second', f: v => v.n / 1800, n: 'Each peer reports every 30 minutes.' }
    ],
    so: `With one server, 100,000 people wait about 111 hours. With peers, the limit is about 33 minutes. <b>The important thing is the shape, not the number.</b> With a server, each new person makes it slower for all. With peers, each new person brings 20 Mbit/s of upload with them. Set the number of people to 1 to see the other side: then peers give you nothing.`
  },
  api: [
    { sig: `release.torrent  (a small file on the publisher's HTTPS site)\n{ "name": "linux-26.10.iso", "length": 5000000000, "pieceLength": 1000000,\n  "pieceHashes": [<5000 hashes>], "tracker": "https://tracker.example.org/announce" }`, d: `The description. The hash of its contents (name, sizes and piece hashes) is called the <b>info hash</b>. It is the name of this download everywhere else.` },
    { sig: `GET /announce?info_hash=...&peer_id=...&port=6881&left=5000000000&event=started\n-> 200 { "interval": 1800, "peers": [{ "ip": "203.0.113.7", "port": 6881 }, ...] }`, d: `Tells the tracker "I am here", and gets about 50 random peers back. The client repeats it at each interval. The tracker forgets peers that stop reporting.` },
    { sig: `peer <-> peer:  handshake(info_hash, peer_id)\nbitfield(1101...)   have(pieceNo)\ninterested / not_interested   choke / unchoke`, d: `Two peers agree that they want the same file, then say which pieces they have. <code>choke</code> means "I will not send you anything for now".` },
    { sig: `peer <-> peer:  request(pieceNo, offset, 16384)  ->  piece(pieceNo, offset, bytes)`, d: `Pieces are requested in blocks of 16 KB. Several requests are sent ahead, so that the line is never idle while waiting for the next answer.` },
    { sig: `DHT (UDP):  get_peers(info_hash)  ->  peers, or 8 nodes that are closer\n            announce_peer(info_hash, port, token)`, d: `The same job as the tracker, but answered by the peers themselves. Explained below.` }
  ],
  data: [
    { t: 'Description (in memory)', store: 'Read once from the .torrent file', cols: [['info_hash', 'bytes', 'The name of the download'], ['pieceLength, length', 'numbers'], ['pieceHashes', 'array of hashes', 'What each piece must look like']], why: `It comes from a source that we trust (the publisher's website). Everything else may come from anybody, because we can check it against this.` },
    { t: 'Own progress', store: 'Memory, and a small file on disk', cols: [['have', 'bit array', 'One bit per piece: 5,000 bits are 625 bytes'], ['blocksInProgress', 'map piece to blocks', 'Pieces that are only partly here']], why: `After a restart, the client reads this and checks the hashes on disk again if it was not closed cleanly.` },
    { t: 'Connected peers', store: 'Memory', cols: [['address', 'ip and port'], ['theirPieces', 'bit array', 'Updated by each "have" message'], ['bytesFromThem, bytesToThem', 'numbers', 'Over the last 20 seconds or so'], ['choked, interested', 'booleans, both directions']], why: `The two decisions, which piece next and whom to upload to, use only this table. No central brain is involved.` },
    { t: 'Swarms (tracker)', store: 'Memory, for example Redis', cols: [['info_hash', 'key'], ['peer address', 'member of the set'], ['last_seen', 'timestamp', 'Removed after two missed reports']], why: `If it is lost, peers report again within 30 minutes and the list fills itself. So it needs no careful storage.` }
  ],
  evolve: [
    { n: 'One server with a download link', how: `Everyone downloads <code>linux.iso</code> from our server. Simple, and right for most files in the world.`, breaks: `On release day, 100,000 people share 10 Gbit/s. Each gets 0.1 Mbit/s and waits for days. The server is idle for the rest of the year.` },
    { n: 'Let downloaders help', how: `Cut the file into 5,000 pieces and publish a hash for each. A small server, the <b>tracker</b>, keeps a list of who is downloading. Peers fetch pieces from each other and check each one.`, breaks: `If everyone starts with piece 1, all have the same beginning and nobody has the end. And many people only take and never give.` },
    { n: 'Choose pieces and partners wisely', how: `Take the rarest piece first, so that all pieces spread quickly. Upload mainly to those who upload to you (<b>tit-for-tat</b>), and give one random peer a chance from time to time.`, breaks: `The tracker is still a single point of failure. And many peers sit behind home routers that nobody can call from outside.` },
    { n: 'Remove the last central part', how: `Peers keep the list of peers themselves, in a distributed hash table (<b>DHT</b>). Routers are asked to open a port, or two peers get help from a third to connect directly. Our own seed server always stays online as a safety net.`, breaks: `This works at internet scale. It stays a poor choice for small files, for rare files, and for companies whose networks forbid it.` }
  ],
  diagram: {
    nodes: [
      { id: 'pub', l: 'Release builder', kind: 'client', c: 0, r: 0, d: `Creates the image, calculates the hash of every piece, and signs the description.`, x: `No new releases. Existing downloads are not affected at all.` },
      { id: 'site', l: 'Website and CDN', kind: 'blob', c: 1.5, r: 0, d: `Delivers the small description file over HTTPS. This is the one place that users must trust. It also offers the full file as an ordinary download.`, x: `New people cannot start. Those who already have the description continue with peers.` },
      { id: 'tracker', l: 'Tracker', kind: 'service', c: 3.2, r: 0, d: `Knows which addresses take part in which download, and returns a random selection. It never sees any part of the file.`, x: `Connected peers continue. New ones use the DHT. When the tracker returns, its list fills again by itself.` },
      { id: 'seed', l: 'Seed server', kind: 'service', c: 0, r: 1.5, d: `Our own machine with the complete file. It acts like any other peer, but is always online.`, x: `If other complete peers exist, nothing happens. If not, the last missing pieces cannot be found, so run two.` },
      { id: 'me', l: 'New downloader', kind: 'client', c: 2.5, r: 1.5, d: `Holds about 50 connections, asks for the rarest pieces, checks every piece and shares it as soon as it is correct.`, x: `Its partners notice and ask others. The pieces on its disk are still good after a restart.` },
      { id: 'dht', l: 'DHT nodes', kind: 'external', c: 4, r: 1.5, d: `Hundreds of thousands of ordinary clients that each remember a small part of a worldwide table: info hash to peers.`, x: `Single nodes leave all the time. Each entry is stored on about eight nodes, and is written again regularly.` },
      { id: 'a', l: 'Peer A', kind: 'client', c: 1, r: 3, d: `Has 40% of the pieces, and some that we lack. We have some that it lacks, so both gain.`, x: `The client asks another peer for the same blocks. At most one unfinished piece is lost.` },
      { id: 'b', l: 'Peer B', kind: 'client', c: 2.5, r: 3, d: `Has finished and stays to share. Such a peer is called a seed. It can also introduce two peers to each other.`, x: `Less upload for the group. Seeds are valuable, so the client asks users politely to stay for a while.` },
      { id: 'c', l: 'Peer behind\na router', kind: 'client', c: 4, r: 3, d: `Can call others, but nobody can call it, because its home router drops unexpected packets (NAT).`, x: `The same as for any other peer: somebody else has the pieces.` }
    ],
    edges: [['pub', 'site', 'description'], ['pub', 'seed', 'full file'], ['me', 'site', '1. get hashes'], ['me', 'tracker', '2. who else?'], ['me', 'dht', 'or ask here'], ['seed', 'me', 'pieces'], ['seed', 'a', 'pieces'], ['me', 'a', 'swap'], ['me', 'b', 'pieces'], ['a', 'b', 'pieces'], ['b', 'c', 'introduce'], ['me', 'c', 'direct']],
    flows: [
      { n: 'Join and download', steps: [['me', 'site', 'The client gets the description from the publisher: 5,000 hashes, 160 KB.'], ['me', 'tracker', 'It reports to the tracker and receives 50 random addresses.'], ['me', 'a', 'It connects to peers, and both sides say which pieces they have.'], ['seed', 'me', 'It has nothing to offer yet. The seed gives it a chance and sends a first piece.'], ['me', 'a', 'The hash is correct, so it can trade now: it sends this piece to A and gets another one back.'], ['me', 'b', 'It asks for rare pieces first, from many peers at once, until all 5,000 are there.']] },
      { n: 'A bad piece arrives', steps: [['me', 'a', 'Peer A sends all the blocks of piece 812.'], ['me', 'b', 'The hash of the piece does not match. The client throws it away and asks peer B for piece 812.'], ['me', 'a', 'If A sends bad pieces again, the client closes the connection and ignores A.']] },
      { n: 'Two peers behind routers', steps: [['b', 'c', 'Peer C has an open connection to peer B, because C called B.'], ['me', 'b', 'We want to talk to C and ask B for an introduction.'], ['b', 'c', 'B tells C our address, and at the same time tells us C\'s address.'], ['me', 'c', 'Both send a packet to each other at the same moment. Each router sees an outgoing packet first and lets the answer in.']] },
      { n: 'The tracker is down', steps: [['me', 'tracker', 'The request to the tracker gets no answer.'], ['me', 'dht', 'The client asks DHT nodes for the info hash. They point to nodes that are closer and closer.'], ['dht', 'me', 'After a few steps, a node answers with a list of peers.'], ['me', 'a', 'From here on, everything works as usual.']] }
    ]
  },
  deep: [
    { t: 'Pieces and hashes: trusting data from strangers', h: `<p>The publisher cuts the file into equal pieces and calculates a hash, a fingerprint, for each one. These fingerprints come from the publisher's HTTPS site. The pieces may then come from anyone: if the fingerprint matches, the piece is correct, no matter who sent it.</p><p>Why not one hash for the complete file? Because then you would find out only at the end that something is wrong, and not which part. With 5,000 pieces, a bad one costs you 1 MB.</p><p>Choosing the size is a trade-off. A peer can share only finished and checked pieces, so small pieces get people sharing sooner. But each piece needs a hash in the description, and a message to all partners when it arrives. With 16 KB pieces, our file would need more than 300,000 hashes, about 10 MB.</p><p>Version 2 of the protocol solves this with a <b>hash tree</b>. Each 16 KB block has a hash. Pairs of hashes are hashed again, up to a single one at the top. The description needs only the top, and a peer can send the few hashes that prove one block. It also uses SHA-256, because SHA-1, used in the first version, is no longer considered safe.</p><p>A fingerprint proves that the piece matches the description. It does not prove that the description is from the real publisher. That comes from HTTPS and a signature.</p>` },
    { t: 'Which piece next: the rarest one', h: `<p>Imagine that everybody downloads from beginning to end. Then all have the first half, nobody has the last pieces, and everybody waits for the one seed. If that seed goes offline, the download is stuck for everyone at 97%.</p><p>So the client counts how many of its partners have each piece, and asks for the one that the fewest have. This does two things. Rare pieces are copied before their owner leaves. And you get something that others still need, so you have something to trade.</p><p>There are two exceptions:</p><ul><li><b>The start.</b> A new peer has nothing to offer. A rare piece is slow to get, because few have it. So take a random piece first, to be able to trade quickly.</li><li><b>The end.</b> The last few blocks may hang on one slow peer. So ask several peers for the same last blocks, and cancel the rest when one answers. This is called endgame mode.</li></ul><p>No one knows the complete picture, only the 50 or so partners. In practice this local view is good enough. It is a nice lesson: a simple local rule can give a good global result without a coordinator.</p>`, code: `function nextPiece(mine, partners) {\n  const wanted = new Map();                  // piece -> how many partners have it\n  for (const p of partners)\n    if (!p.chokesUs)\n      for (const piece of p.pieces)\n        if (!mine.has(piece)) wanted.set(piece, 0);\n  for (const p of partners)                  // count everyone, also those who choke us\n    for (const piece of p.pieces)\n      if (wanted.has(piece)) wanted.set(piece, wanted.get(piece) + 1);\n  const all = [...wanted];\n  if (!all.length) return null;\n  if (mine.size === 0) return all[Math.floor(Math.random() * all.length)][0];\n  const min = Math.min(...all.map(([, n]) => n));\n  const rare = all.filter(([, n]) => n === min);   // pick by chance among the rarest\n  return rare[Math.floor(Math.random() * rare.length)][0];\n}` },
    { t: 'Whom to upload to: tit-for-tat', h: `<p>Uploading costs something and brings nothing directly, so a selfish client would switch it off. If all did that, only the seed would be left.</p><p>BitTorrent's answer is simple. Upload to the peers that upload to you. In the original specification, a client sends data to <b>four</b> interested peers at a time: those from which it currently gets the best speed. All others are "choked", which means they get nothing for now. The choice is renewed every <b>10 seconds</b>. More often would be wasteful, because a connection needs a moment to reach full speed.</p><p>But then a newcomer with nothing to offer would never get anything. So there is one extra place for a <b>random</b> peer, changed every <b>30 seconds</b>. This is called optimistic unchoking. It gives newcomers their first piece, and it is also how you discover better partners.</p><p>A seed needs nothing back, so it sends to those who can take the data fastest, or it takes turns.</p><p>Is it cheat-proof? No. Researchers built clients that give less than their fair share and still download quickly. It is good enough: giving is clearly better than not giving, and there is no bank, no account and no referee to run.</p>` },
    { t: 'Finding peers: tracker and DHT', h: `<p>A <b>tracker</b> is an ordinary web service with a list. It is easy to build, quick, and gives the publisher numbers. With 100,000 peers it answers about 56 requests a second. But if it is down, nobody new can join.</p><p>The <b>DHT</b> (distributed hash table) spreads that list over all clients. Each client picks a random 160-bit number as its id. Info hashes are 160-bit numbers too. The rule is: the peers for a download are stored on the nodes whose ids are <b>closest</b> to its info hash. "Close" means that the two numbers begin with the same bits.</p><p>To find them, ask any node you know. It returns the 8 nodes it knows that are closest. Ask those, and they know closer ones. Each step brings you at least one bit nearer, usually more. So in a network of a million nodes you need at most about 20 steps, and normally far fewer. It is like asking for directions: first the country, then the city, then the street.</p><p>Compare this with [[consistent-hashing]]: it has the same idea of placing keys near node ids, but here no node knows the full member list.</p><p>The very first contact needs a known address, which comes with the client. And nodes can lie, so the DHT only gives hints. The hashes still protect the file.</p>` },
    { t: 'Home routers: why peers cannot simply connect', h: `<p>At home, your computer has a private address such as 192.168.1.20. The router has the only public one. When you open a website, the router notes "answers from that server go to 192.168.1.20". This translation is called <b>NAT</b>. When an unknown peer sends a packet to your router, there is no such note, so the router drops it.</p><p>A server on the internet never has this problem. Two home computers nearly always do. There are three remedies, tried in this order:</p><ol><li><b>Ask the router</b> to open a port, with a protocol such as UPnP. This works on many home routers and on almost no company network.</li><li><b>Hole punching.</b> A peer that is connected to both tells each the address of the other. Both send a packet at the same time. Each router has now seen an outgoing packet, so it lets the incoming one through. It works with most routers, but not with all.</li><li><b>Give up on this pair.</b> As long as one of the two can be reached, they can connect in that direction. And there are plenty of other peers.</li></ol><p>Video calls have the same problem, but there you cannot choose another partner. So they use a relay server as the last option, which forwards all the data and costs money.</p>` },
    { t: 'The same idea inside a data centre', h: `<p>Suppose you start a new version on 8,000 servers, and each must load a 1 GB container image. One registry with 25 Gbit/s needs about 43 minutes. This is a release day several times a day.</p><p>Uber built a peer-to-peer registry for this, called Kraken, and reports that it supports at least 8,000 hosts in a cluster, and that the size of the cluster has no big effect on the speed. Windows can also load updates from other computers in the same office (Delivery Optimization).</p><p>With your own machines, several things become easier:</p><ul><li>You do not need tit-for-tat. You control the program, so every machine shares.</li><li>There is no NAT between the servers, and no strangers.</li><li>A central tracker is fine. It can even tell machines to prefer partners in the same rack, which saves the expensive links between rooms.</li></ul><p>What stays is the core: pieces, hashes and many sources. When an interviewer asks for "BitTorrent", ask which of the two worlds they mean. It changes half of the design.</p>` }
  ],
  decisions: [
    { q: `Peer-to-peer or a CDN?`, options: [{ n: 'CDN', good: 'Works everywhere. Speed is predictable. No software to install.', bad: 'You pay for each gigabyte.' }, { n: 'Peer-to-peer with our own seed', good: 'Costs stay nearly flat when demand explodes.', bad: 'Needs a client program. Some networks block it. Useless for rare files.' }, { n: 'Both', good: 'Peers when possible, CDN for the rest.', bad: 'Two systems to run.' }], pick: 2, why: `Release day for one large file suits peers perfectly. But people on company networks, and those who come a year later, need an ordinary link.`, flip: `If the file is under about 100 MB, or if the people who need it are few, use only a CDN. The effort for peers does not pay.` },
    { q: `How do peers find each other?`, options: [{ n: 'Tracker only', good: 'Simple and fast. You can count downloads.', bad: 'If it is down, nobody new can join.' }, { n: 'DHT only', good: 'No server at all.', bad: 'Slower to start. Open to false entries. Hard to measure.' }, { n: 'Tracker first, DHT as second way', good: 'Fast in the normal case, and works in the bad case.', bad: 'More code in the client.' }], pick: 2, why: `The two fail for different reasons, so together they almost never fail at the same time.`, flip: `In a data centre, run two trackers and leave the DHT out. You can watch and repair a tracker. A DHT is hard to debug.` },
    { q: `In which order do we fetch pieces?`, options: [{ n: 'From first to last', good: 'You can use the beginning early.', bad: 'Everybody has the same pieces and nobody has the end.' }, { n: 'Random', good: 'Simple, and surprisingly good.', bad: 'Rare pieces can die out when their owner leaves.' }, { n: 'Rarest first', good: 'All pieces stay available. You always have something to trade.', bad: 'The file is useless until it is complete.' }], pick: 2, why: `An operating system image cannot be used before it is complete, so order does not matter to the user. Availability does.`, flip: `If people watch a video during the download, fetch the next minute in order, and the rest by rarity.` },
    { q: `How large should a piece be?`, options: [{ n: '16 KB to 256 KB', good: 'New peers can share after a second.', bad: 'Many hashes and many "I have it" messages.' }, { n: 'About 1 MB', good: 'A short hash list, and still quick to share.', bad: 'A bad piece costs 1 MB.' }, { n: '16 MB or more', good: 'Very little overhead.', bad: 'A slow peer needs a long time until it can share anything.' }], pick: 1, why: `5 GB gives 5,000 pieces and a description of 160 KB. A peer that receives 10 Mbit/s finishes a piece in under a second.`, flip: `For a 100 GB file in a data centre with 25 Gbit/s links, larger pieces reduce the messages and cost nothing.` }
  ],
  failures: [
    { if: `The tracker goes down on release day.`, then: `Peers that are already connected notice nothing. New ones ask the DHT. Connected peers can also tell each other about more peers. The tracker's list is only in memory, and fills again when peers report.` },
    { if: `A peer sends wrong data, by accident or on purpose.`, then: `The hash does not match and the piece is thrown away. If its blocks came from several peers, we do not know who was guilty. So fetch the piece again from only one peer, and compare which blocks were different. Then block the sender.` },
    { if: `The last seed leaves when the others have 98%.`, then: `If the group together has all pieces, everyone can still finish. If one piece exists nowhere, all are stuck. That is why rarest first matters, and why the publisher keeps two seed servers online.` },
    { if: `Our website is hacked and the description is replaced.`, then: `Then all hashes match, for a malicious file. Hashes do not help here. So sign the description with a key that is not on the web server, and let the client or the installer check the signature. See [[encryption]].` },
    { if: `Uploading fills the connection of the user, and their video call stops working.`, then: `Limit uploads to a part of the measured speed, and use a transport that slows down when the line becomes busy (uTP was made for this). If the user complains, you have already lost them, so choose careful defaults.` },
    { if: `A company network blocks all peer connections.`, then: `After about 30 seconds without a partner, the client loads pieces from the CDN with ordinary HTTPS range requests. They are checked with the same hashes. The user only sees a progress bar.` }
  ],
  mistakes: [
    { m: `Downloading pieces from first to last.`, fix: `Everyone ends up with the same pieces and has nothing to trade. Take the rarest first.` },
    { m: `One hash for the complete file.`, fix: `After 5 GB you learn that something is wrong, but not what. Use one hash per piece.` },
    { m: `Sending the file through the tracker.`, fix: `The tracker only introduces people. If data went through it, it would be the same bottleneck as before.` },
    { m: `Believing that a hash proves who made the file.`, fix: `It proves that the data matches the description. Who wrote the description is proved by HTTPS and a signature.` },
    { m: `Assuming that any two computers can connect.`, fix: `Most home computers are behind NAT. Plan for opening ports, hole punching, and pairs that never work.` },
    { m: `Using peer-to-peer for everything, because it is clever.`, fix: `It needs many people who want the same thing at the same time. Without them, it is a slow download with extra steps.` }
  ],
  lld: {
    zoom: `We open the <b>New downloader</b> box: the client program on the user's computer. The tracker is a small web service with a list, and the DHT is a protocol of its own. The client is where every idea on this page turns into code: requesting blocks, checking hashes, rarest first, tit-for-tat. We look at its core, the <code>TorrentSession</code> for one download. Sockets, the disk and the tracker stay outside behind <code>PeerConnection</code>, <code>PieceStore</code> and a peer source that simply hands over new connections.`,
    flow: [
      `A <code>PeerConnection</code> finishes the handshake and sends its bitfield. <code>RarestFirstPicker</code> adds 1 to the count of every piece that peer has. Each later <code>have</code> message adds 1 more.`,
      `When the peer unchokes us, <code>TorrentSession.requestMore(peer)</code> keeps 5 block requests open with it. It first continues pieces that are already started, so they finish quickly. Otherwise it asks <code>PiecePicker.next</code> for the rarest piece this peer has, and creates a <code>PartialPiece</code>.`,
      `Each arriving 16 KB block goes to <code>onBlock</code>. The block is copied into the <code>PartialPiece</code>, which also notes who sent it. Then a new request goes out at once, so the line never stands idle.`,
      `When all blocks of a piece are there, the bytes go to a worker thread. It computes SHA-256, compares with <code>Metainfo.pieceHash</code>, and if it matches, writes the piece with <code>PieceStore.write</code>.`,
      `The result goes back to the session thread in <code>pieceChecked</code>. A good piece is marked in <code>have</code>, and every partner gets a <code>Have</code> message. A bad piece is thrown away and its senders get a strike; three strikes close the connection.`,
      `Every 10 seconds <code>Choker.rechoke</code> unchokes the four interested peers that give us the most, plus one random peer that changes every 30 seconds. Everyone else is choked.`
    ],
    classes: [
      { n: 'TorrentSession', kind: 'class', role: `One download. Owns our progress and the list of partners, and reacts to events. All its fields are touched only by one event-loop thread.`, has: ['Metainfo meta', 'BitSet have', 'Map<Integer, PartialPiece> partial', 'List<PeerConnection> peers', 'PiecePicker picker', 'PieceStore store', 'Choker choker', 'Executor loop, hashers'], does: ['void onBlock(PeerConnection from, int piece, int offset, byte[] bytes)', 'void requestMore(PeerConnection peer)', 'void tick()  // every 10 s: rechoke'] },
      { n: 'Metainfo', kind: 'record', role: `The trusted description from the publisher. Everything a stranger sends is checked against it.`, has: ['byte[] infoHash', 'long length', 'int pieceLength', 'List<byte[]> pieceHashes'], does: ['int pieceCount()', 'int pieceSize(int piece)  // the last one is shorter', 'byte[] pieceHash(int piece)'] },
      { n: 'PartialPiece', kind: 'class', role: `A piece that is being collected: its bytes so far, which blocks were requested or received, and who sent them (needed to find a liar).`, has: ['int index, size', 'byte[] data', 'BitSet requested, received', 'Set<PeerConnection> contributors'], does: ['void put(int offset, byte[] bytes, PeerConnection from)', 'boolean complete()', 'boolean hasUnrequested()', 'int nextUnrequested()', 'void markRequested(int offset)', 'byte[] data()', 'Set<PeerConnection> contributors()', 'int index(), size()'] },
      { n: 'PeerConnection', kind: 'class', role: `One partner: what it has, the choke and interest flags in both directions, how fast data flows each way, and how many requests are open.`, has: ['BitSet theirPieces', 'boolean peerChoking, amChoking, interestedInUs', 'RateMeter down, up  // last 20 s', 'int outstanding, strikes'], does: ['void send(Message m)', 'boolean has(int piece)', 'boolean peerChoking(), interestedInUs()', 'int outstanding()', 'void blockArrived(int bytes)', 'double downloadRate(), uploadRate()', 'void setChoked(boolean choked)', 'int addStrike()', 'void close()'] },
      { n: 'Message', kind: 'interface', role: `The peer protocol as a sealed set of records, so a <code>switch</code> must handle every kind.`, has: ['record Have(int piece)', 'record Request(int piece, int offset, int length)', 'record Piece(int piece, int offset, byte[] bytes)', 'record Choke(), Unchoke(), Interested(), Bitfield(BitSet bits)'] },
      { n: 'PiecePicker', kind: 'interface', role: `"Which piece should I start next from this peer?" The session does not know the rule.`, does: ['OptionalInt next(BitSet mine, Set<Integer> started, PeerConnection peer)', 'void peerHas(int piece)', 'void peerGone(BitSet theirPieces)'] },
      { n: 'RarestFirstPicker', kind: 'class', is: 'PiecePicker', role: `Keeps a count per piece of how many partners have it, picks randomly among the rarest, and picks fully at random for the first few pieces.`, has: ['int[] availability', 'Random random'], does: ['OptionalInt next(BitSet mine, Set<Integer> started, PeerConnection peer)'] },
      { n: 'PieceStore', kind: 'interface', role: `Writes verified pieces to disk and keeps the small resume file with the <code>have</code> bits.`, does: ['void write(int piece, byte[] data)  // throws UncheckedIOException', 'void markComplete()'] },
      { n: 'Choker', kind: 'class', role: `Tit-for-tat: four regular upload places by speed, one optimistic place by chance.`, has: ['Random random', 'PeerConnection optimistic', 'int rounds'], does: ['void rechoke(List<PeerConnection> peers, boolean seeding)'] }
    ],
    patterns: [
      { p: '[[behavioural-patterns|Strategy]]', where: 'PiecePicker, with RarestFirstPicker', why: `The decision "in which order do we fetch pieces?" has a flip for video: next minute in order, the rest by rarity. That is a <code>StreamingPicker</code> passed to the session; nothing else changes.` },
      { p: 'Event loop (single owner)', where: 'TorrentSession and every PeerConnection', why: `50 connections send events in any order. Instead of locks on every field, one thread owns all session state and handles one event at a time. Slow work (hashing, disk) runs elsewhere and posts its result back as a new event.` },
      { p: 'Sealed message types', where: 'Message', why: `A peer can send any message at any time, including ones that make no sense now. Records give each message a clear shape, and the compiler checks that every kind is handled.` },
      { p: '[[testable-code|Dependency injection]]', where: 'Constructor of TorrentSession', why: `The picker, the store, the choker's <code>Random</code> and both executors come from outside. A test can run everything on one thread with a fixed seed and get the same result each time.` }
    ],
    code: { lang: 'Java 21', src: `public final class TorrentSession {
  private static final int BLOCK = 16_384, PIPELINE = 5;
  private final Metainfo meta;
  private final PieceStore store;
  private final PiecePicker picker;
  private final Executor loop;      // ONE thread: owns every field below
  private final Executor hashers;   // worker threads for SHA-256 and disk
  private final BitSet have;
  private final Map<Integer, PartialPiece> partial = new HashMap<>();
  private final List<PeerConnection> peers = new ArrayList<>();
  // constructor sets the fields; "have" comes from the resume file

  /** Runs on the loop thread. */
  void onBlock(PeerConnection from, int piece, int offset, byte[] bytes) {
    from.blockArrived(bytes.length);                 // feeds tit-for-tat, frees a request slot
    PartialPiece p = partial.get(piece);
    if (p == null || have.get(piece)) { requestMore(from); return; }   // late duplicate
    p.put(offset, bytes, from);
    if (p.complete()) {
      partial.remove(piece);
      byte[] data = p.data();
      Set<PeerConnection> senders = Set.copyOf(p.contributors());
      hashers.execute(() -> {                        // 1 MB hash: never on the loop thread
        boolean ok = MessageDigest.isEqual(sha256(data), meta.pieceHash(piece));
        if (ok) store.write(piece, data);
        loop.execute(() -> pieceChecked(piece, ok, senders));   // back to the owner thread
      });
    }
    requestMore(from);                               // keep the line busy
  }

  private void pieceChecked(int piece, boolean ok, Set<PeerConnection> senders) {
    if (ok) {
      have.set(piece);
      for (PeerConnection peer : peers) peer.send(new Message.Have(piece));
      if (have.cardinality() == meta.pieceCount()) store.markComplete();
      return;
    }
    for (PeerConnection peer : senders)              // a stranger lied, or a bit flipped
      if (peer.addStrike() >= 3) peer.close();
    // the piece is neither in "have" nor in "partial", so the picker will offer it again
  }

  void requestMore(PeerConnection peer) {
    while (!peer.peerChoking() && peer.outstanding() < PIPELINE) {
      PartialPiece p = startedPieceFor(peer);        // finish what we started first
      if (p == null) {
        OptionalInt next = picker.next(have, partial.keySet(), peer);   // rarest first
        if (next.isEmpty()) return;                  // this peer has nothing we need
        p = new PartialPiece(next.getAsInt(), meta.pieceSize(next.getAsInt()));
        partial.put(p.index(), p);
      }
      int offset = p.nextUnrequested();
      p.markRequested(offset);
      peer.send(new Message.Request(p.index(), offset, Math.min(BLOCK, p.size() - offset)));
    }
  }

  private PartialPiece startedPieceFor(PeerConnection peer) {
    for (PartialPiece p : partial.values())
      if (peer.has(p.index()) && p.hasUnrequested()) return p;
    return null;
  }

  private static byte[] sha256(byte[] data) {
    try { return MessageDigest.getInstance("SHA-256").digest(data); }   // one per call: not thread-safe
    catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
  }
}

public final class Choker {
  private static final int REGULAR_SLOTS = 4;
  private final Random random;
  private PeerConnection optimistic;
  private int rounds;
  public Choker(Random random) { this.random = random; }

  /** Every 10 seconds, on the loop thread. */
  public void rechoke(List<PeerConnection> peers, boolean seeding) {
    List<PeerConnection> interested = peers.stream().filter(PeerConnection::interestedInUs).toList();
    Comparator<PeerConnection> best = seeding
        ? Comparator.comparingDouble(PeerConnection::uploadRate)     // a seed: who takes data fastest
        : Comparator.comparingDouble(PeerConnection::downloadRate);  // who gives us the most
    Set<PeerConnection> unchoke = interested.stream().sorted(best.reversed())
        .limit(REGULAR_SLOTS).collect(Collectors.toCollection(HashSet::new));
    if (rounds++ % 3 == 0 || optimistic == null || !interested.contains(optimistic)) {  // every 30 s
      List<PeerConnection> rest = interested.stream().filter(p -> !unchoke.contains(p)).toList();
      optimistic = rest.isEmpty() ? null : rest.get(random.nextInt(rest.size()));
    }
    if (optimistic != null) unchoke.add(optimistic);
    for (PeerConnection p : peers) p.setChoked(!unchoke.contains(p));   // sends a message only on change
  }
}` },
    conc: `<p>The client uses the <b>event loop</b> model, like many real torrent clients. One thread owns <code>have</code>, <code>partial</code>, the peer list and every <code>PeerConnection</code>'s counters. Network events, timers and finished hashes are all queued to that thread and handled one by one, so none of these fields needs a lock, and there is no "two threads both start piece 812" bug.</p><p>Hashing 1 MB and writing it to disk take milliseconds, which would stall all 50 connections, so they run on a small worker pool. The worker gets a private copy of the bytes and a copy of the senders, touches nothing else, and hands the result back with <code>loop.execute</code>. That hand-off is the only point where data crosses threads, and the executor's queue makes it visible safely. <code>MessageDigest</code> is not thread-safe, so each hash gets its own instance.</p><p>Nothing is shared between machines except messages. Trust between them comes from hashes, not from coordination.</p>`,
    extend: `<p>The session depends on a picker, a store and a choker, each with one job (Single Responsibility, from [[solid]]). Streaming a film needs a new <code>PiecePicker</code>. The data-centre version from the deep dive needs a <code>Choker</code> that unchokes everyone, since tit-for-tat is for strangers. Fetching from the CDN when peers are blocked is one more source of blocks: an <code>HttpRangeSource</code> that feeds <code>onBlock</code> exactly like a peer, so the hash check stays in one place.</p><p>What we did not abstract: the hash check and the event loop. Every block from every source must pass the same check, so it is not a pluggable step. And making the threading model configurable would only add ways to break it.</p>`,
    test: `<p>Run the session with both executors set to <code>Runnable::run</code>, so the test is single-threaded and repeatable, with fake <code>PeerConnection</code>s that record what was sent. One behaviour each: a correct piece produces one <code>Have</code> to every peer and one write; a wrong piece produces no write, one strike per sender, and the piece is requested again; a choked peer gets no requests; at most 5 requests are ever open per peer.</p><p>For <code>RarestFirstPicker</code>: with counts 3, 1, 1, 2 it only ever returns piece 1 or 2. For <code>Choker</code> with a fixed <code>Random</code>: the four fastest are unchoked, plus one other, and the optimistic peer changes only every third round. An integration test runs ten real clients on localhost with one seed and checks every file is byte-identical, with one client that sends corrupt data.</p>`
  },
  twists: [
    { q: `Now most downloaders are on phones with metered mobile data, so they may not upload at all.`, a: `Go back to Size. The estimate assumed each new peer brings 20 Mbit/s of upload. Set that to nearly zero and the curve takes the shape of one server again: each new person makes it slower for everyone. Tit-for-tat has nothing to reward, and rarest first protects pieces that nobody will pass on. So the pick "Both" tilts almost fully to the CDN side. Phones download from the CDN with range requests, checked against the same hashes. Peers stay useful only for laptops and desktops on home lines, which still swap with each other and with our seed. The CDN bill now grows with every phone, so the goal "our servers send under 5% of the bytes" holds only for desktop users.` },
    { q: `Now a new 5 GB build is published every day, and most users already have yesterday's build.`, a: `Go back to Contract. A new description means a new swarm, so every morning starts with no peers, and our seed carries the first hours alone again. Most of the 5 GB has not changed, so sending it all is waste. Hash each file separately, as version 2 of the protocol does, so that an unchanged file has the same hash in both builds. The client then checks which pieces it already has on disk and fetches only the rest, and peers that hold yesterday's copy of a file can serve it. The release builder now also publishes a short list of what changed. Piece checking, rarest first and tit-for-tat stay the same. The 33 minute estimate shrinks to the size of the change.` },
    { q: `Now a privacy rule says no user's internet address may be shown to strangers.`, a: `Go back to Ask. The clarify answer "peers may see each other's address" was the foundation, because two machines can only swap data directly if each knows where the other is. Without it, the tracker may not hand out peer lists, and the DHT must go, because it publishes who takes part in which download. Two options remain. Peers may swap only inside one trusted network, such as a company office, where the tracker gives out local addresses. Everyone else downloads from the CDN, which sees addresses but does not share them. Relaying peer traffic through our servers would hide addresses, but then we carry every byte again. The hashes and the signed description stay. The "under 5% from us" goal is gone for most users.` }
  ],
  pitch: `With one server, every new downloader makes it slower for all. With peers, each one also brings upload capacity. I cut the file into pieces of about 1 MB and publish a small signed description with a hash for each piece. A client asks a tracker for 50 random peers, or uses the DHT if the tracker is down. Then it exchanges pieces with many of them at once and checks each hash, so it does not have to trust anyone. It takes the rarest pieces first, so that none die out, and uploads mainly to peers that upload to it, with one random place for newcomers. For 5 GB and 100,000 people, the ideal time drops from about 111 hours to 33 minutes. I keep our own seed and a CDN link, because some networks block peers, and old files have none.`,
  asks: [
    { q: `What is the weakest point of this design?`, a: `It depends on popularity. On release day it is brilliant. One year later there may be no peers at all, and then our seed is just a normal server. So I never promise a speed that depends on other people.` },
    { q: `How do you stop people who only download?`, a: `I do not stop them, I serve them last. Tit-for-tat gives the good places to peers that give something back. Somebody who never uploads lives from the random place and from seeds. It is not perfect, but it needs no accounts and no central control.` },
    { q: `How many connections should a client have?`, a: `About 50 open ones, but it uploads to only four or five at a time. Many connections give a good view of which pieces are rare. Few active uploads keep each one fast, because many parallel transfers on a home line disturb each other.` },
    { q: `What about several files in one release?`, a: `In the first version of the protocol, they are treated as one long row of bytes, so a piece can contain the end of one file and the start of the next. Version 2 hashes each file separately, which also lets you recognise the same file in two releases.` },
    { q: `Does the DHT put users at risk?`, a: `It shows which internet addresses take part in which download, and anyone can read that. It can also return false addresses. The file is protected by hashes, but privacy is not. I would tell users, and offer the CDN download as the private option.` },
    { q: `How would you roll out a security update with this?`, a: `First encrypt the files and spread them quietly to a part of the machines. At release time, publish the key. Then everybody has it at nearly the same moment, and attackers get no early look. And I would update in steps, so that a bad update does not reach all machines at once.` },
    { q: `How do you measure success without a central server?`, a: `The client can report a few numbers, if the user agrees: the time needed, the share of bytes that came from peers, and how often it had to use the CDN. On our side I would watch how many bytes the seeds send compared with the total.` }
  ],
  quiz: [
    { q: `Why does the download not get slower when more people join?`, o: ['The tracker gets faster', 'Each new person also uploads', 'The file gets smaller', 'The publisher adds servers'], a: 1, why: `Demand grows, but the supply of upload capacity grows with it. With a single server, only demand grows.` },
    { q: `A piece comes from an unknown peer. How do you know it is correct?`, o: ['The tracker confirmed the peer', 'The peer has a good reputation', 'The connection is encrypted', 'Its hash matches the one in the publisher\'s description'], a: 3, why: `You trust the description, not the sender. Encryption would only prove that nobody changed the bytes on the way.` },
    { q: `Why ask for the rarest piece first?`, o: ['It keeps every piece available, even when peers leave', 'Rare pieces are smaller', 'The tracker demands it', 'It saves hashes'], a: 0, why: `A piece that only one peer has disappears with that peer. Copying it early removes this risk.` },
    { q: `What is the random upload place, changed every 30 seconds, good for?`, o: ['To annoy selfish peers', 'To save bandwidth', 'To give newcomers a first piece and to find better partners', 'To test the hashes'], a: 2, why: `A newcomer has nothing to trade. Without this place it would never get started.` },
    { q: `Which job is the worst fit for peer-to-peer?`, o: ['A new Linux image on release day', 'A container image for 8,000 servers', 'A game update of 60 GB', 'A personal invoice as a PDF for each customer'], a: 3, why: `Each invoice has exactly one reader. Nobody else has it, or should have it, so nobody can share it.` },
    { q: `You control all the machines in a data centre. Which part can you leave out?`, o: ['Hashes for the pieces', 'Tit-for-tat', 'Cutting the file into pieces', 'A way to find other machines'], a: 1, why: `Tit-for-tat exists because strangers may be selfish. Your own machines share because you programmed them to.` }
  ],
  recap: [`If every consumer is also a supplier, the system grows with its load.`, `Get a small list of hashes from a trusted source, and the large data may come from anywhere.`, `Simple local rules, such as rarest first, can replace a central coordinator.`, `Design incentives as carefully as protocols when you do not control the participants.`, `Give a lookup two independent ways that fail for different reasons.`, `Ask first whether the machines are yours. The answer removes or adds half of the design.`, `Always keep a boring fallback, here a plain HTTPS download.`],
  sources: [
    { t: 'BEP 3: The BitTorrent Protocol Specification', u: 'https://www.bittorrent.org/beps/bep_0003.html' },
    { t: 'BEP 5: DHT Protocol', u: 'https://www.bittorrent.org/beps/bep_0005.html' },
    { t: 'BEP 55: Holepunch extension', u: 'https://www.bittorrent.org/beps/bep_0055.html' },
    { t: 'Bram Cohen: Incentives Build Robustness in BitTorrent (PDF)', u: 'https://www.bittorrent.org/bittorrentecon.pdf' },
    { t: 'Uber: Introducing Kraken, a peer-to-peer Docker registry', u: 'https://www.uber.com/us/en/blog/introducing-kraken/' },
    { t: 'Microsoft: What is Delivery Optimization?', u: 'https://learn.microsoft.com/en-us/windows/deployment/do/waas-delivery-optimization' }
  ]
});
