// Server-logic tests: node test.js
'use strict';
const assert = require('assert');
const { _test } = require('./api/game.js');
const A = _test.actions;
let passed = 0;
const ok = (name, fn) => { fn(); passed++; console.log('✓', name); };

// ---- question bank ----
ok('question bank: 160 original bilingual dilemmas, 10 categories x16', () => {
  assert.strictEqual(_test.QUESTIONS.length, 160);
  assert.strictEqual(_test.CATEGORIES.length, 10);
  for (const cat of _test.CATEGORIES)
    assert.strictEqual(_test.QUESTIONS.filter(q => q[0] === cat).length, 16, cat);
  const seen = new Set();
  for (const [cat, ar, en, choices] of _test.QUESTIONS) {
    assert.ok(_test.CATEGORIES.includes(cat));
    assert.ok(ar.length > 5 && en.length > 5);
    assert.ok(!seen.has(ar), 'duplicate question: ' + ar); seen.add(ar);
    assert.ok(choices.length >= 2 && choices.length <= 4);
    for (const [ca, ce] of choices) assert.ok(ca && ce);
  }
});

function makeRoom(mode, names, settings) {
  const host = A.create({ name: names[0], mode, settings });
  const creds = [{ code: host.code, playerId: host.playerId, secret: host.secret }];
  for (let i = 1; i < names.length; i++) {
    const g = A.join({ code: host.code, name: names[i] });
    creds.push({ code: host.code, playerId: g.playerId, secret: g.secret });
  }
  return { code: host.code, creds, host };
}
const wrongChoice = (room, right) => (right + 1) % room.question.choices.length;

// ---- create / join / auth ----
const { code, creds, host } = makeRoom('custom', ['كريم', 'مريم', 'عمر'], { rounds: 3, timer: 30, category: 'food' });
const [H, G, O] = creds;
ok('create room + join by 4-letter code', () => {
  assert.match(code, /^[A-Z2-9]{4}$/);
  assert.strictEqual(A.state(H).room.players.length, 3);
  assert.strictEqual(A.state(H).room.mode, 'custom');
});
ok('bad secret rejected', () => assert.throws(() => A.state({ ...H, secret: 'nope' })));
ok('joining a missing room rejected', () => assert.throws(() => A.join({ code: 'ZZZZ', name: 'x' })));
ok('non-host cannot start or change mode', () => {
  assert.throws(() => A.start(G));
  assert.throws(() => A.setMode({ ...G, mode: 'speed' }));
});

// ---- custom mode + secrecy + phase flow + exact scoring ----
// Round 1: answers H=0,G=1,O=0 (clamped to choice count), everyone predicts all correctly.
let room = A.start(H).room;
ok('custom mode: host rounds/timer/category honoured', () => {
  assert.strictEqual(room.phase, 'answering');
  assert.strictEqual(room.roundsTotal, 3);
  assert.strictEqual(room.question.category, 'food');
  assert.ok(room.phaseEndsAt - Date.now() > 28000 && room.phaseEndsAt - Date.now() <= 30000);
});
const n1 = room.question.choices.length;
const ans1 = { [H.playerId]: 0, [G.playerId]: 1 % n1, [O.playerId]: 0 };
A.answer({ ...H, choice: ans1[H.playerId] });
ok('secrecy: other player payload contains no choice before reveal', () => {
  const guestView = A.state(G).room;
  assert.strictEqual(guestView.reveal, null);
  assert.strictEqual(guestView.myAnswer, null);
  assert.strictEqual(guestView.answers, undefined);
  const hostEntry = guestView.players.find(p => p.id === H.playerId);
  assert.strictEqual(hostEntry.hasAnswered, true);       // boolean only
  assert.strictEqual(hostEntry.answer, undefined);
  assert.strictEqual(hostEntry.choice, undefined);
  assert.ok(!JSON.stringify(guestView).includes('"answers"'));
  assert.ok(!JSON.stringify(guestView).includes('secretHash'));
});
A.answer({ ...G, choice: ans1[G.playerId] });
room = A.answer({ ...O, choice: ans1[O.playerId] }).room;
ok('phase: answering -> predicting when everyone answered', () =>
  assert.strictEqual(room.phase, 'predicting'));
ok('cannot predict yourself', () =>
  assert.throws(() => A.predict({ ...H, targetId: H.playerId, choice: 0 })));
for (const me of creds) for (const t of creds)
  if (t.playerId !== me.playerId) room = A.predict({ ...me, targetId: t.playerId, choice: ans1[t.playerId] }).room;
ok('phase: predicting -> reveal when all predictions in; exact scoring round 1', () => {
  assert.strictEqual(room.phase, 'reveal');
  for (const p of room.players) {
    assert.strictEqual(room.reveal.gains[p.id].correct, 2);
    assert.strictEqual(room.reveal.gains[p.id].base, 200);   // 2 x 100
    assert.strictEqual(room.reveal.gains[p.id].bonus, 0);    // streak 1 => no bonus yet
    assert.strictEqual(room.reveal.gains[p.id].total, 200);
    assert.strictEqual(p.score, 200);
    assert.strictEqual(p.streak, 1);
  }
  assert.deepStrictEqual(room.reveal.answers, ans1);
});
ok('non-host cannot advance', () => assert.throws(() => A.next(G)));

// Round 2: all correct again => streak 2, bonus 10, gain 210, cumulative 410.
room = A.next(H).room;
assert.strictEqual(room.phase, 'answering'); assert.strictEqual(room.round, 2);
const ans2 = {}; creds.forEach((c, i) => { ans2[c.playerId] = i % room.question.choices.length; });
for (const c of creds) room = A.answer({ ...c, choice: ans2[c.playerId] }).room;
for (const me of creds) for (const t of creds)
  if (t.playerId !== me.playerId) room = A.predict({ ...me, targetId: t.playerId, choice: ans2[t.playerId] }).room;
ok('streak bonus: round 2 gain = 200 + 10, cumulative 410', () => {
  assert.strictEqual(room.phase, 'reveal');
  for (const p of room.players) {
    assert.strictEqual(room.reveal.gains[p.id].bonus, 10);
    assert.strictEqual(room.reveal.gains[p.id].total, 210);
    assert.strictEqual(p.score, 410);
    assert.strictEqual(p.streak, 2);
  }
});

// Round 3: host predicts both right, others all wrong => streaks reset for them.
room = A.next(H).room;
const ans3 = {}; creds.forEach((c, i) => { ans3[c.playerId] = (i + 1) % room.question.choices.length; });
for (const c of creds) room = A.answer({ ...c, choice: ans3[c.playerId] }).room;
for (const me of creds) for (const t of creds) {
  if (t.playerId === me.playerId) continue;
  const choice = me.playerId === H.playerId ? ans3[t.playerId] : wrongChoice(room, ans3[t.playerId]);
  room = A.predict({ ...me, targetId: t.playerId, choice }).room;
}
ok('wrong predictions: no points, streak resets; host streak 3 bonus 20', () => {
  const g = room.reveal.gains;
  assert.strictEqual(g[H.playerId].total, 220); // 200 + 20
  assert.strictEqual(g[G.playerId].total, 0);
  assert.strictEqual(g[O.playerId].total, 0);
  assert.strictEqual(room.players.find(p => p.id === G.playerId).streak, 0);
});
room = A.next(H).room;
ok('phase: reveal -> finished after last round, podium winner is host (630)', () => {
  assert.strictEqual(room.phase, 'finished');
  assert.strictEqual(room.winner.id, H.playerId);
  assert.strictEqual(room.winner.score, 630);
  assert.deepStrictEqual(room.standings.map(s => s.score), [630, 410, 410]);
});
room = A.rematch(H).room;
ok('rematch returns to lobby with scores reset', () => {
  assert.strictEqual(room.phase, 'lobby');
  assert.ok(room.players.every(p => p.score === 0));
});

// ---- hot seat: only the target answers, target cannot predict, rotation ----
{
  const hs = makeRoom('hotseat', ['أ', 'ب', 'ج']);
  const [a, b, c] = hs.creds;
  let r = A.start(a).room;
  ok('hot seat: round 1 target is first player', () => {
    assert.strictEqual(r.targetId, a.playerId);
    assert.strictEqual(r.phase, 'answering');
  });
  ok('hot seat: non-target cannot answer', () => {
    assert.throws(() => A.answer({ ...b, choice: 0 }));
    assert.throws(() => A.answer({ ...c, choice: 0 }));
  });
  r = A.answer({ ...a, choice: 0 }).room;
  assert.strictEqual(r.phase, 'predicting');
  ok('hot seat: target cannot predict', () =>
    assert.throws(() => A.predict({ ...a, targetId: a.playerId, choice: 0 })));
  A.predict({ ...b, targetId: a.playerId, choice: 0 });               // correct
  r = A.predict({ ...c, targetId: a.playerId, choice: wrongChoice(r, 0) }).room; // wrong
  ok('hot seat scoring: +100 correct, target mystery +50 per wrong guess', () => {
    assert.strictEqual(r.phase, 'reveal');
    assert.strictEqual(r.reveal.gains[b.playerId].total, 100);
    assert.strictEqual(r.reveal.gains[c.playerId].total, 0);
    assert.strictEqual(r.reveal.gains[a.playerId].mystery, 50);
    assert.strictEqual(r.reveal.gains[a.playerId].total, 50);
  });
  r = A.next(a).room;
  ok('hot seat: target rotates to second player in round 2', () =>
    assert.strictEqual(r.targetId, b.playerId));
}

// ---- team battle: 2v2, predict opponents only, team totals ----
{
  const tm = makeRoom('team', ['أ', 'ب', 'ج', 'د']);
  let r = A.start(tm.creds[0]).room;
  ok('team battle: teams split 2v2', () => {
    assert.strictEqual(r.players.filter(p => p.team === 'A').length, 2);
    assert.strictEqual(r.players.filter(p => p.team === 'B').length, 2);
  });
  const answers = {};
  tm.creds.forEach((c, i) => { answers[c.playerId] = i % r.question.choices.length; });
  for (const c of tm.creds) r = A.answer({ ...c, choice: answers[c.playerId] }).room;
  const teamOf = id => r.players.find(p => p.id === id).team;
  ok('team battle: predicting a teammate is rejected', () => {
    const me = tm.creds[0];
    const mate = tm.creds.find(c => c.playerId !== me.playerId && teamOf(c.playerId) === teamOf(me.playerId));
    assert.throws(() => A.predict({ ...me, targetId: mate.playerId, choice: 0 }));
  });
  for (const me of tm.creds) for (const t of tm.creds)
    if (teamOf(t.playerId) !== teamOf(me.playerId))
      r = A.predict({ ...me, targetId: t.playerId, choice: answers[t.playerId] }).room;
  ok('team battle: each predicts 2 opponents correctly, team totals 400-400', () => {
    assert.strictEqual(r.phase, 'reveal');
    for (const p of r.players) assert.strictEqual(r.reveal.gains[p.id].total, 200);
    assert.deepStrictEqual(r.teamScores, { A: 400, B: 400 });
  });
  const small = makeRoom('team', ['أ', 'ب']);
  ok('team battle: refuses to start with fewer than 4 players', () =>
    assert.throws(() => A.start(small.creds[0])));
}

// ---- chaos twists: double points and reversed prediction ----
{
  const ch = makeRoom('chaos', ['أ', 'ب']);
  const [a, b] = ch.creds;
  let r = A.start(a).room;
  assert.ok(_test.TWISTS.includes(r.twist));
  _test.state.rooms[ch.code].twist = 'double'; // force twist for exact math
  A.answer({ ...a, choice: 0 });
  r = A.answer({ ...b, choice: 0 }).room;
  A.predict({ ...a, targetId: b.playerId, choice: 0 });
  r = A.predict({ ...b, targetId: a.playerId, choice: 0 }).room;
  ok('chaos double: correct prediction pays 200 instead of 100', () => {
    assert.strictEqual(r.reveal.gains[a.playerId].total, 200);
    assert.strictEqual(r.reveal.gains[b.playerId].total, 200);
  });
  r = A.next(a).room;
  _test.state.rooms[ch.code].twist = 'reversed';
  A.answer({ ...a, choice: 0 });
  r = A.answer({ ...b, choice: 0 }).room;
  A.predict({ ...a, targetId: b.playerId, choice: wrongChoice(r, 0) }); // "wrong" = scores
  r = A.predict({ ...b, targetId: a.playerId, choice: 0 }).room;        // exact = no score
  ok('chaos reversed: non-matching prediction scores, matching does not', () => {
    assert.strictEqual(r.reveal.gains[a.playerId].correct, 1);
    assert.strictEqual(r.reveal.gains[a.playerId].total, 110); // 100 + streak-2 bonus 10
    assert.strictEqual(r.reveal.gains[b.playerId].correct, 0);
    assert.strictEqual(r.reveal.gains[b.playerId].total, 0);
  });
}

// ---- speed mode timers + timeout transitions ----
{
  const sp = makeRoom('speed', ['أ', 'ب']);
  const [a, b] = sp.creds;
  let r = A.start(a).room;
  ok('speed mode: 10-second phase timer', () => {
    const left = r.phaseEndsAt - Date.now();
    assert.ok(left > 8000 && left <= 10000, 'left=' + left);
  });
  const internal = _test.state.rooms[sp.code];
  A.answer({ ...a, choice: 0 }); // only host answers, then time runs out
  internal.phaseEndsAt = Date.now() - 1;
  r = A.state(a).room;
  ok('timeout: answering -> predicting with partial answers', () =>
    assert.strictEqual(r.phase, 'predicting'));
  ok('predicting a player who never answered is rejected', () =>
    assert.throws(() => A.predict({ ...a, targetId: b.playerId, choice: 0 })));
  internal.phaseEndsAt = Date.now() - 1;
  r = A.state(a).room;
  ok('timeout: predicting -> reveal, no predictions means no points', () => {
    assert.strictEqual(r.phase, 'reveal');
    assert.ok(r.players.every(p => p.score === 0));
  });
  ok('late answer after reveal rejected', () =>
    assert.throws(() => A.answer({ ...b, choice: 0 })));
}

// ---- chat + reactions + room cap ----
{
  const cm = makeRoom('classic', ['أ', 'ب']);
  A.chat({ ...cm.creds[0], text: 'يلا بينا!' });
  A.reaction({ ...cm.creds[1], emoji: '🔥' });
  const r = A.state(cm.creds[0]).room;
  ok('chat and reactions appear in room state', () => {
    assert.strictEqual(r.chat[r.chat.length - 1].text, 'يلا بينا!');
    assert.strictEqual(r.reactions[r.reactions.length - 1].emoji, '🔥');
  });
  const big = makeRoom('classic', ['p0']);
  for (let i = 1; i < 12; i++) A.join({ code: big.code, name: 'p' + i });
  ok('room caps at 12 players', () => {
    assert.strictEqual(A.state(big.creds[0]).room.players.length, 12);
    assert.throws(() => A.join({ code: big.code, name: 'extra' }));
  });
}

// HTTP handler smoke test
(async () => {
  const http = require('http');
  const handler = require('./api/game.js');
  const srv = http.createServer((req, res) => handler(req, res));
  await new Promise(r => srv.listen(0, r));
  const port = srv.address().port;
  const resp = await fetch('http://127.0.0.1:' + port + '/api/game', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'create', name: 'HTTP', mode: 'classic' }),
  });
  const j = await resp.json();
  assert.strictEqual(j.ok, true);
  assert.match(j.data.code, /^[A-Z2-9]{4}$/);
  srv.close();
  passed++; console.log('✓ HTTP handler creates a room');
  console.log('\nLOGIC OK — ' + passed + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });
