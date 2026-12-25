import {service} from '../server/wechat.mjs'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const dir=await mkdtemp(join(tmpdir(),'yj-packet-'))
let buffer=''
for await(const chunk of process.stdin)buffer+=chunk
const article=JSON.parse(buffer)
const seen=[]
const wx=service({appid:'unit',secret:'unit',dir,transport:async(url,params)=>{
  const endpoint=new URL(url).pathname.split('/cgi-bin/')[1]
  seen.push(endpoint)
  switch(endpoint){
    case 'stable_token':return Response.json({access_token:'fake'})
    case 'media/uploadimg':return Response.json({url:'https://mmbiz.qpic.cn/uploaded.jpg'})
    case 'material/add_material':return Response.json({media_id:'cover'})
    case 'draft/add':{
      const post=JSON.parse(params.body).articles[0]
      assert.ok(post.content.includes('https://mmbiz.qpic.cn/uploaded.jpg'))
      assert.ok(!post.content.includes('yj:'))
      assert.equal(post.thumb_media_id,'cover')
      assert.equal(post.author,article.author || undefined)
      return Response.json({media_id:'received'})
    }
    default: throw Error(endpoint)
  }
}})
try{
  const result=await wx.save(article)
  assert.equal(result.media_id,'received')
  assert.deepEqual(seen,['stable_token',...Array(article.images.length).fill('media/uploadimg'),'material/add_material','draft/add'])
  console.log('PASS editor payload -> server -> simulated draft/add')
}finally{await rm(dir,{recursive:true,force:true})}
