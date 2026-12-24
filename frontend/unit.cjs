// Run only database-independent tests. The DB integration suite requires its own fixtures.
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(file,'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop:true }
  });
  module._compile(outputText, file);
};
for(const name of fs.readdirSync('tests').sort()) {
  if(name.endsWith('.test.ts') && !name.endsWith('.db.test.ts')) require('./tests/'+name);
}
