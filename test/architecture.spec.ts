import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..', 'src');

function tsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return tsFiles(full);
    return entry.name.endsWith('.ts') ? [full] : [];
  });
}

/** Blueprint §16.1 import rules: src/app -> src/lib -> src/pkg, downward only. */
describe('architecture import boundaries', () => {
  it('src/pkg never imports src/lib or src/app and never reads process.env', () => {
    for (const file of tsFiles(join(SRC, 'pkg'))) {
      const content = readFileSync(file, 'utf8');
      expect(content, file).not.toMatch(/from ['"].*\/(lib|app)\//);
      expect(content, file).not.toMatch(/process\.env/);
    }
  });

  it('src/lib never imports src/app (except DI wiring)', () => {
    for (const file of tsFiles(join(SRC, 'lib'))) {
      const content = readFileSync(file, 'utf8');
      if (file.endsWith('container.ts')) continue;
      expect(content, file).not.toMatch(/from ['"].*\/app\//);
    }
  });

  it('no module imports another module repository directly', () => {
    const appDir = join(SRC, 'app');
    for (const file of tsFiles(appDir)) {
      const content = readFileSync(file, 'utf8');
      const ownModule = file.replace(appDir, '').split(/[\\/]/)[1];
      for (const match of content.matchAll(/from ['"]\.\.\/([a-z-]+)\/repository\//g)) {
        expect(match[1], `${file} imports another module's repository`).toBe(ownModule);
      }
    }
  });
});
