// Custom Elements Manifest analyzer config. Generates custom-elements.json
// (attributes, properties, methods, CSS custom properties) for IDEs and docs tools.

/** Members whose name starts with "_" are internal: list them as private. */
function underscoreIsPrivate() {
  return {
    name: 'underscore-is-private',
    packageLinkPhase({ customElementsManifest }) {
      for (const mod of customElementsManifest.modules) {
        for (const declaration of mod.declarations ?? []) {
          for (const member of declaration.members ?? []) {
            if (member.name.startsWith('_')) {
              member.privacy = 'private';
            }
          }
        }
      }
    },
  };
}

export default {
  globs: ['src/**/*.ts'],
  outdir: '.',
  litelement: true,
  plugins: [underscoreIsPrivate()],
};
