import { expect, mock, test } from 'claude-code/testing'
import type { Engine, MountTarget } from 'claude-code/testing'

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

const LONG = 'The refactor touched three modules and every unit test still passes.'
const FOREIGN = {
  ...MESSAGE,
  props: { text: LONG, isFirstOfReply: true },
} as const

// 줄을 차지하지 않는 툴팁으로 보여 주는 설정. 기본은 메시지 아래 상자다.
const OVERLAY = { options: { tipStyle: 'overlay' } } as const

const BESIDE = {
  plugin: PLUGIN,
  surface: 'desktop',
  component: 'BesidePrompt',
  requestId: 'beside',
  props: { maxColumns: 20, floatRows: 30, floatColumns: 80, isWorking: false, view: {} },
} as const

/** 프롬프트 옆 칸에 지금 떠 있는 툴팁 카드의 글들. 떠 있지 않으면 `undefined`. */
const tooltip = async ($: Engine, text: RegExp | string) => {
  const beside = await $.ui.mount(BESIDE)
  const hasCard = (await beside.find({ type: 'Client', key: 'tip' })) !== undefined
  const found = hasCard ? await beside.find({ type: 'Text', text, in: 'tip' }) : undefined
  await beside.unmount()

  return found
}

/** 메시지에 커서를 올려 `ms`만큼 둔다: 감지기가 드러나 배치된 상태. */
const rest = async ($: Engine, message: MountTarget<'desktop', 'AssistantMessage'>, ms: number) => {
  const row = await $.ui.mount(message)
  await row.resize({ columns: 2, rows: 1 })
  await row.advance(ms)

  return row
}

/** 구글 번역의 답: 문장마다 [옮긴 글, 원문]. */
const google = (...sentences: string[]) => ({
  value: {
    status: 200,
    ok: true,
    headers: {},
    text: JSON.stringify([sentences.map(one => [one, 'source']), null, 'en']),
  },
})

const PANE_PROPS = {
  title: '번역',
  isFocused: false,
  bodyColumns: 40,
  placement: 'dock',
  scroll: { offset: 0, bodyRows: 20 },
  view: {},
} as const

test('resting on a foreign reply translates it with Google in a POST body, with no model call', async ($, on) => {
  // 훅은 시각을 `$.clock`에서 읽는다.
  mock.clock(on)
  const sent: { url: string; method?: string; body: string }[] = []
  let modelCalls = 0
  on('http.fetch', (_, e) => {
    sent.push({ url: e.url, method: e.init?.method, body: String(e.init?.body) })

    return google('리팩터링은 모듈 세 개를 건드렸고 단위 테스트는 모두 통과합니다.')
  })
  on('model.complete', () => {
    modelCalls += 1

    return { value: { isAnswered: true, text: 'unused', usage: USAGE } }
  })

  const row = await rest($, FOREIGN, 1100)

  expect(sent).toHaveLength(1)
  expect(sent[0]?.method).toBe('POST')
  // 원문은 본문에만 실린다: 주소에는 언어 코드뿐이다.
  expect(sent[0]?.url).toMatch(/[?&]tl=ko$/)
  expect(sent[0]?.url).not.toMatch(/refactor/i)
  expect(sent[0]?.body).toBe(`q=${encodeURIComponent(LONG)}`)
  expect(modelCalls).toBe(0)
  expect(await row.find({ type: 'Markdown', text: /리팩터링은 모듈/ })).toBeDefined()
  expect(await row.find({ type: 'Text', text: /번역 · Google · 호버/ })).toBeDefined()
  await row.unmount()
})

test('a code block never leaves and comes back as written', async ($, on) => {
  // 훅은 시각을 `$.clock`에서 읽는다.
  mock.clock(on)
  const code = '```ts\n// keep this comment\nconst a = 1\n```'
  let body = ''
  on('http.fetch', (_, e) => {
    body = decodeURIComponent(String(e.init?.body))

    return google('서버를 띄우기 전에 다음을 실행하세요:\n\n', '⟦QT0⟧\n\n', '끝.')
  })

  const text = `Run this before you start the server:\n\n${code}\n\nDone.`
  const row = await rest($, { ...MESSAGE, props: { text, isFirstOfReply: true } }, 1100)

  expect(body).toBe('q=Run this before you start the server:\n\n⟦QT0⟧\n\nDone.')
  expect((await row.find({ type: 'Markdown' }))?.text).toBe(`서버를 띄우기 전에 다음을 실행하세요:\n\n${code}\n\n끝.`)
  await row.unmount()
})

test('when Google fails the model translates, and the heading says so', async ($, on) => {
  // 훅은 시각을 `$.clock`에서 읽는다.
  mock.clock(on)
  const asked: { model: string; prompt: string }[] = []
  on('http.fetch', () => ({ value: { status: 429, ok: false, headers: {}, text: '' } }))
  on('model.complete', (_, e) => {
    asked.push({ model: e.model, prompt: e.prompt })

    return { value: { isAnswered: true, text: '리팩터링은 모듈 세 개를 건드렸습니다.', usage: USAGE } }
  })

  const row = await rest($, FOREIGN, 1100)

  expect(asked).toEqual([{ model: 'haiku', prompt: `<text>\n${LONG}\n</text>` }])
  expect(await row.find({ type: 'Markdown', text: /리팩터링은 모듈/ })).toBeDefined()
  expect(await row.find({ type: 'Text', text: /haiku \(Google 실패: HTTP 429\)/ })).toBeDefined()
  await row.unmount()
})

test('with the engine set to claude nothing is sent to Google', { options: { engine: 'claude' } }, async ($, on) => {
  // 훅은 시각을 `$.clock`에서 읽는다.
  mock.clock(on)
  let fetches = 0
  on('http.fetch', () => {
    fetches += 1

    return google('unused')
  })
  on('model.complete', () => ({
    value: { isAnswered: true, text: '리팩터링은 모듈 세 개를 건드렸습니다.', usage: USAGE },
  }))

  const row = await rest($, FOREIGN, 1100)

  expect(fetches).toBe(0)
  expect(await row.find({ type: 'Text', text: /번역 · haiku · 호버$/ })).toBeDefined()
  await row.unmount()
})

test('when both fail the reason shows where the translation would be', async ($, on) => {
  // 훅은 시각을 `$.clock`에서 읽는다.
  mock.clock(on)
  on('http.fetch', () => ({ value: { status: 503, ok: false, headers: {}, text: '' } }))
  on('model.complete', () => ({
    value: { isAnswered: false, reason: 'api-error', status: 529, error: 'overloaded', usage: USAGE },
  }))

  const row = await rest($, FOREIGN, 1100)

  expect(await row.find({ type: 'Text', text: /번역 실패: API 오류/ })).toBeDefined()
  await row.unmount()
})

test('a failed translation is tried again on the next hover', async ($, on) => {
  const clock = mock.clock(on)
  let isDown = true
  on('http.fetch', () =>
    isDown
      ? { value: { status: 503, ok: false, headers: {}, text: '' } }
      : google('리팩터링은 모듈 세 개를 건드렸고 단위 테스트는 모두 통과합니다.'),
  )
  on('model.complete', () => ({
    value: { isAnswered: false, reason: 'api-error', status: 529, error: 'overloaded', usage: USAGE },
  }))

  const row = await rest($, FOREIGN, 1100)
  expect(await row.find({ type: 'Text', text: /번역 실패/ })).toBeDefined()

  // 커서가 떠났다가 다시 머문다.
  isDown = false
  await row.resize({ columns: 0, rows: 0 })
  await row.advance(200)
  await clock.advance(400)
  await row.resize({ columns: 2, rows: 1 })
  await row.advance(1100)

  expect(await row.find({ type: 'Markdown', text: /리팩터링은 모듈/ })).toBeDefined()
  await row.unmount()
})

test('the box has a settings button that opens a pane whose picks are saved', async ($, on) => {
  // 훅은 시각을 `$.clock`에서 읽는다.
  mock.clock(on)
  const opened: string[] = []
  const saved: { key: string; value: unknown }[] = []
  on('ui.open', (_, e) => {
    opened.push(e.id)

    return { value: { isPlaced: true } }
  })
  on('config.set', (_, e) => {
    saved.push({ key: e.key, value: e.value })

    return { value: e.value }
  })
  on('http.fetch', () => google('리팩터링은 모듈 세 개를 건드렸고 단위 테스트는 모두 통과합니다.'))

  const row = await rest($, FOREIGN, 1100)
  await row.press({ key: 'settings' })
  await row.unmount()
  expect(opened).toEqual(['quick-translate-settings'])

  const pane = await $.ui.mount({
    plugin: PLUGIN,
    surface: 'desktop',
    component: 'Pane',
    requestId: 'quick-translate-settings',
    props: { ...PANE_PROPS, title: '번역 설정' },
  })
  // 지금 값이 골라져 있다.
  expect((await pane.find({ type: 'Select', key: 'hoverSeconds' }))?.props).toMatchObject({ value: '1' })
  expect((await pane.find({ type: 'Select', key: 'tipStyle' }))?.props).toMatchObject({ value: 'box' })

  await pane.select({ key: 'hoverSeconds', value: '2' })
  await pane.select({ key: 'tipStyle', value: 'overlay' })
  await pane.input({ key: 'language', text: ' ja ' })
  await pane.unmount()

  expect(saved).toEqual([
    { key: 'quick-translate.hoverSeconds', value: 2 },
    { key: 'quick-translate.tipStyle', value: 'overlay' },
    { key: 'quick-translate.language', value: 'ja' },
  ])
})

test('/translate-settings opens the settings pane', async ($, on) => {
  // 훅은 시각을 `$.clock`에서 읽는다.
  mock.clock(on)
  const opened: string[] = []
  on('ui.open', (_, e) => {
    opened.push(e.id)

    return { value: { isPlaced: true } }
  })
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ran = await $.command.run({
    command: 'translate-settings',
    args: '',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })

  expect(ran.isTextDisplayOnly).toBe(true)
  expect(opened).toEqual(['quick-translate-settings'])
})

test('/translate prints the translation for the person alone', async ($, on) => {
  // 훅은 시각을 `$.clock`에서 읽는다.
  mock.clock(on)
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


test('resting on a foreign reply starts translating early and shows the tooltip at the delay', OVERLAY, async ($, on) => {
  const clock = mock.clock(on)
  let fetches = 0
  on('http.fetch', () => {
    fetches += 1

    return google('리팩터링은 모듈 세 개를 건드렸고 단위 테스트는 모두 통과합니다.')
  })
  const text = /리팩터링은 모듈/

  const row = await $.ui.mount(FOREIGN)
  // 감지기는 크기가 고정이다: 내용에 따라 크기가 바뀌면 렌더 루프로 잡힌다.
  expect((await row.find({ type: 'Client' }))?.props).toMatchObject({ width: 2, height: '100%' })
  // 가려져 있는 동안은 감지기가 배치되지 않는다.
  await row.resize({ columns: 0, rows: 0 })
  await row.advance(5000)
  expect(fetches).toBe(0)

  // 잠깐 스쳤다 나가면 번역하지 않는다.
  await row.resize({ columns: 2, rows: 1 })
  await row.advance(300)
  await row.resize({ columns: 0, rows: 0 })
  await row.advance(1000)
  expect(fetches).toBe(0)

  // 기본값: 1초에 뜨고, 그 0.5초 전에 번역을 시작한다. 시작한 번역은 아직
  // 보이지 않는다.
  await row.resize({ columns: 2, rows: 1 })
  await row.advance(400)
  expect(fetches).toBe(0)
  await row.advance(200)
  expect(fetches).toBe(1)
  expect(await tooltip($, text)).toBeUndefined()

  // 1초가 되면 미리 받아 둔 번역이 바로 뜬다.
  await row.advance(500)
  expect(await tooltip($, text)).toBeDefined()
  expect(await tooltip($, /번역 · Google · 호버/)).toBeDefined()

  // 커서가 떠나면 접히고, 다시 올리면 1초 뒤에 번역 없이 다시 뜬다. 카드가
  // 뜨자마자 떠난 것은 카드가 덮은 것으로 보므로, 잠시 읽은 뒤에 떠난다.
  await clock.advance(1000)
  await row.resize({ columns: 0, rows: 0 })
  await row.advance(200)
  // 메시지와 툴팁 사이를 지나는 잠깐은 기다렸다 접는다.
  expect(await tooltip($, text)).toBeDefined()
  await clock.advance(400)
  expect(await tooltip($, text)).toBeUndefined()
  await row.resize({ columns: 2, rows: 1 })
  await row.advance(700)
  expect(await tooltip($, text)).toBeUndefined()
  await row.advance(400)
  expect(await tooltip($, text)).toBeDefined()
  expect(fetches).toBe(1)
  await row.unmount()
})

test('the tooltip stays while the pointer is on it, and a click opens the pane', OVERLAY, async ($, on) => {
  const clock = mock.clock(on)
  const opened: string[] = []
  on('ui.open', (_, e) => {
    opened.push(e.id)

    return { value: { isPlaced: true } }
  })
  on('http.fetch', () => google('리팩터링은 모듈 세 개를 건드렸고 단위 테스트는 모두 통과합니다.'))

  const row = await rest($, FOREIGN, 1100)
  const beside = await $.ui.mount(BESIDE)
  expect(await beside.find({ type: 'Text', text: /리팩터링은 모듈/, in: 'tip' })).toBeDefined()

  // 카드가 메시지를 덮어 커서가 카드로 넘어가도 접히지 않는다.
  await beside.pointer({ type: 'enter', x: 3, y: 1, in: 'tip' })
  await row.resize({ columns: 0, rows: 0 })
  await row.advance(200)
  await clock.advance(1000)
  expect(await beside.find({ type: 'Text', text: /리팩터링은 모듈/, in: 'tip' })).toBeDefined()

  // 제목 줄(카드의 첫 줄)을 누르면 설정을, 본문을 누르면 전체 번역을 연다.
  await beside.pointer({ type: 'up', x: 3, y: 0, button: 'left', in: 'tip' })
  expect(opened).toEqual(['quick-translate-settings'])
  // 본문을 드래그하면(누른 곳과 뗀 곳이 다르면) 아무것도 열지 않는다.
  await beside.pointer({ type: 'down', x: 3, y: 1, button: 'left', in: 'tip' })
  await beside.pointer({ type: 'up', x: 20, y: 2, button: 'left', in: 'tip' })
  expect(opened).toEqual(['quick-translate-settings'])
  await beside.pointer({ type: 'down', x: 3, y: 1, button: 'left', in: 'tip' })
  await beside.pointer({ type: 'up', x: 3, y: 1, button: 'left', in: 'tip' })
  expect(opened).toEqual(['quick-translate-settings', PLUGIN])
  await beside.unmount()
  await row.unmount()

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
  expect(await pane.find({ type: 'Markdown', text: /리팩터링은 모듈/ })).toBeDefined()
  await pane.unmount()
})

test('a translation that fits the reply is drawn over the reply itself', OVERLAY, async ($, on) => {
  // 훅은 시각을 `$.clock`에서 읽는다.
  mock.clock(on)
  on('http.fetch', () => google('리팩터링은 모듈 세 개를 건드렸고 단위 테스트는 모두 통과합니다.'))

  // 감지기가 메시지 높이(10줄)를 알려 온다: 번역은 그 안에 들어간다.
  const row = await $.ui.mount(FOREIGN)
  await row.resize({ columns: 2, rows: 10 })
  await row.advance(1100)
  expect(await row.find({ type: 'Text', text: /리팩터링은 모듈/, in: 'tip' })).toBeDefined()
  // 블록 안에 그렸으면 프롬프트 위에는 띄우지 않는다.
  expect(await tooltip($, /리팩터링은 모듈/)).toBeUndefined()
  await row.unmount()
})

test('a translation taller than the room is cut with a note', OVERLAY, async ($, on) => {
  // 훅은 시각을 `$.clock`에서 읽는다.
  mock.clock(on)
  const lines = Array.from({ length: 60 }, (_, index) => `${index + 1}번째 줄입니다.`)
  on('http.fetch', () => google(lines.join('\n')))

  const row = await rest($, FOREIGN, 1100)
  const beside = await $.ui.mount({ ...BESIDE, props: { ...BESIDE.props, floatRows: 10 } })
  await beside.resize({ columns: 80, rows: 10, in: 'tip' })
  const body = await beside.find({ type: 'Text', text: /1번째 줄/, in: 'tip' })
  // 테두리 두 줄, 제목 한 줄, 안내 한 줄을 빼면 본문은 여섯 줄이다.
  expect(body?.text.split('\n')).toHaveLength(6)
  expect(await beside.find({ type: 'Text', text: /패널에서 전체/, in: 'tip' })).toBeDefined()
  await beside.unmount()
  await row.unmount()
})

test('the prefetch lead is an option', { options: { hoverSeconds: 2, prefetchSeconds: 0, tipStyle: 'overlay' } }, async ($, on) => {
  // 훅은 시각을 `$.clock`에서 읽는다.
  mock.clock(on)
  let fetches = 0
  on('http.fetch', () => {
    fetches += 1

    return google('리팩터링은 모듈 세 개를 건드렸고 단위 테스트는 모두 통과합니다.')
  })

  const row = await rest($, FOREIGN, 1900)
  expect(fetches).toBe(0)
  await row.advance(200)
  expect(fetches).toBe(1)
  expect(await tooltip($, /리팩터링은 모듈/)).toBeDefined()
  await row.unmount()
})

test('a lead longer than the delay still waits a moment', { options: { prefetchSeconds: 5 } }, async ($, on) => {
  // 훅은 시각을 `$.clock`에서 읽는다.
  mock.clock(on)
  let fetches = 0
  on('http.fetch', () => {
    fetches += 1

    return google('리팩터링은 모듈 세 개를 건드렸고 단위 테스트는 모두 통과합니다.')
  })

  // 스치기만 한 메시지는 보내지 않는다.
  const row = await rest($, FOREIGN, 100)
  expect(fetches).toBe(0)
  await row.advance(200)
  expect(fetches).toBe(1)
  await row.unmount()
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

test('by default the translation opens in a box under the reply while the pointer rests there', async ($, on) => {
  const clock = mock.clock(on)
  let fetches = 0
  on('http.fetch', () => {
    fetches += 1

    return google('리팩터링은 모듈 세 개를 건드렸고 단위 테스트는 모두 통과합니다.')
  })
  const text = /리팩터링은 모듈/

  const row = await $.ui.mount(FOREIGN)
  await row.resize({ columns: 2, rows: 3 })
  await row.advance(600)
  expect(fetches).toBe(1)
  // 미리 번역은 끝났어도 1초 전에는 상자를 펼치지 않는다.
  expect(await row.find({ type: 'Markdown', text })).toBeUndefined()

  await row.advance(500)
  expect(await row.find({ type: 'Markdown', text })).toBeDefined()
  expect(await row.find({ type: 'Text', text: /번역 · Google · 호버/ })).toBeDefined()
  // 상자로 보여 줄 때는 프롬프트 위에 띄우지 않는다.
  expect(await tooltip($, text)).toBeUndefined()

  // 커서가 떠나면 접히고, 다시 올리면 1초 뒤에 번역 없이 다시 펼친다.
  await row.resize({ columns: 0, rows: 0 })
  await row.advance(200)
  await clock.advance(400)
  expect(await row.find({ type: 'Markdown', text })).toBeUndefined()
  await row.resize({ columns: 2, rows: 3 })
  await row.advance(1100)
  expect(await row.find({ type: 'Markdown', text })).toBeDefined()
  expect(fetches).toBe(1)
  await row.unmount()
})

test('a reply whose end is off screen shows its translation over the prompt, not in a box below', async ($, on) => {
  // 훅은 시각을 `$.clock`에서 읽는다.
  mock.clock(on)
  on('http.fetch', () => google('리팩터링은 모듈 세 개를 건드렸고 단위 테스트는 모두 통과합니다.'))
  const text = /리팩터링은 모듈/

  // 프롬프트 옆 칸이 열려 있다: 카드를 띄울 자리가 있다.
  const beside = await $.ui.mount(BESIDE)
  // 메시지 40줄 중 위쪽 11줄만 화면에 있다: 그 아래 상자는 보이지 않는다.
  const row = await rest($, { ...FOREIGN, props: { ...FOREIGN.props, onScreen: { first: 0, last: 10, of: 40 } } }, 1100)

  expect(await row.find({ type: 'Markdown', text })).toBeUndefined()
  expect(await beside.find({ type: 'Text', text, in: 'tip' })).toBeDefined()
  await beside.unmount()
  await row.unmount()
})

test('where nothing floats over the prompt, a long reply still gets its box', async ($, on) => {
  // 훅은 시각을 `$.clock`에서 읽는다.
  mock.clock(on)
  on('http.fetch', () => google('리팩터링은 모듈 세 개를 건드렸고 단위 테스트는 모두 통과합니다.'))

  // 프롬프트 옆 칸이 한 번도 열리지 않았다(예: 터미널의 일반 화면).
  const row = await rest($, { ...FOREIGN, props: { ...FOREIGN.props, onScreen: { first: 0, last: 10, of: 40 } } }, 1100)

  expect(await row.find({ type: 'Markdown', text: /리팩터링은 모듈/ })).toBeDefined()
  await row.unmount()
})

test('a reply whose end is on screen keeps the box below it', async ($, on) => {
  // 훅은 시각을 `$.clock`에서 읽는다.
  mock.clock(on)
  on('http.fetch', () => google('리팩터링은 모듈 세 개를 건드렸고 단위 테스트는 모두 통과합니다.'))
  const text = /리팩터링은 모듈/

  const row = await rest($, { ...FOREIGN, props: { ...FOREIGN.props, onScreen: { first: 25, last: 39, of: 40 } } }, 1100)

  expect(await row.find({ type: 'Markdown', text })).toBeDefined()
  expect(await tooltip($, text)).toBeUndefined()
  await row.unmount()
})

test('without a position from the screen, a reply taller than most of the window uses the card', async ($, on) => {
  // 훅은 시각을 `$.clock`에서 읽는다.
  mock.clock(on)
  on('http.fetch', () => google('리팩터링은 모듈 세 개를 건드렸고 단위 테스트는 모두 통과합니다.'))
  const text = /리팩터링은 모듈/

  const beside = await $.ui.mount(BESIDE)
  const row = await $.ui.mount({ ...FOREIGN, viewport: { columns: 80, rows: 30 } })
  // 감지기는 메시지 높이만큼 걸친다: 25줄, 창의 60%를 넘는다.
  await row.resize({ columns: 2, rows: 25 })
  await row.advance(1100)

  expect(await row.find({ type: 'Markdown', text })).toBeUndefined()
  expect(await beside.find({ type: 'Text', text, in: 'tip' })).toBeDefined()
  await beside.unmount()
  await row.unmount()
})

test('a card that appears under a resting pointer counts as hovered, so it does not flicker', OVERLAY, async ($, on) => {
  const clock = mock.clock(on)
  on('http.fetch', () => google('리팩터링은 모듈 세 개를 건드렸고 단위 테스트는 모두 통과합니다.'))
  const text = /리팩터링은 모듈/

  const row = await rest($, FOREIGN, 1100)
  const beside = await $.ui.mount(BESIDE)
  expect(await beside.find({ type: 'Text', text, in: 'tip' })).toBeDefined()

  // 카드가 커서를 덮었다: 메시지는 "떠났다"를 알리지만 카드는 아무것도 못 받았다.
  await row.resize({ columns: 0, rows: 0 })
  await row.advance(200)
  await clock.advance(1000)
  expect(await beside.find({ type: 'Text', text, in: 'tip' })).toBeDefined()

  // 커서를 움직이면 카드가 받고(`enter` 없이 `move`부터 와도), 떠나면 접힌다.
  await beside.pointer({ type: 'move', x: 3, y: 2, in: 'tip' })
  await clock.advance(31_000)
  expect(await beside.find({ type: 'Text', text, in: 'tip' })).toBeDefined()
  await beside.pointer({ type: 'leave', x: 3, y: 2, in: 'tip' })
  await clock.advance(400)
  expect(await beside.find({ type: 'Client', key: 'tip' })).toBeUndefined()
  await beside.unmount()
  await row.unmount()
})

test('a covering card that never hears from the pointer folds when another reply is entered', OVERLAY, async ($, on) => {
  const clock = mock.clock(on)
  on('http.fetch', () => google('리팩터링은 모듈 세 개를 건드렸고 단위 테스트는 모두 통과합니다.'))

  const row = await rest($, FOREIGN, 1100)
  const beside = await $.ui.mount(BESIDE)
  await row.resize({ columns: 0, rows: 0 })
  await row.advance(200)
  await clock.advance(1000)
  expect(await beside.find({ type: 'Client', key: 'tip' })).toBeDefined()

  // 다른 메시지에 커서가 들어와 한 틱 머문다.
  const other = await $.ui.mount({ ...FOREIGN, requestId: 'msg-2' })
  await other.resize({ columns: 2, rows: 1 })
  await other.advance(150)
  expect(await beside.find({ type: 'Client', key: 'tip' })).toBeUndefined()
  await other.unmount()
  await beside.unmount()
  await row.unmount()
})

test('a covering card that hears nothing at all folds after a while', OVERLAY, async ($, on) => {
  const clock = mock.clock(on)
  on('http.fetch', () => google('리팩터링은 모듈 세 개를 건드렸고 단위 테스트는 모두 통과합니다.'))

  const row = await rest($, FOREIGN, 1100)
  const beside = await $.ui.mount(BESIDE)
  await row.resize({ columns: 0, rows: 0 })
  await row.advance(200)
  await clock.advance(29_000)
  expect(await beside.find({ type: 'Client', key: 'tip' })).toBeDefined()
  await clock.advance(2000)
  expect(await beside.find({ type: 'Client', key: 'tip' })).toBeUndefined()
  await beside.unmount()
  await row.unmount()
})
