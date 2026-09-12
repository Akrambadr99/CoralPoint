import{describe,expect,it}from'vitest';import type{Entity}from'../../workspace/types';import{periodCloseGate}from'./DomainDepthPanel';const e=(id:string,kind:string,status:string,fields:Entity['fields']):Entity=>({id,kind,status,title:id,revision:1,fields});describe('periodCloseGate',()=>{it('combines reconciliation and settlement blockers',()=>expect(periodCloseGate('a',[e('s','statement','unmatched',{account:'a'}),e('b','batch','released',{account:'a'})]).blockers).toHaveLength(2));it('derives signed posted balance',()=>expect(periodCloseGate('a',[e('d','entry','posted',{account:'a',direction:'debit',amount:30}),e('c','entry','posted',{account:'a',direction:'credit',amount:50})]).balance).toBe(20));});

import { product } from '../../product/definition';
import { execute, fresh } from '../../workspace/engine';
import type { Snapshot, Value } from '../../workspace/types';
function act(state: Snapshot, operation: string, entityId: string, input: Record<string, Value> = {}, actorId='actor-0') {
 return execute(state,{id:operation+String(state.revision),type:'operate',operation,entityId,actorId,input,expectedRevision:state.revision},product,'2026-09-12T12:00:00Z');
}
function settled() {return act(act(act(fresh(product),'approve','batch-1'),'release','batch-1'),'settle','batch-1');}
it('freezes reviewed records and retains close evidence after reopening for a late statement', () => {
 let state=act(settled(),'close-books','account-1',{note:'All settlement evidence reviewed for this cycle.'});
 const close=state.entities.find(item => item.kind === 'close');if(!close)throw new Error('Missing close');
 const late={id:'late',type:'create' as const,kind:'statement',title:'Late bank record',actorId:'actor-0',input:{account:'account-1',amount:450000,direction:'debit',reference:'PAY-batch-1'}};
 const before=structuredClone(state);
 expect(() => execute(state,{...late,expectedRevision:state.revision},product,'2026-09-12T12:01:00Z')).toThrow('Reopen reconciliation');
 expect(state).toEqual(before);
 state=act(state,'reopen-books',close.id,{reason:'Late bank statement requires additional reconciliation.'});
 state=execute(state,{...late,expectedRevision:state.revision},product,'2026-09-12T12:01:00Z');
 expect(() => act(state,'close-books','account-1',{note:'All settlement evidence reviewed for this cycle.'})).toThrow('Reconcile all');
 state=act(state,'match','late');state=act(state,'close-books','account-1',{note:'Late bank statement matched and close reviewed.'});
 expect(state.entities.filter(item => item.kind === 'close')).toHaveLength(2);
 expect(state.entities.find(item => item.id === close.id)?.fields['evidence']).toBe(close.fields['evidence']);
});
it('rejects unsettled batches, unauthorized closes and pending recovery', () => {
 expect(() => act(fresh(product),'close-books','account-1',{note:'All settlement evidence reviewed for this cycle.'})).toThrow('Settle all');
 expect(() => act(settled(),'close-books','account-1',{note:'All settlement evidence reviewed for this cycle.'},'actor-1')).toThrow('role');
 const state=act(settled(),'request-recovery','batch-1',{beneficiary:'fp:new',reason:'Correct bank beneficiary details.'},'actor-1');
 expect(() => act(state,'close-books','account-1',{note:'All settlement evidence reviewed for this cycle.'})).toThrow('settlement recoveries');
});

it('closes a larger reconciled ledger without truncating evidence references', () => {
 const state=settled();
 for(let index=0;index<160;index+=1)state.entities.push({id:'posted-ledger-entry-'+String(index),title:'Bank credit '+String(index),kind:'entry',status:'posted',revision:1,fields:{account:'account-1',amount:1,direction:'credit',reference:'BANK-'+String(index)}});
 const closed=act(state,'close-books','account-1',{note:'Full ledger and settlement records reviewed for close.'});
 expect(String(closed.entities.find(item=>item.kind==='close')?.fields['evidence']).length).toBeGreaterThan(4000);
 expect(closed.entities.find(item=>item.id==='account-1')?.status).toBe('closed');
});
