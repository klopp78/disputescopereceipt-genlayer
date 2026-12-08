// Reproduce public evidence without a key, wallet, signing provider or writes.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createClient,abi} from 'genlayer-js';
import {studionet} from 'genlayer-js/chains';
import {TransactionHashVariant} from 'genlayer-js/types';
const cfg=JSON.parse(await readFile(new URL('../deployments/studionet.json',import.meta.url)));
const manifest=JSON.parse(await readFile(new URL('../deployments/workflow.json',import.meta.url)));
const client=createClient({chain:studionet});
assert.equal(cfg.chain_id,studionet.id);
const sort=v=>Array.isArray(v)?v.map(sort):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort(v[k])])):typeof v==='bigint'?Number(v):v;
const canonical=v=>JSON.stringify(sort(v)).replace(/[\u007f-\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
const sha=v=>createHash('sha256').update(v,'utf8').digest('hex');
const pause=()=>new Promise(r=>setTimeout(r,2400));
async function read(method,id){await pause();return JSON.parse(await client.readContract({address:cfg.address,functionName:method,args:[id],transactionHashVariant:TransactionHashVariant.LATEST_FINAL}))}
const agreement=await read('get_agreement',manifest.agreement_id);
const record=await read('get_case',manifest.case_id);
const receipt=await read('get_receipt',manifest.receipt_id);
assert.equal(agreement.id,'dsa_'+sha(canonical(agreement.config)));
assert.equal(agreement.config.contract,cfg.address.toLowerCase());
assert.equal(agreement.config.chain_id,61999);
assert.notEqual(agreement.config.proposer,agreement.config.counterparty);
assert.equal(agreement.state,'accepted');
assert.equal(agreement.terms_hash,sha(canonical(agreement.config.terms)));
assert.equal(agreement.consent.by,agreement.config.counterparty);
assert.equal(agreement.consent.terms_hash,agreement.terms_hash);
assert(agreement.consent.accepted_at<agreement.config.accept_by);
assert.equal(record.id,'dsc_'+sha(canonical(record.claim)));
assert.equal(record.claim.agreement_id,agreement.id);
assert.equal(record.claim.terms_hash,agreement.terms_hash);
assert.equal(record.claim.claimant,agreement.config.counterparty);
assert.equal(record.claim.respondent,agreement.config.proposer);
assert(record.claim.filed_at<agreement.config.file_by);
assert.equal(record.response.by,record.claim.respondent);
assert.equal(record.response.sha256,sha(record.response.body));
assert(record.response.responded_at<record.response_by);
assert.equal(record.response_by,record.claim.filed_at+agreement.config.response_seconds);
assert.equal(record.resolve_by,record.response_by+agreement.config.resolution_seconds);
assert.equal(record.state,'in_scope');
assert.deepEqual(record.receipt_ids,[receipt.id]);
const {id,...receiptBody}=receipt;
assert.equal(id,'dsr_'+sha(canonical(receiptBody)));
assert.equal(id,manifest.receipt_id);
assert.equal(receipt.schema,cfg.version);
assert.equal(receipt.case_id,record.id);
assert.deepEqual(receipt.bundle.agreement,agreement.config);
assert.deepEqual(receipt.bundle.consent,agreement.consent);
assert.deepEqual(receipt.bundle.claim,record.claim);
assert.deepEqual(receipt.bundle.response,record.response);
assert.equal(receipt.bundle.agreement_id,agreement.id);
assert.equal(receipt.bundle.case_id,record.id);
assert.equal(receipt.bundle.round,1);
assert(receipt.assessed_at>=record.response.responded_at&&receipt.assessed_at<record.resolve_by);
const a=receipt.assessment, clauses=agreement.config.terms.clauses;
assert.equal(a.bundle_hash,sha(canonical(receipt.bundle)));
assert.equal(a.findings.length,clauses.length);
for(const [i,f] of a.findings.entries()){
  assert.equal(f.clause_id,clauses[i].id);
  assert.deepEqual(Object.keys(f).sort(),['clause_id','issue_quote','reason','relation']);
  assert(['applies','not_applies','uncertain'].includes(f.relation));
  assert(f.reason.trim().length>=10&&Buffer.byteLength(f.reason)<=400);
  if(f.issue_quote)assert(f.issue_quote.trim().length>=6&&record.claim.issue.includes(f.issue_quote));
  if(f.relation==='applies')assert(f.issue_quote);
  if(f.relation==='uncertain')assert.equal(f.issue_quote,'');
}
const excluded=a.findings.some((f,i)=>clauses[i].kind==='exclude'&&f.relation==='applies');
const uncertain=a.findings.some(f=>f.relation==='uncertain');
const included=a.findings.some((f,i)=>clauses[i].kind==='include'&&f.relation==='applies');
const outcome=excluded?'out_of_scope':uncertain?'inconclusive':included?'in_scope':'out_of_scope';
assert.equal(a.outcome,outcome);assert.equal(a.route,outcome==='in_scope'?agreement.config.terms.route:'');
assert.equal(a.outcome,'in_scope');
const expected=[
  {method:'propose_agreement',sender:agreement.config.proposer,args:[agreement.config.counterparty,JSON.stringify(agreement.config.terms),agreement.config.accept_by,agreement.config.file_by,agreement.config.response_seconds,agreement.config.resolution_seconds],id:agreement.id},
  {method:'accept_agreement',sender:agreement.config.counterparty,args:[agreement.id,agreement.terms_hash],id:agreement.id},
  {method:'file_dispute',sender:record.claim.claimant,args:[agreement.id,record.claim.issue],id:record.id},
  {method:'respond_dispute',sender:record.claim.respondent,args:[record.id,record.response.body],id:record.id},
  {method:'assess_scope',sender:record.claim.respondent,args:[record.id],id:receipt.id}
];
assert.equal(manifest.transactions.length,expected.length);
const transactions=[];
for(const [i,step] of manifest.transactions.entries()){
  await pause();
  const e=expected[i],tx=await client.waitForTransactionReceipt({hash:step.hash,waitUntil:'finalized',fullTransaction:true,retries:4,interval:5000});
  assert.equal(step.method,e.method);assert.equal(tx.statusName,'FINALIZED');
  assert.equal(tx.lifecycle.state,'finalized');assert.equal(tx.lifecycle.outcome,'accepted');
  assert.equal(tx.txExecutionResultName,'FINISHED_WITH_RETURN');
  assert.equal(tx.hash.toLowerCase(),step.hash.toLowerCase());
  assert.equal(tx.from_address.toLowerCase(),e.sender);assert.equal(tx.to_address.toLowerCase(),cfg.address.toLowerCase());
  assert.equal(tx.execution_mode,'NORMAL');assert.equal(tx.leader_only,false);
  assert.equal(BigInt(tx.fees.userValue),0n);
  const call=abi.calldata.decode(Uint8Array.from(tx.data.calldata.raw));
  assert(call instanceof Map);
  assert.equal(call.get(''),e.method);
  const args=sort(call.get('args'));
  if(i===0){args[0]=args[0].toLowerCase();args[1]=canonical(JSON.parse(args[1]));e.args[1]=canonical(JSON.parse(e.args[1]));}
  assert.equal(canonical(args),canonical(e.args));
  const leaders=tx.consensus_data.leader_receipt.filter(r=>r.mode==='leader'&&(!tx.last_leader||r.node_config.address.toLowerCase()===tx.last_leader.toLowerCase()));
  assert.equal(leaders.length,1);assert.equal(leaders[0].execution_result,'SUCCESS');
  assert.equal(leaders[0].result.status,'return');
  const returned=abi.calldata.decode(Uint8Array.from(leaders[0].result.payload.raw));assert.equal(returned,e.id);
  transactions.push({...step,sender:e.sender,returned_id:returned,status:tx.statusName,execution:'SUCCESS',fees:tx.fees});
  console.log(e.method+': finalized input, sender, destination and returned ID verified');
}
const failures=[];
for(const entry of manifest.failed_attempts){
  await pause();const tx=await client.getTransaction({hash:entry.hash});
  assert.equal(tx.statusName,'FINALIZED');assert.notEqual(tx.txExecutionResultName,'FINISHED_WITH_RETURN');
  assert.equal(tx.to_address.toLowerCase(),cfg.address.toLowerCase());assert.equal(BigInt(tx.fees.userValue),0n);
  failures.push({...entry,sender:tx.from_address,execution:tx.txExecutionResultName,fees:tx.fees});
}
await pause();const agreements=JSON.parse(await client.readContract({address:cfg.address,functionName:'list_agreements',args:[0n,50n],transactionHashVariant:TransactionHashVariant.LATEST_FINAL}));
await pause();const cases=JSON.parse(await client.readContract({address:cfg.address,functionName:'list_cases',args:[0n,50n],transactionHashVariant:TransactionHashVariant.LATEST_FINAL}));
assert(agreements.includes(agreement.id)&&cases.includes(record.id));
const proof={checked_at:new Date().toISOString(),synthetic:true,...cfg,agreement,case:record,receipt,transactions,failed_attempts:failures,
  limitations:'Public synthetic scope-admission demo, not organic adoption, merits, legal validity, external factual verification or payment. Simulation output is not used as chain evidence.'};
await writeFile(new URL('../deployments/live-proof.json',import.meta.url),JSON.stringify(proof,(_,v)=>typeof v==='bigint'?v.toString():v,2)+'\n');
console.log('Complete bilateral workflow and all commitments verified.');
