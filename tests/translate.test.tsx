import { expect, test } from 'claude-code/testing'

const PLUGIN = 'quick-translate'
const ROW = 'msg-1'
const USAGE = {
  input_tokens: 10,
  output_tokens: 10,
  cache_creation_input_tokens: 0,
  cache_read_input_tokens: 0,
}

const MESSAGE = {
  plugin: PLUGIN,
  surface: 'desktop',
  component: 'AssistantMessage',
  requestId: ROW,
  props: { text: 'The build passed.', isFirstOfReply: true },
} as const

const MENU = {
  plugin: PLUGIN,
  surface: 'desktop',
  component: 'ContextMenu',
} as const

const ON_ROW = {
  ...MENU,
  props: { row: { component: 'AssistantMessage', requestId: ROW } },
} as const

/** 구글 번역의 답: 문장마다 [옮긴 글, 원문]. */
const google = (...sentences: string[]) => ({
  value: {
    status: 200,
    ok: true,
    headers: {},
    text: JSON.stringify([sentences.map(one => [one, 'source']), null, 'en']),
  },
})

test('a right-click on a reply translates it with Google under the reply, with no model call', async ($, on) => {
  const sent: { url: string; method?: string; body: string }[] = []
  let modelCalls = 0
  on('http.fetch', (_, e) => {
    sent.push({ url: e.url, method: e.init?.method, body: String(e.init?.body) })

    return google('빌드가 통과했습니다.')
  })
  on('model.complete', () => {
    modelCalls += 1

    return { value: { isAnswered: true, text: 'unused', usage: USAGE } }
  })

  // 행을 한 번 그려야 mod가 그 본문을 안다.
  const before = await $.ui.mount(MESSAGE)
  expect(await before.find({ type: 'Markdown', text: /빌드/ })).toBeUndefined()
  await before.unmount()

  const menu = await $.ui.mount(ON_ROW)
  await menu.press({ key: 'message' })
  await menu.unmount()

  expect(sent).toHaveLength(1)
  expect(sent[0]?.method).toBe('POST')
  // 원문은 본문에만 실린다: 주소에는 언어 코드뿐이다.
  expect(sent[0]?.url).toMatch(/[?&]tl=ko$/)
  expect(sent[0]?.url).not.toMatch(/build/i)
  expect(sent[0]?.body).toBe(`q=${encodeURIComponent('The build passed.')}`)
  expect(modelCalls).toBe(0)

  const after = await $.ui.mount(MESSAGE)
  expect(await after.find({ type: 'Markdown', text: /빌드가 통과했습니다/ })).toBeDefined()
  expect(await after.find({ type: 'Text', text: /번역 · Google/ })).toBeDefined()
  await after.unmount()

  // 번역이 있는 행의 메뉴는 숨기기를 내고, 누르면 번역이 내려간다.
  const again = await $.ui.mount(ON_ROW)
  await again.press({ key: 'toggle' })
  await again.unmount()

  const hidden = await $.ui.mount(MESSAGE)
  expect(await hidden.find({ type: 'Markdown', text: /빌드가 통과했습니다/ })).toBeUndefined()
  await hidden.unmount()
  expect(sent).toHaveLength(1)
})

test('a code block never leaves and comes back as written', async ($, on) => {
  const code = '```ts\n// keep this comment\nconst a = 1\n```'
  let body = ''
  on('http.fetch', (_, e) => {
    body = decodeURIComponent(String(e.init?.body))

    return google('다음을 실행하세요:\n\n', '⟦QT0⟧\n\n', '끝.')
  })

  const row = { ...MESSAGE, props: { text: `Run this:\n\n${code}\n\nDone.`, isFirstOfReply: true } } as const
  await (await $.ui.mount(row)).unmount()

  const menu = await $.ui.mount(ON_ROW)
  await menu.press({ key: 'message' })
  await menu.unmount()

  expect(body).toBe('q=Run this:\n\n⟦QT0⟧\n\nDone.')

  const after = await $.ui.mount(row)
  expect((await after.find({ type: 'Markdown' }))?.text).toBe(`다음을 실행하세요:\n\n${code}\n\n끝.`)
  await after.unmount()
})

test('when Google fails the model translates, and the heading says so', async ($, on) => {
  const asked: { model: string; prompt: string }[] = []
  on('http.fetch', () => ({ value: { status: 429, ok: false, headers: {}, text: '' } }))
  on('model.complete', (_, e) => {
    asked.push({ model: e.model, prompt: e.prompt })

    return { value: { isAnswered: true, text: '빌드가 통과했습니다.', usage: USAGE } }
  })

  await (await $.ui.mount(MESSAGE)).unmount()

  const menu = await $.ui.mount(ON_ROW)
  await menu.press({ key: 'message' })
  await menu.unmount()

  expect(asked).toEqual([{ model: 'haiku', prompt: '<text>\nThe build passed.\n</text>' }])

  const after = await $.ui.mount(MESSAGE)
  expect(await after.find({ type: 'Markdown', text: /빌드가 통과했습니다/ })).toBeDefined()
  expect(await after.find({ type: 'Text', text: /haiku \(Google 실패: HTTP 429\)/ })).toBeDefined()
  await after.unmount()
})

test('with the engine set to claude nothing is sent to Google', { options: { engine: 'claude' } }, async ($, on) => {
  let fetches = 0
  on('http.fetch', () => {
    fetches += 1

    return google('unused')
  })
  on('model.complete', () => ({
    value: { isAnswered: true, text: '빌드가 통과했습니다.', usage: USAGE },
  }))

  await (await $.ui.mount(MESSAGE)).unmount()

  const menu = await $.ui.mount(ON_ROW)
  await menu.press({ key: 'message' })
  await menu.unmount()

  expect(fetches).toBe(0)

  const after = await $.ui.mount(MESSAGE)
  expect(await after.find({ type: 'Text', text: /번역 · haiku$/ })).toBeDefined()
  await after.unmount()
})

test('a selection outside a reply is translated into the pane', async ($, on) => {
  const opened: string[] = []
  on('ui.open', (_, e) => {
    opened.push(e.id)

    return { value: { isPlaced: true } }
  })
  on('http.fetch', () => google('테스트 3개 실패'))

  const menu = await $.ui.mount({
    ...MENU,
    props: { selection: { text: '3 tests failed' } },
  })
  expect(await menu.find({ type: 'Button', key: 'message' })).toBeUndefined()
  await menu.press({ key: 'selection' })
  await menu.unmount()

  expect(opened).toEqual([PLUGIN])

  const pane = await $.ui.mount({
    plugin: PLUGIN,
    surface: 'desktop',
    component: 'Pane',
    requestId: PLUGIN,
    props: {
      title: '번역',
      isFocused: false,
      bodyColumns: 40,
      placement: 'dock',
      scroll: { offset: 0, bodyRows: 20 },
      view: {},
    },
  })
  expect(await pane.find({ type: 'Markdown', text: /테스트 3개 실패/ })).toBeDefined()
  await pane.unmount()
})

test('when both fail the reason shows where the translation would be', async ($, on) => {
  on('http.fetch', () => ({ value: { status: 503, ok: false, headers: {}, text: '' } }))
  on('model.complete', () => ({
    value: { isAnswered: false, reason: 'api-error', status: 529, error: 'overloaded', usage: USAGE },
  }))

  await (await $.ui.mount(MESSAGE)).unmount()

  const menu = await $.ui.mount(ON_ROW)
  await menu.press({ key: 'message' })
  await menu.unmount()

  const after = await $.ui.mount(MESSAGE)
  expect(await after.find({ type: 'Text', text: /번역 실패: API 오류/ })).toBeDefined()
  await after.unmount()
})

test('a menu on anything else gets no row', async $ => {
  const menu = await $.ui.mount({
    ...MENU,
    props: { row: { component: 'ToolUse', requestId: 'toolu_1' } },
  })

  expect(await menu.find({ type: 'Button' })).toBeUndefined()
  await menu.unmount()
})

test('/translate prints the translation for the person alone', async ($, on) => {
  on('command.register', () => ({ value: { command: 'translate' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('http.fetch', () => google('완료.'))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  // 테스트의 `$`는 엔진 자신의 것이라, 엔진이 채우는 값도 직접 적는다.
  const ran = await $.command.run({
    command: 'translate',
    args: 'Done.',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })

  expect(ran.text).toBe('완료.')
  expect(ran.isTextDisplayOnly).toBe(true)
})

const LONG = 'The refactor touched three modules and every unit test still passes.'
const FOREIGN = {
  ...MESSAGE,
  props: { text: LONG, isFirstOfReply: true },
} as const

test('resting the pointer on a foreign reply for the delay translates it', async ($, on) => {
  let fetches = 0
  on('http.fetch', () => {
    fetches += 1

    return google('리팩터링은 모듈 세 개를 건드렸고 단위 테스트는 모두 통과합니다.')
  })

  const row = await $.ui.mount(FOREIGN)
  // 가려져 있는 동안은 감지기가 배치되지 않는다.
  await row.resize({ columns: 0, rows: 0 })
  await row.advance(5000)
  expect(fetches).toBe(0)

  // 잠깐 스쳤다 나가면 번역하지 않는다.
  await row.resize({ columns: 6, rows: 1 })
  await row.advance(1000)
  await row.resize({ columns: 0, rows: 0 })
  await row.advance(5000)
  expect(fetches).toBe(0)

  // 호버로 드러난 채 2초가 지나면 번역한다.
  await row.resize({ columns: 6, rows: 1 })
  await row.advance(1800)
  expect(fetches).toBe(0)
  await row.advance(400)
  expect(fetches).toBe(1)
  await row.unmount()

  const after = await $.ui.mount(FOREIGN)
  expect(await after.find({ type: 'Markdown', text: /리팩터링/ })).toBeDefined()
  expect(await after.find({ type: 'Text', text: /번역 · Google · 호버 자동/ })).toBeDefined()
  // 번역이 붙은 행에는 감지기를 더 두지 않는다.
  expect(await after.find({ type: 'Client' })).toBeUndefined()
  await after.unmount()
})

test('a reply already mostly in the wanted language gets no hover watch', async $ => {
  const korean = {
    ...MESSAGE,
    props: {
      text: '리팩터링은 `parseArgs`를 포함한 모듈 세 개를 건드렸고 단위 테스트는 모두 통과합니다. See README.',
      isFirstOfReply: true,
    },
  } as const
  const row = await $.ui.mount(korean)

  expect(await row.find({ type: 'Client' })).toBeUndefined()
  await row.unmount()

  // 판단하기엔 너무 짧은 글도 마찬가지다.
  const short = await $.ui.mount(MESSAGE)
  expect(await short.find({ type: 'Client' })).toBeUndefined()
  await short.unmount()
})

test('with the delay set to 0 nothing watches the pointer', { options: { hoverSeconds: 0 } }, async $ => {
  const row = await $.ui.mount(FOREIGN)

  expect(await row.find({ type: 'Client' })).toBeUndefined()
  await row.unmount()
})

test('the threshold decides which replies count as foreign', { options: { hoverBelowPercent: 90 } }, async $ => {
  // 한글이 절반쯤인 글: 기준이 30%면 그냥 두지만 90%면 번역 대상이다.
  const mixed = {
    ...MESSAGE,
    props: { text: '테스트는 모두 통과했습니다 and the refactor touched three modules', isFirstOfReply: true },
  } as const
  const row = await $.ui.mount(mixed)

  expect(await row.find({ type: 'Client' })).toBeDefined()
  await row.unmount()
})

test('the hover watch draws on both surfaces that have a Client', async $ => {
  for (const surface of ['terminal', 'desktop'] as const) {
    const row = await $.ui.mount({ ...FOREIGN, surface })

    expect(await row.find({ type: 'Client' })).toBeDefined()
    await row.unmount()
  }

  // `Client`가 없는 화면에서는 엔진이 그린 그대로 둔다.
  for (const surface of ['vscode', 'mobile'] as const) {
    const row = await $.ui.mount({ ...FOREIGN, surface })

    expect(await row.find({ type: 'Client' })).toBeUndefined()
    await row.unmount()
  }
})
