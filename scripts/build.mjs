import { copyFile, mkdir, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUBLIC_FILES } from './site-files.mjs';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));

export async function buildStaticSite() {
  const outputDir = resolve(projectRoot, 'dist');
  // Verify the exact absolute deletion target before cleaning generated output.
  if (dirname(outputDir) !== resolve(projectRoot)) {
    throw new Error('Refusing to clean a build directory outside the project.');
  }
  await rm(outputDir, { recursive: true, force: true });
  await mkdir(outputDir, { recursive: true });
  await Promise.all(PUBLIC_FILES.map(file => copyFile(join(projectRoot, file), join(outputDir, file))));
  return outputDir;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const outputDir = await buildStaticSite();
  console.log(`Static Roomform site built in ${outputDir} (${PUBLIC_FILES.length} public files).`);
}
