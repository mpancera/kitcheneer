import { describe, it, expect } from 'vitest';
import { PACKAGE_ORDER, check, demoOf, emptyRoom, PACKAGES } from '../src/packages/index.js';
import { VENDORS, vendorsFor } from '../src/vendors/index.js';
import { ikea, METOD } from '../src/vendors/ikea.js';
import { compose } from '../src/vendors/util.js';

describe('suppliers', () => {
  it('composes run lengths from system widths', () => {
    expect(compose(3300, METOD.base.widths)).toEqual({ parts: [800, 800, 800, 600, 300], rest: 0 });
    expect(compose(550, METOD.base.widths).rest).toBe(50);
  });

  for (const id of PACKAGE_ORDER) {
    it(`${id}: every supplier gives rows for the example`, () => {
      const p = demoOf(id);
      for (const v of vendorsFor(id)) {
        const r = v.match(p);
        console.log(`\n== ${id} × ${v.name}\n`, r.system.join('\n '), '\n', r.rows.map((x) => `${x.status} ${x.planned} → ${x.offer ? `${x.offer.line} ${x.offer.name} ${x.offer.w}` : '-'} | ${x.notes.join('; ')}`).join('\n '), '\n', r.elsewhere.join('\n '));
        for (const row of r.rows) {
          expect(row.ids.every((i) => p.items.some((it) => it.id === i))).toBe(true);
          if (row.offer) expect(row.offer.url).toMatch(/^https:\/\//);
        }
      }
    });
  }

  it('the IKEA variant of the SMS kitchen is in the 60 grid and still checks without errors', () => {
    const p = demoOf('kueche', 'SMS');
    const { project: q, changes } = ikea.adapt!(p);
    console.log('IKEA variant', changes);
    expect(q.settings.system).toBe('EURO');
    expect(q.settings.plinthHeight).toBe(80);
    const r = ikea.match(q);
    const bad = r.rows.filter((x) => x.status === 'anpassen' && x.notes.some((n) => n.includes('gibt es nicht')));
    expect(bad.map((x) => x.planned)).toEqual([]);
    expect(check(q).filter((x) => x.severity === 'bad').map((x) => x.text)).toEqual([]);
  });

  it('the Waschturm.de tower suggestion fits the utility room forms', () => {
    for (const f of PACKAGES.hauswirtschaft.forms) {
      const p0 = emptyRoom('hauswirtschaft');
      const p = { ...p0, items: PACKAGES.hauswirtschaft.propose(p0, f.key).items };
      const r = VENDORS.find((v) => v.id === 'waschturm')!.match(p);
      expect(r.rows.length).toBeGreaterThan(0);
    }
  });
});

import { frontList } from '../src/vendors/fronts.js';
import { MAKERS, fromTotal } from '../src/vendors/makers.js';

describe('fronts for METOD', () => {
  it('lists the fronts of the IKEA variant in standard METOD sizes', () => {
    const q = ikea.adapt!(demoOf('kueche', 'SMS')).project;
    const l = frontList(q);
    console.log(l.pieces.map((x) => `${x.qty}× ${x.kind} ${x.w}x${x.h}${x.standard ? '' : ' SONDER'}`).join('\n'), '\n', l.skipped);
    expect(l.fronts).toBeGreaterThan(20);
    const odd = l.pieces.filter((x) => !x.standard && x.kind !== 'sockel');
    expect(odd.map((x) => `${x.kind} ${x.w}x${x.h}`)).toEqual([]);
    const fedde = fromTotal(MAKERS.find((m) => m.id === 'studiofedde')!, l)!;
    expect(fedde.amount).toBeGreaterThan(0);
  });

  it('marks the SMS plan as made to measure', () => {
    const l = frontList(demoOf('kueche', 'SMS'));
    expect(l.custom).toBeGreaterThan(0);
  });
});
