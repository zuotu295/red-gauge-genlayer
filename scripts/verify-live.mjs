import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {reader as client, leaderReceipt as leader} from "./network.mjs"

const evidence=JSON.parse(readFileSync(process.env.STUDIO_EVIDENCE_PATH ?? 'evidence/studionet-v2.json','utf8'))
assert.equal(Number(await client.getChainId()),61999)
const source=readFileSync(evidence.sourceFile)
assert.equal(createHash('sha256').update(source).digest('hex'),evidence.sourceSha256)
assert.deepEqual(Buffer.from(await client.getContractCode(evidence.address)),source)
for(const [label,step] of Object.entries(evidence.steps)){
  assert.equal(step.verified, true, label)
  const receipt=await client.getTransaction({hash:step.hash})
  assert.equal(receipt.statusName,'FINALIZED',label)
  assert.equal(receipt.result_name,'MAJORITY_AGREE',label)
  assert.equal(receipt.from_address.toLowerCase(),step.sender,label)
  if(label!=="deployment") assert.equal(receipt.to_address.toLowerCase(),evidence.address.toLowerCase(),label)
  assert.equal(leader(receipt)?.execution_result,step.execution,label)
  if(step.expectedError) assert.ok(JSON.stringify(leader(receipt).result).includes(step.expectedError),label)
  if(label==='deployment') assert.equal(receipt.data.contract_address.toLowerCase(),evidence.address.toLowerCase())
  console.log(label,receipt.statusName,step.execution,step.hash)
}
assert.ok(evidence.finalReadbacks?.length, "Missing finalized business state")
for(const {method,args,snapshot} of evidence.finalReadbacks){
  const result=await client.readContract({
    address:evidence.address,functionName:method,args,transactionHashVariant:'latest-final',
  })
  assert.deepEqual(JSON.parse(result),snapshot)
  console.log(method, args, "latest-final readback matched")
}

const [dispatched, held] = evidence.finalReadbacks.map(row => row.snapshot)
assert.equal(dispatched.state, 'DISPATCHED')
assert.deepEqual(dispatched.exceeded, [])
assert.equal(held.state, 'HELD')
assert.deepEqual(held.exceeded, ['depth'])
assert.deepEqual(evidence.steps['wrong-dispatcher'].readback, evidence.steps['counter-ready-lodge'].readback)
assert.deepEqual(evidence.steps['counter-ready-rejected-dispatch'].readback, dispatched)
assert.deepEqual(evidence.steps['thick-envelope-rejected-dispatch'].readback, held)
