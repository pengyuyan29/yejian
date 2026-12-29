import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createApp,startMode} from '../server/main.mjs'

test('未配置密钥时只能读取健康状态，部分配置不启动',async t=>{
  assert.throws(()=>startMode({WX_APP_ID:'wx1234567890abcdef'}))
  const app=startMode({})
  await new Promise(ok=>app.listen(0,'127.0.0.1',ok))
  t.after(()=>app.close())
  const host='http://127.0.0.1:'+app.address().port
  assert.equal((await (await fetch(host+'/healthz')).json()).configured,false)
  assert.equal((await fetch(host+'/v1/check')).status,503)
  assert.equal((await fetch(host+'/v1/drafts',{method:'POST'})).status,503)
})
const sample={title:'海岸',html:'<section><img src="yj:0"><img src="yj:0"></section>',images:['/9j/2Q=='],cover:0}
async function setup(t,custom={}){
  const dir=await mkdtemp(join(tmpdir(),'yejian-test-'))
  const config={WX_APP_ID:'wx1234567890abcdef',WX_APP_SECRET:'s'.repeat(32),YEJIAN_KEY:'k'.repeat(40),DATA_DIR:dir}
  const seen=[]
  const app=createApp(config,async(url,params)=>{
    const path=new URL(url).pathname.split('/cgi-bin/')[1]
    seen.push({path,url,params})
    const data={
      'stable_token':{access_token:'token',expires_in:7200},
      'draft/count':{total_count:7},
      'material/add_material':{media_id:'cover'},
      'media/uploadimg':{url:'https://mmbiz.qpic.cn/pic'},
      'draft/add':{media_id:'draft'}
    }
    const result=custom[path]?await custom[path](params):data[path]
    return Response.json(result)
  })
  await new Promise(ok=>app.listen(0,'127.0.0.1',ok))
  t.after(async()=>{app.close();await rm(dir,{recursive:true,force:true})})
  async function call(article,key=config.YEJIAN_KEY){
    const r=await fetch('http://127.0.0.1:'+app.address().port+(article?'/v1/drafts':'/v1/check'),{
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      method:article?'POST':'GET',body:article?JSON.stringify(article):undefined
    })
    return {status:r.status,...await r.json()}
  }
  return {call,seen}
}
test('未授权请求不触发任何微信接口',async t=>{
  const {call,seen}=await setup(t)
  assert.equal((await call(sample,'bad')).status,401)
  assert.equal(seen.length,0)
})
test('凭据缓存、正文去重、封面素材及防止重复新建',async t=>{
  const {call,seen}=await setup(t)
  assert.equal((await call()).count,7)
  assert.equal((await call(sample)).media_id,'draft')
  assert.equal((await call(sample)).reused,true)
  assert.deepEqual(seen.map(x=>x.path),['stable_token','draft/count','media/uploadimg','material/add_material','draft/add'])
  assert.equal(seen[2].params.body.get('media').type,'image/jpeg')
  assert.equal(new URL(seen[3].url).searchParams.get('type'),'image')
  assert.equal(JSON.parse(seen[4].params.body).articles[0].thumb_media_id,'cover')
})
test('无封面、超长标题和无效图片引用在本地拦截',async t=>{
  const {call,seen}=await setup(t)
  for(const obj of [{cover:-1},{html:'文'.repeat(20001)},{title:'a'.repeat(65)},{html:'<img src="yj:7">'},{html:'<script></script>'}]){
    assert.equal((await call({...sample,...obj})).status,400)
  }
  assert.equal(seen.length,0)
})
test('白名单错误不泄露密钥',async t=>{
  const {call}=await setup(t,{stable_token:()=>({errcode:40164,errmsg:'s'.repeat(32)})})
  const res=await call()
  assert.equal(res.wxCode,40164);assert.match(res.error,/白名单/);assert.ok(!res.error.includes('ssss'))
})
test('禁止新增草稿有独立权限提示，允许修复后重试',async t=>{
  let first=true
  const {call}=await setup(t,{'draft/add':()=>{if(first){first=false;return {errcode:48001}}return {media_id:'second'}}})
  assert.equal((await call(sample)).wxCode,48001)
  assert.equal((await call(sample)).media_id,'second')
})
test('新增草稿连接中断时拒绝自动重发',async t=>{
  const {call,seen}=await setup(t,{'draft/add':()=>{throw Error('timeout')}})
  assert.equal((await call(sample)).status,502)
  assert.equal((await call(sample)).status,409)
  assert.equal(seen.filter(x=>x.path==='draft/add').length,1)
})
test('纯文字正文只上传封面',async t=>{
  const {call,seen}=await setup(t)
  assert.equal((await call({...sample,html:'<section>文字</section>'})).media_id,'draft')
  assert.ok(!seen.some(x=>x.path==='media/uploadimg'))
})
test('微信明确返回凭据过期后重新获取',async t=>{
  let first=true
  const {call,seen}=await setup(t,{'draft/count':()=>{if(first){first=false;return {errcode:42001}}return {total_count:0}}})
  assert.equal((await call()).count,0)
  assert.equal(seen.filter(x=>x.path==='stable_token').length,2)
})
