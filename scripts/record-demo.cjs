// Record the real recorded-mode build. No mock records or engine calls are used.
const {createServer} = require('node:http');
const {readFileSync,writeFileSync,mkdirSync,existsSync} = require('node:fs');
const {resolve,extname,sep} = require('node:path');
const {chromium} = require('../frontend/node_modules/playwright');
const root=resolve(__dirname,'..'), dist=resolve(root,'frontend/dist');
const output=resolve(root,'../deliverables');
mkdirSync(output,{recursive:true});
const config=JSON.parse(readFileSync(resolve(root,'frontend/vercel.json')));
let server,browser,context,page,video;
const chapters=[],errors=[];
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const stamp=t=>{const ms=Math.max(0,Math.round(t*1000));return `${String(Math.floor(ms/3600000)).padStart(2,'0')}:${String(Math.floor(ms/60000)%60).padStart(2,'0')}:${String(Math.floor(ms/1000)%60).padStart(2,'0')},${String(ms%1000).padStart(3,'0')}`;};
(async()=>{
  server=createServer((req,res)=>{
    const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    for(const h of config.headers[0].headers)res.setHeader(h.key,h.value);
    if(req.method!=='GET'||pathname.startsWith('/api/')){res.writeHead(404);res.end();return;}
    let file=resolve(dist,'.'+pathname);
    if(!file.startsWith(dist+sep))file=resolve(dist,'index.html');
    if(!existsSync(file))file=extname(file)?null:resolve(dist,'index.html');
    if(!file){res.writeHead(404);res.end();return;}
    res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'})[extname(file)]||'application/octet-stream');
    res.end(readFileSync(file));
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const origin=`http://127.0.0.1:${server.address().port}`;
  browser=await chromium.launch({headless:true});
  context=await browser.newContext({viewport:{width:1280,height:800},recordVideo:{dir:output,size:{width:1280,height:800}},reducedMotion:'reduce'});
  page=await context.newPage();video=page.video();const started=Date.now();
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  const show=async(text,action,seconds=5)=>{
    if(action)await action();
    await page.locator('[aria-label="Loading view"]').waitFor({state:'hidden'});
    chapters.push({start:(Date.now()-started)/1000,text});
    await delay(seconds*1000);
  };
  await page.goto(origin);
  await page.getByText('RECORDED EVIDENCE / EXECUTION OFFLINE',{exact:true}).waitFor();
  if(!await page.getByRole('button',{name:'New run',exact:true}).isDisabled())throw Error('Recorded mode must disable generation');
  await show('TaskForge Studio | GB Solutions | G Bharath\nReal interface and recorded evidence. Local generation is offline.',null,7);
  const nav=view=>()=>page.locator(`a[data-view="${view}"]`).click();
  await show('Pipeline Studio\nInspect the development stages and validation workflow.',nav('pipeline'),6);
  await show('Generation history\nActual terminal runs are preserved. No successful task is claimed.',nav('runs'),6);
  await show('Feature candidates\nZero accepted tasks: missing evaluations are never shown as passes.',nav('candidates'),5);
  await show('Quality gates\nAcceptance requires every mandatory gate, G01 through G12.',nav('gates'),5);
  await show('Mutation testing\nNo generated-task mutation results exist in this snapshot.',nav('mutations'),5);
  await show('Harbor evidence\nManual fixture only: Oracle 1.0, NOP 0.0. Excluded from accepted-task counts.',nav('harbor'),8);
  await show('Provenance\nPinned Click baseline and source evidence digests support traceability.',nav('provenance'),6);
  await show('Local AI configuration\nGemma 4 through Ollama. No paid inference service or API key required.',nav('local-ai'),6);
  await show('Keyboard navigation\nControl+K opens the command palette; Escape returns to the interface.',async()=>{await page.keyboard.press('Control+k');await page.getByRole('dialog').waitFor();},4);
  await page.keyboard.press('Escape');
  await show('Light theme\nThe same accessible interface supports both dark and light modes.',async()=>{await page.getByRole('button',{name:'Switch to light theme'}).click();await nav('overview')();},5);
  await show('TaskForge AI | Verified interface handoff\n194 backend tests passed. Genuine accepted tasks: 0. Generation remains paused.',null,7);
  const duration=(Date.now()-started)/1000;
  await context.close();context=null;
  await video.saveAs(resolve(output,'TaskForge-demo.webm'));
  await browser.close();browser=null;
  writeFileSync(resolve(output,'TaskForge-demo.srt'),chapters.map((c,i)=>`${i+1}\n${stamp(c.start)} --> ${stamp(chapters[i+1]?.start??duration)}\n${c.text}\n`).join('\n'));
  writeFileSync(resolve(output,'TaskForge-demo-chapters.json'),JSON.stringify({mode:'actual recorded-mode interface served locally',source_commit:'1dcc72cc1a577b0873410de989704823764b74f9',duration_seconds:duration,chapters,errors},null,2));
  if(errors.length)throw Error(errors.join('\n'));
  console.log(JSON.stringify({video:resolve(output,'TaskForge-demo.webm'),duration_seconds:duration,chapters:chapters.length}));
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{await context?.close();await browser?.close();await new Promise(r=>server?server.close(r):r());});
