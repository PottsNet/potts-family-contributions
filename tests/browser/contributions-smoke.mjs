import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const root=process.env.WT_TEST_ROOT;
assert.ok(root && root.startsWith(process.env.RUNNER_TEMP+'/'));
const base='http://127.0.0.1:8793/webtrees';
const index=base+'/index.php';
const moduleName='_potts_family_contributions_';
const route=(name,params={})=>index+'?'+new URLSearchParams({route:'/webtrees'+name,...params});
const contributions=(params={})=>route('/tree/contribution-fixture/family-contributions',params);
const individual=route('/tree/contribution-fixture/individual/I1/Synthetic-Person');
const cli=(...args)=>execFileSync('php',[path.join(root,'index.php'),...args],{cwd:root,stdio:'inherit'});
const sql=(script,...args)=>execFileSync('python3',['-c',script,path.join(root,'data/contributions_fixture.sqlite'),...args],{encoding:'utf8'});
const fixture=['0 HEAD','1 SOUR ContributionsFixture','1 GEDC','2 VERS 5.5.1','2 FORM LINEAGE-LINKED','1 CHAR UTF-8',
'0 @I1@ INDI','1 NAME Synthetic /Person/','1 SEX M','1 BIRT','2 DATE 1 JAN 1850','2 PLAC Ballarat','1 DEAT Y',
'0 @I2@ INDI','1 NAME HiddenSynthetic /Person/','1 SEX F','1 DEAT Y','1 RESN privacy','0 TRLR',''].join('\n');
const browser=await chromium.launch({headless:true});
const context=async()=>{
 const c=await browser.newContext();
 await c.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
 return c;
};
const admin=await context();let guest;
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j8ZkAAAAASUVORK5CYII=','base64');
async function openForm(p){
 const response=await p.goto(individual,{waitUntil:'domcontentloaded'});
 assert.ok(response?.ok(),'Individual page failed: '+response?.status());
 await p.locator('#pfc-message').waitFor({state:'attached',timeout:30000});
 if(!(await p.locator('#pfc-message').isVisible())){
   const tab=p.getByText('Contribute',{exact:true}).filter({visible:true}).first();
   console.log('Available fixture tabs:',await p.locator('[role=tab], .nav-link').allTextContents());
   await tab.click();
 }
 await p.locator('#pfc-message').waitFor({state:'visible',timeout:30000});
}
try{
 const setup=await admin.request.post(index,{form:{
   step:'6',lang:'en-US',dbtype:'sqlite',dbname:'contributions_fixture',tblpfx:'wt_',baseurl:base,
   wtname:'Fixture Admin',wtuser:'contributions-fixture-admin',wtpass:'fixture-only-password-29',wtemail:'admin@example.invalid'
 },maxRedirects:0});
 assert.equal(setup.status(),302,(await setup.text()).slice(0,1000));
 assert.ok(fs.existsSync(path.join(root,'data/config.ini.php')));
 cli('tree','contribution-fixture','--create','--title=Contribution Synthetic Fixture');
 sql("import sqlite3,sys\nwith sqlite3.connect(sys.argv[1]) as db:\n ident=db.execute(\"SELECT gedcom_id FROM wt_gedcom WHERE gedcom_name='contribution-fixture'\").fetchone()[0]\n db.execute(\"UPDATE wt_gedcom SET private=0,imported=1 WHERE gedcom_id=?\",(ident,))\n db.execute(\"INSERT INTO wt_module (module_name,status) VALUES (?,?) ON CONFLICT(module_name) DO UPDATE SET status=excluded.status\",(sys.argv[2],'enabled'))\n for interface in ['ModuleTabInterface','ModuleMenuInterface']:\n  db.execute(\"INSERT INTO wt_module_privacy (gedcom_id,interface,module_name,access_level) VALUES (?,?,?,?)\",(ident,chr(92).join(['Fisharebest','Webtrees','Module',interface]),sys.argv[2],2))\n for name,value in [('notify_managers','0'),('acknowledge_contributors','0'),('allow_guests','1'),('allow_attachments','1')]:\n  db.execute(\"INSERT INTO wt_module_setting (module_name,setting_name,setting_value) VALUES (?,?,?) ON CONFLICT(module_name,setting_name) DO UPDATE SET setting_value=excluded.setting_value\",(sys.argv[2],name,value))",moduleName);
 const ged=path.join(process.env.RUNNER_TEMP,'contributions-fixture.ged');fs.writeFileSync(ged,fixture);cli('tree-import','contribution-fixture',ged);
 guest=await context();const gp=await guest.newPage();
 await openForm(gp);
 await gp.locator('#pfc-name').fill('Synthetic Contributor');
 await gp.locator('#pfc-email').fill('contributor@example.invalid');
 await gp.locator('#pfc-message').fill('Synthetic contribution for regression testing.');
 await gp.locator('#pfc-attachment').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:png});
 const form=gp.locator('form').filter({has:gp.locator('#pfc-message')});
 await Promise.all([gp.waitForNavigation({waitUntil:'domcontentloaded'}),form.locator('button[type=submit]').click()]);
 const ids=JSON.parse(sql("import json,sqlite3,sys\nwith sqlite3.connect(sys.argv[1]) as db:\n row=db.execute(\"SELECT contribution_id, xref, status, message FROM wt_potts_family_contributions\").fetchall()\n assert len(row)==1 and row[0][1]=='I1' and row[0][2]=='new' and 'Synthetic contribution' in row[0][3],row\n files=db.execute(\"SELECT attachment_id, contribution_id, mime_type FROM wt_potts_family_contribution_files\").fetchall()\n assert len(files)==1 and files[0][1]==row[0][0] and files[0][2]=='image/png',files\n print(json.dumps([row[0][0],files[0][0]]))"));
 const deniedInbox=await guest.request.get(contributions({manage:'1'}),{maxRedirects:0});
 assert.equal(deniedInbox.status(),403);
 const deniedFile=await guest.request.get(contributions({attachment:ids[1]}),{maxRedirects:0});
 assert.equal(deniedFile.status(),403);
 await openForm(gp);
 await gp.locator('#pfc-name').fill('Synthetic Contributor');
 await gp.locator('#pfc-email').fill('contributor@example.invalid');
 await gp.locator('#pfc-message').fill('Invalid synthetic upload must not be stored.');
 await gp.locator('#pfc-attachment').setInputFiles({name:'fake.png',mimeType:'image/png',buffer:Buffer.from('not an image')});
 await Promise.all([gp.waitForNavigation({waitUntil:'domcontentloaded'}),gp.locator('form').filter({has:gp.locator('#pfc-message')}).locator('button[type=submit]').click()]);
 assert.equal(sql("import sqlite3,sys\nwith sqlite3.connect(sys.argv[1]) as db: print(db.execute('SELECT count(*) FROM wt_potts_family_contributions').fetchone()[0])").trim(),'1');
 const ap=await admin.newPage();
 await ap.goto(route('/login'));
 if(await ap.locator('input[name=password]').count()){
  await ap.locator('input[name=username]').fill('contributions-fixture-admin');
  await ap.locator('input[name=password]').fill('fixture-only-password-29');
  await ap.locator('form').filter({has:ap.locator('input[name=password]')}).locator('button[type=submit]').first().click();
 }
 const inbox=await ap.goto(contributions({manage:'1'}),{waitUntil:'domcontentloaded'});
 assert.ok(inbox?.ok(),'Manager inbox is unavailable');
 assert.match(await ap.locator('body').innerText(),/Synthetic contribution for regression testing/);
 const validFile=await admin.request.get(contributions({attachment:ids[1]}));
 assert.ok(validFile.ok(),'Authorised download failed');
 assert.match(validFile.headers()['content-disposition']??'',/attachment/);
 assert.deepEqual(await validFile.body(),png);
 const review=ap.locator('form').filter({has:ap.locator('select[name=status]')}).first();
 await review.locator('select[name=status]').selectOption('completed');
 await review.locator('textarea[name=admin_notes]').fill('Synthetic review completed.');
 await Promise.all([ap.waitForNavigation({waitUntil:'domcontentloaded'}),review.locator('button[type=submit]').click()]);
 assert.match(sql("import sqlite3,sys\nwith sqlite3.connect(sys.argv[1]) as db: print(db.execute('SELECT status,admin_notes FROM wt_potts_family_contributions').fetchone())"),/completed.*Synthetic review completed/);
 console.log('PASS actual fresh-install contribution submission, MIME rejection, guest access denial, manager download and review');
}finally{await guest?.close();await admin.close();await browser.close();}
