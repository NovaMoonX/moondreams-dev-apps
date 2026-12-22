// node cap5.mjs <light|dark> <group> [who] [width] [hidden]
import {start} from './u0.mjs';
const [,,scheme,group,who='Jamie',width='390',hidden='']=process.argv; const W=+width,H=W>1000?900:844;
const {browser,page,w}=await start(who,{colorScheme:scheme,deviceScaleFactor:W>1000?1:2,viewport:{width:W,height:H}}); const B='http://localhost:5179'; page.setDefaultTimeout(5000);
const sfx=(who==='Jamie'?'':'-'+who.toLowerCase())+(W===390?'':'-'+W)+(hidden?'-hidden':'')+(scheme==='dark'?'-dark':'');
const top=()=>page.getByRole('dialog').last();
const go=async q=>{ await page.goto(B+'/runway'+q); await w(5000); const t=await page.locator('body').innerText(); const has=t.includes('••••');
 if(has!==!!hidden) { await page.getByRole('button',{name:/(show|hide) (amounts|values|numbers)/i}).last().click().catch(()=>{}); await w(600);} };
const shot=async n=>{ await w(700); await page.mouse.move(2,2); await page.screenshot({path:'/tmp/claude-0/s/357688886555/scratchpad/shots5/'+n+sfx+'.png'}); console.log('OK',n+sfx); };
const tap=async(re,inTop=true)=>{ const s=inTop&&await page.getByRole('dialog').count()?top():page; await s.getByRole('button').filter({hasText:re}).first().click(); await w(1100); };
const run=async(q,steps)=>{ try{ await go(q); for(const [n,re] of steps){ if(re) await tap(re); if(n) await shot(n);} }catch(e){ console.log('FAIL',q,JSON.stringify(steps.map(x=>x[0])),String(e).split('\n')[0]); } };
const G={
 spend:[['?tab=spend',[['spend',null],['spend-tools',/Groups, rules/]]],['?tab=spend',[['place',/purchases to place/],['place-more',/^\s*More/]]],['?tab=spend',[['purchase',/Sweetgreen/],['purchase-more',/^\s*More/]]],['?tab=spend&view=needsHome',[['needs-home',null]]],['?tab=spend&view=accountMoves',[['moves',null],['move-pair',/480/]]],['?tab=spend&view=rules',[['rules',null]]]],
 money:[['?more=accounts',[['accounts',null],['account',/^\s*C?\s*Checking B/],['account-in',/What.s in here/]]],['?more=accounts',[['',/Checking B/],['account-more',/^\s*More/]]],['?more=accounts',[['',/Checking A/],['move-money',/Move money/]]],['?tab=plan&section=cards',[['cards',null],['card',/Venture X/],['card-more',/^\s*More/]]]],
 settings:[['?more=settings',[['settings',null],['bank',/Capital One/]]],['?more=settings',[['email',/Email purchases/]]],['?more=settings',[['tracking',/Tracking/]]],['?more=settings',[['notifications',/Notifications/]]],['?more=settings',[['link-bank',/Link a(nother)? bank/]]]],
 heads:[['?tab=spend',[['spend',null]]],['?more=accounts',[['accounts',null]]],['?tab=plan&section=cards',[['cards',null]]],['?more=settings',[['settings',null]]]],
};
for(const [q,s] of G[group]) await run(q,s); await browser.close();
