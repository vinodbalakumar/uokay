const fs = require('node:fs');
const path = require('node:path');
const { withDangerousMod } = require('expo/config-plugins');

const RULE_MARKER = '-keep class androidx.work.impl.WorkDatabase_Impl {';
const RULE = [
  '# WorkManager creates this Room database through reflection.',
  '# Keep the generated implementation no-argument constructor in minified builds.',
  RULE_MARKER,
  '    public <init>();',
  '}',
].join('\n');

module.exports = function withWorkDatabaseKeep(config) {
  return withDangerousMod(config, ['android', async (modConfig) => {
    const rulesPath = path.join(
      modConfig.modRequest.platformProjectRoot,
      'app',
      'proguard-rules.pro',
    );
    const contents = fs.readFileSync(rulesPath, 'utf8');
    if (contents.includes(RULE_MARKER)) {
      if (!/androidx\.work\.impl\.WorkDatabase_Impl\s*\{[^}]*public\s+<init>\(\);/s.test(contents)) {
        throw new Error('Existing WorkDatabase keep rule does not preserve its public constructor.');
      }
      return modConfig;
    }
    fs.writeFileSync(rulesPath, `${contents.trimEnd()}\n\n${RULE}\n`, 'utf8');
    return modConfig;
  }]);
};
