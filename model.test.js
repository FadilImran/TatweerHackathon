const test = require('node:test');
const assert = require('node:assert/strict');
const { allocate, defaultScenario, validate, cropLimits } = require('./model');
const close = (a, b) => assert.ok(Math.abs(a-b) < 1e-7, a+' ≠ '+b);

test('tailored and uniform blends meet demo demand and quantify equal-delivery savings', () => {
  const s = defaultScenario();
  const t = allocate(s, 'tailored'), u = allocate(s, 'uniform');
  close(t.delivered, 600); close(u.delivered, 600);
  close(u.fresh - t.fresh, 142.78846153846155);
  u.rows.forEach(r => close(r.ec, cropLimits.Lettuce));
  t.rows.forEach(r => close(r.ec, r.limit));
});

test('both methods conserve sources, respect EC limits and share shortfalls proportionally', () => {
  for (const freshSupply of [0, 15, 390, 1000]) {
    for (const brackishSupply of [0, 25, 375, 1000]) {
      for (const brackishEC of [0.8, 3, 6]) {
        const s = { ...defaultScenario(), freshSupply, brackishSupply, brackishEC };
        s.plots[1].limit = 0.2;
        s.plots[3].demand = 0;
        for (const method of ['tailored', 'uniform']) {
          const p = allocate(s, method);
          assert.ok(p.fresh <= freshSupply + 1e-7 && p.brackish <= brackishSupply + 1e-7);
          close(p.fresh+p.brackish,p.delivered);
          close(p.rows[1].delivered,0); close(p.rows[3].delivered,0);
          p.rows.forEach(r => {
            close(r.fresh+r.brackish,r.delivered);
            assert.ok(r.fresh >= -1e-8 && r.brackish >= 0 && r.delivered <= r.demand+1e-8);
            if (r.delivered) assert.ok(r.ec <= r.limit+1e-8);
            else assert.equal(r.ec,null);
            if (r.eligible && r.demand) close(r.delivered/r.demand,p.rows[0].delivered/p.rows[0].demand);
          });
        }
      }
    }
  }
});

test('surplus fresh water fills a brackish shortfall', () => {
  const s = { ...defaultScenario(), freshSupply: 600, brackishSupply: 0 };
  const p = allocate(s, 'tailored');
  close(p.fresh,600); close(p.brackish,0);
  p.rows.forEach(r=>close(r.ec,s.freshEC));
});

test('no eligible demand gives an empty plan', () => {
  const s = defaultScenario();
  s.plots.forEach(p => { p.limit = 0; });
  close(allocate(s, 'tailored').delivered,0);
  s.plots.forEach(p => { p.demand = 0; });
  const plan = allocate(s, 'uniform');
  close(plan.delivered,0); close(plan.demand,0);
});

test('invalid inputs are rejected', () => {
  const s = defaultScenario();
  assert.throws(()=>validate({...s,freshSupply:-1}));
  assert.throws(()=>validate({...s,brackishEC:0.1}));
  assert.throws(()=>validate({...s,freshEC:NaN}));
  assert.throws(()=>allocate(s,'unrecognised'));
});

test('farm shares weight delivered volumes and respond to crop changes', () => {
  const s = defaultScenario();
  const plan = allocate(s, 'tailored');
  const [a,b,c] = plan.farms;
  assert.ok(a.share > b.share && b.share > c.share);
  close(a.share,113.07692307692308/200);
  close(plan.farms.reduce((total,f)=>total+f.brackish,0),plan.brackish);
  s.plots[1].crop = 'Lettuce';
  s.plots[1].limit = cropLimits.Lettuce;
  assert.ok(allocate(s, 'tailored').farms[0].share < a.share);
  s.freshSupply = s.brackishSupply = 0;
  assert.ok(allocate(s, 'tailored').farms.every(f=>f.share===null));
});

test('legacy plots keep their original limits and unknown crop names are rejected', () => {
  const s = defaultScenario();
  delete s.plots[1].crop;
  s.plots[1].limit = 3;
  const row = allocate(s, 'tailored').rows[1];
  assert.equal(row.crop, 'Date palms');
  close(row.ec,3);
  s.plots[1].crop='Unknown';
  assert.throws(()=>validate(s));
});
