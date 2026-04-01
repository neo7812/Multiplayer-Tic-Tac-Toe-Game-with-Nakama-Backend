import { Client } from '@heroiclabs/nakama-js';

const OP = { MOVE: 1, STATE_UPDATE: 2, GAME_START: 3, GAME_END: 4, TIMER_UPDATE: 5, ERROR: 6 };
const client = new Client('defaultkey', '127.0.0.1', '7350', false);
const decoder = new TextDecoder();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = (c, m) => { if (!c) throw new Error(m); };

async function authPlayer(name) {
  const deviceId = `smoke_${name}_${Date.now()}_${Math.floor(Math.random() * 1e9)}`;
  const username = `${name}_${Math.floor(Math.random() * 1e6)}`;
  const session = await client.authenticateDevice(deviceId, true, username);
  const socket = client.createSocket(false, false);
  await socket.connect(session, true);

  const s = { name, session, socket, userId: session.user_id, matchData: [], matched: [] };
  socket.onmatchdata = (msg) => {
    let payload = {};
    try { payload = JSON.parse(decoder.decode(msg.data)); } catch {}
    s.matchData.push({ matchId: msg.match_id, opCode: msg.op_code, payload });
  };
  socket.onmatchmakermatched = (m) => s.matched.push(m);
  return s;
}

async function waitFor(predicate, timeoutMs = 15000, stepMs = 120) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const v = await predicate();
    if (v) return v;
    await sleep(stepMs);
  }
  return null;
}

async function waitForOp(players, opCode, timeoutMs = 15000) {
  return waitFor(() => {
    for (const p of players) {
      const idx = p.matchData.findIndex((e) => e.opCode === opCode);
      if (idx >= 0) {
        const [ev] = p.matchData.splice(idx, 1);
        return { player: p, event: ev };
      }
    }
    return null;
  }, timeoutMs);
}

async function callRpc(session, id, payload = {}) {
  const res = await client.rpc(session, id, payload);
  return res.payload ?? {};
}

function parseLabel(label) {
  try {
    return typeof label === 'string' ? JSON.parse(label) : (label ?? {});
  } catch {
    return {};
  }
}

async function main() {
  console.log('SMOKE: Authenticating players...');
  const p1 = await authPlayer('SmokeOne');
  const p2 = await authPlayer('SmokeTwo');

  try {
    console.log('SMOKE: Test 1 - create room + list_open_matches + join by room id');
    const createdTimed = await callRpc(p1.session, 'create_match', { timer: true });
    assert(createdTimed.matchId, 'create_match(timer=true) did not return matchId');

    const j1 = await p1.socket.joinMatch(createdTimed.matchId);
    const label1 = parseLabel(j1.label);
    assert(label1.timerEnabled === true, 'Created timed room label is not timerEnabled=true');

    const foundTimed = await waitFor(async () => {
      const openTrue = await callRpc(p1.session, 'list_open_matches', { timer: true, limit: 50 });
      return Array.isArray(openTrue.rooms) && openTrue.rooms.some((r) => r.matchId === createdTimed.matchId);
    }, 7000, 300);
    assert(foundTimed, 'Timed room was not discoverable in list_open_matches(timer=true)');

    const openFalse = await callRpc(p1.session, 'list_open_matches', { timer: false, limit: 50 });
    assert(Array.isArray(openFalse.rooms) && !openFalse.rooms.some((r) => r.matchId === createdTimed.matchId), 'Timed room leaked into timer=false list');

    await p2.socket.joinMatch(createdTimed.matchId);
    const gs = await waitForOp([p1, p2], OP.GAME_START, 10000);
    assert(gs, 'GAME_START not received after room join');
    assert(gs.event.payload.timerEnabled === true, 'Joined created timed room but GAME_START.timerEnabled != true');

    console.log('SMOKE: Test 2 - authoritative gameplay + GAME_END + stats updates');
    let turn = gs.event.payload.currentTurn;
    const moves = [0, 3, 1, 4, 2];

    for (const pos of moves) {
      const sender = turn === p1.userId ? p1 : p2;
      await sender.socket.sendMatchState(createdTimed.matchId, OP.MOVE, JSON.stringify({ position: pos }));

      const ev = await waitFor(() => {
        for (const p of [p1, p2]) {
          const iEnd = p.matchData.findIndex((e) => e.opCode === OP.GAME_END);
          if (iEnd >= 0) return { kind: 'end', event: p.matchData.splice(iEnd, 1)[0] };
          const iState = p.matchData.findIndex((e) => e.opCode === OP.STATE_UPDATE);
          if (iState >= 0) return { kind: 'state', event: p.matchData.splice(iState, 1)[0] };
        }
        return null;
      }, 10000);

      assert(ev, `No STATE_UPDATE/GAME_END after move ${pos}`);
      if (ev.kind === 'state') {
        turn = ev.event.payload.currentTurn;
      } else {
        assert(ev.event.payload.reason === 'game_over', 'Expected GAME_END reason=game_over');
        break;
      }
    }

    const statsUpdated = await waitFor(async () => {
      const s1 = await callRpc(p1.session, 'get_my_stats', {});
      const s2 = await callRpc(p2.session, 'get_my_stats', {});
      return (s1.stats?.gamesPlayed >= 1 && s2.stats?.gamesPlayed >= 1) ? { s1, s2 } : null;
    }, 10000, 300);
    assert(statsUpdated, 'Player stats were not updated within retry window');

    console.log('SMOKE: Test 3 - matchmaker timer separation (true vs false should not match)');
    p1.matched.length = 0;
    p2.matched.length = 0;
    const t1 = await p1.socket.addMatchmaker('*', 2, 2, { timer: 'true' }, {});
    const t2 = await p2.socket.addMatchmaker('*', 2, 2, { timer: 'false' }, {});
    await sleep(5000);
    assert(!(p1.matched.length || p2.matched.length), 'Mismatched timer modes were matched together');
    await p1.socket.removeMatchmaker(t1.ticket).catch(() => {});
    await p2.socket.removeMatchmaker(t2.ticket).catch(() => {});

    console.log('SMOKE: Test 4 - timed matchmaker for both players');
    p1.matched.length = 0;
    p2.matched.length = 0;
    const m1 = await p1.socket.addMatchmaker('*', 2, 2, { timer: 'true' }, {});
    const m2 = await p2.socket.addMatchmaker('*', 2, 2, { timer: 'true' }, {});

    const matchPair = await waitFor(() => {
      if (p1.matched.length > 0 && p2.matched.length > 0) {
        return { a: p1.matched.shift(), b: p2.matched.shift() };
      }
      return null;
    }, 15000);
    assert(matchPair, 'Timed players were not matched');

    await p1.socket.joinMatch(matchPair.a.match_id, matchPair.a.token);
    await p2.socket.joinMatch(matchPair.b.match_id, matchPair.b.token);

    const gsTimed = await waitForOp([p1, p2], OP.GAME_START, 10000);
    assert(gsTimed, 'Timed match did not reach GAME_START');
    assert(gsTimed.event.payload.timerEnabled === true, 'Timed matchmaking started with timer disabled');

    await p1.socket.removeMatchmaker(m1.ticket).catch(() => {});
    await p2.socket.removeMatchmaker(m2.ticket).catch(() => {});

    console.log('SMOKE RESULT: PASS');
  } finally {
    p1.socket.disconnect(true);
    p2.socket.disconnect(true);
  }
}

main().catch((err) => {
  console.error('SMOKE RESULT: FAIL');
  console.error(err?.stack || err);
  process.exitCode = 1;
});
