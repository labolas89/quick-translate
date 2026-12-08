import type { ClientModule } from 'claude-code'

/**
 * 호버 감지기. 화면 쪽에서 도는 모듈이다.
 *
 * 훅 모듈은 포인터가 어디 있는지 알 길이 없다. 호버 스타일은 화면이 혼자
 * 적용하고 아무것도 훅으로 넘어오지 않기 때문이다. 그래서 이 감지기를
 * "메시지에 호버할 때만 드러나는" Box 안에 둔다: 드러나면 화면이 이 영역을
 * 배치해 크기가 0에서 벗어나고, 그게 곧 "지금 호버 중"이라는 신호다.
 *
 * 호버 한 번에 훅 모듈로 최대 네 번 알린다.
 * - `enter`: 커서가 들어와 한 틱 머물렀다. 다른 메시지의 카드가 커서를
 *   덮었다고 짐작해 붙잡혀 있으면 훅이 그것을 접는다.
 * - `prefetch`: 툴팁이 뜨기 `prefetchMs` 전. 번역을 미리 시작한다.
 * - `show`: `delayMs`가 지났다. 툴팁을 띄운다.
 * - `leave`: 위 셋 중 하나를 알린 뒤 커서가 떠났다. 다음 호버도 다시
 *   `delayMs`를 기다리게 툴팁을 접는다(툴팁 자체는 화면이 이미 감췄다).
 */
type Props = { delayMs: number; prefetchMs: number }

/** 감지기의 화면 상태: 진행 기록을 찾을 id뿐이다. */
type State = { id: number }

/** 감지기 하나의 진행 상황. `surface.state`에는 이 기록을 찾을 id만 둔다. */
type Watch = {
  /** 지금 화면에 배치돼 있는지(= 메시지에 호버 중인지). */
  isShown: boolean
  /** 포인터가 표시 자체 위에 있는지: 배치 크기를 못 믿는 화면에서의 보조 신호. */
  isOver: boolean
  /** 이번 호버에서 어디까지 알렸는지. `entered`는 `enter`만 알린 것. */
  stage: 'none' | 'entered' | 'prefetch' | 'show'
  /** 이번 호버에서 머문 시간, 틱 수로. */
  ticks: number
  /** 돌고 있는 타이머를 멈추는 함수. 없으면 타이머가 없다. */
  stop?: () => void
}

// 틱 간격. 지연의 오차가 이만큼이라 짧게, 호버 중에만 도니 부담은 없다.
const TICK_MS = 100

// 감지기마다 하나. 상태 객체를 직접 고치지 않고 여기 두는 이유: 화면이
// `surface.state`를 복사해 넘겨도 진행 상황이 끊기지 않아야 한다.
const watches = new Map<number, Watch>()
let lastId = 0

const Dwell: ClientModule<Props, State> = (props, surface) => {
  const { Text } = surface.elements
  // 표시는 늘 같은 한 글자다. 그릴 때마다 달라지면(크기가 바뀌면) 화면이
  // 렌더 루프로 보고 감지기를 내린다.
  const mark = <Text dimColor>⏳</Text>

  if (surface.state === undefined) {
    lastId += 1
    watches.set(lastId, { isShown: false, isOver: false, stage: 'none', ticks: 0 })
    surface.setState({ id: lastId })

    return mark
  }

  const { id } = surface.state
  let watch = watches.get(id)

  // 설정을 바꾸면 엔진이 플러그인을 다시 불러온다. 이 모듈이 다시 평가되면
  // `watches`는 비지만 화면 상태(`id`)는 남을 수 있다: 그 id로 새로 만든다.
  // 다음 id가 이것과 겹치지 않게 `lastId`도 끌어올린다.
  if (watch === undefined) {
    watch = { isShown: false, isOver: false, stage: 'none', ticks: 0 }
    watches.set(id, watch)
    lastId = Math.max(lastId, id)
  }

  const halt = () => {
    watch.stop?.()
    watch.stop = undefined
    watch.ticks = 0
  }

  // 커서가 떠났다: 무언가 알렸으면 접으라고 알리고, 다음 호버를 처음부터 센다.
  const leave = () => {
    halt()

    if (watch.stage !== 'none') {
      watch.stage = 'none'
      surface.post({ kind: 'leave' })
    }
  }

  const run = () => {
    if (watch.stop !== undefined) {
      return
    }

    watch.ticks = 0
    watch.stop = surface.every(TICK_MS, () => {
      // 다시 가려졌는데 이 함수가 불리지 않는 화면도 있을 수 있어 크기를
      // 틱마다 직접 본다.
      const isStillShown = watch.isShown && surface.columns > 0 && surface.rows > 0

      if (!isStillShown && !watch.isOver) {
        leave()

        return
      }

      watch.ticks += 1
      const elapsed = watch.ticks * TICK_MS

      if (watch.stage === 'none') {
        // 스치기만 한 것은 알리지 않는다: 한 틱은 머물러야 들어온 것이다.
        watch.stage = 'entered'
        surface.post({ kind: 'enter' })

        return
      }

      // 한 프레임에 알림은 하나만 간다. 미리 번역과 띄우기가 같은 틱에
      // 겹치면 `show`만 보내도 된다: 훅이 번역이 없으면 그때 시작한다.
      if (watch.stage !== 'show' && elapsed >= props.delayMs) {
        watch.stage = 'show'
        // 감지기는 메시지의 높이만큼 세로로 걸쳐 있다: 그 높이가 곧 메시지의
        // 줄 수라, 툴팁을 블록 안에 그릴 수 있는지 훅이 이걸로 정한다.
        surface.post({ kind: 'show', rows: surface.rows })
      } else if (watch.stage === 'entered' && elapsed >= props.delayMs - props.prefetchMs) {
        watch.stage = 'prefetch'
        surface.post({ kind: 'prefetch' })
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
  } else if (!watch.isOver && watch.stop !== undefined) {
    leave()
  }

  return mark
}

export default Dwell
