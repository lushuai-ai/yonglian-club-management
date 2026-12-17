'use strict';

// node --test test/flow.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createApp } = require('../server.js');
const image = require('./fixtures/coach-photo.cjs');
delete process.env.YL_MODEL_URL; // Never call a configured provider in offline tests.

const member = 'M001', leader = 'M002', coach = 'M003', admin = 'M004';
const reference = 'ACT-DEMO-001';
const form = {
  name: '参加张家港市群众合唱大赛', date: '2026-12-24',
  purpose: '展示合唱训练成果', plan: '集合后前往比赛现场', capacity: 30,
  lines: [{ category: '保险费', amount: 50_000 }],
};

// 每个用例独占临时库和随机端口，重启时只复用该用例的数据库。
function scenario(name, run) {
  test(name, async t => {
    const dir = mkdtempSync(join(tmpdir(), 'yl-club-test-'));
    const dbPath = join(dir, 'test.sqlite');
    let server, base;
    async function stop() {
      if (server?.listening) {
        await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
      }
    }
    t.after(async () => {
      await stop();
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    });
    async function restart() {
      await stop();
      server = createApp({ dbPath });
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      base = 'http://127.0.0.1:' + server.address().port;
    }
    async function request(role, action, args, expect = 'ok') {
      const response = await fetch(base + (action ? '/api/act' : '/api/state?role=' + role), {
        method: action ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json', Connection: 'close' },
        body: action ? JSON.stringify({ role, action, ...args }) : undefined,
        signal: AbortSignal.timeout(10000),
      });
      const data = await response.json();
      const detail = [role, action || 'state', response.status, data.error].join(' ');
      if (response.ok) {
        assert.notEqual(expect, 'reject', '应拒绝此操作 ' + detail);
      } else {
        assert.ok(expect !== 'ok' && response.status >= 400 && response.status < 500, detail);
        assert.ok(typeof data.error === 'string' && data.error.trim(), detail);
      }
      return data;
    }
    await restart();
    await run({
      restart,
      state: (role = admin) => request(role),
      act: (role, action, args) => request(role, action, args),
      reject: (role, action, args) => request(role, action, args, 'reject'),
      // 重复点击可返回原结果或业务错误。两种情况都要核对最终状态。
      repeat: (role, action, args) => request(role, action, args, 'repeat'),
    }, t);
  });
}

function fields(record, expected) {
  assert.ok(record, '未找到预期记录 ' + JSON.stringify(expected));
  for (const [key, value] of Object.entries(expected)) assert.deepEqual(record[key], value, key);
}

function budget(data, reserved, spent = 0) {
  fields(data.stats.choir, {
    limit: 1_000_000, reserved, spent, available: 1_000_000 - reserved - spent,
  });
  fields(data.stats, { reserved, spent, available: data.stats.limit - reserved - spent });
  const choir = data.clubs.find(c => c.id === data.stats.choir.id);
  fields(choir, { reserved, spent, available: data.stats.choir.available });
}

function event(data, id, status) {
  const matches = data.events.filter(e => e.id === id);
  assert.equal(matches.length, 1, '应只有一张原单 ' + id);
  assert.equal(matches[0].status, status);
  return matches[0];
}

scenario('羽毛球体验训练仅一场，张三可自行报名，重启保持选择，恢复样本后可重新选择', async ({state,act,reject,restart})=>{
  const trials=async()=> (await state(member)).trainingHub.sessions.filter(t=>t.outsideClub&&t.allowTrial)
  const initial=await trials()
  assert.equal(initial.length,1)
  const {id}=initial[0]
  fields(initial[0],{clubId:'C06',title:'羽毛球基础步法训练',date:'2026-12-21',slot:'18:00–19:30',
    notified:true,registered:false,completed:false,recurring:false,signupCount:0})
  const session={kind:'training',id}
  await reject(member,'attendance.sign',session)
  await reject(leader,'training.trial',{sessionId:id,allowTrial:false})
  await act(member,'roster.signup',{...session,trial:true})
  await restart()
  const signed=await trials()
  assert.equal(signed.length,1)
  fields(signed[0],{id,registered:true,signupCount:1})
  await act(member,'roster.cancel',session)
  fields((await trials())[0],{registered:false,signupCount:0})
  await act(admin,'reset',{confirm:'RESET'})
  assert.equal((await trials()).length,1)
  fields((await trials())[0],{registered:false,signupCount:0})
})

scenario('初始台账、去重会籍、历史参考', async ({ state }) => {
  const before = await state();
  budget(before, 0);
  fields(before.stats, {
    clubs: 33, memberships: 250, members: 200, events: 4, sessions: 71,
    hours: 142, attendances: 1562, honors: 25, publicity: 50,
  });
  fields(before.stats.choir, { sessions: 19, hours: 38, attendances: 610, members: 13, events: 1 });
  fields(before.official, { clubs: 33, members: null, spent: null, events: 4, publicity: 50 });
  assert.equal(before.clubs.length, 30, '未提供名称的俱乐部不虚构名册和预算');
  assert.equal(before.stats.monthly.length, 12);
  for (const key of ['sessions', 'hours', 'attendances']) {
    assert.equal(before.stats.monthly.reduce((sum, row) => sum + (row[key] ?? 0), 0), before.stats[key]);
  }
  fields(before.stats.monthly[11], { source: '未填', sessions: null });
  assert.equal(before.archives.length, 4);
  assert.equal(before.memberships.filter(m => m.person_id === member).length, 5);
  assert.equal(new Set(before.memberships.map(m => m.person_id)).size, 200);
  fields(before.history, { id: reference, budget: 170_000, actual: 150_000 });
  assert.ok(before.history.review.trim());
});

scenario('活动草稿只补问缺项，计算模拟报价且不改账', async ({ state, act }) => {
  const before = await state();
  const input = { name: form.name, purpose: form.purpose, reference };
  for (const [given, missing] of [[{}, ['people', 'trips']], [{ people: 25 }, ['trips']], [{ trips: 1 }, ['people']]]) {
    const result = await act(leader, 'plan', { ...input, ...given });
    assert.deepEqual([...result.missing].sort(), missing);
  }
  const draft = await act(leader, 'plan', { ...input, people: 25, trips: 1 });
  fields(draft, { missing: [], total: 170_000 });
  assert.ok(draft.label && draft.text.trim());
  fields(draft.lines.find(l => l.amount === 50_000), { price: 2_000, quantity: 25 });
  fields(draft.lines.find(l => l.amount === 120_000), { price: 120_000, quantity: 1 });
  const after = await state();
  assert.deepEqual(after.events, before.events);
  assert.deepEqual(after.stats, before.stats);
});

scenario('预算拦截、退回重提、发布报名、结算回补、重启和报表筛选', async ({ state, act, reject, repeat, restart }, t) => {
  t.mock.method(Date, 'now', () => Date.parse('2026-12-17T12:00:00+08:00'));
  const before = await state();
  budget(before, 0);
  for (const amount of [1_000_100, 50_000.5]) {
    await reject(leader, 'submit', { ...form, lines: [{ category: '保险费', amount }] });
    const unchanged = await state();
    budget(unchanged, 0);
    assert.deepEqual(unchanged.events, before.events);
  }
  const { id } = await act(leader, 'submit', { ...form, reference });
  assert.ok(id);
  const pending = await state();
  budget(pending, 50_000);
  assert.equal(pending.stats.events, 4);
  fields(event(pending, id, '待审批'), { budget: 50_000, reference, capacity: 30, signups: [], actual: null });
  // 另一场活动须按剩余额度校验。
  await reject(leader, 'submit', { ...form, name: '合唱交流赛', lines: [{ category: '交通', amount: 950_001 }] });
  await reject(member, 'review', { id, approve: true });
  await act(admin, 'review', { id, approve: false, note: '补充行程' });
  const rejected = await state(leader);
  budget(rejected, 0);
  event(rejected, id, '已驳回');
  const revised = { ...form, reference, id, plan: '上午集合，下午返程' };
  assert.equal((await act(leader, 'submit', revised)).id, id);
  await repeat(leader, 'submit', revised);
  budget(await state(), 50_000);
  await act(admin, 'review', { id, approve: true });
  await repeat(admin, 'review', { id, approve: true });
  const published = await state(member);
  budget(published, 50_000);
  assert.equal(published.stats.events, 4, '只发布且尚未结束的活动不进入年度台账');
  event(published, id, '报名中');
  assert.equal((await act(member, 'signup', { id })).status, '已报名');
  await repeat(member, 'signup', { id });
  const roster = event(await state(leader), id, '报名中').signups;
  assert.equal(roster.length, 1);
  fields(roster[0], { id: member, name: '张三', status: '已报名' });
  const settlement = { id, actual: 30_000, note: '', coachAttended: false };
  await reject(admin, 'settle', settlement);
  await act(leader, 'end', { id });
  event(await state(), id, '待结算');
  await reject(leader, 'settle', settlement);
  await reject(member, 'settle', settlement);
  await reject(leader, 'audit', { id, approve: true });
  await reject(admin, 'audit', { id, approve: true });
  const waiting = await state();
  assert.equal(waiting.stats.events, 5, '结束即计入，不必等到结算');
  budget(waiting, 50_000);
  event(waiting, id, '待结算');
  fields(await act(admin, 'settle', settlement), { id, status: '已结算' });
  await reject(admin, 'settle', { ...settlement, actual: 20_000 });
  const done = await state();
  budget(done, 0, 30_000);
  budget(await state(leader), 0, 30_000);
  const bill = event(done, id, '已结算');
  fields(bill, { budget: 50_000, actual: 30_000, signups: roster, plan: revised.plan });
  assert.ok(bill.logs.some(log => log.note === '补充行程'));
  assert.equal(bill.logs.filter(log => log.action.includes('结算')).length, 1);
  fields(bill.logs.at(-1), { actor: done.roles[admin].name, action: '完成结算', note: '实付 ¥300 · 回补 ¥200' });
  assert.deepEqual(done.official, before.official);
  await restart();
  const restored = await state();
  assert.deepEqual(restored.events, done.events);
  assert.deepEqual(restored.stats, done.stats);
  assert.deepEqual(restored.official, before.official);
  for (const official of [false, true]) {
    const report = await act(admin, 'summary', { official });
    assert.ok(report.label && report.text.trim() && report.sources.length);
    assert.ok(report.sources.every(s => s.title && s.source && Object.hasOwn(s, 'value')));
    const stats = official ? restored.official : restored.stats;
    const values = Object.fromEntries(report.sources.map(s => [s.title, s.value]));
    fields(values, {
      活动: stats.events + ' 场',
      会员: stats.members == null ? '未填' : stats.members + ' 人',
      实付: stats.spent == null ? '未填' : stats.spent / 100 + ' 元',
    });
  }
  assert.deepEqual((await state()).stats, done.stats);
});

scenario('超批复一分钱也须说明，管理员结算时按实付入账', async ({ state, act, reject }) => {
  const { id } = await act(leader, 'submit', form);
  await act(admin, 'review', { id, approve: true });
  await act(leader, 'end', { id });
  const actual = 50_001;
  await reject(admin, 'settle', { id, actual, note: '  ', coachAttended: false });
  const unchanged = await state();
  event(unchanged, id, '待结算');
  budget(unchanged, 50_000);
  const note = '实际保费调整';
  await act(admin, 'settle', { id, actual, note, coachAttended: false });
  const done = await state();
  budget(done, 0, actual);
  const bill = event(done, id, '已结算');
  fields(bill, { actual, note });
  assert.match(bill.logs.at(-1).note, /追加占用 ¥0\.01 · 实际保费调整/);
});

scenario('多张活动单按各自的预占转入已结算金额，重复请求不重复扣款', async ({ state, act, reject }) => {
  const first = await act(leader, 'submit', form);
  const second = await act(leader, 'submit', { ...form, name: '新年交流会', lines: [{ category: '印刷费', amount: 20_000 }] });
  for (const { id } of [first, second]) {
    await act(admin, 'review', { id, approve: true });
    await act(leader, 'end', { id });
  }
  budget(await state(), 70_000);
  const payment = { id: second.id, actual: 15_000, coachAttended: false };
  await act(admin, 'settle', payment);
  await reject(admin, 'settle', payment);
  const partial = await state();
  budget(partial, 50_000, 15_000);
  event(partial, first.id, '待结算');
  event(partial, second.id, '已结算');
  await act(admin, 'settle', { id: first.id, actual: 50_000, coachAttended: false });
  budget(await state(), 0, 65_000);
  budget(await state(leader), 0, 65_000);
});

scenario('满额、候补和取消递补均不计入年度活动', async ({ state, act, repeat }) => {
  const before = await state();
  const id = 'TRY-12';
  fields(before.sample, { id, capacity: 12 });
  assert.equal(before.sample.signups.length, 11);
  assert.equal((await act(member, 'signup', { id })).status, '已报名');
  await repeat(member, 'signup', { id });
  assert.equal((await act(member, 'signup', { id, demoMember: coach })).status, '候补');
  const full = await state(leader);
  assert.equal(full.sample.signups.filter(s => s.status === '已报名').length, 12);
  assert.equal(full.sample.signups.filter(s => s.status === '候补').length, 1);
  assert.deepEqual(full.stats, before.stats);
  await act(member, 'cancel', { id });
  const promoted = (await state()).sample.signups;
  assert.equal(promoted.length, 12);
  fields(promoted.find(s => s.id === coach), { status: '已报名' });
  await act(member, 'cancel', { id, demoMember: coach });
  const after = await state();
  assert.deepEqual(after.sample.signups, before.sample.signups);
  assert.deepEqual(after.stats, before.stats);
});

scenario('拒绝无场次签到，会员和教练分开计数，完成去重，恢复需管理员确认', async ({ state, act, repeat, reject, restart }) => {
  const before = await state();
  await act(leader, 'notify');
  assert.equal((await state(member)).training.notified, true);
  assert.match((await reject(member, 'daily')).error, /活动或训练/);
  assert.match((await reject(member, 'attendance.sign', {kind:'daily'})).error, /活动或训练/);
  assert.match((await reject(member, 'attendance.sign', {kind:'activity'})).error, /活动或训练/);
  assert.match((await reject(member, 'checkin')).error, /报名/);
  assert.match((await reject(member, 'attendance.sign', {kind:'training', id:1})).error, /报名/);
  const daily = await state(member);
  assert.equal(daily.daily, false);
  assert.deepEqual(daily.attendance.records, []);
  assert.equal(daily.training.member, false);
  assert.equal(daily.training.signupCount, 0);
  await act(member, 'roster.signup', {kind:'training', id:1});
  await act(member, 'checkin');
  await repeat(member, 'checkin');
  await reject(coach, 'checkin');
  await reject(leader, 'complete');
  const signed = await state(leader);
  fields(signed.training, { member: true, teacher: false, completed: false });
  fields(signed.stats.choir, { sessions: 19, attendances: 610 });
  const proof = { coachProof: { name: '陈老师', image } };
  await act(leader, 'complete', proof);
  await repeat(leader, 'complete', proof);
  const after = await state(leader);
  fields(after.training, { member: true, teacher: true, completed: true });
  fields(after.stats.choir, { sessions: 20, hours: 40, attendances: 611 });
  fields(after.stats, { sessions: 72, hours: 144, attendances: 1563 });
  fields(after.stats.monthly[11], { source: '演示数据', sessions: 1, hours: 2, attendances: 1 });
  fields(after.coach, { hours: 2, fee: 24_000 });
  assert.deepEqual(after.official, before.official);
  await act(leader, 'submit', form);
  await reject(member, 'reset', { confirm: 'RESET' });
  await reject(admin, 'reset', { confirm: '' });
  const saved = await state();
  assert.equal(saved.training.completed, true);
  budget(saved, 50_000);
  await act(admin, 'reset', { confirm: 'RESET' });
  await restart();
  const restored = await state();
  for (const key of ['stats', 'official', 'events', 'training', 'coach']) {
    assert.deepEqual(restored[key], before[key], key);
  }
  assert.equal((await state(member)).daily, false);
});
