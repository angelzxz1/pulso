// Ejecuta el Gradle wrapper de android/ en Windows, macOS y Linux: node scripts/gradle.mjs <tareas>
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const androidDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'android');
const win = process.platform === 'win32';
const wrapper = path.join(androidDir, win ? 'gradlew.bat' : 'gradlew');
const r = spawnSync(win ? `"${wrapper}"` : wrapper, process.argv.slice(2), {
  cwd: androidDir,
  stdio: 'inherit',
  shell: win, // los .bat necesitan cmd.exe
});
process.exit(r.status ?? 1);
