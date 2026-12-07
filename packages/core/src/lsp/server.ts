#!/usr/bin/env node
/**
 * skimlint language server: a diagnostic on the header of every unit that is among the hardest to scan
 * (p95 → information, p99 → warning), with the reasons in plain words, and a hover with the details.
 * Works for any file type; the model comes from the nearest `.skimlint/model.json` (else the bundled one).
 *
 * Run: node dist/lsp/server.js --stdio
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createConnection,
  type Diagnostic,
  DiagnosticSeverity,
  type Hover,
  MarkupKind,
  ProposedFeatures,
  TextDocuments,
  TextDocumentSyncKind,
} from 'vscode-languageserver/node';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { findModel, loadModel, percentileOf, type ShapeModel, specsOf } from '../model/model.js';
import { type ScoredUnit, scoreText } from '../scan/scan.js';
import { DEFAULT_SEGMENT } from '../segment/units.js';
import { explain, isWorthMentioning, typical } from './explain.js';

const connection = createConnection(ProposedFeatures.all);
const documents = new TextDocuments(TextDocument);
const models = new Map<string, ShapeModel>();
const scored = new Map<string, { model: ShapeModel; units: ScoredUnit[] }>();
const timers = new Map<string, NodeJS.Timeout>();
/** A model file the client chose (initializationOptions.modelPath); overrides the per-folder lookup. */
let modelOverride: string | null = null;

function modelFor(uri: string): ShapeModel {
  const dir = uri.startsWith('file:') ? dirname(fileURLToPath(uri)) : process.cwd();
  const file = modelOverride ?? findModel(dir);
  let m = models.get(file);
  if (!m) {
    m = loadModel(file);
    models.set(file, m);
  }
  return m;
}

function summary(u: ScoredUnit, m: ShapeModel): string {
  const reasons = u.drivers
    .filter((d) => isWorthMentioning(d.key, u.features))
    .slice(0, 3)
    .map((d) => explain(d.key, u.features, m.viewport));
  return `Hard to scan (top ${Math.max(0.1, 100 - percentileOf(m, u.badness)).toFixed(1)}%): ${reasons.join('; ')}`;
}

/** The document's model, or null (and a log line) when it cannot be loaded. */
function tryModelFor(doc: TextDocument): ShapeModel | null {
  try {
    return modelFor(doc.uri);
  } catch (error) {
    connection.console.error(`skimlint: cannot load model: ${String(error)}`);
    return null;
  }
}

/** The diagnostic on a unit's header line: information from p95, a warning from p99. */
function diagnosticFor(unit: ScoredUnit, model: ShapeModel, lineLengths: number[]): Diagnostic {
  const lineLength = lineLengths[unit.start] ?? 0;
  const isWarning = unit.badness >= model.thresholds.warning;

  return {
    // Real line length: JetBrains (LSP4IJ) parses positions as 32-bit ints
    // and drops the whole message otherwise.
    range: {
      start: { line: unit.start, character: Math.min(unit.indent, lineLength) },
      end: { line: unit.start, character: lineLength },
    },
    severity: isWarning ? DiagnosticSeverity.Warning : DiagnosticSeverity.Information,
    source: 'skimlint',
    code: isWarning ? 'hard-to-scan' : 'harder-to-scan',
    message: summary(unit, model),
  };
}

function validate(doc: TextDocument): void {
  const model = tryModelFor(doc);
  if (!model) return;

  const text = doc.getText();
  const lineLengths = text.split(/\r?\n/).map((line) => line.length);
  const options = { segment: DEFAULT_SEGMENT, viewport: model.viewport, specs: specsOf(model), norms: model.norms };
  const units = scoreText(text, options).units.filter((unit) => unit.kind === 'code');
  scored.set(doc.uri, { model, units });

  const diagnostics = units
    .filter((unit) => unit.badness >= model.thresholds.info)
    .map((unit) => diagnosticFor(unit, model, lineLengths));
  connection.sendDiagnostics({ uri: doc.uri, diagnostics });
}

function schedule(doc: TextDocument): void {
  clearTimeout(timers.get(doc.uri));
  timers.set(doc.uri, setTimeout(() => validate(doc), 300));
}

connection.onInitialize((params) => {
  const options = params.initializationOptions as { modelPath?: unknown } | undefined;
  const modelPath = typeof options?.modelPath === 'string' ? options.modelPath.trim() : '';
  if (modelPath) modelOverride = resolve(modelPath);
  return {
    capabilities: { textDocumentSync: TextDocumentSyncKind.Incremental, hoverProvider: true },
    serverInfo: { name: 'skimlint', version: '0.1.0' },
  };
});

// onDidChangeContent also fires when a document opens, so this covers open and edits (one publish, not two).
documents.onDidChangeContent((e) => schedule(e.document));
documents.onDidClose((e) => {
  scored.delete(e.document.uri);
  connection.sendDiagnostics({ uri: e.document.uri, diagnostics: [] });
});

connection.onHover((p): Hover | null => {
  const s = scored.get(p.textDocument.uri);
  const u = s?.units.find((x) => x.start === p.position.line);
  if (!s || !u) return null;
  const m = s.model;
  const lines = [
    `**skimlint** · harder to scan than ${percentileOf(m, u.badness).toFixed(1)}% of functions · badness **${u.badness.toFixed(2)}** = shape ${u.shape.toFixed(2)} × size ${u.exposure.toFixed(2)}`,
    '',
    ...u.drivers
      .filter((d) => isWorthMentioning(d.key, u.features))
      .map((d) => `- ${explain(d.key, u.features, m.viewport)} (${typical(d.key, m.norms)})`),
    '',
    `${u.features.lines} lines · viewport ${m.viewport.cols}×${m.viewport.rows} · weights ${m.weightsName}`,
  ];
  return { contents: { kind: MarkupKind.Markdown, value: lines.join('\n') } };
});

documents.listen(connection);
connection.listen();
