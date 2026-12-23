import test from 'node:test';
import assert from 'node:assert/strict';
import { healthy } from './check-health.mjs';
const good={success:true,statusCode:200,data:{status:'ok',services:{database:'healthy'}}};
test('acepta solamente el estado saludable real del backend',()=>{
  assert.equal(healthy(good),true);
  assert.equal(healthy({...good,data:{status:'degraded',services:{database:'unhealthy'}}}),false);
});
test('no confunde HTTP 200, respuesta falsa, error o datos incompletos con salud',()=>{
  for(const v of [null,{}, {status:'ok'}, {...good,success:false}, {...good,statusCode:500},{...good,data:{status:'ok'}},{...good,data:{status:'ok',services:{database:'unhealthy'}}}])assert.equal(healthy(v),false);
});
