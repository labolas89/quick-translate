/**
 * 번역 한 건의 상태. 세션의 `$.state`에 보관되므로 모듈이 다시 로드돼도
 * 남고, 같은 메시지를 다시 펼칠 때 번역을 또 요청하지 않는다.
 */
export type Translation = {
  /** `none`은 아직 번역을 요청한 적 없는 행이다. */
  status: 'none' | 'pending' | 'done' | 'failed'
  /** `done`이면 번역문(마크다운), `failed`면 사람이 읽을 실패 사유. */
  text: string
  /**
   * 메시지 전체를 옮겼는지, 드래그한 부분만 옮겼는지, 호버로 자동 번역된
   * 것인지. 제목 줄에만 쓰인다: 시키지 않은 번역이 왜 떴는지 알 수 있게.
   */
  scope: 'message' | 'selection' | 'hover'
  /**
   * 실제로 옮긴 쪽의 이름, 제목 줄에 그대로 쓴다. 구글이 실패해 모델로
   * 넘어갔으면 그 사실까지 담는다: 토큰을 썼는지 사람이 알 수 있어야 한다.
   */
  engine: string
  /** 숨기기를 눌러도 번역문은 지우지 않고 이 값만 내린다. */
  isShown: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'quick-translate': {
      /** 대화 행(requestId)마다 하나: 그 메시지 아래에 그릴 번역. */
      byRow: StateFamily<Translation>
      /** 행을 특정할 수 없는 선택 영역의 번역: 번역 패널이 그린다. */
      latest: Translation
    }
  }
}
