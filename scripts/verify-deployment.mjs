// Read only: no account, key, signing provider or transaction submission.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createClient} from 'genlayer-js';
import {studionet} from 'genlayer-js/chains';
import {TransactionHashVariant} from 'genlayer-js/types';
const config=JSON.parse(await readFile(new URL('../deployments/studionet.json',import.meta.url)));
const client=createClient({chain:studionet});
assert.equal(config.chain_id,studionet.id);
const tx=await client.waitForTransactionReceipt({hash:config.deploy_transaction,waitUntil:'finalized',fullTransaction:true,retries:4,interval:5000});
assert.equal(tx.statusName,'FINALIZED');
assert.equal(tx.lifecycle.state,'finalized');
assert.equal(tx.lifecycle.outcome,'accepted');
assert.equal(tx.txExecutionResultName,'FINISHED_WITH_RETURN');
const normalize=s=>s.replace(/\r\n/g,'\n').trimEnd();
const submitted=normalize(await readFile(new URL('../contracts/dispute_scope_receipt.py',import.meta.url),'utf8'));
const deployed=normalize(await client.getContractCode(config.address));
assert.equal(submitted,deployed,'Deployed source must match complete submitted source.');
const version=await client.readContract({address:config.address,functionName:'get_version',args:[],transactionHashVariant:TransactionHashVariant.LATEST_FINAL});
assert.equal(version,config.version);
const proof={checked_at:new Date().toISOString(),...config,status:'FINALIZED',execution:'SUCCESS',source_matched:true,
  source_normalization:'CRLF to LF, trimEnd',source_sha256:createHash('sha256').update(deployed).digest('hex'),source_characters:deployed.length};
await writeFile(new URL('../deployments/source-verification.json',import.meta.url),JSON.stringify(proof,null,2)+'\n');
console.log(JSON.stringify(proof,null,2));
