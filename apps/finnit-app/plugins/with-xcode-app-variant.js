// Xcode's script phases (among them expo-constants', which embeds the app
// config in the build) source ios/.xcode.env. Writing APP_VARIANT there keeps
// a build started from Xcode itself, without APP_VARIANT in its environment,
// the variant the project was generated for (see app.config.ts).
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

module.exports = function withXcodeAppVariant(config, { variant }) {
  return withDangerousMod(config, [
    'ios',
    (cfg) => {
      const file = path.join(cfg.modRequest.platformProjectRoot, '.xcode.env');
      const line = `export APP_VARIANT=${variant}`;
      const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      if (!text.includes(line)) {
        fs.writeFileSync(file, `${text.trimEnd()}\n\n# The app variant (app.config.ts).\n${line}\n`);
      }
      return cfg;
    },
  ]);
};
