process.env.PW_BASE='http://localhost:5179';
const { open } = await import('/home/user/moondreams-dev-apps/.claude/skills/build-app-mvp/scripts/pw.mjs');
export const B='http://localhost:5179', OUT='/tmp/claude-0/s/357688886555/scratchpad/s5q/';
export const main=(page)=>page.locator('body').innerText().then(t=>{const i=t.indexOf('Sign out');return t.slice(i+8).replace(/\n+/g,' / ')});
export const start=async(who='Jamie',opt={})=>{ const { browser, page } = await open({ deviceScaleFactor: 1, ...opt });
await page.goto(B+'/'); await page.getByRole('button',{name:/Dev/}).first().click(); await page.getByText(who).last().click(); await page.waitForTimeout(2500);
await page.goto(B+'/runway'); await page.waitForTimeout(9000);
const got=page.getByRole('button',{name:'Got it'}); if (await got.count()) { await got.first().click(); await page.waitForTimeout(900); }
const top=()=>page.getByRole('dialog').last(); const txt=async(l,n=700)=>(await l.innerText()).replace(/\n+/g,' / ').slice(0,n);
return {browser,page,top,txt,shot:n=>page.screenshot({path:OUT+n+'.png'}),w:ms=>page.waitForTimeout(ms)}; };
