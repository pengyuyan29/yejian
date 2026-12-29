import assert from 'node:assert/strict'

export async function checkLimitWarnings(client, id) {
  async function call(name, args, expected) {
    const response = await client.callTool({ name, arguments: { article_id: id, ...args } })
    assert.ok(!response.isError, response.content[0].text)
    const value = JSON.parse(response.content[0].text)
    assert.equal(value.draftReview.overLimit, Boolean(expected))
    if (expected) {
      assert.equal(Object.keys(value)[0], 'warning')
      assert.match(value.warning, /超限提醒.*编辑已保存/)
      assert.match(value.warning, expected)
      assert.equal(response.content[1].text, value.warning)
    } else {
      assert.equal(response.content.length, 1)
      assert.equal(value.warning, undefined)
    }
    return value
  }
  await call('update_article_meta', { title: '稿'.repeat(64) })
  const update = text => ({ block_index: 3, patch: { text } })
  const near = await call('update_block', update('文'.repeat(17500)))
  assert.ok(near.draftReview.estimatedChars >= 18000)
  const exact = '文'.repeat(17500 + 20000 - near.draftReview.estimatedChars)
  const boundary = await call('update_block', update(exact))
  assert.equal(boundary.draftReview.estimatedChars, 20000)
  const over = await call('update_block', update(exact + '📖'), /正文.*20001\/20000.*超出约 1 字符/)
  assert.equal(over.draftReview.estimatedChars, 20001)
  const read = await client.callTool({ name: 'get_article', arguments: { article_id: id } })
  assert.equal(read.content.length, 1)
  assert.equal(JSON.parse(read.content[0].text).blocks[3].text, exact + '📖')
  await call('update_block', update('已精简'))
  await call('update_article_meta', { title: '稿'.repeat(65) }, /65\/64.*缩短 1 字/)
  await call('update_article_meta', { title: '正常标题' })

  const images = Array.from({ length: 41 }, (_, i) => ({
    kind: 'image', image_path: 'art/sample-' + i + '.png',
  }))
  const result = await client.callTool({
    name: 'create_article', arguments: { title: '图集', blocks: images, set_active: false },
  })
  const photoDoc = JSON.parse(result.content[0].text)
  assert.match(result.content[1].text, /41\/40 张/)
  const removed = await client.callTool({
    name: 'delete_block', arguments: { article_id: photoDoc.id, block_index: 0 },
  })
  const after = JSON.parse(removed.content[0].text)
  assert.equal(after.draftReview.estimatedImages, 40)
  assert.doesNotMatch(after.warning || '', /图片和插画/)
  await client.callTool({ name: 'delete_article', arguments: { article_id: photoDoc.id } })
}
