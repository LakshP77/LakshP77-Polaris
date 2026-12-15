import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

export function moduleLoader(overrides = {}, modules = {}) {
  const cache = new Map();
  function load(path) {
    if (cache.has(path)) return cache.get(path);
    const context = { exports: {}, process, fetch, AbortSignal, AbortController, Response, Request, TextDecoder, TextEncoder, ReadableStream, Uint8Array, Error, ...overrides };
    cache.set(path, context.exports);
    context.require = (name) => {
      if (Object.hasOwn(modules, name)) return modules[name];
      if (name === 'server-only') return {};
      if (name.startsWith('@/')) return load(name.slice(2) + '.ts');
      throw new Error(`Unexpected module: ${name}`);
    };
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(path, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText, context, { filename: path });
    return context.exports;
  }
  return load;
}

export function resumeFixture(name) {
  return {
    text: fs.readFileSync(`tests/fixtures/${name}.txt`, 'utf8'),
    extraction: JSON.parse(fs.readFileSync(`tests/fixtures/${name}.extraction.json`, 'utf8')),
  };
}

export function modelCopyOutput(text, extraction) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const copy = ref => ref?.text ?? null;
  const copyLines = ids => ids.map(id => lines[id - 1]);
  return { name: copy(extraction.name), graduationYear: copy(extraction.graduationYear),
    education: copyLines(extraction.educationLines).join('\n'), skills: copyLines(extraction.skillLines).flatMap(line => line.replace(/^[^:]+:\s*/, '').split(/[,;|]/).map(skill => skill.trim())),
    sectionHeadings: copyLines(extraction.headingLines), contactDetails: copyLines(extraction.contactLines),
    entries: extraction.entries.map(entry => ({ kind: entry.kind, title: copy(entry.title), organization: copy(entry.organization),
      dates: copy(entry.dates), location: copy(entry.location), description: copyLines(entry.descriptionLines).join('\n') })) };
}
