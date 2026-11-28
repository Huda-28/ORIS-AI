import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

process.env.NODE_ENV = 'test';
if (!process.env.RCSA_DB_PATH) {
  process.env.RCSA_DB_PATH = path.resolve('data', 'rcsa_dashboard_approved_tiers_test.db');
}

import { initDatabase, db, DB_PATH } from '../src/server/db.js';
import { apiRouter } from '../src/server/api.js';
import { getUserWithRoles, generateToken } from '../src/server/auth.js';

function startTestServer(): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    initDatabase();
    const app = express();
    app.use('/api', apiRouter);
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test('Dashboard approved-only governance, 5 separated risk tiers (L/M/H/VH/C), and terminology invariants', async (t) => {
  t.after(() => {
    try {
      db.close();
      if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
      if (fs.existsSync(`${DB_PATH}-wal`)) fs.unlinkSync(`${DB_PATH}-wal`);
      if (fs.existsSync(`${DB_PATH}-shm`)) fs.unlinkSync(`${DB_PATH}-shm`);
    } catch {
      // Ignore cleanup errors
    }
  });

  await t.test('1. GET /api/dashboard excludes unapproved drafts and separates VH from Critical (C)', async () => {
    const { server, baseUrl } = await startTestServer();
    try {
      const admin = getUserWithRoles('EMP-9009')!;
      const token = generateToken(admin);

      const res1 = await fetch(`${baseUrl}/api/dashboard`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(res1.status, 200);
      const dash1 = await res1.json();

      // Seeded approved risks = 8 (SYND) + 1 (ACCT) + 1 (POS) = 10; drafts must NOT inflate approved dashboard risks
      assert.equal(dash1.overall_kpis.total_approved_risks, 10);
      assert.equal(dash1.executive_analytics.risk_records.length, 10);
      for (const rec of dash1.executive_analytics.risk_records) {
        assert.equal(rec.assessment_status, 'APPROVED');
      }

      const synd1 = dash1.bu_summaries.find((b: any) => b.unit.id === 'BU-SYNDICATED');
      assert.ok(synd1);
      assert.equal(synd1.risks_count, 8);
      assert.equal(typeof synd1.distribution.critical, 'number');

      // Mutate an UNAPPROVED draft risk to rating 'C' and verify Dashboard remains completely unaffected
      db.prepare(`
        UPDATE risks SET residual_risk_rating = 'C'
        WHERE assessment_id = 'ASM-SYND-2026-V2-DRAFT'
      `).run();

      const res2 = await fetch(`${baseUrl}/api/dashboard`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const dash2 = await res2.json();
      const synd2 = dash2.bu_summaries.find((b: any) => b.unit.id === 'BU-SYNDICATED');
      assert.equal(synd2.distribution.critical, 0, 'Unapproved draft C risk must NOT appear on Dashboard');
      assert.deepEqual(synd2.distribution, synd1.distribution);

      // Mutate an APPROVED risk to 'C' and verify 'critical' is tracked separately from 'very_high'
      const approvedRisk = db
        .prepare(`SELECT id, residual_risk_rating FROM risks WHERE assessment_id = 'ASM-ACCT-2026-V1' LIMIT 1`)
        .get() as { id: string; residual_risk_rating: string };
      db.prepare(`UPDATE risks SET residual_risk_rating = 'C' WHERE id = ?`).run(approvedRisk.id);

      const res3 = await fetch(`${baseUrl}/api/dashboard`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const dash3 = await res3.json();
      const acct3 = dash3.bu_summaries.find((b: any) => b.unit.id === 'BU-ACCOUNT');
      assert.equal(acct3.distribution.critical, 1);
      assert.equal(acct3.distribution.very_high, 0);
      assert.ok(dash3.overall_kpis.high_critical_risks >= 1);
    } finally {
      server.close();
    }
  });

  await t.test('2. UI, HTML, metadata, and decks use strict 5 tiers (L..C), zero VL, zero merged VH/C, and لتقييم المخاطر التشغيلية', () => {
    const filesToCheck = [
      'index.html',
      'metadata.json',
      'public/demo-presentation.html',
      'src/components/Header.tsx',
      'src/pages/LoginPage.tsx',
      'src/pages/DashboardPage.tsx',
      'src/pages/AIAgentPage.tsx',
      'src/pages/DemoPresentationPage.tsx',
      'src/components/ExecutiveSlidesEnBody.tsx',
      'src/components/ExecutiveAnalyticsSection.tsx',
      'src/data/demoSlidesLocalized.ts',
      'src/server/workflow-session-service.ts',
    ];

    for (const rel of filesToCheck) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf-8');
      assert.ok(!content.includes('للمخاطر التشغيلية'), `${rel} still contains old phrase للمخاطر التشغيلية`);
      assert.ok(!/(?<!H\s*\/\s*)VH\s*\/\s*C/.test(content), `${rel} still merges VH / C`);
      assert.ok(!/\bVL\b/.test(content), `${rel} still contains stray VL tier`);
      assert.ok(!content.includes('منخفض جداً'), `${rel} still contains منخفض جداً`);
      assert.ok(!content.includes('Very Low'), `${rel} still contains Very Low`);
    }
  });
});
