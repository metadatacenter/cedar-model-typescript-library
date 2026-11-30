const fs = require('node:fs');
const path = require('node:path');
class TestMonitorReporter {
  constructor(config) { this.root = config.rootDir; this.file = path.join(this.root, 'test-reports', `cedar-cases-jest-${process.pid}-${Date.now()}.jsonl`); }
  onTestResult(_test, result) {
    fs.mkdirSync(path.dirname(this.file), {recursive:true});
    const totals=new Map(), seen=new Map();
    for(const t of result.testResults)totals.set(t.fullName,(totals.get(t.fullName)||0)+1);
    for (const t of result.testResults) {
      const occurrence=(seen.get(t.fullName)||0)+1;seen.set(t.fullName,occurrence);
      const name=path.relative(this.root,result.testFilePath).split(path.sep).join('/')+' · '+t.fullName+(totals.get(t.fullName)>1?` [case ${occurrence}]`:'');
      const attempts=t.invocations||1;
      for(let retry=0;retry<attempts-1;retry++) fs.appendFileSync(this.file,JSON.stringify({suite:'Jest',name,status:'failed',retry,message:(t.retryMessages||t.retryReasons||[])[retry]||'Failed attempt before Jest retry'})+'\n');
      fs.appendFileSync(this.file, JSON.stringify({retry:attempts-1,suite:'Jest', name, status:t.status==='passed'?'passed':t.status==='failed'?'failed':'skipped', seconds:(t.duration||0)/1000, message:(t.failureMessages||[]).join('\n'), executions:attempts})+'\n');
    }
  }
}
module.exports = TestMonitorReporter;
