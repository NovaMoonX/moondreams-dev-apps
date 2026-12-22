import re,os,sys,shutil
U=sys.argv[1] if len(sys.argv)>1 else 'X/'
img=lambda n,w=240:f'<img alt="{n}" src="{U}{n}.png" width="{w}">'
used=[]
def table(head,rows,w=240):
    for r in rows:
        for c in r:
            if c.startswith('='): used.append(c[1:])
    return '| '+' | '.join(head)+' |\n|'+'---|'*len(head)+'\n'+'\n'.join('| '+' | '.join(img(c[1:],w) if c.startswith('=') else c for c in r)+' |' for r in rows)
ld=lambda t,n:[t,'='+n,'='+n+'-dark']
shots='''**Home, before and after**

'''+table(['Level','Before','After','After, dark'],[['Plan (Alex)','=before-alex-home','=after-alex-home','=after-alex-home-dark'],['Link (Jamie)','=before-jamie-home','=after-jamie-home','=after-jamie-home-dark']],200)+'''

Jamie's before picture was taken on earlier test data, so its total differs. Read side by side on the same data, the old and new Home agree to the cent.

**Free to Spend, and where Settings went**

'''+table(['Screen','Before','After','After, dark'],[['Free to Spend, Plan','=before-alex-free','=after-alex-free','=after-alex-free-dark'],['Free to Spend, Link','=before-jamie-free','=after-jamie-free','=after-jamie-free-dark'],['Settings and tools, now the gear','=before-jamie-more','=after-jamie-settings','=after-jamie-settings-dark'],['Customize Home','=before-jamie-customize','=after-jamie-customize','=after-jamie-customize-dark']],200)+'''

**The cards**

'''+table(['What it says','Light','Dark'],[ld('Nothing needs you','y-day0'),ld('A bill is due','y-bill'),ld('Its sheet, with Mark paid','y-bill-open'),ld('Payday','y-payday'),ld('Pay is late','y-late'),ld('What happened to it','y-late-open'),ld('Skipped in setup, and no balance yet','z-notset'),ld('Past what’s free','x-lead-home')])+'''

<details><summary>Other states: amounts hidden, nothing free, All your money, loading, offline, failed, small phone, desktop</summary>

'''+table(['Amounts hidden','Nothing left free','All your money, Link'],[['=x-lead-hidden','=x-lz-home','=money-all-Jamie-light']])+'\n\n'+table(['Loading','Offline','Couldn’t load'],[['=loading-alex-dark','=z-offline','=pay-failed-load']])+'\n\n'+table(['Things to fix','A payment to check','320px'],[['=fixes-Jamie-light','=card2-Jamie-light','=z-jamie-320']])+'\n\n'+table(['Desktop, Home','Desktop, Free to Spend'],[['=after-jamie-home-1280','=after-jamie-free-1280'],['=after-alex-home-1280','=after-jamie-settings-1280']],420)+'''

</details>'''
s=open('pr2.md').read(); e=open('evi2.md').read()
j,ev=e.split('<details>',1); ev='<details>'+ev
R=[('- All your money is what your accounts hold, before card balances (other option: take card balances off).','- At Track, All your money is what you started with, plus pay, less what you paid and spent, and tapping it opens that sum. Once it comes from your bank it opens Accounts. The issue had it always opening Accounts, which wouldn’t have matched the figure (other option: always open Accounts).'),
('We\'ll ask again tomorrow','We’ll check again tomorrow'),
('shows only when that is true: nothing short, undated or skipped.','shows only when that is true: nothing short, undated, due or skipped, and no pay waiting to be confirmed.')]
for a,b in R:
    if a not in s: a=a.replace("'", "’")
    assert a in s,a[:40]; s=s.replace(a,b)
s=s.replace("<summary>Minor calls (11)</summary>\n","<summary>Minor calls (12)</summary>\n").replace('- The chart has no Hide','- Things to fix lists each item short instead of grouping them by date, so its count reads higher for the same plan.\n- The chart has no Hide')
E2=[("figures compared before and after on seeded people","Free to Spend, All your money and the envelopes read side by side in the old and new app for three seeded people"),
("Old addresses opened","Old addresses traced in the code"),("Reload, Undo and a failed write","Reload and Undo on screen; a failed write read in the code"),
("Closed on one, read on the other","Traced in the code: both read one mark"),
("Every row of the old Plan \"More\" and Home header listed and found","Every row of the old Plan \"More\" and Home header listed against main and traced to its new door")]
for a,b in E2:
    assert a in ev,a[:40]; ev=ev.replace(a,b)
s=s.replace('SCREENSHOTS_HERE',shots).replace('JOURNEYS_HERE',j.strip()).replace('EVIDENCE_HERE',ev.strip())
if len(sys.argv)>2: s=s.replace('STATUS_HERE',sys.argv[2])
os.makedirs('pub2',exist_ok=True)
for n in used:
    f='shots-stage2b/'+n+'.png'; assert os.path.exists(f),n; assert len(n)<=40; shutil.copy(f,'pub2/')
assert len(sys.argv)<3 or not re.search('[A-Z]+_HERE',s)
open('pr2-final.md','w').write(s); print(len(s),len(set(used)))
