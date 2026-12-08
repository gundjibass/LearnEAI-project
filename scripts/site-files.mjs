// Explicit deployment boundary, shared by the build and local preview server.
// Never publish the repository root or user-generated review/backup files.
export const PUBLIC_FILES = Object.freeze([
  'index.html',
  'styles.css',
  'app.js',
  'geometry.js',
  'openings.js',
  'opening-view.js',
  'project-store.js',
]);
