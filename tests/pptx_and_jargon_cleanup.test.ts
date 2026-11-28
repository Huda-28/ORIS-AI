import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { generateAnimatedPptxBuffer } from '../src/server/demo-pptx-service.js';
import { DEMO_SLIDES } from '../src/data/demoSlides.js';

test('Executive animated PPTX generates valid 13-slide OOXML archive with transitions, timing, and zero technical jargon', async () => {
  const { buffer, filename } = await generateAnimatedPptxBuffer('executive');
  assert.equal(filename, 'NBE_RCSA_Executive_Demo_Updated_AR.pptx');
  assert.ok(buffer.length > 30_000, `Expected PPTX > 30KB, got ${buffer.length}`);
  assert.equal(buffer[0], 0x50);
  assert.equal(buffer[1], 0x4b);

  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
    .sort((a, b) => Number(a.match(/slide(\d+)\.xml/)![1]) - Number(b.match(/slide(\d+)\.xml/)![1]));

  assert.equal(slideFiles.length, 13, 'Executive PPTX must have exactly 13 slides');

  let combinedSlideText = '';
  for (const slidePath of slideFiles) {
    const xml = await zip.file(slidePath)!.async('string');
    assert.match(xml, /<p:transition\b/, `${slidePath} must include OOXML slide transition`);
    assert.match(xml, /<p:timing\b/, `${slidePath} must include OOXML entrance animation timing`);
    assert.match(xml, /<p:animEffect\s+transition="in"\s+filter="fade"/, `${slidePath} must include fade-in animation`);
    assert.match(xml, /<p:anim\b/, `${slidePath} must include smooth glide animation`);
    assert.match(xml, /<p:spTgt\s+spid="\d+"/, `${slidePath} must target valid shape IDs`);
    assert.match(xml, /<p:bldLst>/, `${slidePath} must include build list`);

    const textMatches = [...xml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((m) => m[1]);
    combinedSlideText += ' ' + textMatches.join(' ');
  }

  for (const forbidden of ['محرك بايثون', 'Python', 'RAG', 'SQLite', 'SHA-256', 'ViT', 'Swin', 'BM25', 'WORM', 'HSM']) {
    assert.ok(
      !combinedSlideText.includes(forbidden),
      `Executive animated PPTX must not contain technical term: ${forbidden}`
    );
  }

  assert.match(combinedSlideText, /16 MB/);
  assert.match(combinedSlideText, /1:1/);
  assert.match(combinedSlideText, /Key Risk/);
});

test('Executive English animated PPTX generates valid 13-slide OOXML archive with transitions, timing, and zero technical jargon', async () => {
  const { buffer, filename } = await generateAnimatedPptxBuffer('executive', 'en');
  assert.equal(filename, 'NBE_RCSA_Executive_Demo_Updated_EN.pptx');
  assert.ok(buffer.length > 30_000, `Expected EN PPTX > 30KB, got ${buffer.length}`);
  assert.equal(buffer[0], 0x50);
  assert.equal(buffer[1], 0x4b);

  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
    .sort((a, b) => Number(a.match(/slide(\d+)\.xml/)![1]) - Number(b.match(/slide(\d+)\.xml/)![1]));

  assert.equal(slideFiles.length, 13, 'Executive EN PPTX must have exactly 13 slides');

  let combinedSlideText = '';
  for (const slidePath of slideFiles) {
    const xml = await zip.file(slidePath)!.async('string');
    assert.match(xml, /<p:transition\b/, `${slidePath} must include OOXML slide transition`);
    assert.match(xml, /<p:timing\b/, `${slidePath} must include OOXML entrance animation timing`);
    assert.match(xml, /<p:animEffect\s+transition="in"\s+filter="fade"/, `${slidePath} must include fade-in animation`);
    assert.match(xml, /<p:anim\b/, `${slidePath} must include smooth glide animation`);
    const textMatches = [...xml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((m) => m[1]);
    combinedSlideText += ' ' + textMatches.join(' ');
  }

  for (const forbidden of ['محرك بايثون', 'Python', 'RAG', 'SQLite', 'SHA-256', 'ViT', 'Swin', 'BM25', 'LLM', 'WORM', 'HSM']) {
    assert.ok(
      !combinedSlideText.includes(forbidden),
      `Executive EN animated PPTX must not contain technical term: ${forbidden}`
    );
  }

  assert.match(combinedSlideText, /16 MB/);
  assert.match(combinedSlideText, /1:1/);
  assert.match(combinedSlideText, /Key Risk/);
  assert.match(combinedSlideText, /Data Entry/i);
});

test('Methodology animated PPTX generates valid 13-slide OOXML archives in both EN and AR with transitions and timing', async () => {
  for (const [lang, expectedFile] of [
    ['en', 'NBE_RCSA_Methodology_Models_Journey.pptx'],
    ['ar', 'NBE_RCSA_Methodology_Models_Journey_AR.pptx'],
  ] as const) {
    const { buffer, filename } = await generateAnimatedPptxBuffer('methodology', lang);
    assert.equal(filename, expectedFile);
    assert.ok(buffer.length > 25_000, `Expected methodology ${lang} PPTX > 25KB`);
    assert.equal(buffer[0], 0x50);
    assert.equal(buffer[1], 0x4b);

    const zip = await JSZip.loadAsync(buffer);
    const slideFiles = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f));
    assert.equal(slideFiles.length, 13);

    const slide1Xml = await zip.file('ppt/slides/slide1.xml')!.async('string');
    assert.match(slide1Xml, /<p:transition\b/);
    assert.match(slide1Xml, /<p:timing\b/);
    assert.match(slide1Xml, /<p:animEffect\s+transition="in"\s+filter="fade"/);
  }
});

test('User-facing UI pages, bilingual non-tech slides, and static HTML contain zero محرك بايثون or technical jargon', async () => {
  const { DEMO_SLIDES_EN } = await import('../src/data/demoSlidesLocalized.js');

  const execText = [...DEMO_SLIDES, ...DEMO_SLIDES_EN].map(
    (s) => `${s.section} ${s.title} ${s.subtitle} ${s.presenterNotes} ${s.keyQuestion || ''} ${s.keyAnswer || ''}`
  ).join(' ');

  for (const forbidden of ['محرك بايثون', 'Python', 'RAG', 'SQLite', 'SHA-256', 'ViT', 'Swin', 'LLM', 'WORM', 'HSM']) {
    assert.ok(!execText.includes(forbidden), `DEMO_SLIDES / DEMO_SLIDES_EN must not contain technical jargon: ${forbidden}`);
  }

  const htmlDeck = fs.readFileSync(path.resolve(process.cwd(), 'public', 'demo-presentation.html'), 'utf-8');
  for (const forbidden of ['محرك بايثون', 'Python', '(RAG)', 'SQLite', 'SHA-256', 'ViT', 'Swin', 'WORM', 'HSM']) {
    assert.ok(!htmlDeck.includes(forbidden), `demo-presentation.html must not contain: ${forbidden}`);
  }
  assert.match(htmlDeck, /\/api\/demo\/deck-pptx\/executive/);

  const uiFiles = [
    'src/pages/RCSATablePage.tsx',
    'src/pages/AIAgentPage.tsx',
    'src/pages/BackendRCSAPage.tsx',
    'src/pages/AuditTrailPage.tsx',
    'src/pages/DemoPresentationPage.tsx',
    'src/pages/DataManagementPage.tsx',
    'src/components/ExecutiveSlidesEnBody.tsx',
  ];

  for (const relPath of uiFiles) {
    const src = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf-8');
    assert.ok(!src.includes('محرك بايثون'), `${relPath} must not contain محرك بايثون`);
    assert.ok(!src.includes('Python Engine'), `${relPath} must not contain Python Engine`);
    assert.ok(!src.includes('SHA-256'), `${relPath} must not display SHA-256`);
  }
});
