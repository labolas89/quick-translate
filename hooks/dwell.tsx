import type { ClientModule } from 'claude-code'

/**
 * 호버 감지기. 화면 쪽에서 도는 모듈이다.
 *
 * 훅 모듈은 포인터가 어디 있는지 알 길이 없다. 호버 스타일은 화면이 혼자
 * 적용하고 아무것도 훅으로 넘어오지 않기 때문이다. 그래서 이 감지기를
 * "메시지에 호버할 때만 드러나는" Box 안에 둔다: 드러나면 화면이 이 영역을
 * 배치해 크기가 0에서 벗어나고, 그게 곧 "지금 호버 중"이라는 신호다.
 * 그 상태가 `delayMs` 동안 이어지면 훅 모듈에 한 번 알린다.
 */
type Props = { delayMs: number }

/** 감지기 하나의 진행 상황. `surface.state`에는 이 기록을 찾을 id만 둔다. */
type Watch = {
  /** 지금 화면에 배치돼 있는지(= 메시지에 호버 중인지). */
  isShown: boolean
  /** 포인터가 표시 자체 위에 있는지: 배치 크기를 못 믿는 화면에서의 보조 신호. */
  isOver: boolean
  /** 이미 알렸는지. 한 감지기는 한 번만 알린다. */
  isFired: boolean
  /** 머문 시간, 틱 수로. */
  ticks: number
  /** 돌고 있는 타이머를 멈추는 함수. 없으면 타이머가 없다. */
  stop?: () => void
}

// 틱 간격. 지연의 오차가 이만큼이라 짧게, 호버 중에만 도니 부담은 없다.
const TICK_MS = 200

// 감지기마다 하나. 상태 객체를 직접 고치지 않고 여기 두는 이유: 화면이
// `surface.state`를 복사해 넘겨도 진행 상황이 끊기지 않아야 한다.
const watches = new Map<number, Watch>()
let lastId = 0

const Dwell: ClientModule<Props, { id: number }> = (props, surface) => {
  const { Text } = surface.elements
  const mark = <Text dimColor>⏳ 번역</Text>

  if (surface.state === undefined) {
    lastId += 1
    watches.set(lastId, { isShown: false, isOver: false, isFired: false, ticks: 0 })
    surface.setState({ id: lastId })

    return mark
  }

  const { id } = surface.state
  const watch = watches.get(id)

  if (watch === undefined) {
    return mark
  }

  const halt = () => {
    watch.stop?.()
    watch.stop = undefined
    watch.ticks = 0
  }

  const run = () => {
    if (watch.stop !== undefined || watch.isFired) {
      return
    }

    watch.ticks = 0
    watch.stop = surface.every(TICK_MS, () => {
      // 다시 가려졌는데 이 함수가 불리지 않는 화면도 있을 수 있어 크기를
      // 틱마다 직접 본다.
      const isStillShown = watch.isShown && surface.columns > 0 && surface.rows > 0

      if (!isStillShown && !watch.isOver) {
        halt()

        return
      }

      watch.ticks += 1

      if (watch.ticks * TICK_MS >= props.delayMs) {
        watch.isFired = true
        halt()
        watches.delete(id)
        surface.post({ kind: 'dwell' })
      }
    })
  }

  surface.onPointer(event => {
    if (event.type === 'enter') {
      watch.isOver = true
      run()
    } else if (event.type === 'leave') {
      watch.isOver = false
    }
  })

  watch.isShown = surface.columns > 0 && surface.rows > 0

  if (watch.isShown) {
    run()
  } else if (!watch.isOver) {
    halt()
  }

  return mark
}

export default Dwell
