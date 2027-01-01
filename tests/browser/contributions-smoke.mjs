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
const engine=process.env.WT_TEST_DB||'sqlite';
const db=(query,params=[])=>JSON.parse(execFileSync('php',['tests/browser/fixture-db.php',query,JSON.stringify(params)],{encoding:'utf8'}));
const password='fixture-only-role-password-29';
const passwordHash=execFileSync('php',['-r','echo password_hash($argv[1], PASSWORD_DEFAULT);',password],{encoding:'utf8'});
const countContributions=()=>Number(db('SELECT count(*) FROM wt_potts_family_contributions')[0][0]);
const otherContributions=(params={})=>route('/tree/other-fixture/family-contributions',params);
const treeId=name=>Number(db('SELECT gedcom_id FROM wt_gedcom WHERE gedcom_name=?',[name])[0][0]);
const setOption=(name,value)=>{
 db('DELETE FROM wt_module_setting WHERE module_name=? AND setting_name=?',[moduleName,name]);
 db('INSERT INTO wt_module_setting (module_name,setting_name,setting_value) VALUES (?,?,?)',[moduleName,name,value]);
};
const addUser=(name,treeRoles)=>{
 db('INSERT INTO wt_user (user_name,real_name,email,password) VALUES (?,?,?,?)',[name,'Synthetic '+name,name+'@example.invalid',passwordHash]);
 const id=Number(db('SELECT user_id FROM wt_user WHERE user_name=?',[name])[0][0]);
 for(const preference of ['verified','verified_by_admin'])db('INSERT INTO wt_user_setting (user_id,setting_name,setting_value) VALUES (?,?,?)',[id,preference,'1']);
 for(const [tree,role] of Object.entries(treeRoles))db('INSERT INTO wt_user_gedcom_setting (user_id,gedcom_id,setting_name,setting_value) VALUES (?,?,?,?)',[id,treeId(tree),'canedit',role]);
};
const fixture=['0 HEAD','1 SOUR ContributionsFixture','1 GEDC','2 VERS 5.5.1','2 FORM LINEAGE-LINKED','1 CHAR UTF-8',
'0 @I1@ INDI','1 NAME Synthetic /Person/','1 SEX M','1 BIRT','2 DATE 1 JAN 1850','2 PLAC Ballarat','1 DEAT Y',
'0 @I2@ INDI','1 NAME HiddenSynthetic /Person/','1 SEX F','1 DEAT Y','1 RESN privacy','0 TRLR',''].join('\n');
const browser=await chromium.launch({headless:true});
const context=async()=>{
 const c=await browser.newContext();
 await c.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
 return c;
};
const admin=await context();let guest,member,manager;
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j8ZkAAAAASUVORK5CYII=','base64');
async function openForm(p){
 const response=await p.goto(individual,{waitUntil:'domcontentloaded'});
 assert.ok(response?.ok(),'Individual page failed: '+response?.status());
 try {
   await p.locator('#pfc-message').waitFor({state:'attached',timeout:30000});
 } catch (error) {
   console.error('Synthetic individual page diagnostic:',(await p.locator('body').innerText()).slice(0,4000));
   throw error;
 }
 if(!(await p.locator('#pfc-message').isVisible())){
   const tab=p.getByText('Contribute',{exact:true}).filter({visible:true}).first();
   console.log('Available fixture tabs:',await p.locator('[role=tab], .nav-link').allTextContents());
   await tab.click();
 }
 await p.locator('#pfc-message').waitFor({state:'visible',timeout:30000});
}
async function login(c,user,pass){
 const p=await c.newPage();
 await p.goto(route('/login'));
 await p.locator('input[name=username]').fill(user);
 await p.locator('input[name=password]').fill(pass);
 await Promise.all([p.waitForNavigation({waitUntil:'domcontentloaded'}),p.locator('form').filter({has:p.locator('input[name=password]')}).locator('button[type=submit]').first().click()]);
 assert.equal(await p.locator('input[name=password]').count(),0,'Fixture login failed: '+user);
 return p;
}
async function contributionFormData(p){
 const form=p.locator('form').filter({has:p.locator('#pfc-message')});
 const fields=Object.fromEntries(await form.locator('input[type=hidden]').evaluateAll(items=>items.map(el=>[el.name,el.value])));
 return {url:new URL(await form.getAttribute('action'),p.url()).href,fields};
}
try{
 const setup=await admin.request.post(index,{form:{
   step:'6',lang:'en-US',dbtype:engine,dbname:'contributions_fixture',tblpfx:'wt_',baseurl:base,
   ...(engine==='mysql'?{dbhost:'127.0.0.1',dbport:'3307',dbuser:'fixture',dbpass:process.env.WT_TEST_DB_PASSWORD}:{}),
   wtname:'Fixture Admin',wtuser:'contributions-fixture-admin',wtpass:'fixture-only-password-29',wtemail:'admin@example.invalid'
 },maxRedirects:0});
 assert.equal(setup.status(),302,(await setup.text()).slice(0,1000));
 assert.ok(fs.existsSync(path.join(root,'data/config.ini.php')));
 cli('tree','contribution-fixture','--create','--title=Contribution Synthetic Fixture');
 cli('tree','other-fixture','--create','--title=Other Synthetic Fixture');
 // The module is enabled only after both synthetic trees have been imported.
 const moduleRows=db('SELECT status FROM wt_module WHERE module_name=?',[moduleName]);
 if(moduleRows.length)db('UPDATE wt_module SET status=? WHERE module_name=?',['disabled',moduleName]);
 else db('INSERT INTO wt_module (module_name,status) VALUES (?,?)',[moduleName,'disabled']);
 for(const name of ['contribution-fixture','other-fixture']){
   db('UPDATE wt_gedcom SET private=0,imported=1 WHERE gedcom_id=?',[treeId(name)]);
 }
 const ged=path.join(process.env.RUNNER_TEMP,'contributions-fixture.ged');
 fs.writeFileSync(ged,fixture);
 cli('tree-import','contribution-fixture',ged);
 cli('tree-import','other-fixture',ged);
 for(const name of ['contribution-fixture','other-fixture']){
   const id=treeId(name);
   for(const iface of ['ModuleTabInterface','ModuleMenuInterface']){
     const full=['Fisharebest','Webtrees','Module',iface].join(String.fromCharCode(92));
     db('DELETE FROM wt_module_privacy WHERE gedcom_id=? AND interface=? AND module_name=?',[id,full,moduleName]);
     db('INSERT INTO wt_module_privacy (gedcom_id,interface,module_name,access_level) VALUES (?,?,?,?)',[id,full,moduleName,2]);
   }
 }
 for(const [name,value] of [['notify_managers','0'],['acknowledge_contributors','0'],['allow_guests','1']])setOption(name,value);
 addUser('fixture-other-manager',{'contribution-fixture':'access','other-fixture':'admin'});
 addUser('fixture-tree-manager',{'contribution-fixture':'admin'});
 // Guarantee that the first enabled HTTP request exercises fresh schema creation.
 // These two disposable tables can only contain synthetic, empty test data.
 db('DROP TABLE IF EXISTS wt_potts_family_contribution_files');
 db('DROP TABLE IF EXISTS wt_potts_family_contributions');
 db('UPDATE wt_module SET status=? WHERE module_name=?',['enabled',moduleName]);
 guest=await context();const gp=await guest.newPage();
 await openForm(gp);
 // A fresh installation requires an explicit attachment opt-in.
 assert.equal(await gp.locator('#pfc-attachment').count(),0,'Attachment input must be disabled by default');
 setOption('allow_attachments','1');
 await openForm(gp);
 await gp.locator('#pfc-name').fill('Synthetic Contributor');
 await gp.locator('#pfc-email').fill('contributor@example.invalid');
 await gp.locator('#pfc-message').fill('Synthetic contribution for regression testing.');
 await gp.locator('#pfc-attachment').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:png});
 const form=gp.locator('form').filter({has:gp.locator('#pfc-message')});
 await Promise.all([gp.waitForNavigation({waitUntil:'domcontentloaded'}),form.locator('button[type=submit]').click()]);
 const rows=db('SELECT contribution_id,xref,status,message FROM wt_potts_family_contributions');
 assert.equal(rows.length,1);
 assert.equal(rows[0][1],'I1');
 assert.equal(rows[0][2],'new');
 assert.match(rows[0][3],/Synthetic contribution/);
 const files=db('SELECT attachment_id,contribution_id,mime_type FROM wt_potts_family_contribution_files');
 assert.equal(files.length,1);
 assert.equal(Number(files[0][1]),Number(rows[0][0]));
 assert.equal(files[0][2],'image/png');
 const ids=[Number(rows[0][0]),Number(files[0][0])];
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
 assert.equal(countContributions(),1);
 // A guest with a genuine form CSRF token still cannot submit against a private record.
 await openForm(gp);
 const guestForm=await contributionFormData(gp);
 await guest.request.post(guestForm.url,{form:{...guestForm.fields,action:'submit',person_xref:'I2',category:'correction',contributor_name:'Synthetic Contributor',contributor_email:'contributor@example.invalid',message:'Private target substitution must be rejected.'}});
 assert.equal(countContributions(),1);
 // A guest cannot update the stored review status.
 const guestMutation=await guest.request.post(guestForm.url,{form:{...guestForm.fields,action:'update',contribution_id:String(ids[0]),status:'completed'},maxRedirects:0});
 assert.equal(guestMutation.status(),403);
 assert.equal(db('SELECT status FROM wt_potts_family_contributions')[0][0],'new');

 member=await context();
 const mp=await login(member,'fixture-other-manager',password);
 assert.equal((await member.request.get(contributions({manage:'1'}),{maxRedirects:0})).status(),403);
 assert.equal((await member.request.get(contributions({attachment:ids[1]}),{maxRedirects:0})).status(),403);
 // This same account really is a manager, but only for the other tree.
 assert.ok((await member.request.get(otherContributions({manage:'1'}))).ok());
 assert.equal((await member.request.get(otherContributions({attachment:ids[1]}),{maxRedirects:0})).status(),404);
 await openForm(mp);
 const memberForm=await contributionFormData(mp);
 const memberMutation=await member.request.post(memberForm.url,{form:{...memberForm.fields,action:'update',contribution_id:String(ids[0]),status:'completed'},maxRedirects:0});
 assert.equal(memberMutation.status(),403);
 assert.equal(db('SELECT status FROM wt_potts_family_contributions')[0][0],'new');

 manager=await context();
 const ap=await login(manager,'fixture-tree-manager',password);
 const inbox=await ap.goto(contributions({manage:'1'}),{waitUntil:'domcontentloaded'});
 assert.ok(inbox?.ok(),'Manager inbox is unavailable');
 assert.match(await ap.locator('body').innerText(),/Synthetic contribution for regression testing/);
 const validFile=await manager.request.get(contributions({attachment:ids[1]}));
 assert.ok(validFile.ok(),'Authorised download failed');
 assert.match(validFile.headers()['content-disposition']??'',/attachment/);
 assert.deepEqual(await validFile.body(),png);
 const review=ap.locator('form').filter({has:ap.locator('select[name=status]')}).first();
 await review.locator('select[name=status]').selectOption('completed');
 await review.locator('textarea[name=admin_notes]').fill('Synthetic review completed.');
 await Promise.all([ap.waitForNavigation({waitUntil:'domcontentloaded'}),review.locator('button[type=submit]').click()]);
 const reviewed=db('SELECT status,admin_notes FROM wt_potts_family_contributions')[0];
 assert.equal(reviewed[0],'completed');
 assert.equal(reviewed[1],'Synthetic review completed.');
 assert.equal((await manager.request.get(otherContributions({attachment:ids[1]}),{maxRedirects:0})).status(),403);
 console.log('PASS '+engine+' fresh schema, contribution, MIME rejection, hidden target rejection, guest/member mutation denial, cross-tree isolation, manager-only download and review');

}finally{await guest?.close();await member?.close();await manager?.close();await admin.close();await browser.close();}
