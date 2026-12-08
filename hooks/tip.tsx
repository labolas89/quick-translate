import type { ClientModule } from 'claude-code'

import { CARD, chromeOf, clip, NOTE_ROWS } from './measure'

/**
 * 툴팁 카드. 대화 위에 겹쳐 그려지는 화면 쪽 모듈이다.
 *
 * 카드가 커서가 머문 메시지를 덮을 수 있다. 그때 커서는 메시지가 아니라
 * 카드 위에 있게 되므로, 카드에 들어오고 나가는 것을 훅 모듈에 알려 그
 * 동안에도 툴팁이 접히지 않게 한다. 본문을 누르면 전체 번역을, 제목 줄을
 * 누르면 설정 패널을 연다.
 *
 * 테두리는 이 모듈이 아니라 훅 모듈이 카드 바깥에 두른다. 테두리가 이 영역
 * 안에 있으면 제목 줄이 몇째 줄인지가 화면마다 달라진다(데스크톱의 테두리는
 * 한 칸이 아닌 얇은 선이다). 바깥에 두면 제목 줄은 어디서든 이 영역의 첫 줄이다.
 */
type Props = {
  heading: string
  body: string
  /** 카드의 너비(칸). 배치 전(`surface.columns`가 0)에도 줄 수를 셀 수 있게. */
  columns: number
  /** 카드가 쓸 수 있는 높이(줄). 넘치는 본문은 잘라 내고 패널을 권한다. */
  maxRows: number
}

/**
 * 카드의 화면 상태. `isIn`: 커서가 카드 위에 있다고 알렸는지. `down`: 누른
 * 자리, 드래그를 클릭으로 치지 않으려고.
 */
type State = { isIn: boolean; down?: { x: number; y: number } }

const NOTE = '… 잘렸습니다. 본문을 누르면 패널에서 전체를 봅니다.'

// 누른 곳과 뗀 곳이 이만큼(칸) 넘게 떨어지면 클릭이 아니라 드래그다.
const DRAG_CELLS = 1

const Tip: ClientModule<Props, State> = (props, surface) => {
  const { Box, Text } = surface.elements
  const chrome = chromeOf(false)
  const columns = surface.columns > 0 ? surface.columns : props.columns
  const width = Math.max(8, columns - chrome.columns)
  const whole = clip(props.body, width, Math.max(1, props.maxRows - chrome.rows))
  const shown = whole.isCut ? clip(props.body, width, Math.max(1, props.maxRows - chrome.rows - NOTE_ROWS)) : whole

  surface.onPointer(event => {
    const state = surface.state ?? { isIn: false }

    if (event.type === 'leave') {
      surface.setState({ isIn: false })
      surface.post({ kind: 'release' })

      return
    }

    // 카드가 가만있는 커서 아래에 생기면 `enter` 없이 `move`부터 올 수 있다.
    // 어느 쪽이든 처음 닿은 때 한 번 알린다.
    if (!state.isIn) {
      surface.setState({ ...state, isIn: true })
      surface.post({ kind: 'hold' })
    }

    if (event.type === 'down' && event.button === 'left') {
      surface.setState({ isIn: true, down: { x: event.x, y: event.y } })
    } else if (event.type === 'up' && event.button === 'left') {
      const down = state.down
      const isDrag =
        down !== undefined && (Math.abs(down.x - event.x) > DRAG_CELLS || Math.abs(down.y - event.y) > 0)

      // 제목 줄(첫 줄)을 누르면 설정, 그 아래를 누르면 전체 번역.
      if (!isDrag) {
        surface.post({ kind: event.y === 0 ? 'settings' : 'open' })
      }
    }
  })

  // 제목과 안내는 한 줄로 자른다: 접히면 카드가 셈한 높이를 넘고, 제목 줄을
  // 누른 것인지도 가릴 수 없다.
  return (
    <Box flexDirection="column" backgroundColor={CARD.background} paddingX={1}>
      <Text color={CARD.heading} backgroundColor={CARD.background} wrap="truncate-end">
        {/* 버튼 글자를 앞에 둔다: 제목이 길어 잘려도 이것은 남는다. */}
        ⚙ 설정 · {props.heading}
      </Text>
      <Text color={CARD.text} backgroundColor={CARD.background}>
        {shown.text}
      </Text>
      {whole.isCut && (
        <Text color={CARD.heading} backgroundColor={CARD.background} wrap="truncate-end">
          {NOTE}
        </Text>
      )}
    </Box>
  )
}

export default Tip
